# Créditos das imagens e marcas

Imagens e marcas de terceiros usadas no RioWay. A logomarca da Prefeitura do Rio foi baixada do Wikimedia Commons em 28/11/2026 e redimensionada; ela aparece no rodapé do site, que traz um link para esta página ("Créditos e licenças"). O uso da logomarca não indica apoio da Prefeitura do Rio ao RioWay. As figuras animadas da página inicial foram desenhadas em código pelo time, no dia.

| Arquivo                         | O que mostra                                             | Autor                                  | Licença                                                         | Fonte                                                                                                                                                                                                      | Edições                                                                                                 |
| ------------------------------- | -------------------------------------------------------- | -------------------------------------- | --------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| `brand/prefeitura-rio-2025.png` | Logomarca vertical da Prefeitura do Rio, lançada em 2025 | Prefeitura da Cidade do Rio de Janeiro | [CC BY 3.0 BR](https://creativecommons.org/licenses/by/3.0/br/) | [Commons](https://commons.wikimedia.org/wiki/File:Logomarca_da_Prefeitura_do_Rio_de_Janeiro_na_vertical_lan%C3%A7ada_em_2025.png), que cita https://www.rio.rj.gov.br/web/guest/identidade-visual-da-marca | Redimensionada de 744×952 para 187×240. Usada só no rodapé, ao lado da linha "Trilha Prefeitura do Rio" |

## Dados do mapa

- Posições de ônibus e BRT, nomes e trajetos das linhas: SMTR, Prefeitura do Rio de Janeiro (`dados.mobilidade.rio`).
- Traçado e estações do metrô (`lib/traffic/metro-lines.json`) e o mapa de fundo: © colaboradores do [OpenStreetMap](https://www.openstreetmap.org/copyright), licença ODbL; mapa servido pelo OpenFreeMap.
- Contorno do município do Rio de Janeiro (`lib/traffic/regions.json`, base da camada Regiões): © colaboradores do [OpenStreetMap](https://www.openstreetmap.org/copyright), licença ODbL, via Nominatim. A divisão em regiões é a regra operacional do RioWay, aproximada, não o limite oficial.
- Endereços digitados na busca: as sugestões aparecem enquanto se digita, vindas do [Photon](https://photon.komoot.io), serviço público da komoot sobre dados do OpenStreetMap (© colaboradores do [OpenStreetMap](https://www.openstreetmap.org/copyright), licença ODbL). A página do Photon pede uso justo: "You can use the API for your project, but please be fair - extensive usage will be throttled", e não garante disponibilidade. Quando o texto tem um número, a busca também consulta o "Buscador de endereços e logradouros SIURB", da Prefeitura da Cidade do Rio de Janeiro ([GeocodeServer](https://pgeo3.rio.rj.gov.br/arcgis/rest/services/Geocode/Geocode_composto_SIURB/GeocodeServer)), que procura na base de números de porta e no Cadastro de Logradouros (CADLOG); a página do serviço, lida em 28/11/2026, não traz texto de direitos autorais nem termos de uso. Só ao apertar Enter, e se os dois não acharem nada, a busca vai ao Nominatim, do OpenStreetMap (licença ODbL). Todas as consultas saem da rota do próprio app.
- População e domicílios por bairro (Censo 2022, IBGE), pontos de parada do SPPO, itinerários de ônibus regulares e garagens do SPPO: portal de dados abertos da Prefeitura do Rio, [data.rio](https://datariov2-pcrj.hub.arcgis.com), lidos pelos serviços ArcGIS e carregados no Supabase do projeto.
- GPS da frota de sábado, 21/11/2026, usado na alocação de recursos e na simulação da aba Civil: SMTR, Prefeitura do Rio de Janeiro, do acervo do desafio (`github.com/jucmaluco/builders-day-rio`).

## Feito pelo time

- Os modelos 3D dos veículos e dos personagens dos agentes (`components/map/models`), montados em código a partir de primitivas, no dia do evento.

- `brand/rioway-mark.svg`, `brand/rioway-mark-mono.svg`, `brand/rioway-logo.svg`, `brand/rioway-logo-dark.svg` e `app/icon.svg`: a marca do RioWay (um pino de mapa com o Pão de Açúcar e uma onda do calçadão), desenhada pelo time no dia do evento, nas cores da Prefeitura.

## Cores

As cores do tema seguem a paleta da Prefeitura do Rio: azul `#004A80` (Pantone 7693 C) e ciano `#00C0F3` (Pantone 311 C), do [Manual de Marca da Prefeitura do Rio](https://www.rio.rj.gov.br/dlstatic/10112/91205/4307299/RioPrefeitura_logo_MANUAL1.pdf), conferidas no CSS de https://prefeitura.rio e no [SVG do logotipo](https://commons.wikimedia.org/wiki/File:Prefeitura_do_Rio_logo.svg). Detalhes em `styles/tokens.css`.
