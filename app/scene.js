/* ═════════ 场景 DSL 引擎:JSON → 交互演示 ═════════
   契约:大模型只需输出 JSON 场景(无代码、无副作用),本引擎负责 校验 + 求值 + 绘制。
   表达式为受限算术语言(白名单函数),不使用 eval/Function,可安全执行任意模型输出。 */
(function () {
const D2R = Math.PI / 180, clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const sub = (a, b) => [a[0] - b[0], a[1] - b[1]], dotp = (a, b) => a[0] * b[0] + a[1] * b[1], len = a => Math.hypot(a[0], a[1]);
const NaNP = [NaN, NaN];

/* ── 白名单函数(角度一律用「度」)── */
const FN = {
  sqrt: Math.sqrt, abs: Math.abs, min: Math.min, max: Math.max, pow: Math.pow, floor: Math.floor, ceil: Math.ceil, round: Math.round, sign: Math.sign,
  med: (...a) => { const s = a.slice().sort((x, y) => x - y), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; },
  sin: d => Math.sin(d * D2R), cos: d => Math.cos(d * D2R), tan: d => Math.tan(d * D2R),
  asin: x => Math.asin(x) / D2R, acos: x => Math.acos(x) / D2R, atan: x => Math.atan(x) / D2R, atan2: (y, x) => Math.atan2(y, x) / D2R,
  pt: (x, y) => [x, y], valid: P => +(Array.isArray(P) ? isFinite(P[0]) && isFinite(P[1]) : isFinite(P)),
  mid: (A, B) => [(A[0] + B[0]) / 2, (A[1] + B[1]) / 2], lerp: (A, B, t) => [A[0] + (B[0] - A[0]) * t, A[1] + (B[1] - A[1]) * t],
  dist: (A, B) => len(sub(A, B)),
  rot: (P, C, d) => { const c = Math.cos(d * D2R), s = Math.sin(d * D2R), v = sub(P, C); return [C[0] + v[0] * c - v[1] * s, C[1] + v[0] * s + v[1] * c]; },
  foot: (P, A, B) => { const d = sub(B, A), t = dotp(sub(P, A), d) / dotp(d, d); return [A[0] + d[0] * t, A[1] + d[1] * t]; },
  mir: (P, A, B) => { const F = FN.foot(P, A, B); return [2 * F[0] - P[0], 2 * F[1] - P[1]]; },
  inter: (A, B, C, D) => { const r = sub(B, A), s = sub(D, C), den = r[0] * s[1] - r[1] * s[0]; if (Math.abs(den) < 1e-12) return NaNP;
    const t = ((C[0] - A[0]) * s[1] - (C[1] - A[1]) * s[0]) / den; return [A[0] + r[0] * t, A[1] + r[1] * t]; },
  angle: (V, A, B) => { const u = sub(A, V), w = sub(B, V); return Math.acos(clamp(dotp(u, w) / (len(u) * len(w)), -1, 1)) / D2R; },
  area: (A, B, C) => Math.abs((B[0] - A[0]) * (C[1] - A[1]) - (B[1] - A[1]) * (C[0] - A[0])) / 2,
  /* 两圆交点:w=1 取 O1→O2 左侧,w=-1 取右侧;无交点返回 NaN 点 */
  cc: (O1, r1, O2, r2, w) => { const d = FN.dist(O1, O2), a = (r1 * r1 - r2 * r2 + d * d) / (2 * d), h2 = r1 * r1 - a * a; if (!(h2 >= 0)) return NaNP;
    const h = Math.sqrt(h2) * (w < 0 ? -1 : 1), u = [(O2[0] - O1[0]) / d, (O2[1] - O1[1]) / d]; return [O1[0] + u[0] * a - u[1] * h, O1[1] + u[1] * a + u[0] * h]; },
  /* 圆与直线交点:w=1 取沿 A→B 方向的一侧 */
  cl: (O, r, A, B, w) => { const F = FN.foot(O, A, B), h2 = r * r - dotp(sub(O, F), sub(O, F)); if (!(h2 >= 0)) return NaNP;
    const u = sub(B, A), l = len(u), h = Math.sqrt(h2) * (w < 0 ? -1 : 1); return [F[0] + u[0] / l * h, F[1] + u[1] / l * h]; },
};

/* ── 表达式编译:词法 → 递归下降 → 闭包 ── */
function tokenize(src) {
  const re = /\s*(?:(\d+\.?\d*(?:e[+-]?\d+)?|\.\d+)|'([^']*)'|([A-Za-z_\u4e00-\u9fa5][\w']*(?:\.[xy])?)|(\|\||&&|==|!=|<=|>=|[-+*\/%^(),<>!]))/y, T = []; let m, pos = 0;
  re.lastIndex = 0;
  while (pos < src.length && /\S/.test(src.slice(pos))) {
    re.lastIndex = pos; m = re.exec(src); if (!m) throw new Error('无法解析表达式「' + src + '」(位置 ' + pos + ')');
    pos = re.lastIndex; T.push(m[1] !== undefined ? { n: +m[1] } : m[2] !== undefined ? { s: m[2] } : m[3] !== undefined ? { id: m[3] } : { op: m[4] });
  }
  return T;
}
function compile(src) {
  const T = tokenize(src); let i = 0;
  const peek = () => T[i], isOp = o => T[i] && T[i].op === o;
  const expect = o => { if (!isOp(o)) throw new Error('表达式「' + src + '」缺少 ' + o); i++; };
  function prim() {
    const k = T[i++]; if (!k) throw new Error('表达式不完整:「' + src + '」');
    if (k.n !== undefined) return () => k.n;
    if (k.s !== undefined) return () => k.s;
    if (k.id !== undefined) {
      if (isOp('(')) { i++; const args = [];
        if (!isOp(')')) { args.push(or()); while (isOp(',')) { i++; args.push(or()); } } expect(')');
        if (k.id === 'if') { if (args.length !== 3) throw new Error('if 需要 3 个参数'); return e => args[0](e) ? args[1](e) : args[2](e); }
        const f = FN[k.id]; if (!f) throw new Error('未知函数 ' + k.id); return e => f(...args.map(a => a(e))); }
      const m = k.id.match(/^(.+)\.([xy])$/);
      if (m) { const n = m[1], j = m[2] === 'x' ? 0 : 1; return e => { const v = e[n]; if (!Array.isArray(v)) throw new Error('未知点 ' + n); return v[j]; }; }
      return e => { if (!(k.id in e)) throw new Error('未知变量 ' + k.id); return e[k.id]; };
    }
    if (k.op === '(') { const v = or(); expect(')'); return v; }
    throw new Error('表达式「' + src + '」中出现意外符号 ' + k.op);
  }
  const pow = () => { const b = prim(); if (isOp('^')) { i++; const x = unary(); return e => Math.pow(b(e), x(e)); } return b; };
  const unary = () => { if (isOp('-')) { i++; const v = unary(); return e => -v(e); } if (isOp('!')) { i++; const v = unary(); return e => +!v(e); } return pow(); };
  const bin = (subf, ops) => () => { let l = subf(); while (T[i] && ops[T[i].op]) { const f = ops[T[i++].op], r = subf(), L = l; l = e => f(L(e), r(e)); } return l; };
  const mul = bin(unary, { '*': (a, b) => a * b, '/': (a, b) => a / b, '%': (a, b) => a % b });
  const add = bin(mul, { '+': (a, b) => a + b, '-': (a, b) => a - b });
  const cmp = bin(add, { '<': (a, b) => +(a < b), '>': (a, b) => +(a > b), '<=': (a, b) => +(a <= b + 1e-9), '>=': (a, b) => +(a >= b - 1e-9), '==': (a, b) => +(typeof a === 'string' ? a === b : Math.abs(a - b) < 1e-9), '!=': (a, b) => +(typeof a === 'string' ? a !== b : !(Math.abs(a - b) < 1e-9)) });
  const and = bin(cmp, { '&&': (a, b) => +(a && b) }), or = bin(and, { '||': (a, b) => +(a || b) });
  const root = or(); if (i < T.length) throw new Error('表达式「' + src + '」末尾多余内容');
  return root;
}

const fmt = (v, d) => typeof v === 'string' ? v : !isFinite(v) ? (isNaN(v) ? '—' : '∞') : String(+v.toFixed(d)).replace('-', '−');
const ITEMS = ['seg', 'line', 'ray', 'poly', 'circ', 'arc', 'ang', 'right', 'fn', 'text', 'sq'];

function makeSpec(S) {
  const cache = new Map(), E = s => { if (typeof s === 'number') return () => s; let f = cache.get(s); if (!f) { f = compile(String(s)); cache.set(s, f); } return f; };
  const params = S.params || [], checks = S.checks || [], pts = S.pts || [], pr = {};
  params.forEach(q => pr[q.k] = q);
  const init = {}; params.forEach(q => init[q.k] = q.v != null ? q.v : q.min); checks.forEach(q => init[q.k] = q.v ? 1 : 0);
  pts.forEach(d => { if (d.free) init['@' + d.id] = d.free.slice(); });
  const snap = (q, v) => { if (q.step) v = Math.round((v - q.min) / q.step) * q.step + q.min; return clamp(Math.round(v * 1e6) / 1e6, q.min, q.max); };
  const good = q => Array.isArray(q) && isFinite(q[0]) && isFinite(q[1]);
  const build = p => { const e = { pi: Math.PI, nan: NaN }; Object.keys(p).forEach(k => { if (k[0] !== '@') e[k] = p[k]; });
    pts.forEach(d => { e[d.id] = d.free ? p['@' + d.id] : d.at != null ? E(d.at)(e) : [E(d.x)(e), E(d.y)(e)]; }); return e; };
  const render = (tpl, e) => String(tpl).replace(/\{([^{}]+)\}/g, (m, x) => { let d = 2; const mm = x.match(/^(.*):(\d)$/); if (mm) { x = mm[1]; d = +mm[2]; } return fmt(E(x)(e), d); });
  const visible = (it, e) => it.if == null || E(it.if)(e);
  const V = S.view;

  const spec = {
    view: V, aspect: S.aspect || .66, init,
    controls: params.filter(q => !q.hide).map(q => ({ k: q.k, label: q.label || q.k, min: q.min, max: q.max, step: q.step || .1, unit: q.unit || '' }))
      .concat(checks.map(q => ({ type: 'check', k: q.k, label: q.label || q.k }))),
    play: (() => { const q = params.find(x => x.play); return q ? { k: q.k, min: q.min, max: q.max, speed: (q.play && q.play.speed) || (q.max - q.min) / 4, wrap: q.play && q.play.wrap } : null; })(),

    handles(p) {
      const e = build(p), H = [];
      pts.forEach(d => {
        const pos = e[d.id]; if (!good(pos) || !visible(d, e)) return;
        if (d.free) { const b = d.bounds || [-1e9, 1e9, -1e9, 1e9], st = d.step || 0;
          H.push({ x: pos[0], y: pos[1], set: (x, y) => { if (st) { x = Math.round(x / st) * st; y = Math.round(y / st) * st; } p['@' + d.id] = [clamp(x, b[0], b[1]), clamp(y, b[2], b[3])]; } }); }
        else if (d.drag) { const g = d.drag;
          H.push({ x: pos[0], y: pos[1], set: (x, y) => {
            if (g.x) p[g.x] = snap(pr[g.x], x);
            if (g.y) p[g.y] = snap(pr[g.y], y);
            if (g.ang) { const c = e[g.c], q = pr[g.ang]; let a = ((Math.atan2(y - c[1], x - c[0]) / D2R - (g.off || 0)) % 360 + 360) % 360; if (q.min < 0 && a > q.max) a -= 360; p[g.ang] = snap(q, a); }
            if (g.seg) { const A = e[g.seg[0]], B = e[g.seg[1]], k = g.seg[2], u = sub(B, A), L = len(u), q = pr[k], per = g.seg[3] || L;
              p[k] = clamp(dotp(sub([x, y], A), u) / L / per, q.min, q.max); } } }); }
      });
      return H;
    },

    draw(g, p, strict) {
      const e = build(p), C = g.C, col = (s, df) => s ? (C[s] || s) : df;
      const P = a => Array.isArray(a) ? [E(a[0])(e), E(a[1])(e)] : E(a)(e), num = a => E(a)(e);
      const stk = (it, dc) => ({ c: col(it.c, dc || C.ink), w: it.w, d: it.d ? [5, 4] : undefined });
      const shape = it => ({ f: col(it.f), c: it.c || !it.f ? col(it.c, C.ink) : null, w: it.w || 2, d: it.d ? [5, 4] : undefined });
      const span = Math.max(V[1] - V[0], V[3] - V[2]);
      if (S.grid !== 0) g.grid({ step: S.gridStep });
      if (S.axes) g.axes({ step: S.axStep, ticks: S.ticks !== false });
      if (S.nline) { g.line([V[0], 0], [V[1], 0], { c: C.faint, w: 1.8 }); for (let x = Math.ceil(V[0]); x <= V[1]; x++) { g.line([x, -.05 * span / 8], [x, .05 * span / 8], { c: C.faint, w: 1.4 }); g.txt(String(x).replace('-', '−'), [x, 0], { a: 'center', dy: 16, s: 12, c: C.faint }); } }
      (S.draw || []).forEach((it, n) => {
        try {
          if (!visible(it, e)) return;
          if (ITEMS.indexOf(it.t) < 0) throw new Error('未知图元类型「' + it.t + '」,可用:' + ITEMS.join('/'));
          switch (it.t) {
            case 'seg': { const a = P(it.a), b = P(it.b); if (good(a) && good(b)) g.line(a, b, stk(it)); break; }
            case 'line': case 'ray': { const a = P(it.a), b = P(it.b); if (!good(a) || !good(b)) break; const u = sub(b, a), l = len(u), L = span * 4;
              g.line(it.t === 'ray' ? a : [a[0] - u[0] / l * L, a[1] - u[1] / l * L], [a[0] + u[0] / l * L, a[1] + u[1] / l * L], stk(it)); break; }
            case 'poly': { const q = it.p.map(P); if (q.every(good)) g.poly(q, shape(it)); break; }
            case 'circ': { const c = P(it.at), r = num(it.r); if (good(c) && r > 0) g.circ(c, r, shape(it)); break; }
            case 'arc': { const c = P(it.at), r = num(it.r); if (good(c) && r > 0) g.arc(c, r, num(it.a0), num(it.a1), Object.assign(shape(it), { sector: it.sector })); break; }
            case 'ang': { const v = P(it.v), a = P(it.a), b = P(it.b), r = it.r || .5; if (!(good(v) && good(a) && good(b))) break;
              g.ang(v, a, b, r, { f: col(it.f), c: col(it.c, C.ink) });
              if (it.label !== 0) { const u = sub(a, v), w = sub(b, v), bi = [u[0] / len(u) + w[0] / len(w), u[1] / len(u) + w[1] / len(w)], bl = len(bi) || 1;
                g.txt(fmt(FN.angle(v, a, b), 1) + '°', [v[0] + bi[0] / bl * r * 1.9, v[1] + bi[1] / bl * r * 1.9], { a: 'center', c: col(it.c, C.ink), s: 12, b: 1 }); } break; }
            case 'right': { const v = P(it.v), a = P(it.a), b = P(it.b); if (good(v) && good(a) && good(b)) g.rightAngle(v, a, b, it.s || .3); break; }
            case 'fn': { const f = E(it.f), sv = e.x, hs = 'x' in e; g.fn(x => { e.x = x; return f(e); }, it.x0 != null ? num(it.x0) : V[0], it.x1 != null ? num(it.x1) : V[1], stk(it)); if (hs) e.x = sv; else delete e.x; break; }
            case 'text': { const q = P(it.at); if (good(q)) g.txt(render(it.s, e), q, { c: col(it.c, C.soft), s: it.size || 13, b: it.b, a: it.a, dx: it.dx, dy: it.dy }); break; }
            case 'sq': { const U = P(it.a), W = P(it.b); if (!(good(U) && good(W))) break; const sd = it.side || 1, w = sub(W, U), n = [w[1] * sd, -w[0] * sd];
              const q = [U, W, [W[0] + n[0], W[1] + n[1]], [U[0] + n[0], U[1] + n[1]]]; g.poly(q, { f: col(it.f), c: col(it.c, C.ink), w: it.w || 1.8 });
              if (it.label != null) g.txt(render(it.label, e), [(q[0][0] + q[2][0]) / 2, (q[0][1] + q[2][1]) / 2], { a: 'center', c: col(it.c, C.ink), b: 1, s: it.size || 14 }); break; }
          }
        } catch (err) { if (strict) throw new Error('draw[' + n + '](' + it.t + '): ' + err.message); }
      });
      pts.forEach(d => { try {
        const q = e[d.id]; if (d.hide || !good(q) || !visible(d, e)) return;
        g.dot(q, { c: col(d.c, C.ink), r: d.r || (d.free || d.drag ? 7 : 5), hollow: d.hollow, l: (d.l === undefined ? d.id : d.l).replace(/'/g, '′'), dx: d.dx, dy: d.dy });
      } catch (err) { if (strict) throw new Error('pts ' + d.id + ': ' + err.message); } });
      return (S.read || []).map((r, n) => { try { if (!visible(r, e)) return null; return [render(r.l, e), render(r.v, e), r.ok != null && E(r.ok)(e) ? 'ok' : '']; }
        catch (err) { if (strict) throw new Error('read[' + n + ']: ' + err.message); return null; } }).filter(Boolean);
    },
  };
  return spec;
}

/* ── 校验:供「大模型输出 → 渲染」之间的闸门,错误文本可直接回喂模型自修复 ── */
const MOCK = new Proxy({ C: {}, fn: (f, a, b) => { f(a); f((a + b) / 2); } }, { get: (t, k) => k in t ? t[k] : () => 0 });
function validateScene(S) {
  const errs = [];
  if (!S || typeof S !== 'object') return ['场景必须是 JSON 对象'];
  if (!Array.isArray(S.view) || S.view.length !== 4 || S.view.some(v => typeof v !== 'number' || !isFinite(v)) || S.view[0] >= S.view[1] || S.view[2] >= S.view[3]) errs.push('view 必须是 [x0,x1,y0,y1] 且 x0<x1、y0<y1');
  const ids = {}, pks = new Set((S.params || []).map(q => q.k));
  (S.pts || []).forEach(d => { if (!d.id) errs.push('每个点必须有 id'); else if (ids[d.id]) errs.push('点 id 重复:' + d.id); ids[d.id] = 1;
    if (!d.free && d.at == null && !(d.x != null && d.y != null)) errs.push('点 ' + d.id + ' 需要 free / at / x+y 之一');
    if (d.drag) { [d.drag.x, d.drag.y, d.drag.ang, d.drag.seg && d.drag.seg[2]].filter(Boolean).forEach(k => { if (!pks.has(k)) errs.push('点 ' + d.id + ' 的 drag 引用了未声明参数 ' + k); }); } });
  (S.params || []).forEach(q => { if (!q.k || typeof q.min !== 'number' || typeof q.max !== 'number' || q.min >= q.max) errs.push('参数 ' + q.k + ' 需要 k 与 min<max'); });
  if (errs.length) return errs;
  try { const sp = makeSpec(S), p = JSON.parse(JSON.stringify(sp.init)); sp.draw(MOCK, p, true); sp.handles(p); } catch (e) { errs.push(e.message); }
  return errs;
}

window.makeSpec = makeSpec; window.validateScene = validateScene; window.compileExpr = compile;
window.registerScenes = SC => Object.keys(SC).forEach(k => { NATIVE[k] = makeSpec(SC[k]); });
})();
