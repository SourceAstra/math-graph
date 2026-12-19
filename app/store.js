/* ═════════ 统一数据与 AI 适配层（桌面 SQLite 后端为主 / 离线仅提供只读教材与图谱） ═════════ */
(function () {
window.esc = s => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const NEED_DESKTOP = '此功能需要运行本地桌面后端（python3 desktop/server.py）';
const JSON_HDR = { 'Content-Type': 'application/json' };
let desktop = false, ready = false;
let qCache = [], poolCache = { active_uid: '', models: [] }, profileCache = { id: 'default', name: '默认学生', province: '', city: '', district: '', school: '', grade: '八年级', textbook_version: '苏科版' };
let authCache = { enabled: false, authenticated: true, username: '', is_default_creds: false };
let unauthHandler = null;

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

const reqDesktop = () => { if (!desktop) throw new Error(NEED_DESKTOP); };
const postJson = (url, body, signal) => apiJson(url, { method: 'POST', headers: JSON_HDR, body: JSON.stringify(body), signal });
const putJson = (url, body) => apiJson(url, { method: 'PUT', headers: JSON_HDR, body: JSON.stringify(body) });

async function reloadAuthedData() {
  if (!desktop) { qCache = []; poolCache = { active_uid: '', models: [] }; return; }
  const [qs, pl, prof] = await Promise.all([
    apiJson('/api/questions'),
    apiJson('/api/models/pool'),
    apiJson('/api/settings/profile').catch(() => ({ profile: profileCache })),
  ]);
  qCache = qs.questions || [];
  poolCache = pl || { active_uid: '', models: [] };
  if (prof && prof.profile) profileCache = prof.profile;
}

async function init() {
  if (ready) return desktop;
  ready = true;
  if (location.protocol !== 'file:') {
    try {
      const ctrl = new AbortController(), tm = setTimeout(() => ctrl.abort(), 2500);
      const r = await fetch('/api/health', { signal: ctrl.signal });
      clearTimeout(tm);
      if (r.ok && (await r.json()).ok) desktop = true;
    } catch (e) {}
  }
  if (desktop) {
    try {
      authCache = await apiJson('/api/auth/status');
      if (!authCache.enabled || authCache.authenticated) await reloadAuthedData();
    } catch (e) { desktop = false; }
  }
  return desktop;
}

/* ── 鉴权 ── */
const getAuthSync = () => authCache;
async function getAuthSettings() { reqDesktop(); return apiJson('/api/settings/auth'); }
async function login(username, password) {
  reqDesktop();
  const r = await postJson('/api/auth/login', { username, password });
  authCache = { enabled: r.enabled, authenticated: true, username: r.username, is_default_creds: !!r.is_default_creds };
  await reloadAuthedData();
  return authCache;
}
async function logout() {
  if (desktop) {
    await apiJson('/api/auth/logout', { method: 'POST' });
    authCache = await apiJson('/api/auth/status');
  }
  qCache = []; poolCache = { active_uid: '', models: [] };
  return authCache;
}
async function saveAuthSettings(payload) {
  reqDesktop();
  const r = await putJson('/api/settings/auth', payload);
  authCache = { enabled: !!r.enabled, authenticated: true, username: r.username, is_default_creds: !!r.is_default_creds };
  return r;
}

/* ── 题库与模型池 ── */
async function redetect() {
  ready = false; desktop = false; qCache = null; poolCache = null;
  return init();
}

const getQuestionsSync = () => qCache;
const getPoolSync = () => poolCache;
async function refreshQuestions() {
  qCache = desktop ? ((await apiJson('/api/questions')).questions || []) : [];
  return qCache;
}
async function saveQuestion(rec) {
  reqDesktop();
  const res = await postJson('/api/questions', rec);
  await refreshQuestions();
  return res.question;
}
async function saveDiagnosis(id, diagnosis, student_attempt) {
  reqDesktop();
  const res = await postJson('/api/questions/' + encodeURIComponent(id) + '/diagnosis', { diagnosis: diagnosis || {}, student_attempt });
  await refreshQuestions();
  return res.question;
}
async function toggleMastery(id) {
  reqDesktop();
  const res = await apiJson('/api/questions/' + encodeURIComponent(id) + '/mastery', { method: 'PATCH' });
  await refreshQuestions();
  return res.question;
}
async function deleteQuestion(id) {
  reqDesktop();
  await apiJson('/api/questions/' + encodeURIComponent(id), { method: 'DELETE' });
  await refreshQuestions();
  return true;
}
async function mergeQuestions(arr) {
  reqDesktop();
  const ids = new Set(qCache.map(x => x.id));
  for (const x of arr) if (x && x.scene && !ids.has(x.id)) await saveQuestion(x);
  return qCache;
}
async function savePool(pool) {
  reqDesktop();
  poolCache = await putJson('/api/models/pool', pool);
  return poolCache;
}

/* ── 试卷库与检索 ── */
async function listPapers() { return desktop ? ((await apiJson('/api/papers')).papers || []) : []; }
function getProfileSync() { return profileCache; }
async function getProfile() {
  if (!desktop) return profileCache;
  const r = await apiJson('/api/settings/profile');
  if (r && r.profile) profileCache = r.profile;
  return profileCache;
}
async function saveProfile(data) {
  reqDesktop();
  const r = await putJson('/api/settings/profile', data || {});
  if (r && r.profile) profileCache = r.profile;
  return profileCache;
}
async function peekPaperHeader(file) {
  if (!desktop || !file) return '';
  try {
    const fd = new FormData();
    fd.append('file', file);
    const r = await apiJson('/api/papers/peek', { method: 'POST', body: fd });
    return (r && r.header_text) || '';
  } catch { return ''; }
}
async function uploadPaper(fileOrList, meta) {
  reqDesktop();
  const fd = new FormData();
  const arr = Array.isArray(fileOrList) ? fileOrList : [fileOrList];
  if (arr.length > 1) arr.forEach(f => fd.append('files', f));
  else if (arr[0]) fd.append('file', arr[0]);
  fd.append('title', meta.title || '');
  fd.append('exam_type', meta.exam_type || '');
  fd.append('grade', meta.grade || '');
  fd.append('province', meta.province || '');
  fd.append('city', meta.city || '');
  fd.append('district', meta.district || '');
  fd.append('school', meta.school || '');
  fd.append('academic_year', meta.academic_year || '');
  return (await apiJson('/api/papers/upload', { method: 'POST', body: fd })).paper;
}
async function getPaper(id) { return desktop ? apiJson('/api/papers/' + encodeURIComponent(id)) : null; }
async function ocrPaperPage(paperId, pageNo, box) {
  reqDesktop();
  return postJson('/api/papers/' + encodeURIComponent(paperId) + '/pages/' + pageNo + '/ocr', box ? { box } : {});
}
async function ocrImage(imageData) {
  reqDesktop();
  return postJson('/api/ocr/image', { image_data: imageData });
}
function paperCropUrl(paperId, pageNo, box) {
  if (!desktop || !paperId || !pageNo || !Array.isArray(box) || box.length < 4) return '';
  return '/api/papers/' + encodeURIComponent(paperId) + '/pages/' + pageNo + '/crop?box=' + box.slice(0, 4).map(v => Number(v).toFixed(4)).join(',');
}
const paperExportUrl = (paperId, pagesSpec, format) =>
  '/api/papers/' + encodeURIComponent(paperId) + '/export?pages=' + encodeURIComponent(pagesSpec || '') + '&format=' + encodeURIComponent(format || 'pdf');
function questionsExportDocxUrl({ mastery, ch, repeat, include_answers, paper_ids, label } = {}) {
  const qs = [];
  if (mastery === 'todo' || mastery === 'ok') qs.push('mastery=' + mastery);
  if (ch !== undefined && ch !== '') qs.push('ch=' + encodeURIComponent(ch));
  if (repeat) qs.push('repeat=1');
  if (paper_ids && paper_ids.length) qs.push('paper_ids=' + encodeURIComponent(paper_ids.join(',')));
  if (label) qs.push('label=' + encodeURIComponent(label));
  qs.push('include_answers=' + (include_answers === false ? '0' : '1'));
  return '/api/questions/export/docx?' + qs.join('&');
}
async function updatePaper(id, patch) {
  reqDesktop();
  return (await apiJson('/api/papers/' + encodeURIComponent(id), { method: 'PATCH', body: JSON.stringify(patch || {}) })).paper;
}
async function deletePaper(id) {
  reqDesktop();
  await apiJson('/api/papers/' + encodeURIComponent(id), { method: 'DELETE' });
  await refreshQuestions();
  return true;
}
async function searchAll(q) {
  const kw = String(q || '').trim();
  if (!kw || !desktop) return { questions: [], pages: [] };
  return apiJson('/api/search?q=' + encodeURIComponent(kw));
}

/* ── AI 代理、用量与关于 ── */
async function discoverModels(args) {
  reqDesktop();
  const preset = window.LLM && LLM.findPresetByUrl && LLM.findPresetByUrl(args && args.base_url, args && args.preset_id);
  return postJson('/api/models/discover', Object.assign({
    discover_url: preset && preset.discover_url || '',
    discover_protocol: preset && preset.discover_protocol || '',
    fallback_models: preset && preset.fallback_models || [],
  }, args || {}));
}
async function testModel(entry, signal) { reqDesktop(); return postJson('/api/models/test', entry, signal); }
async function chat({ model, system, messages, max_tokens, timeout_seconds, usage_app, signal }) {
  reqDesktop();
  const res = await postJson('/api/llm/chat', { model, system, messages, max_tokens, timeout_seconds, usage_app: usage_app || 'other' }, signal);
  return res.reply;
}
async function getBudgets() { reqDesktop(); return apiJson('/api/settings/budgets'); }
async function saveBudgets(cfg) { reqDesktop(); return putJson('/api/settings/budgets', cfg); }
async function getUsage(days = 30) { reqDesktop(); return apiJson('/api/usage?days=' + (+days || 30)); }
async function getAbout() {
  if (desktop) return apiJson('/api/about');
  return { app: '初中数学 · 知识图谱与试卷伴读', version: '0.1.0', license: 'MIT', repo: 'https://github.com/SourceAstra/math-graph',
    runtime: { python: '纯浏览器离线预览', data_dir: '只读模式（启动 desktop/server.py 解锁完整功能）', fts5: false, docx_office: false } };
}

/* ── 知识图谱（桌面端走 SQLite；离线模式仅构建只读教材图谱） ── */
function buildReadOnlyGraph() {
  const chs = window.CHAPTERS || [], base = window.KG_BASE || { concepts: [], relations: [] };
  const nodes = [], edges = [], addE = (id, src, dst, rel, note) => edges.push({ id, src, dst, rel, weight: 1, source: 'seed', note: note || '' });
  chs.forEach((c, i) => {
    const strand = c.strand || '数与代数';
    nodes.push({ id: 'ch:' + i, kind: 'chapter', label: c.name, ch: i, strand, meta: { grade: c.grade, vol: c.vol, summary: c.summary || '' } });
    (c.prev || []).forEach(p => addE('sp_' + p + '_' + i, 'ch:' + p, 'ch:' + i, 'PREREQ', '教材前置章节'));
    (c.demos || []).forEach((dm, k) => {
      nodes.push({ id: 'dm:' + i + '-' + k, kind: 'demo', label: dm.t, ch: i, strand, meta: { k } });
      addE('scd_' + i + '_' + k, 'ch:' + i, 'dm:' + i + '-' + k, 'CONTAINS');
    });
  });
  (base.concepts || []).forEach(cp => {
    const strand = (chs[cp.ch] && chs[cp.ch].strand) || '数与代数';
    nodes.push({ id: cp.id, kind: 'concept', label: cp.name, ch: cp.ch, strand, meta: { ckind: cp.kind || 'concept', demo_k: cp.demo_k } });
    addE('scc_' + cp.ch + '_' + cp.id, 'ch:' + cp.ch, cp.id, 'CONTAINS');
    if (cp.demo_k != null) addE('scv_' + cp.id, cp.id, 'dm:' + cp.ch + '-' + cp.demo_k, 'VISUALIZED_BY');
  });
  (base.relations || []).forEach((r, idx) => addE('sr_' + idx, r.src, r.dst, r.rel, r.note));
  return { nodes, edges };
}

function traceReadOnly(g, nodeId, depth = 2) {
  const nmap = Object.fromEntries(g.nodes.map(n => [n.id, n]));
  if (!nmap[nodeId]) return { center: null, upstream: [], downstream: [], edges: [], questions: [], weak_prereqs: [] };
  const sem = new Set(['PREREQ', 'DEPENDS', 'APPLIES', 'CONTRASTS', 'ANALOGOUS']);
  const bfs = up => {
    const seen = new Set(); let frontier = new Set([nodeId]);
    for (let d = 0; d < depth && frontier.size; d++) {
      const nxt = new Set();
      g.edges.forEach(e => {
        if (!sem.has(e.rel)) return;
        const a = up ? e.dst : e.src, b = up ? e.src : e.dst;
        if (frontier.has(a) && b !== nodeId && !seen.has(b)) { seen.add(b); nxt.add(b); }
      });
      frontier = nxt;
    }
    return [...seen].map(id => nmap[id]).filter(Boolean);
  };
  const upstream = bfs(true), downstream = bfs(false);
  const keep = new Set([nodeId, ...upstream.map(n => n.id), ...downstream.map(n => n.id)]);
  return { center: nmap[nodeId], upstream, downstream, edges: g.edges.filter(e => keep.has(e.src) && keep.has(e.dst)), questions: [], weak_prereqs: [] };
}

async function getGraph() { return desktop ? apiJson('/api/kg') : buildReadOnlyGraph(); }
async function traceKg(nodeId, depth = 2) {
  return desktop ? apiJson('/api/kg/trace?node_id=' + encodeURIComponent(nodeId) + '&depth=' + (+depth || 2)) : traceReadOnly(buildReadOnlyGraph(), nodeId, depth);
}
async function addKgEdge({ src, dst, rel = 'CUSTOM', note = '' }) {
  reqDesktop();
  return (await postJson('/api/kg/edge', { src, dst, rel, note })).edge;
}
async function deleteKgEdge(edgeId) {
  reqDesktop();
  return (await apiJson('/api/kg/edge/' + encodeURIComponent(edgeId), { method: 'DELETE' })).ok;
}

window.Store = {
  init, isDesktop: () => desktop,
  getAuthSync, getAuthSettings, saveAuthSettings, login, logout, reloadAuthedData,
  onUnauthorized: fn => { unauthHandler = fn; },
  getQuestionsSync, getPoolSync, getProfileSync, getProfile, saveProfile, refreshQuestions,
  saveQuestion, toggleMastery, saveDiagnosis, deleteQuestion, mergeQuestions, savePool,
  listPapers, peekPaperHeader, uploadPaper, getPaper, updatePaper, deletePaper, ocrPaperPage, ocrImage, paperCropUrl, paperExportUrl, questionsExportDocxUrl, searchAll,
  discoverModels, testModel, chat,
  getBudgets, saveBudgets, getUsage, getAbout, redetect,
  getGraph, traceKg, addKgEdge, deleteKgEdge,
};
})();
