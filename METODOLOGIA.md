# Metodologia

## 1. Bases

| Base | Arquivo | Uso |
|---|---|---|
| IBGE: malha de setores 2022 | arapiraca_2700300_setores_CD2022.kmz (427 setores) | unidade mínima |
| IBGE: agregados por setor (universo) | básico, demografia, alfabetização, renda do responsável, entorno (moradores) | indicadores por setor |
| IBGE: agregados por bairro | básico, características do domicílio 2 | saneamento por bairro; validação |
| IBGE: CNEFE 2022 | 2700300_ARAPIRACA (120.158 endereços; 96.045 domiciliares) | dasimetria e população por endereço |
| CNES | cnes_estabelecimentos (471 em Arapiraca) | saúde |
| INEP: Catálogo de Escolas | exportação de 181 escolas | educação |
| Prefeitura: bairros | Bairros_2016 (41 bairros + 8 vilas/núcleos) | referência territorial |
| Prefeitura: logradouros | Logradouros.shp (975 km) | rede de caminhada |
| Prefeitura: cadastro imobiliário | LOTES_DB (99.893 lotes) | lotes sem construção (só contagens) |
| City Growth Spy | expansão/prioridade 2016–2025 | crescimento urbano |

Cálculos em SIRGAS 2000 / UTM 24S (EPSG:31984). Exportação em WGS84.

## 2. Três níveis de confiabilidade

- **Dado oficial:** valor publicado, na escala publicada (ex.: população do setor; saneamento do bairro IBGE).
- **Indicador calculado:** fórmula sobre dados oficiais, sem redistribuir valores entre territórios (ex.: taxa de analfabetismo do setor; bairro formado só por setores contidos nele).
- **Estimativa espacial:** envolve redistribuição espacial ou suposição geográfica (ex.: setor partilhado entre bairros; coberturas a pé).

Cada bairro informa `pct_pop_estimativa_espacial`. No município, 21% da população atribuída aos bairros passou por estimativa espacial.

## 3. Setores × bairros

1. **Atribuição dos endereços:** o CNEFE usa a codificação prévia dos setores, com sufixo "P". Desses códigos, 41 não existem na malha final e 73 setores finais não aparecem no CNEFE. Quando o setor declarado existe na malha final e o ponto está a até 100 m dele, o setor declarado é mantido; nos demais casos (11.090 endereços), vale o setor da malha que contém o ponto.
2. **População por endereço:** cada endereço domiciliar recebe pop. do setor ÷ nº de endereços do setor. O mesmo vale para os grupos etários. Dois setores com população e sem endereço receberam um ponto sintético.
3. **Peso setor → bairro** = população dos endereços do setor que caem no bairro ÷ população do setor. Com ≥ 98% num só bairro, o setor é tratado como contido; nos 96 setores partilhados, como estimativa espacial (dasimetria pelo CNEFE). A população não foi dividida por área.
4. **Agregação:** contagens são somadas com os pesos; taxas são recalculadas a partir das contagens somadas. O rendimento do bairro é a média ponderada pelo número de responsáveis, excluídos os setores com sigilo.
5. **Validação:** a soma dos bairros, das vilas e da zona rural dá 234.697, contra 234.696 do Censo (diferença de arredondamento). Ver `validacao_populacao_bairros.csv`.

**Bairros IBGE × bairros municipais:** 295 setores têm bairro atribuído pelo IBGE, com coincidência média de 97,7% da área no bairro de mesmo nome (16 setores abaixo de 90%). Outros 132 setores não têm bairro no IBGE, e parte deles fica dentro de bairros municipais (caso do Bom Sucesso). Por isso a base municipal é a referência, e o agregado do IBGE por bairro só entra no saneamento, com a escala informada.

## 4. Grupos etários (limitação do universo por setor)

As faixas publicadas são quinquenais. Proxies usados: **0–4 anos** para educação infantil (sem as crianças de 5 anos), **5–14 anos** para fundamental e **15–19 anos** para médio (inclui 18–19). Razão de dependência = (0–14 + 60+) / 15–59, porque o setor não separa 65+.

## 5. Equipamentos

- **Saúde:** são considerados ativos os estabelecimentos sem motivo de desativação no cadastro. **UBS/USF:** tipos 1 e 2 cujo nome contém UBS, centro de saúde, posto de saúde ou USF (unidades de acolhimento, presídio e ambulatório de saúde mental ficam de fora). A esfera administrativa segue a natureza jurídica (1 = pública, 2 = privada, 3 = sem fins lucrativos, 4 = pessoa física). Coordenadas zeradas ou fora do município ficam de fora. Também se compara a coordenada com o bairro do endereço: uma UBS rural mais de 300 m fora da vila do endereço é movida para o centro da vila (2 casos); nos outros casos, o registro é marcado "verificar".
- **Escolas:** entram as que estão em funcionamento (19 paralisadas excluídas do cálculo de acesso). Das 53 escolas sem coordenada, 45 foram localizadas pelo CNEFE e 8 ficaram sem local. A busca seguiu esta ordem: (a) nome do estabelecimento de ensino, com similaridade ≥ 0,82; (b) logradouro + número; (c) logradouro com número aproximado; (d) centroide do logradouro, só se a extensão for ≤ 1,5 km; (e) centroide do CEP, exceto CEPs genéricos. A precisão fica no campo `precisao_localizacao`.

## 6. Tempo de caminhada

- **Grafo:** logradouros nodificados nas interseções, vértices arredondados a 1 m e conectores de até 8 m para extremidades soltas (116). Resultado: 7.526 nós e 10.480 arestas.
- **Ligação à rede:** endereços e equipamentos ligam-se à aresta mais próxima. O custo é o afastamento até a aresta mais o trecho percorrido até cada extremidade.
- **Cálculo:** Dijkstra multi-origem por tipo de serviço, guardando a unidade mais próxima, o que dá a área de influência de cada equipamento pela rede.
- **Velocidades:** 4,8 km/h (80 m/min); reduzida, 3,0 km/h (50 m/min).
- **Isócronas:** trechos de rua alcançáveis com buffer de 60 m (profundidade típica de lote), dissolvidos.
- **Limites:** a distância é pela rede, e o tempo não foi medido. A declividade não foi considerada (Tobler opcional quando houver MDE). Travessias de rodovias foram tratadas como livres onde a base tem cruzamento. Componentes desconectados ficam sem acesso.
- **Comparação:** pela rede, o percurso é em média 1,4 vez a distância em linha reta (mediana).

## 7. Índices

- **ICEP:** média de 5 coberturas: UBS 15 min (população total); UBS 15 min a 3 km/h (60+); ed. infantil pública 10 min (0–4); fundamental público 15 min (5–14); médio público 20 min (15–19).
- **IPT (bairros):** média de 7 dimensões, normalizadas por min-máx com winsorização em 5–95%, em que 1 é a maior necessidade:
  - renda (invertida);
  - analfabetismo 15+;
  - esgoto inadequado (IBGE bairro);
  - entorno (média de sem pavimentação, sem árvores e sem calçada);
  - 1 − ICEP;
  - razão de dependência;
  - nova área urbanizada 2016–2025.

  Os pesos são iguais e editáveis no painel, e as classes são quintis. É indicador de apoio à decisão, não dado oficial.
- **IPT por setor:** 5 dimensões (sem saneamento e sem crescimento). Setores com menos de 50 habitantes ficam sem índice.
- **Crescimento sem infraestrutura:** nova área acima da mediana dos 41 bairros e ICEP abaixo da mediana.
