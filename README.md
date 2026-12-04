# Observatório Territorial de Arapiraca: demonstrativo

Demonstrativo da integração entre dois projetos do **NTGT/SMDUMA, Prefeitura de Arapiraca**:

- **Observatório Essencial**: Censo 2022 por bairro, setor e hexágono; acesso a pé a UBS e escolas; Índice de Prioridade Territorial; simulação de unidades.
- **Visão Arapiraca (City Growth Spy)**: série 2016–2026 de expansão urbana, vegetação e temperatura da superfície (Google Earth Engine), base do artigo apresentado ao XXII SBSR.

Tudo numa navegação **didática**, organizada por perguntas e não por técnicas:

| # | Área | Pergunta |
|---|---|---|
| 01 | A cidade em números | Como está a cidade? |
| 02 | A cidade que cresce | Onde a cidade está crescendo? |
| 03 | Pessoas e qualidade de vida | Onde vivem as pessoas e como vivem? |
| 04 | Serviços e infraestrutura | Os serviços estão perto de quem precisa? |
| 05 | Meio ambiente e clima | Onde a cidade está mais quente e menos verde? |
| 06 | Conheça seu bairro | Como é o meu bairro? |
| 07 | Planejar o futuro | Onde precisamos agir primeiro? |
| 08 | Dados e conhecimento | De onde vêm os números? |

Cada análise tem três níveis: **uma frase com a resposta**, **mapa e gráficos** para entender melhor e **"Como foi calculado?"** com método, fonte e limitações.

## O que foi preservado dos projetos originais

- Escalas **bairro / setor censitário / hexágono de 200 m**.
- **Tempo a pé pela rede de ruas** (975 km) com limite ajustável, velocidade de idoso e **simulação de unidade nova**. O motor é o mesmo do Essencial (`lib/obs/acesso.ts`), rodando no navegador.
- **Índice de Prioridade Territorial** com pesos ajustáveis, aqui chamado na tela de *Índice de Necessidades do Território*. Usa a correção para dados ausentes; o ranking dos 41 bairros é o mesmo do original.
- Série anual de expansão com **regressão isotônica** e série bruta lado a lado; **2026 marcado como parcial**.
- **Moran local (LISA)** com vizinhança por fronteira, 999 permutações, semente fixa e FDR, como em `lib/territory/stats.ts`.
- **Rosa direcional** da expansão.
- Selos de confiabilidade: dado oficial, indicador calculado, estimativa espacial, índice de apoio à decisão, série da pesquisa, análise exploratória.

## Publicar no GitHub Pages

1. Crie um repositório (ex.: `observatorio-arapiraca-demo`) e envie o conteúdo desta pasta para a raiz.
2. Em **Settings → Pages**, escolha *Deploy from a branch*, branch `main`, pasta `/ (root)`.
3. O site fica em `https://<seu-usuario>.github.io/observatorio-arapiraca-demo/`.

Não há etapa de build: é HTML, CSS e JavaScript puros. A biblioteca de mapas (MapLibre GL) vem do jsDelivr e o mapa base do OpenFreeMap. Se o mapa base não carregar, os dados aparecem sobre um fundo neutro.

### Rodar no computador

```bash
python -m http.server 8000
# abra http://localhost:8000
```

Abrir o `index.html` direto do disco não funciona, porque o navegador bloqueia a leitura dos arquivos JSON.

## Estrutura

```
index.html, styles.css
js/app.js          áreas, mapa e interface
js/analises.js     acesso a pé (Dijkstra), Moran/LISA, quintis, índice corrigido
js/graficos.js     gráficos SVG simples (linha, barras, rosa)
dados/             bases do Observatório Essencial + serie.json + artigo.json
scripts/preparar_series.py   gera dados/serie.json a partir das bases do Visão Arapiraca
docs/MAPA_DE_FUNCIONALIDADES.md   o que fica, muda e entra; problemas encontrados no código
docs/PROMPTS_LOVABLE.md           prompts dos passos 1 a 3 para evoluir o projeto no Lovable
```

### Atualizar a série

```bash
python scripts/preparar_series.py
```

O script junta as bases pelo nome do bairro (normalizando espaços) e **valida** que a nova área 2016–2025 de cada bairro bate com a do Observatório Essencial (diferença ≤ 0,05 ha). Se não bater, ele para com erro.

## Antes de divulgar

- `dados/artigo.json` está com `"conferido": false`: os números do artigo foram transcritos de uma leitura do PDF e precisam ser conferidos pelo autor. Depois de conferir, troque para `true`.
- A **prioridade para arborização** é uma análise exploratória criada para este demonstrativo. Não é resultado do artigo.
- Este repositório só tem dados **agregados**. Dados cadastrais por lote não devem ser publicados aqui.

## Créditos

Núcleo Técnico de Gerência Territorial (NTGT), Secretaria Municipal de Desenvolvimento Urbano e Meio Ambiente (SMDUMA), Prefeitura Municipal de Arapiraca, Alagoas.
Pesquisa: Amesson Marques da Costa e Rosa Maria Ângelo de Oliveira Lira. DOI [10.5281/zenodo.23343357](https://doi.org/10.5281/zenodo.23343357).

Fontes: IBGE (Censo 2022, CNEFE), CNES, INEP, Prefeitura de Arapiraca, Google Earth Engine (Dynamic World V1, Sentinel-2, Landsat 8/9), OpenFreeMap / OpenStreetMap, Esri World Imagery.
