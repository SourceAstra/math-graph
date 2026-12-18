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

from PIL import Image, ImageDraw

MAX_DOCX_BYTES = 8 * 1024 * 1024
IMAGE_EXTS = {".png", ".jpg", ".jpeg", ".webp"}
_OCR_LOCK = threading.Lock()
_OCR_ENGINE: Any = None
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

    img = Image.open(io.BytesIO(data))
    p = folder / "page_1.jpg"
    _save_jpeg(img, p, max_side=1600)
    return "image", raw_path, [{"page_no": 1, "image_path": str(p), "text": ""}]


def _get_ocr_engine() -> Any:
    global _OCR_ENGINE
    if _OCR_ENGINE is None:
        with _OCR_LOCK:
            if _OCR_ENGINE is None:
                from rapidocr_onnxruntime import RapidOCR
                _OCR_ENGINE = RapidOCR()
    return _OCR_ENGINE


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


def _extract_pdf_lines_norm(raw_pdf: Path, page_no: int) -> list[dict[str, Any]]:
    import fitz

    if not raw_pdf.is_file():
        return []
    lines_out: list[dict[str, Any]] = []
    with fitz.open(str(raw_pdf)) as doc:
        if page_no < 1 or page_no > len(doc):
            return []
        page = doc[page_no - 1]
        pw = max(1.0, float(page.rect.width))
        ph = max(1.0, float(page.rect.height))
        raw = page.get_text("dict")
        for blk in raw.get("blocks", []):
            if blk.get("type") != 0:
                continue
            for ln in blk.get("lines", []):
                txt = "".join(sp.get("text", "") for sp in ln.get("spans", [])).strip()
                if not txt:
                    continue
                bx0, by0, bx1, by1 = ln.get("bbox", (0, 0, pw, ph))
                lines_out.append({
                    "text": txt,
                    "x0": max(0.0, bx0 / pw),
                    "y0": max(0.0, by0 / ph),
                    "x1": min(1.0, bx1 / pw),
                    "y1": min(1.0, by1 / ph),
                })
    lines_out.sort(key=lambda r: (round(r["y0"], 3), round(r["x0"], 3)))
    return lines_out


def _run_rapidocr_lines(img_bytes: bytes) -> list[dict[str, Any]]:
    with Image.open(io.BytesIO(img_bytes)) as im:
        w, h = max(1, im.size[0]), max(1, im.size[1])
    res, _ = _get_ocr_engine()(img_bytes)
    lines_out: list[dict[str, Any]] = []
    for item in (res or []):
        if not item or len(item) < 2:
            continue
        pts, txt = item[0], str(item[1] or "").strip()
        if not txt or not pts:
            continue
        xs = [float(p[0]) for p in pts]
        ys = [float(p[1]) for p in pts]
        lines_out.append({
            "text": txt,
            "x0": max(0.0, min(xs) / w),
            "y0": max(0.0, min(ys) / h),
            "x1": min(1.0, max(xs) / w),
            "y1": min(1.0, max(ys) / h),
        })
    lines_out.sort(key=lambda r: (round(r["y0"], 3), round(r["x0"], 3)))
    return lines_out


def _split_lines_to_questions(lines: list[dict[str, Any]], *, has_diagrams: bool = False) -> list[dict[str, Any]]:
    """按题号将坐标文本行聚合成题目, 并将下一题之前的全部图/选项划入该题 crop_box."""
    if not lines:
        return []
    cur_type = ""
    items: list[dict[str, Any]] = []
    cur_q: dict[str, Any] | None = None

    def flush(next_y0: float | None) -> None:
        nonlocal cur_q
        if not cur_q:
            return
        y0 = max(0.0, cur_q["y0"] - 0.008)
        if next_y0 is not None and next_y0 > cur_q["y1"]:
            y1 = min(1.0, next_y0 - 0.004)
        else:
            y1 = min(1.0, max(cur_q["y1"] + 0.015, y0 + 0.08))
        stem = "\n".join(cur_q["texts"]).strip()
        first_line = cur_q["texts"][0] if cur_q["texts"] else ""
        clean_t = re.sub(r"^\s*(?:第\s*)?\d+\s*[\.、．\)）]\s*(?:[\(（]\s*\d+\s*分\s*[\)）]\s*)?", "", first_line).strip()
        title = (clean_t or stem or f"第{cur_q['q_no']}题")[:18]
        items.append({
            "q_no": cur_q["q_no"],
            "type": cur_q["type"] or ("解答" if len(stem) > 120 else "选择"),
            "title": title,
            "stem": stem,
            "crop_box": [0.03, round(y0, 4), 0.97, round(max(y0 + 0.04, y1), 4)],
            "mark_status": "clean",
            "source": "ocr",
        })
        cur_q = None

    prev_qno = 0
    for ln in lines:
        txt = ln["text"].strip()
        if not txt:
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

        mq = _Q_START_RE.match(txt)
        if mq:
            qno = int(mq.group(1))
            if 1 <= qno <= 40 and (cur_q is None or qno == prev_qno + 1 or qno >= prev_qno):
                flush(ln["y0"])
                prev_qno = qno
                cur_q = {"q_no": str(qno), "type": cur_type, "texts": [txt], "y0": ln["y0"], "y1": ln["y1"]}
                continue
        if cur_q is not None:
            cur_q["texts"].append(txt)
            cur_q["y1"] = max(cur_q["y1"], ln["y1"])

    flush(min(0.99, (cur_q["y1"] + 0.08)) if (cur_q and has_diagrams) else None)
    if not items:
        all_txt = "\n".join(l["text"] for l in lines).strip()
        y0 = max(0.0, min(l["y0"] for l in lines) - 0.01)
        y1 = min(1.0, max(l["y1"] for l in lines) + 0.02)
        items.append({
            "q_no": "",
            "type": cur_type or "解答",
            "title": (all_txt.splitlines()[0] if all_txt else "本页整段")[:18],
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
    """免 AI 本地离线 OCR 与切题: 支持 PDF 坐标切题 / RapidOCR 全页切题 / 手动框选单题识别."""
    if box and len(box) >= 4:
        b = [max(0.0, min(1.0, float(x))) for x in box[:4]]
        clip_bytes = crop_page_image_bytes(image_path, b)
        lines = _run_rapidocr_lines(clip_bytes)
        txt = "\n".join(l["text"] for l in lines).strip()
        mq = _Q_START_RE.match(txt.splitlines()[0] if txt else "")
        qno = mq.group(1) if mq else ""
        clean_t = re.sub(r"^\s*(?:第\s*)?\d+\s*[\.、．\)）]\s*", "", txt.splitlines()[0] if txt else "").strip()
        return {
            "engine": "rapidocr_crop",
            "questions": [{
                "q_no": qno,
                "type": "选择" if ("A." in txt and "B." in txt) else "解答",
                "title": (clean_t or "框选错题")[:18],
                "stem": txt,
                "crop_box": b,
                "mark_status": "wrong",
                "source": "crop_ocr",
            }],
        }

    if file_type == "pdf" and raw_file_path and raw_file_path.is_file():
        lines = _extract_pdf_lines_norm(raw_file_path, page_no)
        if len(lines) >= 3:
            return {"engine": "pdf_layout", "questions": _split_lines_to_questions(lines, has_diagrams=True)}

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

        stem = str(q.get("text") or q.get("stem") or "").strip()
        if stem:
            doc.add_paragraph(stem)

        img_p = get_image_path(q["id"])
        if img_p and Path(img_p).is_file():
            try:
                with Image.open(img_p) as im:
                    iw, ih = im.size
                width_in = 5.8 if iw > ih * 1.4 else min(5.5, max(3.0, iw / 160.0))
                doc.add_picture(str(img_p), width=Inches(width_in))
            except Exception:
                pass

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
