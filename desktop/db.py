"""本地 SQLite WAL + FTS5 知识库存储与检索底座(借鉴 mica search/storage 设计)."""
from __future__ import annotations

import hashlib
import hmac
import json
import os
import re
import secrets
import shutil
import sqlite3
import time
import uuid
from contextlib import contextmanager
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Iterator

_CJK_RUN = re.compile(r"[\u4e00-\u9fff]+")
_ALNUM_RUN = re.compile(r"[a-z0-9_]+")

def resolve_pricing(model_id: str, protocol: str, custom_in: float | None = None, custom_out: float | None = None) -> dict[str, Any]:
    if custom_in is not None and custom_out is not None:
        return {"input": float(custom_in), "output": float(custom_out), "source": "custom"}
    if (protocol or "").lower() == "ollama":
        return {"input": 0.0, "output": 0.0, "source": "local_free"}
    return {"input": None, "output": None, "source": "unpriced"}


def default_data_dir() -> Path:
    env = os.environ.get("MATH_ATLAS_DATA", "").strip()
    if env:
        return Path(env).expanduser().resolve()
    return (Path.home() / ".math-atlas").resolve()


def _now() -> str:
    return datetime.now(timezone.utc).isoformat(timespec="seconds")


def new_id(prefix: str = "") -> str:
    return f"{prefix}{uuid.uuid4().hex[:12]}"


def tokenize_fts(text: str) -> str:
    """中英文混合切词: 连续汉字切出单字+二元组, 英文数字保留小写词, 供 SQLite FTS5 检索."""
    s = (text or "").lower()
    out: list[str] = []
    for run in _CJK_RUN.findall(s):
        out.extend(run)
        for i in range(len(run) - 1):
            out.append(run[i : i + 2])
    out.extend(_ALNUM_RUN.findall(s))
    return " ".join(out)


def _fts_match_expr(query: str) -> str:
    toks = [t for t in dict.fromkeys(tokenize_fts(query).split()) if len(t) >= 2 or not t.isascii()]
    if not toks:
        toks = [t for t in tokenize_fts(query).split() if t]
    if not toks:
        return ""
    return " AND ".join(f'"{t}"' for t in toks[:12])


class AtlasDB:
    """管理 papers / paper_pages / questions / model_configs 及 FTS5 索引."""

    def __init__(self, data_dir: Path | None = None) -> None:
        self.data_dir = (data_dir or default_data_dir()).resolve()
        self.papers_dir = self.data_dir / "papers"
        self.crops_dir = self.data_dir / "crops"
        self.db_path = self.data_dir / "atlas.db"
        self.data_dir.mkdir(parents=True, exist_ok=True)
        self.papers_dir.mkdir(parents=True, exist_ok=True)
        self.crops_dir.mkdir(parents=True, exist_ok=True)
        self.init_schema()

    @contextmanager
    def connect(self) -> Iterator[sqlite3.Connection]:
        conn = sqlite3.connect(self.db_path, timeout=15.0)
        conn.row_factory = sqlite3.Row
        conn.execute("PRAGMA journal_mode=WAL")
        conn.execute("PRAGMA foreign_keys=ON")
        try:
            yield conn
            conn.commit()
        except Exception:
            conn.rollback()
            raise
        finally:
            conn.close()

    def init_schema(self) -> None:
        with self.connect() as db:
            db.executescript(
                """
                CREATE TABLE IF NOT EXISTS papers (
                    id TEXT PRIMARY KEY,
                    title TEXT NOT NULL,
                    exam_type TEXT NOT NULL DEFAULT '',
                    grade TEXT NOT NULL DEFAULT '',
                    province TEXT NOT NULL DEFAULT '',
                    city TEXT NOT NULL DEFAULT '',
                    district TEXT NOT NULL DEFAULT '',
                    school TEXT NOT NULL DEFAULT '',
                    academic_year TEXT NOT NULL DEFAULT '',
                    file_type TEXT NOT NULL,
                    file_name TEXT NOT NULL,
                    file_path TEXT NOT NULL,
                    content_hash TEXT NOT NULL DEFAULT '',
                    page_count INTEGER NOT NULL DEFAULT 0,
                    created_at TEXT NOT NULL
                );
                CREATE TABLE IF NOT EXISTS student_profiles (
                    id TEXT PRIMARY KEY,
                    name TEXT NOT NULL DEFAULT '默认学生',
                    province TEXT NOT NULL DEFAULT '',
                    city TEXT NOT NULL DEFAULT '',
                    district TEXT NOT NULL DEFAULT '',
                    school TEXT NOT NULL DEFAULT '',
                    grade TEXT NOT NULL DEFAULT '八年级',
                    textbook_version TEXT NOT NULL DEFAULT '苏科版',
                    is_active INTEGER NOT NULL DEFAULT 1,
                    updated_at TEXT NOT NULL
                );
                CREATE TABLE IF NOT EXISTS paper_pages (
                    id TEXT PRIMARY KEY,
                    paper_id TEXT NOT NULL REFERENCES papers(id) ON DELETE CASCADE,
                    page_no INTEGER NOT NULL,
                    image_path TEXT NOT NULL,
                    text TEXT NOT NULL DEFAULT '',
                    UNIQUE(paper_id, page_no)
                );
                CREATE TABLE IF NOT EXISTS questions (
                    id TEXT PRIMARY KEY,
                    paper_id TEXT NOT NULL DEFAULT '',
                    page_no INTEGER NOT NULL DEFAULT 0,
                    q_no TEXT NOT NULL DEFAULT '',
                    title TEXT NOT NULL,
                    exam TEXT NOT NULL DEFAULT '',
                    stem TEXT NOT NULL DEFAULT '',
                    primary_ch INTEGER,
                    related_chs_json TEXT NOT NULL DEFAULT '[]',
                    tags_json TEXT NOT NULL DEFAULT '[]',
                    scene_json TEXT NOT NULL DEFAULT '{}',
                    problem TEXT NOT NULL DEFAULT '',
                    answer TEXT NOT NULL DEFAULT '',
                    socratic_json TEXT NOT NULL DEFAULT '[]',
                    mastery TEXT NOT NULL DEFAULT 'todo',
                    wrong_count INTEGER NOT NULL DEFAULT 0,
                    updated_at TEXT NOT NULL
                );
                CREATE TABLE IF NOT EXISTS model_configs (
                    uid TEXT PRIMARY KEY,
                    label TEXT NOT NULL DEFAULT '',
                    model_id TEXT NOT NULL,
                    provider TEXT NOT NULL DEFAULT '',
                    protocol TEXT NOT NULL DEFAULT 'openai',
                    base_url TEXT NOT NULL,
                    api_key TEXT NOT NULL DEFAULT '',
                    max_output_tokens INTEGER NOT NULL DEFAULT 4096,
                    timeout_seconds INTEGER NOT NULL DEFAULT 90,
                    enabled INTEGER NOT NULL DEFAULT 1,
                    sort_order INTEGER NOT NULL DEFAULT 0,
                    price_in REAL,
                    price_out REAL,
                    vision_ok INTEGER NOT NULL DEFAULT 0
                );
                CREATE TABLE IF NOT EXISTS model_usage_daily (
                    day TEXT NOT NULL,
                    model_id TEXT NOT NULL,
                    protocol TEXT NOT NULL,
                    app TEXT NOT NULL DEFAULT '',
                    requests INTEGER NOT NULL DEFAULT 0,
                    input_tokens INTEGER NOT NULL DEFAULT 0,
                    output_tokens INTEGER NOT NULL DEFAULT 0,
                    cost_cny REAL NOT NULL DEFAULT 0.0,
                    PRIMARY KEY (day, model_id, protocol, app)
                );
                CREATE TABLE IF NOT EXISTS meta_kv (
                    k TEXT PRIMARY KEY,
                    v TEXT NOT NULL
                );
                CREATE TABLE IF NOT EXISTS kg_nodes (
                    id TEXT PRIMARY KEY,
                    kind TEXT NOT NULL,
                    label TEXT NOT NULL,
                    ch INTEGER,
                    strand TEXT NOT NULL DEFAULT '',
                    meta_json TEXT NOT NULL DEFAULT '{}',
                    updated_at TEXT NOT NULL
                );
                CREATE TABLE IF NOT EXISTS kg_edges (
                    id TEXT PRIMARY KEY,
                    src TEXT NOT NULL,
                    dst TEXT NOT NULL,
                    rel TEXT NOT NULL,
                    weight REAL NOT NULL DEFAULT 1.0,
                    source TEXT NOT NULL DEFAULT 'seed',
                    note TEXT NOT NULL DEFAULT '',
                    updated_at TEXT NOT NULL,
                    UNIQUE(src, dst, rel)
                );
                CREATE INDEX IF NOT EXISTS idx_kg_edges_src ON kg_edges(src);
                CREATE INDEX IF NOT EXISTS idx_kg_edges_dst ON kg_edges(dst);
                CREATE VIRTUAL TABLE IF NOT EXISTS pages_fts USING fts5(
                    paper_id UNINDEXED,
                    page_no UNINDEXED,
                    title_tok,
                    text_tok
                );
                CREATE VIRTUAL TABLE IF NOT EXISTS questions_fts USING fts5(
                    q_id UNINDEXED,
                    title_tok,
                    stem_tok,
                    tags_tok
                );
                """
            )
            cols = {r["name"] for r in db.execute("PRAGMA table_info(model_configs)").fetchall()}
            if "price_in" not in cols:
                db.execute("ALTER TABLE model_configs ADD COLUMN price_in REAL")
            if "price_out" not in cols:
                db.execute("ALTER TABLE model_configs ADD COLUMN price_out REAL")
            if "vision_ok" not in cols:
                db.execute("ALTER TABLE model_configs ADD COLUMN vision_ok INTEGER NOT NULL DEFAULT 0")
            qcols = {r["name"] for r in db.execute("PRAGMA table_info(questions)").fetchall()}
            if "ch_source" not in qcols:
                db.execute("ALTER TABLE questions ADD COLUMN ch_source TEXT NOT NULL DEFAULT ''")
            if "concept_ids_json" not in qcols:
                db.execute("ALTER TABLE questions ADD COLUMN concept_ids_json TEXT NOT NULL DEFAULT '[]'")
            if "mark_status" not in qcols:
                db.execute("ALTER TABLE questions ADD COLUMN mark_status TEXT NOT NULL DEFAULT 'wrong'")
            if "student_attempt" not in qcols:
                db.execute("ALTER TABLE questions ADD COLUMN student_attempt TEXT NOT NULL DEFAULT ''")
            if "diagnosis_json" not in qcols:
                db.execute("ALTER TABLE questions ADD COLUMN diagnosis_json TEXT NOT NULL DEFAULT '{}'")
            if "crop_path" not in qcols:
                db.execute("ALTER TABLE questions ADD COLUMN crop_path TEXT NOT NULL DEFAULT ''")
            if "crop_box_json" not in qcols:
                db.execute("ALTER TABLE questions ADD COLUMN crop_box_json TEXT NOT NULL DEFAULT '[]'")
            if "diagram_box_json" not in qcols:
                db.execute("ALTER TABLE questions ADD COLUMN diagram_box_json TEXT NOT NULL DEFAULT '[]'")
            pcols = {r["name"] for r in db.execute("PRAGMA table_info(papers)").fetchall()}
            for col in ("province", "city", "district", "school", "academic_year", "content_hash"):
                if col not in pcols:
                    db.execute(f"ALTER TABLE papers ADD COLUMN {col} TEXT NOT NULL DEFAULT ''")
            db.execute("CREATE INDEX IF NOT EXISTS idx_papers_region ON papers(province, city, district, grade, exam_type)")
            db.execute("CREATE INDEX IF NOT EXISTS idx_papers_hash ON papers(content_hash)")
            # Backfill content_hash once for legacy papers on disk
            for row in db.execute("SELECT id, file_path FROM papers WHERE content_hash = '' AND file_path != ''").fetchall():
                fp = Path(row["file_path"])
                if fp.is_file():
                    try:
                        h = hashlib.sha256(fp.read_bytes()).hexdigest()
                        db.execute("UPDATE papers SET content_hash = ? WHERE id = ?", (h, row["id"]))
                    except OSError:
                        pass
            if not db.execute("SELECT 1 FROM student_profiles LIMIT 1").fetchone():
                db.execute(
                    """INSERT INTO student_profiles(id, name, province, city, district, school, grade, textbook_version, is_active, updated_at)
                       VALUES ('default', '默认学生', '', '', '', '', '八年级', '苏科版', 1, ?)""",
                    (_now(),),
                )

    # ── 试卷与原卷页面 ───────────────────────────────────────────────
    # ── 学生身份与考区档案 ───────────────────────────────────────────
    def get_active_profile(self) -> dict[str, Any]:
        with self.connect() as db:
            row = db.execute("SELECT * FROM student_profiles WHERE is_active = 1 ORDER BY updated_at DESC LIMIT 1").fetchone()
            if not row:
                row = db.execute("SELECT * FROM student_profiles ORDER BY updated_at DESC LIMIT 1").fetchone()
            if row:
                return dict(row)
        return {"id": "default", "name": "默认学生", "province": "", "city": "", "district": "", "school": "", "grade": "八年级", "textbook_version": "苏科版", "is_active": 1}

    def save_profile(self, data: dict[str, Any]) -> dict[str, Any]:
        pid = str(data.get("id") or "default").strip() or "default"
        now = _now()
        cur = self.get_active_profile()
        vals = {
            "name": str(data.get("name") if data.get("name") is not None else cur.get("name", "默认学生")).strip() or "默认学生",
            "province": str(data.get("province") if data.get("province") is not None else cur.get("province", "")).strip(),
            "city": str(data.get("city") if data.get("city") is not None else cur.get("city", "")).strip(),
            "district": str(data.get("district") if data.get("district") is not None else cur.get("district", "")).strip(),
            "school": str(data.get("school") if data.get("school") is not None else cur.get("school", "")).strip(),
            "grade": str(data.get("grade") if data.get("grade") is not None else cur.get("grade", "八年级")).strip() or "八年级",
            "textbook_version": str(data.get("textbook_version") if data.get("textbook_version") is not None else cur.get("textbook_version", "苏科版")).strip() or "苏科版",
        }
        with self.connect() as db:
            db.execute(
                """INSERT INTO student_profiles(id, name, province, city, district, school, grade, textbook_version, is_active, updated_at)
                   VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, ?)
                   ON CONFLICT(id) DO UPDATE SET
                       name=excluded.name, province=excluded.province, city=excluded.city,
                       district=excluded.district, school=excluded.school, grade=excluded.grade,
                       textbook_version=excluded.textbook_version, is_active=1, updated_at=excluded.updated_at""",
                (pid, vals["name"], vals["province"], vals["city"], vals["district"], vals["school"], vals["grade"], vals["textbook_version"], now),
            )
        return self.get_active_profile()

    def save_paper(
        self,
        *,
        paper_id: str,
        title: str,
        exam_type: str,
        grade: str,
        file_type: str,
        file_name: str,
        file_path: str,
        pages: list[dict[str, Any]],
        province: str = "",
        city: str = "",
        district: str = "",
        school: str = "",
        academic_year: str = "",
        content_hash: str = "",
    ) -> dict[str, Any]:
        now = _now()
        with self.connect() as db:
            db.execute(
                """INSERT INTO papers(id, title, exam_type, grade, province, city, district, school, academic_year, file_type, file_name, file_path, content_hash, page_count, created_at)
                   VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
                (paper_id, title, exam_type, grade, province, city, district, school, academic_year, file_type, file_name, file_path, content_hash, len(pages), now),
            )
            title_tok = tokenize_fts(f"{title} {exam_type} {grade} {province} {city} {district} {school} {academic_year}")
            for pg in pages:
                pno = int(pg["page_no"])
                txt = str(pg.get("text") or "")
                db.execute(
                    "INSERT INTO paper_pages(id, paper_id, page_no, image_path, text) VALUES (?, ?, ?, ?, ?)",
                    (f"{paper_id}_p{pno}", paper_id, pno, str(pg["image_path"]), txt),
                )
                db.execute(
                    "INSERT INTO pages_fts(paper_id, page_no, title_tok, text_tok) VALUES (?, ?, ?, ?)",
                    (paper_id, pno, title_tok, tokenize_fts(txt)),
                )
        return self.get_paper(paper_id) or {}


    def find_duplicate_paper(
        self,
        *,
        content_hash: str = "",
        title: str = "",
        grade: str = "",
        exam_type: str = "",
    ) -> dict[str, Any] | None:
        with self.connect() as db:
            if content_hash:
                row = db.execute(
                    "SELECT * FROM papers WHERE content_hash = ? ORDER BY created_at ASC LIMIT 1",
                    (content_hash,),
                ).fetchone()
                if row:
                    return dict(row)
            norm_title = re.sub(r"\s+", "", title or "").lower()
            if norm_title:
                for row in db.execute(
                    "SELECT * FROM papers WHERE grade = ? AND exam_type = ? ORDER BY created_at ASC",
                    (grade or "", exam_type or ""),
                ).fetchall():
                    if re.sub(r"\s+", "", row["title"] or "").lower() == norm_title:
                        return dict(row)
        return None

    def list_papers(self) -> list[dict[str, Any]]:
        with self.connect() as db:
            rows = db.execute(
                """SELECT p.*,
                          (SELECT COUNT(*) FROM questions q WHERE q.paper_id = p.id) AS q_count,
                          (SELECT COUNT(*) FROM questions q WHERE q.paper_id = p.id AND q.mastery != 'ok') AS todo_count
                   FROM papers p ORDER BY p.created_at DESC"""
            ).fetchall()
            return [dict(r) for r in rows]

    def get_paper(self, paper_id: str) -> dict[str, Any] | None:
        with self.connect() as db:
            row = db.execute("SELECT * FROM papers WHERE id = ?", (paper_id,)).fetchone()
            if not row:
                return None
            pages = db.execute(
                "SELECT page_no, image_path, text FROM paper_pages WHERE paper_id = ? ORDER BY page_no",
                (paper_id,),
            ).fetchall()
            qs = db.execute(
                "SELECT * FROM questions WHERE paper_id = ? ORDER BY page_no, q_no, updated_at DESC",
                (paper_id,),
            ).fetchall()
            out = dict(row)
            out["pages"] = [dict(p) for p in pages]
            out["questions"] = [self._row_to_question(q) for q in qs]
            return out

    def get_page_image_path(self, paper_id: str, page_no: int) -> Path | None:
        with self.connect() as db:
            row = db.execute(
                "SELECT image_path FROM paper_pages WHERE paper_id = ? AND page_no = ?",
                (paper_id, page_no),
            ).fetchone()
            if not row:
                return None
            p = Path(row["image_path"])
            return p if p.is_file() else None

    def get_paper_raw_path(self, paper_id: str) -> tuple[Path, str] | None:
        with self.connect() as db:
            row = db.execute("SELECT file_path, file_name FROM papers WHERE id = ?", (paper_id,)).fetchone()
            if not row:
                return None
            p = Path(row["file_path"])
            return (p, row["file_name"]) if p.is_file() else None

    def update_paper(
        self,
        paper_id: str,
        *,
        title: str | None = None,
        exam_type: str | None = None,
        grade: str | None = None,
        province: str | None = None,
        city: str | None = None,
        district: str | None = None,
        school: str | None = None,
        academic_year: str | None = None,
    ) -> dict[str, Any] | None:
        with self.connect() as db:
            row = db.execute(
                "SELECT title, exam_type, grade, province, city, district, school, academic_year FROM papers WHERE id = ?",
                (paper_id,),
            ).fetchone()
            if not row:
                return None
            nt = title.strip() if isinstance(title, str) and title.strip() else row["title"]
            ne = exam_type.strip() if isinstance(exam_type, str) else row["exam_type"]
            ng = grade.strip() if isinstance(grade, str) else row["grade"]
            np_ = province.strip() if isinstance(province, str) else row["province"]
            nc = city.strip() if isinstance(city, str) else row["city"]
            nd = district.strip() if isinstance(district, str) else row["district"]
            ns = school.strip() if isinstance(school, str) else row["school"]
            ny = academic_year.strip() if isinstance(academic_year, str) else row["academic_year"]
            db.execute(
                """UPDATE papers SET title = ?, exam_type = ?, grade = ?, province = ?, city = ?, district = ?, school = ?, academic_year = ?
                   WHERE id = ?""",
                (nt, ne, ng, np_, nc, nd, ns, ny, paper_id),
            )
            title_tok = tokenize_fts(f"{nt} {ne} {ng} {np_} {nc} {nd} {ns} {ny}")
            db.execute("UPDATE pages_fts SET title_tok = ? WHERE paper_id = ?", (title_tok, paper_id))
        return self.get_paper(paper_id)

    def delete_paper(self, paper_id: str) -> bool:
        with self.connect() as db:
            row = db.execute("SELECT id FROM papers WHERE id = ?", (paper_id,)).fetchone()
            if not row:
                return False
            q_ids = [r["id"] for r in db.execute("SELECT id FROM questions WHERE paper_id = ?", (paper_id,)).fetchall()]
            for qid in q_ids:
                db.execute("DELETE FROM questions_fts WHERE q_id = ?", (qid,))
            db.execute("DELETE FROM questions WHERE paper_id = ?", (paper_id,))
            db.execute("DELETE FROM pages_fts WHERE paper_id = ?", (paper_id,))
            db.execute("DELETE FROM papers WHERE id = ?", (paper_id,))
        folder = self.papers_dir / paper_id
        if folder.exists():
            shutil.rmtree(folder, ignore_errors=True)
        return True

    # ── 题目与演示沉淀 ───────────────────────────────────────────────
    @staticmethod
    def _row_to_question(row: sqlite3.Row) -> dict[str, Any]:
        cpath = str(row["crop_path"] or "") if "crop_path" in row.keys() else ""
        has_img = bool(cpath and Path(cpath).is_file())
        return {
            "id": row["id"],
            "paper_id": row["paper_id"],
            "page_no": row["page_no"],
            "q_no": row["q_no"],
            "title": row["title"],
            "exam": row["exam"],
            "text": row["stem"],
            "primary_ch": row["primary_ch"],
            "ch_source": (row["ch_source"] or "") if "ch_source" in row.keys() else "",
            "related_chs": json.loads(row["related_chs_json"] or "[]"),
            "concept_ids": json.loads(row["concept_ids_json"] or "[]") if "concept_ids_json" in row.keys() else [],
            "tags": json.loads(row["tags_json"] or "[]"),
            "scene": json.loads(row["scene_json"] or "{}"),
            "problem": row["problem"],
            "answer": row["answer"],
            "socratic": json.loads(row["socratic_json"] or "[]"),
            "mastery": row["mastery"],
            "wrong_count": row["wrong_count"],
            "mark_status": row["mark_status"] if "mark_status" in row.keys() else "wrong",
            "student_attempt": row["student_attempt"] if "student_attempt" in row.keys() else "",
            "diagnosis": json.loads(row["diagnosis_json"] or "{}") if "diagnosis_json" in row.keys() else {},
            "crop_box": json.loads(row["crop_box_json"] or "[]") if "crop_box_json" in row.keys() else [],
            "diagram_box": json.loads(row["diagram_box_json"] or "[]") if "diagram_box_json" in row.keys() else [],
            "image_url": f"/api/questions/{row['id']}/image" if has_img else "",
            "ts": row["updated_at"],
        }

    def _sync_question_kg(self, db: sqlite3.Connection, q: dict[str, Any], now: str) -> None:
        qid = q["id"]
        qnid = f"q:{qid}"
        db.execute("DELETE FROM kg_edges WHERE src = ? AND source = 'auto_q'", (qnid,))
        pch = q.get("primary_ch")
        meta = json.dumps({"mastery": q.get("mastery", "todo"), "wrong_count": int(q.get("wrong_count") or 0), "exam": q.get("exam") or ""}, ensure_ascii=False)
        db.execute(
            """INSERT INTO kg_nodes(id, kind, label, ch, strand, meta_json, updated_at)
               VALUES (?, 'question', ?, ?, '', ?, ?)
               ON CONFLICT(id) DO UPDATE SET label=excluded.label, ch=excluded.ch, meta_json=excluded.meta_json, updated_at=excluded.updated_at""",
            (qnid, q.get("title") or "未命名题目", pch, meta, now),
        )
        edges: list[tuple[str, str, str, float]] = []
        if pch is not None:
            edges.append((qnid, f"ch:{pch}", "TESTS_PRIMARY", 1.5))
        for rc in q.get("related_chs") or []:
            if rc != pch:
                edges.append((qnid, f"ch:{rc}", "TESTS_RELATED", 1.0))
        cset = {str(cid) for cid in (q.get("concept_ids") or [])}
        diag = q.get("diagnosis") or {}
        if diag.get("weak_concept_id"):
            cset.add(str(diag["weak_concept_id"]))
        if diag.get("root_prereq_id"):
            cset.add(str(diag["root_prereq_id"]))
        for cid in cset:
            edges.append((qnid, cid, "TESTS_CONCEPT", 1.5))
        for src, dst, rel, wt in edges:
            db.execute(
                """INSERT INTO kg_edges(id, src, dst, rel, weight, source, note, updated_at)
                   VALUES (?, ?, ?, ?, ?, 'auto_q', '', ?)
                   ON CONFLICT(src, dst, rel) DO UPDATE SET weight=excluded.weight, updated_at=excluded.updated_at""",
                (new_id("ke_"), src, dst, rel, wt, now),
            )

    def _materialize_question_crop(self, qid: str, q: dict[str, Any], prev_path: str, prev_box: list[Any]) -> tuple[str, list[Any]]:
        import base64
        from PIL import Image
        import io as _io

        img_data = str(q.get("image_data") or "").strip()
        raw_box = q.get("crop_box")
        box: list[float] = [float(v) for v in raw_box[:4]] if isinstance(raw_box, list) and len(raw_box) >= 4 else []
        raw_dbox = q.get("diagram_box")
        dbox: list[float] = [float(v) for v in raw_dbox[:4]] if isinstance(raw_dbox, list) and len(raw_dbox) >= 4 else []
        dst = self.crops_dir / f"{qid}.jpg"
        if img_data.startswith("data:") and ";base64," in img_data:
            try:
                raw = base64.b64decode(img_data.split(";base64,", 1)[1])
                img = Image.open(_io.BytesIO(raw)).convert("RGB")
                img.save(dst, format="JPEG", quality=90, optimize=True)
                return str(dst), box or prev_box
            except Exception:
                pass
        pid = str(q.get("paper_id") or "")
        pno = int(q.get("page_no") or 0)
        if (box or dbox) and pid and pno > 0:
            src_img = self.get_page_image_path(pid, pno)
            if src_img and src_img.is_file():
                try:
                    from paper_ingest import crop_page_image_bytes
                    parts = []
                    if box:
                        parts.append(Image.open(_io.BytesIO(crop_page_image_bytes(src_img, box))).convert("RGB"))
                    if dbox:
                        parts.append(Image.open(_io.BytesIO(crop_page_image_bytes(src_img, dbox))).convert("RGB"))
                    if len(parts) == 1:
                        parts[0].save(dst, format="JPEG", quality=92, optimize=True)
                    elif len(parts) >= 2:
                        mw = max(p.width for p in parts)
                        pad = 12
                        th = sum(p.height for p in parts) + pad * (len(parts) - 1)
                        canvas = Image.new("RGB", (mw, th), (255, 255, 255))
                        cy = 0
                        for p in parts:
                            canvas.paste(p, ((mw - p.width) // 2, cy))
                            cy += p.height + pad
                        canvas.save(dst, format="JPEG", quality=92, optimize=True)
                    return str(dst), box
                except Exception:
                    pass
        if prev_path and Path(prev_path).is_file():
            return prev_path, box or prev_box
        return "", box or prev_box

    def save_question(self, q: dict[str, Any]) -> dict[str, Any]:
        qid = str(q.get("id") or new_id("q_"))
        title = str(q.get("title") or "未命名题目")
        stem = str(q.get("text") or q.get("stem") or "")
        tags = q.get("tags") or []
        rel = q.get("related_chs") or []
        cids = q.get("concept_ids") or []
        pch = q.get("primary_ch")
        pch_val = int(pch) if pch is not None and str(pch) != "" else None
        ch_source = str(q.get("ch_source") or "").strip()
        mark_status = str(q.get("mark_status") or "wrong")
        attempt = str(q.get("student_attempt") or "")
        diag = q.get("diagnosis") or {}
        default_mastery = "ok" if mark_status == "correct" else "todo"
        mastery = str(q.get("mastery") or default_mastery)
        wrong_cnt = int(q.get("wrong_count") or (1 if mastery != "ok" else 0))
        now = _now()
        with self.connect() as db:
            old = db.execute("SELECT crop_path, crop_box_json FROM questions WHERE id = ?", (qid,)).fetchone()
            prev_path = str(old["crop_path"] or "") if old else ""
            prev_box = json.loads(old["crop_box_json"] or "[]") if old else []
        crop_path, crop_box = self._materialize_question_crop(qid, q, prev_path, prev_box)
        with self.connect() as db:
            db.execute(
                """INSERT INTO questions(
                       id, paper_id, page_no, q_no, title, exam, stem, primary_ch, ch_source,
                       related_chs_json, concept_ids_json, tags_json, scene_json, problem, answer, socratic_json,
                       mastery, wrong_count, mark_status, student_attempt, diagnosis_json, crop_path, crop_box_json, diagram_box_json, updated_at
                   ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                   ON CONFLICT(id) DO UPDATE SET
                       paper_id=excluded.paper_id, page_no=excluded.page_no, q_no=excluded.q_no,
                       title=excluded.title, exam=excluded.exam, stem=excluded.stem,
                       primary_ch=excluded.primary_ch, ch_source=CASE WHEN excluded.ch_source != '' THEN excluded.ch_source ELSE questions.ch_source END, related_chs_json=excluded.related_chs_json,
                       concept_ids_json=excluded.concept_ids_json,
                       tags_json=excluded.tags_json, scene_json=excluded.scene_json,
                       problem=excluded.problem, answer=excluded.answer,
                       socratic_json=excluded.socratic_json, mastery=excluded.mastery,
                       mark_status=excluded.mark_status, student_attempt=excluded.student_attempt,
                       diagnosis_json=excluded.diagnosis_json,
                       crop_path=excluded.crop_path, crop_box_json=excluded.crop_box_json, diagram_box_json=excluded.diagram_box_json,
                       updated_at=excluded.updated_at""",
                (
                    qid, str(q.get("paper_id") or ""), int(q.get("page_no") or 0), str(q.get("q_no") or ""),
                    title, str(q.get("exam") or ""), stem, pch_val, ch_source,
                    json.dumps(rel, ensure_ascii=False), json.dumps(cids, ensure_ascii=False),
                    json.dumps(tags, ensure_ascii=False),
                    json.dumps(q.get("scene") or {}, ensure_ascii=False),
                    str(q.get("problem") or ""), str(q.get("answer") or ""),
                    json.dumps(q.get("socratic") or [], ensure_ascii=False),
                    mastery, wrong_cnt, mark_status, attempt, json.dumps(diag, ensure_ascii=False),
                    crop_path, json.dumps(crop_box), json.dumps(q.get("diagram_box") or []), now,
                ),
            )
            db.execute("DELETE FROM questions_fts WHERE q_id = ?", (qid,))
            db.execute(
                "INSERT INTO questions_fts(q_id, title_tok, stem_tok, tags_tok) VALUES (?, ?, ?, ?)",
                (qid, tokenize_fts(title), tokenize_fts(stem), tokenize_fts(" ".join(tags))),
            )
            saved = self._row_to_question(db.execute("SELECT * FROM questions WHERE id = ?", (qid,)).fetchone())
            self._sync_question_kg(db, saved, now)
            return saved

    def get_question_image_path(self, q_id: str) -> Path | None:
        with self.connect() as db:
            row = db.execute("SELECT crop_path FROM questions WHERE id = ?", (q_id,)).fetchone()
            if not row or not row["crop_path"]:
                return None
            p = Path(row["crop_path"])
            return p if p.is_file() else None

    def list_questions(
        self,
        *,
        paper_id: str | None = None,
        paper_ids: list[str] | None = None,
        ch: int | None = None,
        mastery: str | None = None,
    ) -> list[dict[str, Any]]:
        clauses: list[str] = ["1=1"]
        params: list[Any] = []
        if paper_id is not None:
            clauses.append("paper_id = ?")
            params.append(paper_id)
        if paper_ids is not None:
            if not paper_ids:
                return []
            ph = ",".join("?" for _ in paper_ids)
            clauses.append(f"paper_id IN ({ph})")
            params.extend(paper_ids)
        if mastery in ("todo", "ok"):
            clauses.append("mastery = ?")
            params.append(mastery)
        with self.connect() as db:
            rows = db.execute(
                f"SELECT * FROM questions WHERE {' AND '.join(clauses)} ORDER BY updated_at DESC",
                params,
            ).fetchall()
            items = [self._row_to_question(r) for r in rows]
        if ch is not None:
            items = [x for x in items if x["primary_ch"] == ch or ch in (x.get("related_chs") or [])]
        return items

    def toggle_mastery(self, q_id: str) -> dict[str, Any] | None:
        with self.connect() as db:
            row = db.execute("SELECT mastery, wrong_count FROM questions WHERE id = ?", (q_id,)).fetchone()
            if not row:
                return None
            nxt = "ok" if row["mastery"] != "ok" else "todo"
            wc = row["wrong_count"] + (1 if nxt == "todo" else 0)
            now = _now()
            db.execute(
                "UPDATE questions SET mastery = ?, wrong_count = ?, updated_at = ? WHERE id = ?",
                (nxt, wc, now, q_id),
            )
            updated = self._row_to_question(db.execute("SELECT * FROM questions WHERE id = ?", (q_id,)).fetchone())
            self._sync_question_kg(db, updated, now)
            return updated

    def save_question_diagnosis(self, q_id: str, diagnosis: dict[str, Any], student_attempt: str | None = None) -> dict[str, Any] | None:
        with self.connect() as db:
            row = db.execute("SELECT * FROM questions WHERE id = ?", (q_id,)).fetchone()
            if not row:
                return None
            now = _now()
            att = row["student_attempt"] if student_attempt is None else str(student_attempt)
            cids = json.loads(row["concept_ids_json"] or "[]")
            for k in ("weak_concept_id", "root_prereq_id"):
                val = diagnosis.get(k)
                if val and val not in cids:
                    cids.append(val)
            db.execute(
                "UPDATE questions SET diagnosis_json = ?, student_attempt = ?, concept_ids_json = ?, updated_at = ? WHERE id = ?",
                (json.dumps(diagnosis, ensure_ascii=False), att, json.dumps(cids, ensure_ascii=False), now, q_id),
            )
            updated = self._row_to_question(db.execute("SELECT * FROM questions WHERE id = ?", (q_id,)).fetchone())
            self._sync_question_kg(db, updated, now)
            return updated

    def delete_question(self, q_id: str) -> bool:
        img_p = self.get_question_image_path(q_id)
        with self.connect() as db:
            cur = db.execute("DELETE FROM questions WHERE id = ?", (q_id,))
            db.execute("DELETE FROM questions_fts WHERE q_id = ?", (q_id,))
            qnid = f"q:{q_id}"
            db.execute("DELETE FROM kg_edges WHERE src = ? OR dst = ?", (qnid, qnid))
            db.execute("DELETE FROM kg_nodes WHERE id = ?", (qnid,))
        if img_p and img_p.is_file():
            try:
                img_p.unlink()
            except Exception:
                pass
        return cur.rowcount > 0

    # ── FTS5 全文检索(原卷页面 + 已拆题目) ────────────────────────────
    def search_all(self, query: str, limit: int = 20) -> dict[str, Any]:
        expr = _fts_match_expr(query)
        if not expr:
            return {"questions": [], "pages": []}
        with self.connect() as db:
            q_rows = db.execute(
                """SELECT q.*, bm25(questions_fts) AS rank
                   FROM questions_fts f
                   JOIN questions q ON q.id = f.q_id
                   WHERE questions_fts MATCH ?
                   ORDER BY rank LIMIT ?""",
                (expr, limit),
            ).fetchall()
            p_rows = db.execute(
                """SELECT pp.paper_id, pp.page_no, p.title, p.exam_type, p.grade,
                          substr(pp.text, 1, 240) AS excerpt, bm25(pages_fts) AS rank
                   FROM pages_fts f
                   JOIN paper_pages pp ON pp.paper_id = f.paper_id AND pp.page_no = f.page_no
                   JOIN papers p ON p.id = pp.paper_id
                   WHERE pages_fts MATCH ?
                   ORDER BY rank LIMIT ?""",
                (expr, limit),
            ).fetchall()
        return {
            "questions": [self._row_to_question(r) for r in q_rows],
            "pages": [dict(r) for r in p_rows],
        }

    # ── 模型池持久化 ─────────────────────────────────────────────────
    def get_model_pool(self) -> dict[str, Any]:
        with self.connect() as db:
            rows = db.execute("SELECT * FROM model_configs ORDER BY sort_order, uid").fetchall()
            act = db.execute("SELECT v FROM meta_kv WHERE k = 'active_uid'").fetchone()
            models = [
                {
                    "uid": r["uid"], "label": r["label"], "model_id": r["model_id"],
                    "provider": r["provider"], "protocol": r["protocol"], "base_url": r["base_url"],
                    "api_key": r["api_key"], "max_output_tokens": r["max_output_tokens"],
                    "timeout_seconds": r["timeout_seconds"], "enabled": bool(r["enabled"]),
                    "price_in": r["price_in"], "price_out": r["price_out"],
                    "vision_ok": bool(r["vision_ok"]) if "vision_ok" in r.keys() else False,
                    "resolved_pricing": resolve_pricing(r["model_id"], r["protocol"], r["price_in"], r["price_out"]),
                }
                for r in rows
            ]
            return {"active_uid": act["v"] if act else "", "models": models}

    def save_model_pool(self, pool: dict[str, Any]) -> dict[str, Any]:
        models = pool.get("models") or []
        active_uid = str(pool.get("active_uid") or "")
        with self.connect() as db:
            db.execute("DELETE FROM model_configs")
            for idx, m in enumerate(models):
                pin = m.get("price_in")
                pout = m.get("price_out")
                db.execute(
                    """INSERT INTO model_configs(uid, label, model_id, provider, protocol, base_url, api_key, max_output_tokens, timeout_seconds, enabled, sort_order, price_in, price_out, vision_ok)
                       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
                    (
                        str(m.get("uid") or f"m_{int(time.time())}_{idx}"),
                        str(m.get("label") or ""),
                        str(m.get("model_id") or ""),
                        str(m.get("provider") or ""),
                        str(m.get("protocol") or "openai"),
                        str(m.get("base_url") or ""),
                        str(m.get("api_key") or ""),
                        int(m.get("max_output_tokens") or 4096),
                        int(m.get("timeout_seconds") or 90),
                        1 if m.get("enabled", True) else 0,
                        idx,
                        float(pin) if pin is not None and str(pin) != "" else None,
                        float(pout) if pout is not None and str(pout) != "" else None,
                        1 if m.get("vision_ok") else 0,
                    ),
                )
            db.execute(
                "INSERT INTO meta_kv(k, v) VALUES ('active_uid', ?) ON CONFLICT(k) DO UPDATE SET v=excluded.v",
                (active_uid,),
            )
        return self.get_model_pool()

    # ── 预算与 Token 费用统计 ────────────────────────────────────────
    def get_budgets(self) -> dict[str, Any]:
        day = datetime.now(timezone.utc).strftime("%Y-%m-%d")
        with self.connect() as db:
            kv = {r["k"]: r["v"] for r in db.execute("SELECT k, v FROM meta_kv WHERE k IN ('budget_cost_cny', 'budget_calls')").fetchall()}
            row = db.execute(
                "SELECT COALESCE(SUM(requests),0) AS reqs, COALESCE(SUM(cost_cny),0.0) AS cost FROM model_usage_daily WHERE day = ?",
                (day,),
            ).fetchone()
        return {
            "day": day,
            "cost_cap": float(kv.get("budget_cost_cny", "5")),
            "calls_cap": int(float(kv.get("budget_calls", "0"))),
            "cost_used": round(float(row["cost"]), 4),
            "calls_used": int(row["reqs"]),
        }

    def save_budgets(self, *, cost_cap: float, calls_cap: int) -> dict[str, Any]:
        c_cap = max(0.0, round(float(cost_cap), 2))
        n_cap = max(0, int(calls_cap))
        with self.connect() as db:
            for k, v in (("budget_cost_cny", str(c_cap)), ("budget_calls", str(n_cap))):
                db.execute("INSERT INTO meta_kv(k, v) VALUES (?, ?) ON CONFLICT(k) DO UPDATE SET v=excluded.v", (k, v))
        return self.get_budgets()

    def check_budget(self) -> None:
        b = self.get_budgets()
        if b["cost_cap"] > 0 and b["cost_used"] >= b["cost_cap"]:
            raise ValueError(f"今日模型费用已达上限 ¥{b['cost_cap']:.2f}（已用 ¥{b['cost_used']:.2f}），请在「⚙ 设置 → 每日预算」调高上限")
        if b["calls_cap"] > 0 and b["calls_used"] >= b["calls_cap"]:
            raise ValueError(f"今日模型调用次数已达上限 {b['calls_cap']} 次，请在「⚙ 设置 → 每日预算」调高上限")

    def record_usage(self, model: dict[str, Any], app: str, usage: dict[str, Any] | None) -> None:
        day = datetime.now(timezone.utc).strftime("%Y-%m-%d")
        mid = str(model.get("model_id") or "")
        proto = str(model.get("protocol") or "openai")
        u = usage or {}
        in_tok = int(u.get("prompt_tokens") or u.get("input_tokens") or 0)
        out_tok = int(u.get("completion_tokens") or u.get("output_tokens") or 0)
        pr = resolve_pricing(mid, proto, model.get("price_in"), model.get("price_out"))
        cost = 0.0
        if pr["input"] is not None and pr["output"] is not None:
            cost = (in_tok * pr["input"] + out_tok * pr["output"]) / 1_000_000.0
        with self.connect() as db:
            db.execute(
                """INSERT INTO model_usage_daily(day, model_id, protocol, app, requests, input_tokens, output_tokens, cost_cny)
                   VALUES (?, ?, ?, ?, 1, ?, ?, ?)
                   ON CONFLICT(day, model_id, protocol, app) DO UPDATE SET
                       requests = requests + 1,
                       input_tokens = input_tokens + excluded.input_tokens,
                       output_tokens = output_tokens + excluded.output_tokens,
                       cost_cny = cost_cny + excluded.cost_cny""",
                (day, mid, proto, app or "other", in_tok, out_tok, cost),
            )

    def get_usage_summary(self, days: int = 30) -> dict[str, Any]:
        with self.connect() as db:
            totals = db.execute(
                """SELECT COALESCE(SUM(requests),0) AS reqs, COALESCE(SUM(input_tokens),0) AS in_tok,
                          COALESCE(SUM(output_tokens),0) AS out_tok, COALESCE(SUM(cost_cny),0.0) AS cost
                   FROM model_usage_daily WHERE day >= date('now', ?)""",
                (f"-{max(1, days) - 1} days",),
            ).fetchone()
            by_model = [
                dict(r) for r in db.execute(
                    """SELECT model_id, protocol, SUM(requests) AS reqs, SUM(input_tokens) AS in_tok,
                              SUM(output_tokens) AS out_tok, SUM(cost_cny) AS cost
                       FROM model_usage_daily WHERE day >= date('now', ?)
                       GROUP BY model_id, protocol ORDER BY cost DESC, reqs DESC""",
                    (f"-{max(1, days) - 1} days",),
                ).fetchall()
            ]
            by_app = [
                dict(r) for r in db.execute(
                    """SELECT app, SUM(requests) AS reqs, SUM(input_tokens) AS in_tok,
                              SUM(output_tokens) AS out_tok, SUM(cost_cny) AS cost
                       FROM model_usage_daily WHERE day >= date('now', ?)
                       GROUP BY app ORDER BY cost DESC, reqs DESC""",
                    (f"-{max(1, days) - 1} days",),
                ).fetchall()
            ]
        return {"days": days, "budget": self.get_budgets(), "totals": dict(totals), "by_model": by_model, "by_app": by_app}

    # ── 知识图谱 (KG Nodes / Edges / 溯源遍历) ────────────────────────
    def seed_kg_base(self, chapters: list[dict[str, Any]], kg_base: dict[str, Any]) -> None:
        now = _now()
        with self.connect() as db:
            db.execute("DELETE FROM kg_edges WHERE source = 'seed'")
            db.execute("DELETE FROM kg_nodes WHERE kind IN ('chapter', 'concept', 'demo')")
            for i, c in enumerate(chapters):
                strand = c.get("strand") or "数与代数"
                meta = json.dumps({"grade": c.get("grade") or "", "vol": c.get("vol") or "", "summary": c.get("summary") or ""}, ensure_ascii=False)
                db.execute(
                    "INSERT INTO kg_nodes(id, kind, label, ch, strand, meta_json, updated_at) VALUES (?, 'chapter', ?, ?, ?, ?, ?)",
                    (f"ch:{i}", c.get("name") or f"第{i}章", i, strand, meta, now),
                )
                for p in c.get("prev") or []:
                    db.execute(
                        "INSERT OR IGNORE INTO kg_edges(id, src, dst, rel, weight, source, note, updated_at) VALUES (?, ?, ?, 'PREREQ', 1.2, 'seed', '教材前置章节', ?)",
                        (new_id("ke_"), f"ch:{p}", f"ch:{i}", now),
                    )
                for k, dm in enumerate(c.get("demos") or []):
                    d_id = f"dm:{i}-{k}"
                    db.execute(
                        "INSERT INTO kg_nodes(id, kind, label, ch, strand, meta_json, updated_at) VALUES (?, 'demo', ?, ?, ?, ?, ?)",
                        (d_id, dm.get("t") or "", i, strand, json.dumps({"k": k}, ensure_ascii=False), now),
                    )
                    db.execute(
                        "INSERT OR IGNORE INTO kg_edges(id, src, dst, rel, weight, source, note, updated_at) VALUES (?, ?, ?, 'CONTAINS', 1.0, 'seed', '', ?)",
                        (new_id("ke_"), f"ch:{i}", d_id, now),
                    )

            ch_strands = {i: (c.get("strand") or "数与代数") for i, c in enumerate(chapters)}
            for cp in kg_base.get("concepts") or []:
                cid = str(cp["id"])
                chi = int(cp["ch"])
                meta = json.dumps({"ckind": cp.get("kind") or "concept", "demo_k": cp.get("demo_k")}, ensure_ascii=False)
                db.execute(
                    "INSERT INTO kg_nodes(id, kind, label, ch, strand, meta_json, updated_at) VALUES (?, 'concept', ?, ?, ?, ?, ?)",
                    (cid, str(cp["name"]), chi, ch_strands.get(chi, "数与代数"), meta, now),
                )
                db.execute(
                    "INSERT OR IGNORE INTO kg_edges(id, src, dst, rel, weight, source, note, updated_at) VALUES (?, ?, ?, 'CONTAINS', 1.0, 'seed', '', ?)",
                    (new_id("ke_"), f"ch:{chi}", cid, now),
                )
                if cp.get("demo_k") is not None:
                    db.execute(
                        "INSERT OR IGNORE INTO kg_edges(id, src, dst, rel, weight, source, note, updated_at) VALUES (?, ?, ?, 'VISUALIZED_BY', 1.0, 'seed', '', ?)",
                        (new_id("ke_"), cid, f"dm:{chi}-{int(cp['demo_k'])}", now),
                    )

            for r in kg_base.get("relations") or []:
                db.execute(
                    """INSERT INTO kg_edges(id, src, dst, rel, weight, source, note, updated_at)
                       VALUES (?, ?, ?, ?, 1.0, 'seed', ?, ?)
                       ON CONFLICT(src, dst, rel) DO UPDATE SET note=excluded.note, updated_at=excluded.updated_at""",
                    (new_id("ke_"), str(r["src"]), str(r["dst"]), str(r["rel"]), str(r.get("note") or ""), now),
                )

            qrows = db.execute("SELECT * FROM questions").fetchall()
            for r in qrows:
                self._sync_question_kg(db, self._row_to_question(r), now)

    def get_kg_graph(self) -> dict[str, Any]:
        with self.connect() as db:
            nodes = [
                {
                    "id": r["id"], "kind": r["kind"], "label": r["label"],
                    "ch": r["ch"], "strand": r["strand"],
                    "meta": json.loads(r["meta_json"] or "{}"),
                }
                for r in db.execute("SELECT * FROM kg_nodes ORDER BY kind, ch, id").fetchall()
            ]
            edges = [dict(r) for r in db.execute("SELECT id, src, dst, rel, weight, source, note FROM kg_edges").fetchall()]
        return {"nodes": nodes, "edges": edges}

    def add_kg_edge(self, src: str, dst: str, rel: str = "CUSTOM", note: str = "") -> dict[str, Any]:
        rel_u = (rel or "CUSTOM").upper()
        if rel_u not in ("PREREQ", "DEPENDS", "CONTRASTS", "APPLIES", "ANALOGOUS", "CUSTOM"):
            rel_u = "CUSTOM"
        eid = new_id("ke_")
        now = _now()
        with self.connect() as db:
            db.execute(
                """INSERT INTO kg_edges(id, src, dst, rel, weight, source, note, updated_at)
                   VALUES (?, ?, ?, ?, 1.0, 'user', ?, ?)
                   ON CONFLICT(src, dst, rel) DO UPDATE SET note=excluded.note, source='user', updated_at=excluded.updated_at""",
                (eid, src, dst, rel_u, note or "", now),
            )
            row = db.execute("SELECT id, src, dst, rel, weight, source, note FROM kg_edges WHERE src=? AND dst=? AND rel=?", (src, dst, rel_u)).fetchone()
            return dict(row)

    def delete_kg_edge(self, edge_id: str) -> bool:
        with self.connect() as db:
            cur = db.execute("DELETE FROM kg_edges WHERE id = ? AND source = 'user'", (edge_id,))
            return cur.rowcount > 0

    def trace_kg_node(self, node_id: str, depth: int = 2) -> dict[str, Any]:
        g = self.get_kg_graph()
        nmap = {n["id"]: n for n in g["nodes"]}
        if node_id not in nmap:
            return {"center": None, "upstream": [], "downstream": [], "edges": [], "questions": [], "weak_prereqs": []}
        sem_rels = {"PREREQ", "DEPENDS", "APPLIES", "CONTRASTS", "ANALOGOUS", "CUSTOM"}
        up_ids, dn_ids = set(), set()
        frontier = {node_id}
        for _ in range(max(1, min(depth, 4))):
            nxt: set[str] = set()
            for e in g["edges"]:
                if e["rel"] in sem_rels and e["dst"] in frontier and e["src"] != node_id and e["src"] not in up_ids:
                    up_ids.add(e["src"])
                    nxt.add(e["src"])
            frontier = nxt
            if not frontier:
                break
        frontier = {node_id}
        for _ in range(max(1, min(depth, 4))):
            nxt = set()
            for e in g["edges"]:
                if e["rel"] in sem_rels and e["src"] in frontier and e["dst"] != node_id and e["dst"] not in dn_ids:
                    dn_ids.add(e["dst"])
                    nxt.add(e["dst"])
            frontier = nxt
            if not frontier:
                break
        keep = {node_id} | up_ids | dn_ids
        rel_edges = [e for e in g["edges"] if e["src"] in keep and e["dst"] in keep]
        qs = [nmap[e["src"]] for e in g["edges"] if e["rel"].startswith("TESTS_") and e["dst"] in keep and e["src"] in nmap]
        todo_targets = {e["dst"] for e in g["edges"] if e["rel"].startswith("TESTS_") and (nmap.get(e["src"], {}).get("meta") or {}).get("mastery") == "todo"}
        weak = [nmap[nid] for nid in up_ids if nid in todo_targets and nid in nmap]
        return {
            "center": nmap[node_id],
            "upstream": [nmap[i] for i in up_ids if i in nmap],
            "downstream": [nmap[i] for i in dn_ids if i in nmap],
            "edges": rel_edges,
            "questions": list({q["id"]: q for q in qs}.values()),
            "weak_prereqs": weak,
        }

    # ── 公网访问认证与会话签名 (PBKDF2-SHA256 + HMAC) ────────────────
    @staticmethod
    def _hash_password(password: str, salt: str | None = None) -> str:
        s = salt or secrets.token_hex(16)
        dk = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), s.encode("utf-8"), 120_000).hex()
        return f"pbkdf2_sha256${s}${dk}"

    @staticmethod
    def _verify_password(password: str, stored: str) -> bool:
        parts = (stored or "").split("$")
        if len(parts) != 3 or parts[0] != "pbkdf2_sha256":
            return False
        _, salt, expected = parts
        actual = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt.encode("utf-8"), 120_000).hex()
        return hmac.compare_digest(actual, expected)

    def _ensure_auth_defaults(self, db: sqlite3.Connection) -> dict[str, str]:
        keys = ("auth_enabled", "auth_username", "auth_password_hash", "auth_secret", "auth_version", "auth_is_default")
        rows = db.execute(f"SELECT k, v FROM meta_kv WHERE k IN ({','.join('?' * len(keys))})", keys).fetchall()
        kv = {r["k"]: r["v"] for r in rows}
        defaults: dict[str, str] = {}
        if "auth_enabled" not in kv:
            defaults["auth_enabled"] = "1"
        if "auth_username" not in kv:
            defaults["auth_username"] = "admin"
        if "auth_password_hash" not in kv:
            defaults["auth_password_hash"] = self._hash_password("math123456")
            defaults["auth_is_default"] = "1"
        if "auth_is_default" not in kv and "auth_is_default" not in defaults:
            defaults["auth_is_default"] = "0"
        if "auth_secret" not in kv:
            defaults["auth_secret"] = secrets.token_hex(32)
        if "auth_version" not in kv:
            defaults["auth_version"] = "1"
        for k, v in defaults.items():
            db.execute("INSERT OR IGNORE INTO meta_kv(k, v) VALUES (?, ?)", (k, v))
            kv[k] = v
        return kv

    def get_auth_config(self) -> dict[str, Any]:
        with self.connect() as db:
            kv = self._ensure_auth_defaults(db)
        return {
            "enabled": kv.get("auth_enabled", "1") == "1",
            "username": kv.get("auth_username", "admin"),
            "is_default_creds": kv.get("auth_is_default", "0") == "1",
            "version": int(kv.get("auth_version", "1") or "1"),
        }

    def verify_auth_credentials(self, username: str, password: str) -> bool:
        with self.connect() as db:
            kv = self._ensure_auth_defaults(db)
        u_ok = hmac.compare_digest((username or "").strip(), kv.get("auth_username", ""))
        p_ok = self._verify_password(password or "", kv.get("auth_password_hash", ""))
        return bool(u_ok and p_ok)

    def update_auth_config(
        self,
        *,
        enabled: bool | None = None,
        username: str | None = None,
        new_password: str | None = None,
        revoke_all: bool = False,
    ) -> dict[str, Any]:
        with self.connect() as db:
            kv = self._ensure_auth_defaults(db)
            if enabled is not None:
                db.execute("INSERT INTO meta_kv(k, v) VALUES ('auth_enabled', ?) ON CONFLICT(k) DO UPDATE SET v=excluded.v", ("1" if enabled else "0",))
            changed_creds = False
            if username is not None:
                u = username.strip()
                if len(u) < 2:
                    raise ValueError("用户名长度至少 2 个字符")
                if u != kv.get("auth_username"):
                    changed_creds = True
                db.execute("INSERT INTO meta_kv(k, v) VALUES ('auth_username', ?) ON CONFLICT(k) DO UPDATE SET v=excluded.v", (u,))
            if new_password is not None and new_password != "":
                if len(new_password) < 6:
                    raise ValueError("新密码长度至少 6 位")
                ph = self._hash_password(new_password)
                db.execute("INSERT INTO meta_kv(k, v) VALUES ('auth_password_hash', ?) ON CONFLICT(k) DO UPDATE SET v=excluded.v", (ph,))
                changed_creds = True
            if changed_creds:
                db.execute("INSERT INTO meta_kv(k, v) VALUES ('auth_is_default', '0') ON CONFLICT(k) DO UPDATE SET v='0'")
            if revoke_all or (new_password is not None and new_password != ""):
                next_ver = str(int(kv.get("auth_version", "1") or "1") + 1)
                db.execute("INSERT INTO meta_kv(k, v) VALUES ('auth_version', ?) ON CONFLICT(k) DO UPDATE SET v=excluded.v", (next_ver,))
                db.execute("INSERT INTO meta_kv(k, v) VALUES ('auth_secret', ?) ON CONFLICT(k) DO UPDATE SET v=excluded.v", (secrets.token_hex(32),))
        return self.get_auth_config()

    def sign_session_token(self, username: str, ttl_seconds: int = 30 * 86400) -> str:
        import base64

        with self.connect() as db:
            kv = self._ensure_auth_defaults(db)
        payload = json.dumps({
            "u": username,
            "v": int(kv.get("auth_version", "1") or "1"),
            "exp": int(time.time()) + ttl_seconds,
        }, separators=(",", ":"), ensure_ascii=False).encode("utf-8")
        b64 = base64.urlsafe_b64encode(payload).decode("ascii").rstrip("=")
        sig = hmac.new(kv["auth_secret"].encode("utf-8"), b64.encode("ascii"), hashlib.sha256).hexdigest()
        return f"{b64}.{sig}"

    def verify_session_token(self, token: str) -> str | None:
        import base64

        if not token or "." not in token:
            return None
        b64, sig = token.split(".", 1)
        try:
            with self.connect() as db:
                kv = self._ensure_auth_defaults(db)
            expected = hmac.new(kv["auth_secret"].encode("utf-8"), b64.encode("ascii"), hashlib.sha256).hexdigest()
            if not hmac.compare_digest(sig, expected):
                return None
            pad = "=" * ((4 - len(b64) % 4) % 4)
            data = json.loads(base64.urlsafe_b64decode(b64 + pad).decode("utf-8"))
            if int(data.get("exp") or 0) < int(time.time()):
                return None
            if int(data.get("v") or 0) != int(kv.get("auth_version", "1") or "1"):
                return None
            u = str(data.get("u") or "")
            return u if u == kv.get("auth_username") else None
        except Exception:
            return None
