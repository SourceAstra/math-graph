"""PDF / DOCX / 图片原始试卷入库、逐页渲染图与文本提取(借鉴 mica/ingest/doc_extract.py)."""
from __future__ import annotations

import io
import re
import shutil
import subprocess
import tempfile
import threading
import xml.etree.ElementTree as ET
import zipfile
from pathlib import Path
from typing import Any

from PIL import Image, ImageDraw, ImageOps

MAX_DOCX_BYTES = 8 * 1024 * 1024
IMAGE_EXTS = {".png", ".jpg", ".jpeg", ".webp"}
_OCR_LOCK = threading.Lock()
_OCR_ENGINE: Any = None
_P2T_ENGINE: Any = None
_P2T_CHECKED: bool = False
_Q_START_RE = re.compile(r"^\s*(?:第\s*)?(\d{1,2})\s*[\.、．\)）](?!\d)\s*(.*)$")
_SEC_HEAD_RE = re.compile(r"^\s*[一二三四五六七八]、\s*(选择题|填空题|解答题|计算题|综合题|.*)")


def _save_jpeg(img: Image.Image, dst: Path, max_side: int = 1480) -> None:
    if img.mode not in ("RGB", "L"):
        bg = Image.new("RGB", img.size, (255, 255, 255))
        if img.mode in ("RGBA", "LA") or "transparency" in img.info:
            rgba = img.convert("RGBA")
            bg.paste(rgba, mask=rgba.split()[-1])
        else:
            bg.paste(img.convert("RGB"))
        img = bg
    elif img.mode == "L":
        img = img.convert("RGB")
    w, h = img.size
    if max(w, h) > max_side:
        sc = max_side / max(w, h)
        img = img.resize((max(1, int(w * sc)), max(1, int(h * sc))), Image.Resampling.LANCZOS)
    img.save(dst, format="JPEG", quality=86, optimize=True)


def _render_pdf_pages(pdf_bytes: bytes, out_dir: Path) -> list[dict[str, Any]]:
    import fitz

    pages: list[dict[str, Any]] = []
    with fitz.open(stream=pdf_bytes, filetype="pdf") as doc:
        for idx, page in enumerate(doc, 1):
            rect = page.rect
            scale = min(2.2, 1480.0 / max(1.0, max(rect.width, rect.height)))
            pix = page.get_pixmap(matrix=fitz.Matrix(scale, scale), alpha=False)
            img = Image.frombytes("RGB", [pix.width, pix.height], pix.samples)
            img_path = out_dir / f"page_{idx}.jpg"
            _save_jpeg(img, img_path, max_side=1480)
            txt = (page.get_text("text", sort=True) or "").strip()
            pages.append({"page_no": idx, "image_path": str(img_path), "text": txt})
    return pages


def _extract_docx_text_safe(source: bytes) -> str:
    if not source.startswith(b"PK"):
        raise ValueError("不是有效的 .docx 文件")
    with zipfile.ZipFile(io.BytesIO(source)) as zf:
        info = zf.getinfo("word/document.xml")
        if info.file_size > MAX_DOCX_BYTES or len(zf.infolist()) > 10000:
            raise ValueError("Word 文档超过解析大小上限")
        xml = zf.read(info)
    if b"<!DOCTYPE" in xml.upper() or b"<!ENTITY" in xml.upper():
        raise ValueError("Word 文档包含不支持的 XML 声明")
    root = ET.fromstring(xml)
    ns = "{http://schemas.openxmlformats.org/wordprocessingml/2006/main}"
    paras: list[str] = []
    for p in root.iter(f"{ns}p"):
        parts: list[str] = []
        for node in p.iter():
            if node.tag == f"{ns}t":
                parts.append(node.text or "")
            elif node.tag == f"{ns}tab":
                parts.append("\t")
            elif node.tag == f"{ns}br":
                parts.append("\n")
        line = "".join(parts).strip()
        if line:
            paras.append(line)
    return "\n".join(paras)


def _convert_docx_via_office(raw_docx: Path) -> bytes | None:
    soffice = shutil.which("soffice") or shutil.which("libreoffice")
    if not soffice:
        return None
    with tempfile.TemporaryDirectory() as tmp:
        cmd = [soffice, "--headless", "--convert-to", "pdf", "--outdir", tmp, str(raw_docx)]
        res = subprocess.run(cmd, stdout=subprocess.PIPE, stderr=subprocess.PIPE, timeout=60)
        pdfs = list(Path(tmp).glob("*.pdf"))
        if res.returncode == 0 and pdfs:
            return pdfs[0].read_bytes()
    return None


def _render_docx_fallback(source: bytes, text: str, out_dir: Path) -> list[dict[str, Any]]:
    pages: list[dict[str, Any]] = []
    with zipfile.ZipFile(io.BytesIO(source)) as zf:
        media = sorted(n for n in zf.namelist() if n.startswith("word/media/"))
        for idx, name in enumerate(media, 1):
            try:
                img = Image.open(io.BytesIO(zf.read(name)))
                p = out_dir / f"page_{idx}.jpg"
                _save_jpeg(img, p)
                pages.append({"page_no": idx, "image_path": str(p), "text": text if idx == 1 else ""})
            except Exception:
                continue
    if not pages:
        canvas = Image.new("RGB", (1100, 1400), (251, 250, 247))
        draw = ImageDraw.Draw(canvas)
        y = 40
        for line in (text or "Word 文档预览").splitlines()[:45]:
            draw.text((40, y), line[:80], fill=(22, 35, 43))
            y += 28
        p = out_dir / "page_1.jpg"
        _save_jpeg(canvas, p)
        pages.append({"page_no": 1, "image_path": str(p), "text": text})
    return pages



def _ocr_header_strip(img_bytes: bytes) -> str:
    try:
        lines = _run_rapidocr_lines(img_bytes)
        txt = "\n".join(str(ln.get("text") or "") for ln in lines[:8]).strip()
        if txt:
            return txt[:400]
    except Exception:
        pass
    return (_run_pix2text_text(img_bytes) or "")[:400]


def peek_paper_header_text(file_name: str, data: bytes) -> str:
    """快速读取第1页顶部卷头文字（PDF文字层<10ms，扫描件/照片仅裁顶部32%跑本地OCR），用于上传前自动识别省市/年级/考试类型。"""
    ext = Path(file_name or "").suffix.lower()
    if ext == ".pdf":
        import fitz  # type: ignore
        doc = fitz.open(stream=data, filetype="pdf")
        try:
            if len(doc) == 0:
                return ""
            page = doc[0]
            rect = page.rect
            clip = fitz.Rect(0, 0, rect.width, rect.height * 0.34)
            txt = (page.get_text("text", clip=clip) or "").strip()
            if len(re.sub(r"\s+", "", txt)) >= 6:
                return txt[:400]
            # 扫描版 PDF：仅渲染顶部 32% 条带做快速本地 OCR
            pix = page.get_pixmap(matrix=fitz.Matrix(1.6, 1.6), clip=clip, alpha=False)
            img = Image.frombytes("RGB", [pix.width, pix.height], pix.samples)
            buf = io.BytesIO()
            img.save(buf, format="JPEG", quality=85)
            return _ocr_header_strip(buf.getvalue())
        finally:
            doc.close()
    if ext == ".docx":
        txt = _extract_docx_text_safe(data)
        lines = [ln.strip() for ln in txt.splitlines() if ln.strip()]
        return "\n".join(lines[:6])[:400]
    if ext in (".png", ".jpg", ".jpeg", ".webp", ".bmp", ".heic"):
        img = ImageOps.exif_transpose(Image.open(io.BytesIO(data))).convert("RGB")
        w, h = img.size
        crop = img.crop((0, 0, w, max(120, int(h * 0.34))))
        if crop.width > 1200:
            crop = crop.resize((1200, max(1, int(crop.height * 1200 / crop.width))), Image.Resampling.LANCZOS)
        buf = io.BytesIO()
        crop.save(buf, format="JPEG", quality=86)
        return _ocr_header_strip(buf.getvalue())
    return ""


def ingest_paper_bytes(
    *,
    paper_id: str,
    file_name: str,
    data: bytes,
    papers_dir: Path,
) -> tuple[str, Path, list[dict[str, Any]]]:
    """保存原始试卷并生成逐页图片与提取文本,返回 (file_type, raw_path, pages)."""
    ext = Path(file_name).suffix.lower()
    if ext not in {".pdf", ".docx", *IMAGE_EXTS}:
        raise ValueError(f"暂不支持的文件格式: {ext or '未知'}(仅支持 PDF / DOCX / 图片)")

    folder = papers_dir / paper_id
    folder.mkdir(parents=True, exist_ok=True)
    raw_path = folder / f"raw{ext}"
    raw_path.write_bytes(data)

    if ext == ".pdf":
        pages = _render_pdf_pages(data, folder)
        return "pdf", raw_path, pages

    if ext == ".docx":
        docx_text = _extract_docx_text_safe(data)
        pdf_bytes = _convert_docx_via_office(raw_path)
        if pdf_bytes:
            pages = _render_pdf_pages(pdf_bytes, folder)
            if pages and not any(p["text"] for p in pages):
                pages[0]["text"] = docx_text
            return "docx", raw_path, pages
        pages = _render_docx_fallback(data, docx_text, folder)
        return "docx", raw_path, pages

    img = ImageOps.exif_transpose(Image.open(io.BytesIO(data)))
    p = folder / "page_1.jpg"
    _save_jpeg(img, p, max_side=1600)
    return "image", raw_path, [{"page_no": 1, "image_path": str(p), "text": ""}]


def ingest_paper_images(
    *,
    paper_id: str,
    images: list[tuple[str, bytes]],
    papers_dir: Path,
) -> tuple[str, Path, list[dict[str, Any]]]:
    """将手机连拍或相册多选的多张照片按顺序合并为一份多页试卷(自动纠正手机拍照 EXIF 旋转)."""
    if not images:
        raise ValueError("请至少上传 1 张试卷照片")
    folder = papers_dir / paper_id
    folder.mkdir(parents=True, exist_ok=True)
    pages: list[dict[str, Any]] = []
    first_path: Path | None = None
    for idx, (_fname, data) in enumerate(images, 1):
        img = ImageOps.exif_transpose(Image.open(io.BytesIO(data)))
        p = folder / f"page_{idx}.jpg"
        _save_jpeg(img, p, max_side=1600)
        if first_path is None:
            first_path = p
        pages.append({"page_no": idx, "image_path": str(p), "text": ""})
    assert first_path is not None
    return "image", first_path, pages


def _get_ocr_engine() -> Any:
    global _OCR_ENGINE
    if _OCR_ENGINE is None:
        with _OCR_LOCK:
            if _OCR_ENGINE is None:
                from rapidocr_onnxruntime import RapidOCR
                _OCR_ENGINE = RapidOCR()
    return _OCR_ENGINE


def _get_p2t_engine() -> Any:
    """按需加载本地离线公式 OCR 引擎 Pix2Text (安装后自动启用, 零大模型费用)."""
    global _P2T_ENGINE, _P2T_CHECKED
    if not _P2T_CHECKED:
        with _OCR_LOCK:
            if not _P2T_CHECKED:
                _P2T_CHECKED = True
                try:
                    from pix2text import Pix2Text
                    _P2T_ENGINE = Pix2Text.from_config()
                except Exception:
                    _P2T_ENGINE = None
    return _P2T_ENGINE


def _run_pix2text_text(img_bytes: bytes) -> str:
    """使用 Pix2Text 识别单题/裁图中的中文与 LaTeX 数学公式."""
    eng = _get_p2t_engine()
    if eng is None:
        return ""
    with Image.open(io.BytesIO(img_bytes)) as im:
        rgb = im.convert("RGB")
        out = eng.recognize_text_formula(rgb, resized_shape=768, return_text=True)
    return str(out or "").strip()


def ocr_single_image_bytes(img_bytes: bytes) -> dict[str, Any]:
    """免大模型本地单题拍照识别: 优先 Pix2Text(含公式), 未安装则自动回退 RapidOCR."""
    p2t_txt = ""
    try:
        p2t_txt = _run_pix2text_text(img_bytes)
    except Exception:
        p2t_txt = ""
    if p2t_txt:
        return {"engine": "pix2text", "text": p2t_txt}
    lines = _run_rapidocr_lines(img_bytes)
    txt = "\n".join(l["text"] for l in lines).strip()
    return {"engine": "rapidocr", "text": txt}


def crop_page_image_bytes(image_path: Path, box: list[float]) -> bytes:
    """按归一化坐标 [x0, y0, x1, y1] 从页图裁出高清 JPEG 字节."""
    with Image.open(image_path) as im:
        w, h = im.size
        x0 = max(0, min(w - 2, int(round(box[0] * w))))
        y0 = max(0, min(h - 2, int(round(box[1] * h))))
        x1 = max(x0 + 2, min(w, int(round(box[2] * w))))
        y1 = max(y0 + 2, min(h, int(round(box[3] * h))))
        buf = io.BytesIO()
        im.crop((x0, y0, x1, y1)).convert("RGB").save(buf, format="JPEG", quality=92, optimize=True)
        return buf.getvalue()


_PUA_MATH_MAP = str.maketrans({
    "\uf020": " ", "\uf028": "(", "\uf029": ")", "\uf02a": "*", "\uf02b": "+",
    "\uf02c": ",", "\uf02d": "−", "\uf02e": ".", "\uf02f": "/", "\uf03a": ":",
    "\uf03b": ";", "\uf03c": "<", "\uf03d": "=", "\uf03e": ">", "\uf044": "△",
    "\uf05e": "⊥", "\uf061": "α", "\uf062": "β", "\uf067": "γ", "\uf064": "δ",
    "\uf070": "π", "\uf071": "θ", "\uf0a3": "≤", "\uf0b0": "°", "\uf0b1": "±",
    "\uf0b3": "≥", "\uf0b4": "×", "\uf0b8": "÷", "\uf0b9": "≠", "\uf0bb": "≈",
    "\uf0d0": "∠", "\uf0d6": "√", "\uf0de": "⇒", "\uf0db": "⇔", "\uf05b": "[",
    "\uf05d": "]", "\uf07b": "{", "\uf07d": "}", "\uf07c": "|", "\uf0d7": "×",
    "\uf022": "″", "\uf0a2": "′", "\u200b": "", "\ufeff": "",
})
_SUP_MAP = str.maketrans("0123456789+-()n", "⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻⁽⁾ⁿ")
_SUB_MAP = str.maketrans("0123456789+-()", "₀₁₂₃₄₅₆₇₈₉₊₋₍₎")
_FOOTER_RE = re.compile(r"^\s*第\s*\d+\s*页\s*[（(]\s*共\s*\d+\s*页\s*[）)]\s*$")
_OPT_START_RE = re.compile(r"^\s*([A-D])\s*[\.、．]\s*")


def _clean_math_text(s: str) -> tuple[str, int]:
    """还原 MathType/Symbol 私有区数学符号, 返回 (清洗后文本, 未映射乱码计数)."""
    if not s:
        return "", 0
    t = s.translate(_PUA_MATH_MAP)
    bad = 0
    out: list[str] = []
    for ch in t:
        code = ord(ch)
        if ch == "\ufffd" or (0xE000 <= code <= 0xF8FF):
            bad += 1
        elif code < 32 and ch not in ("\t", "\n"):
            continue
        else:
            out.append(ch)
    return "".join(out), bad


def _merge_spans_to_lines(spans: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """将按字符/公式碎片拆散的坐标 span 聚合成真实视觉行, 自动处理上下标与两栏选项拆分."""
    if not spans:
        return []
    ordered = sorted(spans, key=lambda r: (r["yc"], r["x0"]))
    clusters: list[dict[str, Any]] = []
    for sp in ordered:
        best: dict[str, Any] | None = None
        best_dy = 999.0
        for cl in reversed(clusters[-12:]):
            tol = max(0.0085, min(0.022, max(cl["h"], sp["h"]) * 0.62))
            dy = abs(sp["yc"] - cl["yc"])
            if dy <= tol and dy < best_dy:
                best = cl
                best_dy = dy
        if best is None:
            clusters.append({
                "spans": [sp], "y0": sp["y0"], "y1": sp["y1"],
                "yc": sp["yc"], "h": sp["h"],
            })
        else:
            best["spans"].append(sp)
            best["y0"] = min(best["y0"], sp["y0"])
            best["y1"] = max(best["y1"], sp["y1"])
            # 以正常字号(非上下标)的中位数更新行中心, 避免被单个上标拉偏
            main_sps = [x for x in best["spans"] if x["h"] >= best["h"] * 0.65] or best["spans"]
            best["yc"] = sum(x["yc"] for x in main_sps) / len(main_sps)
            best["h"] = max(best["h"], sp["h"])

    lines_out: list[dict[str, Any]] = []
    for cl in sorted(clusters, key=lambda c: c["y0"]):
        sps = sorted(cl["spans"], key=lambda x: x["x0"])
        sizes = sorted(x.get("size", 10.0) for x in sps if x.get("size", 0) > 0)
        med_size = sizes[len(sizes) // 2] if sizes else 10.0
        line_yc = cl["yc"]
        line_h = max(0.006, cl["h"])

        # 同行内若遇到较大横向间距且右侧为 B./C./D. 选项, 拆分为独立选项行
        segments: list[list[dict[str, Any]]] = [[]]
        for sp in sps:
            if segments[-1]:
                prev = segments[-1][-1]
                gap = sp["x0"] - prev["x1"]
                if gap > 0.04 and _OPT_START_RE.match(sp["text"].lstrip()):
                    segments.append([])
            segments[-1].append(sp)

        for seg in segments:
            parts: list[str] = []
            for idx, sp in enumerate(seg):
                t = sp["text"]
                if not t:
                    continue
                sz = sp.get("size", med_size)
                is_small = sz > 0 and sz < med_size * 0.82
                if is_small and sp["yc"] < line_yc - line_h * 0.14 and len(t.strip()) <= 4 and all(c in "0123456789+-()n" for c in t.strip()):
                    t = t.strip().translate(_SUP_MAP)
                elif is_small and sp["yc"] > line_yc + line_h * 0.16 and len(t.strip()) <= 3 and all(c in "0123456789+-()" for c in t.strip()):
                    t = t.strip().translate(_SUB_MAP)
                if idx > 0 and parts:
                    gap = sp["x0"] - seg[idx - 1]["x1"]
                    if gap > 0.012 and not parts[-1].endswith(" ") and not t.startswith(" "):
                        parts.append(" ")
                parts.append(t)
            txt = re.sub(r"[ \t]{2,}", " ", "".join(parts)).strip()
            if not txt or _FOOTER_RE.match(txt):
                continue
            lines_out.append({
                "text": txt,
                "x0": min(x["x0"] for x in seg),
                "y0": cl["y0"],
                "x1": max(x["x1"] for x in seg),
                "y1": cl["y1"],
                "spans": [{"text": x["text"], "x0": x["x0"], "y0": x["y0"], "x1": x["x1"], "y1": x["y1"]} for x in seg],
            })
    return lines_out


def _extract_pdf_lines_norm(raw_pdf: Path, page_no: int) -> tuple[list[dict[str, Any]], int, int, list[tuple[float, float]]]:
    """提取 PDF 文本层并做视觉同行合并, 同时收集页面插图纵向区间 [(y0, y1)], 防止裁图漏掉几何图."""
    import fitz

    if not raw_pdf.is_file():
        return [], 0, 0, []
    spans_out: list[dict[str, Any]] = []
    img_ranges: list[tuple[float, float]] = []
    bad_total = 0
    char_total = 0
    with fitz.open(str(raw_pdf)) as doc:
        if page_no < 1 or page_no > len(doc):
            return [], 0, 0, []
        page = doc[page_no - 1]
        pw = max(1.0, float(page.rect.width))
        ph = max(1.0, float(page.rect.height))
        raw = page.get_text("dict")
        for blk in raw.get("blocks", []):
            btype = blk.get("type")
            if btype == 1:
                ix0, iy0, ix1, iy1 = blk.get("bbox", (0, 0, 0, 0))
                nw, nh = (ix1 - ix0) / pw, (iy1 - iy0) / ph
                if nw >= 0.04 and nh >= 0.025 and (iy0 / ph) < 0.93:
                    img_ranges.append((max(0.0, iy0 / ph), min(0.95, iy1 / ph)))
                continue
            if btype != 0:
                continue
            for ln in blk.get("lines", []):
                for sp in ln.get("spans", []):
                    raw_t = sp.get("text", "")
                    if not raw_t or not raw_t.strip():
                        continue
                    cleaned, bad = _clean_math_text(raw_t)
                    bad_total += bad
                    char_total += len(raw_t.strip())
                    if not cleaned.strip():
                        continue
                    bx0, by0, bx1, by1 = sp.get("bbox", ln.get("bbox", (0, 0, pw, ph)))
                    x0 = max(0.0, bx0 / pw)
                    y0 = max(0.0, by0 / ph)
                    x1 = min(1.0, bx1 / pw)
                    y1 = min(1.0, by1 / ph)
                    if y0 > 0.92 and _FOOTER_RE.match(cleaned.strip()):
                        continue
                    spans_out.append({
                        "text": cleaned,
                        "x0": x0, "y0": y0, "x1": x1, "y1": y1,
                        "yc": (y0 + y1) / 2.0,
                        "h": max(0.005, y1 - y0),
                        "size": float(sp.get("size") or 10.0),
                    })
    return _merge_spans_to_lines(spans_out), bad_total, char_total, img_ranges


def _run_rapidocr_lines(img_bytes: bytes) -> list[dict[str, Any]]:
    with Image.open(io.BytesIO(img_bytes)) as im:
        w, h = max(1, im.size[0]), max(1, im.size[1])
    res, _ = _get_ocr_engine()(img_bytes)
    spans_out: list[dict[str, Any]] = []
    for item in (res or []):
        if not item or len(item) < 2:
            continue
        pts, txt = item[0], str(item[1] or "").strip()
        if not txt or not pts:
            continue
        xs = [float(p[0]) for p in pts]
        ys = [float(p[1]) for p in pts]
        x0, y0 = max(0.0, min(xs) / w), max(0.0, min(ys) / h)
        x1, y1 = min(1.0, max(xs) / w), min(1.0, max(ys) / h)
        spans_out.append({
            "text": txt, "x0": x0, "y0": y0, "x1": x1, "y1": y1,
            "yc": (y0 + y1) / 2.0, "h": max(0.008, y1 - y0), "size": 10.0,
        })
    return _merge_spans_to_lines(spans_out)


_OCR_DIGIT_MAP = str.maketrans("Il|Oo", "11100")
_FUZZY_Q_START_RE = re.compile(r"^\s*(?:第\s*)?([0-9Il\|Oo]{1,2})\s*([\.、．\)）])\s*")
_DIAG_CAP_RE = re.compile(r"第\s*([0-9Il\|Oo]{1,2})\s*题\s*图")
_GEOM_NOISE_RE = re.compile(r"^[A-Za-z0-9\s\.,\-′'°∠△⊥∥=]{1,10}$")


def _norm_ocr_qno(raw: str) -> int | None:
    s = raw.translate(_OCR_DIGIT_MAP)
    return int(s) if s.isdigit() else None


def _match_q_start(txt: str, x0: float, prev_qno: int) -> tuple[int, str] | None:
    """匹配题号并对常见 OCR 误识(如 I5./l5./1O.)做顺序连续性纠偏."""
    if x0 >= 0.28:
        return None
    mq = _Q_START_RE.match(txt)
    if mq:
        qno = int(mq.group(1))
        if 1 <= qno <= 40 and (prev_qno == 0 or qno == prev_qno + 1 or qno > prev_qno):
            return qno, txt
        return None
    mf = _FUZZY_Q_START_RE.match(txt)
    if not mf:
        return None
    raw_num, sep = mf.group(1), mf.group(2)
    qno = _norm_ocr_qno(raw_num)
    if qno is None or not (1 <= qno <= 40):
        return None
    has_digit = any(c.isdigit() for c in raw_num)
    # 严格门禁: 必须恰好接续上一题号 (如 14 -> I5.=15), 或至少含一位数字且递增
    if (prev_qno > 0 and qno == prev_qno + 1) or (has_digit and (prev_qno == 0 or qno > prev_qno)):
        fixed = f"{qno}{sep}" + txt[mf.end():]
        return qno, fixed
    return None


def _extract_caption_anchors(ln: dict[str, Any]) -> list[dict[str, Any]]:
    """识别『第12题图』『第13题图』等配图图注行, 返回带横坐标的锚点列表."""
    txt = ln.get("text", "").strip()
    matches = list(_DIAG_CAP_RE.finditer(txt))
    if not matches:
        return []
    residual = _DIAG_CAP_RE.sub("", txt)
    residual = re.sub(r"[\s\(\)\[\]（）【】·,，、\.]", "", residual)
    if len(residual) > 4:
        return []
    anchors: list[dict[str, Any]] = []
    spans = ln.get("spans") or []
    for sp in spans:
        for m in _DIAG_CAP_RE.finditer(sp.get("text", "")):
            qno = _norm_ocr_qno(m.group(1))
            if qno is not None:
                anchors.append({
                    "q_no": str(qno),
                    "x0": float(sp["x0"]),
                    "x1": float(sp["x1"]),
                    "y0": float(sp["y0"]),
                    "y1": float(sp["y1"]),
                })
    if len(anchors) != len(matches):
        # 单个 span 内粘连多个图注时按字符比例估算横坐标
        anchors = []
        lx0, lx1 = float(ln["x0"]), float(ln["x1"])
        span_w = max(0.05, lx1 - lx0)
        tlen = max(1, len(txt))
        for m in matches:
            qno = _norm_ocr_qno(m.group(1))
            if qno is not None:
                cx0 = lx0 + span_w * (m.start() / tlen)
                cx1 = lx0 + span_w * (m.end() / tlen)
                anchors.append({"q_no": str(qno), "x0": cx0, "x1": cx1, "y0": float(ln["y0"]), "y1": float(ln["y1"])})
    return anchors


def _split_lines_to_questions(lines: list[dict[str, Any]], *, has_diagrams: bool = False, img_ranges: list[tuple[float, float]] | None = None) -> list[dict[str, Any]]:
    """按题号将坐标文本行聚合成题目, 支持页底『第N题图』自动分列归位与顺序题号纠偏."""
    if not lines:
        return []

    # 1) 预扫『第N题图』图注行, 剥离页底横排多图区并生成各题配图框 diagram_box
    cap_line_idxs: set[int] = set()
    cap_rows: list[tuple[float, float, list[dict[str, Any]]]] = []
    for idx, ln in enumerate(lines):
        ancs = _extract_caption_anchors(ln)
        if ancs:
            cap_line_idxs.add(idx)
            cap_rows.append((float(ln["y0"]), float(ln["y1"]), ancs))

    # 合并同一水平排的图注行 (y0 相差 < 0.035)
    merged_cap_rows: list[dict[str, Any]] = []
    for ry0, ry1, ancs in sorted(cap_rows, key=lambda r: r[0]):
        if merged_cap_rows and abs(ry0 - merged_cap_rows[-1]["y0"]) < 0.035:
            merged_cap_rows[-1]["y0"] = min(merged_cap_rows[-1]["y0"], ry0)
            merged_cap_rows[-1]["y1"] = max(merged_cap_rows[-1]["y1"], ry1)
            merged_cap_rows[-1]["anchors"].extend(ancs)
        else:
            merged_cap_rows.append({"y0": ry0, "y1": ry1, "anchors": list(ancs)})

    # 识别落在图注区正上方的孤立几何顶点字母碎片 (如 "E 2" / "A B C"), 避免污染最后一题正文
    skip_idxs: set[int] = set(cap_line_idxs)
    diagram_bands: list[tuple[float, float]] = []
    diagram_map: dict[str, list[float]] = {}
    for row in merged_cap_rows:
        cap_y0, cap_y1 = row["y0"], row["y1"]
        # 找到图注区上方最近的一行真实题干/中文文本行作为配图区顶界
        prev_content_y1 = max(0.02, cap_y0 - 0.28)
        for idx, ln in enumerate(lines):
            if idx in cap_line_idxs or float(ln["y0"]) >= cap_y0:
                continue
            txt = ln.get("text", "").strip()
            if not txt or _FOOTER_RE.match(txt):
                continue
            # 距图注很近且仅为极短几何字母/数字的视为图内标注, 排除出正文
            if float(ln["y0"]) >= cap_y0 - 0.25 and _GEOM_NOISE_RE.match(txt):
                skip_idxs.add(idx)
                continue
            prev_content_y1 = max(prev_content_y1, float(ln["y1"]))
        band_top = min(max(0.02, prev_content_y1 + 0.004), max(0.02, cap_y0 - 0.06))
        band_bot = min(0.98, cap_y1 + 0.008)
        diagram_bands.append((band_top, band_bot))
        ancs = sorted(row["anchors"], key=lambda a: (a["x0"] + a["x1"]) / 2.0)
        for k, a in enumerate(ancs):
            if len(ancs) == 1:
                lx = max(0.02, a["x0"] - 0.14)
                rx = min(0.98, a["x1"] + 0.14)
            else:
                lx = 0.02 if k == 0 else max(0.02, (ancs[k - 1]["x1"] + a["x0"]) / 2.0)
                rx = 0.98 if k == len(ancs) - 1 else min(0.98, (a["x1"] + ancs[k + 1]["x0"]) / 2.0)
                if rx - lx < 0.08:
                    cx = (a["x0"] + a["x1"]) / 2.0
                    lx, rx = max(0.02, cx - 0.11), min(0.98, cx + 0.11)
            diagram_map[a["q_no"]] = [round(lx, 4), round(band_top, 4), round(rx, 4), round(band_bot, 4)]

    cur_type = ""
    items: list[dict[str, Any]] = []
    cur_q: dict[str, Any] | None = None

    def flush(next_y0: float | None) -> None:
        nonlocal cur_q
        if not cur_q:
            return
        y0 = max(0.0, cur_q["y0"] - 0.006)
        q_y1 = cur_q["y1"]
        # 如果下方紧邻页底独立配图区, 严格截断在配图区顶界之前, 防止把所有配图打包进最后一题
        band_cap = next_y0
        for bt, _bb in diagram_bands:
            if bt > y0 + 0.012 and (band_cap is None or bt < band_cap):
                band_cap = bt
        upper_bound = (band_cap - 0.004) if (band_cap is not None and band_cap > y0 + 0.015) else 0.95
        for iy0, iy1 in (img_ranges or []):
            if iy0 >= y0 - 0.005 and iy0 < upper_bound and iy1 <= upper_bound + 0.012:
                q_y1 = max(q_y1, min(upper_bound, iy1))
        if band_cap is not None and band_cap > y0 + 0.015:
            y1 = min(1.0, max(q_y1 + 0.004, band_cap - 0.005))
            y1 = min(y1, band_cap - 0.004)
        else:
            y1 = min(0.95, max(q_y1 + 0.016, y0 + 0.06))
        stem = "\n".join(cur_q["texts"]).strip()
        first_line = cur_q["texts"][0] if cur_q["texts"] else ""
        clean_t = re.sub(r"^\s*(?:第\s*)?\d+\s*[\.、．\)）]\s*(?:[\(（]\s*\d+\s*分\s*[\)）]\s*)?", "", first_line).strip()
        title = (clean_t or stem or f"第{cur_q['q_no']}题")[:20]
        item: dict[str, Any] = {
            "q_no": cur_q["q_no"],
            "type": cur_q["type"] or ("解答" if len(stem) > 120 else "选择"),
            "title": title,
            "stem": stem,
            "crop_box": [0.03, round(y0, 4), 0.97, round(max(y0 + 0.025, y1), 4)],
            "mark_status": "clean",
            "source": "ocr",
        }
        if cur_q["q_no"] in diagram_map:
            item["diagram_box"] = diagram_map[cur_q["q_no"]]
        items.append(item)
        cur_q = None

    prev_qno = 0
    for idx, ln in enumerate(lines):
        if idx in skip_idxs:
            continue
        txt = ln["text"].strip()
        if not txt or _FOOTER_RE.match(txt):
            continue
        msec = _SEC_HEAD_RE.match(txt)
        if msec and not _Q_START_RE.match(txt):
            flush(ln["y0"])
            sec_s = msec.group(1)
            if "选择" in sec_s:
                cur_type = "选择"
            elif "填空" in sec_s:
                cur_type = "填空"
            elif any(k in sec_s for k in ("解答", "计算", "证明", "综合")):
                cur_type = "解答"
            continue

        matched = _match_q_start(txt, float(ln.get("x0", 0.0)), prev_qno)
        if matched:
            qno, fixed_txt = matched
            flush(ln["y0"])
            prev_qno = qno
            cur_q = {"q_no": str(qno), "type": cur_type, "texts": [fixed_txt], "y0": ln["y0"], "y1": ln["y1"]}
            continue
        if cur_q is not None:
            cur_q["texts"].append(txt)
            cur_q["y1"] = max(cur_q["y1"], ln["y1"])

    flush(min(0.95, (cur_q["y1"] + 0.06)) if (cur_q and has_diagrams and not diagram_bands) else None)
    if not items:
        all_txt = "\n".join(l["text"] for l in lines).strip()
        y0 = max(0.0, min(l["y0"] for l in lines) - 0.01)
        y1 = min(0.96, max(l["y1"] for l in lines) + 0.02)
        items.append({
            "q_no": "",
            "type": cur_type or "解答",
            "title": (all_txt.splitlines()[0] if all_txt else "本页整段")[:20],
            "stem": all_txt,
            "crop_box": [0.03, round(y0, 4), 0.97, round(max(y0 + 0.05, y1), 4)],
            "mark_status": "clean",
            "source": "ocr",
        })
    return items

def ocr_page_or_box(
    *,
    image_path: Path,
    raw_file_path: Path | None,
    file_type: str,
    page_no: int,
    box: list[float] | None = None,
) -> dict[str, Any]:
    """免 AI 本地离线 OCR 与切题: 支持 PDF 视觉行聚合切题 / RapidOCR 全页切题 / 手动框选单题识别."""
    if box and len(box) >= 4:
        b = [max(0.0, min(1.0, float(x))) for x in box[:4]]
        clip_bytes = crop_page_image_bytes(image_path, b)
        res_single = ocr_single_image_bytes(clip_bytes)
        txt = res_single["text"]
        mq = _Q_START_RE.match(txt.splitlines()[0] if txt else "")
        qno = mq.group(1) if mq else ""
        clean_t = re.sub(r"^\s*(?:第\s*)?\d+\s*[\.、．\)）]\s*", "", txt.splitlines()[0] if txt else "").strip()
        return {
            "engine": f"{res_single['engine']}_crop",
            "questions": [{
                "q_no": qno,
                "type": "选择" if ("A." in txt and "B." in txt) else "解答",
                "title": (clean_t or "框选错题")[:20],
                "stem": txt,
                "crop_box": b,
                "mark_status": "wrong",
                "source": "crop_ocr",
            }],
        }

    if file_type == "pdf" and raw_file_path and raw_file_path.is_file():
        lines, bad_glyphs, total_chars, img_ranges = _extract_pdf_lines_norm(raw_file_path, page_no)
        bad_ratio = bad_glyphs / max(1, total_chars)
        if len(lines) >= 3 and bad_ratio < 0.08:
            return {"engine": "pdf_layout", "questions": _split_lines_to_questions(lines, has_diagrams=True, img_ranges=img_ranges)}
        # 若 PDF 文本层存在大量无法映射的私有字体公式乱码, 自动回退到 RapidOCR 视觉识别
        try:
            img_bytes = image_path.read_bytes()
            r_lines = _run_rapidocr_lines(img_bytes)
            if len(r_lines) >= 2:
                return {"engine": "rapidocr_fallback", "questions": _split_lines_to_questions(r_lines, has_diagrams=True)}
        except Exception:
            pass
        if lines:
            return {"engine": "pdf_layout", "questions": _split_lines_to_questions(lines, has_diagrams=True, img_ranges=img_ranges)}

    img_bytes = image_path.read_bytes()
    lines = _run_rapidocr_lines(img_bytes)
    return {"engine": "rapidocr", "questions": _split_lines_to_questions(lines, has_diagrams=True)}


def parse_page_range(spec: str, total_pages: int) -> list[int]:
    """解析页码范围, 如 '1-6'、'1,3,5-8', 为空时返回全部页码."""
    s = (spec or "").strip()
    if not s or s.lower() in ("all", "全部"):
        return list(range(1, max(1, total_pages) + 1))
    out: list[int] = []
    seen: set[int] = set()
    for part in re.split(r"[,，\s]+", s):
        if not part:
            continue
        if "-" in part or "到" in part or "~" in part:
            segs = re.split(r"[-到~]", part)
            if len(segs) != 2 or not segs[0].strip().isdigit() or not segs[1].strip().isdigit():
                raise ValueError(f"页码格式错误：{part}（请填写如 1-6 或 1,3,5-8）")
            a, b = int(segs[0].strip()), int(segs[1].strip())
            if a > b:
                a, b = b, a
            for p in range(max(1, a), min(total_pages, b) + 1):
                if p not in seen:
                    seen.add(p)
                    out.append(p)
        elif part.isdigit():
            p = int(part)
            if 1 <= p <= total_pages and p not in seen:
                seen.add(p)
                out.append(p)
        else:
            raise ValueError(f"无法识别的页码：{part}")
    if not out:
        raise ValueError(f"所选页码超出范围（共 {total_pages} 页）")
    return out


def export_paper_pages(
    *,
    title: str,
    raw_path: Path | None,
    file_type: str,
    page_images: list[Path],
    pages_list: list[int],
    fmt: str = "pdf",
) -> bytes:
    """按指定页码导出试卷（可去掉后面的答案页）, 支持 PDF 与 DOCX."""
    fmt = (fmt or "pdf").lower().strip()
    if fmt == "docx":
        from docx import Document
        from docx.shared import Inches

        doc = Document()
        doc.add_heading(f"{title}（共导出 {len(pages_list)} 页）", level=1)
        for pno in pages_list:
            img_p = page_images[pno - 1]
            if img_p.is_file():
                doc.add_paragraph(f"第 {pno} 页")
                doc.add_picture(str(img_p), width=Inches(6.2))
        buf = io.BytesIO()
        doc.save(buf)
        return buf.getvalue()

    import fitz

    out_doc = fitz.open()
    if file_type == "pdf" and raw_path and raw_path.is_file():
        with fitz.open(str(raw_path)) as src:
            for pno in pages_list:
                idx = pno - 1
                if 0 <= idx < len(src):
                    out_doc.insert_pdf(src, from_page=idx, to_page=idx)
    else:
        for pno in pages_list:
            img_p = page_images[pno - 1]
            if not img_p.is_file():
                continue
            with Image.open(img_p) as im:
                pw, ph = im.size
            pg = out_doc.new_page(width=pw, height=ph)
            pg.insert_image(pg.rect, filename=str(img_p))
    return out_doc.tobytes(deflate=True)


def export_questions_docx(
    *,
    questions: list[dict[str, Any]],
    chapter_names: dict[int, str],
    get_image_path: Any,
    include_answers: bool = True,
) -> bytes:
    """导出带原题/几何裁剪图片的 Word (.docx) 错题本."""
    from docx import Document
    from docx.shared import Inches, Pt, RGBColor

    doc = Document()
    h = doc.add_heading(f"初中数学错题本（共 {len(questions)} 题）", level=1)
    if not include_answers:
        p = doc.add_paragraph("版本：刷题重做版（已隐藏答案与诊断解析）")
    else:
        p = doc.add_paragraph("版本：复盘精讲版（含题目原图、卷面作答与补救诊断）")
    p.runs[0].font.color.rgb = RGBColor(0x5A, 0x67, 0x72)

    mark_labels = {"wrong": "错题", "partial": "半对", "blank": "空白未做", "starred": "重点标注", "correct": "已做对", "clean": "未标注"}
    for idx, q in enumerate(questions, 1):
        pch = q.get("primary_ch")
        ch_name = chapter_names.get(pch, "综合专题") if pch is not None else "综合专题"
        st_lbl = mark_labels.get(str(q.get("mark_status") or "wrong"), "错题")
        head_txt = f"{idx}. {q.get('title') or '题目'}  [{ch_name} · {st_lbl}]"
        if q.get("exam"):
            head_txt += f"  来源：{q['exam']}"
        hh = doc.add_heading(head_txt, level=2)
        for r in hh.runs:
            r.font.size = Pt(12)

        img_p = get_image_path(q["id"])
        has_img = bool(img_p and Path(img_p).is_file())
        if has_img:
            try:
                with Image.open(img_p) as im:
                    iw, ih = im.size
                width_in = 6.0 if iw > ih * 1.35 else min(5.6, max(3.2, iw / 150.0))
                doc.add_picture(str(img_p), width=Inches(width_in))
            except Exception:
                has_img = False

        # 有原题高清截图时不再重复打印可能带误差的 OCR 文字, 保证公式与几何图 100% 忠实原卷
        stem = str(q.get("text") or q.get("stem") or "").strip()
        if stem and not has_img:
            doc.add_paragraph(stem)

        if include_answers:
            if q.get("student_attempt"):
                ap = doc.add_paragraph(f"卷面作答：{q['student_attempt']}")
                ap.runs[0].font.color.rgb = RGBColor(0xB4, 0x53, 0x09)
            dg = q.get("diagnosis") or {}
            if dg.get("error_step") or dg.get("remedy"):
                dp = doc.add_paragraph(f"失分归因：{dg.get('error_step') or ''}  |  补救建议：{dg.get('remedy') or ''}")
                dp.runs[0].font.color.rgb = RGBColor(0xB9, 0x1C, 0x1C)
            if q.get("answer"):
                ans_p = doc.add_paragraph(f"参考答案：{q['answer']}")
                ans_p.runs[0].font.color.rgb = RGBColor(0x0F, 0x76, 0x6E)

    buf = io.BytesIO()
    doc.save(buf)
    return buf.getvalue()
