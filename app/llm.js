/* ═════════ 大模型配置辅助与业务 Prompt 模块（实际请求统一走 desktop/server.py） ═════════ */
(function () {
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

function getActiveModel(pool) {
  const p = pool || (window.Store ? Store.getPoolSync() : { active_uid: '', models: [] });
  const enabled = (p.models || []).filter(m => m.enabled !== false && m.vision_ok === true);
  return enabled.find(m => m.uid === p.active_uid) || enabled[0] || null;
}

function getConfiguredModel(pool) {
  const p = pool || (window.Store ? Store.getPoolSync() : { active_uid: '', models: [] });
  return (p.models || []).find(m => m.uid === p.active_uid) || (p.models || [])[0] || null;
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
  if (!mid) return { active_uid: '', models: [] };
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
  return { active_uid: entry.uid, models: [entry] };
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
    const raw = await Store.chat({ model, system: systemPrompt, messages: msgs, usage_app: 'scene_gen', signal });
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
  const raw = await Store.chat({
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

  const raw = await Store.chat({ model, system: sys, usage_app: 'diagnose', max_tokens: 16384, signal, messages: [{ role: 'user', content: userParts }] });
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


async function recognizeSingleQuestion({ model, promptText, imageDataUrl, curriculumIndex, conceptIndex, signal }) {
  if (!model) throw new Error('尚未配置可用模型，请先在「⚙ 设置」接入并启用一个识图模型');
  if (!promptText && !imageDataUrl) throw new Error('请拍照/上传题目图片，或输入题目文字');
  const sys = '你是苏科版初中数学阅卷与知识点归类助手。请识别用户上传的单道数学题（含手写/红笔作答痕迹），严格输出 JSON 对象：\n' +
    '{\n' +
    '  "title": "14字以内简短题名",\n' +
    '  "stem": "完整题干文字（保留关键数字与条件）",\n' +
    '  "student_attempt": "若图中有学生作答/错步，简明转写；否则空串",\n' +
    '  "primary_ch": 最核心归属章节整数序号,\n' +
    '  "related_chs": [交叉关联章节整数序号],\n' +
    '  "concept_ids": ["匹配知识点ID，必须出自白名单"],\n' +
    '  "tags": ["2~4个考点标签"],\n' +
    '  "error_hint": "一句话指出本题核心坑点或卡壳突破口",\n' +
    '  "answer": "简明规范解答要点",\n' +
    '  "need_demo": true或false\n' +
    '}\n只输出 JSON，不要解释。';
  const parts = [];
  if (imageDataUrl) parts.push({ type: 'image_data', dataUrl: imageDataUrl });
  parts.push({
    type: 'text',
    text: (promptText ? '补充题目文字：\n' + promptText + '\n\n' : '请识别图片中的数学题。\n\n') +
      '章节目录：\n' + curriculumIndex +
      (conceptIndex ? '\n\n知识点白名单（id | ch | name）：\n' + conceptIndex : ''),
  });
  const raw = await Store.chat({ model, system: sys, usage_app: 'paper_extract', max_tokens: 8192, signal, messages: [{ role: 'user', content: parts }] });
  const x = JSON.parse(extractJson(raw));
  const validCids = new Set(((window.KG_BASE && window.KG_BASE.concepts) || []).map(c => c.id));
  return {
    title: String(x.title || '拍照错题'),
    stem: String(x.stem || promptText || ''),
    student_attempt: String(x.student_attempt || ''),
    primary_ch: Number.isInteger(x.primary_ch) ? x.primary_ch : null,
    related_chs: Array.isArray(x.related_chs) ? x.related_chs.filter(Number.isInteger) : [],
    concept_ids: Array.isArray(x.concept_ids) ? x.concept_ids.map(String).filter(id => !validCids.size || validCids.has(id)) : [],
    tags: Array.isArray(x.tags) ? x.tags.map(String) : [],
    error_hint: String(x.error_hint || ''),
    answer: String(x.answer || ''),
    need_demo: x.need_demo === true,
  };
}

async function analyzeCrossPapers({ model, papersDigest, weakSummary, grade, regionContext, curriculumIndex, conceptIndex, signal }) {
  if (!model) throw new Error('尚未配置可用模型，请先在「⚙ 设置」启用一个模型');
  const sys = '你是苏科版初中数学资深命题研究专家。请联合分析用户提供的多份跨月/多校真题试卷（如9月、10月、12月月考、期中、期末卷），结合学生当前薄弱错题，研判后续期中/期末高频必考点与压轴套路。\n' +
    '严格输出 JSON 对象：\n' +
    '{\n' +
    '  "overview": "120字以内跨月命题演进趋势与核心特征",\n' +
    '  "must_test_modules": [{"title": "高频必考板块名", "ch": 章节整数序号, "concept_ids": ["白名单ID"], "freq_note": "如 9月/10月/12月连续出现", "reason": "为何期中期末必考及常见设问方式"}],\n' +
    '  "finale_patterns": [{"name": "压轴/综合题型名", "chapters": [涉及章节整数], "description": "典型综合考法", "tip": "核心破题抓手"}],\n' +
    '  "blind_spots": [{"ch": 章节整数序号, "title": "易被补考的章节/考点", "reason": "为何前期月考未充分覆盖而期末易考"}],\n' +
    '  "priority_plan": ["第1优先级复习建议", "第2优先级复习建议", "第3优先级复习建议"]\n' +
    '}\n只输出 JSON，不要代码围栏或额外解释。';
  const userText = '【分析年级】' + (grade || '全部年级') +
    '\n\n【选中的多份真题试卷摘录】\n' + papersDigest +
    (weakSummary ? '\n\n【学生当前未攻克错题与薄弱点】\n' + weakSummary : '') +
    '\n\n【苏科版章节目录】\n' + curriculumIndex +
    '\n\n【知识点白名单（id | ch | name）】\n' + conceptIndex;
  const raw = await Store.chat({ model, system: sys, usage_app: 'exam_trends', max_tokens: 16384, signal, messages: [{ role: 'user', content: userText }] });
  const p = JSON.parse(extractJson(raw));
  const validCids = new Set(((window.KG_BASE && window.KG_BASE.concepts) || []).map(c => c.id));
  const cleanCids = arr => (Array.isArray(arr) ? arr.map(String).filter(id => !validCids.size || validCids.has(id)) : []);
  return {
    ts: new Date().toISOString(),
    model_name: model.label || model.model_id,
    grade: grade || '全部',
    overview: String(p.overview || ''),
    must_test_modules: (Array.isArray(p.must_test_modules) ? p.must_test_modules : []).map(x => ({
      title: String(x.title || ''), ch: Number.isInteger(x.ch) ? x.ch : null,
      concept_ids: cleanCids(x.concept_ids), freq_note: String(x.freq_note || ''), reason: String(x.reason || ''),
    })),
    finale_patterns: (Array.isArray(p.finale_patterns) ? p.finale_patterns : []).map(x => ({
      name: String(x.name || ''), chapters: Array.isArray(x.chapters) ? x.chapters.filter(Number.isInteger) : [],
      description: String(x.description || ''), tip: String(x.tip || ''),
    })),
    blind_spots: (Array.isArray(p.blind_spots) ? p.blind_spots : []).map(x => ({
      ch: Number.isInteger(x.ch) ? x.ch : null, title: String(x.title || ''), reason: String(x.reason || ''),
    })),
    priority_plan: Array.isArray(p.priority_plan) ? p.priority_plan.map(String) : [],
  };
}

async function predictExamPaper({ model, papersDigest, weakSummary, grade, targetExam, mode, counts, curriculumIndex, conceptIndex, signal }) {
  if (!model) throw new Error('尚未配置可用模型，请先在「⚙ 设置」启用一个模型');
  const modeDesc = mode === 'targeted'
    ? '薄弱点针对性押题特训（重点针对真题高频且学生易错的薄弱知识点，命制同母题变式题）'
    : '高仿真期中/期末预测模拟卷（按往年多月真题的高频考点与压轴综合套路均衡命制）';
  const cChoice = +(counts && counts.choice || 3), cBlank = +(counts && counts.blank || 3), cSolve = +(counts && counts.solve || 3);
  const sys = '你是苏科版初中数学命题专家。请根据用户提供的往年多月真题考情与学生薄弱点，命制一套高质量预测题。严格遵守苏科版对应年级教学范围，绝不超纲，所有数值与几何条件必须自洽、有确定解。\n' +
    '严格输出 JSON 对象：\n' +
    '{\n' +
    '  "title": "预测卷标题",\n' +
    '  "basis_summary": "80字以内命题依据说明",\n' +
    '  "questions": [\n' +
    '    {\n' +
    '      "q_no": "1",\n' +
    '      "type": "选择|填空|解答",\n' +
    '      "title": "12字以内简短考点题名",\n' +
    '      "stem": "完整规范题干（选择题包含A/B/C/D选项）",\n' +
    '      "primary_ch": 章节整数序号,\n' +
    '      "concept_ids": ["白名单ID"],\n' +
    '      "predict_basis": "预测依据（对应哪份月考高频点或学生哪类薄弱点）",\n' +
    '      "difficulty": "基础|中档|压轴",\n' +
    '      "answer": "完整规范解答与最终答案",\n' +
    '      "pitfall": "一句易错提醒"\n' +
    '    }\n' +
    '  ]\n' +
    '}\n只输出 JSON，不要代码围栏或额外解释。';
  const userText = '【目标考试】' + (grade || '') + ' ' + (targetExam || '期末预测') +
    '\n【出卷模式】' + modeDesc +
    '\n【题量要求】选择题 ' + cChoice + ' 道、填空题 ' + cBlank + ' 道、解答/压轴题 ' + cSolve + ' 道（共 ' + (cChoice + cBlank + cSolve) + ' 题）。' +
    '\n\n【参考往年真题摘录】\n' + papersDigest +
    (weakSummary ? '\n\n【学生错题薄弱点（请重点覆盖或变式考察）】\n' + weakSummary : '') +
    '\n\n【苏科版章节目录】\n' + curriculumIndex +
    '\n\n【知识点白名单（id | ch | name）】\n' + conceptIndex;
  const raw = await Store.chat({ model, system: sys, usage_app: 'exam_predict', max_tokens: 16384, signal, messages: [{ role: 'user', content: userText }] });
  const p = JSON.parse(extractJson(raw));
  const validCids = new Set(((window.KG_BASE && window.KG_BASE.concepts) || []).map(c => c.id));
  return {
    ts: new Date().toISOString(),
    model_name: model.label || model.model_id,
    grade: grade || '',
    target_exam: targetExam || '预测卷',
    mode,
    title: String(p.title || ((grade || '') + (targetExam || '真题预测卷'))),
    basis_summary: String(p.basis_summary || ''),
    questions: (Array.isArray(p.questions) ? p.questions : []).map((q, idx) => ({
      q_no: String(q.q_no || (idx + 1)),
      type: String(q.type || '解答'),
      title: String(q.title || ('预测第' + (idx + 1) + '题')),
      stem: String(q.stem || ''),
      primary_ch: Number.isInteger(q.primary_ch) ? q.primary_ch : null,
      concept_ids: Array.isArray(q.concept_ids) ? q.concept_ids.map(String).filter(id => !validCids.size || validCids.has(id)) : [],
      predict_basis: String(q.predict_basis || ''),
      difficulty: String(q.difficulty || '中档'),
      answer: String(q.answer || ''),
      pitfall: String(q.pitfall || ''),
    })),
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


async function classifyQuestionsBatch({ model, questions, curriculumIndex, conceptIndex, signal }) {
  if (!model) throw new Error('尚未配置可用模型，请先在「⚙ 设置」接入并启用一个模型');
  const list = (questions || []).slice(0, 40);
  if (!list.length) return [];
  const sys = [
    '你是资深苏科版初中数学教研员。请根据题干文字，将每道题精准归类到给定章节目录中的 primary_ch（主章节序号，整数）及可选 related_chs（关联章节序号数组）、concept_ids（知识点白名单ID数组，至多2个）。',
    '只输出严格 JSON 数组，不要代码围栏或额外解释，格式：',
    '[{"idx":0,"primary_ch":3,"related_chs":[],"concept_ids":["c8a-03-01"]}]',
  ].join('\n');
  const lines = list.map((q, i) => '[' + i + '] ' + String(q.stem || q.text || q.title || '').replace(/\s+/g, ' ').slice(0, 180)).join('\n');
  const userText = '【待归类题目（共 ' + list.length + ' 题）】\n' + lines +
    '\n\n【苏科版章节目录（序号 | 年级 | 章节名）】\n' + curriculumIndex +
    (conceptIndex ? '\n\n【知识点白名单（id | ch | name）】\n' + conceptIndex : '');
  const raw = await Store.chat({ model, system: sys, usage_app: 'chapter_classify', max_tokens: 8192, signal, messages: [{ role: 'user', content: userText }] });
  const arr = JSON.parse(extractJson(raw));
  const validCids = new Set(((window.KG_BASE && window.KG_BASE.concepts) || []).map(c => c.id));
  return (Array.isArray(arr) ? arr : []).map(it => ({
    idx: Number(it.idx),
    primary_ch: Number.isInteger(it.primary_ch) ? it.primary_ch : null,
    related_chs: Array.isArray(it.related_chs) ? it.related_chs.filter(Number.isInteger) : [],
    concept_ids: Array.isArray(it.concept_ids) ? it.concept_ids.map(String).filter(id => !validCids.size || validCids.has(id)).slice(0, 3) : [],
  }));
}

window.LLM = {
  PROVIDER_PRESETS, normalizeBaseUrl, detectProtocol, maskKey, findPresetByUrl,
  getActiveModel, getConfiguredModel, setSingleModel,
  generateScene, recognizeSingleQuestion, classifyQuestionsBatch, extractPaperQuestions, diagnoseBatchQuestions, analyzeCrossPapers, predictExamPaper, compressImage,
};
})();
