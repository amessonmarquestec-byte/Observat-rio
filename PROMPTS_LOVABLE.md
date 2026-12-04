# Prompts para o Lovable: passos 1 a 3

Use **um prompt por vez**, no projeto **Observatório Essencial**. Depois de cada um:
1. teste o guia de acesso (tempo a pé + simular unidade nova), a troca bairro/setor/hexágono e a ficha PDF;
2. confira que os testes em `src/test/` continuam passando;
3. só então siga para o próximo.

Se algo quebrar, use o histórico de versões do Lovable para voltar.

---

## Passo 1: Reorganizar o menu, sem mexer em cálculos

```
OBJETIVO: reorganizar a navegação do Observatório em 8 áreas temáticas, SEM alterar nenhum cálculo, dado ou componente de análise.

NÃO ALTERAR (regra absoluta):
- src/lib/obs/acesso.ts (Dijkstra, cobertura, simulação)
- src/lib/obs/config.ts (indicadores, IPT, quintis)
- os arquivos em public/dados/
- os testes em src/test/
- o comportamento do mapa MapLibre, das escalas Bairros/Setores/Hexágonos, das isócronas, da simulação de unidade nova e das exportações

O QUE FAZER:
1. Substituir o seletor "Guia de acesso / Explorar temas" e a grade de 7 temas por um menu com 8 áreas:
   1. A cidade em números (página inicial, com os cartões do resumo.json)
   2. A cidade que cresce (indicadores do tema Expansão + alerta crescimento sem infraestrutura + lotes sem construção)
   3. Pessoas e qualidade de vida (temas População e Renda)
   4. Serviços e infraestrutura (Guia de acesso completo + temas Saúde e Educação + isócronas + pavimentação e esgoto do tema Entorno)
   5. Meio ambiente e clima (moradores sem árvores do tema Entorno; deixar espaço preparado para temperatura e vegetação)
   6. Conheça seu bairro (busca + ficha do bairro existente + PDF)
   7. Planejar o futuro (IPT com pesos, ranking e simulação de unidade nova)
   8. Dados e conhecimento (METODOLOGIA.md, fontes.json, explicação dos indicadores)
2. Cada área reutiliza os componentes e indicadores que já existem; apenas reagrupe.
3. Na interface, exibir o IPT como "Índice de Necessidades do Território (IPT)". Não renomear variáveis no código.
4. No topo de cada área, uma frase curta dizendo o que ela responde (ex.: "Quanto tempo os moradores levam a pé até a UBS mais próxima?").
5. Menus sem siglas. Siglas e fórmulas ficam no bloco "Como foi calculado?".
6. Manter responsividade (celular, tablet, computador).

ANTES DE IMPLEMENTAR: liste quais componentes vão para cada área e confirme que nenhum cálculo será alterado. Depois implemente.
```

---

## Passo 2: Correções de qualidade

```
OBJETIVO: corrigir quatro problemas de qualidade, com testes.

1. IPT com dados ausentes (src/lib/obs/config.ts → computeIpt):
   - Hoje um valor ausente conta como 0 e o peso continua no denominador.
   - Novo comportamento: somar apenas dimensões com valor numérico; dividir pela soma dos pesos dessas dimensões.
   - Retornar também a cobertura (nº de dimensões válidas / 7).
   - Se a cobertura for menor que 5/7, não classificar o bairro: mostrar "dados insuficientes".
   - Para os 41 bairros atuais (todos com as 7 dimensões), o ranking NÃO pode mudar. Adicionar teste em src/test/ipt.test.ts provando isso e um teste com dimensão ausente.

2. Estimativa espacial na ficha do bairro:
   - Quando pct_pop_estimativa_espacial > 0, mostrar um selo: "X% da população deste bairro é estimativa espacial (setores partilhados)", com link para a seção 3 da metodologia.

3. Escolas (181 × 155):
   - Na METODOLOGIA.md, acrescentar uma linha explicando a diferença entre as 181 escolas da exportação do INEP e as 155 da base operacional. Deixar o texto marcado como [A PREENCHER PELO NTGT] para eu completar o motivo.

4. Níveis de confiabilidade:
   - Unificar em 4 categorias, iguais na metodologia e no catálogo de indicadores: Dado oficial · Indicador calculado · Estimativa espacial · Índice de apoio à decisão.

Não alterar nenhuma outra lógica.
```

---

## Passo 3: Série histórica do Visão Arapiraca (expansão e clima)

Antes deste passo, copie para o Essencial, em `public/dados/`, os arquivos
`gee-arapiraca.json` e `gee-clima.json` (estão em `city-growth-spy/src/lib/territory/data/`).

```
OBJETIVO: incorporar a série anual 2016–2026 do projeto Visão Arapiraca às áreas "A cidade que cresce" e "Meio ambiente e clima".

DADOS (já copiados para public/dados/):
- gee-arapiraca.json: por bairro e ano → built (fração construída, Dynamic World), urbanoHa, ndvi, ndbi, bui, ibi
- gee-clima.json: por bairro e ano → lst, lstMax, lstMin, hotspotPct, hotspotHa, resfriamento, pressao, ndvi, urbanoPct; e série municipal

REGRAS:
1. Junção pelo nome do bairro, normalizando espaços repetidos (há "Senador Teotônio  Vilela" com dois espaços). Registrar no console qualquer bairro sem correspondência.
2. Série de área urbanizada: aplicar regressão isotônica (Pool Adjacent Violators, não decrescente) em 2016–2025, igual ao projeto original. Validação obrigatória: (urbanoHa suavizado 2025 − 2016) deve bater com exp_nova_area_ha_2016_2025 de bairros.json (diferença ≤ 0,05 ha). Criar teste para isso.
3. Manter disponível a série bruta (alternador "série original / série suavizada").
4. 2026 é composição PARCIAL (jan–out): mostrar com rótulo "parcial" e NÃO usar em taxas, rankings ou comparações anuais.
5. Não exibir IBI na interface (valores extremos na base bruta). NDBI e BUI só no bloco "Como foi calculado?".
6. Temperatura: sempre "temperatura da superfície (satélite)", com aviso de que não é a temperatura do ar.

O QUE CRIAR:
A. Em "A cidade que cresce":
   - linha do tempo 2016–2025 (controle deslizante) colorindo os bairros pela área urbanizada do ano;
   - gráfico da área urbanizada total por ano;
   - ranking dos bairros que mais cresceram, com alternância entre hectares e percentual.
B. Em "Meio ambiente e clima":
   - mapa da temperatura da superfície por bairro e ano;
   - mapa do índice de vegetação (NDVI) por bairro e ano;
   - gráfico municipal: temperatura × percentual urbanizado ao longo dos anos.
C. Em cada gráfico/mapa: fonte ("Visão Arapiraca, Earth Engine: Dynamic World V1, Sentinel-2, Landsat 8/9"), período e o selo "série da pesquisa publicada" com link para a área Dados e conhecimento.

NÃO ALTERAR: guia de acesso, IPT, escalas, simulação, exportações.
```

---

## Próximos passos (depois do 3)

4. Ligar a tabela `indicadores_bairro_ano` do Supabase (pipeline anual) para 2026+.
5. "Onde o crescimento se concentra?": portar `moran()` e LISA de `city-growth-spy/src/lib/territory/stats.ts` (queen, 999 permutações, semente fixa, FDR).
6. Ficha do bairro + comparador (até 3 bairros).
7. Área restrita com login (cadastro, alertas, vistorias).
