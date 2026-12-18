/* ═════════ 统一数据与 AI 适配层 (桌面 SQLite 后端 / 纯单文件降级) ═════════ */
(function () {
const MY_KEY = 'mv2-my-demos';
let desktop = false, ready = false;
let qCache = null, poolCache = null;
let authCache = { enabled: false, authenticated: true, username: '', is_default_creds: false };
let unauthHandler = null;
const LOCAL_AUTH_KEY = 'mv2-local-auth';
const LOCAL_SESS_KEY = 'mv2-local-sess';

function readLocalQuestions() {
  try {
    const a = JSON.parse(localStorage.getItem(MY_KEY) || '[]');
    if (!Array.isArray(a)) return [];
    return a.map(x => Object.assign({ paper_id: '', page_no: 0, q_no: '', exam: '', primary_ch: null, related_chs: [], concept_ids: [], tags: [], mastery: 'todo', mark_status: 'wrong', student_attempt: '', diagnosis: {}, answer: '', socratic: [] }, x));
  } catch (e) { return []; }
}
function writeLocalQuestions(list) {
  qCache = list;
  try { localStorage.setItem(MY_KEY, JSON.stringify(list)); } catch (e) {}
}

async function apiJson(url, opts) {
  const r = await fetch(url, opts);
  const d = await r.json().catch(() => ({}));
  if (r.status === 401 && d && d.code === 'UNAUTHORIZED') {
    authCache = { enabled: true, authenticated: false, username: '', is_default_creds: !!authCache.is_default_creds };
    unauthHandler && unauthHandler(authCache);
  }
  if (!r.ok) throw new Error(d.error || ('HTTP ' + r.status));
  return d;
}

function readLocalAuth() {
  try {
    const raw = JSON.parse(localStorage.getItem(LOCAL_AUTH_KEY) || 'null');
    if (raw && typeof raw === 'object') return { enabled: !!raw.enabled, username: raw.username || 'admin', password: raw.password || '' };
  } catch (e) {}
  return { enabled: false, username: 'admin', password: '' };
}

async function reloadAuthedData() {
  if (desktop) {
    const [qs, pl] = await Promise.all([apiJson('/api/questions'), apiJson('/api/models/pool')]);
    qCache = qs.questions || [];
    poolCache = pl;
  } else {
    qCache = readLocalQuestions();
    poolCache = window.LLM ? LLM.loadPool() : { active_uid: '', models: [] };
  }
}

async function init() {
  if (ready) return desktop;
  ready = true;
  if (location.protocol !== 'file:') {
    try {
      const ctrl = new AbortController();
      const tm = setTimeout(() => ctrl.abort(), 900);
      const r = await fetch('/api/health', { signal: ctrl.signal });
      clearTimeout(tm);
      if (r.ok) {
        const info = await r.json();
        if (info && info.ok) desktop = true;
      }
    } catch (e) {}
  }
  if (desktop) {
    try {
      authCache = await apiJson('/api/auth/status');
      if (!authCache.enabled || authCache.authenticated) await reloadAuthedData();
    } catch (e) { desktop = false; }
  }
  if (!desktop) {
    const la = readLocalAuth();
    let okSess = false;
    try { okSess = sessionStorage.getItem(LOCAL_SESS_KEY) === '1'; } catch (e) {}
    authCache = { enabled: la.enabled, authenticated: !la.enabled || okSess, username: la.enabled && okSess ? la.username : (la.enabled ? '' : la.username), is_default_creds: false };
    if (authCache.authenticated) await reloadAuthedData();
  }
  return desktop;
}

function getAuthSync() { return authCache; }
async function getAuthSettings() {
  if (desktop) return apiJson('/api/settings/auth');
  const la = readLocalAuth();
  return { enabled: la.enabled, username: la.username, is_default_creds: false };
}
async function login(username, password) {
  if (desktop) {
    const r = await apiJson('/api/auth/login', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username, password }),
    });
    authCache = { enabled: r.enabled, authenticated: true, username: r.username, is_default_creds: !!r.is_default_creds };
    await reloadAuthedData();
    return authCache;
  }
  const la = readLocalAuth();
  if (String(username || '').trim() !== la.username || String(password || '') !== la.password) throw new Error('用户名或密码错误');
  try { sessionStorage.setItem(LOCAL_SESS_KEY, '1'); } catch (e) {}
  authCache = { enabled: la.enabled, authenticated: true, username: la.username, is_default_creds: false };
  await reloadAuthedData();
  return authCache;
}
async function logout() {
  if (desktop) {
    await apiJson('/api/auth/logout', { method: 'POST' });
    authCache = await apiJson('/api/auth/status');
  } else {
    try { sessionStorage.removeItem(LOCAL_SESS_KEY); } catch (e) {}
    const la = readLocalAuth();
    authCache = { enabled: la.enabled, authenticated: !la.enabled, username: '', is_default_creds: false };
  }
  qCache = null; poolCache = null;
  return authCache;
}
async function saveAuthSettings({ enabled, username, password, revoke_all }) {
  if (desktop) {
    const r = await apiJson('/api/settings/auth', {
      method: 'PUT', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ enabled, username, password, revoke_all }),
    });
    authCache = { enabled: !!r.enabled, authenticated: true, username: r.username, is_default_creds: !!r.is_default_creds };
    return r;
  }
  const la = readLocalAuth();
  const nextU = username !== undefined ? String(username).trim() : la.username;
  if (nextU.length < 2) throw new Error('用户名长度至少 2 个字符');
  const nextP = password !== undefined && password !== '' ? String(password) : la.password;
  if (enabled && nextP.length < 6) throw new Error('开启登录保护请设置至少 6 位密码');
  const saved = { enabled: enabled !== undefined ? !!enabled : la.enabled, username: nextU, password: nextP };
  try { localStorage.setItem(LOCAL_AUTH_KEY, JSON.stringify(saved)); sessionStorage.setItem(LOCAL_SESS_KEY, '1'); } catch (e) {}
  authCache = { enabled: saved.enabled, authenticated: true, username: saved.username, is_default_creds: false };
  return { ok: true, enabled: saved.enabled, username: saved.username, is_default_creds: false };
}

function getQuestionsSync() { return qCache || readLocalQuestions(); }
function getPoolSync() { return poolCache || (window.LLM ? LLM.loadPool() : { active_uid: '', models: [] }); }

async function refreshQuestions() {
  if (desktop) {
    const d = await apiJson('/api/questions');
    qCache = d.questions || [];
  } else qCache = readLocalQuestions();
  return qCache;
}

async function saveQuestion(rec) {
  if (desktop) {
    const res = await apiJson('/api/questions', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(rec) });
    await refreshQuestions();
    return res.question;
  }
  const list = getQuestionsSync().slice(), idx = list.findIndex(x => x.id === rec.id);
  if (idx >= 0) list[idx] = rec; else list.unshift(rec);
  writeLocalQuestions(list);
  return rec;
}

async function saveDiagnosis(id, diagnosis, student_attempt) {
  if (desktop) {
    const res = await apiJson('/api/questions/' + encodeURIComponent(id) + '/diagnosis', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ diagnosis: diagnosis || {}, student_attempt }),
    });
    await refreshQuestions();
    return res.question;
  }
  const list = getQuestionsSync().slice(), item = list.find(x => x.id === id);
  if (!item) return null;
  item.diagnosis = diagnosis || {};
  if (student_attempt !== undefined) item.student_attempt = String(student_attempt || '');
  const cids = new Set(item.concept_ids || []);
  if (item.diagnosis.weak_concept_id) cids.add(item.diagnosis.weak_concept_id);
  if (item.diagnosis.root_prereq_id) cids.add(item.diagnosis.root_prereq_id);
  item.concept_ids = [...cids];
  writeLocalQuestions(list);
  return item;
}

async function toggleMastery(id) {
  if (desktop) {
    const res = await apiJson('/api/questions/' + encodeURIComponent(id) + '/mastery', { method: 'PATCH' });
    await refreshQuestions();
    return res.question;
  }
  const list = getQuestionsSync().slice(), item = list.find(x => x.id === id);
  if (!item) return null;
  item.mastery = item.mastery === 'ok' ? 'todo' : 'ok';
  if (item.mastery === 'todo') item.wrong_count = (item.wrong_count || 0) + 1;
  writeLocalQuestions(list);
  return item;
}

async function deleteQuestion(id) {
  if (desktop) {
    await apiJson('/api/questions/' + encodeURIComponent(id), { method: 'DELETE' });
    await refreshQuestions();
    return true;
  }
  writeLocalQuestions(getQuestionsSync().filter(x => x.id !== id));
  return true;
}

async function mergeQuestions(arr) {
  const cur = getQuestionsSync(), ids = new Set(cur.map(x => x.id));
  for (const x of arr) {
    if (x && x.scene && !ids.has(x.id)) await saveQuestion(x);
  }
  return getQuestionsSync();
}

async function savePool(pool) {
  if (desktop) {
    poolCache = await apiJson('/api/models/pool', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(pool) });
    return poolCache;
  }
  poolCache = window.LLM.savePool(pool);
  return poolCache;
}

/* ── 试卷库与 FTS5 检索 ── */
async function listPapers() {
  if (!desktop) return [];
  const d = await apiJson('/api/papers');
  return d.papers || [];
}

async function uploadPaper(file, meta) {
  if (!desktop) throw new Error('PDF / DOCX 整卷解析需要运行本地桌面后端（python3 desktop/server.py）');
  const fd = new FormData();
  fd.append('file', file);
  fd.append('title', meta.title || '');
  fd.append('exam_type', meta.exam_type || '');
  fd.append('grade', meta.grade || '');
  const d = await apiJson('/api/papers/upload', { method: 'POST', body: fd });
  return d.paper;
}

async function getPaper(id) {
  if (!desktop) return null;
  return apiJson('/api/papers/' + encodeURIComponent(id));
}

async function ocrPaperPage(paperId, pageNo, box) {
  if (!desktop) throw new Error('离线 OCR 切题需要运行本地桌面服务（python3 desktop/server.py）');
  return apiJson('/api/papers/' + encodeURIComponent(paperId) + '/pages/' + pageNo + '/ocr', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(box ? { box } : {}),
  });
}

function paperCropUrl(paperId, pageNo, box) {
  if (!desktop || !paperId || !pageNo || !Array.isArray(box) || box.length < 4) return '';
  return '/api/papers/' + encodeURIComponent(paperId) + '/pages/' + pageNo + '/crop?box=' + box.slice(0, 4).map(v => Number(v).toFixed(4)).join(',');
}

function paperExportUrl(paperId, pagesSpec, format) {
  return '/api/papers/' + encodeURIComponent(paperId) + '/export?pages=' + encodeURIComponent(pagesSpec || '') + '&format=' + encodeURIComponent(format || 'pdf');
}

function questionsExportDocxUrl({ mastery, ch, repeat, include_answers } = {}) {
  const qs = [];
  if (mastery === 'todo' || mastery === 'ok') qs.push('mastery=' + mastery);
  if (ch !== undefined && ch !== '') qs.push('ch=' + encodeURIComponent(ch));
  if (repeat) qs.push('repeat=1');
  qs.push('include_answers=' + (include_answers === false ? '0' : '1'));
  return '/api/questions/export/docx?' + qs.join('&');
}

async function deletePaper(id) {
  if (!desktop) return false;
  await apiJson('/api/papers/' + encodeURIComponent(id), { method: 'DELETE' });
  await refreshQuestions();
  return true;
}

async function searchAll(q) {
  const kw = String(q || '').trim();
  if (!kw) return { questions: [], pages: [] };
  if (desktop) return apiJson('/api/search?q=' + encodeURIComponent(kw));
  const lq = kw.toLowerCase();
  const qs = getQuestionsSync().filter(x => (x.title + ' ' + (x.text || '') + ' ' + (x.tags || []).join(' ')).toLowerCase().includes(lq));
  return { questions: qs, pages: [] };
}

/* ── AI 代理（桌面端走 Python httpx，彻底避免浏览器 CORS） ── */
async function discoverModels(args) {
  const preset = window.LLM && LLM.findPresetByUrl && LLM.findPresetByUrl(args && args.base_url, args && args.preset_id);
  const payload = Object.assign({
    discover_url: preset && preset.discover_url || '',
    discover_protocol: preset && preset.discover_protocol || '',
    fallback_models: preset && preset.fallback_models || [],
  }, args || {});
  if (desktop) return apiJson('/api/models/discover', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
  return window.LLM.discoverModels(payload);
}

async function testModel(entry, signal) {
  if (desktop) return apiJson('/api/models/test', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(entry), signal });
  return window.LLM.testModel(entry, signal);
}

async function chat({ model, system, messages, max_tokens, timeout_seconds, usage_app, signal }) {
  if (desktop) {
    const res = await apiJson('/api/llm/chat', {
      method: 'POST', signal,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ model, system, messages, max_tokens, timeout_seconds, usage_app: usage_app || 'other' }),
    });
    return res.reply;
  }
  return window.LLM.chat({ model, system, messages, max_tokens, timeout_seconds, usage_app, signal });
}

/* ── 费用、预算、关于与更新 ── */
const USG_KEY = 'mv2-usage', BDG_KEY = 'mv2-budgets';
const REF_PR = [
  ['deepseek-chat', 2, 8], ['deepseek-reasoner', 4, 16],
  ['qwen-vl-max', 3, 9], ['qwen-vl-plus', 1.5, 4.5], ['qwen-max', 2.4, 9.6], ['qwen-plus', .8, 2], ['qwen-turbo', .3, .6], ['qwen-flash', .15, .6],
  ['glm-4-flash', 0, 0], ['glm-4v-flash', 0, 0], ['glm-4v-plus', 10, 10], ['glm-4v', 10, 10],
  ['glm-4.5-air', .8, 2], ['glm-4.5-flash', 0, 0], ['glm-4.5', 2, 8], ['glm-4.6', 3, 12], ['glm-4.7', 4, 16], ['glm-4', 5, 5],
  ['kimi-k2', 4, 16], ['moonshot-v1', 2, 10], ['minimax', 1, 4], ['doubao', .8, 2],
  ['gemini-2.5-flash', 1.1, 4.4], ['gemini-2.5-pro', 9, 72],
  ['gpt-4o-mini', 1.1, 4.4], ['gpt-4o', 18, 72],
  ['claude-3-7-sonnet', 21.8, 108.8], ['claude-3-5-sonnet', 21.8, 108.8], ['claude-sonnet-4', 21.8, 108.8],
  ['sensenova-6.8-flash-lite', 0, 0],
];
function resolveLocalPrice(m) {
  if (m && m.price_in != null && m.price_out != null && m.price_in !== '' && m.price_out !== '') return { input: +m.price_in, output: +m.price_out, source: 'custom' };
  if (m && m.protocol === 'ollama') return { input: 0, output: 0, source: 'local_free' };
  const id = String(m && m.model_id || '').toLowerCase();
  const hit = REF_PR.find(([pat]) => id.includes(pat));
  return hit ? { input: hit[1], output: hit[2], source: 'builtin' } : { input: null, output: null, source: 'unpriced' };
}
function todayStr() { return new Date().toISOString().slice(0, 10); }
function readLocalUsage() { try { return JSON.parse(localStorage.getItem(USG_KEY) || '[]'); } catch (e) { return []; } }
function recordLocalUsage(arg, appLegacy, usageLegacy) {
  if (desktop) return;
  const opts = (arg && arg.model) ? arg : { model: arg, app: appLegacy, input_tokens: usageLegacy && (usageLegacy.prompt_tokens || usageLegacy.input_tokens), output_tokens: usageLegacy && (usageLegacy.completion_tokens || usageLegacy.output_tokens) };
  const model = opts.model; if (!model) return;
  const app = opts.app || 'other', day = todayStr(), inT = +(opts.input_tokens || 0), outT = +(opts.output_tokens || 0);
  const pr = resolveLocalPrice(model), cost = (pr.input != null && pr.output != null) ? (inT * pr.input + outT * pr.output) / 1e6 : 0;
  const list = readLocalUsage(), hit = list.find(x => x.day === day && x.model_id === model.model_id && x.app === app);
  if (hit) { hit.reqs++; hit.in_tok += inT; hit.out_tok += outT; hit.cost += cost; }
  else list.push({ day, model_id: model.model_id, protocol: model.protocol || 'openai', app, reqs: 1, in_tok: inT, out_tok: outT, cost });
  try { localStorage.setItem(USG_KEY, JSON.stringify(list.slice(-300))); } catch (e) {}
}
function getLocalBudgets() {
  let cfg = { cost_cap: 5, calls_cap: 0 }; try { cfg = Object.assign(cfg, JSON.parse(localStorage.getItem(BDG_KEY) || '{}')); } catch (e) {}
  const day = todayStr(), today = readLocalUsage().filter(x => x.day === day);
  return { day, cost_cap: +cfg.cost_cap || 0, calls_cap: +cfg.calls_cap || 0,
    cost_used: +today.reduce((a, x) => a + x.cost, 0).toFixed(4), calls_used: today.reduce((a, x) => a + x.reqs, 0) };
}
function checkLocalBudget() {
  if (desktop) return { allowed: true };
  const b = getLocalBudgets();
  if (b.cost_cap > 0 && b.cost_used >= b.cost_cap) return { allowed: false, reason: '今日模型费用已达上限 ¥' + b.cost_cap.toFixed(2) + '（已用 ¥' + b.cost_used.toFixed(2) + '），请在「⚙ 设置 → 每日预算」调高上限' };
  if (b.calls_cap > 0 && b.calls_used >= b.calls_cap) return { allowed: false, reason: '今日模型调用次数已达上限 ' + b.calls_cap + ' 次，请在「⚙ 设置 → 每日预算」调高上限' };
  return { allowed: true };
}
async function getBudgets() { return desktop ? apiJson('/api/settings/budgets') : getLocalBudgets(); }
async function saveBudgets(cfg) {
  if (desktop) return apiJson('/api/settings/budgets', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(cfg) });
  try { localStorage.setItem(BDG_KEY, JSON.stringify({ cost_cap: +cfg.cost_cap || 0, calls_cap: +cfg.calls_cap || 0 })); } catch (e) {}
  return getLocalBudgets();
}
async function getUsage(days = 30) {
  if (desktop) return apiJson('/api/usage?days=' + (+days || 30));
  const list = readLocalUsage(), sum = (arr, k) => arr.reduce((a, x) => a + (x[k] || 0), 0);
  const byM = {}, byA = {};
  list.forEach(x => {
    const mk = x.protocol + ':' + x.model_id;
    (byM[mk] = byM[mk] || { model_id: x.model_id, protocol: x.protocol, reqs: 0, in_tok: 0, out_tok: 0, cost: 0 });
    byM[mk].reqs += x.reqs; byM[mk].in_tok += x.in_tok; byM[mk].out_tok += x.out_tok; byM[mk].cost += x.cost;
    (byA[x.app] = byA[x.app] || { app: x.app, reqs: 0, in_tok: 0, out_tok: 0, cost: 0 });
    byA[x.app].reqs += x.reqs; byA[x.app].in_tok += x.in_tok; byA[x.app].out_tok += x.out_tok; byA[x.app].cost += x.cost;
  });
  return { days, budget: getLocalBudgets(), totals: { reqs: sum(list, 'reqs'), in_tok: sum(list, 'in_tok'), out_tok: sum(list, 'out_tok'), cost: sum(list, 'cost') }, by_model: Object.values(byM), by_app: Object.values(byA) };
}
async function getAbout() {
  if (desktop) return apiJson('/api/about');
  return { app: '初中数学 · 知识图谱与试卷伴读', version: '0.2.0', date: '2026-12-18', license: 'MIT', repo: 'https://github.com/SourceAstra/math-graph',
    release_notes: [{ title: 'v0.2.0 (2026-12-18)', items: ['纯单文件离线版：支持全部 31 章 50 个原生交互演示、拍照单题生题与全局 AI 助教'] }],
    runtime: { python: '纯浏览器单文件模式', platform: navigator.platform || 'Browser', data_dir: '浏览器 localStorage', fts5: false, docx_office: false } };
}
async function checkUpdates() {
  if (desktop) return apiJson('/api/updates/check');
  return { state: 'unavailable', reason: '纯单文件模式下请访问 GitHub 仓库查看最新版本' };
}

/* ── 知识图谱（桌面 SQLite 图表 / 单文件纯函数派生） ── */
const KG_EDGES_KEY = 'mv2-kg-edges';
function readLocalCustomEdges() { try { const a = JSON.parse(localStorage.getItem(KG_EDGES_KEY) || '[]'); return Array.isArray(a) ? a : []; } catch (e) { return []; } }
function writeLocalCustomEdges(list) { try { localStorage.setItem(KG_EDGES_KEY, JSON.stringify(list)); } catch (e) {} }

function buildLocalGraph() {
  const chs = window.CHAPTERS || [], base = window.KG_BASE || { concepts: [], relations: [] };
  const nodes = [], edges = [], addE = (id, src, dst, rel, source, note) => edges.push({ id, src, dst, rel, weight: 1, source: source || 'seed', note: note || '' });
  chs.forEach((c, i) => {
    const strand = c.strand || '数与代数';
    nodes.push({ id: 'ch:' + i, kind: 'chapter', label: c.name, ch: i, strand, meta: { grade: c.grade, vol: c.vol, summary: c.summary || '' } });
    (c.prev || []).forEach(p => addE('sp_' + p + '_' + i, 'ch:' + p, 'ch:' + i, 'PREREQ', 'seed', '教材前置章节'));
    (c.demos || []).forEach((dm, k) => {
      const did = 'dm:' + i + '-' + k;
      nodes.push({ id: did, kind: 'demo', label: dm.t, ch: i, strand, meta: { k } });
      addE('scd_' + i + '_' + k, 'ch:' + i, did, 'CONTAINS', 'seed', '');
    });
  });
  (base.concepts || []).forEach(cp => {
    const strand = (chs[cp.ch] && chs[cp.ch].strand) || '数与代数';
    nodes.push({ id: cp.id, kind: 'concept', label: cp.name, ch: cp.ch, strand, meta: { ckind: cp.kind || 'concept', demo_k: cp.demo_k } });
    addE('scc_' + cp.ch + '_' + cp.id, 'ch:' + cp.ch, cp.id, 'CONTAINS', 'seed', '');
    if (cp.demo_k != null) addE('scv_' + cp.id, cp.id, 'dm:' + cp.ch + '-' + cp.demo_k, 'VISUALIZED_BY', 'seed', '');
  });
  (base.relations || []).forEach((r, idx) => addE('sr_' + idx, r.src, r.dst, r.rel, 'seed', r.note || ''));
  getQuestionsSync().forEach(q => {
    const qnid = 'q:' + q.id;
    nodes.push({ id: qnid, kind: 'question', label: q.title || '未命名题目', ch: q.primary_ch, strand: '', meta: { mastery: q.mastery || 'todo', wrong_count: q.wrong_count || 0, exam: q.exam || '' } });
    if (q.primary_ch != null) addE('sqp_' + q.id, qnid, 'ch:' + q.primary_ch, 'TESTS_PRIMARY', 'auto_q', '');
    (q.related_chs || []).forEach(rc => { if (rc !== q.primary_ch) addE('sqr_' + q.id + '_' + rc, qnid, 'ch:' + rc, 'TESTS_RELATED', 'auto_q', ''); });
    const cset = new Set(q.concept_ids || []);
    if (q.diagnosis && q.diagnosis.weak_concept_id) cset.add(q.diagnosis.weak_concept_id);
    if (q.diagnosis && q.diagnosis.root_prereq_id) cset.add(q.diagnosis.root_prereq_id);
    cset.forEach(cid => addE('sqc_' + q.id + '_' + cid, qnid, cid, 'TESTS_CONCEPT', 'auto_q', ''));
  });
  readLocalCustomEdges().forEach(e => edges.push(Object.assign({ weight: 1, source: 'user', note: '' }, e)));
  return { nodes, edges };
}

function traceLocalKg(g, nodeId, depth = 2) {
  const nmap = Object.fromEntries(g.nodes.map(n => [n.id, n]));
  if (!nmap[nodeId]) return { center: null, upstream: [], downstream: [], edges: [], questions: [], weak_prereqs: [] };
  const sem = new Set(['PREREQ', 'DEPENDS', 'APPLIES', 'CONTRASTS', 'ANALOGOUS', 'CUSTOM']);
  const bfs = dir => {
    const seen = new Set(); let frontier = new Set([nodeId]);
    for (let d = 0; d < depth && frontier.size; d++) {
      const nxt = new Set();
      g.edges.forEach(e => {
        if (!sem.has(e.rel)) return;
        const a = dir === 'up' ? e.dst : e.src, b = dir === 'up' ? e.src : e.dst;
        if (frontier.has(a) && b !== nodeId && !seen.has(b)) { seen.add(b); nxt.add(b); }
      });
      frontier = nxt;
    }
    return seen;
  };
  const up = bfs('up'), dn = bfs('dn'), keep = new Set([nodeId, ...up, ...dn]);
  const edges = g.edges.filter(e => keep.has(e.src) && keep.has(e.dst));
  const qMap = {}, todoTargets = new Set();
  g.edges.forEach(e => {
    if (!e.rel.startsWith('TESTS_')) return;
    if (keep.has(e.dst) && nmap[e.src]) qMap[e.src] = nmap[e.src];
    if (nmap[e.src] && nmap[e.src].meta && nmap[e.src].meta.mastery === 'todo') todoTargets.add(e.dst);
  });
  return {
    center: nmap[nodeId],
    upstream: [...up].map(id => nmap[id]).filter(Boolean),
    downstream: [...dn].map(id => nmap[id]).filter(Boolean),
    edges,
    questions: Object.values(qMap),
    weak_prereqs: [...up].filter(id => todoTargets.has(id) && nmap[id]).map(id => nmap[id]),
  };
}

async function getGraph() {
  if (desktop) return apiJson('/api/kg');
  return buildLocalGraph();
}
async function traceKg(nodeId, depth = 2) {
  if (desktop) return apiJson('/api/kg/trace?node_id=' + encodeURIComponent(nodeId) + '&depth=' + (+depth || 2));
  return traceLocalKg(buildLocalGraph(), nodeId, depth);
}
async function addKgEdge({ src, dst, rel = 'CUSTOM', note = '' }) {
  if (desktop) return (await apiJson('/api/kg/edge', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ src, dst, rel, note }) })).edge;
  const list = readLocalCustomEdges().filter(e => !(e.src === src && e.dst === dst && e.rel === rel));
  const edge = { id: 'ke_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), src, dst, rel, weight: 1, source: 'user', note: note || '' };
  list.push(edge); writeLocalCustomEdges(list); return edge;
}
async function deleteKgEdge(edgeId) {
  if (desktop) return (await apiJson('/api/kg/edge/' + encodeURIComponent(edgeId), { method: 'DELETE' })).ok;
  writeLocalCustomEdges(readLocalCustomEdges().filter(e => e.id !== edgeId));
  return true;
}

window.Store = {
  init, isDesktop: () => desktop,
  getAuthSync, getAuthSettings, saveAuthSettings, login, logout, reloadAuthedData,
  onUnauthorized: fn => { unauthHandler = fn; },
  getQuestionsSync, getPoolSync, refreshQuestions,
  saveQuestion, toggleMastery, saveDiagnosis, deleteQuestion, mergeQuestions, savePool,
  listPapers, uploadPaper, getPaper, deletePaper, ocrPaperPage, paperCropUrl, paperExportUrl, questionsExportDocxUrl, searchAll,
  discoverModels, testModel, chat,
  resolveLocalPrice, recordLocalUsage, checkLocalBudget, getBudgets, saveBudgets, getUsage, getAbout, checkUpdates,
  getGraph, traceKg, addKgEdge, deleteKgEdge,
};
})();
