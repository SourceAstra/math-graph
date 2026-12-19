"""本地桌面服务端: SQLite(FTS5) 知识库 + PDF/DOCX 原卷入库 + 零 CORS 模型代理."""
from __future__ import annotations

import argparse
import base64
import io
import hashlib
import json
import os
import platform
import shutil
import socket
import sys
import threading
import time
import webbrowser
from datetime import datetime
from pathlib import Path
from typing import Any
from urllib.parse import quote, urlsplit

import httpx
import uvicorn
from starlette.applications import Starlette
from starlette.concurrency import run_in_threadpool
from starlette.middleware.base import BaseHTTPMiddleware
from starlette.requests import Request
from starlette.responses import FileResponse, HTMLResponse, JSONResponse, Response
from starlette.routing import Route

_HERE = Path(__file__).resolve().parent
if str(_HERE) not in sys.path:
    sys.path.insert(0, str(_HERE))

from db import AtlasDB, new_id
from paper_ingest import (
    crop_page_image_bytes,
    export_paper_pages,
    export_questions_docx,
    ingest_paper_bytes,
    ingest_paper_images,
    peek_paper_header_text,
    ocr_page_or_box,
    ocr_single_image_bytes,
    parse_page_range,
)

ROOT_DIR = _HERE.parent
APP_INDEX = ROOT_DIR / "app" / "index.html"
CHAPTERS_FILE = ROOT_DIR / "app" / "chapters_base.json"
KG_FILE = ROOT_DIR / "app" / "kg_base.json"
LOG_FILE = ROOT_DIR / "logs" / "runtime.log"
DB = AtlasDB()
_COMPAT_USER_AGENTS: tuple[str, ...] = ("claude-cli/1.0.0", "KimiCLI/1.0")
_SESSION_COOKIE = "math_atlas_session"
_PUBLIC_API_PATHS = {"/api/health", "/api/auth/status", "/api/auth/login", "/api/auth/logout"}
_LOGIN_LOCK = threading.Lock()
_LOGIN_FAILS: dict[str, list[float]] = {}


def _configured_http_proxy() -> str | None:
    for key in ("HTTPS_PROXY", "https_proxy", "HTTP_PROXY", "http_proxy"):
        raw = (os.environ.get(key) or "").strip()
        if raw.startswith(("http://", "https://")):
            return raw
    return None


def _build_async_client(timeout: float, *, target_url: str = "", follow_redirects: bool = True) -> httpx.AsyncClient:
    """统一构造安全 AsyncClient: trust_env=False 避开 ALL_PROXY=socks:// 导致的 httpx ValueError 500."""
    host = (urlsplit(target_url).hostname or "").lower() if target_url else ""
    proxy = None if host in ("127.0.0.1", "localhost", "::1") else _configured_http_proxy()
    return httpx.AsyncClient(
        proxy=proxy,
        trust_env=False,
        timeout=float(timeout),
        follow_redirects=follow_redirects,
    )


def _write_runtime_log(body: str, client: str = "127.0.0.1") -> None:
    try:
        LOG_FILE.parent.mkdir(parents=True, exist_ok=True)
        ts = datetime.now().strftime("%Y-%m-%d %H:%M:%S")
        sep = f"\n── {ts} · {client} ──\n"
        txt = body if body.endswith("\n") else body + "\n"
        with LOG_FILE.open("a", encoding="utf-8") as f:
            f.write(sep + txt)
    except Exception:
        pass


def _mask_key(k: str, proto: str = "") -> str:
    if proto == "ollama" and not k:
        return "本机免密钥"
    s = (k or "").strip()
    if not s:
        return "未配置"
    return "••••" if len(s) <= 8 else f"{s[:4]}…{s[-4:]}"


def _log_event(level: str, tag: str, msg: str, detail: str = "") -> None:
    t = datetime.now().strftime("%H:%M:%S")
    line = f"{t} [{level.upper()}][{tag}] {msg}"
    if detail:
        line += "\n    " + detail.strip().replace("\n", "\n    ")
    _write_runtime_log(line, "desktop")


def _load_seed_kg() -> None:
    import re
    chapters, kg = None, None
    if APP_INDEX.is_file():
        txt = APP_INDEX.read_text(encoding="utf8")
        m_ch = re.search(r"^const CHAPTERS = (\[\{.*?\}\]);$", txt, re.M)
        m_kg = re.search(r"^const KG_BASE = (\{.*?\});$", txt, re.M)
        if m_ch:
            chapters = json.loads(m_ch.group(1))
        if m_kg:
            kg = json.loads(m_kg.group(1))
    if chapters is None and CHAPTERS_FILE.is_file():
        chapters = json.loads(CHAPTERS_FILE.read_text(encoding="utf8"))
    if kg is None and KG_FILE.is_file():
        kg = json.loads(KG_FILE.read_text(encoding="utf8"))
    if chapters and kg:
        DB.seed_kg_base(chapters, kg)


_load_seed_kg()
APP_INFO = {
    "app": "初中数学 · 知识图谱与试卷伴读",
    "version": "0.1.0",
    "date": "2026-12-18",
    "license": "MIT",
    "repo": "https://github.com/SourceAstra/stem-graph",
    "homepage": "https://math.sourceastra.com",
        "release_notes": [
        {
                "title": "v0.1.0（2026-12-19）· 首个公开版本",
                "items": [
                        "核心亮点：纯原生 Canvas + 白名单表达式引擎（无 eval），零 CDN、零 GeoGebra、断网秒开；",
                        "核心亮点：将军饮马对称转直、$|x-a|+|x-b|$ 折线最值、折叠勾股、圆周角、四分位数箱线图、二次函数三参数……几何约束由数学推导实时保证，怎么拖都不会破形；",
                        "核心亮点：每个演示绑定到具体教材小节，学\"2.3 数轴\"时配套演示就在手边；错题也能一键生成专属演示。",
                        "核心亮点：PDF / DOCX / 手机连拍多页整卷导入，原卷每页渲染入库永不丢失；",
                        "核心亮点：AI 自动识别本页题目与红笔批改痕迹，六种作答状态（✗错题 / ◐半对 / □空白 / ★重点 / ✓已做对 / ○新卷）逐题标记与归属章节；",
                        "核心亮点：逐题流水线：问大模型 → 生成动态演示 → 一键收录错题本，本页错题支持一键批量收录。",
                        "核心亮点：待巩固 / 高频重错 / 已掌握三态管理，高频漏洞自动聚合 Top 8，点漏洞即筛题；",
                        "核心亮点：一键批量大模型根因分析（喂教材易错点索引 + 原卷页图识别手写过程），产出**整体丢分规律 → 核心未掌握知识点 Top 定位 → 优先补救路线 → 逐题归因明细**，自动写回错题本与知识图谱；",
                        "核心亮点：每张错题卡自带根因卡片：卡壳点 / 未掌握概念 / 前置漏洞 / 补救建议，可回跳原卷对应页。",
                        "核心亮点：全局 31 章骨架 + 84 概念子网下钻，三条领域泳道（数与代数 / 图形与几何 / 统计与概率），九类关系（先修 / 依赖 / 应用 / 对比 / 迁移 / 主考 / 关联考等）；",
                        "核心亮点：错题与诊断报告里的每个薄弱点都能图谱查前置，直接高亮根因概念位置。",
                        "核心亮点：逐册核对七上(2024秋)到九下，补齐新版《定义 命题 证明》《梯形》《因式分解》《四分位数和箱线图》《等可能条件下的概率》；",
                        "核心亮点：每小节五件套：学习目标 + 核心概念记忆条 + 解题模型 + 典型母题（思路点拨 / 规范解答 / 举一反三）+ 避坑对照表。",
                        "安全与隐私：**登录保护默认开启**：PBKDF2-SHA256 加盐口令 + 30 天 HttpOnly Cookie + 防爆破锁定（同 IP 5 次失败锁 60 秒）+ 一键全端踢下线；",
                        "安全与隐私：**数据物理不出家门**：试卷、错题与学情全部存本机 SQLite（FTS5 全文检索）；API Key 只存本机浏览器或本地库；",
                        "安全与隐私：**运行日志文件**：每次模型请求的地址、耗时、状态码、响应摘录自动追加写入 logs/runtime.log，大模型连不上打开文件即可定位。",
                        "0 大模型费用的日常：电子版 PDF 试卷（< 0.2 秒/页，0 费用）：PyMuPDF 视觉行聚类 + MathType 符号还原 + 插图块自动扩框；",
                        "0 大模型费用的日常：手机拍照切题（0 费用）：本地 Pix2Text 公式引擎（未装自动回退 RapidOCR）+ 32 章关键词自动归类；",
                        "0 大模型费用的日常：导出 Word 刷题卷与错题本：原图优先直接贴高清裁图，公式零误差、几何图不丢失；",
                        "0 大模型费用的日常：AI 按需选配（几分钱级别）：仅跨月考情分析、预测出卷、手写错步诊断时调用自配模型（DeepSeek / 智谱 / Kimi / OpenAI / Gemini / 本地 Ollama 免密钥）。"
                ]
        }
    ],


def _normalize_url(u: str) -> str:
    return (u or "").strip().rstrip("/")


def _detect_protocol(base_url: str, explicit: str = "") -> str:
    e = (explicit or "").strip().lower()
    if e in ("openai", "anthropic", "ollama"):
        return e
    u = _normalize_url(base_url).lower()
    if "anthropic" in u:
        return "anthropic"
    if ":11434" in u or "ollama" in u:
        return "ollama"
    return "openai"


def _extract_err(data: Any, status: int) -> str:
    if isinstance(data, dict):
        err = data.get("error")
        if isinstance(err, str):
            return err
        if isinstance(err, dict) and isinstance(err.get("message"), str):
            return err["message"]
        for k in ("message", "msg"):
            if isinstance(data.get(k), str):
                return data[k]
    return f"HTTP {status}"


def _build_parts(content: Any, proto: str) -> Any:
    if isinstance(content, str):
        return content
    if not isinstance(content, list):
        return str(content or "")
    resolved: list[dict[str, Any]] = []
    has_img = False
    for part in content:
        if not isinstance(part, dict):
            continue
        if part.get("type") == "image_ref":
            p = DB.get_page_image_path(str(part.get("paper_id") or ""), int(part.get("page_no") or 1))
            if p and p.is_file():
                b64 = base64.b64encode(p.read_bytes()).decode("ascii")
                resolved.append({"type": "image_data", "dataUrl": f"data:image/jpeg;base64,{b64}"})
                has_img = True
        else:
            if part.get("type") == "image_data" and part.get("dataUrl"):
                has_img = True
            resolved.append(part)

    if not has_img and proto != "anthropic":
        return "\n".join(str(p.get("text") or "") for p in resolved)
    out = []
    for p in resolved:
        if p.get("type") != "image_data":
            out.append({"type": "text", "text": str(p.get("text") or "")})
        elif proto == "anthropic":
            url = str(p.get("dataUrl") or "")
            mime, b64 = "image/jpeg", ""
            if url.startswith("data:") and ";base64," in url:
                hdr, b64 = url.split(";base64,", 1)
                mime = hdr[5:] or mime
            out.append({"type": "image", "source": {"type": "base64", "media_type": mime, "data": b64}})
        else:
            out.append({"type": "image_url", "image_url": {"url": str(p.get("dataUrl") or "")}})
    return out


async def _invoke_llm(model: dict[str, Any], system: str, messages: list[dict[str, Any]], max_tokens: int | None = None, timeout: int | None = None, usage_app: str = "other") -> str:
    if usage_app != "connection_test":
        await run_in_threadpool(DB.check_budget)
    url = _normalize_url(str(model.get("base_url") or ""))
    parsed = urlsplit(url)
    if parsed.scheme not in ("http", "https") or not parsed.netloc:
        raise ValueError("服务地址无效")
    model_id = str(model.get("model_id") or "").strip()
    if not model_id:
        raise ValueError("未填写模型 ID")
    proto = _detect_protocol(url, str(model.get("protocol") or ""))
    api_key = str(model.get("api_key") or "").strip()
    if proto != "ollama" and not api_key:
        raise ValueError("未配置 API Key")

    headers = {"Content-Type": "application/json"}
    cfg_tok = int(model.get("max_output_tokens") or 16384)
    max_tok = int(max_tokens) if usage_app == "connection_test" and max_tokens else max(int(max_tokens or 0), cfg_tok)
    payload: dict[str, Any] = {"model": model_id}

    if proto == "anthropic":
        endpoint = url if url.endswith("/messages") else (f"{url}/messages" if url.endswith("/v1") else f"{url}/v1/messages")
        headers.update({"x-api-key": api_key, "anthropic-version": "2023-06-01"})
        payload["max_tokens"] = max_tok
        if system:
            payload["system"] = system
        payload["messages"] = [{"role": m["role"], "content": _build_parts(m["content"], "anthropic")} for m in messages]
    else:
        has_path = bool(parsed.path.strip("/"))
        endpoint = (
            url if url.endswith("/chat/completions")
            else f"{url}/v1/chat/completions" if ((proto == "ollama" and not url.endswith("/v1") and "/v1/" not in url) or not has_path)
            else f"{url}/chat/completions"
        )
        if api_key:
            headers["Authorization"] = f"Bearer {api_key}"
        tok_field = "max_completion_tokens" if parsed.hostname == "api.openai.com" else "max_tokens"
        payload[tok_field] = max_tok
        msgs = [{"role": "system", "content": system}] if system else []
        msgs.extend({"role": m["role"], "content": _build_parts(m["content"], proto)} for m in messages)
        payload["messages"] = msgs

    _log_event("info", "LLM请求", f"{model.get('label') or model_id} → {endpoint}（超时 {int(timeout or model.get('timeout_seconds') or 90)}s，Key {_mask_key(api_key, proto)}）")
    t0 = time.monotonic()
    req_timeout = float(timeout or model.get("timeout_seconds") or 90)
    ua_candidates: list[str] = [""]
    if proto == "anthropic" or "coding" in url.lower():
        ua_candidates = ["claude-cli/1.0.0", "", "KimiCLI/1.0"]
    resp = None
    try:
        async with _build_async_client(req_timeout, target_url=endpoint, follow_redirects=True) as client:
            for idx, ua in enumerate(ua_candidates):
                req_hdr = dict(headers)
                if ua:
                    req_hdr["User-Agent"] = ua
                resp = await client.post(endpoint, headers=req_hdr, json=payload)
                if resp.status_code != 403 or idx == len(ua_candidates) - 1:
                    break
    except Exception as exc:
        _log_event("err", "LLM网络", f"{endpoint} 异常：{exc}")
        raise ValueError(f"无法连接 {endpoint}：{exc}") from exc
    elapsed_ms = int((time.monotonic() - t0) * 1000)
    try:
        data = resp.json()
    except ValueError:
        data = None
    if resp.status_code >= 400:
        err_msg = f"HTTP {resp.status_code}：{_extract_err(data, resp.status_code)}"
        _log_event("err", "LLM响应", f"{resp.status_code} {elapsed_ms}ms {endpoint}", resp.text[:600])
        raise ValueError(err_msg)
    if not isinstance(data, dict):
        _log_event("err", "LLM响应", f"非JSON响应 {elapsed_ms}ms {endpoint}", resp.text[:400])
        raise ValueError("模型响应不是有效的 JSON")

    if proto == "anthropic":
        blocks = data.get("content") or []
        text = "".join(b.get("text", "") for b in blocks if isinstance(b, dict) and b.get("type") == "text").strip()
        if not text:
            raise ValueError("模型未返回文本内容")
        await run_in_threadpool(DB.record_usage, model, usage_app, data.get("usage"))
        return text
    choices = data.get("choices") or []
    msg = choices[0].get("message") if choices and isinstance(choices[0], dict) else None
    text = str(msg.get("content") or "").strip() if isinstance(msg, dict) else ""
    if not text:
        if isinstance(msg, dict) and msg.get("reasoning_content"):
            raise ValueError("模型仅返回思考过程(content 为空)，请增大输出上限或换用非推理模型")
        raise ValueError("模型未返回文本内容")
    await run_in_threadpool(DB.record_usage, model, usage_app, data.get("usage"))
    return text


async def index_page(_: Request) -> HTMLResponse:
    if not APP_INDEX.is_file():
        return HTMLResponse("未找到 app/index.html，请先运行 python3 app/build.py", status_code=404)
    return HTMLResponse(APP_INDEX.read_text(encoding="utf-8"))


async def health(_: Request) -> JSONResponse:
    import shutil
    return JSONResponse({
        "ok": True,
        "mode": "desktop",
        "fts5": True,
        "data_dir": str(DB.data_dir),
        "docx_office": bool(shutil.which("soffice") or shutil.which("libreoffice")),
    })


async def papers_collection(request: Request) -> JSONResponse:
    return JSONResponse({"papers": await run_in_threadpool(DB.list_papers)})



async def peek_paper_header(request: Request) -> JSONResponse:
    form = await request.form()
    up = form.get("file")
    if up is None or not hasattr(up, "read"):
        return JSONResponse({"ok": True, "header_text": ""})
    fname = str(getattr(up, "filename", "") or "paper.jpg")
    raw = await up.read()
    try:
        txt = await run_in_threadpool(peek_paper_header_text, fname, raw)
        return JSONResponse({"ok": True, "header_text": txt})
    except Exception:
        return JSONResponse({"ok": True, "header_text": ""})


async def upload_paper(request: Request) -> JSONResponse:
    form = await request.form()
    uploads = [u for u in form.getlist("files") if hasattr(u, "read")]
    if not uploads:
        up = form.get("file")
        if up is not None and hasattr(up, "read"):
            uploads = [up]
    if not uploads:
        return JSONResponse({"error": "请上传试卷文件或照片"}, status_code=422)
    first_fname = str(getattr(uploads[0], "filename", "") or "paper.jpg")
    title = str(form.get("title") or Path(first_fname).stem).strip() or Path(first_fname).stem
    exam_type = str(form.get("exam_type") or "").strip()
    grade = str(form.get("grade") or "").strip()
    province = str(form.get("province") or "").strip()
    city = str(form.get("city") or "").strip()
    district = str(form.get("district") or "").strip()
    school = str(form.get("school") or "").strip()
    academic_year = str(form.get("academic_year") or "").strip()
    missing = []
    if not exam_type:
        missing.append("考试类型")
    if not province:
        missing.append("省份")
    if not city:
        missing.append("城市")
    if not district:
        missing.append("区县")
    if missing:
        return JSONResponse({"error": "请先补全必填项：" + "、".join(missing)}, status_code=422)
    force = str(form.get("force") or "").strip() == "1"
    pid = new_id("p_")
    try:
        if len(uploads) > 1:
            imgs: list[tuple[str, bytes]] = []
            hasher = hashlib.sha256()
            for idx, u in enumerate(uploads, 1):
                b = await u.read()
                hasher.update(b)
                imgs.append((str(getattr(u, "filename", "") or f"page_{idx}.jpg"), b))
            content_hash = hasher.hexdigest()
            if not force:
                dup = await run_in_threadpool(
                    DB.find_duplicate_paper, content_hash=content_hash, title=title, grade=grade, exam_type=exam_type
                )
                if dup:
                    return JSONResponse(
                        {"error": f"试卷「{dup['title']}」已在试卷库中，无需重复上传", "duplicate": True, "existing_paper": dup},
                        status_code=409,
                    )
            fname = f"{title}({len(imgs)}页拍照).jpg"
            ftype, raw_path, pages = await run_in_threadpool(
                ingest_paper_images, paper_id=pid, images=imgs, papers_dir=DB.papers_dir
            )
        else:
            raw = await uploads[0].read()
            content_hash = hashlib.sha256(raw).hexdigest()
            if not force:
                dup = await run_in_threadpool(
                    DB.find_duplicate_paper, content_hash=content_hash, title=title, grade=grade, exam_type=exam_type
                )
                if dup:
                    return JSONResponse(
                        {"error": f"试卷「{dup['title']}」已在试卷库中，无需重复上传", "duplicate": True, "existing_paper": dup},
                        status_code=409,
                    )
            fname = first_fname
            ftype, raw_path, pages = await run_in_threadpool(
                ingest_paper_bytes, paper_id=pid, file_name=fname, data=raw, papers_dir=DB.papers_dir
            )
        rec = await run_in_threadpool(
            DB.save_paper,
            paper_id=pid, title=title, exam_type=exam_type, grade=grade,
            province=province, city=city, district=district, school=school, academic_year=academic_year,
            file_type=ftype, file_name=fname, file_path=str(raw_path), content_hash=content_hash, pages=pages,
        )
        return JSONResponse({"ok": True, "paper": rec})
    except Exception as exc:
        return JSONResponse({"error": str(exc)}, status_code=422)


async def paper_detail(request: Request) -> JSONResponse:
    pid = request.path_params["pid"]
    if request.method == "DELETE":
        ok = await run_in_threadpool(DB.delete_paper, pid)
        return JSONResponse({"ok": ok}, status_code=200 if ok else 404)
    if request.method == "PATCH":
        body = await request.json()
        p = await run_in_threadpool(
            DB.update_paper,
            pid,
            title=body.get("title"),
            exam_type=body.get("exam_type"),
            grade=body.get("grade"),
            province=body.get("province"),
            city=body.get("city"),
            district=body.get("district"),
            school=body.get("school"),
            academic_year=body.get("academic_year"),
        )
        return JSONResponse({"ok": True, "paper": p} if p else {"error": "试卷不存在"}, status_code=200 if p else 404)
    p = await run_in_threadpool(DB.get_paper, pid)
    return JSONResponse(p or {"error": "试卷不存在"}, status_code=200 if p else 404)


async def paper_page_image(request: Request) -> Any:
    pid = request.path_params["pid"]
    pno = int(request.path_params["page_no"])
    p = await run_in_threadpool(DB.get_page_image_path, pid, pno)
    if not p:
        return JSONResponse({"error": "页面不存在"}, status_code=404)
    return FileResponse(p, media_type="image/jpeg")


async def paper_raw_file(request: Request) -> Any:
    pid = request.path_params["pid"]
    res = await run_in_threadpool(DB.get_paper_raw_path, pid)
    if not res:
        return JSONResponse({"error": "原文件不存在"}, status_code=404)
    path, name = res
    return FileResponse(path, filename=name)


def _chapter_map() -> dict[int, str]:
    try:
        g = DB.get_kg_graph()
        out: dict[int, str] = {}
        for n in g.get("nodes") or []:
            if n.get("kind") == "chapter" and n.get("ch") is not None:
                out[int(n["ch"])] = str(n.get("label") or "")
        return out
    except Exception:
        return {}


async def ocr_image_endpoint(request: Request) -> JSONResponse:
    """免大模型本地单题拍照识别 (优先 Pix2Text 含公式, 未安装自动回退 RapidOCR)."""
    body = await request.json()
    img_data = str((body or {}).get("image_data") or "").strip()
    if not img_data:
        return JSONResponse({"error": "请提供题目图片"}, status_code=400)
    raw_b = _decode_data_url(img_data)
    if not raw_b:
        return JSONResponse({"error": "图片数据无效"}, status_code=400)
    try:
        res = await run_in_threadpool(ocr_single_image_bytes, raw_b)
    except Exception as e:
        return JSONResponse({"error": f"本地识字失败：{e}"}, status_code=500)
    return JSONResponse(res)


async def paper_page_ocr(request: Request) -> JSONResponse:
    pid = request.path_params["pid"]
    pno = int(request.path_params["page_no"])
    body = await request.json() if (request.headers.get("content-length") or "0") != "0" else {}
    paper = await run_in_threadpool(DB.get_paper, pid)
    img_path = await run_in_threadpool(DB.get_page_image_path, pid, pno)
    if not paper or not img_path:
        return JSONResponse({"error": "试卷页面不存在"}, status_code=404)
    raw_res = await run_in_threadpool(DB.get_paper_raw_path, pid)
    raw_path = raw_res[0] if raw_res else None
    box = body.get("box") if isinstance(body, dict) else None
    try:
        res = await run_in_threadpool(
            ocr_page_or_box,
            image_path=img_path,
            raw_file_path=raw_path,
            file_type=str(paper.get("file_type") or "pdf"),
            page_no=pno,
            box=box,
        )
        return JSONResponse({"ok": True, **res})
    except Exception as exc:
        _log_event("err", "离线OCR", f"{pid} P{pno} 失败：{exc}")
        return JSONResponse({"ok": False, "error": str(exc)}, status_code=422)


async def paper_page_crop(request: Request) -> Response:
    pid = request.path_params["pid"]
    pno = int(request.path_params["page_no"])
    img_path = await run_in_threadpool(DB.get_page_image_path, pid, pno)
    if not img_path:
        return JSONResponse({"error": "页面不存在"}, status_code=404)
    raw_box = (request.query_params.get("box") or "").split(",")
    try:
        box = [float(x) for x in raw_box[:4]]
        if len(box) != 4:
            raise ValueError("需要 4 个坐标值")
        data = await run_in_threadpool(crop_page_image_bytes, img_path, box)
        return Response(data, media_type="image/jpeg")
    except Exception as exc:
        return JSONResponse({"error": str(exc)}, status_code=400)


async def paper_export_endpoint(request: Request) -> Response:
    pid = request.path_params["pid"]
    paper = await run_in_threadpool(DB.get_paper, pid)
    if not paper:
        return JSONResponse({"error": "试卷不存在"}, status_code=404)
    pages_spec = request.query_params.get("pages") or ""
    fmt = (request.query_params.get("format") or "pdf").lower().strip()
    total = int(paper.get("page_count") or len(paper.get("pages") or []) or 1)
    try:
        pages_list = parse_page_range(pages_spec, total)
        raw_res = await run_in_threadpool(DB.get_paper_raw_path, pid)
        raw_path = raw_res[0] if raw_res else None
        page_images = [Path(pg["image_path"]) for pg in (paper.get("pages") or [])]
        out_bytes = await run_in_threadpool(
            export_paper_pages,
            title=str(paper.get("title") or "试卷"),
            raw_path=raw_path,
            file_type=str(paper.get("file_type") or "pdf"),
            page_images=page_images,
            pages_list=pages_list,
            fmt=fmt,
        )
        ext = "docx" if fmt == "docx" else "pdf"
        mime = "application/vnd.openxmlformats-officedocument.wordprocessingml.document" if ext == "docx" else "application/pdf"
        fname = quote(f"{paper.get('title') or '试卷'}_P{pages_list[0]}-{pages_list[-1]}.{ext}")
        return Response(out_bytes, media_type=mime, headers={"Content-Disposition": f"attachment; filename*=UTF-8''{fname}"})
    except Exception as exc:
        return JSONResponse({"error": str(exc)}, status_code=400)


async def question_image_endpoint(request: Request) -> Any:
    qid = request.path_params["qid"]
    p = await run_in_threadpool(DB.get_question_image_path, qid)
    if not p:
        return JSONResponse({"error": "题目图片不存在"}, status_code=404)
    return FileResponse(p, media_type="image/jpeg")


async def questions_export_docx_endpoint(request: Request) -> Response:
    qp = request.query_params
    ch = int(qp["ch"]) if qp.get("ch", "").isdigit() else None
    mastery = qp.get("mastery") or None
    if mastery not in ("todo", "ok"):
        mastery = None
    include_answers = qp.get("include_answers", "1") not in ("0", "false", "no")
    raw_pids = (qp.get("paper_ids") or "").strip()
    paper_ids = [x.strip() for x in raw_pids.split(",") if x.strip()] if raw_pids else None
    items = await run_in_threadpool(DB.list_questions, paper_ids=paper_ids, ch=ch, mastery=mastery)
    if qp.get("repeat") == "1":
        items = [x for x in items if (x.get("wrong_count") or 0) >= 2]
    ch_map = await run_in_threadpool(_chapter_map)
    try:
        out_bytes = await run_in_threadpool(
            export_questions_docx,
            questions=items,
            chapter_names=ch_map,
            get_image_path=DB.get_question_image_path,
            include_answers=include_answers,
        )
        tag = "解析版" if include_answers else "刷题版"
        prefix = (qp.get("label") or "").strip() or "初中数学错题本"
        fname = quote(f"{prefix}_{tag}_{len(items)}题.docx")
        return Response(
            out_bytes,
            media_type="application/vnd.openxmlformats-officedocument.wordprocessingml.document",
            headers={"Content-Disposition": f"attachment; filename*=UTF-8''{fname}"},
        )
    except Exception as exc:
        return JSONResponse({"error": str(exc)}, status_code=500)


async def questions_collection(request: Request) -> JSONResponse:
    if request.method == "GET":
        qp = request.query_params
        ch = int(qp["ch"]) if qp.get("ch", "").isdigit() else None
        items = await run_in_threadpool(
            DB.list_questions, paper_id=qp.get("paper_id") or None, ch=ch, mastery=qp.get("mastery") or None
        )
        return JSONResponse({"questions": items})
    body = await request.json()
    saved = await run_in_threadpool(DB.save_question, body)
    return JSONResponse({"ok": True, "question": saved})


async def question_mastery(request: Request) -> JSONResponse:
    qid = request.path_params["qid"]
    updated = await run_in_threadpool(DB.toggle_mastery, qid)
    if not updated:
        return JSONResponse({"error": "题目不存在"}, status_code=404)
    return JSONResponse({"ok": True, "question": updated})


async def question_diagnosis(request: Request) -> JSONResponse:
    qid = request.path_params["qid"]
    body = await request.json()
    updated = await run_in_threadpool(
        DB.save_question_diagnosis, qid, body.get("diagnosis") or {}, body.get("student_attempt")
    )
    if not updated:
        return JSONResponse({"error": "题目不存在"}, status_code=404)
    return JSONResponse({"ok": True, "question": updated})


async def question_delete(request: Request) -> JSONResponse:
    ok = await run_in_threadpool(DB.delete_question, request.path_params["qid"])
    return JSONResponse({"ok": ok})


async def search_endpoint(request: Request) -> JSONResponse:
    q = (request.query_params.get("q") or "").strip()
    res = await run_in_threadpool(DB.search_all, q)
    return JSONResponse(res)


async def runtime_log_endpoint(request: Request) -> Response:
    cfg = await run_in_threadpool(DB.get_auth_config)
    if cfg["enabled"]:
        tok = request.cookies.get(_SESSION_COOKIE, "")
        if not await run_in_threadpool(DB.verify_session_token, tok):
            return Response(status_code=204)
    body = (await request.body()).decode("utf-8", "replace")
    host = request.client.host if request.client else "127.0.0.1"
    await run_in_threadpool(_write_runtime_log, body, host)
    return Response(status_code=204)


def _client_ip(request: Request) -> str:
    fwd = (request.headers.get("x-forwarded-for") or "").split(",")[0].strip()
    return fwd or (request.client.host if request.client else "unknown")


def _check_rate_limit(ip: str) -> int:
    now = time.monotonic()
    with _LOGIN_LOCK:
        ts_list = [t for t in _LOGIN_FAILS.get(ip, []) if now - t < 60.0]
        _LOGIN_FAILS[ip] = ts_list
        if len(ts_list) >= 5:
            return max(1, int(60.0 - (now - ts_list[0])))
        return 0


def _record_login_fail(ip: str, ok: bool) -> None:
    now = time.monotonic()
    with _LOGIN_LOCK:
        if ok:
            _LOGIN_FAILS.pop(ip, None)
        else:
            ts_list = [t for t in _LOGIN_FAILS.get(ip, []) if now - t < 60.0]
            ts_list.append(now)
            _LOGIN_FAILS[ip] = ts_list


async def auth_status(request: Request) -> JSONResponse:
    cfg = await run_in_threadpool(DB.get_auth_config)
    if not cfg["enabled"]:
        return JSONResponse({"enabled": False, "authenticated": True, "username": cfg["username"], "is_default_creds": cfg["is_default_creds"]})
    tok = request.cookies.get(_SESSION_COOKIE, "")
    authed_user = await run_in_threadpool(DB.verify_session_token, tok)
    return JSONResponse({
        "enabled": True,
        "authenticated": bool(authed_user),
        "username": authed_user or "",
        "is_default_creds": cfg["is_default_creds"],
    })


async def auth_login(request: Request) -> JSONResponse:
    ip = _client_ip(request)
    wait_sec = _check_rate_limit(ip)
    if wait_sec > 0:
        return JSONResponse({"ok": False, "error": f"密码尝试次数过多，请 {wait_sec} 秒后再试"}, status_code=429)
    body = await request.json()
    username = str(body.get("username") or "").strip()
    password = str(body.get("password") or "")
    ok = await run_in_threadpool(DB.verify_auth_credentials, username, password)
    _record_login_fail(ip, ok)
    if not ok:
        _log_event("err", "安全登录", f"来源 {ip} 登录失败（用户名 {username or '<空>'}）")
        return JSONResponse({"ok": False, "error": "用户名或密码错误"}, status_code=401)
    token = await run_in_threadpool(DB.sign_session_token, username)
    _log_event("ok", "安全登录", f"来源 {ip} 登录成功（{username}）")
    cfg = await run_in_threadpool(DB.get_auth_config)
    resp = JSONResponse({"ok": True, "enabled": cfg["enabled"], "authenticated": True, "username": username, "is_default_creds": cfg["is_default_creds"]})
    resp.set_cookie(_SESSION_COOKIE, token, max_age=30 * 86400, httponly=True, samesite="lax", path="/")
    return resp


async def auth_logout(_: Request) -> JSONResponse:
    resp = JSONResponse({"ok": True})
    resp.delete_cookie(_SESSION_COOKIE, path="/")
    return resp


async def profile_settings_endpoint(request: Request) -> JSONResponse:
    if request.method == "PUT":
        body = await request.json()
        prof = await run_in_threadpool(DB.save_profile, body or {})
        return JSONResponse({"ok": True, "profile": prof})
    prof = await run_in_threadpool(DB.get_active_profile)
    return JSONResponse({"profile": prof})


async def auth_settings_endpoint(request: Request) -> JSONResponse:
    if request.method == "GET":
        return JSONResponse(await run_in_threadpool(DB.get_auth_config))
    body = await request.json()
    try:
        cfg = await run_in_threadpool(
            DB.update_auth_config,
            enabled=body.get("enabled") if "enabled" in body else None,
            username=body.get("username") if "username" in body else None,
            new_password=body.get("password") if "password" in body else None,
            revoke_all=bool(body.get("revoke_all")),
        )
        token = await run_in_threadpool(DB.sign_session_token, cfg["username"])
        _log_event("info", "安全配置", f"账号安全配置已更新（enabled={cfg['enabled']}, user={cfg['username']}）")
        resp = JSONResponse({"ok": True, **cfg, "authenticated": True})
        resp.set_cookie(_SESSION_COOKIE, token, max_age=30 * 86400, httponly=True, samesite="lax", path="/")
        return resp
    except ValueError as exc:
        return JSONResponse({"ok": False, "error": str(exc)}, status_code=400)


class _AuthMiddleware(BaseHTTPMiddleware):
    async def dispatch(self, request: Request, call_next: Any) -> Response:
        path = request.url.path
        if path.startswith("/api/") and path not in _PUBLIC_API_PATHS:
            cfg = await run_in_threadpool(DB.get_auth_config)
            if cfg["enabled"]:
                tok = request.cookies.get(_SESSION_COOKIE, "")
                user = await run_in_threadpool(DB.verify_session_token, tok)
                if not user:
                    return JSONResponse({"error": "未登录或会话已失效，请重新登录", "code": "UNAUTHORIZED"}, status_code=401)
        return await call_next(request)


async def models_pool(request: Request) -> JSONResponse:
    if request.method == "GET":
        return JSONResponse(await run_in_threadpool(DB.get_model_pool))
    body = await request.json()
    return JSONResponse(await run_in_threadpool(DB.save_model_pool, body))


_DISCOVER_ALIAS: dict[str, tuple[str, str]] = {
    "open.bigmodel.cn/api/anthropic": ("https://open.bigmodel.cn/api/paas/v4", "openai"),
    "api.kimi.com/coding": ("https://api.moonshot.cn/v1", "openai"),
    "coding.dashscope.aliyuncs.com/apps/anthropic": ("https://dashscope.aliyuncs.com/compatible-mode/v1", "openai"),
}


def _candidate_discover_targets(url: str, proto: str, explicit_url: str = "", explicit_proto: str = "") -> list[tuple[str, str, list[str], bool]]:
    targets: list[tuple[str, str, bool]] = [(url, proto, True)]
    if explicit_url:
        eu = _normalize_url(explicit_url)
        targets.append((eu, _detect_protocol(eu, explicit_proto), False))
    low = url.lower()
    for pat, (alias_url, alias_proto) in _DISCOVER_ALIAS.items():
        if pat in low:
            targets.append((alias_url, alias_proto, False))

    seen_url: set[str] = set()
    out: list[tuple[str, str, list[str], bool]] = []
    for tu, tp, is_primary in targets:
        if not tu or tu in seen_url:
            continue
        seen_url.add(tu)
        tp_parsed = urlsplit(tu)
        has_path = bool(tp_parsed.path.strip("/"))
        if tp == "ollama":
            paths = ["/api/tags", "/v1/models", "/models"]
        elif tu.endswith("/v1") or tu.endswith("/v4"):
            paths = ["/models"]
        elif not has_path:
            paths = ["/v1/models", "/models"]
        else:
            paths = ["/models", "/v1/models"]
        out.append((tu, tp, paths, is_primary))
    return out


async def models_discover(request: Request) -> JSONResponse:
    proto = "openai"
    try:
        body = await request.json()
        url = _normalize_url(str(body.get("base_url") or ""))
        parsed = urlsplit(url)
        if parsed.scheme not in ("http", "https") or not parsed.netloc:
            return JSONResponse({"ok": False, "models": [], "error": "请填写合法的 HTTP(S) 服务地址"})
        proto = _detect_protocol(url, str(body.get("protocol") or ""))
        api_key = str(body.get("api_key") or "").strip()
        if proto != "ollama" and not api_key:
            return JSONResponse({"ok": False, "models": [], "protocol": proto, "error": "请先输入 API Key"})
        kw = str(body.get("keyword") or "").strip().lower()
        fallback_raw = body.get("fallback_models")
        fallback_models = [str(x).strip() for x in fallback_raw if str(x).strip()] if isinstance(fallback_raw, list) else []
        targets = _candidate_discover_targets(
            url, proto,
            str(body.get("discover_url") or ""),
            str(body.get("discover_protocol") or ""),
        )

        last_err = ""
        auth_err = ""
        async with _build_async_client(10.0, target_url=url, follow_redirects=True) as client:
            for tu, tp, paths, is_primary in targets:
                hdr_variants: list[dict[str, str]] = []
                if api_key:
                    if tp == "anthropic":
                        hdr_variants.append({"x-api-key": api_key, "anthropic-version": "2023-06-01", "User-Agent": _COMPAT_USER_AGENTS[0]})
                        hdr_variants.append({"Authorization": f"Bearer {api_key}", "anthropic-version": "2023-06-01", "User-Agent": _COMPAT_USER_AGENTS[0]})
                    else:
                        hdr_variants.append({"Authorization": f"Bearer {api_key}"})
                else:
                    hdr_variants.append({})

                for suffix in paths:
                    full = f"{tu}{suffix}"
                    for headers in hdr_variants:
                        req_headers = dict(headers)
                        ua_idx = 0
                        while True:
                            t0 = time.monotonic()
                            try:
                                resp = await client.get(full, headers=req_headers)
                            except Exception as exc:
                                last_err = str(exc)
                                _log_event("err", "模型探测", f"{full} 异常：{exc}")
                                break
                            elapsed_ms = int((time.monotonic() - t0) * 1000)
                            if resp.status_code == 403 and ua_idx < len(_COMPAT_USER_AGENTS):
                                req_headers["User-Agent"] = _COMPAT_USER_AGENTS[ua_idx]
                                ua_idx += 1
                                continue
                            txt = resp.text or ""
                            try:
                                data = resp.json()
                            except ValueError:
                                data = None
                            if resp.status_code >= 400:
                                err_txt = _extract_err(data, resp.status_code)
                                last_err = f"HTTP {resp.status_code}：{err_txt}"
                                _log_event("err", "模型探测", f"{resp.status_code} {elapsed_ms}ms {full} (Key {_mask_key(api_key, tp)})", txt[:300])
                                if resp.status_code in (401, 403) and is_primary:
                                    auth_err = f"API Key 鉴权失败（HTTP {resp.status_code}：{err_txt}）"
                                break
                            if not isinstance(data, dict):
                                last_err = f"接口 {full} 返回了非 JSON 内容"
                                _log_event("err", "模型探测", f"非JSON {elapsed_ms}ms {full}", txt[:200])
                                break
                            raw = data.get("data") if isinstance(data.get("data"), list) else (data.get("models") if isinstance(data.get("models"), list) else None)
                            if raw is None:
                                if data.get("error") or data.get("message") or data.get("msg"):
                                    last_err = _extract_err(data, resp.status_code)
                                break
                            all_ids: list[str] = []
                            ids: list[str] = []
                            for it in raw:
                                mid = it if isinstance(it, str) else (it.get("id") or it.get("name") or it.get("model") if isinstance(it, dict) else "")
                                if mid and mid not in all_ids:
                                    all_ids.append(mid)
                                    if not kw or kw in mid.lower():
                                        ids.append(mid)
                            if ids:
                                _log_event("ok", "模型探测", f"{full} → 发现 {len(ids)} 个模型 ({elapsed_ms}ms)")
                                return JSONResponse({"ok": True, "models": ids, "protocol": proto, "source": "remote"})
                            if all_ids and kw:
                                return JSONResponse({"ok": False, "models": [], "protocol": proto, "error": f"远端返回了 {len(all_ids)} 个模型，但没有匹配关键词「{kw}」的项"})
                            break
                    if auth_err:
                        break
                if auth_err:
                    break

        if auth_err:
            return JSONResponse({"ok": False, "models": [], "protocol": proto, "error": auth_err})
        if fallback_models:
            filtered = [m for m in fallback_models if not kw or kw in m.lower()] or fallback_models
            _log_event("info", "模型探测", f"{url} 未返回在线列表({last_err or '未开放 /models'})，已回退预设 {len(filtered)} 个模型")
            return JSONResponse({
                "ok": True,
                "models": filtered,
                "protocol": proto,
                "source": "preset_fallback",
                "note": "该接口未提供在线模型列表，已加载服务商官方常用模型（如 Key 有效即可直接使用）",
            })
        return JSONResponse({"ok": False, "models": [], "protocol": proto, "error": last_err or "端点未返回可用模型列表，请检查服务地址与 API Key"})
    except Exception as exc:
        _log_event("err", "模型探测", f"内部异常：{exc}")
        return JSONResponse({"ok": False, "models": [], "protocol": proto, "error": f"探测异常：{exc}"})


_VISION_PROBE_CODE = "753"
_VISION_PROBE_DATA_URL = "data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAUDBAQEAwUEBAQFBQUGBwwIBwcHBw8LCwkMEQ8SEhEPERETFhwXExQaFRERGCEYGh0dHx8fExciJCIeJBweHx7/2wBDAQUFBQcGBw4ICA4eFBEUHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh7/wAARCABuARgDASIAAhEBAxEB/8QAGwABAQADAQEBAAAAAAAAAAAAAAUHCAkGBAP/xAA/EAAABAIDCgwGAQUBAAAAAAAAAQIFAwQGBxESExQVFzdXdpXSCAkxNVRVg6OksrTRGCFBZ6XkURYkMjNhIv/EABQBAQAAAAAAAAAAAAAAAAAAAAD/xAAUEQEAAAAAAAAAAAAAAAAAAAAA/9oADAMBAAIRAxEAPwDb5ynYstHl4ECVwiJGurCvhJsuSI/qPywx16n8SkHDnxr7XykKQCbhjr1P4lIYY69T+JSKQAJuGOvU/iUhhjr1P4lIpAAm4Y69T+JSGGOvU/iUikACbhjr1P4lIYY69T+JSKQAJuGOvU/iUhhjr1P4lIpAAm4Y69T+JSGGOvU/iUikACbhjr1P4lIYY69T+JSKQAJuGOvU/iUhhjr1P4lIpAAm4Y69T+JSGGOvU/iUikACbhjr1P4lIYY69T+JSKQAJuGOvU/iUhhjr1P4lIpAAm4Y69T+JSGGOvU/iUikACbhjr1P4lIYY69T+JSKQAJuGOvU/iUhhjr1P4lIpAAm4Y69T+JSGGOvU/iUikACbhjr1P4lIYY69T+JSKQAPibZ2LMx5iBHlcHiQbm0r4SrbojP6APyb+fHTsvKYADhz419r5SFITXDnxr7XykKQAAAADQPhZ0+p2ycIGkzYzU1pI2yMHBL1LSjpGhQodspBUdyhKiIrTMzOwuUzMb+Dzb1QGgj25xXN5oVRtyno1zfZmba4MWLEsSSSulqSZnYRERWnyERAOaeVOs7SPTDbczvhlTrO0j0w23M746QZLKsdHFD9iS24GSyrHRxQ/YktuAOb+VOs7SPTDbczvhlTrO0j0w23M746QZLKsdHFD9iS24GSyrHRxQ/YktuAOeNFa5KxWik7U7T1NKVOkrJTsGYjyMZ7mL3NIQslKhKtUZXKiI0naRlYfIfIN9uDzWllboXOUkxFiXBnFcjeMLwi6uYcNd3dXCLP9llln05fmNReHUwMVHK22uRo8ytrPKrYYMVcCRlUQIalnMTBGo0oIiNViUlby2EX8DOXF55lnfWKP6aWAbIAAANY+GnXM6UPRFq8ZpSck55zbpeehPco5KgRZb+5VahKUptO0oJkZksvks/l8vnqXlTrO0j0w23M74zBxhmelo1dgepmRkLgK0LodSOqR0nqQ0TYXiaQ/RoSI883Qo8RKCl5cySSlpMyTapR2clpn/IDV3KnWdpHphtuZ3wyp1naR6Ybbmd8dIMllWOjih+xJbcDJZVjo4ofsSW3AHN/KnWdpHphtuZ3wyp1naR6Ybbmd8dIMllWOjih+xJbcDJZVjo4ofsSW3AGMeAq/vtI6pHSepC9OTxNIfo0JEeemlx4iUFLy5kklLMzJNqlHZyWmf8jPwm0dYGKjkkuRo8ytrPKriHFXAkZVECGpZkRGo0oIiNViUlby2EX8CkAAAANA+FnT6nbJwgaTNjNTWkjbIwcEvUtKOkaFCh2ykFR3KEqIitMzM7C5TMxivKnWdpHphtuZ3x0seqA0Ee3OK5vNCqNuU9Gub7MzbXBixYliSSV0tSTM7CIiK0+QiIfHksqx0cUP2JLbgDm/lTrO0j0w23M74ZU6ztI9MNtzO+OkGSyrHRxQ/YktuBksqx0cUP2JLbgDm/lTrO0j0w23M74pUVrkrFaKTtTtPU0pU6SslOwZiPIxnuYvc0hCyUqEq1RlcqIjSdpGVh8h8g6HZLKsdHFD9iS24NLeHUwMVHK22uRo8ytrPKrYYMVcCRlUQIalnMTBGo0oIiNViUlby2EX8ANuuDzWllboXOUkxFiXBnFcjeMLwi6uYcNd3dXCLP9llln05fmMkDW/i88yzvrFH9NLDZAAAAATW/nx07LymAN/Pjp2XlMABw58a+18pCkJrhz419r5SFIAAAAAAAAAAAAAAaH8YZnpaNXYHqZkZg4vPMs76xR/TSww/xhmelo1dgepmRmDi88yzvrFH9NLANkAAAGh/GGZ6WjV2B6mZGYOLzzLO+sUf00sMP8YZnpaNXYHqZkZg4vPMs76xR/TSwDZAAAAAAAAAAAAAAAAAAAAAaH8YZnpaNXYHqZkb4DQ/jDM9LRq7A9TMgMwcXnmWd9Yo/ppYbIDW/i88yzvrFH9NLDZAAAAATW/nx07LymAN/Pjp2XlMABw58a+18pCkJrhz419r5SFIAAAAAAAAAAAAAAaH8YZnpaNXYHqZkZg4vPMs76xR/TSww/wAYZnpaNXYHqZkZg4vPMs76xR/TSwDZAAABofxhmelo1dgepmRH4PPCIySULnKN/wBH46wlxXPX/GWD3N1DhouLm9Lt/wBdttv15PkN2K56E5RqtXahuM8V4wvP91eL9e73GRF/wuk223FnKXLb/wAGt/wTfcz8F+wAfGz9s/zv64fGz9s/zv64fBN9zPwX7AfBN9zPwX7AB8bP2z/O/rh8bP2z/O/rh8E33M/BfsCPTjgg/wBM0LfKSZQ8LxU3TE9eMS3F9vUNS7i6v53NtzZbYdlvIYDPFRtfdGKx2VUw5x2ejDotxwGWa5h4hxI8zamGaFoSokKO6Us0kRJO00nYZ8hZgHK+pDPTQfWJv9TDHVAAAAAa31z8KPJzWU7UN/obGmL7z/dY2vN8vkFEX/C8qssu7OU+S3/g8f8AGz9s/wA7+uPYVz8FzKNWU7Uy/rnFeMLz/a4pv17vcFEL/O/JttuLeQuWz/o8f8E33M/BfsAHxs/bP87+uHxs/bP87+uHwTfcz8F+wHwTfcz8F+wAfGz9s/zv64wPwhq0srdNJOkmIsS4M3IkbxheEXVzEiLu7q4RZ/ssss+nL8xnj4JvuZ+C/YGB+ENVbkkppJ0bx7jrCW5E9f8ABMHubqJERcXN2u3/AF222/Xk+QDaji88yzvrFH9NLDZAa38XnmWd9Yo/ppYbIAAAACa38+OnZeUwBv58dOy8pgAOHPjX2vlIUhNcOfGvtfKQpAAAAAAAAAAAAAADQ/jDM9LRq7A9TMjMHF55lnfWKP6aWGH+MMz0tGrsD1MyMwcXnmWd9Yo/ppYBsgAAAAAAAAAAPH135lqcauuHpog9gPH135lqcauuHpogDm/UhnpoPrE3+phjqgOV9SGemg+sTf6mGOqAAAAAAAAAAAAND+MMz0tGrsD1MyN8Bofxhmelo1dgepmQGYOLzzLO+sUf00sNkBrfxeeZZ31ij+mlhsgAAAAJrfz46dl5TAG/nx07LymAA4c+Nfa+UhSE1w58a+18pCkAAAAAAAAAAAAAAND+MMz0tGrsD1MyMwcXnmWd9Yo/ppYe2rkqBodWpSeWpDSFyfpWal5JMkhEjHhIhmhK1rIzJcJR3VsRX1ssIvkPSVN1aMVVdGJmj1HptympWYnVTq1z0RC4hLUhCDIjQhJXNkNP0ttM/mA9sAAA+N6dWtkbYrm8uUm2yMG5vszNx0woUO1RJK6WoyIrTMiK0+UyIebyp1Y6R6H7blt8eb4WbU6PfB+pM2MzbOOU9GwS9S0pAVFixLJuCo7lCSMzsIjM7C5CMxoHksrO0cUw2JM7gDpBlTqx0j0P23Lb4ZU6sdI9D9ty2+Ob+Sys7RxTDYkzuBksrO0cUw2JM7gDpBlTqx0j0P23Lb48rXDWTV1PVSUxkZGn1FZqamGGehQIEF4l1xIq1S6ySlKSXaajMyIiL5mZjQnJZWdo4phsSZ3AyWVnaOKYbEmdwAqQz00H1ib/AFMMdUBpzwT+D3Kz0lK00ppJ0qYn9nfkRZOTjQilocVEEoMVClIiwrs0ms1EZkZEZJsKwyMxuMAAAAPNvVPqCMjnFbHmmtG22eg3N9lpt0gwosO1JKK6QpRGVpGRlaXIZGPjyp1Y6R6H7blt8aZ8LOgNO3vhA0mc2ahVJHKRjYJepmUa40WFEslIKTuVpSZHYZGR2HykZDFeSys7RxTDYkzuAOkGVOrHSPQ/bctvhlTqx0j0P23Lb45v5LKztHFMNiTO4GSys7RxTDYkzuAOkGVOrHSPQ/bctvjS3h1P7FSOttrnqPPTa8SqGGDCXHkZpEeGlZTEwZpNSDMiVYpJ2cthl/IxjksrO0cUw2JM7gsUHqdp26U0Y2x7oLTCRa5xxl4E7M4pjQ7xAXESmIu7VDNKblJmdplYVlpgNqOLzzLO+sUf00sNkB4mpurRiqroxM0eo9NuU1KzE6qdWueiIXEJakIQZEaEJK5shp+ltpn8x7YAAAATW/nx07LymAN/Pjp2XlMABw58a+18pCkPmnpGVnbjCYV8uLbn/wBGVlvLyH/wfNiJq6L3ivcBSATcRNXRe8V7hiJq6L3ivcBSATcRNXRe8V7hiJq6L3ivcBSATcRNXRe8V7hiJq6L3ivcBSATcRNXRe8V7hiJq6L3ivcBSATcRNXRe8V7hiJq6L3ivcBSATcRNXRe8V7hiJq6L3ivcBSATcRNXRe8V7hiJq6L3ivcBSATcRNXRe8V7hiJq6L3ivcBSATcRNXRe8V7hiJq6L3ivcBSATcRNXRe8V7hiJq6L3ivcBSATcRNXRe8V7hiJq6L3ivcBSATcRNXRe8V7hiJq6L3ivcBSATcRNXRe8V7hiJq6L3ivcBSATcRNXRe8V7hiJq6L3ivcBSATcRNXRe8V7hiJq6L3ivcBSATcRNXRe8V7hiJq6L3ivcAb+fHTsvKYD6ZGRlZK7waFe7uy6/9GdtnJyn/ANAB/9k="


async def models_test(request: Request) -> JSONResponse:
    body = await request.json()
    t0 = time.monotonic()
    proto = _detect_protocol(str(body.get("base_url") or ""), str(body.get("protocol") or ""))
    probe_url = _VISION_PROBE_DATA_URL
    try:
        reply = await _invoke_llm(
            body,
            "你是视觉识图检测助手，请如实读取用户上传图片中的数字。",
            [{"role": "user", "content": [
                {"type": "image_data", "dataUrl": probe_url},
                {"type": "text", "text": "请识别图中白色背景上黑色粗体画出的三位数字是什么？如果支持看图，请直接在回答里包含这三个数字；如果无法读取图片，请仅回复 NO_IMAGE。"},
            ]}],
            max_tokens=128, timeout=30, usage_app="connection_test",
        )
        digits = "".join(ch for ch in reply if ch.isdigit())
        latency = int((time.monotonic() - t0) * 1000)
        if _VISION_PROBE_CODE not in digits:
            msg = f"该模型不支持识图或未真实读取图片（期待识别出 {_VISION_PROBE_CODE}，实际回复：{reply[:60]}）。拍照与试卷拆解仅可使用支持视觉识图的模型。"
            _log_event("err", "识图检测", f"{body.get('model_id')} 未通过 ({latency}ms): {reply[:80]}")
            return JSONResponse({"ok": False, "vision_ok": False, "latency_ms": latency, "error": msg, "protocol": proto})
        _log_event("ok", "识图检测", f"{body.get('model_id')} 通过 ({latency}ms)：识别出 {_VISION_PROBE_CODE}")
        return JSONResponse({
            "ok": True, "vision_ok": True, "latency_ms": latency,
            "reply_preview": f"识图验证通过（识别出 {_VISION_PROBE_CODE}）· 模型回复：{reply[:80]}",
            "protocol": proto,
        })
    except Exception as exc:
        latency = int((time.monotonic() - t0) * 1000)
        err_s = str(exc)
        if any(k in err_s.lower() for k in ("image", "vision", "multimodal", "unsupported", "content")):
            err_s = f"该模型不支持图片输入（{err_s}）。请选择支持识图的模型（如 glm-4v-flash / qwen-vl-max / gemini-2.5-flash / gpt-4o）"
        _log_event("err", "识图检测", f"{body.get('model_id')} 失败 ({latency}ms): {err_s[:120]}")
        return JSONResponse({"ok": False, "vision_ok": False, "latency_ms": latency, "error": err_s, "protocol": proto})


async def llm_chat_proxy(request: Request) -> JSONResponse:
    body = await request.json()
    try:
        reply = await _invoke_llm(
            body.get("model") or {},
            str(body.get("system") or ""),
            body.get("messages") or [],
            max_tokens=body.get("max_tokens"),
            timeout=body.get("timeout_seconds"),
            usage_app=str(body.get("usage_app") or "other"),
        )
        return JSONResponse({"ok": True, "reply": reply})
    except Exception as exc:
        return JSONResponse({"ok": False, "error": str(exc)}, status_code=400)


async def usage_endpoint(request: Request) -> JSONResponse:
    days = int(request.query_params.get("days") or 30)
    return JSONResponse(await run_in_threadpool(DB.get_usage_summary, days))


async def budgets_endpoint(request: Request) -> JSONResponse:
    if request.method == "GET":
        return JSONResponse(await run_in_threadpool(DB.get_budgets))
    body = await request.json()
    res = await run_in_threadpool(
        DB.save_budgets,
        cost_cap=float(body.get("cost_cap") or 0),
        calls_cap=int(body.get("calls_cap") or 0),
    )
    return JSONResponse(res)


async def about_endpoint(_: Request) -> JSONResponse:
    return JSONResponse({
        **APP_INFO,
        "runtime": {
            "python": platform.python_version(),
            "platform": platform.platform(),
            "data_dir": str(DB.data_dir),
            "fts5": True,
            "docx_office": bool(shutil.which("soffice") or shutil.which("libreoffice")),
        },
    })




async def kg_graph_endpoint(_: Request) -> JSONResponse:
    return JSONResponse(await run_in_threadpool(DB.get_kg_graph))


async def kg_edge_create(request: Request) -> JSONResponse:
    body = await request.json()
    src = str(body.get("src") or "").strip()
    dst = str(body.get("dst") or "").strip()
    if not src or not dst or src == dst:
        return JSONResponse({"error": "起点和终点节点无效"}, status_code=400)
    edge = await run_in_threadpool(DB.add_kg_edge, src, dst, str(body.get("rel") or "CUSTOM"), str(body.get("note") or ""))
    return JSONResponse({"ok": True, "edge": edge})


async def kg_edge_delete(request: Request) -> JSONResponse:
    ok = await run_in_threadpool(DB.delete_kg_edge, request.path_params["eid"])
    return JSONResponse({"ok": ok})


async def kg_trace_endpoint(request: Request) -> JSONResponse:
    nid = str(request.query_params.get("node_id") or "").strip()
    depth = int(request.query_params.get("depth") or 2)
    return JSONResponse(await run_in_threadpool(DB.trace_kg_node, nid, depth))


app = Starlette(routes=[
    Route("/", index_page),
    Route("/__log", runtime_log_endpoint, methods=["POST"]),
    Route("/api/health", health),
    Route("/api/auth/status", auth_status),
    Route("/api/auth/login", auth_login, methods=["POST"]),
    Route("/api/auth/logout", auth_logout, methods=["POST"]),
    Route("/api/settings/profile", profile_settings_endpoint, methods=["GET", "PUT"]),
    Route("/api/settings/auth", auth_settings_endpoint, methods=["GET", "PUT"]),
    Route("/api/about", about_endpoint),
    Route("/api/kg", kg_graph_endpoint),
    Route("/api/kg/edge", kg_edge_create, methods=["POST"]),
    Route("/api/kg/edge/{eid}", kg_edge_delete, methods=["DELETE"]),
    Route("/api/kg/trace", kg_trace_endpoint),
    Route("/api/usage", usage_endpoint),
    Route("/api/settings/budgets", budgets_endpoint, methods=["GET", "PUT"]),
    Route("/api/papers", papers_collection),
    Route("/api/papers/peek", peek_paper_header, methods=["POST"]),
    Route("/api/papers/upload", upload_paper, methods=["POST"]),
    Route("/api/papers/{pid}", paper_detail, methods=["GET", "PATCH", "DELETE"]),
    Route("/api/papers/{pid}/pages/{page_no:int}/image", paper_page_image),
    Route("/api/papers/{pid}/pages/{page_no:int}/ocr", paper_page_ocr, methods=["POST"]),
    Route("/api/ocr/image", ocr_image_endpoint, methods=["POST"]),
    Route("/api/papers/{pid}/pages/{page_no:int}/crop", paper_page_crop),
    Route("/api/papers/{pid}/export", paper_export_endpoint),
    Route("/api/papers/{pid}/raw", paper_raw_file),
    Route("/api/questions", questions_collection, methods=["GET", "POST"]),
    Route("/api/questions/export/docx", questions_export_docx_endpoint),
    Route("/api/questions/{qid}/image", question_image_endpoint),
    Route("/api/questions/{qid}/mastery", question_mastery, methods=["PATCH"]),
    Route("/api/questions/{qid}/diagnosis", question_diagnosis, methods=["POST"]),
    Route("/api/questions/{qid}", question_delete, methods=["DELETE"]),
    Route("/api/search", search_endpoint),
    Route("/api/models/pool", models_pool, methods=["GET", "PUT"]),
    Route("/api/models/discover", models_discover, methods=["POST"]),
    Route("/api/models/test", models_test, methods=["POST"]),
    Route("/api/llm/chat", llm_chat_proxy, methods=["POST"]),
])
app.add_middleware(_AuthMiddleware)


def _open_when_ready(host: str, port: int, url: str) -> None:
    probe_host = "127.0.0.1" if host in ("0.0.0.0", "::", "") else host
    deadline = time.monotonic() + 8.0
    while time.monotonic() < deadline:
        try:
            with socket.create_connection((probe_host, port), timeout=0.15):
                webbrowser.open(url)
                return
        except OSError:
            time.sleep(0.05)


def main() -> None:
    parser = argparse.ArgumentParser(description="初中数学知识图谱 · 本地知识库与原卷伴读服务")
    parser.add_argument("--host", default="127.0.0.1")
    parser.add_argument("--port", type=int, default=8765)
    parser.add_argument("--no-browser", action="store_true")
    args = parser.parse_args()
    url = f"http://{args.host}:{args.port}/"
    print(f"Math Atlas Desktop running at {url} (data: {DB.data_dir})")
    if not args.no_browser:
        threading.Thread(target=_open_when_ready, args=(args.host, args.port, url), daemon=True).start()
    uvicorn.run(app, host=args.host, port=args.port, log_level="warning")


if __name__ == "__main__":
    main()
