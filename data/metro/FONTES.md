# Dados do metrô: fontes

Baixados em 28/11/2026, 12h32, do DATA.RIO (portal de dados abertos da Prefeitura do Rio). Nada foi alterado.

| Arquivo | O que é | Fonte | Licença |
| --- | --- | --- | --- |
| `estacoes-metro.geojson` | 41 estações (pontos, WGS84): nome, linha 1/2/4, integrações (trem, ônibus, BRT, VLT), acessibilidade, inauguração | [Estações Metrô](https://www.arcgis.com/home/item.html?id=7a0b22723c5a458faaae79f046163504), camada `Transporte_publico/MapServer/19` | CC BY 4.0, Prefeitura da Cidade do Rio de Janeiro |
| `trajetos-metro.geojson` | Traçado das linhas 1, 2 e 4 (MultiLineString, WGS84) | [Trajetos Metrô](https://www.arcgis.com/home/item.html?id=df17c658dc9c4c3b82b964822f60b98f), camada `Transporte_publico/MapServer/18` | CC BY 4.0, Prefeitura da Cidade do Rio de Janeiro |
| `passageiros-metro-mensal-1998-2026.xls` | Tabela 3692: total mensal de passageiros por estação e linha | [DATA.RIO](https://www.arcgis.com/home/item.html?id=2f911f92b7e44b33854c13d4160b0f5a); dado da MetrôRio | **Não informada no catálogo: conferir antes de usar** |
| `passageiros-metro-anual-1995-2025.xls` | Tabela 1267: passageiros por estação e linha, por ano | [DATA.RIO](https://www.arcgis.com/home/item.html?id=7f3d332baf2f499abc6a0742fce56bec); dado da MetrôRio | Catálogo cita CC BY 4.0 (texto ambíguo): conferir |

Atribuição exigida no README: "Fonte: Prefeitura da Cidade do Rio de Janeiro / DATA.RIO".

Não há horários, intervalos nem posição de trens nestes dados: essa parte do agente Metrô é simulada (ver `docs/SPEC.md`, seção 11).

Para baixar de novo, as camadas usam `.../query?where=1=1&outFields=*&outSR=4326&f=geojson` e as planilhas `https://www.arcgis.com/sharing/rest/content/items/<id>/data`.
