/* ═════════ 原生演示框架 + 8 个演示(Canvas,零依赖) ═════════
   spec = { view:[x0,x1,y0,y1], aspect, init:{状态}, controls:[...], play:{k,min,max,speed},
            handles:(p)=>[{x,y,set(x,y)}], draw(g,p)=>[[标签,值,cls?]...] }              */
(function () {
const NATIVE = {}, LIVE = new Set(), D2R = Math.PI / 180;
const f2 = x => String(+(+x).toFixed(2)).replace('-', '−');
const f1 = x => String(+(+x).toFixed(1)).replace('-', '−');
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const norm180 = d => ((d + 540) % 360) - 180;
const css = n => getComputedStyle(document.documentElement).getPropertyValue(n).trim();

function mount(root, spec) {
  const init = JSON.stringify(spec.init || {});
  let p = JSON.parse(init), W = 0, H = 0, sc = 1, ox = 0, oy = 0, drag = null, raf = 0, last = 0, dir = 1;
  root.innerHTML = '<div class="cv-wrap"><canvas></canvas></div><div class="ctl"><div class="sl"></div><div class="ro"></div><div class="btns"></div></div>';
  const wrap = root.querySelector('.cv-wrap'), cv = root.querySelector('canvas'), ctx = cv.getContext('2d');
  const slBox = root.querySelector('.sl'), roBox = root.querySelector('.ro'), btnBox = root.querySelector('.btns');
  const ins = {};
  (spec.controls || []).forEach(c => {
    const row = document.createElement('div'); row.className = 'sl-row';
    if (c.type === 'check') {
      row.innerHTML = '<label class="chk"><input type="checkbox"> ' + c.label + '</label>';
      ins[c.k] = row.querySelector('input');
      ins[c.k].onchange = () => { p[c.k] = ins[c.k].checked ? 1 : 0; draw(); };
    } else {
      row.innerHTML = '<label>' + c.label + '</label><input type="range" min="' + c.min + '" max="' + c.max + '" step="' + c.step + '"><output></output>';
      const r = row.querySelector('input'); ins[c.k] = r;
      r.oninput = () => { p[c.k] = +r.value; stop(); draw(); };
    }
    slBox.appendChild(row);
  });
  function sync() {
    (spec.controls || []).forEach(c => {
      const el = ins[c.k]; if (c.type === 'check') { el.checked = !!p[c.k]; return; }
      el.value = p[c.k]; el.parentNode.querySelector('output').textContent = f2(p[c.k]) + (c.unit || '');
    });
  }
  const bReset = document.createElement('button'); bReset.className = 'btn ghost'; bReset.textContent = '↺ 重置';
  bReset.onclick = () => { stop(); p = JSON.parse(init); spec.onReset && spec.onReset(p); draw(); }; btnBox.appendChild(bReset);
  (spec.actions || []).forEach(act => {
    const b = document.createElement('button'); b.className = 'btn' + (act.cls ? ' ' + act.cls : ''); b.textContent = act.label;
    b.onclick = () => { stop(); act.run(p, draw); draw(); }; btnBox.appendChild(b);
  });
  let bPlay = null;
  if (spec.play) {
    bPlay = document.createElement('button'); bPlay.className = 'btn'; bPlay.textContent = '▶ 播放';
    bPlay.onclick = () => raf ? stop() : start(); btnBox.appendChild(bPlay);
  }
  function start() {
    last = performance.now(); bPlay.textContent = '⏸ 暂停';
    const step = now => {
      const s = spec.play, dt = Math.min(0.05, (now - last) / 1000); last = now;
      let v = p[s.k] + dir * s.speed * dt;
      if (v >= s.max) { v = s.max; dir = -1; } else if (v <= s.min) { v = s.min; dir = 1; }
      if (s.wrap && p[s.k] + s.speed * dt >= s.max) { v = s.min; dir = 1; }
      p[s.k] = v; draw(); raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
  }
  function stop() { if (raf) cancelAnimationFrame(raf); raf = 0; if (bPlay) bPlay.textContent = '▶ 播放'; }

  function layout() {
    const dpr = window.devicePixelRatio || 1;
    W = wrap.clientWidth || 600; H = Math.round(W * (spec.aspect || 0.62));
    cv.style.height = H + 'px'; cv.width = W * dpr; cv.height = H * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const v = spec.view;
    sc = Math.min(W / (v[1] - v[0]), H / (v[3] - v[2]));
    ox = W / 2 - (v[0] + v[1]) / 2 * sc; oy = H / 2 + (v[2] + v[3]) / 2 * sc;
  }
  const X = x => ox + x * sc, Y = y => oy - y * sc;
  const inv = (px, py) => [(px - ox) / sc, (oy - py) / sc];

  function makeG() {
    const C = { ink: css('--ink'), soft: css('--ink-soft'), faint: css('--ink-faint'), rule: css('--rule'), rule2: css('--rule-2'),
      teal: css('--teal'), ochre: css('--ochre'), blue: '#3B6FA5', paper: css('--card'),
      tealF: 'rgba(14,110,99,.20)', ochreF: 'rgba(180,105,47,.22)', blueF: 'rgba(59,111,165,.20)', grayF: 'rgba(120,130,140,.13)' };
    const g = {
      ctx, C, X, Y, sc,
      path(pts, close) { ctx.beginPath(); pts.forEach((q, i) => i ? ctx.lineTo(X(q[0]), Y(q[1])) : ctx.moveTo(X(q[0]), Y(q[1]))); if (close) ctx.closePath(); },
      stk(o) { ctx.lineWidth = o.w || 2; ctx.strokeStyle = o.c || C.ink; ctx.setLineDash(o.d || []); ctx.lineJoin = 'round'; ctx.lineCap = 'round'; ctx.stroke(); ctx.setLineDash([]); },
      line(a, b, o = {}) { g.path([a, b]); g.stk(o); },
      poly(pts, o = {}) { g.path(pts, 1); if (o.f) { ctx.fillStyle = o.f; ctx.fill(); } if (o.c || !o.f) g.stk(o); },
      circ(c, r, o = {}) { ctx.beginPath(); ctx.arc(X(c[0]), Y(c[1]), r * sc, 0, 7); if (o.f) { ctx.fillStyle = o.f; ctx.fill(); } if (o.c || !o.f) g.stk(o); },
      arc(c, r, a0, a1, o = {}) { /* 数学角(度),逆时针 a0→a1 */
        ctx.beginPath(); if (o.sector) ctx.moveTo(X(c[0]), Y(c[1]));
        ctx.arc(X(c[0]), Y(c[1]), r * sc, -a0 * D2R, -a1 * D2R, true); if (o.sector) ctx.closePath();
        if (o.f) { ctx.fillStyle = o.f; ctx.fill(); } if (o.c || !o.f) g.stk(o); },
      dot(q, o = {}) {
        ctx.beginPath(); ctx.arc(X(q[0]), Y(q[1]), (o.r || 5), 0, 7);
        if (o.hollow) { ctx.fillStyle = C.paper; ctx.fill(); ctx.lineWidth = 2; ctx.strokeStyle = o.c || C.ink; ctx.stroke(); }
        else { ctx.fillStyle = o.c || C.ink; ctx.fill(); ctx.lineWidth = 2; ctx.strokeStyle = C.paper; ctx.stroke(); }
        if (o.l) g.txt(o.l, [q[0], q[1]], { c: o.c || C.ink, dx: o.dx == null ? 9 : o.dx, dy: o.dy == null ? -9 : o.dy, b: 1, s: o.s || 15 });
      },
      txt(s, q, o = {}) { ctx.font = (o.b ? '600 ' : '') + (o.s || 13) + 'px ' + (o.serif ? 'Georgia,"Songti SC",serif' : 'system-ui,"Microsoft YaHei",sans-serif');
        ctx.fillStyle = o.c || C.soft; ctx.textAlign = o.a || 'left'; ctx.textBaseline = 'middle'; ctx.fillText(s, X(q[0]) + (o.dx || 0), Y(q[1]) + (o.dy || 0)); },
      fn(f, x0, x1, o = {}) {
        const n = 240, pts = [], jump = (spec.view[3] - spec.view[2]) * 1.5; let seg = [], prevY = NaN;
        for (let i = 0; i <= n; i++) { const x = x0 + (x1 - x0) * i / n, y = f(x);
          if (isFinite(y) && Math.abs(y) < 60 && (!seg.length || Math.abs(y - prevY) <= jump)) { seg.push([x, y]); prevY = y; }
          else { if (seg.length > 1) pts.push(seg); seg = isFinite(y) && Math.abs(y) < 60 ? [[x, y]] : []; prevY = y; } }
        if (seg.length > 1) pts.push(seg);
        pts.forEach(s => { g.path(s); g.stk(o); });
      },
      grid(o = {}) {
        const v = spec.view, st = o.step || 1;
        for (let x = Math.ceil(v[0] / st) * st; x <= v[1]; x += st) g.line([x, v[2]], [x, v[3]], { c: C.rule, w: 1 });
        for (let y = Math.ceil(v[2] / st) * st; y <= v[3]; y += st) g.line([v[0], y], [v[1], y], { c: C.rule, w: 1 });
      },
      axes(o = {}) {
        const v = spec.view, ax = { c: C.faint, w: 1.6 };
        g.line([v[0], 0], [v[1], 0], ax); g.line([0, v[2]], [0, v[3]], ax);
        g.txt('x', [v[1], 0], { dx: -10, dy: -12, s: 13, c: C.soft }); g.txt('y', [0, v[3]], { dx: 12, dy: 10, s: 13, c: C.soft });
        if (o.ticks !== false) { const st = o.step || 1;
          for (let x = Math.ceil(v[0] / st) * st; x <= v[1] - .3; x += st) if (x) g.txt(f1(x), [x, 0], { a: 'center', dy: 12, s: 11, c: C.faint });
          for (let y = Math.ceil(v[2] / st) * st; y <= v[3] - .3; y += st) if (y) g.txt(f1(y), [0, y], { a: 'right', dx: -6, s: 11, c: C.faint }); }
      },
      rightAngle(V, A, B, s = 0.3) {
        const u = [A[0] - V[0], A[1] - V[1]], w = [B[0] - V[0], B[1] - V[1]], lu = Math.hypot(...u), lw = Math.hypot(...w);
        const a = [u[0] / lu * s, u[1] / lu * s], b = [w[0] / lw * s, w[1] / lw * s];
        g.path([[V[0] + a[0], V[1] + a[1]], [V[0] + a[0] + b[0], V[1] + a[1] + b[1]], [V[0] + b[0], V[1] + b[1]]]); g.stk({ w: 1.6 });
      },
      /* 顶点 V 处 ∠P1 V P2 的小圆弧,返回角度 */
      ang(V, A, B, r, o = {}) {
        const a0 = Math.atan2(A[1] - V[1], A[0] - V[0]) / D2R, a1 = Math.atan2(B[1] - V[1], B[0] - V[0]) / D2R, d = norm180(a1 - a0);
        const s = d > 0 ? a0 : a1, sp = Math.abs(d);
        g.arc(V, r, s, s + sp, { sector: 1, f: o.f, c: o.c, w: 1.8 }); return sp;
      },
    };
    return g;
  }
  let handles = [];
  function draw() {
    if (!W) return;
    ctx.clearRect(0, 0, W, H);
    const g = makeG();
    const ro = spec.draw(g, p) || [];
    handles = spec.handles ? spec.handles(p) : [];
    handles.forEach(h => { ctx.beginPath(); ctx.arc(X(h.x), Y(h.y), 13, 0, 7); ctx.strokeStyle = g.C.ochre; ctx.globalAlpha = .45; ctx.lineWidth = 2; ctx.setLineDash([3, 3]); ctx.stroke(); ctx.setLineDash([]); ctx.globalAlpha = 1; });
    roBox.innerHTML = ro.map(r => '<div class="ro-i ' + (r[2] || '') + '"><span>' + r[0] + '</span><b>' + r[1] + '</b></div>').join('');
    sync();
  }
  const pick = e => { const r = cv.getBoundingClientRect(), mx = e.clientX - r.left, my = e.clientY - r.top;
    let best = null, bd = 22; handles.forEach(h => { const d = Math.hypot(X(h.x) - mx, Y(h.y) - my); if (d < bd) { bd = d; best = h; } }); return [best, mx, my]; };
  cv.addEventListener('pointerdown', e => { const [h] = pick(e); if (h) { drag = h; stop(); cv.setPointerCapture(e.pointerId); e.preventDefault(); } });
  cv.addEventListener('pointermove', e => {
    if (drag) { const r = cv.getBoundingClientRect(), q = inv(e.clientX - r.left, e.clientY - r.top); drag.set(q[0], q[1]); draw(); }
    else cv.style.cursor = pick(e)[0] ? 'grab' : 'default'; });
  const up = () => { drag = null; }; cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
  cv.style.touchAction = 'none';
  const ro = new ResizeObserver(() => { layout(); draw(); }); ro.observe(wrap);
  const redraw = () => draw(); LIVE.add(redraw);
  layout(); draw();
  return { destroy() { stop(); ro.disconnect(); LIVE.delete(redraw); } };
}
window.NATIVE = NATIVE; window.mountSpec = mount; window.mountNative = mountNative; window.redrawNative = () => LIVE.forEach(f => f());
function mountNative(key, root) { return mount(root, NATIVE[key]); }

/* ─────────── 1. 绝对值 = 距离 (第2章 有理数 · 演示0) ─────────── */
NATIVE['1-0'] = {
  view: [-6.5, 6.5, -2.4, 6.2], aspect: 0.66, init: { x: 1.5, a: 2 },
  controls: [{ k: 'x', label: 'P 的位置 x', min: -5.5, max: 5.5, step: .1 }, { k: 'a', label: '定点 a', min: -4, max: 4, step: .5 }],
  play: { k: 'x', min: -5.5, max: 5.5, speed: 2.2 },
  handles: p => [{ x: p.x, y: 0, set: x => p.x = clamp(Math.round(x * 10) / 10, -5.5, 5.5) }],
  draw(g, p) {
    const C = g.C; g.grid(); g.axes({ ticks: false });
    for (let i = -6; i <= 6; i++) if (i) g.txt(i, [i, 0], { a: 'center', dy: 13, s: 11, c: C.faint });
    g.fn(x => Math.abs(x), -6.5, 6.5, { c: C.teal, w: 2.6 }); g.fn(x => Math.abs(x - p.a), -6.5, 6.5, { c: C.ochre, w: 2.6 });
    g.txt('y=|x|', [5.3, 5.5], { c: C.teal, b: 1, s: 14 }); g.txt('y=|x−a|', [-6.3, Math.abs(-6.3 - p.a) + .3], { c: C.ochre, b: 1, s: 14 });
    const ax = Math.abs(p.x), ap = Math.abs(p.x - p.a);
    g.line([p.x, 0], [p.x, ax], { c: C.teal, d: [4, 4], w: 1.5 }); g.line([p.x, 0], [p.x, ap], { c: C.ochre, d: [4, 4], w: 1.5 });
    g.dot([p.x, ax], { c: C.teal, r: 4.5 }); g.dot([p.x, ap], { c: C.ochre, r: 4.5 });
    g.line([0, -.75], [p.x, -.75], { c: C.teal, w: 5 }); g.txt('|x| = ' + f1(ax), [p.x / 2, -.75], { c: C.teal, a: 'center', dy: 16, b: 1 });
    g.line([p.a, -1.5], [p.x, -1.5], { c: C.ochre, w: 5 }); g.txt('|x−a| = ' + f1(ap), [(p.x + p.a) / 2, -1.5], { c: C.ochre, a: 'center', dy: 16, b: 1 });
    g.dot([p.a, 0], { c: C.ochre, hollow: 1, r: 5, l: 'a', dy: 14, dx: 0 }); g.dot([p.x, 0], { c: C.ink, r: 7, l: 'P', dy: 18, dx: 0 });
    return [['x', f1(p.x)], ['|x|(到原点)', f1(ax), ''], ['|x−a|(到 a)', f1(ap), ap < .06 ? 'ok' : ''], ap < .06 ? ['提示', 'x = a 时距离为 0', 'ok'] : ['几何意义', '|x−a| = P 到 a 的距离']];
  },
};

/* ─────────── 2. 勾股定理 (八上第3章 · 演示0) ─────────── */
NATIVE['12-0'] = {
  view: [-6.4, 6.4, -3.7, 5.6], aspect: 0.68, init: { t: 62 },
  controls: [{ k: 't', label: 'C 在圆上的位置', min: 8, max: 172, step: 1, unit: '°' }],
  play: { k: 't', min: 8, max: 172, speed: 38 },
  handles: p => [{ x: 1.5 * Math.cos(p.t * D2R), y: 1.5 * Math.sin(p.t * D2R), set: (x, y) => p.t = clamp(Math.round(Math.atan2(y, x) / D2R), 8, 172) }],
  draw(g, p) {
    const C = g.C, A = [-1.5, 0], B = [1.5, 0], Cc = [1.5 * Math.cos(p.t * D2R), 1.5 * Math.sin(p.t * D2R)];
    const sq = (U, V, W, f, c) => { const dx = V[0] - U[0], dy = V[1] - U[1]; let n = [-dy, dx];
      const m = [(U[0] + V[0]) / 2, (U[1] + V[1]) / 2]; if (n[0] * (W[0] - m[0]) + n[1] * (W[1] - m[1]) > 0) n = [dy, -dx];
      const q = [U, V, [V[0] + n[0], V[1] + n[1]], [U[0] + n[0], U[1] + n[1]]]; g.poly(q, { f, c, w: 1.6 });
      return [(q[0][0] + q[2][0]) / 2, (q[0][1] + q[2][1]) / 2]; };
    const a = Math.hypot(B[0] - Cc[0], B[1] - Cc[1]), b = Math.hypot(A[0] - Cc[0], A[1] - Cc[1]), c = 3;
    g.circ([0, 0], 1.5, { c: C.rule2, d: [5, 5], w: 1.4 });
    const ca = sq(B, Cc, A, C.tealF, C.teal), cb = sq(Cc, A, B, C.ochreF, C.ochre), cc = sq(A, B, Cc, C.blueF, C.blue);
    g.txt('a² = ' + f2(a * a), ca, { a: 'center', c: C.teal, b: 1, s: 15 }); g.txt('b² = ' + f2(b * b), cb, { a: 'center', c: C.ochre, b: 1, s: 15 }); g.txt('c² = 9', cc, { a: 'center', c: C.blue, b: 1, s: 15 });
    g.poly([A, B, Cc], { f: 'rgba(255,255,255,.55)', c: C.ink, w: 2.2 }); g.rightAngle(Cc, A, B, .3);
    g.dot(A, { l: 'A', dx: -14, dy: 14 }); g.dot(B, { l: 'B', dx: 14, dy: 14 }); g.dot(Cc, { c: C.ochre, r: 7, l: 'C', dy: -14, dx: 0 });
    const ok = Math.abs(a * a + b * b - 9) < 1e-6;
    return [['a(BC)', f2(a)], ['b(CA)', f2(b)], ['c(AB)', '3'], ['a² + b²', f2(a * a + b * b), 'ok'], ['c²', '9', 'ok'], ['等式', ok ? '恒成立 ✓' : '', 'ok']];
  },
};

/* ─────────── 3. 圆周角定理 (九上第2章 · 演示0) ─────────── */
NATIVE['24-0'] = {
  view: [-3.5, 3.5, -3.0, 3.0], aspect: 0.86, init: { m: 100, t: 45, show: 1 },
  controls: [{ k: 'm', label: '弧 AB 的度数', min: 30, max: 200, step: 1, unit: '°' }, { k: 't', label: 'P 在优弧上的位置', min: 0, max: 100, step: 1, unit: '%' }, { type: 'check', k: 'show', label: '显示圆心角 ∠AOB' }],
  play: { k: 't', min: 0, max: 100, speed: 28 },
  handles: p => { const q = pP(p); return [{ x: q[0], y: q[1], set: (x, y) => { const a1 = -90 + p.m / 2, rel = ((Math.atan2(y, x) / D2R - a1) % 360 + 360) % 360; p.t = clamp(Math.round((rel - 5) / (350 - p.m) * 100), 0, 100); } }]; },
  draw(g, p) {
    const C = g.C, R = 2.2, a0 = -90 - p.m / 2, a1 = -90 + p.m / 2, pol = a => [R * Math.cos(a * D2R), R * Math.sin(a * D2R)];
    const A = pol(a0), B = pol(a1), P = pP(p), O = [0, 0];
    g.circ(O, R, { c: C.ink, w: 2, f: 'rgba(14,110,99,.04)' });
    g.arc(O, R, a0, a1, { c: C.teal, w: 5 });
    g.line(A, B, { c: C.faint, w: 1.6, d: [5, 4] });
    g.line(P, A, { c: C.ochre, w: 2.4 }); g.line(P, B, { c: C.ochre, w: 2.4 });
    const apb = g.ang(P, A, B, .55, { f: 'rgba(180,105,47,.28)', c: C.ochre });
    let aob = p.m;
    if (p.show) { g.line(O, A, { c: C.teal, w: 2 }); g.line(O, B, { c: C.teal, w: 2 }); g.ang(O, A, B, .5, { f: 'rgba(14,110,99,.28)', c: C.teal });
      g.txt(f1(p.m) + '°', [0, -.95], { c: C.teal, b: 1, a: 'center', s: 14 }); g.dot(O, { r: 3.5, l: 'O', dx: 10, dy: -8 }); }
    g.txt(f1(apb) + '°', [P[0], P[1] - .95], { c: C.ochre, b: 1, a: 'center', s: 14, dx: 0 });
    g.dot(A, { l: 'A', dx: -14, dy: 12 }); g.dot(B, { l: 'B', dx: 14, dy: 12 }); g.dot(P, { c: C.ochre, r: 7, l: 'P', dy: -14, dx: 0 });
    return [['∠APB(圆周角)', f1(apb) + '°', 'ok'], ['∠AOB(圆心角)', f1(aob) + '°'], ['圆心角 ÷ 圆周角', f2(aob / apb), 'ok'], ['结论', '同弧所对圆周角 = 圆心角的一半']];
  },
};
function pP(p) { const a = -90 + p.m / 2 + 5 + p.t / 100 * (350 - p.m); return [2.2 * Math.cos(a * D2R), 2.2 * Math.sin(a * D2R)]; }

/* ─────────── 4. 二次函数三参数 (九下第5章 · 演示0) ─────────── */
NATIVE['27-0'] = {
  view: [-8, 8, -6, 7], aspect: 0.82, init: { a: 1, b: -2, c: -3 },
  controls: [{ k: 'a', label: 'a(开口与宽窄)', min: -3, max: 3, step: .1 }, { k: 'b', label: 'b(对称轴位置)', min: -6, max: 6, step: .1 }, { k: 'c', label: 'c(y 轴截距)', min: -5, max: 5, step: .1 }],
  play: { k: 'a', min: -3, max: 3, speed: 1.1 },
  draw(g, p) {
    const C = g.C, a = Math.abs(p.a) < .05 ? 0 : p.a, { b, c } = p; g.grid(); g.axes();
    const F = x => a * x * x + b * x + c; g.fn(F, -8, 8, { c: C.teal, w: 3 });
    g.dot([0, c], { c: C.ochre, r: 5, l: '(0,' + f1(c) + ')', dx: 12, dy: -10, s: 12 });
    if (!a) return [['a ≈ 0', '退化为一次函数 y=' + f1(b) + 'x+' + f1(c)]];
    const h = -b / (2 * a), k = F(h), D = b * b - 4 * a * c;
    g.line([h, -6], [h, 7], { c: C.ochre, d: [6, 5], w: 1.6 }); g.dot([h, k], { c: C.ink, r: 6, l: '顶点', dy: a > 0 ? 18 : -16, dx: 10, s: 12 });
    if (D >= 0) { const r1 = (-b - Math.sqrt(D)) / (2 * a), r2 = (-b + Math.sqrt(D)) / (2 * a); g.dot([r1, 0], { c: C.blue, r: 5 }); g.dot([r2, 0], { c: C.blue, r: 5 }); }
    const ro = [['开口', a > 0 ? '向上' : '向下'], ['顶点', '(' + f2(h) + ', ' + f2(k) + ')'], ['对称轴', 'x = ' + f2(h)], ['Δ = b²−4ac', f2(D), D > 0 ? 'ok' : '']];
    ro.push(['与 x 轴', D > 1e-9 ? '2 个交点 x=' + f2((-b - Math.sqrt(D)) / (2 * a)) + ', ' + f2((-b + Math.sqrt(D)) / (2 * a)) : Math.abs(D) <= 1e-9 ? '1 个交点' : '无交点']); return ro;
  },
};

/* ─────────── 5. 一次函数 k 与 b (八上第6章 · 演示0) ─────────── */
NATIVE['15-0'] = {
  view: [-6, 6, -5, 5], aspect: 0.8, init: { k: 1, b: 1 },
  controls: [{ k: 'k', label: 'k(斜率)', min: -3, max: 3, step: .1 }, { k: 'b', label: 'b(y 轴截距)', min: -4, max: 4, step: .1 }],
  play: { k: 'k', min: -3, max: 3, speed: 1.3 },
  handles: p => [{ x: 0, y: p.b, set: (x, y) => p.b = clamp(Math.round(y * 10) / 10, -4, 4) }, { x: 1, y: p.b + p.k, set: (x, y) => p.k = clamp(Math.round((y - p.b) * 10) / 10, -3, 3) }],
  draw(g, p) {
    const C = g.C, { k, b } = p; g.grid(); g.axes();
    g.fn(x => k * x + b, -6, 6, { c: C.teal, w: 3 });
    g.poly([[0, b], [1, b], [1, b + k]], { f: C.ochreF, c: C.ochre, w: 1.8 });
    g.txt('1', [.5, b], { a: 'center', dy: b < 0 ? -12 : 12, c: C.ochre, b: 1 }); g.txt('k=' + f1(k), [1, b + k / 2], { dx: 10, c: C.ochre, b: 1 });
    g.dot([0, b], { c: C.ochre, r: 6, l: '(0,' + f1(b) + ')', dx: -10, dy: -12, s: 12 }); g.dot([1, b + k], { c: C.ochre, r: 5 });
    let xi = null; if (Math.abs(k) > .05) { xi = -b / k; if (Math.abs(xi) < 6) g.dot([xi, 0], { c: C.blue, r: 5, l: f1(xi), dy: 14, dx: 0, s: 12 }); }
    const q = Math.abs(k) < .05 ? (b > 0 ? 'Ⅰ Ⅱ' : b < 0 ? 'Ⅲ Ⅳ' : 'x 轴') : k > 0 ? (b > 0 ? 'Ⅰ Ⅱ Ⅲ' : b < 0 ? 'Ⅰ Ⅲ Ⅳ' : 'Ⅰ Ⅲ') : (b > 0 ? 'Ⅰ Ⅱ Ⅳ' : b < 0 ? 'Ⅱ Ⅲ Ⅳ' : 'Ⅱ Ⅳ');
    return [['解析式', 'y = ' + f1(k) + 'x ' + (b < 0 ? '−' : '+') + ' ' + f1(Math.abs(b))], ['增减性', Math.abs(k) < .05 ? '常函数' : k > 0 ? 'y 随 x 增大而增大' : 'y 随 x 增大而减小'], ['y 轴截距', f1(b)], ['x 轴截距', xi == null ? '无' : f2(xi)], ['经过象限', q, 'ok']];
  },
};

/* ─────────── 6. sin · cos · tan (九下第7章 · 演示0) ─────────── */
NATIVE['29-0'] = {
  view: [-1.7, 6.5, -1.85, 1.85], aspect: 0.46, init: { th: 40 },
  controls: [{ k: 'th', label: '角 θ', min: 0, max: 360, step: 1, unit: '°' }],
  play: { k: 'th', min: 0, max: 360, speed: 50, wrap: 1 },
  handles: p => [{ x: Math.cos(p.th * D2R), y: Math.sin(p.th * D2R), set: (x, y) => p.th = Math.round(((Math.atan2(y, x) / D2R) + 360) % 360) }],
  draw(g, p) {
    const C = g.C, t = p.th * D2R, c = Math.cos(t), s = Math.sin(t), tn = Math.tan(t), x0 = 2.2, xw = th => x0 + th / 90;
    g.line([-1.7, 0], [1.7, 0], { c: C.rule2, w: 1.4 }); g.line([0, -1.7], [0, 1.7], { c: C.rule2, w: 1.4 });
    g.circ([0, 0], 1, { c: C.ink, w: 2, f: 'rgba(14,110,99,.04)' });
    g.line([1, -1.8], [1, 1.8], { c: C.blue, w: 1.2, d: [4, 4] });
    g.line([0, 0], [c, s], { c: C.ink, w: 2.2 }); g.arc([0, 0], .28, 0, p.th, { c: C.ink, w: 1.6 });
    g.line([c, 0], [c, s], { c: C.ochre, w: 3.6 }); g.line([0, 0], [c, 0], { c: C.teal, w: 3.6 });
    if (Math.abs(tn) < 1.8 && Math.abs(c) > 1e-3) { g.line([1, 0], [1, tn], { c: C.blue, w: 3.6 }); g.line([0, 0], [1, tn], { c: C.blue, w: 1.4, d: [3, 4] }); g.dot([1, tn], { c: C.blue, r: 4.5 }); }
    g.dot([c, s], { c: C.ink, r: 7 });
    g.line([x0, 0], [x0 + 4.2, 0], { c: C.rule2, w: 1.4 });
    for (let d = 0; d <= 360; d += 90) { g.line([xw(d), -.05], [xw(d), .05], { c: C.faint, w: 1.2 }); g.txt(d + '°', [xw(d), 0], { a: 'center', dy: 15, s: 10, c: C.faint }); }
    wave(g, th => Math.sin(th * D2R), xw, C.ochre); wave(g, th => Math.cos(th * D2R), xw, C.teal);
    g.line([c, s], [xw(p.th), s], { c: C.ochre, w: 1.2, d: [3, 4] });
    g.dot([xw(p.th), s], { c: C.ochre, r: 5 }); g.dot([xw(p.th), c], { c: C.teal, r: 5 });
    g.txt('sin', [xw(300), 1.1], { c: C.ochre, b: 1, s: 14 }); g.txt('cos', [xw(30), 1.1], { c: C.teal, b: 1, s: 14 });
    const tv = Math.abs(c) < 1e-3 ? '不存在' : f2(tn);
    return [['θ', p.th + '°'], ['sin θ(竖线)', f2(s), ''], ['cos θ(横线)', f2(c), ''], ['tan θ(蓝线)', tv, 'ok'], ['恒等式', 'sin²+cos² = ' + f2(s * s + c * c), 'ok']];
  },
};
function wave(g, f, xw, col) { const pts = []; for (let d = 0; d <= 360; d += 3) pts.push([xw(d), f(d)]); g.path(pts); g.stk({ c: col, w: 2.4 }); }

/* ─────────── 7. 三角形内角和 180° (七下第6章 · 演示0) ─────────── */
NATIVE['5-0'] = {
  view: [-5.2, 5.2, -3.5, 5.2], aspect: 0.84, init: { ax: -3, ay: .3, bx: 3, by: .6, cx: -.6, cy: 3.9, t: 0 },
  controls: [{ k: 't', label: '拼合进度', min: 0, max: 1, step: .01 }],
  play: { k: 't', min: 0, max: 1, speed: .35 },
  handles: p => [['a', 'A'], ['b', 'B'], ['c', 'C']].map(([k]) => ({ x: p[k + 'x'], y: p[k + 'y'], set: (x, y) => { p[k + 'x'] = clamp(x, -5, 5); p[k + 'y'] = clamp(y, -1, 5); } })),
  draw(g, p) {
    const C = g.C, P = { A: [p.ax, p.ay], B: [p.bx, p.by], C: [p.cx, p.cy] }, cr = (P.B[0] - P.A[0]) * (P.C[1] - P.A[1]) - (P.B[1] - P.A[1]) * (P.C[0] - P.A[0]);
    const ord = cr >= 0 ? ['A', 'B', 'C'] : ['A', 'C', 'B'], col = { A: [C.teal, C.tealF], B: [C.ochre, C.ochreF], C: [C.blue, C.blueF] };
    const ez = p.t * p.t * (3 - 2 * p.t), D = [0, -2.5], ws = {}; let acc = 0;
    g.line([-3.8, D[1]], [3.8, D[1]], { c: C.faint, w: 1.6 }); g.dot(D, { r: 3.5 });
    g.poly([P.A, P.B, P.C], { f: 'rgba(120,130,140,.06)', c: C.ink, w: 2.2 });
    const deg = a => a / D2R, res = [];
    const info = {}; ord.forEach((n, i) => { const nx = P[ord[(i + 1) % 3]], pv = P[ord[(i + 2) % 3]], V = P[n];
      const s0 = deg(Math.atan2(nx[1] - V[1], nx[0] - V[0])), e0 = deg(Math.atan2(pv[1] - V[1], pv[0] - V[0])); info[n] = { s0, ang: ((e0 - s0) % 360 + 360) % 360 }; });
    ['A', 'B', 'C'].forEach(n => { const V = P[n], f = info[n], s1 = acc; acc += f.ang;
      const cen = [V[0] + (D[0] - V[0]) * ez, V[1] + (D[1] - V[1]) * ez], st = f.s0 + norm180(s1 - f.s0) * ez;
      g.arc(cen, .85, st, st + f.ang, { sector: 1, f: col[n][1], c: col[n][0], w: 2 });
      if (ez < .02) g.txt(f1(f.ang) + '°', [V[0] + (cen[0] - V[0]), V[1]], { c: col[n][0], b: 1, dx: n === 'B' ? 16 : n === 'A' ? -16 : 0, dy: n === 'C' ? -26 : 20, a: 'center', s: 13 });
      g.dot(V, { c: col[n][0], r: 6, l: n, dx: n === 'A' ? -14 : n === 'B' ? 14 : 0, dy: n === 'C' ? -14 : 14 }); });
    const sum = info.A.ang + info.B.ang + info.C.ang;
    if (ez > .98) g.txt('∠A+∠B+∠C = 180°(平角)', [0, D[1] - .55], { a: 'center', c: C.ink, b: 1, s: 15 });
    return [['∠A', f1(info.A.ang) + '°'], ['∠B', f1(info.B.ang) + '°'], ['∠C', f1(info.C.ang) + '°'], ['内角和', f1(sum) + '°', 'ok'], ['操作', '拖动顶点改变形状,再拖「拼合进度」']];
  },
};

/* ─────────── 8. 将军饮马最值 (八上第2章 · 演示2) ─────────── */
NATIVE['11-2'] = {
  view: [-7, 7, -4.8, 5.6], aspect: 0.75, init: { ax: -4, ay: 3, bx: 3.5, by: 2, px: -1.5, show: 1 },
  controls: [{ k: 'px', label: 'P 在直线 l 上的位置', min: -6.5, max: 6.5, step: .05 }, { type: 'check', k: 'show', label: '显示对称点 B′ 与最短路径' }],
  play: { k: 'px', min: -6.5, max: 6.5, speed: 3 },
  handles: p => [{ x: p.px, y: 0, set: x => p.px = clamp(x, -6.5, 6.5) }, { x: p.ax, y: p.ay, set: (x, y) => { p.ax = clamp(x, -6.5, 6.5); p.ay = clamp(y, .4, 5); } }, { x: p.bx, y: p.by, set: (x, y) => { p.bx = clamp(x, -6.5, 6.5); p.by = clamp(y, .4, 5); } }],
  draw(g, p) {
    const C = g.C, A = [p.ax, p.ay], B = [p.bx, p.by], Bp = [p.bx, -p.by], P = [p.px, 0], d = (u, v) => Math.hypot(u[0] - v[0], u[1] - v[1]);
    const xs = p.ax + (p.bx - p.ax) * p.ay / (p.ay + p.by), S = [xs, 0];
    g.line([-7, 0], [7, 0], { c: C.ink, w: 2.4 }); g.txt('l', [6.6, 0], { dy: -14, b: 1, s: 16, c: C.ink, serif: 1 });
    g.poly([[-7, 0], [7, 0], [7, -4.8], [-7, -4.8]], { f: 'rgba(120,130,140,.05)' });
    if (p.show) { g.line(B, Bp, { c: C.faint, d: [4, 4], w: 1.3 }); g.line(P, Bp, { c: C.ochre, d: [5, 4], w: 1.8 }); g.line(A, Bp, { c: C.blue, w: 2, d: [2, 3] });
      g.dot(Bp, { c: C.ochre, hollow: 1, r: 6, l: 'B′', dx: 14, dy: 12 }); g.circ(S, .2, { c: C.teal, w: 2.2 }); g.txt('最小点', S, { a: 'center', dy: 28, c: C.teal, b: 1, s: 12 }); }
    g.line(P, A, { c: C.teal, w: 3 }); g.line(P, B, { c: C.ochre, w: 3 });
    g.dot(A, { c: C.teal, r: 6.5, l: 'A', dx: -13, dy: -10 }); g.dot(B, { c: C.ochre, r: 6.5, l: 'B', dx: 13, dy: -10 }); g.dot(P, { c: C.ink, r: 7, l: 'P', dy: -15, dx: 0 });
    const pa = d(P, A), pb = d(P, B), mn = d(A, Bp), ok = Math.abs(pa + pb - mn) < .05;
    return [['PA', f2(pa)], ['PB', f2(pb)], ['PA + PB', f2(pa + pb), ok ? 'ok' : ''], ['最小值 AB′', f2(mn), 'ok'], ['多出的路程', f2(pa + pb - mn)], ok ? ['状态', 'P 已落在 AB′ 上 ✓', 'ok'] : ['提示', '拖动 P 逼近 AB′ 与 l 的交点']];
  },
};

/* ─────────── 9. 频率估计概率:随机试验模拟 (八下第8章 · 演示0) ─────────── */
function runTrials(p, count) {
  for (let i = 0; i < count; i++) {
    p.total++;
    if (Math.random() < p.p) p.hits++;
    if (p.hist.length < 160 || p.total % Math.ceil(p.total / 120) === 0 || i === count - 1) p.hist.push([p.total, p.hits / p.total]);
  }
  if (p.hist.length > 180) p.hist = p.hist.filter((_, i) => i % 2 === 0 || i === p.hist.length - 1);
}
NATIVE['18-0'] = {
  view: [0, 10, 0, 6.2], aspect: 0.62, init: { p: 0.5, lastP: 0.5, total: 0, hits: 0, hist: [] },
  controls: [{ k: 'p', label: '理论概率 p', min: 0.1, max: 0.9, step: 0.05 }],
  actions: [{ label: '试验 +1 次', run: p => runTrials(p, 1) }, { label: '试验 +10 次', run: p => runTrials(p, 10) }, { label: '试验 +100 次', run: p => runTrials(p, 100) }],
  draw(g, p) {
    if (Math.abs(p.p - p.lastP) > 1e-6) { p.total = 0; p.hits = 0; p.hist = []; p.lastP = p.p; }
    const C = g.C, oc = [1.6, 3.2], R = 1.35, deg = p.p * 360;
    g.circ(oc, R, { f: C.grayF, c: C.rule2, w: 1.8 });
    g.arc(oc, R, 90 - deg, 90, { sector: 1, f: C.tealF, c: C.teal, w: 2 });
    g.txt('目标事件', [1.6, 1.35], { a: 'center', c: C.teal, b: 1, s: 13 });
    g.txt('p = ' + f2(p.p), [1.6, 4.95], { a: 'center', c: C.ink, b: 1, s: 14 });
    const x0 = 3.8, x1 = 9.6, y0 = 0.9, y1 = 5.5, gy = v => y0 + v * (y1 - y0);
    g.line([x0, y0], [x1, y0], { c: C.faint, w: 1.6 }); g.line([x0, y0], [x0, y1], { c: C.faint, w: 1.6 });
    [0, 0.25, 0.5, 0.75, 1].forEach(v => {
      g.line([x0, gy(v)], [x1, gy(v)], { c: C.rule, w: 1 });
      g.txt(f2(v), [x0 - .12, gy(v)], { a: 'right', s: 11, c: C.faint });
    });
    g.line([x0, gy(p.p)], [x1, gy(p.p)], { c: C.teal, d: [5, 4], w: 2 });
    g.txt('理论 ' + f2(p.p), [x1 - .1, gy(p.p) + .22], { a: 'right', c: C.teal, b: 1, s: 12 });
    if (p.hist.length) {
      const mx = Math.max(20, p.total), pts = p.hist.map(([n, f]) => [x0 + n / mx * (x1 - x0), gy(f)]);
      if (pts.length > 1) { g.path(pts); g.stk({ c: C.ochre, w: 2.4 }); }
      g.dot(pts[pts.length - 1], { c: C.ochre, r: 5 });
    } else g.txt('点击下方按钮开始模拟试验', [(x0 + x1) / 2, (y0 + y1) / 2], { a: 'center', c: C.faint, s: 14 });
    g.txt('试验次数 (n = ' + p.total + ')', [(x0 + x1) / 2, 0.35], { a: 'center', c: C.soft, s: 12 });
    const freq = p.total ? p.hits / p.total : NaN, diff = p.total ? Math.abs(freq - p.p) : NaN;
    return [['理论概率 p', f2(p.p)], ['总试验次数', String(p.total)], ['命中次数', String(p.hits)],
      ['当前频率', p.total ? f2(freq) : '—', p.total >= 30 && diff < 0.03 ? 'ok' : ''],
      ['偏差 |频率−p|', p.total ? f2(diff) : '—', p.total >= 30 && diff < 0.03 ? 'ok' : '']];
  },
};

/* ─────────── 10. 用样本估计总体:随机抽样模拟 (九下第8章 · 演示0) ─────────── */
function drawSampleN(n) {
  const a = Array.from({ length: 100 }, (_, i) => i);
  for (let i = 0; i < n; i++) { const j = i + Math.floor(Math.random() * (100 - i)); const t = a[i]; a[i] = a[j]; a[j] = t; }
  return a.slice(0, n);
}
const isTargetIdx = (idx, pct) => ((idx * 37 + 13) % 100) < pct;
NATIVE['30-0'] = {
  view: [0, 12, 0, 6.6], aspect: 0.56, init: { pct: 35, n: 20, sample: [], avg: null },
  controls: [{ k: 'pct', label: '总体真实占比', min: 10, max: 90, step: 5, unit: '%' }, { k: 'n', label: '样本容量 n', min: 10, max: 60, step: 5 }],
  actions: [
    { label: '随机抽样', run: p => { p.sample = drawSampleN(p.n); p.avg = null; } },
    { label: '连抽 5 次取平均', run: p => {
      let sum = 0;
      for (let k = 0; k < 5; k++) { const s = drawSampleN(p.n); p.sample = s; sum += s.filter(i => isTargetIdx(i, p.pct)).length / p.n * 100; }
      p.avg = sum / 5;
    } },
  ],
  draw(g, p) {
    if (!p.sample.length || p.sample.length !== p.n) { p.sample = drawSampleN(p.n); p.avg = null; }
    const C = g.C, picked = new Set(p.sample), gx0 = 0.6, gy0 = 0.9, cw = 0.52;
    for (let i = 0; i < 100; i++) {
      const r = 9 - Math.floor(i / 10), c = i % 10, x = gx0 + c * cw, y = gy0 + r * cw, tg = isTargetIdx(i, p.pct), pk = picked.has(i);
      g.poly([[x + .04, y + .04], [x + cw - .04, y + .04], [x + cw - .04, y + cw - .04], [x + .04, y + cw - .04]],
        { f: tg ? C.tealF : C.grayF, c: pk ? C.ochre : C.rule, w: pk ? 2.4 : 1 });
    }
    g.txt('总体 100 个体(青绿=目标，橙框=抽中)', [gx0 + 5 * cw, 0.42], { a: 'center', c: C.soft, s: 12 });
    const hits = p.sample.filter(i => isTargetIdx(i, p.pct)).length, est = hits / p.n * 100;
    const bx = 7.0, bw = 1.4, by = 1.1, bh = 4.6;
    g.line([bx - .3, by], [bx + 4.4, by], { c: C.faint, w: 1.6 });
    const h1 = by + p.pct / 100 * bh, h2 = by + est / 100 * bh;
    g.poly([[bx + .3, by], [bx + .3 + bw, by], [bx + .3 + bw, h1], [bx + .3, h1]], { f: C.tealF, c: C.teal, w: 2 });
    g.poly([[bx + 2.3, by], [bx + 2.3 + bw, by], [bx + 2.3 + bw, h2], [bx + 2.3, h2]], { f: C.ochreF, c: C.ochre, w: 2 });
    g.txt(f1(p.pct) + '%', [bx + .3 + bw / 2, h1 + .25], { a: 'center', c: C.teal, b: 1, s: 14 });
    g.txt(f1(est) + '%', [bx + 2.3 + bw / 2, h2 + .25], { a: 'center', c: C.ochre, b: 1, s: 14 });
    g.txt('总体真实', [bx + .3 + bw / 2, by - .32], { a: 'center', c: C.soft, s: 12 });
    g.txt('样本估计', [bx + 2.3 + bw / 2, by - .32], { a: 'center', c: C.soft, s: 12 });
    const err = Math.abs(est - p.pct), ro = [['总体真实占比', f1(p.pct) + '%'], ['样本容量 n', String(p.n)], ['样本目标数', hits + ' / ' + p.n],
      ['样本估计占比', f1(est) + '%', err <= 5 ? 'ok' : ''], ['单次误差', f1(err) + '%', err <= 5 ? 'ok' : '']];
    if (p.avg != null) ro.push(['5 次抽样均值', f1(p.avg) + '%(误差 ' + f1(Math.abs(p.avg - p.pct)) + '%)', Math.abs(p.avg - p.pct) <= 5 ? 'ok' : '']);
    return ro;
  },
};
})();
