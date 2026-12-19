/* ═════════ 原生 SVG 知识图谱画布与溯源面板 ═════════ */
(function () {
const REL_META = {
  PREREQ: { label: '先修', color: 'var(--kg-e-prereq)', dash: '' },
  DEPENDS: { label: '依赖', color: 'var(--kg-e-depends)', dash: '' },
  APPLIES: { label: '应用', color: 'var(--kg-e-applies)', dash: '5 3' },
  CONTRASTS: { label: '对比', color: 'var(--kg-e-contrast)', dash: '3 3' },
  ANALOGOUS: { label: '迁移', color: 'var(--kg-e-analog)', dash: '6 3' },
  TESTS_PRIMARY: { label: '主考', color: 'var(--kg-e-test)', dash: '' },
  TESTS_RELATED: { label: '关联考', color: 'var(--kg-e-rel)', dash: '4 3' },
  TESTS_CONCEPT: { label: '考概念', color: 'var(--kg-e-test)', dash: '3 2' },
  BRIDGE: { label: '跨章关联', color: 'var(--kg-e-contrast)', dash: '4 3' },
  CUSTOM: { label: '自定义', color: 'var(--kg-e-custom)', dash: '5 2' },
};
const STRAND_CFG = {
  '数与代数': { color: 'var(--kg-s-alg)', tint: 'var(--kg-s-alg-bg)', row: 0 },
  '图形与几何': { color: 'var(--kg-s-geo)', tint: 'var(--kg-s-geo-bg)', row: 1 },
  '统计与概率': { color: 'var(--kg-s-stat)', tint: 'var(--kg-s-stat-bg)', row: 2 },
};
const SEMESTERS = ['七年级上册', '七年级下册', '八年级上册', '八年级下册', '九年级上册', '九年级下册'];

const shortName = name => {
  let s = String(name || '').replace(/^第\d+章\s*/, '');
  if (s.includes('——')) s = s.split('——').pop();
  s = s.replace(/（.*?）|\(.*?\)/g, m => m.length <= 5 ? m : '');
  return s.trim().slice(0, 14);
};

let kgState = {
  mode: 'global', // 'global' | 'focus'
  selectedId: '', // 初始不预设聚焦节点，全图 31 章 100% 高对比全彩呈现
  edgeFilter: 'all', // 'all' | 'PREREQ' | 'CONCEPT'
  kw: '',
  tx: 0, ty: 0, scale: 0.72, autoFit: true, userMoved: false,
  inspOpen: false, // 位置1：默认收起详情抽屉，给中间图谱最大空间
};

function computeStats(g) {
  const chStats = {}, nodeTodo = new Set(), nodeTot = {};
  const nmap = Object.fromEntries(g.nodes.map(n => [n.id, n]));
  g.nodes.forEach(n => {
    if (n.kind === 'chapter') chStats[n.id] = { concepts: 0, demos: 0, qTot: 0, qTodo: 0 };
  });
  g.nodes.forEach(n => {
    if (n.kind === 'concept' && chStats['ch:' + n.ch]) chStats['ch:' + n.ch].concepts++;
    if (n.kind === 'demo' && chStats['ch:' + n.ch]) chStats['ch:' + n.ch].demos++;
  });
  g.edges.forEach(e => {
    if (!e.rel.startsWith('TESTS_')) return;
    const q = nmap[e.src], todo = q && q.meta && q.meta.mastery !== 'ok';
    nodeTot[e.dst] = (nodeTot[e.dst] || 0) + 1;
    if (todo) nodeTodo.add(e.dst);
    const dstNode = nmap[e.dst], chId = dstNode && dstNode.kind === 'chapter' ? dstNode.id : (dstNode && dstNode.ch != null ? 'ch:' + dstNode.ch : null);
    if (e.rel === 'TESTS_PRIMARY' && chId && chStats[chId]) {
      chStats[chId].qTot++;
      if (todo) chStats[chId].qTodo++;
    }
  });
  return { nmap, chStats, nodeTodo, nodeTot };
}

function buildGlobalLayout(g, stats) {
  const chNodes = g.nodes.filter(n => n.kind === 'chapter');
  const buckets = {};
  chNodes.forEach(n => {
    const m = n.meta || {}, sem = (m.grade || '') + (m.vol || '');
    const col = Math.max(0, SEMESTERS.indexOf(sem));
    const st = n.strand || '数与代数';
    const key = col + '|' + st;
    (buckets[key] = buckets[key] || []).push(n);
  });

  const rowHeights = [0, 1, 2].map(rIdx => {
    const stName = Object.keys(STRAND_CFG).find(k => STRAND_CFG[k].row === rIdx);
    let maxInCell = 1;
    for (let c = 0; c < 6; c++) maxInCell = Math.max(maxInCell, (buckets[c + '|' + stName] || []).length);
    return Math.max(120, maxInCell * 78 + 38);
  });
  const rowTop = [44, 44 + rowHeights[0], 44 + rowHeights[0] + rowHeights[1]];
  const colW = 212, padX = 28;
  const pos = {};
  Object.entries(buckets).forEach(([key, arr]) => {
    const [colStr, st] = key.split('|'), col = +colStr, rIdx = STRAND_CFG[st].row;
    const x = padX + col * colW + 100;
    const cellH = rowHeights[rIdx], step = arr.length > 1 ? Math.min(76, (cellH - 34) / arr.length) : 0;
    const startY = rowTop[rIdx] + (cellH - (arr.length - 1) * step) / 2;
    arr.forEach((n, idx) => { pos[n.id] = { x, y: startY + idx * step, w: 184, h: 52 }; });
  });

  // 聚合跨章概念联系形成章间 BRIDGE 边
  const semRels = new Set(['DEPENDS', 'CONTRASTS', 'APPLIES', 'ANALOGOUS']);
  const bridgeMap = {};
  g.edges.forEach(e => {
    if (!semRels.has(e.rel)) return;
    const s = stats.nmap[e.src], d = stats.nmap[e.dst];
    if (!s || !d || s.ch == null || d.ch == null || s.ch === d.ch) return;
    const a = 'ch:' + s.ch, b = 'ch:' + d.ch, k = a + '->' + b;
    if (!bridgeMap[k]) bridgeMap[k] = { id: 'br_' + k, src: a, dst: b, rel: 'BRIDGE', pairs: [] };
    bridgeMap[k].pairs.push(s.label + ' → ' + d.label);
  });
  const edges = g.edges.filter(e => (e.rel === 'PREREQ' || e.rel === 'CUSTOM') && pos[e.src] && pos[e.dst])
    .concat(Object.values(bridgeMap).filter(e => pos[e.src] && pos[e.dst]));

  return {
    width: padX * 2 + 6 * colW,
    height: rowTop[2] + rowHeights[2] + 30,
    nodes: chNodes, edges, pos, rowTop, rowHeights, colW, padX,
  };
}

function buildFocusLayout(g, trace, focusId) {
  const nmap = Object.fromEntries(g.nodes.map(n => [n.id, n]));
  const center = trace.center || nmap[focusId];
  if (!center) return buildGlobalLayout(g, computeStats(g));
  const up = trace.upstream || [], dn = trace.downstream || [];
  const sameCh = center.kind === 'chapter'
    ? g.nodes.filter(n => n.kind === 'concept' && n.ch === center.ch)
    : [];
  const qs = (trace.questions || []).slice(0, 6);

  const midNodes = [center].concat(sameCh.filter(x => x.id !== center.id)).concat(qs.filter(x => x.id !== center.id));
  const colNodes = [up.slice(0, 12), midNodes.slice(0, 14), dn.slice(0, 12)];
  const maxN = Math.max(4, ...colNodes.map(a => a.length));
  const height = Math.max(480, maxN * 68 + 80), width = 980;
  const xs = [165, 490, 815], pos = {};
  colNodes.forEach((arr, ci) => {
    const step = arr.length > 1 ? Math.min(72, (height - 80) / arr.length) : 0;
    const sy = height / 2 - ((arr.length - 1) * step) / 2;
    arr.forEach((n, idx) => { pos[n.id] = { x: xs[ci], y: sy + idx * step, w: n.id === center.id ? 210 : 182, h: n.kind === 'question' ? 42 : 48 }; });
  });
  const keep = new Set(Object.keys(pos));
  const edges = g.edges.filter(e => keep.has(e.src) && keep.has(e.dst) && e.rel !== 'VISUALIZED_BY');
  const nodes = [...keep].map(id => nmap[id]).filter(Boolean);
  return { width, height, nodes, edges, pos };
}

function edgePath(p1, p2, idxOffset) {
  const dx = p2.x - p1.x, dy = p2.y - p1.y;
  const sx = dx >= 0 ? p1.x + p1.w / 2 : p1.x - p1.w / 2, sy = p1.y;
  const ex = dx >= 0 ? p2.x - p2.w / 2 : p2.x + p2.w / 2, ey = p2.y;
  const mx = (sx + ex) / 2, curve = Math.abs(dx) < 60 ? (dx >= 0 ? 75 : -75) : 0;
  const bend = idxOffset ? (idxOffset % 2 === 0 ? 22 : -22) : 0;
  const cx1 = sx + (ex - sx) * 0.42 + curve, cy1 = sy + bend;
  const cx2 = ex - (ex - sx) * 0.42 + curve, cy2 = ey + bend;
  return { d: `M${sx},${sy} C${cx1},${cy1} ${cx2},${cy2} ${ex},${ey}`, lx: mx + curve * 0.6, ly: (sy + ey) / 2 + bend * 0.65 };
}

async function renderKnowledgeGraph(host, callbacks) {
  const g = await Store.getGraph();
  const stats = computeStats(g);
  if (window.KG_TARGET && stats.nmap[window.KG_TARGET]) {
    kgState.selectedId = window.KG_TARGET; window.KG_TARGET = ''; kgState.mode = 'focus'; kgState.autoFit = true;
  }
  if (kgState.selectedId && !stats.nmap[kgState.selectedId]) kgState.selectedId = '';
  if (kgState.mode === 'focus' && !kgState.selectedId) kgState.selectedId = (g.nodes.find(n => n.kind === 'chapter') || g.nodes[0] || {}).id || '';
  let trace = kgState.selectedId ? await Store.traceKg(kgState.selectedId, 2) : { center: null, upstream: [], downstream: [], edges: [], questions: [], weak_prereqs: [] };

  const reloadTraceAndDraw = async () => {
    if (kgState.selectedId) trace = await Store.traceKg(kgState.selectedId, 2);
    draw();
  };

  const draw = () => {
    const isFocus = kgState.mode === 'focus';
    const lay = isFocus ? buildFocusLayout(g, trace, kgState.selectedId) : buildGlobalLayout(g, stats);

    // Filter edges by legend & compute highlight set
    const visibleEdges = lay.edges.filter(e => {
      if (kgState.edgeFilter === 'PREREQ') return e.rel === 'PREREQ';
      if (kgState.edgeFilter === 'CONCEPT') return e.rel !== 'PREREQ' && !e.rel.startsWith('TESTS_');
      return true;
    });

    const activeNb = new Set([kgState.selectedId]);
    visibleEdges.forEach(e => { if (e.src === kgState.selectedId) activeNb.add(e.dst); if (e.dst === kgState.selectedId) activeNb.add(e.src); });
    const kw = kgState.kw.trim().toLowerCase();

    const bandBg = !isFocus && lay.rowTop ? Object.keys(STRAND_CFG).map(st => {
      const cfg = STRAND_CFG[st], r = cfg.row;
      return `<rect x="4" y="${lay.rowTop[r]}" width="${lay.width - 8}" height="${lay.rowHeights[r] - 8}" rx="12" fill="${cfg.tint}" stroke="${cfg.color}" stroke-opacity=".5" stroke-width="1.5"/>` +
        `<text x="18" y="${lay.rowTop[r] + 22}" font-size="13.5" font-weight="800" fill="${cfg.color}">${esc(st)}</text>`;
    }).join('') + SEMESTERS.map((s, c) =>
      `<text x="${lay.padX + c * lay.colW + 100}" y="24" text-anchor="middle" font-size="13" font-weight="800" fill="var(--ink)">${esc(s)}</text>` +
      (c > 0 ? `<line x1="${lay.padX + c * lay.colW - 6}" y1="36" x2="${lay.padX + c * lay.colW - 6}" y2="${lay.height - 20}" stroke="var(--rule-2)" stroke-width="1.2" stroke-dasharray="4 4" opacity=".9"/>` : '')
    ).join('') : (isFocus ? '<text x="165" y="26" text-anchor="middle" font-size="13" font-weight="800" fill="var(--kg-e-prereq)">← 前置基础 (Upstream)</text>' +
      '<text x="490" y="26" text-anchor="middle" font-size="13" font-weight="800" fill="var(--ink)">焦点与章内概念 / 关联真题</text>' +
      '<text x="815" y="26" text-anchor="middle" font-size="13" font-weight="800" fill="var(--kg-e-applies)">后续延伸 / 迁移 (Downstream) →</text>' : '');

    const defs = '<defs>' +
      '<filter id="kg-sh" x="-8%" y="-12%" width="116%" height="132%"><feDropShadow dx="0" dy="2" stdDeviation="2.8" style="flood-color:var(--kg-sh-col);flood-opacity:var(--kg-sh-op)"/></filter>' +
      '<filter id="kg-sh-sel" x="-14%" y="-18%" width="128%" height="145%"><feDropShadow dx="0" dy="4" stdDeviation="5.5" style="flood-color:var(--kg-sh-sel-col);flood-opacity:var(--kg-sh-sel-op)"/></filter>' +
      Object.entries(REL_META).map(([k, v]) =>
        `<marker id="mk-${k}" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7.5" markerHeight="7.5" orient="auto-start-reverse"><path d="M0,1 L9,5 L0,9 z" fill="${v.color}"/></marker>`
      ).join('') + '</defs>';

    const svgEdges = visibleEdges.map((e, idx) => {
      const p1 = lay.pos[e.src], p2 = lay.pos[e.dst]; if (!p1 || !p2) return '';
      const rm = REL_META[e.rel] || REL_META.CUSTOM;
      const touch = kgState.selectedId && (e.src === kgState.selectedId || e.dst === kgState.selectedId);
      const op = touch ? 1 : (kgState.selectedId && !isFocus ? 0.22 : 0.84);
      const sw = touch ? 2.8 : (kgState.selectedId && !isFocus ? 1.4 : 2.0);
      const { d, lx, ly } = edgePath(p1, p2, idx);
      const tip = e.pairs ? (e.pairs.slice(0, 4).join('；') + (e.pairs.length > 4 ? '…' : '')) : (e.note || rm.label);
      return `<g class="kg-edge" opacity="${op}"><path d="${d}" fill="none" stroke="${rm.color}" stroke-width="${sw}" stroke-dasharray="${rm.dash}" marker-end="url(#mk-${e.rel})"><title>${esc(rm.label + (tip ? '：' + tip : ''))}</title></path>` +
        (isFocus ? `<rect x="${lx - 20}" y="${ly - 9}" width="40" height="18" rx="9" fill="var(--card)" stroke="${rm.color}" stroke-width="1.2" stroke-opacity=".85"/><text x="${lx}" y="${ly + 3.5}" text-anchor="middle" font-size="10" font-weight="800" fill="${rm.color}">${esc(rm.label)}</text>` : '') +
        '</g>';
    }).join('');

    const weakIds = new Set((trace.weak_prereqs || []).map(x => x.id));
    const svgNodes = lay.nodes.map(n => {
      const p = lay.pos[n.id]; if (!p) return '';
      const stColor = (STRAND_CFG[n.strand] && STRAND_CFG[n.strand].color) || 'var(--kg-s-alg)';
      const isSel = n.id === kgState.selectedId, isNb = !kgState.selectedId || activeNb.has(n.id), isWeak = weakIds.has(n.id);
      const matchKw = !kw || n.label.toLowerCase().includes(kw) || (n.ch != null && CHAPTERS[n.ch] && CHAPTERS[n.ch].name.includes(kw));
      const op = kw ? (matchKw ? 1 : 0.24) : (!isFocus && kgState.selectedId && !isNb ? 0.38 : 1);
      const cStat = stats.chStats[n.id];
      const hasTodo = stats.nodeTodo.has(n.id) || (cStat && cStat.qTodo > 0);
      const borderCol = isSel ? 'var(--teal)' : (isWeak || hasTodo ? 'var(--kg-alert)' : (n.kind === 'question' ? ((n.meta && n.meta.mastery === 'ok') ? 'var(--kg-e-prereq)' : 'var(--kg-alert)') : stColor));
      const bgCol = isSel ? 'var(--teal-tint)' : (n.kind === 'question' ? 'var(--paper2)' : 'var(--card)');
      const subTxt = n.kind === 'chapter'
        ? `概念 ${cStat ? cStat.concepts : 0} · 演示 ${cStat ? cStat.demos : 0}` + (cStat && cStat.qTot ? ` · ${cStat.qTodo ? '⚠' + cStat.qTodo : '✓' + cStat.qTot}` : '')
        : n.kind === 'concept' ? ((n.ch != null && CHAPTERS[n.ch] ? shortName(CHAPTERS[n.ch].name) : '') + (n.meta && n.meta.demo_k != null ? ' · ▶演示' : ''))
        : (n.meta && n.meta.mastery === 'ok' ? '✓ 已掌握' : '⚠ 待巩固');
      const titleTxt = n.kind === 'chapter' ? shortName(n.label) : n.label.slice(0, 13);
      return `<g class="kg-node" data-nid="${esc(n.id)}" transform="translate(${p.x - p.w / 2},${p.y - p.h / 2})" style="cursor:pointer" opacity="${op}" filter="url(#${isSel ? 'kg-sh-sel' : 'kg-sh'})">` +
        `<rect width="${p.w}" height="${p.h}" rx="${n.kind === 'concept' ? 22 : 10}" fill="${bgCol}" stroke="${borderCol}" stroke-width="${isSel ? 3 : (hasTodo || isWeak ? 2.4 : (kgState.selectedId && isNb ? 2.3 : 2))}"/>` +
        (n.kind === 'chapter' ? `<rect width="8" height="${p.h}" rx="3" fill="${isSel ? 'var(--teal)' : stColor}"/>` : '') +
        `<text x="${p.w / 2 + (n.kind === 'chapter' ? 3 : 0)}" y="${p.h / 2 - 4}" text-anchor="middle" font-size="13" font-weight="700" fill="var(--ink)">${esc(titleTxt)}</text>` +
        `<text x="${p.w / 2 + (n.kind === 'chapter' ? 3 : 0)}" y="${p.h / 2 + 13}" text-anchor="middle" font-size="11" font-weight="600" fill="${hasTodo || isWeak ? 'var(--kg-alert)' : 'var(--kg-sub)'}">${esc(subTxt)}</text>` +
        '</g>';
    }).join('');

    // Right inspector content
    const curNode = trace.center || stats.nmap[kgState.selectedId];
    const curCh = curNode && curNode.ch != null ? CHAPTERS[curNode.ch] : null;
    const userEdges = (trace.edges || []).filter(e => e.source === 'user');
    const qList = trace.questions || [];
    const targetOpts = g.nodes.filter(n => (n.kind === 'chapter' || n.kind === 'concept') && curNode && n.id !== curNode.id)
      .map(n => `<option value="${esc(n.id)}">${n.kind === 'chapter' ? '[章] ' : '[点] '}${esc(n.label)}</option>`).join('');

    const inspHtml = !curNode ? '<div class="empty">先在图谱单击选中一个章节或知识点节点</div>' :
      '<div class="kg-insp">' +
        '<div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap">' +
          '<span class="pill ok">' + (curNode.kind === 'chapter' ? '章节' : curNode.kind === 'concept' ? '核心概念' : '真题') + '</span>' +
          '<b>' + esc(curNode.label) + '</b>' +
        '</div>' +
        ((trace.weak_prereqs && trace.weak_prereqs.length) ? '<div class="err" style="background:color-mix(in srgb,var(--danger) 8%,transparent);padding:8px 10px;border-radius:8px;margin-top:10px"><b>⚠ 前置薄弱环节溯源：</b><div class="chip-row" style="margin-top:6px">' +
          trace.weak_prereqs.map(w => '<button class="flow-chip kg-jump" data-nid="' + esc(w.id) + '" style="border-color:var(--danger);color:var(--danger)">⚠ ' + esc(w.label) + '</button>').join('') +
        '</div></div>' : '') +

        '<div class="h" style="margin-top:12px">📝 挂载真题与错题 (' + qList.length + ')</div>' +
        (!qList.length ? '<div style="font-size:12.5px;color:var(--ink-faint)">暂未挂载真题（在「📥 试卷与拍照生题」入库后自动关联到本节点）</div>' :
          '<div style="display:flex;flex-direction:column;gap:6px;margin-top:6px">' + qList.map(q =>
            '<div style="display:flex;justify-content:space-between;align-items:center;gap:6px;padding:6px 8px;border:1px solid var(--rule);border-radius:8px;background:var(--paper);font-size:12.5px">' +
            '<span class="kg-jump" data-nid="' + esc(q.id) + '" style="cursor:pointer;font-weight:600">' + ((q.meta && q.meta.mastery === 'ok') ? '✓ ' : '⚠ ') + esc(q.label) + '</span>' +
            (q.ch != null ? '<button class="link kg-go-q" data-ch="' + q.ch + '">去章节 →</button>' : '') + '</div>'
          ).join('') + '</div>') +

        '<div class="h" style="margin-top:14px">🔗 手动建立知识关联边 (' + userEdges.length + ')</div>' +
        '<div style="display:grid;gap:6px;margin-top:6px">' +
        '<select class="set-in" id="kg-add-rel" style="height:30px;font-size:12px"><option value="DEPENDS">DEPENDS（依赖支撑）</option><option value="CONTRASTS">CONTRASTS（对比辨析）</option><option value="APPLIES">APPLIES（模型应用）</option><option value="CUSTOM">CUSTOM（自定义关联）</option></select>' +
        '<select class="set-in" id="kg-add-dst" style="height:30px;font-size:12px">' + targetOpts + '</select>' +
        '<input class="set-in" id="kg-add-note" style="height:30px;font-size:12px" placeholder="关联说明（选填，如：折叠必用全等）">' +
        '<button class="btn sm" id="kg-add-btn">添加关联边</button>' +
        (userEdges.map(e => '<div style="display:flex;justify-content:space-between;font-size:12px;color:var(--ink-soft)"><span>' + esc((stats.nmap[e.src] || {}).label || e.src) + ' → ' + esc((stats.nmap[e.dst] || {}).label || e.dst) + (e.note ? '（' + esc(e.note) + '）' : '') + '</span><button class="link kg-del-edge" data-eid="' + esc(e.id) + '" style="color:var(--danger)">删</button></div>').join('')) +
        '</div>' +
      '</div>';

    const selBar = curNode ? '<div style="padding:7px 12px;border-top:1px solid var(--rule);background:var(--card);display:flex;align-items:center;gap:8px;flex-wrap:wrap;font-size:12.5px">' +
      '<span class="pill ok">' + (curNode.kind === 'chapter' ? '章' : curNode.kind === 'concept' ? '概念' : '题') + '</span>' +
      '<b>' + esc(curNode.label) + '</b>' +
      ((trace.weak_prereqs && trace.weak_prereqs.length) ? '<span class="pill fail">⚠ 前置漏洞 ' + trace.weak_prereqs.length + '</span>' : '') +
      '<div class="btns" style="margin-left:auto">' +
        '<button class="btn ghost sm" id="kg-clear-sel">取消高亮</button>' +
        '<button class="btn ghost sm" id="kg-bar-mode">' + (isFocus ? '← 全局骨架' : '🔬 下钻子网') + '</button>' +
        (curCh ? '<button class="btn sm" id="kg-go-ch">📖 打开知识点</button>' : '') +
        '<button class="btn ghost sm" id="kg-ask">💬 问大模型</button>' +
        '<button class="btn ghost sm" id="kg-bar-insp">📋 挂载真题与建边 (' + qList.length + ')</button>' +
      '</div></div>' : '';

    host.innerHTML =
      '<div class="kg-bar">' +
        '<button class="chip' + (kgState.mode === 'global' ? ' on' : '') + '" id="kg-v-all">🌐 全局31章骨架</button>' +
        '<button class="chip' + (kgState.mode === 'focus' ? ' on' : '') + '" id="kg-v-foc">🔬 概念子网下钻</button>' +
        '<input class="set-in" id="kg-q" style="width:170px;height:30px;font-size:12.5px" placeholder="搜索章/概念/题…" value="' + esc(kgState.kw) + '">' +
        [['all', '全部边'], ['PREREQ', '教材先修'], ['CONCEPT', '概念迁移']].map(([k, lb]) =>
          '<button class="chip' + (kgState.edgeFilter === k ? ' on' : '') + '" data-ef="' + k + '">' + lb + '</button>').join('') +
        '<div class="btns" style="margin-left:auto">' +
          '<button class="btn ghost sm" id="kg-z-out">－</button><button class="btn ghost sm" id="kg-z-rst">适配</button><button class="btn ghost sm" id="kg-z-in">＋</button>' +
          '<button class="btn ' + (kgState.inspOpen ? '' : 'ghost ') + 'sm" id="kg-insp-btn">📋 挂载真题与建边' + (qList.length ? ' (' + qList.length + ')' : '') + '</button>' +
        '</div>' +
      '</div>' +
      '<div class="kg-stage">' +
        '<div class="card kg-canvas-wrap">' +
          '<svg id="kg-svg" style="cursor:grab;user-select:none">' + defs +
            `<g id="kg-vp" transform="translate(${kgState.tx},${kgState.ty}) scale(${kgState.scale})">${bandBg}${svgEdges}${svgNodes}</g>` +
          '</svg>' +
          selBar +
          '<div style="padding:6px 12px;border-top:1px solid var(--rule);font-size:11.5px;color:var(--ink-soft);display:flex;gap:12px;flex-wrap:wrap;background:var(--paper2)">' +
            '<span>节点 ' + g.nodes.filter(n => n.kind !== 'demo').length + '（' + g.nodes.filter(n => n.kind === 'chapter').length + '章 / ' + g.nodes.filter(n => n.kind === 'concept').length + '概念 / ' + g.nodes.filter(n => n.kind === 'question').length + '真题） · 边 ' + g.edges.length + '</span>' +
            '<span style="color:var(--kg-e-prereq);font-weight:700">━ 先修</span><span style="color:var(--kg-e-depends);font-weight:700">━ 依赖</span><span style="color:var(--kg-e-contrast);font-weight:700">┅ 对比/跨章</span><span style="color:var(--kg-e-applies);font-weight:700">┅ 应用</span><span style="color:var(--kg-alert);font-weight:700">■ 待巩固</span>' +
            '<span style="margin-left:auto">单击高亮链路 · 双击章下钻/双击概念读知识点</span>' +
          '</div>' +
        '</div>' +
        '<button class="kg-drawer-tab' + (kgState.inspOpen ? ' hide' : '') + '" id="kg-drawer-tab">◀ 真题与建边</button>' +
        '<aside class="kg-drawer' + (kgState.inspOpen ? ' open' : '') + '" id="kg-drawer">' +
          '<div class="kg-drawer-hd"><b style="font-size:13px">📋 挂载真题与自定义建边</b><button class="btn ghost sm" id="kg-insp-close">收起 ✕</button></div>' +
          '<div class="kg-insp-pane">' + inspHtml + '</div>' +
        '</aside>' +
      '</div>';

    // Pan & Zoom on SVG
    const svg = host.querySelector('#kg-svg'), vp = host.querySelector('#kg-vp');
    const drawer = host.querySelector('#kg-drawer'), inspBtn = host.querySelector('#kg-insp-btn'), dTab = host.querySelector('#kg-drawer-tab');
    const setInspOpen = v => {
      kgState.inspOpen = !!v;
      if (drawer) drawer.classList.toggle('open', kgState.inspOpen);
      if (inspBtn) inspBtn.classList.toggle('ghost', !kgState.inspOpen);
      if (dTab) dTab.classList.toggle('hide', kgState.inspOpen);
    };
    const applyTf = () => { if (vp) vp.setAttribute('transform', `translate(${kgState.tx},${kgState.ty}) scale(${kgState.scale})`); };
    const fitView = () => {
      const w = svg.clientWidth || 860, h = svg.clientHeight || 560;
      const sc = Math.min(1.12, Math.max(0.42, Math.min((w - 20) / lay.width, (h - 20) / lay.height)));
      kgState.scale = +sc.toFixed(3);
      kgState.tx = Math.round((w - lay.width * sc) / 2);
      kgState.ty = Math.max(6, Math.round((h - lay.height * sc) / 2));
      kgState.autoFit = false; kgState.userMoved = false;
      applyTf();
    };
    if (host._kgRo) { host._kgRo.disconnect(); host._kgRo = null; }
    if (kgState.autoFit) fitView();
    if (window.ResizeObserver) {
      let lastW = svg.clientWidth;
      const ro = new ResizeObserver(() => {
        const nw = svg.clientWidth;
        if (nw && Math.abs(nw - lastW) > 20) { lastW = nw; if (!kgState.userMoved) fitView(); }
      });
      ro.observe(svg);
      host._kgRo = ro;
    }
    svg.onwheel = e => {
      e.preventDefault();
      kgState.userMoved = true;
      const f = e.deltaY < 0 ? 1.1 : 0.9, rect = svg.getBoundingClientRect();
      const mx = e.clientX - rect.left, my = e.clientY - rect.top;
      const ns = Math.max(0.35, Math.min(2.4, kgState.scale * f));
      kgState.tx = mx - (mx - kgState.tx) * (ns / kgState.scale);
      kgState.ty = my - (my - kgState.ty) * (ns / kgState.scale);
      kgState.scale = ns; applyTf();
    };
    let drag = null;
    svg.onpointerdown = e => {
      if (e.target.closest && e.target.closest('.kg-node')) return;
      drag = { x: e.clientX, y: e.clientY, tx: kgState.tx, ty: kgState.ty, moved: false };
      svg.style.cursor = 'grabbing';
      try { svg.setPointerCapture(e.pointerId); } catch (er) {}
    };
    svg.onpointermove = e => {
      if (!drag) return;
      const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
      if (Math.hypot(dx, dy) > 4) { drag.moved = true; kgState.userMoved = true; }
      kgState.tx = drag.tx + dx;
      kgState.ty = drag.ty + dy;
      applyTf();
    };
    svg.onpointerup = () => {
      if (drag) {
        const wasClick = !drag.moved;
        drag = null; svg.style.cursor = 'grab';
        if (wasClick) {
          if (kgState.inspOpen) setInspOpen(false);
          else if (!isFocus && kgState.selectedId) { kgState.selectedId = ''; trace = { center: null, upstream: [], downstream: [], edges: [], questions: [], weak_prereqs: [] }; draw(); }
        }
      }
    };

    if (inspBtn) inspBtn.onclick = () => setInspOpen(!kgState.inspOpen);
    if (dTab) dTab.onclick = () => setInspOpen(true);
    const inspClose = host.querySelector('#kg-insp-close');
    if (inspClose) inspClose.onclick = () => setInspOpen(false);

    const openNodeTarget = node => {
      if (!node || !callbacks.onOpenDemo || node.ch == null) return;
      const chi = node.ch, dk = (node.meta && node.meta.demo_k != null) ? +node.meta.demo_k : 0;
      const secs = (CHAPTERS[chi] && CHAPTERS[chi].sections) || [];
      let sIdx = -1;
      if (node.kind === 'concept') {
        sIdx = secs.findIndex(sec => sec.concept_id === node.id);
        if (sIdx < 0 && node.meta && node.meta.demo_k != null) sIdx = secs.findIndex(sec => (sec.demo_ks || []).includes(dk));
      }
      callbacks.onOpenDemo(chi, dk, sIdx);
    };

    host.querySelectorAll('.kg-node').forEach(el => {
      el.onclick = () => { kgState.selectedId = el.dataset.nid; reloadTraceAndDraw(); };
      el.ondblclick = () => {
        const nd = stats.nmap[el.dataset.nid];
        if (nd && nd.kind === 'concept') return openNodeTarget(nd);
        kgState.selectedId = el.dataset.nid; kgState.mode = 'focus'; kgState.autoFit = true; reloadTraceAndDraw();
      };
    });
    const bInsp = host.querySelector('#kg-bar-insp'); if (bInsp) bInsp.onclick = () => setInspOpen(!kgState.inspOpen);
    const bClrSel = host.querySelector('#kg-clear-sel'); if (bClrSel) bClrSel.onclick = () => { kgState.selectedId = ''; trace = { center: null, upstream: [], downstream: [], edges: [], questions: [], weak_prereqs: [] }; draw(); };
    const bMode = host.querySelector('#kg-bar-mode'); if (bMode) bMode.onclick = () => { kgState.mode = isFocus ? 'global' : 'focus'; kgState.autoFit = true; reloadTraceAndDraw(); };
    host.querySelector('#kg-v-all').onclick = () => { kgState.mode = 'global'; kgState.autoFit = true; draw(); };
    host.querySelector('#kg-v-foc').onclick = () => {
      if (!kgState.selectedId) kgState.selectedId = (g.nodes.find(n => n.kind === 'chapter') || g.nodes[0] || {}).id || '';
      kgState.mode = 'focus'; kgState.autoFit = true; reloadTraceAndDraw();
    };
    host.querySelectorAll('[data-ef]').forEach(b => b.onclick = () => { kgState.edgeFilter = b.dataset.ef; draw(); });
    host.querySelector('#kg-q').oninput = e => {
      kgState.kw = e.target.value;
      const pos = e.target.selectionStart; draw();
      const nq = host.querySelector('#kg-q'); if (nq) { nq.focus(); try { nq.setSelectionRange(pos, pos); } catch (er) {} }
    };
    host.querySelector('#kg-z-in').onclick = () => { kgState.scale = Math.min(2.4, kgState.scale * 1.18); applyTf(); };
    host.querySelector('#kg-z-out').onclick = () => { kgState.scale = Math.max(0.35, kgState.scale * 0.85); applyTf(); };
    host.querySelector('#kg-z-rst').onclick = fitView;

    const goCh = host.querySelector('#kg-go-ch');
    if (goCh) goCh.onclick = () => openNodeTarget(curNode);
    host.querySelectorAll('.kg-go-q').forEach(b => b.onclick = () => callbacks.onOpenDemo && callbacks.onOpenDemo(+b.dataset.ch, 0));
    host.querySelectorAll('.kg-jump').forEach(b => b.onclick = () => { kgState.selectedId = b.dataset.nid; kgState.mode = 'focus'; kgState.autoFit = true; reloadTraceAndDraw(); });
    const askBtn = host.querySelector('#kg-ask');
    if (askBtn && callbacks.onAskAI && curNode) askBtn.onclick = () => {
      const upTxt = (trace.upstream || []).map(x => x.label).join('、') || '无';
      const dnTxt = (trace.downstream || []).map(x => x.label).join('、') || '无';
      const weakTxt = (trace.weak_prereqs || []).map(x => x.label).join('、');
      callbacks.onAskAI({
        id: 'kg:' + curNode.id, title: '知识图谱诊断 · ' + curNode.label, chapterIdx: curNode.ch,
        stem: `【当前知识节点】${curNode.label}\n【前置依赖】${upTxt}\n【后续延伸】${dnTxt}` + (weakTxt ? `\n【当前待巩固前置环节】${weakTxt}` : ''),
      });
    };
    const addBtn = host.querySelector('#kg-add-btn');
    if (addBtn && curNode) addBtn.onclick = async () => {
      await Store.addKgEdge({ src: curNode.id, dst: host.querySelector('#kg-add-dst').value, rel: host.querySelector('#kg-add-rel').value, note: host.querySelector('#kg-add-note').value.trim() });
      renderKnowledgeGraph(host, callbacks);
    };
    host.querySelectorAll('.kg-del-edge').forEach(b => b.onclick = async () => {
      await Store.deleteKgEdge(b.dataset.eid); renderKnowledgeGraph(host, callbacks);
    });
  };
  draw();
}

window.KGView = { render: renderKnowledgeGraph };
})();
