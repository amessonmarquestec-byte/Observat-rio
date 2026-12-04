/* Gráficos simples em SVG, sem dependências. Uma escala por gráfico (nunca eixo duplo). */
(function () {
  const NS = "http://www.w3.org/2000/svg";
  const el = (tag, attrs = {}, parent) => {
    const e = document.createElementNS(NS, tag);
    for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
    if (parent) parent.appendChild(e);
    return e;
  };
  const nice = (min, max, n = 4) => {
    const span = max - min || Math.abs(max) || 1;
    const step0 = span / n;
    const mag = Math.pow(10, Math.floor(Math.log10(step0)));
    const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= step0) || step0;
    const lo = Math.floor(min / step) * step, hi = Math.ceil(max / step) * step;
    const ticks = [];
    for (let v = lo; v <= hi + step / 2; v += step) ticks.push(+v.toFixed(10));
    return { lo, hi, ticks };
  };

  /**
   * Gráfico de linha. opts: { x: [..], series: [{nome, valores, cor, tracejado, destaque:{indice, rotulo}}],
   *   fmt: v=>string, fmtX: x=>string, altura, zeroBase, marcarParcial: índice }
   */
  function linha(container, opts) {
    container.innerHTML = "";
    container.classList.add("grafico");
    const W = 380, H = opts.altura || 170, m = { t: 12, r: 14, b: 24, l: 44 };
    const todos = opts.series.flatMap((s) => s.valores).filter((v) => v != null && isFinite(v));
    let min = Math.min(...todos), max = Math.max(...todos);
    if (opts.zeroBase) min = Math.min(0, min);
    const { lo, hi, ticks } = nice(min, max);
    const sx = (i) => m.l + (i / (opts.x.length - 1)) * (W - m.l - m.r);
    const sy = (v) => H - m.b - ((v - lo) / (hi - lo || 1)) * (H - m.t - m.b);
    const svg = el("svg", { viewBox: `0 0 ${W} ${H}`, role: "img", "aria-label": opts.titulo || "Gráfico de linha" }, container);
    const g = el("g", { class: "grade" }, svg);
    const ex = el("g", { class: "eixo" }, svg);
    for (const t of ticks) {
      el("line", { x1: m.l, x2: W - m.r, y1: sy(t), y2: sy(t) }, g);
      el("text", { x: m.l - 6, y: sy(t) + 4, "text-anchor": "end" }, ex).textContent = (opts.fmtEixo || opts.fmt)(t);
    }
    const passo = opts.x.length > 8 ? 2 : 1;
    opts.x.forEach((x, i) => {
      if (i % passo && i !== opts.x.length - 1) return;
      el("text", { x: sx(i), y: H - 6, "text-anchor": "middle" }, ex).textContent = opts.fmtX ? opts.fmtX(x) : x;
    });
    if (opts.marcarParcial != null) {
      const i = opts.marcarParcial;
      el("rect", { x: sx(i - 0.5), y: m.t, width: sx(i) - sx(i - 0.5) + m.r, height: H - m.t - m.b, fill: "#fbeeee", opacity: 0.8 }, svg);
      el("text", { x: W - 2, y: H - m.b - 5, "text-anchor": "end", fill: "#9a2c22", "font-size": 10 }, svg).textContent = "parcial";
    }
    for (const s of opts.series) {
      let d = "";
      s.valores.forEach((v, i) => { if (v == null) return; d += (d ? "L" : "M") + sx(i).toFixed(1) + "," + sy(v).toFixed(1); });
      el("path", { d, fill: "none", stroke: s.cor, "stroke-width": 2, "stroke-linejoin": "round", "stroke-linecap": "round", "stroke-dasharray": s.tracejado ? "4 4" : "none" }, svg);
    }
    // camada de hover (crosshair + tooltip)
    const cross = el("line", { y1: m.t, y2: H - m.b, stroke: "#9aa8ac", "stroke-width": 1, opacity: 0 }, svg);
    const pts = opts.series.map((s) => el("circle", { r: 4, fill: s.cor, stroke: "#fff", "stroke-width": 2, opacity: 0 }, svg));
    const tip = document.createElement("div");
    tip.className = "tooltip";
    container.appendChild(tip);
    const hit = el("rect", { x: m.l, y: 0, width: W - m.l - m.r, height: H, fill: "transparent" }, svg);
    const mover = (ev) => {
      const r = svg.getBoundingClientRect();
      const xv = ((ev.clientX - r.left) / r.width) * W;
      const i = Math.max(0, Math.min(opts.x.length - 1, Math.round(((xv - m.l) / (W - m.l - m.r)) * (opts.x.length - 1))));
      cross.setAttribute("x1", sx(i)); cross.setAttribute("x2", sx(i)); cross.setAttribute("opacity", 1);
      let html = `<b>${opts.fmtX ? opts.fmtX(opts.x[i]) : opts.x[i]}</b>`;
      opts.series.forEach((s, k) => {
        const v = s.valores[i];
        if (v == null) { pts[k].setAttribute("opacity", 0); return; }
        pts[k].setAttribute("cx", sx(i)); pts[k].setAttribute("cy", sy(v)); pts[k].setAttribute("opacity", 1);
        html += `<br>${opts.series.length > 1 ? s.nome + ": " : ""}${opts.fmt(v)}`;
      });
      tip.innerHTML = html;
      tip.style.left = (sx(i) / W) * 100 + "%";
      tip.style.top = (Math.min(...opts.series.map((s) => (s.valores[i] == null ? H : sy(s.valores[i])))) / H) * 100 + "%";
      tip.classList.add("on");
    };
    hit.addEventListener("mousemove", mover);
    hit.addEventListener("touchstart", (e) => mover(e.touches[0]), { passive: true });
    hit.addEventListener("mouseleave", () => { tip.classList.remove("on"); cross.setAttribute("opacity", 0); pts.forEach((p) => p.setAttribute("opacity", 0)); });
    if (opts.series.length > 1) {
      const leg = document.createElement("div");
      leg.className = "grafico-legenda";
      leg.innerHTML = opts.series.map((s) => `<span><i class="${s.tracejado ? "tracejado" : ""}" style="border-color:${s.cor}"></i>${s.nome}</span>`).join("");
      container.appendChild(leg);
    }
  }

  /** Lista de barras horizontais (HTML). itens: [{nome, valor, rotulo, motivo}], cor, aoClicar(nome) */
  function barras(container, itens, { cor = "#194495", fmt = (v) => v, aoClicar, maximo } = {}) {
    const mx = maximo ?? Math.max(...itens.map((i) => Math.abs(i.valor)), 1e-9);
    container.className = "barras";
    container.innerHTML = itens.map((it, k) => `
      <button class="barra" data-nome="${it.nome.replace(/"/g, "&quot;")}" title="Ver ${it.nome} no mapa">
        <span class="barra-pos">${k + 1}</span>
        <span class="barra-texto"><span class="barra-nome">${it.nome}</span>${it.motivo ? `<span class="barra-motivo">${it.motivo}</span>` : ""}
          <span class="barra-trilho"><i style="width:${Math.max(2, (Math.abs(it.valor) / mx) * 100)}%;background:${cor}"></i></span></span>
        <span class="barra-valor">${it.rotulo ?? fmt(it.valor)}</span>
      </button>`).join("");
    if (aoClicar) container.querySelectorAll(".barra").forEach((b) => b.addEventListener("click", () => aoClicar(b.dataset.nome)));
  }

  /** Rosa de direções: valores por setor [N, NE, L, SE, S, SO, O, NO]. */
  function rosa(container, valores, { cor = "#194495", fmt = (v) => v } = {}) {
    container.innerHTML = "";
    container.classList.add("grafico");
    const S = 260, c = S / 2, R = 96;
    const nomes = ["N", "NE", "L", "SE", "S", "SO", "O", "NO"];
    const mx = Math.max(...valores, 1e-9);
    const total = valores.reduce((a, b) => a + b, 0) || 1;
    const svg = el("svg", { viewBox: `0 0 ${S} ${S}`, role: "img", "aria-label": "Rosa das direções do crescimento", style: "max-width:260px;margin:0 auto" }, container);
    [0.33, 0.66, 1].forEach((k) => el("circle", { cx: c, cy: c, r: R * k, fill: "none", stroke: "#e2e8e6" }, svg));
    const tip = document.createElement("div");
    tip.className = "tooltip";
    container.appendChild(tip);
    valores.forEach((v, i) => {
      const a0 = ((i * 45 - 20) - 90) * Math.PI / 180, a1 = ((i * 45 + 20) - 90) * Math.PI / 180;
      const r = Math.max(3, (Math.sqrt(v / mx)) * R);
      const d = `M${c},${c} L${c + r * Math.cos(a0)},${c + r * Math.sin(a0)} A${r},${r} 0 0 1 ${c + r * Math.cos(a1)},${c + r * Math.sin(a1)} Z`;
      const p = el("path", { d, fill: cor, opacity: 0.85, stroke: "#fff", "stroke-width": 2 }, svg);
      const am = (i * 45 - 90) * Math.PI / 180;
      el("text", { x: c + (R + 16) * Math.cos(am), y: c + (R + 16) * Math.sin(am) + 4, "text-anchor": "middle", "font-size": 12, "font-weight": 700, fill: "#4c5d63" }, svg).textContent = nomes[i];
      p.addEventListener("mousemove", () => {
        tip.innerHTML = `<b>${nomes[i]}</b><br>${fmt(v)} · ${(v / total * 100).toFixed(1).replace(".", ",")}%`;
        tip.style.left = ((c + r * 0.7 * Math.cos(am)) / S) * 100 + "%";
        tip.style.top = ((c + r * 0.7 * Math.sin(am)) / S) * 100 + "%";
        tip.classList.add("on");
      });
      p.addEventListener("mouseleave", () => tip.classList.remove("on"));
    });
  }

  window.Graficos = { linha, barras, rosa };
})();
