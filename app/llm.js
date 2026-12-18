/* ═════════ 大模型接入与拍照生题模块 (参考 mica 架构,纯浏览器零依赖) ═════════ */
(function () {
const POOL_KEY = 'mv2-model-pool';

const PROVIDER_PRESETS = [
  { id: 'bigmodel_openai', name: '智谱 GLM (推荐 · 支持识图)', provider: 'bigmodel_oai', protocol: 'openai', base_url: 'https://open.bigmodel.cn/api/paas/v4', default_model_id: 'glm-4v-flash', fallback_models: ['glm-4v-flash', 'glm-4v-plus', 'glm-4.6v', 'glm-4.5v'] },
  { id: 'qwen', name: '通义千问 DashScope (推荐 · Qwen-VL 识图)', provider: 'qwen', protocol: 'openai', base_url: 'https://dashscope.aliyuncs.com/compatible-mode/v1', default_model_id: 'qwen-vl-max', fallback_models: ['qwen-vl-max', 'qwen-vl-plus', 'qwen2.5-vl-72b-instruct'] },
  { id: 'gemini', name: 'Google Gemini (支持识图)', provider: 'gemini', protocol: 'openai', base_url: 'https://generativelanguage.googleapis.com/v1beta/openai', default_model_id: 'gemini-2.5-flash', fallback_models: ['gemini-2.5-flash', 'gemini-2.5-pro'] },
  { id: 'openai', name: 'OpenAI (GPT-4o 识图)', provider: 'openai', protocol: 'openai', base_url: 'https://api.openai.com/v1', default_model_id: 'gpt-4o-mini', fallback_models: ['gpt-4o-mini', 'gpt-4o'] },
  { id: 'anthropic', name: 'Anthropic Claude (支持识图)', provider: 'anthropic', protocol: 'anthropic', base_url: 'https://api.anthropic.com', default_model_id: 'claude-sonnet-4-20250514', fallback_models: ['claude-sonnet-4-20250514', 'claude-3-7-sonnet-20250219', 'claude-3-5-sonnet-20241022'] },
  { id: 'siliconflow', name: 'SiliconFlow 硅基流动 (支持 Qwen-VL 识图)', provider: 'siliconflow', protocol: 'openai', base_url: 'https://api.siliconflow.cn/v1', default_model_id: 'Qwen/Qwen2.5-VL-72B-Instruct', fallback_models: ['Qwen/Qwen2.5-VL-72B-Instruct', 'Qwen/Qwen2.5-VL-32B-Instruct'] },
  { id: 'openrouter', name: 'OpenRouter (多模态聚合)', provider: 'openrouter', protocol: 'openai', base_url: 'https://openrouter.ai/api/v1', default_model_id: 'google/gemini-2.5-flash', fallback_models: ['google/gemini-2.5-flash', 'openai/gpt-4o-mini'] },
  { id: 'ark', name: '火山方舟 Ark (选 vision 模型支持识图)', provider: 'ark', protocol: 'openai', base_url: 'https://ark.cn-beijing.volces.com/api/v3', fallback_models: ['doubao-1-5-vision-pro-32k', 'doubao-seed-1-6'] },
  { id: 'kimi', name: 'Moonshot Kimi (需 vision 模型识图)', provider: 'kimi', protocol: 'openai', base_url: 'https://api.moonshot.cn/v1', default_model_id: 'moonshot-v1-8k-vision-preview', fallback_models: ['moonshot-v1-8k-vision-preview', 'moonshot-v1-32k-vision-preview'] },
  { id: 'ollama', name: 'Ollama 本地 (需 qwen2.5vl / llava 等视觉模型)', provider: 'ollama', protocol: 'ollama', base_url: 'http://127.0.0.1:11434' },
  { id: 'bigmodel_anthropic', name: '智谱 GLM Coding (Anthropic · 部分仅编码不支持识图)', provider: 'bigmodel', protocol: 'anthropic', base_url: 'https://open.bigmodel.cn/api/anthropic', discover_url: 'https://open.bigmodel.cn/api/paas/v4', discover_protocol: 'openai', default_model_id: 'glm-4.6v', fallback_models: ['glm-4.6v', 'glm-4.5v', 'glm-4.7'] },
  { id: 'deepseek', name: 'DeepSeek (官方接口仅文本 · 不支持识图)', provider: 'deepseek', protocol: 'openai', base_url: 'https://api.deepseek.com/v1', default_model_id: 'deepseek-chat', fallback_models: ['deepseek-chat', 'deepseek-reasoner'] },
  { id: 'qwen_coding', name: '通义百炼 Coding Plan (通常仅文本)', provider: 'qwen_coding', protocol: 'anthropic', base_url: 'https://coding.dashscope.aliyuncs.com/apps/anthropic', discover_url: 'https://dashscope.aliyuncs.com/compatible-mode/v1', discover_protocol: 'openai', default_model_id: 'qwen-vl-max', fallback_models: ['qwen-vl-max', 'qwen3-coder-plus'] },
  { id: 'qianfan', name: '百度千帆 Qianfan (需 vl 模型)', provider: 'qianfan', protocol: 'openai', base_url: 'https://qianfan.baidubce.com/v2', default_model_id: 'qwen2.5-vl-72b-instruct', fallback_models: ['qwen2.5-vl-72b-instruct', 'ernie-4.5-turbo-vl-32k'] },
  { id: 'sensenova_token', name: '商汤日日新 Token Plan', provider: 'sensenova_token', protocol: 'openai', base_url: 'https://token.sensenova.cn/v1', default_model_id: 'sensenova-6.8-flash-lite', fallback_models: ['sensenova-6.8-flash-lite'], offer_label: '公测免费额度', offer_url: 'https://www.sensenova.cn/token-plan' },
  { id: 'minimax', name: 'MiniMax (Anthropic)', provider: 'minimax', protocol: 'anthropic', base_url: 'https://api.minimaxi.com/anthropic', default_model_id: 'MiniMax-M2', fallback_models: ['MiniMax-M2'] },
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
  const p = pool || (window.Store ? Store.getPoolSync() : loadPool());
  const enabled = (p.models || []).filter(m => m.enabled !== false && m.vision_ok === true);
  return enabled.find(m => m.uid === p.active_uid) || enabled[0] || null;
}

function getConfiguredModel(pool) {
  const p = pool || (window.Store ? Store.getPoolSync() : loadPool());
  return (p.models || []).find(m => m.uid === p.active_uid) || (p.models || [])[0] || null;
}

function isLikelyVisionModel(id) {
  const s = String(id || '').toLowerCase();
  if (!s || /embed|rerank|whisper|tts|speech|audio|cogview|moderation|dall-e|coder|deepseek-chat|deepseek-reasoner/.test(s)) return false;
  return /(^|[-_/])(vl|4v|vision|omni|llava|minicpm-v)|glm-4(\.\d+)?v|qwen.*vl|gemini|gpt-4o|gpt-4\.1|gpt-5|claude-3|claude-(sonnet|opus|haiku)-4|doubao.*(vision|seed-1\.[68])|sensenova/.test(s);
}

function findPresetByUrl(baseUrl, explicitId) {
  if (explicitId) {
    const p = PROVIDER_PRESETS.find(x => x.id === explicitId);
    if (p) return p;
  }
  const u = normalizeBaseUrl(baseUrl).toLowerCase();
  if (!u) return null;
  return PROVIDER_PRESETS.find(p => p.base_url && normalizeBaseUrl(p.base_url).toLowerCase() === u) || null;
}

function setSingleModel(pool, conn, modelId, extra) {
  const url = normalizeBaseUrl(conn.base_url), proto = detectProtocol(url, conn.protocol), mid = String(modelId || '').trim();
  if (!mid) return savePool({ active_uid: '', models: [] });
  const prev = getActiveModel(pool) || (pool && pool.models && pool.models[0]) || null;
  const keepPrice = prev && prev.model_id === mid && normalizeBaseUrl(prev.base_url) === url;
  const entry = Object.assign({
    uid: (prev && prev.uid) || uid(),
    label: mid,
    model_id: mid,
    provider: conn.provider || proto,
    protocol: proto,
    base_url: url,
    api_key: conn.api_key != null ? conn.api_key : (prev && prev.api_key) || '',
    max_output_tokens: (prev && prev.max_output_tokens) || 4096,
    timeout_seconds: (prev && prev.timeout_seconds) || 90,
    enabled: extra && extra.enabled != null ? !!extra.enabled : true,
    vision_ok: extra && extra.vision_ok != null ? !!extra.vision_ok : false,
    price_in: keepPrice ? prev.price_in : null,
    price_out: keepPrice ? prev.price_out : null,
  }, extra || {});
  return savePool({ active_uid: entry.uid, models: [entry] });
}

function pickRecommendedModel(models, preferId) {
  const list = (models || []).filter(Boolean);
  if (!list.length) return '';
  if (preferId && list.includes(preferId) && isLikelyVisionModel(preferId)) return preferId;
  const visionList = list.filter(isLikelyVisionModel);
  const badRe = /embed|rerank|whisper|tts|speech|audio|cogview|moderation|dall-e/i;
  const chatList = list.filter(id => !badRe.test(id));
  const pool = visionList.length ? visionList : (chatList.length ? chatList : list);
  const prefs = ['glm-4v-flash', 'glm-4.5v', 'glm-4.6v', 'glm-4v-plus', 'qwen-vl-max', 'qwen-vl-plus', 'qwen2.5-vl', 'gemini-2.5-flash', 'gpt-4o-mini', 'gpt-4o', 'claude-sonnet-4', 'vl', 'vision'];
  for (const pat of prefs) {
    const hit = pool.find(id => id.toLowerCase().includes(pat));
    if (hit) return hit;
  }
  return (preferId && list.includes(preferId)) ? preferId : pool[0];
}

function importModels(pool, conn, ids) {
  const mid = (ids || []).map(x => String(x || '').trim()).find(Boolean) || '';
  const next = mid ? setSingleModel(pool, conn, mid) : pool;
  return { pool: next, firstUid: next.active_uid || '' };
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

async function discoverModels({ base_url, protocol, api_key, keyword, discover_url, discover_protocol, fallback_models, signal }) {
  const url = normalizeBaseUrl(base_url), parsed = parseUrl(url);
  if (!parsed) return { ok: false, models: [], error: '请填写合法的 HTTP(S) 服务地址 (Base URL)' };
  const proto = detectProtocol(url, protocol);
  if (proto !== 'ollama' && !String(api_key || '').trim()) return { ok: false, models: [], protocol: proto, error: '请先输入 API Key' };

  const preset = findPresetByUrl(url);
  const dUrl = normalizeBaseUrl(discover_url || (preset && preset.discover_url) || '');
  const dProto = discover_protocol || (preset && preset.discover_protocol) || '';
  const fb = Array.isArray(fallback_models) && fallback_models.length ? fallback_models : ((preset && preset.fallback_models) || []);
  const targets = [];
  if (dUrl) targets.push({ url: dUrl, proto: detectProtocol(dUrl, dProto) });
  targets.push({ url, proto });

  const kw = String(keyword || '').trim().toLowerCase();
  let lastErr = '', authErr = '';
  for (const t of targets) {
    const tp = parseUrl(t.url); if (!tp) continue;
    const hasPath = Boolean(tp.pathname.replace(/\//g, ''));
    const paths = t.proto === 'ollama' ? ['/api/tags', '/v1/models', '/models']
      : (t.url.endsWith('/v1') || t.url.endsWith('/v4')) ? ['/models'] : !hasPath ? ['/v1/models', '/models'] : ['/models', '/v1/models'];
    const headers = {};
    if (api_key) {
      if (t.proto === 'anthropic') { headers['x-api-key'] = api_key; headers['anthropic-version'] = '2023-06-01'; headers['anthropic-dangerous-direct-browser-access'] = 'true'; }
      else headers['Authorization'] = 'Bearer ' + api_key;
    }
    for (const suffix of paths) {
      try {
        const r = await fetchJson(t.url + suffix, { method: 'GET', headers }, 12, signal);
        if (!r.ok) {
          lastErr = 'HTTP ' + r.status + '：' + extractErr(r.data, r.status);
          if (r.status === 401 || r.status === 403) { authErr = 'API Key 鉴权失败（' + lastErr + '）'; break; }
          continue;
        }
        const d = r.data || {}, rawList = Array.isArray(d.data) ? d.data : Array.isArray(d.models) ? d.models : null;
        if (!rawList) continue;
        const allIds = [], ids = [];
        rawList.forEach(item => {
          const id = typeof item === 'string' ? item : (item && (item.id || item.name || item.model));
          if (id && allIds.indexOf(id) < 0) {
            allIds.push(id);
            if (!kw || id.toLowerCase().includes(kw)) ids.push(id);
          }
        });
        if (ids.length) {
          const L = window.AppLog; if (L) L.push('ok', '模型探测', t.url + suffix + ' → ' + ids.length + ' 个模型');
          return { ok: true, models: ids, protocol: proto, source: 'remote' };
        }
        if (allIds.length && kw) return { ok: false, models: [], protocol: proto, error: '远端返回了 ' + allIds.length + ' 个模型，但没有匹配「' + kw + '」的项' };
      } catch (err) {
        if (err && err.name === 'AbortError') return { ok: false, models: [], error: '已取消探测' };
        lastErr = fetchErrorMsg(err, t.url);
      }
    }
    if (authErr) break;
  }
  if (authErr) return { ok: false, models: [], protocol: proto, error: authErr };
  if (fb.length) {
    const filtered = fb.filter(id => !kw || id.toLowerCase().includes(kw));
    const list = filtered.length ? filtered : fb;
    return { ok: true, models: list, protocol: proto, source: 'preset_fallback', note: '该接口未提供在线列表，已加载官方常用模型（如 Key 有效即可直接使用）' };
  }
  return { ok: false, models: [], protocol: proto, error: lastErr || '端点未返回模型列表，请检查服务地址或 API Key' };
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

const VISION_PROBE_CODE = '753';

function makeVisionProbeDataUrl(code = VISION_PROBE_CODE) {
  const segMap = { '0': 'abcdef', '1': 'bc', '2': 'abged', '3': 'abgcd', '4': 'fgbc', '5': 'afgcd', '6': 'afgecd', '7': 'abc', '8': 'abcdefg', '9': 'abfgcd' };
  const cv = document.createElement('canvas'); cv.width = 280; cv.height = 110;
  const ctx = cv.getContext('2d');
  ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, cv.width, cv.height);
  ctx.strokeStyle = '#d2d2d2'; ctx.lineWidth = 2; ctx.strokeRect(4, 4, cv.width - 9, cv.height - 9);
  ctx.strokeStyle = '#0f0f0f'; ctx.lineWidth = 8; ctx.lineCap = 'round';
  const ox = 42, oy = 20, dw = 44, dh = 70, gap = 32, mid = oy + dh / 2;
  [...code].forEach((ch, idx) => {
    const x0 = ox + idx * (dw + gap), x1 = x0 + dw, y0 = oy, y1 = oy + dh;
    const segs = { a: [x0, y0, x1, y0], b: [x1, y0, x1, mid], c: [x1, mid, x1, y1], d: [x0, y1, x1, y1], e: [x0, mid, x0, y1], f: [x0, y0, x0, mid], g: [x0, mid, x1, mid] };
    [...(segMap[ch] || '')].forEach(s => { const [ax, ay, bx, by] = segs[s]; ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(bx, by); ctx.stroke(); });
  });
  return cv.toDataURL('image/jpeg', 0.92);
}

async function testModel(entry, signal) {
  const t0 = performance.now(), proto = detectProtocol(entry.base_url, entry.protocol);
  try {
    const probeUrl = makeVisionProbeDataUrl(VISION_PROBE_CODE);
    const reply = await chat({
      model: entry,
      system: '你是视觉识图检测助手，请如实读取用户上传图片中的数字。',
      messages: [{ role: 'user', content: [
        { type: 'image_data', dataUrl: probeUrl },
        { type: 'text', text: '请识别图中白色背景上黑色粗体画出的三位数字是什么？如果支持看图，请直接在回答里包含这三个数字；如果无法读取图片，请仅回复 NO_IMAGE。' },
      ] }],
      max_tokens: 128,
      timeout_seconds: 30,
      usage_app: 'connection_test',
      signal,
    });
    const latency = Math.round(performance.now() - t0), digits = reply.replace(/\D+/g, '');
    const L = window.AppLog;
    if (!digits.includes(VISION_PROBE_CODE)) {
      const msg = '该模型不支持识图或未真实读取图片（期待识别出 ' + VISION_PROBE_CODE + '，实际回复：' + reply.slice(0, 60) + '）。拍照与试卷拆解仅可使用支持视觉识图的模型。';
      if (L) L.push('err', '识图检测', (entry.label || entry.model_id) + ' 未通过：' + msg);
      return { ok: false, vision_ok: false, latency_ms: latency, error: msg, protocol: proto };
    }
    if (L) L.push('ok', '识图检测', (entry.label || entry.model_id) + ' 通过 ' + latency + 'ms：识别出 ' + VISION_PROBE_CODE);
    return { ok: true, vision_ok: true, latency_ms: latency, reply_preview: '识图验证通过（识别出 ' + VISION_PROBE_CODE + '）· 模型回复：' + reply.slice(0, 80), protocol: proto };
  } catch (err) {
    const rawMsg = String(err && err.message || err);
    const msg = /image|vision|multimodal|unsupported|content/i.test(rawMsg)
      ? '该模型不支持图片输入（' + rawMsg + '）。请选择支持识图的模型（如 glm-4v-flash / qwen-vl-max / gemini-2.5-flash / gpt-4o）' : rawMsg;
    const L = window.AppLog; if (L) L.push('err', '识图检测', (entry.label || entry.model_id) + ' 失败：' + msg);
    return { ok: false, vision_ok: false, latency_ms: Math.round(performance.now() - t0), error: msg, protocol: proto };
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
  const sys = '你是初中数学试卷拆解与阅卷识别助手。请识别试卷这一页上的所有完整题目，重点识别卷面批改/作答痕迹，严格输出 JSON 对象：{"questions":[...]}。每题字段：\n' +
    '- q_no: 题号字符串(如 "1"、"8"、"21")\n' +
    '- type: "选择"|"填空"|"解答"\n' +
    '- title: 12字以内简短标题(如 "矩形折叠求AE")\n' +
    '- stem: 完整题干文字(保留关键数字与几何条件)\n' +
    '- mark_status: 根据卷面批改与作答痕迹判定，只能是："wrong"(红叉/扣分/错改/整题划掉) | "partial"(半对/部分扣分) | "blank"(空白未做) | "starred"(有星号/圈画重点标记) | "correct"(明确打勾或满分) | "clean"(干净未作答的新卷)\n' +
    '- student_attempt: 若学生在答题区有作答/选项/手写式子（尤其错题），简明转写其作答或卡壳位置；若空白或新卷则填 ""\n' +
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
  const validMarks = new Set(['wrong', 'partial', 'blank', 'starred', 'correct', 'clean']);
  return arr.map(x => ({
    q_no: String(x.q_no || ''),
    type: String(x.type || ''),
    title: String(x.title || x.q_no || '题目'),
    stem: String(x.stem || ''),
    mark_status: validMarks.has(String(x.mark_status || '')) ? String(x.mark_status) : 'clean',
    student_attempt: String(x.student_attempt || ''),
    primary_ch: Number.isInteger(x.primary_ch) ? x.primary_ch : null,
    related_chs: Array.isArray(x.related_chs) ? x.related_chs.filter(Number.isInteger) : [],
    concept_ids: Array.isArray(x.concept_ids) ? x.concept_ids.map(String).filter(id => !validCids.size || validCids.has(id)) : [],
    tags: Array.isArray(x.tags) ? x.tags.map(String) : [],
    need_demo: x.need_demo !== false,
  }));
}

async function diagnoseBatchQuestions({ model, questions, conceptIndex, pitfallsText, includeImages, signal }) {
  if (!model) throw new Error('尚未配置可用模型，请先在「⚙ 设置」接入并启用一个模型');
  if (!questions || !questions.length) throw new Error('当前范围内没有待分析的错题');
  const sys = '你是苏科版初中数学错题诊断专家。请一次性对提供的错题集合进行整体学情诊断与逐题归因（不要泛泛而谈“粗心”，必须精确落到知识点 ID 与前置漏洞）。\n' +
    '严格输出 JSON 对象：\n' +
    '{\n' +
    '  "overall_summary": "100字以内整体失分规律与共性原因",\n' +
    '  "top_weak_points": [{"concept_id": "必须来自给定知识点白名单", "reason": "为何反复在此处丢分", "count": 整数}],\n' +
    '  "study_plan": ["第1步优先复习什么(具体到章节/小节)", "第2步怎么练"],\n' +
    '  "items": [\n' +
    '    {\n' +
    '      "id": "原题id字符串(必须原样对应)",\n' +
    '      "error_type": "概念混淆|公式记错|条件漏看|辅助线断层|分类漏解|计算失误",\n' +
    '      "error_step": "具体卡壳/犯错的步骤或思维盲区(40字以内)",\n' +
    '      "weak_concept_id": "主未掌握知识点ID(必须出自白名单)",\n' +
    '      "root_prereq_id": "前置基础漏洞ID(若无则空串，必须出自白名单)",\n' +
    '      "remedy": "一句话针对性补救建议"\n' +
    '    }\n' +
    '  ]\n' +
    '}\n只输出 JSON，不要输出其它解释或代码围栏。';

  const qLines = questions.slice(0, 30).map((q, idx) =>
    (idx + 1) + '. id=' + q.id + ' | 题名=' + (q.title || '') +
    (q.exam ? ' | 来源=' + q.exam : '') +
    ' | 章节索引=' + (q.primary_ch != null ? q.primary_ch : '未知') +
    ' | 批改状态=' + (q.mark_status || 'wrong') +
    ' | 重复错次=' + (q.wrong_count || 1) +
    (q.student_attempt ? '\n   学生错误作答=' + q.student_attempt : '') +
    '\n   题干=' + (q.text || q.problem || '').slice(0, 400)
  ).join('\n');

  const userParts = [];
  if (includeImages) {
    const seenImg = new Set();
    questions.forEach(q => {
      if (q.paper_id && q.page_no) {
        const k = q.paper_id + ':' + q.page_no;
        if (!seenImg.has(k) && seenImg.size < 4) {
          seenImg.add(k);
          userParts.push({ type: 'image_ref', paper_id: q.paper_id, page_no: q.page_no });
        }
      }
    });
  }
  userParts.push({
    type: 'text',
    text: '【待诊断错题清单（共 ' + Math.min(questions.length, 30) + ' 题）】\n' + qLines +
      '\n\n【候选知识点白名单（id | ch | name）】\n' + conceptIndex +
      (pitfallsText ? '\n\n【相关小节高频易错点参考】\n' + pitfallsText.slice(0, 2500) : ''),
  });

  const raw = await sendChat({ model, system: sys, usage_app: 'diagnose', max_tokens: 4096, signal, messages: [{ role: 'user', content: userParts }] });
  const parsed = JSON.parse(extractJson(raw));
  const validCids = new Set(((window.KG_BASE && window.KG_BASE.concepts) || []).map(c => c.id));
  const cleanCid = v => { const s = String(v || '').trim(); return validCids.has(s) ? s : ''; };
  return {
    ts: new Date().toISOString(),
    model_name: model.label || model.model_id,
    overall_summary: String(parsed.overall_summary || ''),
    top_weak_points: (Array.isArray(parsed.top_weak_points) ? parsed.top_weak_points : [])
      .map(w => ({ concept_id: cleanCid(w.concept_id), reason: String(w.reason || ''), count: +w.count || 1 }))
      .filter(w => w.concept_id),
    study_plan: Array.isArray(parsed.study_plan) ? parsed.study_plan.map(String) : [],
    items: (Array.isArray(parsed.items) ? parsed.items : []).map(it => ({
      id: String(it.id || ''),
      error_type: String(it.error_type || '概念混淆'),
      error_step: String(it.error_step || ''),
      weak_concept_id: cleanCid(it.weak_concept_id),
      root_prereq_id: cleanCid(it.root_prereq_id),
      remedy: String(it.remedy || ''),
    })).filter(it => it.id),
  };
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
  PROVIDER_PRESETS, normalizeBaseUrl, detectProtocol, maskKey, findPresetByUrl, isLikelyVisionModel,
  loadPool, savePool, getActiveModel, getConfiguredModel, setSingleModel, pickRecommendedModel, importModels,
  discoverModels, chat, testModel, generateScene, extractPaperQuestions, diagnoseBatchQuestions, compressImage,
};
})();
