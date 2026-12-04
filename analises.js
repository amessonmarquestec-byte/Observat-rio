/* Motores de análise portados dos dois projetos.
 * - Acesso a pé: lib/obs/acesso.ts do Observatório Essencial (grafo de ruas + Dijkstra multi-origem)
 * - Moran/LISA: lib/territory/stats.ts do Visão Arapiraca (contiguidade queen, 999 permutações, semente fixa, FDR)
 * - IPT: lib/obs/config.ts, com a correção proposta para valores ausentes
 */
(function () {
  /* ---------------------------------------------------------------- acesso a pé */
  const LAT0 = Math.cos((9.75 * Math.PI) / 180);
  const metros = (a, b) => Math.hypot((a[0] - b[0]) * 111320 * LAT0, (a[1] - b[1]) * 110574);
  const CELL = 0.004;
  const gk = (x, y) => `${Math.floor(x / CELL)}:${Math.floor(y / CELL)}`;

  function grafo(linhas) {
    const idx = new Map(), xy = [], adj = [];
    const id = (c) => {
      const k = `${c[0].toFixed(5)},${c[1].toFixed(5)}`;
      let i = idx.get(k);
      if (i === undefined) { i = xy.length; idx.set(k, i); xy.push(c); adj.push([]); }
      return i;
    };
    for (const cs of linhas) for (let s = 1; s < cs.length; s++) {
      const a = cs[s - 1], b = cs[s], i = id(a), j = id(b), d = metros(a, b);
      adj[i].push([j, d]); adj[j].push([i, d]);
    }
    const grid = new Map();
    xy.forEach(([x, y], i) => { const k = gk(x, y); const l = grid.get(k); if (l) l.push(i); else grid.set(k, [i]); });
    return { xy, adj, grid };
  }

  function maisProximo(g, p) {
    const cx = Math.floor(p[0] / CELL), cy = Math.floor(p[1] / CELL);
    let best = -1, bd = Infinity;
    for (let r = 0; r < 6 && (best < 0 || r < 2); r++) {
      for (let dx = -r; dx <= r; dx++) for (let dy = -r; dy <= r; dy++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
        for (const i of g.grid.get(`${cx + dx}:${cy + dy}`) || []) { const d = metros(p, g.xy[i]); if (d < bd) { bd = d; best = i; } }
      }
    }
    return { node: best, d: bd };
  }

  function dijkstra(g, fontes) {
    const D = new Float64Array(g.xy.length).fill(Infinity);
    const heap = [];
    const push = (d, n) => {
      heap.push([d, n]);
      let i = heap.length - 1;
      while (i > 0) { const p = (i - 1) >> 1; if (heap[p][0] <= d) break; heap[i] = heap[p]; i = p; }
      heap[i] = [d, n];
    };
    const pop = () => {
      const top = heap[0], last = heap.pop();
      if (heap.length) {
        let i = 0;
        for (;;) {
          const l = 2 * i + 1, r = l + 1;
          let m = i;
          const mv = () => (m === i ? last : heap[m])[0];
          if (l < heap.length && heap[l][0] < mv()) m = l;
          if (r < heap.length && heap[r][0] < mv()) m = r;
          if (m === i) break;
          heap[i] = heap[m]; i = m;
        }
        heap[i] = last;
      }
      return top;
    };
    for (const f of fontes) { const { node, d } = maisProximo(g, f); if (node >= 0 && d < D[node]) { D[node] = d; push(d, node); } }
    while (heap.length) {
      const [d, u] = pop();
      if (d > D[u]) continue;
      for (const [v, w] of g.adj[u]) { const nd = d + w; if (nd < D[v]) { D[v] = nd; push(nd, v); } }
    }
    return D;
  }

  const minutos = (cel, D, kmh) => {
    const mpm = (kmh * 1000) / 60;
    return cel.map((c) => { const d = c.node >= 0 ? D[c.node] : Infinity; return Number.isFinite(d) ? (d + c.snap) / mpm : null; });
  };

  function cobertura(cel, min, campo, limite) {
    let total = 0, perto = 0, tw = 0, ts = 0;
    cel.forEach((c, i) => {
      const w = c[campo], t = min[i];
      total += w;
      if (t != null) { tw += w; ts += w * t; if (t <= limite) perto += w; }
    });
    return { total, perto, longe: total - perto, share: total ? perto / total : 0, tempoMedio: tw ? ts / tw : null };
  }

  function longePorBairro(cel, min, campo, limite) {
    const m = new Map();
    cel.forEach((c, i) => { const t = min[i]; if (c.bairro && (t == null || t > limite)) m.set(c.bairro, (m.get(c.bairro) || 0) + c[campo]); });
    return [...m.entries()].map(([bairro, longe]) => ({ bairro, longe })).filter((x) => x.longe >= 1).sort((a, b) => b.longe - a.longe);
  }

  function noAnel(p, r) {
    let ins = false;
    for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
      const [xi, yi] = r[i], [xj, yj] = r[j];
      if (yi > p[1] !== yj > p[1] && p[0] < ((xj - xi) * (p[1] - yi)) / (yj - yi) + xi) ins = !ins;
    }
    return ins;
  }
  function naGeometria(p, g) {
    const polys = g.type === "Polygon" ? [g.coordinates] : g.type === "MultiPolygon" ? g.coordinates : [];
    return polys.some((poly) => poly[0] && noAnel(p, poly[0]) && !poly.slice(1).some((h) => noAnel(p, h)));
  }

  /* ---------------------------------------------------------------- Moran / LISA */
  const TOL = 5e-5;
  function aneis(geom) {
    const polys = geom.type === "Polygon" ? [geom.coordinates] : geom.coordinates;
    return polys.flatMap((p) => p);
  }
  function vizinhosQueen(feats) {
    const n = feats.length;
    const conj = feats.map((f) => {
      const s = new Set();
      for (const r of aneis(f.geometry)) for (const p of r) s.add(`${Math.round(p[0] / TOL)},${Math.round(p[1] / TOL)}`);
      return s;
    });
    const cent = feats.map((f) => centroide(f.geometry));
    const viz = Array.from({ length: n }, () => []);
    for (let i = 0; i < n; i++) {
      const cels = [...conj[i]].map((k) => k.split(",").map(Number));
      for (let j = 0; j < n; j++) {
        if (i === j) continue;
        const alvo = conj[j];
        const toca = cels.some(([x, y]) => {
          for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) if (alvo.has(`${x + dx},${y + dy}`)) return true;
          return false;
        });
        if (toca) viz[i].push(j);
      }
      if (!viz[i].length) {
        viz[i] = cent.map((c, j) => ({ j, d: metros(cent[i], c) })).filter((x) => x.j !== i).sort((a, b) => a.d - b.d).slice(0, 2).map((x) => x.j);
      }
    }
    return viz;
  }

  function rng(semente) {
    let s = semente >>> 0;
    return () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  }
  function fdr(p) {
    const n = p.length, ord = p.map((v, i) => [v, i]).sort((a, b) => a[0] - b[0]);
    const out = new Array(n);
    let min = 1;
    for (let k = n - 1; k >= 0; k--) { const [v, i] = ord[k]; min = Math.min(min, (v * n) / (k + 1)); out[i] = Math.min(1, min); }
    return out;
  }

  function moranLocal(viz, valores, perms = 999, semente = 20260921) {
    const n = valores.length;
    const media = valores.reduce((a, b) => a + b, 0) / n;
    const z = valores.map((v) => v - media);
    const m2 = z.reduce((a, b) => a + b * b, 0) / n || 1e-9;
    const lag = (i, zz) => viz[i].reduce((a, j) => a + zz[j], 0) / viz[i].length;
    // global
    let num = 0;
    for (let i = 0; i < n; i++) num += z[i] * lag(i, z);
    const I = num / n / m2;
    const r = rng(semente);
    let maiores = 0;
    const perm = z.slice();
    for (let k = 0; k < perms; k++) {
      for (let i = n - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [perm[i], perm[j]] = [perm[j], perm[i]]; }
      let s = 0; for (let i = 0; i < n; i++) s += perm[i] * lag(i, perm);
      if (Math.abs(s / n / m2) >= Math.abs(I)) maiores++;
    }
    const pGlobal = (maiores + 1) / (perms + 1);
    // local (permutação condicional)
    const locais = z.map((zi, i) => {
      const Ii = (zi / m2) * lag(i, z);
      const outros = z.filter((_, j) => j !== i);
      const k = viz[i].length;
      let ext = 0;
      for (let p = 0; p < perms; p++) {
        let s = 0;
        for (let q = 0; q < k; q++) s += outros[Math.floor(r() * outros.length)];
        const Ip = (zi / m2) * (s / k);
        if (Math.abs(Ip) >= Math.abs(Ii)) ext++;
      }
      const p = (ext + 1) / (perms + 1);
      const l = lag(i, z);
      const quad = zi >= 0 && l >= 0 ? "AA" : zi < 0 && l < 0 ? "BB" : zi >= 0 ? "AB" : "BA";
      return { Ii, p, quad };
    });
    const pAj = fdr(locais.map((l) => l.p));
    locais.forEach((l, i) => { l.pFdr = pAj[i]; });
    return { I, pGlobal, locais };
  }

  /* ---------------------------------------------------------------- geometria / util */
  function centroide(geom) {
    let sx = 0, sy = 0, n = 0;
    const r = (geom.type === "Polygon" ? geom.coordinates[0] : geom.coordinates[0][0]);
    for (const p of r) { sx += p[0]; sy += p[1]; n++; }
    return [sx / n, sy / n];
  }
  /** Setor de 45° (0=N … 7=NO) da direção origem → destino. */
  function setorDirecao(o, d) {
    const dx = (d[0] - o[0]) * LAT0, dy = d[1] - o[1];
    const az = (Math.atan2(dx, dy) * 180 / Math.PI + 360) % 360;
    return Math.round(az / 45) % 8;
  }
  function quintis(valores) {
    const v = valores.filter((x) => typeof x === "number" && isFinite(x)).sort((a, b) => a - b);
    if (!v.length) return null;
    const q = [0.2, 0.4, 0.6, 0.8].map((k) => v[Math.floor(k * (v.length - 1))]);
    return { quebras: q, min: v[0], max: v[v.length - 1] };
  }
  function classe(v, q) {
    if (typeof v !== "number" || !isFinite(v) || !q) return -1;
    let c = 0; while (c < 4 && v > q.quebras[c]) c++;
    return c;
  }

  /* ---------------------------------------------------------------- IPT corrigido */
  const DIMS = [
    ["d_renda", "renda baixa"], ["d_educacao", "analfabetismo"], ["d_saneamento", "esgoto inadequado"],
    ["d_entorno", "entorno precário"], ["d_cobertura", "pouco acesso a serviços"], ["d_dependentes", "muitos dependentes"], ["d_crescimento", "crescimento recente"],
  ];
  /** IPT só sobre dimensões com valor; cobertura mínima de 5 das 7 dimensões. */
  function ipt(p, pesos) {
    let s = 0, sw = 0, validas = 0;
    const contrib = [];
    for (const [k, nome] of DIMS) {
      const v = p[k], w = pesos[k] ?? 1;
      if (typeof v !== "number" || !isFinite(v)) continue;
      validas++;
      s += v * w; sw += w;
      contrib.push({ nome, valor: v * w });
    }
    contrib.sort((a, b) => b.valor - a.valor);
    return { valor: validas >= 5 && sw > 0 ? s / sw : null, cobertura: validas / DIMS.length, motivos: contrib.slice(0, 2).map((c) => c.nome) };
  }

  window.Analises = { metros, grafo, maisProximo, dijkstra, minutos, cobertura, longePorBairro, naGeometria, vizinhosQueen, moranLocal, centroide, setorDirecao, quintis, classe, ipt, DIMS };
})();
