const penalty = (size, tau) => size > tau ? (size - tau) ** 2 : 0;
function informativeness(b, tau) {
  let I = b.length - 1;
  for (let t = 0; t + 1 < b.length; t++) I -= penalty(b[t + 1] - b[t], tau);
  return I;
}

function evaluate(orders, seq, cuts, borderline, crossing) {
  const n = seq.length, C = orders.length;
  const b = [0, ...[...cuts].sort((a, c) => a - c), n];
  const T = b.length - 1;
  const bandOf = new Int32Array(n), tierOf = new Int32Array(n);
  for (let t = 0; t < T; t++) for (let p = b[t]; p < b[t + 1]; p++) { bandOf[p] = t; tierOf[seq[p]] = t; }
  const caps = [];
  for (let t = 0; t < T; t++) caps.push(Math.floor(borderline * (b[t + 1] - b[t]) + 1e-9));
  const budget = Math.floor(crossing * C + 1e-9);
  const status = new Array(C).fill('R'), out = new Array(C), cand = [];
  let strict = 0;
  for (let c = 0; c < C; c++) {
    const o = [], per = new Int32Array(T); let bad = false; const ord = orders[c];
    for (let p = 0; p < n; p++) {
      const e = ord[p], d = bandOf[p] - tierOf[e];
      if (d !== 0) { o.push([e, d]); if (d > 1 || d < -1) bad = true; else per[tierOf[e]]++; }
    }
    out[c] = o;
    if (!o.length) { status[c] = 'G'; strict++; }
    else if (!bad && per.every((k, t) => k <= caps[t])) cand.push(c);
  }
  cand.sort((a, c) => out[a].length - out[c].length || a - c);
  const used = new Map(), jumpers = new Map();
  for (const c of cand) {
    if (!out[c].every(([e]) => (used.get(e) || 0) < budget)) continue;
    for (const [e, d] of out[c]) {
      used.set(e, (used.get(e) || 0) + 1);
      if (!jumpers.has(e)) jumpers.set(e, new Set());
      jumpers.get(e).add(d < 0 ? 'u' : 'd');
    }
    status[c] = 'Y';
  }
  const held = status.filter(s => s !== 'R').length;
  return { held, strict, status, jumpers, b };
}

function passSearch(orders, seq, minRob, borderline, crossing) {
  const n = seq.length, need = Math.ceil(minRob * orders.length - 1e-9);
  const cuts = [];
  for (let j = 1; j < n; j++)
    if (evaluate(orders, seq, cuts.concat([j]), borderline, crossing).held >= need) cuts.push(j);
  return cuts;
}

function search({ orders, minRobustness, borderline, crossing, tau = Infinity }) {
  const n = orders[0].length;
  const mean = new Float64Array(n), ranks = Array.from({ length: n }, () => []);
  for (const ord of orders) ord.forEach((e, p) => { mean[e] += p; ranks[e].push(p); });
  const med = ranks.map(r => r.sort((a, b) => a - b)[r.length >> 1]);
  const starts = [['median rank', [...Array(n).keys()].sort((a, b) => med[a] - med[b] || mean[a] - mean[b] || a - b)]]
    .concat(orders.map((o, c) => [`ranking in context ${c + 1}`, o]));
  let best = null;
  for (const [name, seq] of starts) {
    const r = evaluate(orders, seq, passSearch(orders, seq, minRobustness, borderline, crossing), borderline, crossing);
    const I = informativeness(r.b, tau);
    if (!best || I > best.I) best = { seq, I, r, method: 'Algorithm 1 from ' + name };
  }
  return { ...describe(orders, best.seq, best.r), informativeness: best.I, method: best.method };
}

function describe(orders, seq, r) {
  const C = orders.length, n = seq.length;
  const tiers = [];
  for (let t = 0; t + 1 < r.b.length; t++) tiers.push(seq.slice(r.b[t], r.b[t + 1]));
  const crossers = {};
  for (const [e, dirs] of r.jumpers) crossers[e] = [...dirs].sort().join('');
  const tierOf = new Int32Array(n), bandOf = new Int32Array(n);
  tiers.forEach((t, i) => t.forEach(e => { tierOf[e] = i; }));
  for (let t = 0; t + 1 < r.b.length; t++) for (let p = r.b[t]; p < r.b[t + 1]; p++) bandOf[p] = t;
  const moved = orders.map(ord => { const m = []; ord.forEach((e, p) => { if (bandOf[p] !== tierOf[e]) m.push([e, bandOf[p] - tierOf[e]]); }); return m; });
  return { tiers, status: r.status, crossers, moved, held: r.held, strict: r.strict, C, n };
}

function evaluateFixed({ orders, tiers, borderline, crossing }) {
  const seq = tiers.flat(), cuts = [];
  let p = 0; tiers.slice(0, -1).forEach(t => cuts.push(p += t.length));
  return describe(orders, seq, evaluate(orders, seq, cuts, borderline, crossing));
}

if (typeof module !== 'undefined') module.exports = { search, evaluate, evaluateFixed, passSearch, informativeness };
else self.onmessage = (ev) => self.postMessage(ev.data.tiers ? evaluateFixed(ev.data) : search(ev.data));
