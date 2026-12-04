# Mapa de funcionalidades: Observatório Essencial + Visão Arapiraca

Levantamento feito a partir do código-fonte dos dois projetos Lovable (dezembro/2026).
Legenda: **FICA** = mantém como está · **MUDA** = mantém o cálculo, muda a apresentação ou o lugar · **ENTRA** = novo no Essencial · **CORRIGIR** = problema encontrado no código.

---

## 1. O que cada projeto tem hoje

### Observatório Essencial (`essencial-platform`)

Aplicação de página única (`src/components/obs/Observatorio.tsx`, ~1.050 linhas) com mapa MapLibre e dois modos.

| Funcionalidade | Onde está no código | Dados |
|---|---|---|
| Mapa com 5 fundos (satélite, satélite+rótulos, claro, escuro, vetorial) | `buildStyle()` | Esri, OpenFreeMap |
| **Três escalas**: bairros (41 + 8 vilas), setores (427), **hexágonos de 200 m (1.772)** | `SRC`, `ESC_LABEL` | `bairros.json`, `setores.json`, `hex.json` |
| **Guia de acesso**: tempo a pé até UBS / UBS para idosos (3 km/h) / ed. infantil, com limite ajustável | `lib/obs/acesso.ts` (Dijkstra multi-origem na rede de 975 km) | `rede.json`, `saude.json`, `escolas.json` |
| **Simulação de unidade nova** (clique no mapa → recalcula cobertura e ganho) | `novas`, `ganho` | idem |
| Bairros com mais gente "longe" do serviço | `longePorBairro()` | idem |
| **Isócronas** 5/10/15/20/30 min, animação, velocidade de idoso | `ISO_SETS`, `MINS` | `isocronas.json` |
| Isócrona por equipamento ao clicar numa UBS/escola | `equip()` | `isocronas_equipamento.json` |
| 7 temas com 21 indicadores (Prioridade, Saúde, Educação, População, Renda, Entorno, Expansão) | `lib/obs/config.ts → TEMAS` | `bairros.json` etc. |
| **IPT** com 7 dimensões e pesos ajustáveis + ranking em quintis | `computeIpt`, `rankIpt` | `d_*` em `bairros.json` |
| Alerta "crescimento sem infraestrutura" (15 bairros) | `csi()` | `bairros.json` |
| Visualização 3D por densidade | `show3d` | |
| Ficha do bairro + PDF | `exportPdf()` | |
| Exportação CSV (ranking), GeoJSON, PNG | `export*()` | |
| Busca de bairro, "Como usar", metodologia em Markdown | `ComoUsar.tsx`, `Guia.tsx`, `METODOLOGIA.md` | |
| Detalhamento de cada indicador (o que mede, cálculo, fonte, leitura) | `lib/obs/indicadores.ts` | |
| Testes automatizados (acesso, IPT, rotas) | `src/test/` | |

> O Essencial **já recebe dados do City Growth Spy**: os campos `exp_*` de `bairros.json` e o arquivo `expansao.json` (ITU, pressão de expansão, confiança). Conferi: a nova área 2016–2025 de cada bairro no Essencial é igual à série `gee-arapiraca.json` suavizada por regressão isotônica (diferença máxima de 0,01 ha). A integração começou certa. Falta trazer a **série anual completa** e o **clima**.

### Visão Arapiraca / City Growth Spy (`city-growth-spy`)

Aplicação com 13 páginas, dados do Earth Engine embutidos e Supabase.

| Página | O que faz | Base |
|---|---|---|
| `/` Visão geral | KPIs, mapa por bairro, radar de transformação | `gee-arapiraca.json` |
| `/evolucao` | Compara quaisquer dois anos 2016–2026 por bairro | idem |
| `/dinamica` | Dinâmica urbana, rosa direcional (8 setores) | idem + `stats.ts → windRose` |
| `/padroes` | Moran global, LISA (queen, 999 permutações, FDR), Getis-Ord Gi*, métricas de paisagem | `stats.ts` |
| `/tendencias` | Cenários exploratórios (continuidade, aceleração, contenção) | `intel.ts` |
| `/prioridades` | ITU, tipologias, pressão de expansão | `intel.ts` |
| `/diagnostico` | Diagnóstico didático por bairro | `intel.ts`, `clima.ts` |
| `/relatorios` | Relatórios em PDF | `relatorio.ts` |
| `/assistente` | Interpretação assistida por IA (gateway Lovable, com limite de uso) | `assistente.server.ts` |
| `/metodologia`, `/metodologias` | Documentação dos índices e protocolos | |
| Glossário interativo | `GlossarioIndicadores.tsx`, `glossario.ts` | |
| Clima urbano | LST, máx/mín, hotspots, resfriamento, pressão térmica por bairro e ano | `gee-clima.json` |
| Scripts GEE + protocolo de validação | `gee/*.js`, `PROTOCOLO_VALIDACAO.md` | |

---

## 2. Destino de cada funcionalidade no novo menu

| Funcionalidade | Origem | Decisão | Novo lugar |
|---|---|---|---|
| Mapa base, fundos, busca | Essencial | **FICA** | Todas as áreas |
| Escalas bairro / setor / hexágono | Essencial | **FICA** | Pessoas · Serviços |
| Guia de acesso (tempo a pé) | Essencial | **FICA** | Serviços e infraestrutura |
| Simulação de unidade nova | Essencial | **FICA** (amplia depois) | Serviços → também em Planejar o futuro |
| Isócronas e isócrona por equipamento | Essencial | **FICA** | Serviços e infraestrutura |
| Temas Saúde / Educação | Essencial | **MUDA** (agrupa) | Serviços e infraestrutura |
| Temas População / Renda | Essencial | **MUDA** (agrupa) | Pessoas e qualidade de vida |
| Tema Entorno | Essencial | **MUDA** (separa) | Pavimentação/esgoto → Serviços; árvores → Meio ambiente; lotes vazios → A cidade que cresce |
| Tema Expansão | Essencial | **MUDA** (vira área própria) | A cidade que cresce |
| IPT + pesos + ranking | Essencial | **MUDA** (só o nome na tela) | Planejar o futuro, como "Índice de Necessidades do Território" |
| Crescimento sem infraestrutura | Essencial | **FICA** | A cidade que cresce + Planejar o futuro |
| 3D, exportações, ficha PDF | Essencial | **FICA** | Barra de ferramentas do mapa; ficha em Conheça seu bairro |
| Como usar / indicadores explicados | Essencial | **FICA** | Bloco "Como foi calculado?" em cada análise |
| Série anual 2016–2026 por bairro | Visão | **ENTRA** | A cidade que cresce (linha do tempo) |
| Comparação entre anos | Visão | **ENTRA** | A cidade que cresce |
| Rosa direcional | Visão | **ENTRA** | A cidade que cresce ("Para onde a cidade cresce?") |
| Moran / LISA / Getis-Ord | Visão | **ENTRA** com linguagem simples | A cidade que cresce ("Onde o crescimento se concentra?"); depois disponível para outros indicadores |
| Clima urbano (LST, hotspots) | Visão | **ENTRA** | Meio ambiente e clima |
| NDVI / NDBI / BUI / IBI | Visão | **ENTRA** NDVI na tela; NDBI/BUI/IBI só no detalhamento | Meio ambiente e clima |
| ITU, tipologias, cenários | Visão | **ENTRA** em fase posterior | Planejar o futuro (cenários), sempre rotulados como estimativa |
| Diagnóstico por bairro | Visão | **ENTRA** fundido com a ficha | Conheça seu bairro |
| Relatórios PDF | Visão | **ENTRA** depois | Dados e conhecimento |
| Assistente IA | Visão | **DEPOIS**, restrito às bases | Fase final |
| Metodologia, glossário, protocolo de validação | Ambos | **MUDA** (unifica) | Dados e conhecimento |
| Página do artigo SBSR (DOI, autoria, método) | novo | **ENTRA** | Dados e conhecimento |
| Cadastro (lotes sem construção, divergências) | Essencial (contagens) | **ENTRA em área restrita** | Fora do site público: só login NTGT |

**O City Growth Spy continua no ar, congelado**, como versão de referência citada no artigo. O Essencial importa dados e métodos, mas não substitui o original.

---

## 3. Problemas encontrados no código

| # | Problema | Onde | Correção sugerida |
|---|---|---|---|
| 1 | `computeIpt` trata valor ausente como 0 e mantém o peso no denominador | `lib/obs/config.ts` | Calcular só sobre dimensões com valor; exigir cobertura mínima (ex.: ≥ 5 de 7) e informar a cobertura na ficha |
| 2 | Metodologia cita **181 escolas** do INEP; a base operacional tem **155** | `METODOLOGIA.md` × `escolas.json` | Documentar a conciliação (fechadas, sem coordenada, fora do município…) |
| 3 | 21% da população dos bairros é **estimativa espacial**, mas a ficha não destaca isso | `pct_pop_estimativa_espacial` | Selo "estimativa" na ficha quando o valor do bairro for > 0 |
| 4 | Metodologia fala em 3 níveis de confiabilidade; o catálogo usa 4 categorias | `METODOLOGIA.md` × `indicadores.ts` | Unificar (sugestão: oficial · calculado · estimativa espacial · índice de apoio à decisão) |
| 5 | Nome divergente: "Senador Teotônio **dois espaços** Vilela" no Visão × espaço simples no Essencial | `gee-arapiraca.json` | Normalizar espaços na junção, ou usar código do bairro como chave |
| 6 | Série bruta do Dynamic World tem quedas artificiais (ex.: 2020 em vários bairros) | `gee-arapiraca.json` | Já tratado com regressão isotônica no Visão. Manter série bruta disponível para auditoria |
| 7 | Os totais da série embutida (soma dos bairros, suavizada: 2.324 ha em 2016 → 3.891 ha em 2025) **não são os números do artigo** (que usa regra de persistência e outro recorte) | `gee-arapiraca.json` × artigo | Mostrar os números do artigo como "referência publicada", separados da série operacional |
| 8 | 2026 é composição parcial (jan–out) | ambos | Rotular sempre como parcial; não usar em taxas anuais |
| 9 | IBI tem valores extremos na base bruta (ex.: −188) | `gee-arapiraca.json` | Não exibir IBI na interface pública |
| 10 | `.env` do Visão vai junto no ZIP | `city-growth-spy/.env` | Não versionar `.env` em repositório público (são chaves publicáveis, mas é má prática) |

---

## 4. Público × restrito

| Público (qualquer pessoa) | Restrito (login NTGT/SMDUMA) |
|---|---|
| Indicadores agregados por bairro, setor e hexágono | Lotes, inscrições e divergências cadastrais |
| Expansão urbana agregada, temperatura, vegetação | Alertas de expansão fora dos limites, para fiscalização |
| Acesso a serviços, simulações | Registro de vistorias e evidências |
| Metodologia e artigo | Cenários internos de priorização |

Implementação: Supabase Auth + Row Level Security, com rotas `/interno/*` protegidas.
