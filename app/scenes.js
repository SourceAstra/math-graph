/* 26 个由 GeoGebra 迁移而来的演示 + 3 个新增演示,全部用 JSON 场景描述(与大模型输出同一格式) */
window.SCENES = {
/* 七上·有理数:绝对值最值 */
'1-1': { view: [-4, 7, -2, 8], aspect: .62, axes: 1,
  params: [{ k: 'a', label: 'A 的位置', min: -3, max: 3, step: .5, v: 0 }, { k: 'b', label: 'B 的位置', min: 0, max: 6, step: .5, v: 3 }, { k: 'px', label: 'P 的位置', min: -3.5, max: 6.5, step: .1, v: 3.5, play: { speed: 2 } }],
  pts: [{ id: 'A', at: 'pt(a,0)', c: 'teal', dx: 0, dy: 18 }, { id: 'B', at: 'pt(b,0)', c: 'teal', dx: 0, dy: 18 }, { id: 'P', at: 'pt(px,0)', drag: { x: 'px' }, dx: 0, dy: 18 }, { id: 'Q', at: 'pt(px,abs(px-a)+abs(px-b))', c: 'ochre', l: '' }],
  draw: [{ t: 'fn', f: 'abs(x-a)+abs(x-b)', c: 'ochre', w: 3 }, { t: 'seg', a: 'A', b: 'B', c: 'ochre', w: 6 }, { t: 'seg', a: 'P', b: 'Q', c: 'ochre', d: 1 }, { t: 'text', at: ['3.2', '6.6'], s: 'y = |x−a| + |x−b|', c: 'ochre', b: 1, size: 14 }],
  read: [{ l: 'PA + PB', v: '{abs(px-a)+abs(px-b):1}', ok: 'abs(px-a)+abs(px-b)<=abs(a-b)+.001' }, { l: '最小值 AB', v: '{abs(b-a):1}' }, { l: '状态', v: "{if(px>=a&&px<=b,'P 在 AB 内:和恒为 AB','P 在 AB 外:和变大')}" }] },

/* 七上·有理数:绝对值方程 */
'1-2': { view: [-4, 6, -1.5, 6.5], aspect: .66, axes: 1,
  params: [{ k: 'b', label: '方程右边 b', min: -1.5, max: 5, step: .1, v: 3, play: { speed: 1 } }],
  pts: [{ id: 'S1', at: 'pt(1+b,0)', c: 'ochre', if: 'b>=0', l: 'x₁', dx: 0, dy: 18 }, { id: 'S2', at: 'pt(1-b,0)', c: 'teal', if: 'b>=0', l: 'x₂', dx: 0, dy: 18 }, { id: 'C1', at: 'pt(1+b,b)', c: 'ochre', if: 'b>=0', l: '' }, { id: 'C2', at: 'pt(1-b,b)', c: 'teal', if: 'b>=0', l: '' }],
  draw: [{ t: 'fn', f: 'abs(x-1)', c: 'blue', w: 3 }, { t: 'seg', a: ['-4', 'b'], b: ['6', 'b'], c: 'ochre', w: 2.4 }, { t: 'seg', a: 'S1', b: 'C1', d: 1, c: 'ochre' }, { t: 'seg', a: 'S2', b: 'C2', d: 1, c: 'teal' },
    { t: 'text', at: ['1', '5.6'], s: 'y=|x−1|  与  y=b', a: 'center', c: 'blue', b: 1, size: 14 }, { t: 'text', at: ['1', '2.5'], s: '无解', a: 'center', c: 'ochre', b: 1, size: 26, if: 'b<0' }],
  read: [{ l: '方程', v: '|x−1| = {b:1}' }, { l: 'x₁', v: "{if(b>=0,1+b,'无解')}", ok: 'b>=0' }, { l: 'x₂', v: "{if(b>=0,1-b,'无解')}", ok: 'b>=0' }, { l: '两解之和', v: "{if(b>=0,2,'—')}" }] },

/* 七上·一元一次方程与直线 */
'3-0': { view: [-7, 7, -6, 6], aspect: .86, axes: 1,
  params: [{ k: 'k', label: 'k', min: -3, max: 3, step: .1, v: 2 }, { k: 'b', label: 'b', min: -5, max: 5, step: .1, v: -4 }, { k: 'xm', label: 'M 的横坐标', min: -6, max: 6, step: .1, v: 3.5, hide: 1 }],
  pts: [{ id: 'R', at: 'if(abs(k)>.05,pt(-b/k,0),pt(nan,nan))', c: 'ochre', r: 7, dx: 0, dy: 20 }, { id: 'M', at: 'pt(xm,k*xm+b)', drag: { x: 'xm' }, c: 'blue' }],
  draw: [{ t: 'fn', f: 'k*x+b', c: 'teal', w: 3 }, { t: 'seg', a: 'M', b: 'pt(M.x,0)', d: 1, c: 'blue' }, { t: 'text', at: ['-6.7', '5.2'], s: '{k:1}x + ({b:1}) = 0', c: 'teal', b: 1, size: 15 }],
  read: [{ l: '方程', v: '{k:1}x + ({b:1}) = 0' }, { l: '解 x', v: "{if(abs(k)>.05,-b/k,'无解/无数解')}", ok: 'abs(k)>.05' }, { l: '直线与 x 轴交点 R', v: "{if(abs(k)>.05,-b/k,'—')}", ok: 'abs(k)>.05' }, { l: 'M 的纵坐标 y', v: '{k*xm+b:2}', ok: 'abs(k*xm+b)<.05' }] },

/* 七上·两点定一线 */
'4-0': { view: [-6, 6, -4, 4], aspect: .66, axes: 0,
  params: [{ k: 'th', label: '灰线方向 θ', min: 0, max: 180, step: 1, v: 140, unit: '°', play: { speed: 30, wrap: 1 } }],
  pts: [{ id: 'A', free: [-2, -1], bounds: [-5, 5, -3, 3], step: .5, c: 'teal' }, { id: 'B', free: [3, 2], bounds: [-5, 5, -3, 3], step: .5, c: 'ochre' }],
  draw: [{ t: 'line', a: 'A', b: 'pt(A.x+cos(th),A.y+sin(th))', c: 'soft', d: 1, w: 2 }, { t: 'line', a: 'A', b: 'B', c: 'ochre', w: 3 }],
  read: [{ l: 'θ', v: '{th:0}°' }, { l: '直线 AB 的方向', v: '{((atan2(B.y-A.y,B.x-A.x)%180)+180)%180:0}°' }, { l: '结论', v: "{if(abs(th-(((atan2(B.y-A.y,B.x-A.x)%180)+180)%180))<1.5,'重合!两点确定唯一直线','过 A 的直线有无数条')}", ok: 'abs(th-(((atan2(B.y-A.y,B.x-A.x)%180)+180)%180))<1.5' }] },

/* 七上·线段的中点 */
'4-1': { view: [-8, 8, -5, 5], aspect: .62, axes: 0,
  pts: [{ id: 'A', free: [-4, -1], bounds: [-7, 7, -4, 4], step: .5, c: 'teal' }, { id: 'B', free: [4, 2], bounds: [-7, 7, -4, 4], step: .5, c: 'blue' }, { id: 'M', at: 'mid(A,B)', c: 'ochre', r: 6, dy: 18, dx: 0 }],
  draw: [{ t: 'seg', a: 'A', b: 'M', c: 'teal', w: 5 }, { t: 'seg', a: 'M', b: 'B', c: 'ochre', w: 5 }],
  read: [{ l: 'AM', v: '{dist(A,M)}' }, { l: 'MB', v: '{dist(M,B)}' }, { l: 'AB 的一半', v: '{dist(A,B)/2}', ok: '1' }, { l: '结论', v: 'AM = MB = ½AB' }] },

/* 七下·图形的平移 */
'5-1': { view: [-4, 11, -3, 6.5], aspect: .62, axes: 0,
  params: [{ k: 't', label: '平移进度 t', min: 0, max: 3, step: .05, v: 2, play: { speed: .8 } }],
  pts: [{ id: 'A', free: [-2.5, 0], bounds: [-3.5, 4, -2, 5], step: .5, c: 'teal' }, { id: 'B', free: [1, 0], bounds: [-3.5, 4, -2, 5], step: .5, c: 'teal' }, { id: 'C', free: [-1, 3], bounds: [-3.5, 4, -2, 5], step: .5, c: 'teal' },
    { id: "A'", at: 'pt(A.x+1.5*t,A.y+.8*t)', c: 'ochre' }, { id: "B'", at: 'pt(B.x+1.5*t,B.y+.8*t)', c: 'ochre' }, { id: "C'", at: 'pt(C.x+1.5*t,C.y+.8*t)', c: 'ochre' }],
  draw: [{ t: 'poly', p: ['A', 'B', 'C'], f: 'tealF', c: 'teal' }, { t: 'poly', p: ["A'", "B'", "C'"], f: 'ochreF', c: 'ochre' }, { t: 'seg', a: 'A', b: "A'", d: 1, c: 'soft' }, { t: 'seg', a: 'B', b: "B'", d: 1, c: 'soft' }, { t: 'seg', a: 'C', b: "C'", d: 1, c: 'soft' }],
  read: [{ l: 'AA′', v: "{dist(A,A')}" }, { l: 'BB′', v: "{dist(B,B')}" }, { l: 'CC′', v: "{dist(C,C')}", ok: '1' }, { l: '结论', v: '对应点连线平行且相等' }] },

/* 七下·方程组与两直线交点 */
'8-0': { view: [-8, 8, -7, 7], aspect: .86, axes: 1,
  params: [{ k: 'k1', label: 'k₁', min: -3, max: 3, step: .1, v: 1 }, { k: 'b1', label: 'b₁', min: -5, max: 5, step: .1, v: 1 }, { k: 'k2', label: 'k₂', min: -3, max: 3, step: .1, v: -1 }, { k: 'b2', label: 'b₂', min: -5, max: 5, step: .1, v: -3 }],
  pts: [{ id: 'I', at: 'if(abs(k1-k2)<.001,pt(nan,nan),pt((b2-b1)/(k1-k2),k1*(b2-b1)/(k1-k2)+b1))', c: 'ochre', r: 7, dx: 12, dy: -12 }],
  draw: [{ t: 'fn', f: 'k1*x+b1', c: 'teal', w: 3 }, { t: 'fn', f: 'k2*x+b2', c: 'blue', w: 3 }, { t: 'seg', a: 'I', b: 'pt(I.x,0)', d: 1, c: 'ochre' }, { t: 'seg', a: 'I', b: 'pt(0,I.y)', d: 1, c: 'ochre' }],
  read: [{ l: '①', v: 'y = {k1:1}x + ({b1:1})' }, { l: '②', v: 'y = {k2:1}x + ({b2:1})' }, { l: '方程组的解', v: "{if(abs(k1-k2)<.001,if(abs(b1-b2)<.001,'两线重合:无数组解','两线平行:无解'),'唯一解')}", ok: 'valid(I)' }, { l: '交点 I (x, y)', v: "({if(valid(I),I.x,'—')}, {if(valid(I),I.y,'—')})", ok: 'valid(I)' }] },

/* 七下·不等式与数轴 */
'9-0': { view: [-7, 7, -1.6, 2.2], aspect: .36, grid: 0, nline: 1,
  params: [{ k: 'a', label: '临界值 a', min: -5, max: 5, step: .5, v: 1 }, { k: 's', label: '方向(0: x>a;1: x<a)', min: 0, max: 1, step: 1, v: 0 }, { k: 'px', label: 'P 的位置', min: -6.5, max: 6.5, step: .1, v: 3, hide: 1 }],
  checks: [{ k: 'eq', label: '含等号(≥ / ≤)', v: 0 }],
  pts: [{ id: 'A1', at: 'pt(a,0)', hollow: 1, c: 'ochre', r: 7, if: '!eq', l: 'a', dx: 0, dy: -22 }, { id: 'A2', at: 'pt(a,0)', c: 'ochre', r: 7, if: 'eq', l: 'a', dx: 0, dy: -22 }, { id: 'P', at: 'pt(px,0)', drag: { x: 'px' }, c: 'teal', l: 'P', dx: 0, dy: 22 }],
  draw: [{ t: 'seg', a: 'pt(a,0)', b: 'if(s==0,pt(7,0),pt(-7,0))', c: 'ochre', w: 7 }, { t: 'text', at: ['0', '1.5'], a: 'center', size: 17, b: 1, s: "{if(s==0,if(eq,'x ≥ ','x > '),if(eq,'x ≤ ','x < '))}{a:1}", c: 'ochre' }],
  read: [{ l: '解集', v: "{if(s==0,if(eq,'x ≥ ','x > '),if(eq,'x ≤ ','x < '))}{a:1}" }, { l: 'P 的坐标', v: '{px:1}' }, { l: 'P 是否满足', v: "{if(if(s==0,if(eq,px>=a,px>a),if(eq,px<=a,px<a)),'满足 ✓','不满足')}", ok: 'if(s==0,if(eq,px>=a,px>a),if(eq,px<=a,px<a))' }] },

/* 八上·全等三角形 SSS */
'10-0': { view: [-2, 8, -1.5, 6.2], aspect: .76, axes: 0,
  params: [{ k: 'sa', label: '边 a = BC', min: 1, max: 6, step: .1, v: 3 }, { k: 'sb', label: '边 b = CA', min: 1, max: 6, step: .1, v: 4 }, { k: 'sc', label: '边 c = AB', min: 1, max: 6, step: .1, v: 5 }],
  pts: [{ id: 'A', at: 'pt(0,0)', c: 'teal', dx: -12, dy: 14 }, { id: 'B', at: 'pt(sc,0)', c: 'teal', dx: 12, dy: 14 }, { id: 'C', at: 'cc(A,sb,B,sa,1)', c: 'ochre', r: 6, dy: -14, dx: 0 }],
  draw: [{ t: 'circ', at: 'A', r: 'sb', c: 'faint', d: 1, w: 1.2 }, { t: 'circ', at: 'B', r: 'sa', c: 'faint', d: 1, w: 1.2 }, { t: 'poly', p: ['A', 'B', 'C'], f: 'tealF', c: 'teal', w: 2.4 },
    { t: 'ang', v: 'A', a: 'B', b: 'C', c: 'ochre', f: 'ochreF', r: .6 }, { t: 'ang', v: 'B', a: 'C', b: 'A', c: 'blue', f: 'blueF', r: .6 }, { t: 'ang', v: 'C', a: 'A', b: 'B', c: 'teal', f: 'tealF', r: .6 },
    { t: 'text', at: ['3', '3'], a: 'center', size: 18, b: 1, c: 'ochre', s: '两圆不相交:无法构成三角形', if: '!valid(C)' }],
  read: [{ l: '三边', v: '{sa:1}, {sb:1}, {sc:1}' }, { l: '∠A', v: '{angle(A,B,C):1}°' }, { l: '∠B', v: '{angle(B,C,A):1}°' }, { l: '∠C', v: '{angle(C,A,B):1}°' }, { l: '结论', v: "{if(valid(C),'三边定 → 三角形唯一确定','三角不等式不成立')}", ok: 'valid(C)' }] },

/* 八上·等腰三线合一 */
'11-0': { view: [-5, 5, -1.2, 7.2], aspect: .82, axes: 0,
  params: [{ k: 'h', label: '顶点 C 的高度', min: .8, max: 6.5, step: .1, v: 4, hide: 1, play: { speed: 2 } }],
  pts: [{ id: 'A', at: 'pt(-3,0)', c: 'teal', dx: -12, dy: 14 }, { id: 'B', at: 'pt(3,0)', c: 'teal', dx: 12, dy: 14 }, { id: 'C', at: 'pt(0,h)', drag: { y: 'h' }, c: 'ochre', dy: -14, dx: 14 }, { id: 'M', at: 'mid(A,B)', c: 'blue', dy: 18, dx: 0 }],
  draw: [{ t: 'poly', p: ['A', 'B', 'C'], f: 'tealF', c: 'teal', w: 2.4 }, { t: 'seg', a: 'C', b: 'M', c: 'ochre', d: 1, w: 2 }, { t: 'right', v: 'M', a: 'C', b: 'B', s: .3 },
    { t: 'ang', v: 'C', a: 'A', b: 'M', c: 'ochre', f: 'ochreF', r: .9 }, { t: 'ang', v: 'C', a: 'M', b: 'B', c: 'blue', f: 'blueF', r: 1.2 }],
  read: [{ l: 'CA / CB', v: '{dist(C,A)} / {dist(C,B)}', ok: '1' }, { l: 'AM / MB', v: '{dist(A,M)} / {dist(M,B)}', ok: '1' }, { l: '∠ACM / ∠MCB', v: '{angle(C,A,M):1}° / {angle(C,M,B):1}°', ok: '1' }, { l: '∠CMB', v: '{angle(M,C,B):1}°', ok: '1' }] },

/* 八上·折叠(轴对称) */
'11-1': { view: [-8, 8, -5, 6], aspect: .7, axes: 0,
  params: [{ k: 'th', label: '折线方向 θ', min: -80, max: 80, step: 1, v: 20, unit: '°', play: { speed: 25 } }],
  pts: [{ id: 'A', free: [-5, -1], bounds: [-7, 7, -4, 5], step: .5, c: 'teal' }, { id: 'B', free: [-3, 3.5], bounds: [-7, 7, -4, 5], step: .5, c: 'teal' }, { id: 'C', free: [-1.2, .5], bounds: [-7, 7, -4, 5], step: .5, c: 'teal' },
    { id: 'L1', at: 'pt(-sin(th)*9,cos(th)*9)', hide: 1 }, { id: 'L2', at: 'pt(sin(th)*9,-cos(th)*9)', hide: 1 },
    { id: "A'", at: 'mir(A,L1,L2)', c: 'ochre' }, { id: "B'", at: 'mir(B,L1,L2)', c: 'ochre' }, { id: "C'", at: 'mir(C,L1,L2)', c: 'ochre' }, { id: 'M', at: "mid(B,B')", c: 'blue', r: 4, l: '' }],
  draw: [{ t: 'line', a: 'L1', b: 'L2', c: 'ink', w: 2.4, d: 1 }, { t: 'poly', p: ['A', 'B', 'C'], f: 'tealF', c: 'teal' }, { t: 'poly', p: ["A'", "B'", "C'"], f: 'ochreF', c: 'ochre' }, { t: 'seg', a: 'B', b: "B'", d: 1, c: 'soft' }, { t: 'seg', a: 'A', b: "A'", d: 1, c: 'faint' }, { t: 'seg', a: 'C', b: "C'", d: 1, c: 'faint' }],
  read: [{ l: 'BB′ ⟂ 折线', v: "{if(abs((B.x-B'.x)*(L2.x-L1.x)+(B.y-B'.y)*(L2.y-L1.y))<.001,'垂直 ✓','—')}", ok: '1' }, { l: 'BM / MB′', v: "{dist(B,M)} / {dist(M,B')}", ok: '1' }, { l: '结论', v: '对称轴垂直平分对应点连线' }] },

/* 八上·实数与 √2 */
'13-0': { view: [-3.6, 3.6, -1.3, 3.3], aspect: .6, grid: 0, nline: 1,
  params: [{ k: 'u', label: '旋转到数轴', min: 0, max: 1, step: .01, v: 0, play: { speed: .3 } }],
  pts: [{ id: 'D1', at: 'pt(1.41421356*cos(45*(1-u)),1.41421356*sin(45*(1-u)))', c: 'ochre', l: '' }, { id: 'D2', at: 'pt(2.2360679*cos(116.565+63.435*u),2.2360679*sin(116.565+63.435*u))', c: 'blue', l: '' }],
  draw: [{ t: 'poly', p: [['0', '0'], ['1', '0'], ['1', '1'], ['0', '1']], f: 'ochreF', c: 'ochre' }, { t: 'poly', p: [['-1', '0'], ['0', '0'], ['0', '2'], ['-1', '2']], f: 'blueF', c: 'blue' },
    { t: 'seg', a: ['0', '0'], b: 'D1', c: 'ochre', w: 3 }, { t: 'seg', a: ['0', '0'], b: 'D2', c: 'blue', w: 3 },
    { t: 'arc', at: ['0', '0'], r: 1.41421356, a0: '45*(1-u)', a1: '45', c: 'ochre', d: 1, w: 1.8 }, { t: 'arc', at: ['0', '0'], r: 2.2360679, a0: '116.565', a1: '116.565+63.435*u', c: 'blue', d: 1, w: 1.8 },
    { t: 'text', at: ['1.41421356', '0'], s: '√2', c: 'ochre', b: 1, size: 16, a: 'center', dy: -16, if: 'u>.98' }, { t: 'text', at: ['-2.2360679', '0'], s: '−√5', c: 'blue', b: 1, size: 16, a: 'center', dy: -16, if: 'u>.98' },
    { t: 'text', at: ['.5', '.5'], s: '1', a: 'center', c: 'ochre', b: 1 }, { t: 'text', at: ['-.5', '1'], s: '1×2', a: 'center', c: 'blue', b: 1 }],
  read: [{ l: '红线(1×1 的对角线)', v: '√2 ≈ 1.4142' }, { l: '蓝线(1×2 的对角线)', v: '√5 ≈ 2.2361' }, { l: '结论', v: "{if(u>.98,'无理数在数轴上有确定位置','拖动进度,把对角线转到数轴上')}", ok: 'u>.98' }] },

/* 八上·象限与坐标 */
'14-0': { view: [-6, 6, -6, 6], aspect: .86, axes: 1,
  pts: [{ id: 'P', free: [2.5, 3], bounds: [-5.5, 5.5, -5.5, 5.5], step: .5, c: 'ochre', dx: 12, dy: -12 }],
  draw: [{ t: 'poly', p: [['0', '0'], ['6', '0'], ['6', '6'], ['0', '6']], f: 'tealF', if: 'P.x>0&&P.y>0' }, { t: 'poly', p: [['0', '0'], ['-6', '0'], ['-6', '6'], ['0', '6']], f: 'tealF', if: 'P.x<0&&P.y>0' },
    { t: 'poly', p: [['0', '0'], ['-6', '0'], ['-6', '-6'], ['0', '-6']], f: 'tealF', if: 'P.x<0&&P.y<0' }, { t: 'poly', p: [['0', '0'], ['6', '0'], ['6', '-6'], ['0', '-6']], f: 'tealF', if: 'P.x>0&&P.y<0' },
    { t: 'text', at: ['4.5', '5.3'], s: 'Ⅰ', size: 22, b: 1, c: 'faint' }, { t: 'text', at: ['-4.9', '5.3'], s: 'Ⅱ', size: 22, b: 1, c: 'faint' }, { t: 'text', at: ['-4.9', '-5.3'], s: 'Ⅲ', size: 22, b: 1, c: 'faint' }, { t: 'text', at: ['4.5', '-5.3'], s: 'Ⅳ', size: 22, b: 1, c: 'faint' },
    { t: 'seg', a: 'P', b: 'pt(P.x,0)', d: 1, c: 'teal', w: 2 }, { t: 'seg', a: 'P', b: 'pt(0,P.y)', d: 1, c: 'teal', w: 2 }],
  read: [{ l: 'P 的坐标', v: '({P.x:1}, {P.y:1})' }, { l: '到 x 轴的距离 |b|', v: '{abs(P.y):1}' }, { l: '到 y 轴的距离 |a|', v: '{abs(P.x):1}' }, { l: '所在位置', v: "{if(P.x==0||P.y==0,'在坐标轴上(不属于任何象限)',if(P.x>0,if(P.y>0,'第一象限 (+,+)','第四象限 (+,−)'),if(P.y>0,'第二象限 (−,+)','第三象限 (−,−)')))}", ok: '1' }] },

/* 八上·动点轨迹 */
'14-1': { view: [-6, 6, -2, 7], aspect: .7, axes: 1,
  params: [{ k: 'px', label: 'P 的横坐标', min: -5, max: 5, step: .1, v: -2, hide: 1, play: { speed: 2 } }, { k: 'th', label: 'P 在圆上的角度', min: 0, max: 360, step: 1, v: 60, unit: '°', hide: 1 }],
  checks: [{ k: 'circ', label: 'P 改为沿圆运动', v: 0 }, { k: 'loc', label: '显示 M 的轨迹', v: 1 }],
  pts: [{ id: 'B', at: 'pt(1,0)', c: 'teal', dx: 12, dy: 14 }, { id: 'O3', at: 'pt(0,3)', hide: 1 }, { id: 'P1', at: 'pt(px,4)', drag: { x: 'px' }, c: 'blue', if: '!circ', l: 'P', dy: -14, dx: 0 }, { id: 'P2', at: 'pt(2*cos(th),3+2*sin(th))', drag: { ang: 'th', c: 'O3' }, c: 'blue', if: 'circ', l: 'P', dx: 12, dy: -12 },
    { id: 'M', at: 'mid(if(circ,P2,P1),B)', c: 'ochre', r: 6, dx: 12, dy: 14 }],
  draw: [{ t: 'line', a: ['0', '4'], b: ['1', '4'], c: 'blue', d: 1, w: 1.4, if: '!circ' }, { t: 'circ', at: 'O3', r: 2, c: 'blue', d: 1, w: 1.4, if: 'circ' },
    { t: 'line', a: ['0', '2'], b: ['1', '2'], c: 'ochre', w: 3, if: '!circ&&loc' }, { t: 'circ', at: ['.5', '1.5'], r: 1, c: 'ochre', w: 3, if: 'circ&&loc' },
    { t: 'seg', a: 'if(circ,P2,P1)', b: 'B', d: 1, c: 'soft' }],
  read: [{ l: 'M 的坐标', v: '({M.x:2}, {M.y:2})' }, { l: 'M 的轨迹', v: "{if(circ,'以 (0.5,1.5) 为圆心、半径 1 的圆','平行于 x 轴的直线 y = 2')}", ok: '1' }] },

/* 八上·勾股最短路径:两树小鸟 */
'16-0': { view: [-2, 14, -1.5, 11.5], aspect: .8, axes: 0,
  params: [{ k: 'd', label: '两树水平距离 d', min: 3, max: 12, step: .5, v: 8, hide: 1, play: { speed: 2 } }],
  pts: [{ id: 'G1', at: 'pt(0,0)', hide: 1 }, { id: 'TA', at: 'pt(0,10)', c: 'ochre', l: '树梢 A', dx: -20, dy: -14 }, { id: 'TB', at: 'pt(d,4)', c: 'ochre', drag: { x: 'd' }, l: '树梢 B', dy: -16, dx: 0 }, { id: 'H', at: 'pt(0,4)', hide: 1 }],
  draw: [{ t: 'seg', a: ['-2', '0'], b: ['14', '0'], c: 'faint', w: 2 }, { t: 'seg', a: ['0', '0'], b: ['0', '10'], c: 'soft', w: 7 }, { t: 'seg', a: ['d', '0'], b: ['d', '4'], c: 'soft', w: 7 }, { t: 'circ', at: ['0', '10'], r: .9, f: 'tealF', c: 'teal' }, { t: 'circ', at: ['d', '4'], r: .9, f: 'tealF', c: 'teal' },
    { t: 'seg', a: 'TA', b: 'H', c: 'blue', d: 1 }, { t: 'seg', a: 'H', b: 'TB', c: 'blue', d: 1 }, { t: 'right', v: 'H', a: 'TA', b: 'TB', s: .4 }, { t: 'seg', a: 'TA', b: 'TB', c: 'teal', w: 3.4 },
    { t: 'text', at: ['-.3', '7'], s: '10 − 4 = 6', a: 'right', c: 'blue', b: 1 }, { t: 'text', at: ['d/2', '3.6'], s: 'd = {d:1}', a: 'center', c: 'blue', b: 1 }, { t: 'text', at: ['d/2+.6', '7.4'], s: 'c = {sqrt(d*d+36):2}', c: 'teal', b: 1, size: 15 }],
  read: [{ l: '直角边', v: '6 和 {d:1}' }, { l: '最短飞行距离 c', v: '√(6² + {d:1}²) = {sqrt(d*d+36):2}', ok: '1' }, { l: '本题(d = 8)', v: '√(36+64) = 10 米' }] },

/* 八上·勾股面积:三个正方形 */
'16-1': { view: [-7, 11, -6, 10], aspect: .9, axes: 0,
  params: [{ k: 'Sa', label: '正方形 a 的面积', min: 1, max: 20, step: 1, v: 5 }, { k: 'Sc', label: '正方形 c 的面积', min: 1, max: 20, step: 1, v: 12 }],
  pts: [{ id: 'C', at: 'pt(0,0)', hide: 1 }, { id: 'A', at: 'pt(sqrt(Sa),0)', c: 'teal', dy: 16, dx: 10 }, { id: 'B', at: 'pt(0,sqrt(Sc))', c: 'teal', dy: -14, dx: 14 }],
  draw: [{ t: 'sq', a: 'C', b: 'A', f: 'tealF', c: 'teal', label: 'a = {Sa}' }, { t: 'sq', a: 'B', b: 'C', f: 'blueF', c: 'blue', label: 'c = {Sc}' }, { t: 'sq', a: 'A', b: 'B', f: 'ochreF', c: 'ochre', label: 'b = {Sa+Sc}' },
    { t: 'poly', p: ['C', 'A', 'B'], f: 'grayF', c: 'ink', w: 2.4 }, { t: 'right', v: 'C', a: 'A', b: 'B', s: .35 }],
  read: [{ l: '面积 a', v: '{Sa}' }, { l: '面积 c', v: '{Sc}' }, { l: 'b = a + c', v: '{Sa} + {Sc} = {Sa+Sc}', ok: '1' }, { l: '依据', v: '勾股定理的面积意义' }] },

/* 八上·将军饮马变形(压轴) */
'16-2': { view: [-9, 9, -2.5, 14], aspect: .9, axes: 0,
  params: [{ k: 'u', label: 'P 在 EF 上的位置', min: 0, max: 1, step: .005, v: .15, hide: 1, play: { speed: .35 } }],
  pts: [{ id: 'A', at: 'pt(0,12)', c: 'teal', dy: -14, dx: 0 }, { id: 'B', at: 'pt(-5,0)', c: 'teal', dx: -12, dy: 14 }, { id: 'C', at: 'pt(5,0)', c: 'teal', dx: 12, dy: 14 }, { id: 'D', at: 'pt(0,0)', c: 'teal', dy: 18, dx: 0 },
    { id: 'E', at: 'mid(A,B)', c: 'blue', dx: -14, dy: -6 }, { id: 'Ep', at: 'rot(B,E,90)', hide: 1 }, { id: 'F', at: 'inter(E,Ep,A,C)', c: 'blue', dx: 14, dy: -6 },
    { id: 'P', at: 'lerp(E,F,u)', drag: { seg: ['E', 'F', 'u'] }, c: 'ochre', r: 7, dx: 12, dy: 14 }, { id: 'X', at: 'inter(E,F,A,D)', c: 'ink', hollow: 1, l: '最优', dx: 24, dy: 4 }],
  draw: [{ t: 'poly', p: ['A', 'B', 'C'], f: 'tealF', c: 'teal', w: 2.4 }, { t: 'seg', a: 'A', b: 'D', c: 'soft', d: 1 }, { t: 'seg', a: 'E', b: 'F', c: 'blue', w: 2.4 }, { t: 'seg', a: 'P', b: 'B', c: 'ochre', w: 3 }, { t: 'seg', a: 'P', b: 'D', c: 'ochre', w: 3 }, { t: 'seg', a: 'P', b: 'A', c: 'faint', d: 1 }],
  read: [{ l: 'PB (= PA)', v: '{dist(P,B)}' }, { l: 'PD', v: '{dist(P,D)}' }, { l: 'PB + PD', v: '{dist(P,B)+dist(P,D)}', ok: 'dist(P,B)+dist(P,D)<12.03' }, { l: '最小值 = AD', v: '12 (S=60 ⇒ AD = 12)' }, { l: '状态', v: "{if(dist(P,B)+dist(P,D)<12.03,'P 已落在 AD 上:取到最小 12 ✓','拖动 P,让 P、A、D 三点共线')}" }] },

/* 八上·台风影响(应用压轴) */
'16-3': { view: [-420, 320, -260, 360], aspect: .86, grid: 1, gridStep: 100, axes: 0,
  params: [{ k: 't', label: '时间 t(小时)', min: 0, max: 16, step: .1, v: 2, unit: ' h', play: { speed: 1.6 } }],
  pts: [{ id: 'A', at: 'pt(0,0)', c: 'teal', r: 7, dx: 14, dy: 16 }, { id: 'B', at: 'pt(-320,0)', c: 'blue', dx: -4, dy: 18 }, { id: 'Bf', at: 'pt(-320+900*.8660254,450)', hide: 1 }, { id: 'T', at: 'pt(-320+40*t*.8660254,40*t*.5)', c: 'ochre', r: 7, drag: { seg: ['B', 'Bf', 't', 40] }, l: '台风中心', dx: -14, dy: -16 }, { id: 'H', at: 'foot(A,B,Bf)', c: 'ink', r: 4, l: 'H', dx: 12, dy: -12 }],
  draw: [{ t: 'seg', a: 'B', b: 'A', c: 'faint', d: 1 }, { t: 'line', a: 'B', b: 'Bf', c: 'ochre', w: 2.4 }, { t: 'circ', at: 'T', r: 200, f: 'ochreF', c: 'ochre', w: 2 }, { t: 'seg', a: 'A', b: 'H', c: 'blue', d: 1, w: 2 }, { t: 'seg', a: 'A', b: 'T', c: 'teal', w: 2.2, d: 1 },
    { t: 'ang', v: 'B', a: 'A', b: 'Bf', c: 'blue', f: 'blueF', r: 60 }, { t: 'text', at: ['-300', '-40'], s: '北偏东 60°', c: 'soft', size: 12 }],
  read: [{ l: '台风中心到 A 城', v: '{dist(A,T):0} km', ok: 'dist(A,T)<=200' }, { l: 'A 城', v: "{if(dist(A,T)<=200,'正在受影响','不受影响')}", ok: 'dist(A,T)<=200' }, { l: 'A 到路线的最短距离 AH', v: '{dist(A,H):0} km = 320·sin30°' }, { l: '受影响时长', v: '2√(200²−{dist(A,H):0}²) ÷ 40 = {2*sqrt(200*200-dist(A,H)^2)/40:1} h', ok: '1' }] },

/* 八下·平行四边形 */
'19-0': { view: [-8, 9, -4.2, 6], aspect: .6, axes: 0,
  pts: [{ id: 'A', at: 'pt(-3,-1.5)', c: 'teal', dx: -12, dy: 14 }, { id: 'B', at: 'pt(2,-1.5)', c: 'teal', dx: 12, dy: 14 }, { id: 'C', free: [4.5, 2], bounds: [-1, 8, -3.8, 5.5], step: .5, c: 'ochre', dx: 12, dy: -12 }, { id: 'D', at: 'pt(A.x+C.x-B.x,A.y+C.y-B.y)', c: 'teal', dx: -12, dy: -12 }, { id: 'O', at: 'mid(A,C)', c: 'blue', r: 4, dx: 12, dy: 14 }],
  draw: [{ t: 'poly', p: ['A', 'B', 'C', 'D'], f: 'tealF', c: 'teal', w: 2.4 }, { t: 'seg', a: 'A', b: 'C', c: 'blue', d: 1 }, { t: 'seg', a: 'B', b: 'D', c: 'blue', d: 1 }],
  read: [{ l: 'AB / CD', v: '{dist(A,B)} / {dist(C,D)}', ok: '1' }, { l: 'BC / AD', v: '{dist(B,C)} / {dist(A,D)}', ok: '1' }, { l: 'AO / OC', v: '{dist(A,O)} / {dist(O,C)}', ok: '1' }, { l: '形状', v: "{if(abs(angle(B,A,C)-90)<1,if(abs(dist(A,B)-dist(B,C))<.05,'正方形','矩形'),if(abs(dist(A,B)-dist(B,C))<.05,'菱形','平行四边形'))}" }] },

/* 八下·矩形 */
'19-1': { view: [-6, 6, -4.5, 4.5], aspect: .75, axes: 0,
  params: [{ k: 'b', label: '宽 b', min: 1, max: 8, step: .1, v: 5 }, { k: 'h', label: '高 h', min: 1, max: 6, step: .1, v: 3 }],
  checks: [{ k: 'cir', label: '显示外接圆', v: 1 }],
  pts: [{ id: 'A', at: 'pt(-b/2,-h/2)', c: 'teal', dx: -12, dy: 14 }, { id: 'B', at: 'pt(b/2,-h/2)', c: 'teal', dx: 12, dy: 14 }, { id: 'C', at: 'pt(b/2,h/2)', c: 'teal', dx: 12, dy: -12 }, { id: 'D', at: 'pt(-b/2,h/2)', c: 'teal', dx: -12, dy: -12 }, { id: 'O', at: 'pt(0,0)', c: 'ochre', r: 4, dx: 10, dy: 14 }],
  draw: [{ t: 'circ', at: 'O', r: 'sqrt(b*b+h*h)/2', c: 'ochre', d: 1, w: 1.6, if: 'cir' }, { t: 'poly', p: ['A', 'B', 'C', 'D'], f: 'tealF', c: 'teal', w: 2.4 }, { t: 'seg', a: 'A', b: 'C', c: 'ochre' }, { t: 'seg', a: 'B', b: 'D', c: 'ochre' }, { t: 'right', v: 'A', a: 'B', b: 'D', s: .3 }],
  read: [{ l: 'AC / BD', v: '{dist(A,C)} / {dist(B,D)}', ok: '1' }, { l: '√(b²+h²)', v: '{sqrt(b*b+h*h)}', ok: '1' }, { l: 'OA=OB=OC=OD', v: '{dist(O,A)}' }, { l: '形状', v: "{if(abs(b-h)<.05,'正方形','矩形')}" }] },

/* 八下·菱形 */
'19-2': { view: [-5, 10, -2, 6.5], aspect: .56, axes: 0,
  params: [{ k: 'ph', label: '∠A', min: 25, max: 155, step: 1, v: 65, unit: '°', hide: 1, play: { speed: 20 } }],
  pts: [{ id: 'A', at: 'pt(0,0)', c: 'teal', dx: -12, dy: 14 }, { id: 'B', at: 'pt(4,0)', c: 'teal', dx: 12, dy: 14 }, { id: 'D', at: 'pt(4*cos(ph),4*sin(ph))', drag: { ang: 'ph', c: 'A' }, c: 'ochre', dx: -12, dy: -12 }, { id: 'C', at: 'pt(B.x+D.x,B.y+D.y)', c: 'teal', dx: 12, dy: -12 }, { id: 'O', at: 'mid(A,C)', c: 'blue', r: 4, dx: 12, dy: 14 }],
  draw: [{ t: 'poly', p: ['A', 'B', 'C', 'D'], f: 'tealF', c: 'teal', w: 2.4 }, { t: 'seg', a: 'A', b: 'C', c: 'blue' }, { t: 'seg', a: 'B', b: 'D', c: 'blue' }, { t: 'right', v: 'O', a: 'C', b: 'B', s: .3 }, { t: 'ang', v: 'A', a: 'B', b: 'D', c: 'ochre', f: 'ochreF', r: .8 }],
  read: [{ l: '对角线夹角 ∠AOB', v: '{angle(O,A,B):1}°', ok: '1' }, { l: 'AO / OC', v: '{dist(A,O)} / {dist(O,C)}', ok: '1' }, { l: 'BO / OD', v: '{dist(B,O)} / {dist(O,D)}', ok: '1' }, { l: '∠A', v: '{ph:0}°' }, { l: '形状', v: "{if(abs(ph-90)<1,'正方形','菱形')}" }] },

/* 八下·反比例函数 */
'21-0': { view: [-8, 8, -6, 6], aspect: .75, axes: 1,
  params: [{ k: 'k', label: 'k', min: -6, max: 6, step: .1, v: 2, play: { speed: 2 } }, { k: 'px', label: 'P 的横坐标', min: -7, max: 7, step: .1, v: 1.5, hide: 1 }],
  pts: [{ id: 'P', at: 'if(abs(px)<.1,pt(nan,nan),pt(px,k/px))', drag: { x: 'px' }, c: 'ochre', dx: 12, dy: -12 }],
  draw: [{ t: 'poly', p: [['0', '0'], 'pt(P.x,0)', 'P', 'pt(0,P.y)'], f: 'tealF', c: 'teal', w: 1.6 }, { t: 'fn', f: 'k/x', c: 'blue', w: 3 }],
  read: [{ l: '解析式', v: 'y = {k:1} / x' }, { l: '象限', v: "{if(k>0,'一、三象限(y 随 x 增大而减小)',if(k<0,'二、四象限(y 随 x 增大而增大)','k=0:不是反比例函数'))}" }, { l: 'x·y', v: '{P.x*P.y:2}', ok: 'valid(P)' }, { l: '矩形面积 |k|', v: '{abs(k):2}', ok: 'valid(P)' }] },

/* 九上·切线的性质 */
'24-1': { view: [-5.5, 5.5, -4, 4], aspect: .74, axes: 0,
  params: [{ k: 'th', label: '切点 A 的位置', min: 0, max: 360, step: 1, v: 50, unit: '°', hide: 1, play: { speed: 40, wrap: 1 } }],
  pts: [{ id: 'O', at: 'pt(0,0)', c: 'ink', r: 4, dx: -12, dy: 14 }, { id: 'A', at: 'pt(2.5*cos(th),2.5*sin(th))', drag: { ang: 'th', c: 'O' }, c: 'ochre', dx: 14, dy: -10 }, { id: 'T1', at: 'rot(O,A,90)', hide: 1 }, { id: 'T2', at: 'rot(O,A,-90)', hide: 1 }],
  draw: [{ t: 'circ', at: 'O', r: 2.5, f: 'tealF', c: 'teal', w: 2.4 }, { t: 'seg', a: 'O', b: 'A', c: 'ochre', w: 3 }, { t: 'line', a: 'T1', b: 'T2', c: 'blue', w: 2.6 }, { t: 'right', v: 'A', a: 'O', b: 'T1', s: .35 }],
  read: [{ l: '∠OAT(半径与切线)', v: '{angle(A,O,T1):1}°', ok: '1' }, { l: '半径 r', v: '2.5' }, { l: 'O 到切线的距离', v: '{dist(O,foot(O,T1,T2)):2}', ok: '1' }, { l: '结论', v: '切线垂直于过切点的半径' }] },

/* 九上·直线与圆的位置 */
'24-2': { view: [-6, 6, -4.6, 6], aspect: .88, axes: 0,
  params: [{ k: 'd', label: '圆心到直线的距离 d', min: 0, max: 5, step: .05, v: 1.5, hide: 1, play: { speed: .9 } }, { k: 'r', label: '半径 r', min: 1, max: 4, step: .1, v: 2.5 }],
  pts: [{ id: 'O', at: 'pt(0,0)', c: 'ink', r: 4, dx: -12, dy: 14 }, { id: 'H', at: 'pt(0,d)', drag: { y: 'd' }, c: 'ochre', dx: 14, dy: 14 }, { id: 'E', at: 'if(d<=r+.001,pt(-sqrt(max(r*r-d*d,0)),d),pt(nan,nan))', c: 'blue', dx: -12, dy: -10 }, { id: 'F', at: 'if(d<=r+.001,pt(sqrt(max(r*r-d*d,0)),d),pt(nan,nan))', c: 'blue', dx: 12, dy: -10 }],
  draw: [{ t: 'circ', at: 'O', r: 'r', f: 'tealF', c: 'teal', w: 2.4 }, { t: 'line', a: 'H', b: 'pt(1,d)', c: 'ochre', w: 2.6 }, { t: 'seg', a: 'O', b: 'H', c: 'soft', d: 1 }],
  read: [{ l: 'd 与 r', v: 'd = {d:2},r = {r:1}' }, { l: '位置关系', v: "{if(abs(d-r)<.03,'相切(d = r)',if(d<r,'相交(d < r)','相离(d > r)'))}", ok: 'abs(d-r)<.03' }, { l: '公共点个数', v: "{if(abs(d-r)<.03,1,if(d<r,2,0))}" }] },

/* 九下·位似 */
'26-0': { view: [-4, 12, -3, 9], aspect: .76, axes: 0,
  params: [{ k: 'k', label: '位似比 k', min: .4, max: 2, step: .05, v: 1.5, play: { speed: .5 } }],
  pts: [{ id: 'O', free: [-1.5, -1], bounds: [-3, 3, -2.5, 3], step: .5, c: 'ink', dx: -12, dy: 14 }, { id: 'A', at: 'pt(2,1)', c: 'teal', dx: -4, dy: 16 }, { id: 'B', at: 'pt(5,1)', c: 'teal', dx: 4, dy: 16 }, { id: 'C', at: 'pt(3,3.5)', c: 'teal', dx: -12, dy: -8 },
    { id: "A'", at: 'lerp(O,A,k)', c: 'ochre' }, { id: "B'", at: 'lerp(O,B,k)', c: 'ochre' }, { id: "C'", at: 'lerp(O,C,k)', c: 'ochre' }],
  draw: [{ t: 'ray', a: 'O', b: "A'", c: 'faint', d: 1 }, { t: 'ray', a: 'O', b: "B'", c: 'faint', d: 1 }, { t: 'ray', a: 'O', b: "C'", c: 'faint', d: 1 }, { t: 'poly', p: ['A', 'B', 'C'], f: 'tealF', c: 'teal' }, { t: 'poly', p: ["A'", "B'", "C'"], f: 'ochreF', c: 'ochre' }],
  read: [{ l: "A′B′ / AB", v: "{dist(A',B')/dist(A,B):2}", ok: '1' }, { l: '位似比 k', v: '{k:2}' }, { l: '面积比 S′/S', v: "{area(A',B',C')/area(A,B,C):2} = k²" }, { l: '形状', v: "{if(abs(k-1)<.03,'k=1:图形重合,全等是相似的特例','形状不变,大小改变')}" }] },

/* 九下·旋转变换 */
'28-0': { view: [-7, 7, -5, 6], aspect: .72, axes: 0,
  params: [{ k: 'th', label: '旋转角 θ', min: -180, max: 180, step: 1, v: 60, unit: '°', play: { speed: 50 } }],
  pts: [{ id: 'O', free: [0, 0], bounds: [-3, 3, -3, 3], step: .5, c: 'ink', dx: -12, dy: 14 }, { id: 'A', at: 'pt(3,1)', c: 'teal' }, { id: 'B', at: 'pt(5.5,2)', c: 'teal' }, { id: 'C', at: 'pt(3.5,4)', c: 'teal' },
    { id: "A'", at: 'rot(A,O,th)', c: 'ochre' }, { id: "B'", at: 'rot(B,O,th)', c: 'ochre' }, { id: "C'", at: 'rot(C,O,th)', c: 'ochre' }],
  draw: [{ t: 'arc', at: 'O', r: 'dist(O,A)', a0: 'min(atan2(A.y-O.y,A.x-O.x),atan2(A.y-O.y,A.x-O.x)+th)', a1: 'max(atan2(A.y-O.y,A.x-O.x),atan2(A.y-O.y,A.x-O.x)+th)', c: 'blue', d: 1, w: 1.8 },
    { t: 'seg', a: 'O', b: 'A', c: 'soft', d: 1 }, { t: 'seg', a: 'O', b: "A'", c: 'soft', d: 1 }, { t: 'poly', p: ['A', 'B', 'C'], f: 'tealF', c: 'teal' }, { t: 'poly', p: ["A'", "B'", "C'"], f: 'ochreF', c: 'ochre' }],
  read: [{ l: 'OA / OA′', v: "{dist(O,A)} / {dist(O,A')}", ok: '1' }, { l: '∠AOA′', v: "{angle(O,A,A'):0}°", ok: '1' }, { l: '旋转角 θ', v: '{th:0}°(负 = 顺时针)' }, { l: '结论', v: "{if(abs(abs(th)-180)<1,'θ=180°:关于 O 中心对称','对应点到 O 距离相等,夹角 = θ')}" }] },

/* ───── 新增 ───── */
/* 七下·整式乘法:完全平方公式 */
'7-0': { view: [-1, 9.5, -1.2, 9.5], aspect: .9, axes: 0, grid: 0,
  params: [{ k: 'a', label: 'a', min: 1, max: 6, step: .1, v: 3.5 }, { k: 'b', label: 'b', min: .5, max: 4, step: .1, v: 2 }],
  pts: [{ id: 'S', at: 'pt(a+b,a+b)', hide: 1 }],
  draw: [{ t: 'poly', p: [['0', '0'], 'pt(a,0)', 'pt(a,a)', 'pt(0,a)'], f: 'tealF', c: 'teal' }, { t: 'poly', p: ['pt(a,a)', 'pt(a+b,a)', 'pt(a+b,a+b)', 'pt(a,a+b)'], f: 'ochreF', c: 'ochre' },
    { t: 'poly', p: ['pt(a,0)', 'pt(a+b,0)', 'pt(a+b,a)', 'pt(a,a)'], f: 'blueF', c: 'blue' }, { t: 'poly', p: ['pt(0,a)', 'pt(a,a)', 'pt(a,a+b)', 'pt(0,a+b)'], f: 'blueF', c: 'blue' },
    { t: 'text', at: ['a/2', 'a/2'], s: 'a²', a: 'center', c: 'teal', b: 1, size: 20 }, { t: 'text', at: ['a+b/2', 'a+b/2'], s: 'b²', a: 'center', c: 'ochre', b: 1, size: 18 }, { t: 'text', at: ['a+b/2', 'a/2'], s: 'ab', a: 'center', c: 'blue', b: 1, size: 18 }, { t: 'text', at: ['a/2', 'a+b/2'], s: 'ab', a: 'center', c: 'blue', b: 1, size: 18 },
    { t: 'text', at: ['a/2', '-.5'], s: 'a', a: 'center', b: 1 }, { t: 'text', at: ['a+b/2', '-.5'], s: 'b', a: 'center', b: 1 }, { t: 'text', at: ['(a+b)/2', '-1'], s: '边长 a + b', a: 'center', c: 'soft' }],
  read: [{ l: '(a + b)²', v: '{(a+b)^2:2}' }, { l: 'a² + 2ab + b²', v: '{a*a+2*a*b+b*b:2}', ok: '1' }, { l: '四块面积', v: 'a² + ab + ab + b²' }] },

/* 九上·一元二次方程:根与判别式 */
'23-0': { view: [-8, 8, -7, 8], aspect: .8, axes: 1,
  params: [{ k: 'p', label: 'p(一次项系数)', min: -6, max: 6, step: .1, v: -2, play: { speed: 1.5 } }, { k: 'q', label: 'q(常数项)', min: -6, max: 6, step: .1, v: -3 }],
  pts: [{ id: 'X1', at: 'if(p*p-4*q>=0,pt((-p-sqrt(p*p-4*q))/2,0),pt(nan,nan))', c: 'ochre', r: 7, l: 'x₁', dy: 18, dx: 0 }, { id: 'X2', at: 'if(p*p-4*q>=0,pt((-p+sqrt(p*p-4*q))/2,0),pt(nan,nan))', c: 'ochre', r: 7, l: 'x₂', dy: 18, dx: 0 }, { id: 'V', at: 'pt(-p/2,q-p*p/4)', c: 'teal', l: '顶点', dx: 14, dy: 16 }],
  draw: [{ t: 'fn', f: 'x*x+p*x+q', c: 'teal', w: 3 }, { t: 'line', a: 'V', b: 'pt(-p/2,10)', c: 'soft', d: 1 }],
  read: [{ l: '方程', v: 'x² + ({p:1})x + ({q:1}) = 0' }, { l: 'Δ = p² − 4q', v: '{p*p-4*q:2}', ok: 'p*p-4*q>0' }, { l: '根的情况', v: "{if(p*p-4*q>.0001,'两个不相等实根',if(p*p-4*q>-.0001,'两个相等实根','无实数根'))}", ok: 'p*p-4*q>-.0001' }, { l: '根', v: "{if(p*p-4*q>=0,(-p-sqrt(p*p-4*q))/2,'—')} , {if(p*p-4*q>=0,(-p+sqrt(p*p-4*q))/2,'—')}" }, { l: '韦达定理', v: 'x₁+x₂ = {-p:1},x₁x₂ = {q:1}' }] },

/* 八下·二次根式:√S 与正方形边长 */
'22-0': { view: [-1.5, 17, -1.2, 5], aspect: .45, axes: 1, ticks: 0,
  params: [{ k: 'S', label: '面积 S', min: 0, max: 16, step: .5, v: 6, hide: 1, play: { speed: 2.4 } }],
  pts: [{ id: 'P', at: 'pt(S,sqrt(S))', drag: { x: 'S' }, c: 'ochre', r: 7, dx: 12, dy: -14 }],
  draw: [{ t: 'poly', p: [['0', '0'], 'pt(sqrt(S),0)', 'pt(sqrt(S),sqrt(S))', 'pt(0,sqrt(S))'], f: 'tealF', c: 'teal' }, { t: 'fn', f: 'sqrt(x)', x0: 0, c: 'blue', w: 3 }, { t: 'seg', a: 'P', b: 'pt(S,0)', d: 1, c: 'ochre' },
    { t: 'text', at: ['sqrt(S)/2', 'sqrt(S)/2'], s: 'S = {S:1}', a: 'center', c: 'teal', b: 1, size: 14 }],
  read: [{ l: '面积 S', v: '{S:1}' }, { l: '边长 √S', v: '{sqrt(S):3}', ok: 'abs(round(sqrt(S))-sqrt(S))<.0001' }, { l: '(√S)²', v: '{sqrt(S)^2:2}', ok: '1' }, { l: '类型', v: "{if(abs(round(sqrt(S))-sqrt(S))<.0001,'有理数(S 是完全平方数)','无理数(根号不能化尽)')}" }] },

/* ───── 补齐全部剩余章节 ───── */
/* 七上第1章·数学与我们同行:图形规律 3n+1 */
'0-0': { view: [.2, 7.8, -.4, 3.2], aspect: .46, axes: 0, grid: 0,
  params: [{ k: 'n', label: '正方形个数 n', min: 1, max: 6, step: 1, v: 3, play: { speed: 1.5 } }],
  pts: [],
  draw: [
    { t: 'poly', p: [['1', '1'], ['2', '1'], ['2', '2'], ['1', '2']], f: 'tealF' },
    { t: 'seg', a: ['1', '1'], b: ['2', '1'], c: 'teal', w: 4 }, { t: 'seg', a: ['1', '1'], b: ['1', '2'], c: 'teal', w: 4 },
    { t: 'seg', a: ['1', '2'], b: ['2', '2'], c: 'teal', w: 4 }, { t: 'seg', a: ['2', '1'], b: ['2', '2'], c: 'teal', w: 4 },
    { t: 'poly', p: [['2', '1'], ['3', '1'], ['3', '2'], ['2', '2']], f: 'ochreF', if: 'n>=2' },
    { t: 'seg', a: ['2', '2'], b: ['3', '2'], c: 'ochre', w: 4, if: 'n>=2' }, { t: 'seg', a: ['3', '1'], b: ['3', '2'], c: 'ochre', w: 4, if: 'n>=2' }, { t: 'seg', a: ['2', '1'], b: ['3', '1'], c: 'ochre', w: 4, if: 'n>=2' },
    { t: 'poly', p: [['3', '1'], ['4', '1'], ['4', '2'], ['3', '2']], f: 'ochreF', if: 'n>=3' },
    { t: 'seg', a: ['3', '2'], b: ['4', '2'], c: 'ochre', w: 4, if: 'n>=3' }, { t: 'seg', a: ['4', '1'], b: ['4', '2'], c: 'ochre', w: 4, if: 'n>=3' }, { t: 'seg', a: ['3', '1'], b: ['4', '1'], c: 'ochre', w: 4, if: 'n>=3' },
    { t: 'poly', p: [['4', '1'], ['5', '1'], ['5', '2'], ['4', '2']], f: 'ochreF', if: 'n>=4' },
    { t: 'seg', a: ['4', '2'], b: ['5', '2'], c: 'ochre', w: 4, if: 'n>=4' }, { t: 'seg', a: ['5', '1'], b: ['5', '2'], c: 'ochre', w: 4, if: 'n>=4' }, { t: 'seg', a: ['4', '1'], b: ['5', '1'], c: 'ochre', w: 4, if: 'n>=4' },
    { t: 'poly', p: [['5', '1'], ['6', '1'], ['6', '2'], ['5', '2']], f: 'ochreF', if: 'n>=5' },
    { t: 'seg', a: ['5', '2'], b: ['6', '2'], c: 'ochre', w: 4, if: 'n>=5' }, { t: 'seg', a: ['6', '1'], b: ['6', '2'], c: 'ochre', w: 4, if: 'n>=5' }, { t: 'seg', a: ['5', '1'], b: ['6', '1'], c: 'ochre', w: 4, if: 'n>=5' },
    { t: 'poly', p: [['6', '1'], ['7', '1'], ['7', '2'], ['6', '2']], f: 'ochreF', if: 'n>=6' },
    { t: 'seg', a: ['6', '2'], b: ['7', '2'], c: 'ochre', w: 4, if: 'n>=6' }, { t: 'seg', a: ['7', '1'], b: ['7', '2'], c: 'ochre', w: 4, if: 'n>=6' }, { t: 'seg', a: ['6', '1'], b: ['7', '1'], c: 'ochre', w: 4, if: 'n>=6' },
    { t: 'text', at: ['4', '.35'], s: '4 + 3×{n-1:0} = {3*n+1:0} 根', a: 'center', c: 'ink', b: 1, size: 16 }],
  read: [{ l: '正方形个数 n', v: '{n:0}' }, { l: '首格火柴', v: '4' }, { l: '新增火柴', v: '3 × {n-1:0} = {3*(n-1):0}' }, { l: '火柴总数', v: '3n + 1 = {3*n+1:0}', ok: '1' }] },

/* 七上第3章·字母表示数:乘法分配律与合并同类项 */
'2-0': { view: [-1.2, 11, -1.5, 5], aspect: .56, axes: 0, grid: 0,
  params: [{ k: 'm', label: '高 m', min: 1, max: 4, step: .2, v: 2.5 }, { k: 'a', label: '宽 a', min: 1, max: 5, step: .2, v: 3 }, { k: 'b', label: '宽 b', min: 1, max: 5, step: .2, v: 2 }],
  pts: [],
  draw: [{ t: 'poly', p: [['0', '0'], 'pt(a,0)', 'pt(a,m)', 'pt(0,m)'], f: 'tealF', c: 'teal' },
    { t: 'poly', p: ['pt(a,0)', 'pt(a+b,0)', 'pt(a+b,m)', 'pt(a,m)'], f: 'ochreF', c: 'ochre' },
    { t: 'text', at: ['a/2', 'm/2'], s: 'ma = {m*a:2}', a: 'center', c: 'teal', b: 1, size: 15 },
    { t: 'text', at: ['a+b/2', 'm/2'], s: 'mb = {m*b:2}', a: 'center', c: 'ochre', b: 1, size: 15 },
    { t: 'text', at: ['-.3', 'm/2'], s: 'm={m:1}', a: 'right', b: 1 },
    { t: 'text', at: ['a/2', '-.4'], s: 'a={a:1}', a: 'center', c: 'teal', b: 1 },
    { t: 'text', at: ['a+b/2', '-.4'], s: 'b={b:1}', a: 'center', c: 'ochre', b: 1 },
    { t: 'text', at: ['(a+b)/2', '-1'], s: '总宽 a + b = {a+b:1}', a: 'center', c: 'soft' }],
  read: [{ l: 'ma', v: '{m*a:2}' }, { l: 'mb', v: '{m*b:2}' }, { l: 'ma + mb', v: '{m*a+m*b:2}' }, { l: 'm(a + b)', v: '{m*(a+b):2}', ok: '1' }] },

/* 七下第6章·平行线与截线:三线八角 */
'5-2': { view: [-5.5, 5.5, -2, 4.2], aspect: .56, axes: 0,
  params: [{ k: 'th', label: '截线倾角 θ', min: 35, max: 145, step: 1, v: 60, unit: '°', play: { speed: 24 } }, { k: 'da', label: '上直线偏转 Δα', min: -20, max: 20, step: 1, v: 0, unit: '°' }],
  pts: [{ id: 'P2', at: 'pt(0,0)', c: 'ink', r: 4, l: 'P₂', dx: -14, dy: 14 },
    { id: 'L1o', at: 'pt(0,2)', hide: 1 }, { id: 'L1p', at: 'pt(cos(da),2+sin(da))', hide: 1 }, { id: 'Tp', at: 'pt(cos(th),sin(th))', hide: 1 },
    { id: 'P1', at: 'inter(L1o,L1p,P2,Tp)', c: 'ink', r: 4, l: 'P₁', dx: -14, dy: -12 },
    { id: 'R2', at: 'pt(2,0)', hide: 1 }, { id: 'R1', at: 'pt(P1.x+2*cos(da),P1.y+2*sin(da))', hide: 1 }, { id: 'L1', at: 'pt(P1.x-2*cos(da),P1.y-2*sin(da))', hide: 1 },
    { id: 'Tu', at: 'pt(P1.x+2*cos(th),P1.y+2*sin(th))', hide: 1 }],
  draw: [{ t: 'line', a: 'P2', b: 'R2', c: 'ink', w: 2.2 }, { t: 'line', a: 'L1o', b: 'L1p', c: 'ink', w: 2.2 }, { t: 'line', a: 'P2', b: 'Tp', c: 'soft', w: 2 },
    { t: 'ang', v: 'P1', a: 'R1', b: 'Tu', c: 'teal', f: 'tealF', r: .65 },
    { t: 'ang', v: 'P2', a: 'R2', b: 'P1', c: 'teal', f: 'tealF', r: .65 },
    { t: 'ang', v: 'P1', a: 'L1', b: 'P2', c: 'ochre', f: 'ochreF', r: .55 },
    { t: 'ang', v: 'P1', a: 'R1', b: 'P2', c: 'blue', f: 'blueF', r: .55 }],
  read: [{ l: '位置关系', v: "{if(da==0,'l₁ ∥ l₂(平行)','两直线不平行(Δα ≠ 0)')}", ok: 'da==0' },
    { l: '同位角(青绿)', v: '{angle(P1,R1,Tu):1}° vs {angle(P2,R2,P1):1}°', ok: 'da==0' },
    { l: '内错角(橙 vs 青)', v: '{angle(P1,L1,P2):1}° vs {angle(P2,R2,P1):1}°', ok: 'da==0' },
    { l: '同旁内角之和', v: '{angle(P1,R1,P2)+angle(P2,R2,P1):1}°', ok: 'da==0' }] },

/* 七下第7章·幂的运算 */
'6-0': { view: [-3.2, 4.6, -.8, 9.5], aspect: .74, axes: 1,
  params: [{ k: 'a', label: '底数 a', min: 1.2, max: 2.4, step: .1, v: 2 }, { k: 'm', label: '指数 m', min: -2, max: 3, step: 1, v: 2 }, { k: 'n', label: '指数 n', min: -2, max: 3, step: 1, v: 1 }],
  pts: [{ id: 'P0', at: 'pt(0,1)', c: 'ink', r: 4.5, l: '(0,1)', dx: -36, dy: -10 },
    { id: 'Pm', at: 'pt(m,pow(a,m))', c: 'teal', r: 6, l: 'm', dx: 8, dy: -10 },
    { id: 'Pn', at: 'pt(n,pow(a,n))', c: 'blue', r: 6, l: 'n', dx: -16, dy: -10 },
    { id: 'Pmn', at: 'if(m+n>=-3&&m+n<=4.2,pt(m+n,pow(a,m+n)),pt(nan,nan))', c: 'ochre', r: 6.5, l: 'm+n', dx: 8, dy: -10 }],
  draw: [{ t: 'fn', f: 'pow(a,x)', x0: -3.2, x1: 4.4, c: 'teal', w: 2.8 },
    { t: 'seg', a: 'Pm', b: 'pt(m,0)', c: 'teal', d: 1 }, { t: 'seg', a: 'Pn', b: 'pt(n,0)', c: 'blue', d: 1 }, { t: 'seg', a: 'Pmn', b: 'pt(m+n,0)', c: 'ochre', d: 1 }],
  read: [{ l: 'a^m', v: '{pow(a,m):3}' }, { l: 'a^n', v: '{pow(a,n):3}' }, { l: 'a^m · a^n', v: '{pow(a,m)*pow(a,n):3}' },
    { l: 'a^(m+n)', v: '{pow(a,m+n):3}', ok: '1' }, { l: '零与负指数', v: 'a⁰ = 1, a⁻¹ = {1/a:3}' }] },

/* 七下第8章·整式乘法与因式分解:平方差公式割补证明 */
'7-1': { view: [-.6, 8.8, -.8, 6.2], aspect: .74, axes: 0, grid: 0,
  params: [{ k: 'a', label: '大正方形边长 a', min: 3, max: 5.2, step: .1, v: 4.2 }, { k: 'b', label: '小正方形边长 b', min: .8, max: 2.4, step: .1, v: 1.6 }, { k: 't', label: '割补进度', min: 0, max: 1, step: .02, v: 0, play: { speed: .45 } }],
  pts: [{ id: 'C0', at: 'pt((a-b)/2,a-b/2)', hide: 1 }, { id: 'C1', at: 'pt(a+b/2,(a-b)/2)', hide: 1 },
    { id: 'R0', at: 'rot(pt(0,a-b),C0,-90*t)', hide: 1 }, { id: 'R1', at: 'rot(pt(a-b,a-b),C0,-90*t)', hide: 1 }, { id: 'R2', at: 'rot(pt(a-b,a),C0,-90*t)', hide: 1 }, { id: 'R3', at: 'rot(pt(0,a),C0,-90*t)', hide: 1 },
    { id: 'Q0', at: 'pt(R0.x+t*(C1.x-C0.x),R0.y+t*(C1.y-C0.y))', hide: 1 }, { id: 'Q1', at: 'pt(R1.x+t*(C1.x-C0.x),R1.y+t*(C1.y-C0.y))', hide: 1 },
    { id: 'Q2', at: 'pt(R2.x+t*(C1.x-C0.x),R2.y+t*(C1.y-C0.y))', hide: 1 }, { id: 'Q3', at: 'pt(R3.x+t*(C1.x-C0.x),R3.y+t*(C1.y-C0.y))', hide: 1 }],
  draw: [{ t: 'poly', p: [['0', '0'], 'pt(a,0)', 'pt(a,a-b)', 'pt(0,a-b)'], f: 'tealF', c: 'teal' },
    { t: 'poly', p: ['pt(a-b,a-b)', 'pt(a,a-b)', 'pt(a,a)', 'pt(a-b,a)'], c: 'faint', d: 1, if: 't<.95' },
    { t: 'text', at: ['a-b/2', 'a-b/2'], s: '挖去 b²', a: 'center', c: 'faint', if: 't<.5' },
    { t: 'poly', p: ['Q0', 'Q1', 'Q2', 'Q3'], f: 'ochreF', c: 'ochre' },
    { t: 'text', at: ['a/2', '(a-b)/2'], s: 'a(a−b)', a: 'center', c: 'teal', b: 1 },
    { t: 'text', at: ['a/2', '-.4'], s: 'a={a:1}', a: 'center', c: 'teal', b: 1, if: 't<.95' },
    { t: 'text', at: ['(a+b)/2', '-.4'], s: '长 a+b = {a+b:1}, 宽 a−b = {a-b:1}', a: 'center', c: 'ochre', b: 1, if: 't>=.95' }],
  read: [{ l: 'a² − b²', v: '{a*a-b*b:2}' }, { l: '(a + b)(a − b)', v: '{(a+b)*(a-b):2}', ok: '1' },
    { l: '当前形态', v: "{if(t<.05,'原图:a² 挖去右上角 b²',if(t>.95,'拼合完成:长 (a+b) × 宽 (a−b) 矩形 ✓','拼接移动中…'))}", ok: 't>.95' }] },

/* 八下第7章·数据的收集、整理、描述:条形图与扇形图联动 */
'17-0': { view: [-.2, 13, -.2, 7], aspect: .56, axes: 0, grid: 0,
  params: [{ k: 'v1', label: 'A 组频数', min: 1, max: 20, step: 1, v: 8 }, { k: 'v2', label: 'B 组频数', min: 1, max: 20, step: 1, v: 12 }, { k: 'v3', label: 'C 组频数', min: 1, max: 20, step: 1, v: 6 }, { k: 'v4', label: 'D 组频数', min: 1, max: 20, step: 1, v: 14 }],
  pts: [{ id: 'O', at: 'pt(9.6,3.5)', hide: 1 }, { id: 'T', at: 'pt(v1+v2+v3+v4,0)', hide: 1 }],
  draw: [{ t: 'seg', a: ['.4', '1'], b: ['5.8', '1'], c: 'faint', w: 1.6 },
    { t: 'poly', p: [['.7', '1'], ['1.6', '1'], 'pt(1.6,1+v1*.22)', 'pt(.7,1+v1*.22)'], f: 'tealF', c: 'teal' },
    { t: 'poly', p: [['2', '1'], ['2.9', '1'], 'pt(2.9,1+v2*.22)', 'pt(2,1+v2*.22)'], f: 'ochreF', c: 'ochre' },
    { t: 'poly', p: [['3.3', '1'], ['4.2', '1'], 'pt(4.2,1+v3*.22)', 'pt(3.3,1+v3*.22)'], f: 'blueF', c: 'blue' },
    { t: 'poly', p: [['4.6', '1'], ['5.5', '1'], 'pt(5.5,1+v4*.22)', 'pt(4.6,1+v4*.22)'], f: 'grayF', c: 'ink' },
    { t: 'text', at: ['1.15', '.6'], s: 'A', a: 'center', b: 1, c: 'teal' }, { t: 'text', at: ['2.45', '.6'], s: 'B', a: 'center', b: 1, c: 'ochre' },
    { t: 'text', at: ['3.75', '.6'], s: 'C', a: 'center', b: 1, c: 'blue' }, { t: 'text', at: ['5.05', '.6'], s: 'D', a: 'center', b: 1, c: 'ink' },
    { t: 'text', at: ['1.15', '1.3+v1*.22'], s: '{v1:0}', a: 'center', c: 'teal', b: 1 }, { t: 'text', at: ['2.45', '1.3+v2*.22'], s: '{v2:0}', a: 'center', c: 'ochre', b: 1 },
    { t: 'text', at: ['3.75', '1.3+v3*.22'], s: '{v3:0}', a: 'center', c: 'blue', b: 1 }, { t: 'text', at: ['5.05', '1.3+v4*.22'], s: '{v4:0}', a: 'center', c: 'ink', b: 1 },
    { t: 'arc', at: 'O', r: 2.3, sector: 1, a0: 90, a1: '90+360*v1/T.x', f: 'tealF', c: 'teal' },
    { t: 'arc', at: 'O', r: 2.3, sector: 1, a0: '90+360*v1/T.x', a1: '90+360*(v1+v2)/T.x', f: 'ochreF', c: 'ochre' },
    { t: 'arc', at: 'O', r: 2.3, sector: 1, a0: '90+360*(v1+v2)/T.x', a1: '90+360*(v1+v2+v3)/T.x', f: 'blueF', c: 'blue' },
    { t: 'arc', at: 'O', r: 2.3, sector: 1, a0: '90+360*(v1+v2+v3)/T.x', a1: 450, f: 'grayF', c: 'ink' },
    { t: 'text', at: ['9.6', '.6'], s: '扇形圆心角 = 百分比 × 360°', a: 'center', c: 'soft' }],
  read: [{ l: '总频数 N', v: '{T.x:0}' }, { l: 'A 占比 / 角度', v: '{100*v1/T.x:1}% / {360*v1/T.x:1}°' },
    { l: 'B 占比 / 角度', v: '{100*v2/T.x:1}% / {360*v2/T.x:1}°' }, { l: 'C 占比 / 角度', v: '{100*v3/T.x:1}% / {360*v3/T.x:1}°' }, { l: 'D 占比 / 角度', v: '{100*v4/T.x:1}% / {360*v4/T.x:1}°', ok: '1' }] },

/* 八下第10章·分式:有意义、值为0与渐近线 */
'20-0': { view: [-6, 6, -5, 6], aspect: .82, axes: 1,
  params: [{ k: 'a', label: '分子零点 a', min: -4, max: 4, step: .5, v: 2 }, { k: 'b', label: '分母零点 b', min: -4, max: 4, step: .5, v: -1 }, { k: 'px', label: 'x 位置', min: -5.5, max: 5.5, step: .1, v: .5, hide: 1 }],
  pts: [{ id: 'X', at: 'pt(px,0)', drag: { x: 'px' }, c: 'ink', l: 'x', dx: 0, dy: 18 },
    { id: 'P', at: 'if(abs(px-b)>.08,pt(px,(px-a)/(px-b)),pt(nan,nan))', c: 'ochre', r: 5.5, l: '' },
    { id: 'Z', at: 'if(abs(a-b)>.01,pt(a,0),pt(nan,nan))', c: 'teal', r: 6.5, l: '零点', dy: -16, dx: 0 },
    { id: 'H', at: 'if(abs(a-b)<=.01,pt(b,1),pt(nan,nan))', c: 'ochre', hollow: 1, r: 6, l: '空洞' }],
  draw: [{ t: 'line', a: 'pt(b,-5)', b: 'pt(b,6)', c: 'ochre', d: 1, w: 1.8 }, { t: 'line', a: ['-6', '1'], b: ['6', '1'], c: 'faint', d: 1, w: 1.2 },
    { t: 'fn', f: '(x-a)/(x-b)', c: 'teal', w: 2.8 }, { t: 'seg', a: 'X', b: 'P', c: 'ochre', d: 1 },
    { t: 'text', at: ['b', '5.3'], s: 'x={b:1} 无意义', c: 'ochre', b: 1, dx: 8 }],
  read: [{ l: '分式', v: 'y = (x − {a:1}) / (x − {b:1})' }, { l: '有意义条件', v: 'x ≠ {b:1}' },
    { l: '值为 0 的解', v: "{if(abs(a-b)>.01,'x = ' + a,'无解(分子分母同为 0)')}", ok: 'abs(a-b)>.01' },
    { l: '当前分式值', v: "{if(abs(px-b)>.08,(px-a)/(px-b),'分母为 0:无意义')}", ok: 'abs(px-a)<.06&&abs(a-b)>.01' }] },

/* 九上第1章·一元二次方程:配方法的几何拼图 */
'23-1': { view: [-.8, 8.6, -.8, 6.6], aspect: .78, axes: 0, grid: 0,
  params: [{ k: 'x0', label: '正数 x', min: 1.2, max: 3.4, step: .1, v: 2.4 }, { k: 'p', label: '半系数 p', min: .6, max: 2, step: .1, v: 1.3 }, { k: 't', label: '配方拼图进度', min: 0, max: 1, step: .02, v: 0, play: { speed: .45 } }],
  pts: [{ id: 'C0', at: 'pt(x0+1.5*p,x0/2)', hide: 1 }, { id: 'C1', at: 'pt(x0/2,x0+p/2)', hide: 1 },
    { id: 'R0', at: 'rot(pt(x0+p,0),C0,90*t)', hide: 1 }, { id: 'R1', at: 'rot(pt(x0+2*p,0),C0,90*t)', hide: 1 }, { id: 'R2', at: 'rot(pt(x0+2*p,x0),C0,90*t)', hide: 1 }, { id: 'R3', at: 'rot(pt(x0+p,x0),C0,90*t)', hide: 1 },
    { id: 'Q0', at: 'pt(R0.x+t*(C1.x-C0.x),R0.y+t*(C1.y-C0.y))', hide: 1 }, { id: 'Q1', at: 'pt(R1.x+t*(C1.x-C0.x),R1.y+t*(C1.y-C0.y))', hide: 1 },
    { id: 'Q2', at: 'pt(R2.x+t*(C1.x-C0.x),R2.y+t*(C1.y-C0.y))', hide: 1 }, { id: 'Q3', at: 'pt(R3.x+t*(C1.x-C0.x),R3.y+t*(C1.y-C0.y))', hide: 1 }],
  draw: [{ t: 'poly', p: [['0', '0'], 'pt(x0,0)', 'pt(x0,x0)', 'pt(0,x0)'], f: 'tealF', c: 'teal' },
    { t: 'poly', p: ['pt(x0,0)', 'pt(x0+p,0)', 'pt(x0+p,x0)', 'pt(x0,x0)'], f: 'blueF', c: 'blue' },
    { t: 'poly', p: ['Q0', 'Q1', 'Q2', 'Q3'], f: 'blueF', c: 'blue' },
    { t: 'poly', p: ['pt(x0,x0)', 'pt(x0+p,x0)', 'pt(x0+p,x0+p)', 'pt(x0,x0+p)'], f: 'ochreF', c: 'ochre', if: 't>.9' },
    { t: 'poly', p: ['pt(x0,x0)', 'pt(x0+p,x0)', 'pt(x0+p,x0+p)', 'pt(x0,x0+p)'], c: 'faint', d: 1, if: 't<=.9&&t>.5' },
    { t: 'text', at: ['x0/2', 'x0/2'], s: 'x²', a: 'center', c: 'teal', b: 1, size: 18 },
    { t: 'text', at: ['x0+p/2', 'x0/2'], s: 'px', a: 'center', c: 'blue', b: 1, size: 15 },
    { t: 'text', at: ['x0+p/2', 'x0+p/2'], s: '补 p²', a: 'center', c: 'ochre', b: 1, size: 14, if: 't>.9' }],
  read: [{ l: 'x² + 2px', v: '{x0*x0+2*p*x0:2}' }, { l: '补上的小正方形 p²', v: '{p*p:2}' }, { l: '配成完全平方 (x+p)²', v: '{(x0+p)^2:2}', ok: 't>.9' },
    { l: '状态', v: "{if(t>.9,'已补全为边长 (x+p) 的大正方形 ✓','拖动进度,把 2px 分成两半并补全缺角 p²')}", ok: 't>.9' }] },

/* 九上第2章·圆:扇形弧长与面积 */
'24-3': { view: [-3.8, 3.8, -3.5, 3.5], aspect: .92, axes: 0, grid: 0,
  params: [{ k: 'r', label: '半径 r', min: 1, max: 3, step: .1, v: 2.4 }, { k: 'n', label: '圆心角 n', min: 20, max: 340, step: 5, v: 120, unit: '°', play: { speed: 45 } }],
  pts: [{ id: 'O', at: 'pt(0,0)', c: 'ink', r: 4, dx: -12, dy: 14 }, { id: 'A', at: 'pt(r,0)', c: 'teal', dx: 12, dy: 14 }, { id: 'B', at: 'pt(r*cos(n),r*sin(n))', drag: { ang: 'n', c: 'O' }, c: 'ochre', dx: 10, dy: -12 }],
  draw: [{ t: 'circ', at: 'O', r: 'r', c: 'faint', d: 1, w: 1.4 }, { t: 'arc', at: 'O', r: 'r', a0: 0, a1: 'n', sector: 1, f: 'tealF', c: 'teal', w: 2 },
    { t: 'arc', at: 'O', r: 'r', a0: 0, a1: 'n', c: 'ochre', w: 4.5 }, { t: 'ang', v: 'O', a: 'A', b: 'B', r: .5, c: 'teal', f: 'tealF' }],
  read: [{ l: '占整圆比例', v: '{n:0}° / 360° = {n/360:3}' }, { l: '弧长 l = nπr/180', v: '{n*pi*r/180:2}' },
    { l: '扇形面积 S = nπr²/360', v: '{n*pi*r*r/360:2}' }, { l: '面积公式 ½lr', v: '{.5*(n*pi*r/180)*r:2}', ok: '1' }] },

/* 九上第2章·圆:两圆的位置关系 */
'24-4': { view: [-3.5, 8.2, -3.6, 3.6], aspect: .62, axes: 0,
  params: [{ k: 'R', label: '圆 O₁ 半径 R', min: 1.4, max: 3, step: .1, v: 2.2 }, { k: 'r', label: '圆 O₂ 半径 r', min: .5, max: 2, step: .1, v: 1.2 }, { k: 'd', label: '圆心距 d', min: 0, max: 5.5, step: .05, v: 3.4, play: { speed: 1.1 } }],
  pts: [{ id: 'O1', at: 'pt(0,0)', c: 'teal', l: 'O₁', dx: -14, dy: 14 }, { id: 'O2', at: 'pt(d,0)', drag: { x: 'd' }, c: 'ochre', l: 'O₂', dx: 12, dy: 14 },
    { id: 'P1', at: 'cc(O1,R,O2,r,1)', c: 'blue', r: 5.5, l: '' }, { id: 'P2', at: 'cc(O1,R,O2,r,-1)', c: 'blue', r: 5.5, l: '' }],
  draw: [{ t: 'circ', at: 'O1', r: 'R', f: 'tealF', c: 'teal', w: 2.4 }, { t: 'circ', at: 'O2', r: 'r', f: 'ochreF', c: 'ochre', w: 2.4 }, { t: 'seg', a: 'O1', b: 'O2', c: 'ink', d: 1 }],
  read: [{ l: '圆心距 d', v: '{d:2}' }, { l: 'R + r / |R − r|', v: '{R+r:1} / {abs(R-r):1}' },
    { l: '位置关系', v: "{if(d>R+r+.03,'外离 (d > R+r)',if(abs(d-(R+r))<=.03,'外切 (d = R+r)',if(d>abs(R-r)+.03,'相交 (|R−r| < d < R+r)',if(abs(d-abs(R-r))<=.03,'内切 (d = |R−r|)','内含 (d < |R−r|)'))))}", ok: 'abs(d-(R+r))<=.03||abs(d-abs(R-r))<=.03' }] },

/* 九上第3章·数据的集中趋势和离散程度:平均数、中位数与方差 */
'25-0': { view: [0, 8.6, -.8, 10.6], aspect: .74, axes: 0, grid: 1,
  params: [{ k: 'y1', label: 'x₁', min: .4, max: 9.6, step: .2, v: 3.2, hide: 1 }, { k: 'y2', label: 'x₂', min: .4, max: 9.6, step: .2, v: 4.6, hide: 1 }, { k: 'y3', label: 'x₃', min: .4, max: 9.6, step: .2, v: 5, hide: 1 }, { k: 'y4', label: 'x₄', min: .4, max: 9.6, step: .2, v: 5.4, hide: 1 }, { k: 'y5', label: 'x₅', min: .4, max: 9.6, step: .2, v: 6.8, hide: 1 }],
  checks: [{ k: 'sq', label: '显示离差平方块 (xᵢ − x̄)²', v: 1 }],
  pts: [{ id: 'M', at: 'pt(0,(y1+y2+y3+y4+y5)/5)', hide: 1 }, { id: 'MD', at: 'pt(0,med(y1,y2,y3,y4,y5))', hide: 1 },
    { id: 'D1', at: 'pt(1,y1)', drag: { y: 'y1' }, c: 'teal', l: 'x₁' }, { id: 'D2', at: 'pt(2,y2)', drag: { y: 'y2' }, c: 'teal', l: 'x₂' },
    { id: 'D3', at: 'pt(3,y3)', drag: { y: 'y3' }, c: 'teal', l: 'x₃' }, { id: 'D4', at: 'pt(4,y4)', drag: { y: 'y4' }, c: 'teal', l: 'x₄' },
    { id: 'D5', at: 'pt(5,y5)', drag: { y: 'y5' }, c: 'teal', l: 'x₅' }],
  draw: [{ t: 'seg', a: ['0', '0'], b: ['6', '0'], c: 'faint', w: 1.8 },
    { t: 'seg', a: ['0', 'M.y'], b: ['8.2', 'M.y'], c: 'teal', d: 1, w: 2.2 }, { t: 'seg', a: ['0', 'MD.y'], b: ['8.2', 'MD.y'], c: 'ochre', d: 1, w: 1.8 },
    { t: 'poly', p: ['pt(1,M.y)', 'D1', 'pt(1+abs(y1-M.y),y1)', 'pt(1+abs(y1-M.y),M.y)'], f: 'blueF', c: 'blue', w: 1, if: 'sq' },
    { t: 'poly', p: ['pt(2,M.y)', 'D2', 'pt(2+abs(y2-M.y),y2)', 'pt(2+abs(y2-M.y),M.y)'], f: 'blueF', c: 'blue', w: 1, if: 'sq' },
    { t: 'poly', p: ['pt(3,M.y)', 'D3', 'pt(3+abs(y3-M.y),y3)', 'pt(3+abs(y3-M.y),M.y)'], f: 'blueF', c: 'blue', w: 1, if: 'sq' },
    { t: 'poly', p: ['pt(4,M.y)', 'D4', 'pt(4+abs(y4-M.y),y4)', 'pt(4+abs(y4-M.y),M.y)'], f: 'blueF', c: 'blue', w: 1, if: 'sq' },
    { t: 'poly', p: ['pt(5,M.y)', 'D5', 'pt(5+abs(y5-M.y),y5)', 'pt(5+abs(y5-M.y),M.y)'], f: 'blueF', c: 'blue', w: 1, if: 'sq' },
    { t: 'seg', a: ['1', '0'], b: 'D1', c: 'soft', w: 2.4 }, { t: 'seg', a: ['2', '0'], b: 'D2', c: 'soft', w: 2.4 }, { t: 'seg', a: ['3', '0'], b: 'D3', c: 'soft', w: 2.4 }, { t: 'seg', a: ['4', '0'], b: 'D4', c: 'soft', w: 2.4 }, { t: 'seg', a: ['5', '0'], b: 'D5', c: 'soft', w: 2.4 },
    { t: 'text', at: ['8.1', 'M.y+.3'], s: '平均数 {M.y:2}', a: 'right', c: 'teal', b: 1 }, { t: 'text', at: ['8.1', 'MD.y-.35'], s: '中位数 {MD.y:2}', a: 'right', c: 'ochre', b: 1 }],
  read: [{ l: '平均数 x̄', v: '{M.y:2}' }, { l: '中位数', v: '{MD.y:2}', ok: '1' }, { l: '极差(max−min)', v: '{max(y1,y2,y3,y4,y5)-min(y1,y2,y3,y4,y5):2}' },
    { l: '方差 s²', v: '{((y1-M.y)^2+(y2-M.y)^2+(y3-M.y)^2+(y4-M.y)^2+(y5-M.y)^2)/5:2}' }, { l: '标准差 s', v: '{sqrt(((y1-M.y)^2+(y2-M.y)^2+(y3-M.y)^2+(y4-M.y)^2+(y5-M.y)^2)/5):2}' }] },

/* 七上·第5章 走进几何世界：点动成线与矩形旋转成圆柱 */
's7a-ch5': { view: [-5, 9, -3.5, 6.5], aspect: .64, axes: 0,
  params: [{ k: 'r', label: '底面半径 r', min: 1, max: 3, step: .2, v: 2 }, { k: 'h', label: '圆柱高 h', min: 1.5, max: 4.5, step: .2, v: 3 }],
  pts: [{ id: 'O', at: 'pt(-2,0)', c: 'teal', l: 'O' }, { id: 'A', at: 'pt(-2+r,0)', c: 'ochre', l: 'A' },
    { id: 'B', at: 'pt(-2+r,h)', c: 'ochre', l: 'B' }, { id: 'C', at: 'pt(-2,h)', c: 'teal', l: 'C' }],
  draw: [{ t: 'poly', p: ['O', 'A', 'B', 'C'], f: 'tealF', c: 'teal', w: 2.5 },
    { t: 'poly', p: ['pt(-2-r,0)', 'O', 'C', 'pt(-2-r,h)'], f: 'blueF', c: 'blue', d: 1, w: 1.6 },
    { t: 'seg', a: ['-2', '-1.2'], b: ['-2', 'h+1.2'], c: 'ochre', d: 1, w: 2 },
    { t: 'poly', p: ['pt(2.4,0)', 'pt(2.4+min(6.2,1.6*r),0)', 'pt(2.4+min(6.2,1.6*r),h)', 'pt(2.4,h)'], f: 'ochreF', c: 'ochre', w: 2.2 },
    { t: 'text', at: ['-2', 'h+1.5'], s: '绕轴 OC 旋转成圆柱', a: 'center', c: 'teal', b: 1, size: 13 },
    { t: 'text', at: ['5.2', 'h+.7'], s: '侧面展开矩形 (2πr × h)', a: 'center', c: 'ochre', b: 1, size: 13 }],
  read: [{ l: '底面周长 2πr', v: '{2*pi*r:2}' }, { l: '侧面积 2πrh', v: '{2*pi*r*h:2}', ok: '1' }, { l: '体积 πr²h', v: '{pi*r*r*h:2}' }] },

/* 七下·第12章 定义 命题 证明：平行线辅助线证明三角形内角和 180° */
's7b-ch12': { view: [-5, 5, -2.5, 4.5], aspect: .66, axes: 0,
  pts: [{ id: 'B', free: [-3.2, -1.2], bounds: [-4.4, -0.8, -2, 0.5], step: .2, c: 'teal' },
    { id: 'C', free: [3.2, -1.2], bounds: [0.8, 4.4, -2, 0.5], step: .2, c: 'blue' },
    { id: 'A', free: [-0.4, 2.6], bounds: [-3.5, 3.5, 1.2, 3.8], step: .2, c: 'ochre' },
    { id: 'D', at: 'pt(A.x-2.6,A.y)', c: 'soft', l: 'D' }, { id: 'E', at: 'pt(A.x+2.6,A.y)', c: 'soft', l: 'E' }],
  draw: [{ t: 'poly', p: ['A', 'B', 'C'], f: 'tealF', c: 'teal', w: 2.5 },
    { t: 'line', a: 'D', b: 'E', c: 'ochre', d: 1, w: 2.2 },
    { t: 'text', at: ['0', '4.05'], s: '过 A 作 DE ∥ BC：∠DAB=∠B，∠EAC=∠C（内错角相等）', a: 'center', c: 'ochre', b: 1, size: 13 }],
  read: [{ l: '∠A', v: '{angle(A,B,C):1}°' }, { l: '∠B (=∠DAB)', v: '{angle(B,A,C):1}°' }, { l: '∠C (=∠EAC)', v: '{angle(C,A,B):1}°' },
    { l: '三内角之和', v: '{angle(A,B,C)+angle(B,A,C)+angle(C,A,B):1}°', ok: '1' }] },

/* 八下·8.4 梯形：梯形中位线与平移腰转化模型 */
's8b-ch8-trap': { view: [-5, 6, -2, 5.5], aspect: .66, axes: 0,
  params: [{ k: 'a', label: '上底 AD', min: 1.5, max: 5, step: .2, v: 3 }, { k: 'b', label: '下底 BC', min: 4, max: 9, step: .2, v: 7 }, { k: 'h', label: '高 h', min: 1.5, max: 4, step: .2, v: 3 }],
  pts: [{ id: 'B', at: 'pt(-3.5,0)', c: 'teal' }, { id: 'C', at: 'pt(-3.5+b,0)', c: 'teal' },
    { id: 'A', at: 'pt(-2.2,h)', c: 'teal' }, { id: 'D', at: 'pt(-2.2+a,h)', c: 'ochre' },
    { id: 'E', at: 'mid(A,B)', c: 'blue', l: 'E' }, { id: 'F', at: 'mid(C,D)', c: 'blue', l: 'F' },
    { id: 'G', at: 'pt(-3.5+a,0)', c: 'ochre', l: 'G' }],
  draw: [{ t: 'poly', p: ['A', 'B', 'C', 'D'], f: 'tealF', c: 'teal', w: 2.5 },
    { t: 'seg', a: 'E', b: 'F', c: 'blue', w: 3 },
    { t: 'seg', a: 'D', b: 'G', c: 'ochre', d: 1, w: 2.2 },
    { t: 'text', at: ['0.5', '4.8'], s: '中位线 EF = ½(AD+BC) ；平移腰 DG ∥ AB ⇒ GC = BC − AD', a: 'center', c: 'blue', b: 1, size: 12.5 }],
  read: [{ l: '上底 a / 下底 b', v: '{a:1} / {b:1}' }, { l: '中位线 EF', v: '{dist(E,F):2}', ok: '1' }, { l: '½(a+b)', v: '{(a+b)/2:2}', ok: '1' }, { l: '平移底差 GC', v: '{b-a:2}' }, { l: '梯形面积 EF·h', v: '{dist(E,F)*h:2}' }] },

/* 八下·第9章 因式分解：面积拼图 x²+(p+q)x+pq = (x+p)(x+q) */
's8b-ch9-fac': { view: [-1, 10, -1, 8.5], aspect: .74, axes: 0,
  params: [{ k: 'x', label: '正方形边长 x', min: 2, max: 4.5, step: .2, v: 3.4 }, { k: 'p', label: '横向增宽 p', min: 1, max: 3.5, step: .5, v: 2 }, { k: 'q', label: '纵向增高 q', min: 1, max: 3, step: .5, v: 1.5 }],
  pts: [{ id: 'O', at: 'pt(0,0)', c: 'soft', l: '' }],
  draw: [{ t: 'poly', p: ['pt(0,0)', 'pt(x,0)', 'pt(x,x)', 'pt(0,x)'], f: 'tealF', c: 'teal', w: 2.4 },
    { t: 'poly', p: ['pt(x,0)', 'pt(x+p,0)', 'pt(x+p,x)', 'pt(x,x)'], f: 'blueF', c: 'blue', w: 2 },
    { t: 'poly', p: ['pt(0,x)', 'pt(x,x)', 'pt(x,x+q)', 'pt(0,x+q)'], f: 'blueF', c: 'blue', w: 2 },
    { t: 'poly', p: ['pt(x,x)', 'pt(x+p,x)', 'pt(x+p,x+q)', 'pt(x,x+q)'], f: 'ochreF', c: 'ochre', w: 2.2 },
    { t: 'text', at: ['x/2', 'x/2'], s: 'x²', a: 'center', c: 'teal', b: 1, size: 16 },
    { t: 'text', at: ['x+p/2', 'x/2'], s: '{p:1}x', a: 'center', c: 'blue', b: 1, size: 14 },
    { t: 'text', at: ['x/2', 'x+q/2'], s: '{q:1}x', a: 'center', c: 'blue', b: 1, size: 14 },
    { t: 'text', at: ['x+p/2', 'x+q/2'], s: '{p*q:1}', a: 'center', c: 'ochre', b: 1, size: 14 },
    { t: 'text', at: ['4.5', '7.8'], s: 'x² + {p+q:1}x + {p*q:1} = (x + {p:1})(x + {q:1})', a: 'center', c: 'teal', b: 1, size: 14 }],
  read: [{ l: '一次项系数 p+q', v: '{p+q:1}' }, { l: '常数项 pq', v: '{p*q:1}' }, { l: '四块面积和', v: '{x*x+(p+q)*x+p*q:2}' }, { l: '(x+p)(x+q)', v: '{(x+p)*(x+q):2}', ok: '1' }] },

/* 九上·4.3 四分位数和箱线图：拖动极端值对比均值与箱体稳健性 */
's9a-ch4-box': { view: [45, 115, -1, 5.5], aspect: .48, axes: 0,
  params: [{ k: 'mx', label: '最大值(极端值)', min: 88, max: 110, step: 1, v: 94, play: { speed: 6 } }],
  pts: [{ id: 'Pmin', at: 'pt(60,2)', c: 'soft', l: 'Min' }, { id: 'Pq1', at: 'pt(72,2)', c: 'teal', l: 'Q₁' },
    { id: 'Pq2', at: 'pt(80,2)', c: 'ochre', l: 'Q₂' }, { id: 'Pq3', at: 'pt(86,2)', c: 'teal', l: 'Q₃' },
    { id: 'Pmax', at: 'pt(mx,2)', drag: { x: 'mx' }, c: 'blue', l: 'Max' }],
  draw: [{ t: 'seg', a: ['50', '0.4'], b: ['112', '0.4'], c: 'faint', w: 2 },
    { t: 'seg', a: ['60', '2'], b: ['72', '2'], c: 'teal', w: 2.5 },
    { t: 'seg', a: ['86', '2'], b: ['mx', '2'], c: 'blue', w: 2.5 },
    { t: 'poly', p: ['pt(72,1.1)', 'pt(86,1.1)', 'pt(86,2.9)', 'pt(72,2.9)'], f: 'tealF', c: 'teal', w: 2.6 },
    { t: 'seg', a: ['80', '1.1'], b: ['80', '2.9'], c: 'ochre', w: 3.4 },
    { t: 'seg', a: ['(60+70+74+78+80+82+85+87+mx)/9', '0.4'], b: ['(60+70+74+78+80+82+85+87+mx)/9', '4.1'], c: 'blue', d: 1, w: 2.2 },
    { t: 'text', at: ['80', '4.7'], s: '拖动最大值 Max：观察平均数(蓝虚线)被拉偏，但 Q₁/Q₂/Q₃ 箱体纹丝不动！', a: 'center', c: 'teal', b: 1, size: 12.5 }],
  read: [{ l: 'Q₁ / Q₂ / Q₃', v: '72 / 80 / 86', ok: '1' }, { l: '四分位距 IQR', v: '14（恒定不变）', ok: '1' }, { l: '平均数 x̄', v: '{(60+70+74+78+80+82+85+87+mx)/9:2}' }, { l: '极差 Max−Min', v: '{mx-60:0}' }] }

};
registerScenes(SCENES);
