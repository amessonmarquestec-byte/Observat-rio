/* Observatório Territorial de Arapiraca — demonstrativo
 * Integra os dados do Observatório Essencial (Censo 2022, CNES, INEP, rede de ruas)
 * e da Visão Arapiraca (série 2016–2026 do Earth Engine) numa navegação didática.
 */
(function () {
  "use strict";

  /* ================================================================ utilidades */
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];
  const num = (v) => typeof v === "number" && isFinite(v);
  const nf = (d) => new Intl.NumberFormat("pt-BR", { minimumFractionDigits: d, maximumFractionDigits: d });
  const f0 = (v) => (num(v) ? nf(0).format(v) : "—");
  const f1 = (v) => (num(v) ? nf(1).format(v) : "—");
  const f2 = (v) => (num(v) ? nf(2).format(v) : "—");
  const pct = (v, d = 0) => (num(v) ? nf(d).format(v * 100) + "%" : "—");
  const p1 = (v) => (num(v) ? nf(1).format(v) + "%" : "—");
  const ha = (v) => (num(v) ? nf(v >= 100 ? 0 : 1).format(v) + " ha" : "—");
  const brl = (v) => (num(v) ? "R$ " + nf(0).format(v) : "—");
  const grau = (v) => (num(v) ? nf(1).format(v) + " °C" : "—");
  const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const norm = (s) => String(s).replace(/\s+/g, " ").trim();

  // Rampas sequenciais (as mesmas do Observatório Essencial)
  const RAMPA = {
    r: ["#fde4d6", "#f9a98a", "#f26a4b", "#d1302a", "#8f0d16"],
    b: ["#e6f0fb", "#a9cbed", "#5d9fdb", "#2b6fb8", "#0d3f7f"],
    g: ["#e7f6e6", "#a8dca4", "#5fba68", "#24914a", "#0a5e2c"],
    v: ["#f1eef8", "#c9c3e3", "#9c94c9", "#6f5fae", "#4a2a8a"],
    o: ["#fdebd9", "#fbbd83", "#f68b3d", "#d9560f", "#963708"],
  };
  const LISA_CORES = { AA: "#d1302a", BB: "#2b6fb8", AB: "#f9a98a", BA: "#a9cbed", NS: "#e3e7e6" };
  const LISA_NOMES = {
    AA: "Cresce muito, cercado de bairros que também crescem",
    BB: "Cresce pouco, cercado de bairros que também crescem pouco",
    AB: "Cresce muito, mas os vizinhos crescem pouco",
    BA: "Cresce pouco, mas os vizinhos crescem muito",
    NS: "Sem padrão estatístico claro",
  };
  const DIRECOES = ["Norte", "Nordeste", "Leste", "Sudeste", "Sul", "Sudoeste", "Oeste", "Noroeste"];
  const RURAL = "Zona rural/fora dos bairros";
  const NONE = ["boolean", false];

  const SELO = {
    oficial: '<span class="selo selo-oficial">Dado oficial</span>',
    calculado: '<span class="selo selo-calculado">Indicador calculado</span>',
    estimativa: '<span class="selo selo-estimativa">Estimativa espacial</span>',
    indice: '<span class="selo selo-indice">Índice de apoio à decisão</span>',
    pesquisa: '<span class="selo selo-pesquisa">Série da pesquisa</span>',
    parcial: '<span class="selo selo-parcial">Ano parcial</span>',
    exploratoria: '<span class="selo selo-exploratoria">Análise exploratória</span>',
  };

  /* ================================================================ estado */
  const D = {};           // dados carregados
  const S = {             // estado da interface
    area: "inicio",
    ano: 2025,
    bairro: null,
    comparar: [],
    pesos: Object.fromEntries(Analises.DIMS.map(([k]) => [k, 1])),
    serv: "ubs",
    limites: { ubs: 15, ubs_id: 15, inf: 10 },
    novas: [],
    marcando: false,
    cliqueMapa: null,
  };
  let mapa;

  /* ================================================================ dados */
  async function carregar() {
    const arqs = ["bairros", "setores", "hex", "saude", "escolas", "resumo", "rotulos", "serie", "fontes", "artigo"];
    const res = await Promise.all(arqs.map((a) => fetch(`dados/${a}.json`).then((r) => { if (!r.ok) throw new Error(a); return r.json(); })));
    arqs.forEach((a, i) => (D[a] = res[i]));
    D.bairrosOf = D.bairros.features.filter((f) => f.properties.tipo_unidade === "Bairro");
    D.props = new Map(D.bairros.features.map((f) => [f.properties.bairro, f.properties]));
    D.serieDe = (nome) => D.serie.bairros[norm(nome)];
    D.centroides = new Map(D.bairros.features.map((f) => [f.properties.bairro, Analises.centroide(f.geometry)]));

    // indicadores derivados da série
    for (const f of D.bairrosOf) {
      const s = D.serieDe(f.properties.bairro);
      if (!s) continue;
      const a16 = s.serie[2016].urb, a25 = s.serie[2025].urb;
      Object.assign(f.properties, {
        _nova: a25 - a16, _taxa: a16 > 0 ? ((a25 - a16) / a16) * 100 : null, _urb25: a25,
        _lst25: s.serie[2025].lst, _ndvi25: s.serie[2025].ndvi,
      });
    }
    // totais municipais (soma dos 41 bairros, série suavizada)
    D.totais = D.serie.anos.map((a) => D.bairrosOf.reduce((t, f) => t + (D.serieDe(f.properties.bairro)?.serie[a].urb || 0), 0));
    D.totaisBrutos = D.serie.anos.map((a) => D.bairrosOf.reduce((t, f) => t + (D.serieDe(f.properties.bairro)?.serie[a].urbBruto || 0), 0));
  }

  /* ================================================================ mapa */
  async function estiloBase() {
    try {
      const r = await fetch("https://tiles.openfreemap.org/styles/positron");
      if (!r.ok) throw new Error("estilo");
      return await r.json();
    } catch {
      // sem acesso ao mapa base: fundo neutro, os dados continuam funcionando
      return { version: 8, glyphs: "https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf", sources: {}, layers: [{ id: "fundo", type: "background", paint: { "background-color": "#eef1f0" } }] };
    }
  }

  async function iniciarMapa() {
    const style = await estiloBase();
    return new Promise((resolve) => {
      mapa = new maplibregl.Map({
        container: "mapa",
        style,
        center: [-36.662, -9.752], zoom: 11.9, attributionControl: { compact: true },
      });
      mapa.addControl(new maplibregl.NavigationControl({ showCompass: false }), "top-right");
      mapa.addControl(new maplibregl.ScaleControl({ unit: "metric" }), "bottom-right");
      mapa.on("load", () => {
        const primeiraRotulo = mapa.getStyle().layers.find((l) => l.type === "symbol")?.id;
        mapa.addSource("sat", { type: "raster", tileSize: 256, maxzoom: 19, tiles: ["https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}"], attribution: "Imagem © Esri, Maxar" });
        mapa.addLayer({ id: "sat", type: "raster", source: "sat", layout: { visibility: "none" } }, primeiraRotulo);
        const add = (id, data) => mapa.addSource(id, { type: "geojson", data });
        add("bairros", D.bairros); add("setores", D.setores); add("hex", D.hex);
        add("acesso", { type: "FeatureCollection", features: [] });
        add("saude", D.saude); add("escolas", D.escolas);
        add("novas", { type: "FeatureCollection", features: [] });
        add("rot", { type: "FeatureCollection", features: D.rotulos.map((r) => ({ type: "Feature", properties: { b: r.b }, geometry: { type: "Point", coordinates: [r.x, r.y] } })) });
        for (const k of ["setores", "hex", "acesso", "bairros"]) {
          mapa.addLayer({ id: `${k}-f`, type: "fill", source: k, layout: { visibility: "none" }, paint: { "fill-color": ["coalesce", ["get", "_c"], "rgba(0,0,0,0)"], "fill-opacity": 0.78 } });
        }
        mapa.addLayer({ id: "setores-l", type: "line", source: "setores", layout: { visibility: "none" }, paint: { "line-color": "#ffffff", "line-width": 0.5 } });
        mapa.addLayer({ id: "hex-l", type: "line", source: "hex", layout: { visibility: "none" }, paint: { "line-color": "#ffffff", "line-width": 0.3 } });
        mapa.addLayer({ id: "bairros-l", type: "line", source: "bairros", filter: ["!=", ["get", "tipo_unidade"], RURAL], paint: { "line-color": "#33464d", "line-width": ["interpolate", ["linear"], ["zoom"], 11, 0.5, 15, 1.4], "line-opacity": 0.55 } });
        mapa.addLayer({ id: "csi", type: "line", source: "bairros", filter: NONE, paint: { "line-color": "#111", "line-width": 2.2, "line-dasharray": [2, 1.2] } });
        mapa.addLayer({ id: "sel", type: "line", source: "bairros", filter: NONE, paint: { "line-color": "#f0b43c", "line-width": 3.5 } });
        mapa.addLayer({ id: "comp", type: "line", source: "bairros", filter: NONE, paint: { "line-color": "#194495", "line-width": 2.5 } });
        mapa.addLayer({ id: "saude", type: "circle", source: "saude", layout: { visibility: "none" }, filter: ["==", ["get", "categoria"], "UBS/USF"], paint: { "circle-radius": ["interpolate", ["linear"], ["zoom"], 11, 3.5, 16, 8], "circle-color": "#2b6fb8", "circle-stroke-color": "#fff", "circle-stroke-width": 1.5 } });
        mapa.addLayer({ id: "escolas", type: "circle", source: "escolas", layout: { visibility: "none" }, filter: ["all", ["==", ["get", "publica"], true], ["==", ["get", "of_infantil"], true]], paint: { "circle-radius": ["interpolate", ["linear"], ["zoom"], 11, 3, 16, 7], "circle-color": "#1f8a5b", "circle-stroke-color": "#fff", "circle-stroke-width": 1.5 } });
        mapa.addLayer({ id: "novas", type: "circle", source: "novas", paint: { "circle-radius": 9, "circle-color": "#f0b43c", "circle-stroke-color": "#194495", "circle-stroke-width": 3 } });
        mapa.addLayer({ id: "rot", type: "symbol", source: "rot", minzoom: 12.4, layout: { "text-field": ["get", "b"], "text-font": ["Noto Sans Regular"], "text-size": 11.5 }, paint: { "text-color": "#1b2a2f", "text-halo-color": "rgba(255,255,255,.9)", "text-halo-width": 1.4 } });
        mapa.on("click", aoClicarMapa);
        for (const l of ["bairros-f", "setores-f", "hex-f", "acesso-f", "saude", "escolas"]) {
          mapa.on("mouseenter", l, () => (mapa.getCanvas().style.cursor = S.marcando ? "crosshair" : "pointer"));
          mapa.on("mouseleave", l, () => (mapa.getCanvas().style.cursor = S.marcando ? "crosshair" : ""));
        }
        resolve();
      });
    });
  }

  function fundo(tipo) {
    mapa.setLayoutProperty("sat", "visibility", tipo === "sat" ? "visible" : "none");
    $$(".mapa-ferramentas [data-fundo]").forEach((b) => b.classList.toggle("ativo", b.dataset.fundo === tipo));
  }

  /** Mostra só a camada de preenchimento pedida e os pontos indicados. */
  function camadas({ fill = null, saude = false, escolas = false, csi = false } = {}) {
    for (const k of ["bairros", "setores", "hex", "acesso"]) mapa.setLayoutProperty(`${k}-f`, "visibility", fill === k ? "visible" : "none");
    mapa.setLayoutProperty("setores-l", "visibility", fill === "setores" ? "visible" : "none");
    mapa.setLayoutProperty("hex-l", "visibility", fill === "hex" || fill === "acesso" ? "visible" : "none");
    mapa.setLayoutProperty("saude", "visibility", saude ? "visible" : "none");
    mapa.setLayoutProperty("escolas", "visibility", escolas ? "visible" : "none");
    mapa.setFilter("csi", csi ? ["in", ["get", "crescimento_sem_infraestrutura"], ["literal", [true, "True"]]] : NONE);
    if (fill !== "acesso") (mapa.getSource("novas")).setData({ type: "FeatureCollection", features: [] });
  }

  function destacar() {
    mapa.setFilter("sel", S.bairro ? ["==", ["get", "bairro"], S.bairro] : NONE);
    mapa.setFilter("comp", S.comparar.length && S.area === "bairro" ? ["in", ["get", "bairro"], ["literal", S.comparar]] : NONE);
  }

  /**
   * Coroplético por quintis. fonte: "bairros" | "setores" | "hex". valor(props) → número.
   * Retorna as quebras para a legenda.
   */
  function pintar(fonte, valor, rampa, legenda) {
    const fc = D[fonte];
    const feats = fonte === "bairros" ? fc.features.filter((f) => f.properties.tipo_unidade !== RURAL) : fc.features;
    const vals = feats.map((f) => valor(f.properties, f));
    const q = Analises.quintis(vals);
    fc.features.forEach((f) => { f.properties._c = null; f.properties._v = null; });
    feats.forEach((f, i) => {
      const c = Analises.classe(vals[i], q);
      f.properties._v = num(vals[i]) ? vals[i] : null;
      f.properties._c = c >= 0 ? RAMPA[rampa][c] : null;
    });
    mapa.getSource(fonte).setData(fc);
    if (legenda) mostrarLegenda({ ...legenda, rampa, q });
    return q;
  }

  function pintarCategorias(fonte, cat, cores, legenda) {
    const fc = D[fonte];
    fc.features.forEach((f) => { const k = f.properties.tipo_unidade === RURAL ? null : cat(f.properties); f.properties._c = k ? cores[k] : null; f.properties._k = k; });
    mapa.getSource(fonte).setData(fc);
    mostrarLegenda(legenda);
  }

  function mostrarLegenda(l) {
    const el = $("#legenda");
    if (!l) { el.hidden = true; return; }
    el.hidden = false;
    if (l.itens) {
      el.innerHTML = `<div class="legenda-titulo">${l.titulo}</div><div class="legenda-cat">${l.itens.map(([c, t]) => `<div><i style="background:${c}"></i>${t}</div>`).join("")}</div>${l.nota ? `<div class="legenda-nota">${l.nota}</div>` : ""}`;
      return;
    }
    const q = l.q, fm = l.fmt || f1;
    el.innerHTML = `<div class="legenda-titulo">${l.titulo}</div>
      <div class="legenda-faixa">${RAMPA[l.rampa].map((c) => `<i style="background:${c}"></i>`).join("")}</div>
      <div class="legenda-rotulos">${q ? `<span>${fm(q.min)}</span><span>${fm(q.quebras[1])}</span><span>${fm(q.quebras[3])}</span><span>${fm(q.max)}</span>` : "<span>sem dados</span>"}</div>
      <div class="legenda-nota">${l.nota || "Cinco faixas com o mesmo número de áreas (quintis)."}</div>`;
  }

  function popup(lngLat, html) {
    new maplibregl.Popup({ maxWidth: "300px" }).setLngLat(lngLat).setHTML(html).addTo(mapa);
  }

  function voarPara(nome) {
    const f = D.bairros.features.find((x) => x.properties.bairro === nome);
    if (!f) return;
    const bb = new maplibregl.LngLatBounds();
    const addC = (c) => (typeof c[0] === "number" ? bb.extend(c) : c.forEach(addC));
    addC(f.geometry.coordinates);
    mapa.fitBounds(bb, { padding: 60, maxZoom: 15, duration: 800 });
  }

  function aoClicarMapa(e) {
    if (S.cliqueMapa) { S.cliqueMapa(e); return; }
  }

  /* ================================================================ componentes do painel */
  const tile = (valor, rotulo, fonte) => `<div class="tile"><div class="tile-valor">${valor}</div><div class="tile-rotulo">${rotulo}</div>${fonte ? `<div class="tile-fonte">${fonte}</div>` : ""}</div>`;
  const metodo = (html) => `<details class="metodo"><summary>Como foi calculado?</summary><div class="corpo">${html}</div></details>`;
  const cabecalho = (pergunta, titulo, lead) => `<p class="pergunta">${pergunta}</p><h1>${titulo}</h1>${lead ? `<p class="lead">${lead}</p>` : ""}`;

  /* ================================================================ áreas */
  const AREAS = [
    { k: "inicio", nome: "A cidade em números", desc: "Visão geral de Arapiraca", render: areaInicio },
    { k: "cresce", nome: "A cidade que cresce", desc: "Expansão e transformação urbana", render: areaCresce },
    { k: "pessoas", nome: "Pessoas e qualidade de vida", desc: "População, renda e condições sociais", render: areaPessoas },
    { k: "servicos", nome: "Serviços e infraestrutura", desc: "Saúde, educação, tempo a pé e ruas", render: areaServicos },
    { k: "ambiente", nome: "Meio ambiente e clima", desc: "Vegetação, calor e arborização", render: areaAmbiente },
    { k: "bairro", nome: "Conheça seu bairro", desc: "Ficha e comparação entre bairros", render: areaBairro },
    { k: "planejar", nome: "Planejar o futuro", desc: "Necessidades e prioridades", render: areaPlanejar },
    { k: "dados", nome: "Dados e conhecimento", desc: "Fontes, métodos e pesquisa", render: areaDados },
  ];

  function montarMenu() {
    const m = $("#menu");
    m.innerHTML = AREAS.map((a, i) => `<button class="menu-item" data-area="${a.k}"><span class="menu-num">${String(i + 1).padStart(2, "0")}</span><span><span class="menu-nome">${a.nome}</span><span class="menu-desc">${a.desc}</span></span></button>`).join("") +
      `<div class="menu-rodape">Demonstrativo da integração entre o <b>Observatório Essencial</b> e a <b>Visão Arapiraca</b>. NTGT · SMDUMA · Prefeitura de Arapiraca.</div>`;
    m.addEventListener("click", (e) => {
      const b = e.target.closest("[data-area]");
      if (!b) return;
      irPara(b.dataset.area);
      m.classList.remove("aberto");
      $("#menuBtn").setAttribute("aria-expanded", "false");
    });
  }

  function irPara(area, opts = {}) {
    S.area = area;
    S.cliqueMapa = null;
    S.marcando = false;
    $$(".menu-item").forEach((b) => b.classList.toggle("ativo", b.dataset.area === area));
    const p = $("#painel");
    p.scrollTop = 0;
    AREAS.find((a) => a.k === area).render(p, opts);
    destacar();
    if (location.hash.slice(1) !== area) history.replaceState(null, "", "#" + area);
  }

  /* ---------------------------------------------------------------- 01 início */
  function areaInicio(p) {
    const r = D.resumo;
    const t16 = D.totais[0], t25 = D.totais[9];
    const topCresc = [...D.bairrosOf].sort((a, b) => b.properties._nova - a.properties._nova).slice(0, 3).map((f) => f.properties.bairro);
    const mun25 = D.serie.municipal.find((m) => m.ano === 2025);
    const quente = [...D.bairrosOf].filter((f) => num(f.properties._lst25)).sort((a, b) => b.properties._lst25 - a.properties._lst25)[0].properties;
    const umEmCada = Math.round(r.cob_ubs_15min * 10);
    p.innerHTML = `
      ${cabecalho("Como está a cidade?", "Arapiraca em números", "Um retrato rápido da cidade, com dados do Censo 2022, do cadastro municipal e de imagens de satélite. Escolha uma área no menu para aprofundar.")}
      <div class="tiles">
        ${tile(f0(r.pop_total), "moradores", "IBGE, Censo 2022")}
        ${tile(r.n_bairros, "bairros oficiais <small>(+ 8 vilas e núcleos)</small>", "Prefeitura, Bairros 2016")}
        ${tile(f0(t25) + " <small>ha</small>", "de área urbanizada nos bairros em 2025", "Satélite, série da pesquisa")}
        ${tile("+" + f0(((t25 - t16) / t16) * 100) + "%", "de área urbanizada desde 2016", "Satélite, série da pesquisa")}
        ${tile(pct(r.cob_ubs_15min), "dos moradores a até 15 min a pé de uma UBS", "Estimativa pela rede de ruas")}
        ${tile(grau(mun25.lst), "temperatura média da superfície em 2025", "Satélite Landsat")}
      </div>
      <h2>O que está acontecendo em Arapiraca?</h2>
      <ul class="acontece">
        <li><span class="ico">1</span><span>A área urbanizada dos bairros passou de <b>${f0(t16)} ha</b> para <b>${f0(t25)} ha</b> entre 2016 e 2025. Quem mais cresceu: <b>${topCresc.join(", ")}</b>.</span><button class="btn-link" data-ir="cresce">Ver</button></li>
        <li><span class="ico">2</span><span>Cerca de <b>${umEmCada} em cada 10 moradores</b> vivem a até 15 minutos a pé de uma UBS. Entre os idosos, caminhando mais devagar, são <b>${pct(r.cob_ubs_idosos)}</b>.</span><button class="btn-link" data-ir="servicos">Ver</button></li>
        <li><span class="ico">3</span><span><b>${r.n_cresc_sem_infra} bairros</b> cresceram sem que a infraestrutura acompanhasse (pavimentação, esgoto, acesso a serviços).</span><button class="btn-link" data-ir="planejar">Ver</button></li>
        <li><span class="ico">4</span><span>Em 2025, a superfície mais quente entre os bairros foi a de <b>${esc(quente.bairro)}</b> (${grau(quente._lst25)}, média do bairro), contra ${grau(mun25.lst)} no município.</span><button class="btn-link" data-ir="ambiente">Ver</button></li>
      </ul>
      <div class="aviso">Este é um <b>demonstrativo</b>: usa os dados reais dos projetos Observatório Essencial e Visão Arapiraca para mostrar como a plataforma integrada pode funcionar.</div>
      ${metodo(`<p>Os números vêm de três tipos de fonte, sempre identificadas: <b>dados oficiais</b> (Censo 2022), <b>indicadores calculados</b> a partir deles e <b>estimativas</b> (como o tempo a pé pela rede de ruas e a área urbanizada por satélite).</p>
        <p>A área urbanizada é a soma dos 41 bairros na série anual da pesquisa Visão Arapiraca (Dynamic World), suavizada para não cair de um ano para o outro. Ela não é igual ao número publicado no artigo, que usa outra regra (persistência temporal) e outro recorte. Veja <a href="#dados">Dados e conhecimento</a>.</p>`)}
    `;
    p.querySelectorAll("[data-ir]").forEach((b) => b.addEventListener("click", () => irPara(b.dataset.ir)));
    camadas({ fill: "bairros" });
    pintar("bairros", (pr) => pr.densidade_hab_km2, "o", { titulo: "Moradores por km²", fmt: f0 });
    S.cliqueMapa = cliqueBairroFicha;
  }

  function cliqueBairroFicha(e) {
    const f = mapa.queryRenderedFeatures(e.point, { layers: ["bairros-f"] })[0];
    if (!f || f.properties.tipo_unidade !== "Bairro") return;
    S.bairro = f.properties.bairro;
    irPara("bairro");
  }

  /* ---------------------------------------------------------------- 02 cresce */
  function areaCresce(p) {
    const anos = D.serie.anos.filter((a) => a <= 2025);
    p.innerHTML = `
      ${cabecalho("Onde a cidade está crescendo?", "A cidade que cresce", "Imagens de satélite de 2016 a 2025 mostram como a mancha urbana avançou em cada bairro.")}
      <div class="resposta"><p id="respCresce"></p></div>
      <div class="seg" role="tablist" style="margin-bottom:12px">
        <button data-vista="tempo" class="ativo">Linha do tempo</button>
        <button data-vista="ranking">Quem mais cresceu</button>
        <button data-vista="direcao">Para onde</button>
        <button data-vista="padrao">Onde se concentra</button>
      </div>
      <div id="vista"></div>
      ${metodo(`<p><b>Fonte:</b> ${esc(D.serie.fonte)}. ${SELO.pesquisa}</p>
        <p><b>Área urbanizada</b> = fração do bairro classificada como construída (classe <i>built</i> do Dynamic World) × área do bairro. A série bruta oscila entre anos por ruído da classificação; por isso é suavizada por <b>regressão isotônica</b> (a área não diminui), como no projeto original. A série bruta continua disponível no gráfico.</p>
        <p><b>2026</b> é uma composição parcial (janeiro a outubro) e não entra nas comparações.</p>
        <p><b>Para onde:</b> cada bairro soma sua nova área na direção do seu centro em relação ao Centro. É uma aproximação por bairro; o artigo calcula por pixel.</p>
        <p><b>Onde se concentra:</b> estatística espacial de associação local (LISA, Moran local), vizinhança por fronteira comum, 999 permutações com semente fixa e ajuste para testes múltiplos (FDR). Um agrupamento estatístico <b>não indica irregularidade</b>.</p>`)}
    `;
    const resp = $("#respCresce");
    const t16 = D.totais[0], t25 = D.totais[9];
    resp.innerHTML = `A área urbanizada dos bairros cresceu <strong>${f0(t25 - t16)} hectares</strong> entre 2016 e 2025, um aumento de <strong>${f0(((t25 - t16) / t16) * 100)}%</strong>.`;
    camadas({ fill: "bairros", csi: false });
    S.cliqueMapa = (e) => {
      const f = mapa.queryRenderedFeatures(e.point, { layers: ["bairros-f"] })[0];
      if (!f || f.properties.tipo_unidade !== "Bairro") return;
      const pr = D.props.get(f.properties.bairro), s = D.serieDe(pr.bairro);
      popup(e.lngLat, `<div class="pop-titulo">${esc(pr.bairro)}</div><div class="pop-sub">Área do bairro: ${ha(s.areaHa)}</div>
        <div class="pop-valor">Área urbanizada ${S.ano}: <b>${ha(s.serie[S.ano].urb)}</b> (${pct(s.serie[S.ano].urb / s.areaHa)})<br>Nova área 2016–2025: <b>${ha(pr._nova)}</b> (${p1(pr._taxa)})</div>
        <button class="btn-link" onclick="window.__ficha('${esc(pr.bairro).replace(/'/g, "\\'")}')">Abrir ficha do bairro →</button>`);
    };
    const vistas = {
      tempo() {
        $("#vista").innerHTML = `
          <div class="cartao">
            <div class="linha"><button class="btn btn-icone" id="play" aria-label="Animar">▶</button><input type="range" id="ano" min="2016" max="2025" step="1" value="${S.ano}" aria-label="Ano"><span class="ano-grande" id="anoTxt">${S.ano}</span></div>
            <p style="margin:6px 0 0;font-size:13px;color:var(--texto-2)">Arraste para ver a cidade a cada ano. As cores mostram a parcela de cada bairro já urbanizada.</p>
          </div>
          <div class="cartao"><p class="cartao-titulo">Área urbanizada nos 41 bairros (ha)</p><div id="gTotal"></div></div>`;
        const pintarAno = () => {
          pintar("bairros", (pr) => { const s = D.serieDe(pr.bairro); return s ? (s.serie[S.ano].urb / s.areaHa) * 100 : null; }, "r",
            { titulo: `Parcela urbanizada do bairro, ${S.ano}`, fmt: (v) => f0(v) + "%", nota: "Satélite (Dynamic World). Série da pesquisa Visão Arapiraca." });
          $("#anoTxt").textContent = S.ano;
        };
        $("#ano").addEventListener("input", (e) => { S.ano = +e.target.value; pintarAno(); });
        let timer = null;
        $("#play").addEventListener("click", (e) => {
          if (timer) { clearInterval(timer); timer = null; e.target.textContent = "▶"; return; }
          e.target.textContent = "❚❚";
          timer = setInterval(() => { S.ano = S.ano >= 2025 ? 2016 : S.ano + 1; $("#ano").value = S.ano; pintarAno(); }, 900);
        });
        pintarAno();
        Graficos.linha($("#gTotal"), {
          x: D.serie.anos, fmt: (v) => f0(v) + " ha", fmtEixo: (v) => f0(v), marcarParcial: D.serie.anos.indexOf(2026),
          series: [
            { nome: "Série suavizada (padrão)", valores: D.totais.map((v, i) => (D.serie.anos[i] === 2026 ? null : v)), cor: "#194495" },
            { nome: "Série original do satélite", valores: D.totaisBrutos, cor: "#9aa8ac", tracejado: true },
          ],
        });
      },
      ranking() {
        $("#vista").innerHTML = `
          <div class="seg" style="margin-bottom:10px"><button data-r="ha" class="ativo">Em hectares</button><button data-r="pct">Em percentual</button></div>
          <div class="cartao"><p class="cartao-titulo" id="rkTit"></p><div id="rk"></div>
          <p style="font-size:12px;color:var(--texto-3);margin:8px 0 0">Em percentual, bairros pequenos ou pouco ocupados em 2016 sobem no ranking. As duas medidas respondem perguntas diferentes.</p></div>`;
        const mostrar = (modo) => {
          const lista = D.bairrosOf.map((f) => f.properties).filter((x) => num(modo === "ha" ? x._nova : x._taxa))
            .sort((a, b) => (modo === "ha" ? b._nova - a._nova : b._taxa - a._taxa)).slice(0, 12);
          $("#rkTit").textContent = modo === "ha" ? "Nova área urbanizada 2016–2025" : "Crescimento da área urbanizada 2016–2025";
          Graficos.barras($("#rk"), lista.map((x) => ({ nome: x.bairro, valor: modo === "ha" ? x._nova : x._taxa, rotulo: modo === "ha" ? ha(x._nova) : f0(x._taxa) + "%" })), { cor: "#d1302a", aoClicar: (n) => { S.bairro = n; destacar(); voarPara(n); } });
          pintar("bairros", (pr) => (modo === "ha" ? pr._nova : pr._taxa), "r", { titulo: modo === "ha" ? "Nova área urbanizada 2016–2025 (ha)" : "Crescimento 2016–2025 (%)", fmt: modo === "ha" ? f0 : (v) => f0(v) + "%" });
        };
        $$("[data-r]").forEach((b) => b.addEventListener("click", () => { $$("[data-r]").forEach((x) => x.classList.toggle("ativo", x === b)); mostrar(b.dataset.r); }));
        mostrar("ha");
      },
      direcao() {
        const centro = D.centroides.get("Centro");
        const v = new Array(8).fill(0);
        for (const f of D.bairrosOf) if (f.properties.bairro !== "Centro") v[Analises.setorDirecao(centro, D.centroides.get(f.properties.bairro))] += Math.max(0, f.properties._nova);
        const tot = v.reduce((a, b) => a + b, 0);
        const ord = v.map((x, i) => [x, i]).sort((a, b) => b[0] - a[0]);
        $("#vista").innerHTML = `<div class="resposta"><p>A maior parte da nova área urbanizada está a <strong>${DIRECOES[ord[0][1]]}</strong> (${f0(ord[0][0] / tot * 100)}%) e a <strong>${DIRECOES[ord[1][1]]}</strong> (${f0(ord[1][0] / tot * 100)}%) do Centro.</p></div>
          <div class="cartao"><p class="cartao-titulo">Nova área urbanizada por direção, 2016–2025</p><div id="rosa"></div>
          <p style="font-size:12px;color:var(--texto-3);margin:6px 0 0">Aproximação por bairro. O artigo da pesquisa calcula por pixel e inclui a faixa periurbana de 2 km.</p></div>`;
        Graficos.rosa($("#rosa"), v, { cor: "#d1302a", fmt: ha });
        pintar("bairros", (pr) => pr._nova, "r", { titulo: "Nova área urbanizada 2016–2025 (ha)", fmt: f0 });
      },
      padrao() {
        $("#vista").innerHTML = `<div class="cartao" id="lisaBox"><p class="cartao-titulo">Calculando…</p></div>`;
        setTimeout(() => {
          if (!D.lisa) {
            const viz = Analises.vizinhosQueen(D.bairrosOf);
            D.lisa = Analises.moranLocal(viz, D.bairrosOf.map((f) => f.properties._nova));
            D.lisa.locais.forEach((l, i) => (l.bairro = D.bairrosOf[i].properties.bairro));
          }
          const L = D.lisa;
          const mapaQ = new Map(L.locais.map((l) => [l.bairro, l.p < 0.05 ? l.quad : "NS"]));
          const grupos = (q) => L.locais.filter((l) => mapaQ.get(l.bairro) === q).map((l) => l.bairro);
          const aa = grupos("AA"), bb = grupos("BB");
          $("#lisaBox").innerHTML = `
            <p class="cartao-titulo">O crescimento acontece em manchas ou espalhado?</p>
            <p style="margin:0 0 8px">${L.pGlobal < 0.05 ? `Em <b>manchas</b>: bairros que crescem muito tendem a ficar perto de outros que também crescem (índice de concentração ${f2(L.I)}, chance de ser acaso ${f2(L.pGlobal)}).` : `Sem padrão claro de concentração (índice ${f2(L.I)}; chance de ser acaso ${f2(L.pGlobal)}).`}</p>
            ${aa.length ? `<p style="margin:0 0 6px"><span class="selo" style="background:${LISA_CORES.AA};color:#fff">Concentração de crescimento</span> ${aa.map(esc).join(", ")}</p>` : ""}
            ${bb.length ? `<p style="margin:0 0 6px"><span class="selo" style="background:${LISA_CORES.BB};color:#fff">Concentração de pouco crescimento</span> ${bb.map(esc).join(", ")}</p>` : ""}
            <p style="font-size:12px;color:var(--texto-3);margin:8px 0 0">Mostra associação entre vizinhos, não irregularidade. Variável: nova área urbanizada 2016–2025 (ha). Pode diferir do artigo, que usa outra variável e recorte.</p>`;
          pintarCategorias("bairros", (pr) => (pr.tipo_unidade === "Bairro" ? mapaQ.get(pr.bairro) : null), LISA_CORES, {
            titulo: "Onde o crescimento se concentra", itens: ["AA", "BB", "AB", "BA", "NS"].map((k) => [LISA_CORES[k], LISA_NOMES[k]]), nota: "Significância de 5% (999 permutações).",
          });
        }, 30);
      },
    };
    $$("[data-vista]").forEach((b) => b.addEventListener("click", () => { $$("[data-vista]").forEach((x) => x.classList.toggle("ativo", x === b)); vistas[b.dataset.vista](); }));
    vistas.tempo();
  }

  /* ---------------------------------------------------------------- 03 pessoas */
  const IND_PESSOAS = [
    { k: "dens", nome: "Moradores por km²", campos: { bairros: "densidade_hab_km2", setores: "densidade_hab_km2", hex: "dens" }, rampa: "o", fmt: f0, selo: "calculado" },
    { k: "pop", nome: "Número de moradores", campos: { bairros: "populacao", setores: "populacao", hex: "pop" }, rampa: "o", fmt: f0, selo: "oficial" },
    { k: "idosos", nome: "Idosos (60 anos ou mais)", campos: { bairros: "pct_60m", setores: "pct_60m" }, rampa: "v", fmt: p1, selo: "calculado" },
    { k: "criancas", nome: "Crianças de 0 a 4 anos", campos: { bairros: "pct_0_4", setores: "pct_0_4" }, rampa: "v", fmt: p1, selo: "calculado" },
    { k: "renda", nome: "Renda média do responsável pelo domicílio", campos: { bairros: "renda_media_responsavel", setores: "renda_media_responsavel" }, rampa: "b", fmt: brl, selo: "oficial" },
    { k: "analf", nome: "Pessoas de 15+ anos que não sabem ler", campos: { bairros: "taxa_analfabetismo_15m", setores: "taxa_analfabetismo_15m" }, rampa: "r", fmt: p1, selo: "calculado" },
  ];
  const ESC_NOME = { bairros: "Bairros", setores: "Setores censitários", hex: "Hexágonos de 200 m" };

  function painelIndicadores(p, { pergunta, titulo, lead, lista, metodoHtml, escalaInicial = "bairros", respostaFn }) {
    let ind = lista[0], escala = escalaInicial;
    p.innerHTML = `
      ${cabecalho(pergunta, titulo, lead)}
      <div class="resposta"><p id="resp"></p></div>
      <div class="controles">
        <div class="controle"><label for="ind">O que você quer ver?</label><select id="ind">${lista.map((i) => `<option value="${i.k}">${i.nome}</option>`).join("")}</select></div>
        <div class="controle"><span class="rotulo">Detalhe do mapa</span><div class="seg" id="escalas">${["bairros", "setores", "hex"].map((e) => `<button data-e="${e}">${ESC_NOME[e].split(" ")[0]}</button>`).join("")}</div></div>
      </div>
      <div class="cartao"><p class="cartao-titulo" id="rkTit"></p><div id="rk"></div></div>
      ${metodo(metodoHtml)}`;
    const atualizar = () => {
      if (!ind.campos[escala]) escala = "bairros";
      $$("#escalas button").forEach((b) => { b.disabled = !ind.campos[b.dataset.e]; b.classList.toggle("ativo", b.dataset.e === escala); });
      camadas({ fill: escala });
      const campo = ind.campos[escala];
      pintar(escala, (pr) => pr[campo], ind.rampa, { titulo: `${ind.nome} · ${ESC_NOME[escala]}`, fmt: ind.fmt });
      const lista2 = D.bairrosOf.map((f) => f.properties).filter((x) => num(x[ind.campos.bairros])).sort((a, b) => b[ind.campos.bairros] - a[ind.campos.bairros]);
      $("#rkTit").innerHTML = `Bairros com maiores valores ${SELO[ind.selo]}`;
      Graficos.barras($("#rk"), lista2.slice(0, 8).map((x) => ({ nome: x.bairro, valor: x[ind.campos.bairros], rotulo: ind.fmt(x[ind.campos.bairros]) })), { cor: RAMPA[ind.rampa][3], aoClicar: (n) => { S.bairro = n; destacar(); voarPara(n); } });
      $("#resp").innerHTML = respostaFn(ind, lista2);
    };
    $("#ind").addEventListener("change", (e) => { ind = lista.find((i) => i.k === e.target.value); atualizar(); });
    $$("#escalas button").forEach((b) => b.addEventListener("click", () => { escala = b.dataset.e; atualizar(); }));
    S.cliqueMapa = (e) => {
      const f = mapa.queryRenderedFeatures(e.point, { layers: [`${escala}-f`] })[0];
      if (!f) return;
      const pr = f.properties;
      const nome = escala === "bairros" ? pr.bairro : escala === "setores" ? `Setor ${pr.CD_SETOR}` : "Hexágono de 200 m";
      const sub = escala === "setores" ? pr.bairro_principal : "";
      popup(e.lngLat, `<div class="pop-titulo">${esc(nome)}</div>${sub ? `<div class="pop-sub">${esc(sub)}</div>` : ""}<div class="pop-valor">${ind.nome}: <b>${ind.fmt(num(pr._v) ? pr._v : Number(pr._v))}</b></div>`);
    };
    atualizar();
  }

  function areaPessoas(p) {
    painelIndicadores(p, {
      pergunta: "Onde vivem as pessoas e como vivem?", titulo: "Pessoas e qualidade de vida",
      lead: "Como a população está distribuída e onde estão as maiores necessidades sociais. Troque o detalhe do mapa para ver bairros, setores do Censo ou hexágonos de 200 m.",
      lista: IND_PESSOAS,
      respostaFn: (ind, l) => {
        if (ind.k === "dens" || ind.k === "pop") {
          const tot = l.reduce((a, x) => a + (x.populacao || 0), 0);
          const top = [...l].sort((a, b) => b.populacao - a.populacao).slice(0, 5);
          return `Os 5 bairros mais populosos (${top.map((x) => esc(x.bairro)).join(", ")}) reúnem <strong>${pct(top.reduce((a, x) => a + x.populacao, 0) / tot)}</strong> dos moradores dos 41 bairros.`;
        }
        return `O maior valor está em <strong>${esc(l[0].bairro)}</strong> (${ind.fmt(l[0][ind.campos.bairros])}); o menor, em <strong>${esc(l[l.length - 1].bairro)}</strong> (${ind.fmt(l[l.length - 1][ind.campos.bairros])}).`;
      },
      metodoHtml: `<p><b>Fonte:</b> IBGE, Censo 2022: agregados por setor censitário e CNEFE (endereços). ${SELO.oficial} ${SELO.calculado}</p>
        <p>Os bairros somam os setores censitários. Quando um setor fica em mais de um bairro (96 casos), a população é repartida pelos endereços do CNEFE: isso é uma <b>estimativa espacial</b> ${SELO.estimativa}. No município, 21% da população atribuída aos bairros passou por essa estimativa.</p>
        <p>Os hexágonos de 200 m distribuem a população pelos endereços. Servem para ver detalhes dentro dos bairros.</p>
        <p>A renda é o rendimento médio do responsável pelo domicílio, ponderado pelo número de responsáveis (setores com sigilo excluídos).</p>`,
    });
  }

  /* ---------------------------------------------------------------- 04 serviços */
  const SERVICOS = {
    ubs: { nome: "UBS · toda a população", curto: "UBS", publico: "moradores", campo: "pop", kmh: 4.8 },
    ubs_id: { nome: "UBS · idosos 60+ (caminhando a 3 km/h)", curto: "UBS", publico: "idosos", campo: "p60", kmh: 3 },
    inf: { nome: "Educação infantil pública · crianças de 0–4 anos", curto: "creche/pré-escola", publico: "crianças de 0–4 anos", campo: "p04", kmh: 4.8 },
  };

  function motorAcesso() {
    if (D.motor) return Promise.resolve(D.motor);
    return fetch("dados/rede.json").then((r) => r.json()).then((rede) => {
      const g = Analises.grafo(rede.features.filter((f) => f.geometry.type === "LineString").map((f) => f.geometry.coordinates));
      const bf = D.bairros.features.filter((f) => f.properties.tipo_unidade !== RURAL);
      const cel = D.hex.features.map((f) => {
        const ring = f.geometry.coordinates[0].slice(0, -1);
        const c = [ring.reduce((a, x) => a + x[0], 0) / ring.length, ring.reduce((a, x) => a + x[1], 0) / ring.length];
        const nn = Analises.maisProximo(g, c);
        const pr = f.properties;
        return { pop: +pr.pop || 0, p04: +pr.p04 || 0, p60: +pr.p60 || 0, bairro: bf.find((b) => Analises.naGeometria(c, b.geometry))?.properties.bairro ?? null, node: nn.node, snap: nn.d };
      });
      const pt = (f) => f.geometry.coordinates;
      const ubs = D.saude.features.filter((f) => f.properties.categoria === "UBS/USF").map(pt);
      const inf = D.escolas.features.filter((f) => f.properties.publica === true && f.properties.of_infantil === true).map(pt);
      D.motor = { g, cel, fontes: { ubs, ubs_id: ubs, inf } };
      return D.motor;
    });
  }

  function areaServicos(p) {
    p.innerHTML = `
      ${cabecalho("Os serviços estão perto de quem precisa?", "Serviços e infraestrutura", "Quanto tempo os moradores levam a pé até a UBS ou a escola infantil mais próxima e como estão as ruas de cada bairro.")}
      <div class="seg" style="margin-bottom:12px"><button data-v="pe" class="ativo">Tempo a pé</button><button data-v="ruas">Ruas e saneamento</button></div>
      <div id="vistaServ"></div>`;
    const vistas = { pe: vistaTempoPe, ruas: vistaRuas };
    $$("[data-v]").forEach((b) => b.addEventListener("click", () => { $$("[data-v]").forEach((x) => x.classList.toggle("ativo", x === b)); S.marcando = false; vistas[b.dataset.v]($("#vistaServ")); }));
    vistaTempoPe($("#vistaServ"));
  }

  function vistaTempoPe(box) {
    box.innerHTML = `<div class="cartao"><p class="cartao-titulo">Preparando a rede de ruas (975 km)…</p></div>`;
    camadas({ fill: "acesso", saude: S.serv !== "inf", escolas: S.serv === "inf" });
    mostrarLegenda(null);
    motorAcesso().then((M) => {
      if (S.area !== "servicos") return;
      box.innerHTML = `
        <div class="resposta"><p id="respPe"></p></div>
        <div class="controles">
          <div class="controle"><label for="serv">Serviço</label><select id="serv">${Object.entries(SERVICOS).map(([k, s]) => `<option value="${k}" ${k === S.serv ? "selected" : ""}>${s.nome}</option>`).join("")}</select></div>
          <div class="controle"><label for="lim">Tempo máximo aceitável: <b id="limTxt"></b></label><input type="range" id="lim" min="5" max="30" step="1"></div>
        </div>
        <div class="tiles" id="tilesPe"></div>
        <div class="cartao">
          <p class="cartao-titulo">E se houvesse uma unidade nova?</p>
          <p style="margin:0 0 8px;font-size:13.5px;color:var(--texto-2)">Clique em “Marcar no mapa” e depois no local da unidade. O mapa e os números são recalculados.</p>
          <div class="linha"><button class="btn btn-primario" id="marcar">Marcar no mapa</button><button class="btn" id="limpar">Limpar</button></div>
          <p id="ganho" style="margin:8px 0 0;font-weight:600;color:var(--ok)"></p>
        </div>
        <div class="cartao"><p class="cartao-titulo">Bairros com mais gente longe do serviço</p><div id="longe"></div></div>
        ${metodo(`<p>O tempo é calculado pela <b>rede de ruas</b> (975 km de logradouros da Prefeitura), do centro de cada hexágono de 200 m até a unidade mais próxima, a 4,8 km/h (adulto) ou 3,0 km/h (idoso). ${SELO.estimativa}</p>
          <p>É uma estimativa: não considera relevo, calçadas, travessias ou horários. Os números oficiais do observatório usam o mesmo método, calculado previamente.</p>
          <p><b>Unidades:</b> UBS/USF do CNES; escolas públicas com educação infantil do INEP. ${SELO.oficial}</p>
          <p>O motor de cálculo é o mesmo do Observatório Essencial (<code>lib/obs/acesso.ts</code>): grafo das ruas e caminho mais curto (Dijkstra) a partir de todas as unidades ao mesmo tempo.</p>`)}`;
      const calc = () => {
        const s = SERVICOS[S.serv], lim = S.limites[S.serv];
        const fontes = [...M.fontes[S.serv], ...S.novas.filter((n) => n.serv === S.serv).map((n) => n.ll)];
        const t = Analises.minutos(M.cel, Analises.dijkstra(M.g, fontes), s.kmh);
        const c = Analises.cobertura(M.cel, t, s.campo, lim);
        const tBase = S.novas.some((n) => n.serv === S.serv) ? Analises.minutos(M.cel, Analises.dijkstra(M.g, M.fontes[S.serv]), s.kmh) : t;
        const cBase = Analises.cobertura(M.cel, tBase, s.campo, lim);
        $("#limTxt").textContent = `${lim} min`;
        $("#lim").value = lim;
        $("#respPe").innerHTML = `<strong>${pct(c.share)}</strong> dos ${s.publico} vivem a até <strong>${lim} minutos</strong> a pé de uma ${s.curto}. Cerca de <strong>${f0(Math.round(c.longe / 10) * 10)}</strong> ficam mais longe.${S.serv === "ubs" && lim === 15 && !S.novas.some((n) => n.serv === "ubs") ? `<br><span style="font-size:13px;color:var(--texto-3)">Número oficial do observatório: ${pct(D.resumo.cob_ubs_15min)} (mesmo método, calculado previamente com mais detalhe; o cálculo rápido no navegador simplifica a ligação de cada hexágono à rua).</span>` : ""}`;
        $("#tilesPe").innerHTML = tile(pct(c.share), `${s.publico} a até ${lim} min`) + tile(f0(Math.round(c.longe / 10) * 10), `${s.publico} mais longe que isso`) + tile(f0(c.tempoMedio) + " <small>min</small>", "tempo médio a pé") + tile(fontes.length, `unidades consideradas${S.novas.some((n) => n.serv === S.serv) ? " (com simuladas)" : ""}`);
        const g = c.perto - cBase.perto;
        $("#ganho").textContent = g > 0 ? `A(s) unidade(s) simulada(s) aproximam cerca de ${f0(Math.round(g / 10) * 10)} ${s.publico} do serviço.` : S.novas.some((n) => n.serv === S.serv) ? "Nesse local, a unidade não muda a cobertura dentro do limite escolhido." : "";
        const lg = Analises.longePorBairro(M.cel, t, s.campo, lim).slice(0, 6);
        Graficos.barras($("#longe"), lg.map((x) => ({ nome: x.bairro, valor: x.longe, rotulo: f0(Math.round(x.longe / 10) * 10) })), { cor: "#f26a4b", aoClicar: (n) => voarPara(n) });
        const fc = { type: "FeatureCollection", features: D.hex.features.map((f, i) => {
          const v = t[i], w = M.cel[i][s.campo];
          const cor = v == null ? "#9aa1a3" : v <= lim * 0.5 ? "#0f9f8f" : v <= lim ? "#7fd3b8" : v <= lim * 1.5 ? "#f9a98a" : v <= lim * 2 ? "#f26a4b" : "#b81f0a";
          return { type: "Feature", geometry: f.geometry, properties: { _c: w > 0 ? cor : null, t: v, w, i } };
        }) };
        mapa.getSource("acesso").setData(fc);
        mapa.getSource("novas").setData({ type: "FeatureCollection", features: S.novas.filter((n) => n.serv === S.serv).map((n) => ({ type: "Feature", properties: {}, geometry: { type: "Point", coordinates: n.ll } })) });
        camadas({ fill: "acesso", saude: S.serv !== "inf", escolas: S.serv === "inf" });
        mapa.getSource("novas").setData({ type: "FeatureCollection", features: S.novas.filter((n) => n.serv === S.serv).map((n) => ({ type: "Feature", properties: {}, geometry: { type: "Point", coordinates: n.ll } })) });
        mostrarLegenda({ titulo: `Tempo a pé até ${s.curto} (limite ${lim} min)`, itens: [["#0f9f8f", `até ${Math.round(lim / 2)} min`], ["#7fd3b8", `até ${lim} min`], ["#f9a98a", `até ${Math.round(lim * 1.5)} min`], ["#f26a4b", `até ${lim * 2} min`], ["#b81f0a", `mais de ${lim * 2} min`], ["#9aa1a3", "sem ligação pela rede de ruas"]], nota: "Hexágonos de 200 m com moradores. Estimativa pela rede de ruas." });
        S._t = t;
      };
      $("#serv").addEventListener("change", (e) => { S.serv = e.target.value; calc(); });
      $("#lim").addEventListener("input", (e) => { S.limites[S.serv] = +e.target.value; calc(); });
      $("#marcar").addEventListener("click", () => { S.marcando = true; mapa.getCanvas().style.cursor = "crosshair"; $("#marcar").textContent = "Clique no mapa…"; });
      $("#limpar").addEventListener("click", () => { S.novas = S.novas.filter((n) => n.serv !== S.serv); calc(); });
      S.cliqueMapa = (e) => {
        if (S.marcando) {
          S.novas.push({ serv: S.serv, ll: [e.lngLat.lng, e.lngLat.lat] });
          S.marcando = false; mapa.getCanvas().style.cursor = ""; $("#marcar").textContent = "Marcar no mapa";
          calc(); return;
        }
        const pt = mapa.queryRenderedFeatures(e.point, { layers: ["saude", "escolas"] })[0];
        if (pt) { popup(e.lngLat, `<div class="pop-titulo">${esc(pt.properties.nome)}</div><div class="pop-sub">${esc(pt.properties.bairro || "")}</div>`); return; }
        const h = mapa.queryRenderedFeatures(e.point, { layers: ["acesso-f"] })[0];
        if (!h) return;
        const c = M.cel[h.properties.i], t = S._t[h.properties.i], s = SERVICOS[S.serv];
        popup(e.lngLat, `<div class="pop-titulo">Hexágono de 200 m</div><div class="pop-sub">${esc(c.bairro || "Fora dos bairros")}</div>
          <div class="pop-valor">Moradores estimados: <b>${f0(c.pop)}</b>${s.campo !== "pop" ? `<br>${s.publico}: <b>${f0(c[s.campo])}</b>` : ""}<br>Tempo a pé até a ${s.curto} mais próxima: <b>${t == null ? "sem ligação" : f0(t) + " min"}</b></div>`);
      };
      calc();
    });
  }

  const IND_RUAS = [
    { k: "pav", nome: "Moradores em ruas sem pavimentação", campos: { bairros: "pct_mor_sem_pavimentacao", setores: "pct_mor_sem_pavimentacao" }, rampa: "r", fmt: p1, selo: "oficial" },
    { k: "ilu", nome: "Moradores em ruas sem iluminação", campos: { bairros: "pct_mor_sem_iluminacao" }, rampa: "r", fmt: p1, selo: "oficial" },
    { k: "cal", nome: "Moradores em ruas sem calçada", campos: { bairros: "pct_mor_sem_calcada" }, rampa: "r", fmt: p1, selo: "oficial" },
    { k: "esg", nome: "Domicílios com esgoto adequado", campos: { bairros: "pct_dom_esgoto_adequado" }, rampa: "b", fmt: p1, selo: "oficial" },
    { k: "agua", nome: "Domicílios ligados à rede de água", campos: { bairros: "pct_dom_agua_rede" }, rampa: "b", fmt: p1, selo: "oficial" },
    { k: "lixo", nome: "Domicílios com coleta de lixo", campos: { bairros: "pct_dom_lixo_coletado" }, rampa: "b", fmt: p1, selo: "oficial" },
  ];
  function vistaRuas(box) {
    const fake = document.createElement("div");
    painelIndicadores(fake, {
      pergunta: "", titulo: "", lead: "", lista: IND_RUAS,
      respostaFn: (ind, l) => `Maior valor: <strong>${esc(l[0].bairro)}</strong> (${ind.fmt(l[0][ind.campos.bairros])}). Menor: <strong>${esc(l[l.length - 1].bairro)}</strong> (${ind.fmt(l[l.length - 1][ind.campos.bairros])}).`,
      metodoHtml: `<p><b>Fonte:</b> IBGE, Censo 2022: características do entorno dos domicílios (pavimentação, iluminação, calçada) e dos domicílios (água, esgoto, lixo). ${SELO.oficial}</p><p>Esgoto, água e lixo vêm do agregado do IBGE por bairro; por isso só existem na escala de bairro.</p>`,
    });
    box.innerHTML = "";
    [...fake.children].filter((c) => !c.matches(".pergunta, h1, .lead")).forEach((c) => box.appendChild(c));
  }

  /* ---------------------------------------------------------------- 05 ambiente */
  function areaAmbiente(p) {
    const IND = [
      { k: "lst", nome: "Temperatura da superfície", rampa: "r", fmt: grau, porAno: true, f: (s, a) => s.serie[a].lst, selo: "pesquisa" },
      { k: "ndvi", nome: "Índice de vegetação", rampa: "g", fmt: f2, porAno: true, f: (s, a) => s.serie[a].ndvi, selo: "pesquisa" },
      { k: "hot", nome: "Área muito quente (% do bairro)", rampa: "r", fmt: p1, porAno: true, f: (s, a) => s.serie[a].hotspotPct, selo: "pesquisa" },
      { k: "arv", nome: "Moradores em ruas sem árvores", rampa: "o", fmt: p1, porAno: false, f: (s, a, pr) => pr.pct_mor_sem_arvores, selo: "oficial" },
      { k: "prior", nome: "Prioridade para arborização", rampa: "v", fmt: (v) => f0(v), porAno: false, f: (s, a, pr) => pr._prior, selo: "exploratoria" },
    ];
    // prioridade exploratória: calor alto + pouca vegetação + ruas sem árvores (posições relativas, 0–100)
    const base = D.bairrosOf.map((f) => f.properties);
    const rank = (arr, alto) => { const o = [...arr].map((v, i) => [v, i]).filter((x) => num(x[0])).sort((a, b) => a[0] - b[0]); const r = new Array(arr.length).fill(null); o.forEach(([, i], k) => (r[i] = alto ? k / (o.length - 1) : 1 - k / (o.length - 1))); return r; };
    const rl = rank(base.map((x) => x._lst25), true), rn = rank(base.map((x) => x._ndvi25), false), ra = rank(base.map((x) => x.pct_mor_sem_arvores), true);
    base.forEach((x, i) => (x._prior = num(rl[i]) && num(rn[i]) && num(ra[i]) ? ((rl[i] + rn[i] + ra[i]) / 3) * 100 : null));

    let ind = IND[0];
    const mun = D.serie.municipal;
    p.innerHTML = `
      ${cabecalho("Onde a cidade está mais quente e menos verde?", "Meio ambiente e clima", "Temperatura da superfície e vegetação medidas por satélite de 2016 a 2025, junto com a arborização das ruas registrada pelo Censo.")}
      <div class="resposta"><p id="respAmb"></p></div>
      <div class="controles">
        <div class="controle"><label for="indAmb">O que você quer ver?</label><select id="indAmb">${IND.map((i) => `<option value="${i.k}">${i.nome}</option>`).join("")}</select></div>
        <div class="controle" id="anoBox"><label for="anoAmb">Ano: <b id="anoAmbTxt">${S.ano}</b></label><input type="range" id="anoAmb" min="2016" max="2025" value="${S.ano}"></div>
      </div>
      <div class="aviso" id="avisoLst"><b>Temperatura da superfície não é a temperatura do ar.</b> É o calor do chão, telhados e asfalto medido pelo satélite num dia de céu limpo, por volta das 9h30. Serve para comparar lugares, não para dizer quanto calor as pessoas sentem.</div>
      <div class="cartao"><p class="cartao-titulo" id="rkAmbTit"></p><div id="rkAmb"></div></div>
      <div class="cartao"><p class="cartao-titulo">Temperatura média da superfície no município</p><div id="gLst"></div></div>
      <div class="cartao"><p class="cartao-titulo">Parcela urbanizada do município (%)</p><div id="gUrb"></div>
        <p style="font-size:12px;color:var(--texto-3);margin:6px 0 0">A temperatura varia muito de um ano para o outro por causa do clima do dia da imagem. A urbanização cresce de forma contínua. Comparar os dois gráficos ajuda a separar tendência de oscilação.</p></div>
      ${metodo(`<p><b>Temperatura da superfície:</b> banda térmica do Landsat 8/9 (Coleção 2, nível 2), mediana anual por bairro, processada no Earth Engine pela pesquisa Visão Arapiraca. <b>Área muito quente:</b> parcela do bairro acima do limiar de calor da cidade naquele ano. ${SELO.pesquisa}</p>
        <p><b>Índice de vegetação (NDVI):</b> Sentinel-2, de −1 a 1; quanto maior, mais vegetação verde. ${SELO.pesquisa}</p>
        <p><b>Moradores em ruas sem árvores:</b> Censo 2022, entorno dos domicílios. ${SELO.oficial}</p>
        <p><b>Prioridade para arborização</b> ${SELO.exploratoria}: média das posições relativas (0 a 100) de três critérios em 2025: superfície mais quente, menos vegetação e mais moradores em ruas sem árvores. É uma proposta para discussão, <b>não</b> é um resultado do artigo.</p>`)}`;
    const atualizar = () => {
      $("#anoBox").style.display = ind.porAno ? "" : "none";
      $("#avisoLst").style.display = ind.k === "lst" || ind.k === "hot" ? "" : "none";
      const val = (pr) => { const s = D.serieDe(pr.bairro); return pr.tipo_unidade === "Bairro" && s ? ind.f(s, S.ano, pr) : null; };
      pintar("bairros", val, ind.rampa, { titulo: `${ind.nome}${ind.porAno ? ", " + S.ano : ""}`, fmt: ind.fmt, nota: ind.selo === "exploratoria" ? "Análise exploratória, para discussão." : ind.selo === "oficial" ? "IBGE, Censo 2022." : "Satélite. Série da pesquisa Visão Arapiraca." });
      const l = base.map((pr) => ({ pr, v: val(pr) })).filter((x) => num(x.v)).sort((a, b) => b.v - a.v);
      $("#rkAmbTit").innerHTML = `${ind.k === "ndvi" ? "Bairros com mais vegetação" : "Bairros com maiores valores"} ${SELO[ind.selo]}`;
      if (ind.k === "lst") {
        const media = D.serie.municipal.find((m) => m.ano === S.ano).lst;
        $("#rkAmbTit").innerHTML = `Bairros mais quentes que a média do município (${grau(media)}) ${SELO.pesquisa}`;
        Graficos.barras($("#rkAmb"), l.slice(0, 8).map((x) => ({ nome: x.pr.bairro, valor: x.v - media, rotulo: `${grau(x.v)} <small style="color:var(--texto-3);font-weight:400">(${x.v - media >= 0 ? "+" : ""}${f1(x.v - media)})</small>` })), { cor: RAMPA.r[3], aoClicar: (n) => { S.bairro = n; destacar(); voarPara(n); } });
      } else {
        Graficos.barras($("#rkAmb"), l.slice(0, 8).map((x) => ({ nome: x.pr.bairro, valor: x.v, rotulo: ind.fmt(x.v) })), { cor: RAMPA[ind.rampa][3], aoClicar: (n) => { S.bairro = n; destacar(); voarPara(n); } });
      }
      const top = l[0], fim = l[l.length - 1];
      $("#respAmb").innerHTML = ind.k === "lst" ? `Em ${S.ano}, a superfície mais quente foi a de <strong>${esc(top.pr.bairro)}</strong> (${grau(top.v)}) e a mais fresca, a de <strong>${esc(fim.pr.bairro)}</strong> (${grau(fim.v)}): diferença de <strong>${f1(top.v - fim.v)} °C</strong>.`
        : ind.k === "ndvi" ? `Em ${S.ano}, <strong>${esc(top.pr.bairro)}</strong> tinha mais vegetação e <strong>${esc(fim.pr.bairro)}</strong>, menos.`
        : ind.k === "prior" ? `Pelos três critérios combinados, os bairros com maior prioridade para arborização são <strong>${l.slice(0, 3).map((x) => esc(x.pr.bairro)).join(", ")}</strong>.`
        : `Maior valor: <strong>${esc(top.pr.bairro)}</strong> (${ind.fmt(top.v)}). Menor: <strong>${esc(fim.pr.bairro)}</strong> (${ind.fmt(fim.v)}).`;
    };
    $("#indAmb").addEventListener("change", (e) => { ind = IND.find((i) => i.k === e.target.value); atualizar(); });
    $("#anoAmb").addEventListener("input", (e) => { S.ano = +e.target.value; $("#anoAmbTxt").textContent = S.ano; atualizar(); });
    Graficos.linha($("#gLst"), { x: mun.map((m) => m.ano), fmt: grau, fmtEixo: f0, marcarParcial: mun.findIndex((m) => m.ano === 2026), series: [{ nome: "Temperatura", valores: mun.map((m) => m.lst), cor: "#d1302a" }] });
    Graficos.linha($("#gUrb"), { x: mun.map((m) => m.ano), fmt: p1, fmtEixo: f0, marcarParcial: mun.findIndex((m) => m.ano === 2026), series: [{ nome: "Urbanizado", valores: mun.map((m) => m.urbanoPct), cor: "#194495" }] });
    camadas({ fill: "bairros" });
    S.cliqueMapa = (e) => {
      const f = mapa.queryRenderedFeatures(e.point, { layers: ["bairros-f"] })[0];
      if (!f || f.properties.tipo_unidade !== "Bairro") return;
      const pr = D.props.get(f.properties.bairro), s = D.serieDe(pr.bairro).serie[S.ano];
      popup(e.lngLat, `<div class="pop-titulo">${esc(pr.bairro)}</div><div class="pop-sub">${S.ano}</div><div class="pop-valor">Temperatura da superfície: <b>${grau(s.lst)}</b><br>Índice de vegetação: <b>${f2(s.ndvi)}</b><br>Área muito quente: <b>${p1(s.hotspotPct)}</b><br>Ruas sem árvores (Censo): <b>${p1(pr.pct_mor_sem_arvores)}</b></div>`);
    };
    atualizar();
  }

  /* ---------------------------------------------------------------- 06 bairro */
  function iptAtual() {
    const lista = D.bairrosOf.map((f) => ({ bairro: f.properties.bairro, ...Analises.ipt(f.properties, S.pesos) })).filter((x) => x.valor != null).sort((a, b) => b.valor - a.valor);
    lista.forEach((x, i) => { x.pos = i + 1; x.classe = ["Muito alta", "Alta", "Média", "Baixa", "Muito baixa"][Math.min(4, Math.floor((i / lista.length) * 5))]; });
    return lista;
  }

  function areaBairro(p) {
    const nomes = D.bairrosOf.map((f) => f.properties.bairro).sort((a, b) => a.localeCompare(b, "pt-BR"));
    if (!S.bairro) S.bairro = "Centro";
    const pr = D.props.get(S.bairro), s = D.serieDe(S.bairro);
    const ipt = iptAtual(), meu = ipt.find((x) => x.bairro === S.bairro);
    const med = (k) => { const v = D.bairrosOf.map((f) => f.properties[k]).filter(num).sort((a, b) => a - b); return v[Math.floor(v.length / 2)]; };
    const mun25 = D.serie.municipal.find((m) => m.ano === 2025);
    const est = pr.pct_pop_estimativa_espacial;
    const linhas = [
      ["Moradores", f0(pr.populacao), num(est) && est > 0 ? `${f0(est)}% por estimativa espacial` : "Censo 2022"],
      ["Moradores por km²", f0(pr.densidade_hab_km2), `mediana dos bairros: ${f0(med("densidade_hab_km2"))}`],
      ["Renda média do responsável", brl(pr.renda_media_responsavel), `mediana: ${brl(med("renda_media_responsavel"))}`],
      ["Idosos (60+)", p1(pr.pct_60m), `mediana: ${p1(med("pct_60m"))}`],
      ["Moradores a até 15 min a pé de UBS", pct(pr.cob_ubs_15min), `município: ${pct(D.resumo.cob_ubs_15min)}`],
      ["Crianças a até 10 min de ed. infantil", pct(pr.cob_infantil_10min), `município: ${pct(D.resumo.cob_infantil_10min)}`],
      ["Ruas sem pavimentação (moradores)", p1(pr.pct_mor_sem_pavimentacao), `mediana: ${p1(med("pct_mor_sem_pavimentacao"))}`],
      ["Esgoto adequado (domicílios)", p1(pr.pct_dom_esgoto_adequado), "IBGE, agregado por bairro"],
      ["Lotes sem construção", p1(pr.pct_lotes_sem_construcao), "cadastro imobiliário"],
      ["Área urbanizada em 2025", s ? ha(s.serie[2025].urb) : "—", s ? `${pct(s.serie[2025].urb / s.areaHa)} do bairro` : ""],
      ["Nova área urbanizada 2016–2025", ha(pr._nova), num(pr._taxa) ? `+${f0(pr._taxa)}%` : ""],
      ["Temperatura da superfície 2025", grau(pr._lst25), `município: ${grau(mun25.lst)}`],
      ["Índice de vegetação 2025", f2(pr._ndvi25), `município: ${f2(mun25.ndvi)}`],
    ];
    p.innerHTML = `
      ${cabecalho("Como é o meu bairro?", "Conheça seu bairro", "Escolha um bairro na lista ou clique no mapa.")}
      <div class="controles"><div class="controle"><label for="selB">Bairro</label><select id="selB">${nomes.map((n) => `<option ${n === S.bairro ? "selected" : ""}>${esc(n)}</option>`).join("")}</select></div></div>
      <div class="cartao">
        <div class="ficha-cab"><p class="cartao-titulo" style="font-size:18px;margin:0">${esc(S.bairro)}</p>
          ${meu ? `<span class="selo selo-indice" title="Índice de Necessidades do Território">Necessidades: ${meu.pos}º de ${ipt.length}</span>` : ""}</div>
        ${num(est) && est > 0 ? `<div class="aviso" style="margin:10px 0 4px">${f0(est)}% da população deste bairro é <b>estimativa espacial</b>: vem de setores do Censo que ficam em mais de um bairro.</div>` : ""}
        ${pr.crescimento_sem_infraestrutura === true || pr.crescimento_sem_infraestrutura === "True" ? `<div class="aviso" style="margin:6px 0 4px">Este bairro <b>cresceu sem que a infraestrutura acompanhasse</b>.</div>` : ""}
        <table class="ficha-tabela">${linhas.map(([a, b, c]) => `<tr><td>${a}<span class="ref">${c}</span></td><td><b>${b}</b></td></tr>`).join("")}</table>
      </div>
      <div class="cartao"><p class="cartao-titulo">Área urbanizada ano a ano (ha)</p><div id="gB"></div></div>
      <div class="cartao">
        <p class="cartao-titulo">Comparar com outros bairros</p>
        <div class="linha"><select id="addComp"><option value="">Adicionar bairro…</option>${nomes.filter((n) => n !== S.bairro).map((n) => `<option>${esc(n)}</option>`).join("")}</select></div>
        <div class="chips" id="chips"></div>
        <div id="tabComp"></div>
      </div>
      <button class="btn" id="baixarFicha">Baixar ficha (CSV)</button>
      ${metodo(`<p>A ficha reúne dados do Censo 2022 ${SELO.oficial}, indicadores calculados ${SELO.calculado}, estimativas de acesso a pé ${SELO.estimativa} e a série de satélite da pesquisa ${SELO.pesquisa}.</p><p>A posição no Índice de Necessidades segue os pesos definidos em <a href="#planejar">Planejar o futuro</a>.</p>`)}`;
    $("#selB").addEventListener("change", (e) => { S.bairro = e.target.value; S.comparar = S.comparar.filter((x) => x !== S.bairro); irPara("bairro"); voarPara(S.bairro); });
    if (s) Graficos.linha($("#gB"), { x: D.serie.anos, fmt: (v) => ha(v), fmtEixo: f0, marcarParcial: D.serie.anos.indexOf(2026), zeroBase: true,
      series: [{ nome: "Série suavizada", valores: D.serie.anos.map((a) => (a === 2026 ? null : s.serie[a].urb)), cor: "#194495" }, { nome: "Série original do satélite", valores: D.serie.anos.map((a) => s.serie[a].urbBruto), cor: "#9aa8ac", tracejado: true }] });
    const comparar = () => {
      $("#chips").innerHTML = S.comparar.map((n) => `<span class="chip">${esc(n)} <button data-rm="${esc(n)}" aria-label="Remover ${esc(n)}">×</button></span>`).join("");
      $$("[data-rm]").forEach((b) => b.addEventListener("click", () => { S.comparar = S.comparar.filter((x) => x !== b.dataset.rm); comparar(); destacar(); }));
      if (!S.comparar.length) { $("#tabComp").innerHTML = '<p style="font-size:13px;color:var(--texto-3);margin:6px 0 0">Adicione até 3 bairros para comparar.</p>'; return; }
      const todos = [S.bairro, ...S.comparar];
      const linhasC = [
        ["Moradores", "populacao", f0, true], ["Moradores por km²", "densidade_hab_km2", f0, true], ["Renda média", "renda_media_responsavel", brl, true],
        ["A até 15 min de UBS", "cob_ubs_15min", pct, true], ["Ruas sem pavimentação", "pct_mor_sem_pavimentacao", p1, true],
        ["Nova área 2016–2025", "_nova", ha, true], ["Temperatura 2025", "_lst25", grau, true], ["Vegetação 2025", "_ndvi25", f2, true],
      ];
      $("#tabComp").innerHTML = `<table class="tabela"><tr><th></th>${todos.map((n) => `<th class="num">${esc(n)}</th>`).join("")}</tr>${linhasC.map(([rot, k, fm]) => {
        const vs = todos.map((n) => D.props.get(n)[k]); const mx = Math.max(...vs.filter(num));
        return `<tr><td>${rot}</td>${vs.map((v) => `<td class="num ${v === mx ? "maior" : ""}">${fm(v)}</td>`).join("")}</tr>`;
      }).join("")}</table><p style="font-size:12px;color:var(--texto-3);margin:6px 0 0">Em destaque, o maior valor de cada linha (não necessariamente o melhor).</p>`;
    };
    $("#addComp").addEventListener("change", (e) => { const n = e.target.value; if (n && !S.comparar.includes(n) && S.comparar.length < 3) S.comparar.push(n); e.target.value = ""; comparar(); destacar(); });
    $("#baixarFicha").addEventListener("click", () => {
      const csv = "indicador;valor;referencia\n" + linhas.map((l) => l.map((x) => `"${String(x).replace(/"/g, '""')}"`).join(";")).join("\n");
      const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob(["﻿" + csv], { type: "text/csv" })); a.download = `ficha_${S.bairro.replace(/\s+/g, "_")}.csv`; a.click();
    });
    comparar();
    camadas({ fill: "bairros" });
    pintar("bairros", (x) => (x.tipo_unidade === "Bairro" ? x.populacao : null), "o", { titulo: "Moradores por bairro", fmt: f0 });
    S.cliqueMapa = (e) => {
      const f = mapa.queryRenderedFeatures(e.point, { layers: ["bairros-f"] })[0];
      if (!f || f.properties.tipo_unidade !== "Bairro") return;
      S.bairro = f.properties.bairro; S.comparar = S.comparar.filter((x) => x !== S.bairro); irPara("bairro");
    };
  }

  /* ---------------------------------------------------------------- 07 planejar */
  function areaPlanejar(p) {
    const NOMES = { d_renda: "Renda baixa", d_educacao: "Analfabetismo", d_saneamento: "Esgoto inadequado", d_entorno: "Entorno precário", d_cobertura: "Pouco acesso a serviços", d_dependentes: "Muitas crianças e idosos", d_crescimento: "Crescimento recente" };
    p.innerHTML = `
      ${cabecalho("Onde precisamos agir primeiro?", "Planejar o futuro", "O Índice de Necessidades do Território combina sete dimensões. Ajuste a importância de cada uma e veja como o ranking muda.")}
      <div class="resposta"><p id="respPl"></p></div>
      <div class="cartao"><p class="cartao-titulo">Importância de cada dimensão</p><div class="pesos" id="pesos">
        ${Analises.DIMS.map(([k]) => `<div class="peso"><label for="w_${k}">${NOMES[k]}</label><input type="range" id="w_${k}" data-k="${k}" min="0" max="3" step="1" value="${S.pesos[k]}"><output id="o_${k}">${S.pesos[k]}</output></div>`).join("")}
      </div><div class="linha" style="margin-top:8px"><button class="btn" id="iguais">Pesos iguais</button><label class="linha" style="font-size:13px;gap:6px"><input type="checkbox" id="csi"> Destacar bairros que cresceram sem infraestrutura</label></div></div>
      <div class="cartao"><p class="cartao-titulo">Bairros com maiores necessidades ${SELO.indice}</p><div id="rkPl"></div></div>
      <div class="linha"><button class="btn" id="csvPl">Baixar ranking (CSV)</button><button class="btn" id="simPl">Simular nova UBS ou creche →</button></div>
      ${metodo(`<p>Cada dimensão é um valor de 0 a 1 por bairro, calculado no Observatório Essencial a partir do Censo 2022, do acesso a pé e da série de expansão urbana. O índice é a <b>média ponderada</b> das dimensões. ${SELO.indice}</p>
        <p><b>Correção aplicada neste demonstrativo:</b> só entram no cálculo as dimensões com valor, e o bairro precisa ter pelo menos 5 das 7 para ser classificado. Para os 41 bairros atuais, que têm as 7 dimensões, o ranking é o mesmo da versão original.</p>
        <p>O índice indica onde olhar primeiro. Não substitui a análise técnica nem a escuta da população. Nome técnico: IPT (Índice de Prioridade Territorial).</p>`)}`;
    const atualizar = () => {
      const l = iptAtual();
      const mapaV = new Map(l.map((x) => [x.bairro, x]));
      pintar("bairros", (pr) => (pr.tipo_unidade === "Bairro" ? mapaV.get(pr.bairro)?.valor : null), "r", { titulo: "Índice de Necessidades do Território", fmt: f2 });
      Graficos.barras($("#rkPl"), l.slice(0, 10).map((x) => ({ nome: x.bairro, valor: x.valor, rotulo: f2(x.valor), motivo: "Pesa mais: " + x.motivos.join(" e ") })), { cor: "#d1302a", aoClicar: (n) => { S.bairro = n; destacar(); voarPara(n); } });
      $("#respPl").innerHTML = `Com os pesos atuais, os bairros com maiores necessidades são <strong>${l.slice(0, 3).map((x) => esc(x.bairro)).join(", ")}</strong>.`;
      S._ipt = l;
    };
    $$("#pesos input").forEach((i) => i.addEventListener("input", () => { S.pesos[i.dataset.k] = +i.value; $(`#o_${i.dataset.k}`).textContent = i.value; atualizar(); }));
    $("#iguais").addEventListener("click", () => { Analises.DIMS.forEach(([k]) => { S.pesos[k] = 1; $(`#w_${k}`).value = 1; $(`#o_${k}`).textContent = 1; }); atualizar(); });
    $("#csi").addEventListener("change", (e) => camadas({ fill: "bairros", csi: e.target.checked }));
    $("#csvPl").addEventListener("click", () => {
      const cab = "posicao;bairro;indice;classe;principais_motivos;" + Analises.DIMS.map(([k]) => k).join(";");
      const csv = cab + "\n" + S._ipt.map((x) => [x.pos, x.bairro, x.valor.toFixed(4), x.classe, x.motivos.join(" e "), ...Analises.DIMS.map(([k]) => D.props.get(x.bairro)[k])].join(";")).join("\n");
      const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob(["﻿" + `# Pesos: ${JSON.stringify(S.pesos)}\n` + csv], { type: "text/csv" })); a.download = "indice_necessidades_arapiraca.csv"; a.click();
    });
    $("#simPl").addEventListener("click", () => irPara("servicos"));
    camadas({ fill: "bairros" });
    S.cliqueMapa = (e) => {
      const f = mapa.queryRenderedFeatures(e.point, { layers: ["bairros-f"] })[0];
      if (!f || f.properties.tipo_unidade !== "Bairro") return;
      const x = S._ipt.find((r) => r.bairro === f.properties.bairro);
      if (x) popup(e.lngLat, `<div class="pop-titulo">${esc(x.bairro)}</div><div class="pop-valor">Índice: <b>${f2(x.valor)}</b> · ${x.pos}º de ${S._ipt.length} (${x.classe})<br>Pesa mais: ${x.motivos.join(" e ")}</div><button class="btn-link" onclick="window.__ficha('${esc(x.bairro).replace(/'/g, "\\'")}')">Abrir ficha →</button>`);
    };
    atualizar();
  }

  /* ---------------------------------------------------------------- 08 dados */
  function areaDados(p) {
    const A = D.artigo;
    const grupos = {};
    for (const f of D.fontes) (grupos[f.grupo] = grupos[f.grupo] || []).push(f);
    p.innerHTML = `
      ${cabecalho("De onde vêm os números?", "Dados e conhecimento", "Fontes, métodos, limitações e a pesquisa científica que sustenta o observatório.")}
      <div class="cartao">
        <p class="cartao-titulo">Pesquisa publicada ${SELO.pesquisa}</p>
        <p style="margin:0 0 4px"><b>${esc(A.titulo)}</b></p>
        <p style="margin:0 0 4px;font-size:13.5px">${A.autores.map(esc).join("; ")}. ${esc(A.evento)}.</p>
        <p style="margin:0 0 8px;font-size:13.5px">DOI: <a href="https://doi.org/${A.doi}" target="_blank" rel="noopener">${A.doi}</a> · Plataforma original (versão de referência do artigo): <a href="${A.plataforma_original}" target="_blank" rel="noopener">city-growth-spy.lovable.app</a></p>
        ${A.conferido ? "" : `<div class="aviso" style="margin:6px 0">${esc(A.nota)}</div>`}
        <table class="ficha-tabela">${A.resultados.map((r) => `<tr><td>${esc(r.rotulo)}</td><td><b>${esc(r.valor)}</b></td></tr>`).join("")}</table>
        <h3>Método</h3><ul class="fontes-lista">${A.metodo.map((m) => `<li>${esc(m)}</li>`).join("")}</ul>
        <p style="font-size:12.5px;color:var(--texto-3);margin:6px 0 0">Os números do artigo usam regra de persistência e recorte próprios. Por isso diferem da série anual exibida em “A cidade que cresce”, que é a série operacional suavizada da mesma pesquisa.</p>
      </div>
      <div class="cartao">
        <p class="cartao-titulo">Como ler cada informação</p>
        <table class="ficha-tabela">
          <tr><td>${SELO.oficial}</td><td style="text-align:left">Valor publicado por um órgão oficial, na escala original (ex.: população do setor censitário).</td></tr>
          <tr><td>${SELO.calculado}</td><td style="text-align:left">Fórmula aplicada a dados oficiais, sem redistribuir valores entre áreas (ex.: taxa de analfabetismo).</td></tr>
          <tr><td>${SELO.estimativa}</td><td style="text-align:left">Envolve redistribuição ou suposição geográfica (ex.: tempo a pé, setor dividido entre bairros).</td></tr>
          <tr><td>${SELO.indice}</td><td style="text-align:left">Combinação de indicadores com pesos, para apoiar decisões (ex.: Índice de Necessidades).</td></tr>
          <tr><td>${SELO.pesquisa}</td><td style="text-align:left">Série de satélite produzida pela pesquisa Visão Arapiraca (Earth Engine).</td></tr>
          <tr><td>${SELO.exploratoria}</td><td style="text-align:left">Proposta nova, para discussão. Ainda não validada nem publicada.</td></tr>
        </table>
      </div>
      <div class="cartao">
        <p class="cartao-titulo">Bases utilizadas</p>
        <ul class="fontes-lista">
          <li><b>IBGE, Censo 2022</b>: setores censitários (427), agregados por setor e por bairro, CNEFE (120.158 endereços).</li>
          <li><b>CNES</b>: estabelecimentos de saúde (51 mapeados; 38 UBS/USF).</li>
          <li><b>INEP</b>: catálogo de escolas (155 na base operacional; a exportação original tinha 181, conciliação a documentar).</li>
          <li><b>Prefeitura de Arapiraca</b>: bairros 2016 (41 + 8 vilas), logradouros (975 km), cadastro imobiliário (só contagens).</li>
          <li><b>Visão Arapiraca</b>: Dynamic World V1, Sentinel-2, Landsat 8/9 (2016–2026), processados no Google Earth Engine.</li>
        </ul>
        <p style="font-size:12.5px;color:var(--texto-3);margin:6px 0 0">${D.fontes.length} arquivos de origem registrados, com endereço e data de download (${Object.keys(grupos).length} grupos).</p>
      </div>
      <div class="cartao">
        <p class="cartao-titulo">Limitações conhecidas</p>
        <ul class="fontes-lista">
          <li>2026 é ano parcial (jan–out) e não entra em comparações.</li>
          <li>A série de satélite é agregada por bairro; detalhes dentro do bairro exigem a análise por pixel.</li>
          <li>Temperatura da superfície não é temperatura do ar.</li>
          <li>Tempo a pé é estimado pela rede de ruas, sem relevo nem calçadas.</li>
          <li>21% da população dos bairros passou por estimativa espacial.</li>
          <li>Expansão detectada por satélite não significa ocupação irregular.</li>
        </ul>
      </div>
      <div class="cartao">
        <p class="cartao-titulo">Documentos do projeto</p>
        <ul class="fontes-lista">
          <li><a href="docs/MAPA_DE_FUNCIONALIDADES.md">Mapa de funcionalidades (o que fica, muda e entra)</a></li>
          <li><a href="docs/PROMPTS_LOVABLE.md">Prompts para evoluir o Observatório no Lovable</a></li>
          <li><a href="assets/METODOLOGIA.md">Metodologia completa do Observatório Essencial</a></li>
        </ul>
      </div>`;
    camadas({ fill: "bairros" });
    pintarCategorias("bairros", (pr) => (pr.tipo_unidade === "Bairro" ? (pr.pct_pop_estimativa_espacial > 0 ? "e" : "o") : null), { e: "#fbbd83", o: "#a8dca4" }, {
      titulo: "População do bairro", itens: [["#a8dca4", "Toda vinda de setores contidos no bairro"], ["#fbbd83", "Parte vem de estimativa espacial"]],
    });
    S.cliqueMapa = (e) => {
      const f = mapa.queryRenderedFeatures(e.point, { layers: ["bairros-f"] })[0];
      if (!f || f.properties.tipo_unidade !== "Bairro") return;
      const pr = D.props.get(f.properties.bairro);
      popup(e.lngLat, `<div class="pop-titulo">${esc(pr.bairro)}</div><div class="pop-valor">População por estimativa espacial: <b>${f0(pr.pct_pop_estimativa_espacial)}%</b></div>`);
    };
  }

  /* ================================================================ início */
  window.__ficha = (nome) => { S.bairro = nome; irPara("bairro"); };

  async function main() {
    montarMenu();
    $("#menuBtn").addEventListener("click", () => { const m = $("#menu"); const ab = m.classList.toggle("aberto"); $("#menuBtn").setAttribute("aria-expanded", String(ab)); });
    $$(".mapa-ferramentas [data-fundo]").forEach((b) => b.addEventListener("click", () => fundo(b.dataset.fundo)));
    try {
      await carregar();
      await iniciarMapa();
    } catch (e) {
      $("#carregando").textContent = "Não foi possível carregar os dados. Abra o site por um servidor (GitHub Pages ou python -m http.server).";
      console.error(e);
      return;
    }
    $("#carregando").hidden = true;
    const h = location.hash.slice(1);
    irPara(AREAS.some((a) => a.k === h) ? h : "inicio");
    window.addEventListener("hashchange", () => { const k = location.hash.slice(1); if (k !== S.area && AREAS.some((a) => a.k === k)) irPara(k); });
  }
  main();
})();
