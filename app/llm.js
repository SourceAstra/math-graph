/* ═════════ 大模型接入与拍照生题模块 (参考 mica 架构,纯浏览器零依赖) ═════════ */
(function () {
const POOL_KEY = 'mv2-model-pool';

const PROVIDER_PRESETS = [
  { id: 'bigmodel_anthropic', name: '智谱 GLM (Anthropic)', provider: 'bigmodel', protocol: 'anthropic', base_url: 'https://open.bigmodel.cn/api/anthropic' },
  { id: 'bigmodel_openai', name: '智谱 GLM (OpenAI)', provider: 'bigmodel_oai', protocol: 'openai', base_url: 'https://open.bigmodel.cn/api/paas/v4' },
  { id: 'deepseek', name: 'DeepSeek', provider: 'deepseek', protocol: 'openai', base_url: 'https://api.deepseek.com/v1' },
  { id: 'openai', name: 'OpenAI', provider: 'openai', protocol: 'openai', base_url: 'https://api.openai.com/v1' },
  { id: 'anthropic', name: 'Anthropic Claude', provider: 'anthropic', protocol: 'anthropic', base_url: 'https://api.anthropic.com' },
  { id: 'gemini', name: 'Google Gemini (OpenAI 兼容)', provider: 'gemini', protocol: 'openai', base_url: 'https://generativelanguage.googleapis.com/v1beta/openai' },
  { id: 'qwen', name: '通义千问 DashScope', provider: 'qwen', protocol: 'openai', base_url: 'https://dashscope.aliyuncs.com/compatible-mode/v1' },
  { id: 'qwen_coding', name: '通义百炼 Coding Plan', provider: 'qwen_coding', protocol: 'anthropic', base_url: 'https://coding.dashscope.aliyuncs.com/apps/anthropic' },
  { id: 'kimi', name: 'Moonshot Kimi', provider: 'kimi', protocol: 'openai', base_url: 'https://api.moonshot.cn/v1' },
  { id: 'kimi_coding', name: 'Kimi For Coding', provider: 'kimi_coding', protocol: 'anthropic', base_url: 'https://api.kimi.com/coding/v1' },
  { id: 'ark', name: '火山方舟 Ark', provider: 'ark', protocol: 'openai', base_url: 'https://ark.cn-beijing.volces.com/api/v3' },
  { id: 'ark_coding', name: '火山方舟 Coding Plan', provider: 'ark_coding', protocol: 'openai', base_url: 'https://ark.cn-beijing.volces.com/api/coding/v3' },
  { id: 'minimax', name: 'MiniMax (Anthropic)', provider: 'minimax', protocol: 'anthropic', base_url: 'https://api.minimaxi.com/anthropic' },
  { id: 'qianfan', name: '百度千帆 Qianfan', provider: 'qianfan', protocol: 'openai', base_url: 'https://qianfan.baidubce.com/v2' },
  { id: 'qianfan_coding', name: '百度千帆 Coding Plan', provider: 'qianfan_coding', protocol: 'anthropic', base_url: 'https://qianfan.baidubce.com/anthropic/coding' },
  { id: 'siliconflow', name: 'SiliconFlow 硅基流动', provider: 'siliconflow', protocol: 'openai', base_url: 'https://api.siliconflow.cn/v1' },
  { id: 'sensenova_token', name: '商汤日日新 Token Plan', provider: 'sensenova_token', protocol: 'openai', base_url: 'https://token.sensenova.cn/v1', default_model_id: 'sensenova-6.8-flash-lite', offer_label: '公测免费额度', offer_url: 'https://www.sensenova.cn/token-plan' },
  { id: 'openrouter', name: 'OpenRouter', provider: 'openrouter', protocol: 'openai', base_url: 'https://openrouter.ai/api/v1' },
  { id: 'ollama', name: 'Ollama 本地', provider: 'ollama', protocol: 'ollama', base_url: 'http://127.0.0.1:11434' },
  { id: 'custom', name: '自定义兼容网关', provider: 'custom', protocol: 'openai', base_url: '' },
];

const normalizeBaseUrl = u => String(u || '').trim().replace(/\/+$/, '');
const uid = () => 'm_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 7);

function detectProtocol(baseUrl, explicit) {
  const e = String(explicit || '').trim().toLowerCase();
  if (e === 'openai' || e === 'anthropic' || e === 'ollama') return e;
  const u = normalizeBaseUrl(baseUrl).toLowerCase();
  if (u.includes('anthropic')) return 'anthropic';
  if (u.includes(':11434') || u.includes('ollama')) return 'ollama';
  return 'openai';
}

function maskKey(k, protocol) {
  if (protocol === 'ollama' && !k) return '本机免密钥';
  const s = String(k || '').trim();
  if (!s) return '未配置';
  return s.length <= 8 ? '••••' : s.slice(0, 4) + '…' + s.slice(-4);
}

function loadPool() {
  try {
    const raw = JSON.parse(localStorage.getItem(POOL_KEY) || 'null');
    if (raw && Array.isArray(raw.models)) return { active_uid: raw.active_uid || '', models: raw.models };
  } catch (e) {}
  return { active_uid: '', models: [] };
}

function savePool(pool) {
  const models = Array.isArray(pool.models) ? pool.models : [];
  const active = getActiveModel({ active_uid: pool.active_uid, models });
  const next = { active_uid: active ? active.uid : '', models };
  try { localStorage.setItem(POOL_KEY, JSON.stringify(next)); } catch (e) {}
  return next;
}

function getActiveModel(pool) {
  const p = pool || (window.Store ? Store.getPoolSync() : loadPool()), enabled = (p.models || []).filter(m => m.enabled !== false);
  return enabled.find(m => m.uid === p.active_uid) || enabled[0] || null;
}

function importModels(pool, conn, ids) {
  const url = normalizeBaseUrl(conn.base_url), proto = detectProtocol(url, conn.protocol), models = pool.models.slice();
  let firstUid = '';
  (ids || []).forEach(id => {
    const mid = String(id || '').trim(); if (!mid) return;
    const ex = models.find(m => normalizeBaseUrl(m.base_url) === url && m.protocol === proto && m.model_id === mid);
    if (ex) {
      ex.enabled = true; if (conn.api_key) ex.api_key = conn.api_key;
      if (!firstUid) firstUid = ex.uid;
    } else {
      const entry = {
        uid: uid(), label: mid, model_id: mid, provider: conn.provider || proto, protocol: proto,
        base_url: url, api_key: conn.api_key || '', max_output_tokens: 4096, timeout_seconds: 90, enabled: true,
      };
      models.push(entry); if (!firstUid) firstUid = entry.uid;
    }
  });
  return { pool: savePool({ active_uid: pool.active_uid || firstUid, models }), firstUid };
}

function parseUrl(raw) {
  try { const u = new URL(normalizeBaseUrl(raw)); return (u.protocol === 'http:' || u.protocol === 'https:') ? u : null; }
  catch (e) { return null; }
}

function extractErr(data, status) {
  if (data && typeof data === 'object') {
    if (typeof data.error === 'string') return data.error;
    if (data.error && typeof data.error.message === 'string') return data.error.message;
    if (typeof data.message === 'string') return data.message;
    if (typeof data.msg === 'string') return data.msg;
  }
  return status ? 'HTTP ' + status : '请求失败';
}

function fetchErrorMsg(err, url) {
  if (err && err.name === 'AbortError') return '已取消请求';
  const msg = String(err && err.message || err || '');
  if (/failed to fetch|networkerror|load failed/i.test(msg)) {
    return '无法直连 ' + url + '（可能是网络不通或浏览器跨域 CORS 限制；可改用支持浏览器直连的网关如 OpenRouter/Gemini/本地 Ollama）';
  }
  return msg || '请求失败';
}

async function fetchJson(url, opts, timeoutSec, extSignal) {
  const ctrl = new AbortController(), ms = Math.max(5, timeoutSec || 30) * 1000;
  const timer = setTimeout(() => ctrl.abort(), ms);
  const onAbort = () => ctrl.abort();
  if (extSignal) { if (extSignal.aborted) ctrl.abort(); else extSignal.addEventListener('abort', onAbort, { once: true }); }
  const t0 = performance.now();
  try {
    const resp = await fetch(url, Object.assign({}, opts, { signal: ctrl.signal }));
    const text = await resp.text();
    let data = null; try { data = JSON.parse(text); } catch (e) {}
    const elapsed = Math.round(performance.now() - t0);
    const L = window.AppLog;
    if (L) L.push(resp.ok ? 'info' : 'err', 'HTTP',
      resp.status + ' ' + elapsed + 'ms ' + Math.round(text.length / 102.4) / 10 + 'KB ' + url,
      resp.ok ? '' : text.slice(0, 800));
    return { ok: resp.ok, status: resp.status, data, text, elapsed };
  } catch (err) {
    const L = window.AppLog;
    if (L && !(err && err.name === 'AbortError')) L.push('err', '网络', fetchErrorMsg(err, url), String((err && err.stack) || err));
    throw err;
  } finally {
    clearTimeout(timer);
    if (extSignal) extSignal.removeEventListener('abort', onAbort);
  }
}

async function discoverModels({ base_url, protocol, api_key, keyword, signal }) {
  const url = normalizeBaseUrl(base_url), parsed = parseUrl(url);
  if (!parsed) return { ok: false, models: [], error: '请填写合法的 HTTP(S) 服务地址 (Base URL)' };
  const proto = detectProtocol(url, protocol), hasPath = Boolean(parsed.pathname.replace(/\//g, ''));
  const paths = proto === 'ollama' ? ['/api/tags', '/v1/models', '/models']
    : url.endsWith('/v1') ? ['/models'] : !hasPath ? ['/v1/models', '/models'] : ['/models', '/v1/models'];
  const headers = {};
  if (api_key) {
    if (proto === 'anthropic') { headers['x-api-key'] = api_key; headers['anthropic-version'] = '2023-06-01'; headers['anthropic-dangerous-direct-browser-access'] = 'true'; }
    else headers['Authorization'] = 'Bearer ' + api_key;
  }
  const kw = String(keyword || '').trim().toLowerCase();
  let lastErr = '';
  for (const suffix of paths) {
    try {
      const r = await fetchJson(url + suffix, { method: 'GET', headers }, 20, signal);
      if (!r.ok) { lastErr = 'HTTP ' + r.status + '：' + extractErr(r.data, r.status); if (r.status === 401 || r.status === 403) break; continue; }
      const d = r.data || {}, rawList = Array.isArray(d.data) ? d.data : Array.isArray(d.models) ? d.models : [];
      const ids = [];
      rawList.forEach(item => {
        const id = typeof item === 'string' ? item : (item && (item.id || item.name || item.model));
        if (id && ids.indexOf(id) < 0 && (!kw || id.toLowerCase().includes(kw))) ids.push(id);
      });
      if (ids.length || Array.isArray(d.data) || Array.isArray(d.models)) {
        const L = window.AppLog; if (L) L.push('ok', '模型探测', url + suffix + ' → ' + ids.length + ' 个模型');
        return { ok: true, models: ids, protocol: proto };
      }
    } catch (err) {
      if (err && err.name === 'AbortError') return { ok: false, models: [], error: '已取消探测' };
      lastErr = fetchErrorMsg(err, url);
    }
  }
  return { ok: false, models: [], protocol: proto, error: lastErr || '端点未返回模型列表（部分网关关闭了 /models，可直接在下方手动添加模型 ID）' };
}

function buildParts(content, proto) {
  if (typeof content === 'string') return content;
  if (!Array.isArray(content)) return String(content || '');
  const hasImg = content.some(p => p.type === 'image_data' && p.dataUrl);
  if (!hasImg && proto !== 'anthropic') return content.map(p => p.text || '').join('\n');
  return content.map(p => {
    if (p.type !== 'image_data') return { type: 'text', text: p.text || '' };
    if (proto === 'anthropic') {
      const m = String(p.dataUrl).match(/^data:([^;]+);base64,(.*)$/);
      return { type: 'image', source: { type: 'base64', media_type: m ? m[1] : 'image/jpeg', data: m ? m[2] : '' } };
    }
    return { type: 'image_url', image_url: { url: p.dataUrl } };
  });
}

async function chat({ model, system, messages, max_tokens, timeout_seconds, usage_app, signal }) {
  const url = normalizeBaseUrl(model.base_url), parsed = parseUrl(url);
  if (!parsed) throw new Error('服务地址无效');
  if (!model.model_id) throw new Error('未填写模型 ID');
  const proto = detectProtocol(url, model.protocol);
  if (proto !== 'ollama' && !model.api_key) throw new Error('未配置 API Key');
  if (usage_app !== 'connection_test' && window.Store && Store.checkLocalBudget) {
    const chk = Store.checkLocalBudget();
    if (!chk.allowed) throw new Error(chk.reason || '已触发每日预算上限');
  }

  const headers = { 'Content-Type': 'application/json' };
  const maxTok = max_tokens || model.max_output_tokens || 4096;
  const payload = { model: model.model_id };
  let endpoint;

  if (proto === 'anthropic') {
    endpoint = url.endsWith('/messages') ? url : (url.endsWith('/v1') ? url + '/messages' : url + '/v1/messages');
    headers['x-api-key'] = model.api_key; headers['anthropic-version'] = '2023-06-01'; headers['anthropic-dangerous-direct-browser-access'] = 'true';
    payload.max_tokens = maxTok;
    if (system) payload.system = system;
    payload.messages = messages.map(m => ({ role: m.role, content: buildParts(m.content, 'anthropic') }));
  } else {
    const hasPath = Boolean(parsed.pathname.replace(/\//g, ''));
    endpoint = url.endsWith('/chat/completions') ? url
      : ((proto === 'ollama' && !url.endsWith('/v1') && !url.includes('/v1/')) || !hasPath)
        ? url + '/v1/chat/completions' : url + '/chat/completions';
    if (model.api_key) headers['Authorization'] = 'Bearer ' + model.api_key;
    payload[parsed.hostname === 'api.openai.com' ? 'max_completion_tokens' : 'max_tokens'] = maxTok;
    payload.messages = (system ? [{ role: 'system', content: system }] : [])
      .concat(messages.map(m => ({ role: m.role, content: buildParts(m.content, proto) })));
  }

  const L = window.AppLog, timeout = timeout_seconds || model.timeout_seconds || 90;
  if (L) L.push('info', 'LLM请求', (model.label || model.model_id) + ' → ' + endpoint + '（超时 ' + timeout + 's，Key ' + maskKey(model.api_key, proto) + '）');

  let res;
  try { res = await fetchJson(endpoint, { method: 'POST', headers, body: JSON.stringify(payload) }, timeout, signal); }
  catch (err) { throw new Error(fetchErrorMsg(err, endpoint)); }

  if (!res.ok) {
    const brief = extractErr(res.data, res.status);
    const hint = res.status === 401 || res.status === 403 ? '（鉴权失败：API Key 无效或无权限）'
      : res.status === 404 ? '（路径不存在：检查 Base URL 是否多写或少写了 /v1）'
      : res.status === 429 ? '（触发速率限制或额度不足）'
      : res.status >= 500 ? '（服务端错误，稍后重试）' : '';
    const bodyHint = !res.data && res.text ? '\n响应体摘录：' + res.text.slice(0, 300) : '';
    throw new Error('HTTP ' + res.status + '：' + brief + hint + bodyHint);
  }
  const d = res.data || {}, u = d.usage || {};
  const inTok = u.input_tokens || u.prompt_tokens || 0, outTok = u.output_tokens || u.completion_tokens || 0;
  let text = '';
  if (proto === 'anthropic') {
    text = Array.isArray(d.content) ? d.content.filter(b => b && b.type === 'text').map(b => b.text).join('').trim() : '';
    if (!text) throw new Error('模型未返回文本内容');
  } else {
    const msg = d.choices && d.choices[0] && d.choices[0].message;
    text = msg && typeof msg.content === 'string' ? msg.content.trim() : '';
    if (!text) {
      if (msg && msg.reasoning_content) throw new Error('模型仅返回了思考过程(content 为空)，请增大输出上限或换用非推理模型');
      throw new Error('模型未返回文本内容');
    }
  }
  if (window.Store && Store.recordLocalUsage) Store.recordLocalUsage({ model, app: usage_app || 'tutor', input_tokens: inTok, output_tokens: outTok });
  if (L) L.push('ok', 'LLM响应', (model.label || model.model_id) + ' ' + (res.elapsed || '?') + 'ms，tokens ' + inTok + '入/' + outTok + '出');
  return text;
}

async function testModel(entry, signal) {
  const t0 = performance.now();
  try {
    const reply = await chat({
      model: entry,
      system: '这是一次连通性测试，请直接回答。',
      messages: [{ role: 'user', content: '请用50字左右简单介绍一下你自己。' }],
      max_tokens: 256,
      timeout_seconds: 30,
      usage_app: 'connection_test',
      signal,
    });
    const L = window.AppLog; if (L) L.push('ok', '连通测试', (entry.label || entry.model_id) + ' ' + Math.round(performance.now() - t0) + 'ms：' + reply.slice(0, 60));
    return { ok: true, latency_ms: Math.round(performance.now() - t0), reply_preview: reply.slice(0, 120), protocol: detectProtocol(entry.base_url, entry.protocol) };
  } catch (err) {
    const msg = String(err && err.message || err);
    const L = window.AppLog; if (L) L.push('err', '连通测试', (entry.label || entry.model_id) + ' 失败：' + msg);
    return { ok: false, latency_ms: Math.round(performance.now() - t0), error: msg, protocol: detectProtocol(entry.base_url, entry.protocol) };
  }
}

function extractJson(text) {
  let s = String(text || '').trim();
  const fenced = s.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenced) s = fenced[1].trim();
  const objA = s.indexOf('{'), arrA = s.indexOf('[');
  if (arrA >= 0 && (objA < 0 || arrA < objA)) {
    const arrB = s.lastIndexOf(']');
    if (arrB > arrA) return s.slice(arrA, arrB + 1);
  }
  const b = s.lastIndexOf('}');
  return objA >= 0 && b > objA ? s.slice(objA, b + 1) : s;
}

const sendChat = args => (window.Store ? Store.chat(args) : chat(args));

async function generateScene({ model, promptText, imageDataUrl, imageRef, systemPrompt, curriculumIndex, onStage, signal }) {
  if (!model) throw new Error('尚未配置可用模型，请先在「⚙ 设置」接入并启用一个模型');
  if (!promptText && !imageDataUrl && !imageRef) throw new Error('请上传题目图片或输入题目文字');
  const firstParts = [];
  if (imageRef) firstParts.push({ type: 'image_ref', paper_id: imageRef.paper_id, page_no: imageRef.page_no });
  else if (imageDataUrl) firstParts.push({ type: 'image_data', dataUrl: imageDataUrl });
  const cat = curriculumIndex ? '\n\n可选章节目录（请从中选出 primary_ch 主章节序号与 related_chs 关联章节）：\n' + curriculumIndex : '';
  firstParts.push({ type: 'text', text: (promptText ? '题目：\n' + promptText : '请识别图片中的数学题。') + cat + '\n\n请严格按规范输出单个 JSON 场景（不要输出代码围栏或额外解释）。' });

  const msgs = [{ role: 'user', content: firstParts }];
  let lastErr = '';
  for (let attempt = 1; attempt <= 3; attempt++) {
    onStage && onStage(attempt === 1 ? '正在调用 ' + (model.label || model.model_id) + ' 生成场景…' : '校验未通过，正在自动修复（第 ' + (attempt - 1) + ' 次）…');
    const raw = await sendChat({ model, system: systemPrompt, messages: msgs, usage_app: 'scene_gen', signal });
    const jsonStr = extractJson(raw);
    let scene;
    try { scene = JSON.parse(jsonStr); }
    catch (e) { lastErr = 'JSON 解析失败：' + e.message; }
    if (scene) {
      const errs = window.validateScene ? validateScene(scene) : [];
      if (!errs.length) {
        const L = window.AppLog; if (L) L.push('ok', '拍照生题', '第 ' + attempt + ' 次尝试校验通过');
        return { ok: true, scene, raw: jsonStr, attempts: attempt };
      }
      lastErr = errs.join('\n');
      const L = window.AppLog; if (L) L.push('err', '场景校验', '第 ' + attempt + ' 次：' + lastErr.slice(0, 200));
    }
    msgs.push({ role: 'assistant', content: raw });
    msgs.push({ role: 'user', content: '你输出的 JSON 校验未通过，错误如下：\n' + lastErr + '\n请修正并只输出修复后的完整 JSON。' });
  }
  return { ok: false, error: lastErr, attempts: 3 };
}

async function extractPaperQuestions({ model, paperId, pageNo, pageText, curriculumIndex, conceptIndex, signal }) {
  if (!model) throw new Error('尚未配置可用模型，请先在「⚙ 设置」接入并启用一个模型');
  const sys = '你是初中数学试卷拆解助手。请识别试卷这一页上的所有完整题目，并严格输出一个 JSON 对象：{"questions":[...]}。每题字段：\n' +
    '- q_no: 题号字符串(如 "1"、"8"、"21")\n' +
    '- type: "选择"|"填空"|"解答"\n' +
    '- title: 12字以内简短标题(如 "矩形折叠求AE")\n' +
    '- stem: 完整题干文字(保留关键数字与几何条件)\n' +
    '- primary_ch: 最核心归属章节整数序号(从给定目录中选)\n' +
    '- related_chs: 交叉关联章节整数数组\n' +
    '- concept_ids: 最匹配的知识点 ID 数组(可选 1~3 个，必须从给定知识点目录中选)\n' +
    '- tags: 2~4个考点标签数组\n' +
    '- need_demo: 布尔值(涉及几何图形、折叠、最值、函数图像、动点、数轴的填 true，纯计算填 false)\n只输出 JSON，不要解释。';
  const userText = '这是试卷第 ' + pageNo + ' 页。' +
    (pageText ? '\n\n参考提取文本（排版可能有错位，请以图片为准）：\n' + pageText.slice(0, 3000) : '') +
    '\n\n章节目录：\n' + curriculumIndex +
    (conceptIndex ? '\n\n知识点目录（id | ch | name）：\n' + conceptIndex : '');
  const raw = await sendChat({
    model, system: sys, usage_app: 'paper_extract', signal,
    messages: [{ role: 'user', content: [{ type: 'image_ref', paper_id: paperId, page_no: pageNo }, { type: 'text', text: userText }] }],
  });
  const parsed = JSON.parse(extractJson(raw));
  const arr = Array.isArray(parsed) ? parsed : (parsed && Array.isArray(parsed.questions) ? parsed.questions : []);
  const validCids = new Set(((window.KG_BASE && window.KG_BASE.concepts) || []).map(c => c.id));
  return arr.map(x => ({
    q_no: String(x.q_no || ''),
    type: String(x.type || ''),
    title: String(x.title || x.q_no || '题目'),
    stem: String(x.stem || ''),
    primary_ch: Number.isInteger(x.primary_ch) ? x.primary_ch : null,
    related_chs: Array.isArray(x.related_chs) ? x.related_chs.filter(Number.isInteger) : [],
    concept_ids: Array.isArray(x.concept_ids) ? x.concept_ids.map(String).filter(id => !validCids.size || validCids.has(id)) : [],
    tags: Array.isArray(x.tags) ? x.tags.map(String) : [],
    need_demo: x.need_demo !== false,
  }));
}

function compressImage(file, maxSide = 1280) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('读取图片失败'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('图片格式不支持'));
      img.onload = () => {
        const sc = Math.min(1, maxSide / Math.max(img.width, img.height));
        const w = Math.max(1, Math.round(img.width * sc)), h = Math.max(1, Math.round(img.height * sc));
        const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
        cv.getContext('2d').drawImage(img, 0, 0, w, h);
        resolve(cv.toDataURL('image/jpeg', 0.85));
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
}

window.LLM = {
  PROVIDER_PRESETS, normalizeBaseUrl, detectProtocol, maskKey,
  loadPool, savePool, getActiveModel, importModels,
  discoverModels, chat, testModel, generateScene, extractPaperQuestions, compressImage,
};
})();
