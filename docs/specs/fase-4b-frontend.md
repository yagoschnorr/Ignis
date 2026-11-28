# Spec — Fase 4B: front-end em TypeScript (subfases 4B.1 a 4B.5)

> Depende de: Fase 4 concluída e `docs/design/` no repositório · Plano: `docs/PLANO.md`, Fase 4B · Contratos: C-6, C-8 · Referência visual: `docs/design/HANDOFF_FRONTEND.md` e `docs/design/telas/*.png`

## 1. Objetivo

Uma página única (Ignis) em React + TypeScript + Leaflet, igual às telas do Claude Design, que só conversa com a API e é servida por ela na mesma origem. O front-end é cliente: não conta como serviço para o R1, não processa dados e não conta focos.

## 2. Escopo geral

- **Dentro:** as 8 telas do handoff (1 Início/mapa público, 2 Novo relatório, 3 Pedido em andamento, 4 Falha durante o pedido, 5 Pedido concluído, 6 Detalhe do município, 7 Histórico, 8 Erros), os acréscimos de back-end que elas exigem e o build servido pela API.
- **Fora:** login, telas móveis (o design é desktop), qualquer cálculo sobre os focos no navegador.

## 3. Regras válidas para todas as subfases

- **RG-4B.1 Arquitetura feature-based** da Fase 4B do plano. Cada feature exporta só pelo `index.ts`; `shared/` não importa de `features/`; só `app/` liga uma feature à outra. ESLint (`no-restricted-imports`) barra as violações e roda no `npm run lint`.
- **RG-4B.2 Design.** Cores, fontes, espaçamentos, raios e sombras só por variáveis de `shared/styles/tokens.css`, copiadas do handoff. Valor literal de cor ou medida fora dos tokens reprova a revisão. Textos da interface exatamente como no handoff.
- **RG-4B.3 API.** Toda chamada passa por `shared/api/cliente.ts`, com prazo, tentativas e `Idempotency-Key` de C-8. Tipos das respostas em TypeScript espelham C-6; uma mudança em C-6 muda os tipos no mesmo commit.
- **RG-4B.4 Crédito e atribuição.** "Dados: Programa Queimadas/INPE" sempre visível; atribuição do mapa de fundo conforme a licença da fonte. Logo e marca do INPE e do Amazon Hacking não são usadas.
- **RG-4B.5 Qualidade.** `npm run typecheck`, `lint`, `test` e `build` passam ao fim de cada subfase. TypeScript em modo `strict`, sem `any` explícito.

---

## 4B.1 — Base, arquitetura e cliente da API

**Requisitos**

- **RF-4B1.1** Projeto Vite + React + TypeScript `strict` em `frontend/`, com ESLint, Prettier e Vitest; scripts `dev`, `build`, `typecheck`, `lint`, `test`. Proxy do Vite para `http://localhost:8000` nas rotas da API.
- **RF-4B1.2** `tokens.css` e `global.css` conforme o handoff.
- **RF-4B1.3** `shared/ui/` com os componentes sem dados do handoff (botão, selo de status, cartão de métrica, barra de progresso, painel lateral, trilho de ícones, aviso, campo de data), cada um com os estados do design (padrão, hover, foco, carregando, erro, desabilitado quando houver).
- **RF-4B1.4** `shared/api/cliente.ts`: `requisitar<T>(caminho, opcoes)` com `AbortController` (10 s), até 4 tentativas com espera de C-8 só em erro de rede, timeout, 5xx e 429, e `idempotencyKey` opcional repetida em todas as tentativas. Erro da API vira um `ErroApi` com `status`, `codigo` e `detalhe` de C-6.
- **RF-4B1.5** `app/` com o layout das telas (barra superior, trilho de ícones, painel recolhível, área do mapa vazia).

**Critérios de aceitação**

| ID | Critério | Como verificar |
| --- | --- | --- |
| CA-4B1.1 | Import de arquivo interno de outra feature e de `features/` em `shared/` falham no lint | Teste manual com import proposital |
| CA-4B1.2 | Cliente repete em 503 e timeout, não repete em 409 e 422, mantém a chave nas 4 tentativas | Testes Vitest com `fetch` simulado |
| CA-4B1.3 | Layout vazio confere com as telas do design em 1440 × 900 | Comparação lado a lado no pull request |
| CA-4B1.4 | Regras do front-end em `docs/frontend.md` e no `CLAUDE.md` | Revisão |

---

## 4B.2 — Feature mapa

**Requisitos**

- **RF-4B2.1 Back-end, ingestão.** Malha simplificada dos 144 municípios em `frontend/public/dados/municipios_pa.geojson` (tolerância escolhida para ficar abaixo de 1 MB, registrada em `docs/decisoes.md`).
- **RF-4B2.2 Back-end, processamento.** A consolidação grava `municipios_contagem.geojson` e `focos.geojson` (C-5) com `ContentType: application/geo+json` e `ContentEncoding: gzip` (D-4B2.2); as chaves entram em `pedido_consolidado` e em `publico/mapa_atual.json`, que passa a ter também `total_focos` e `municipios_com_focos` para o cartão da tela 1 (C-6.7).
- **RF-4B2.3 Back-end, entrada.** `GET /relatorios/{id}/mapa` (C-6.5) e os campos GeoJSON de `GET /mapa-publico` (C-6.7), usando só chaves recebidas no evento ou lidas de `publico/`.
- **RF-4B2.4 CORS de leitura no bucket de processamento** (em `dados.yaml`): `GET` e `HEAD`, origem `*`, sem credenciais. Necessário porque o navegador busca os GeoJSON por `fetch` direto no S3 por link pré-assinado, que é outra origem. O acesso continua exigindo a assinatura do link.
- **RF-4B2.5** `features/mapa/` com `MapaPara` (react-leaflet) limitado ao Pará; fundo claro padrão (Esri World Light Gray Canvas, com dados do OpenStreetMap, D-4B2.3) e satélite de fonte pública (Esri World Imagery); limites municipais; coroplético com as classes do handoff; focos como pontos com renderizador `canvas`; legenda; controle de camadas; popup com nome, código, total e callback `onVerDetalhes(codIbge)`.
- **RF-4B2.6** Hooks `useMapaPublico()` e `useMapaDoPedido(pedidoId)`; o `index.ts` exporta só componente, hooks e tipos públicos.
- **RF-4B2.7** Tela 1: mapa público com "atualizado há X min" calculado de `gerado_em` e `concluido_em`; sem pedido concluído (404 `sem_mapa_publico`), estado vazio do design com a malha estática.

**Critérios de aceitação**

| ID | Critério | Como verificar |
| --- | --- | --- |
| CA-4B2.1 | Malha estática com 144 municípios e menos de 1 MB | Teste + `ls -l` |
| CA-4B2.2 | Os dois GeoJSON existem no S3 após um pedido e abrem pelo link | `aws s3 ls` + navegador |
| CA-4B2.3 | O navegador carrega o GeoJSON do S3 sem erro de CORS | Console do navegador |
| CA-4B2.4 | Classificação nas classes do coroplético correta nos valores-limite | Teste Vitest |
| CA-4B2.5 | Atribuições e crédito do INPE visíveis em todas as camadas | Captura no pull request |
| CA-4B2.6 | Testes Python da consolidação e da entrada continuam passando | `make test` |

---

## 4B.3 — Novo relatório e acompanhamento

**Requisitos**

- **RF-4B3.1 Back-end.** `municipio_concluido` com `nome`, `instancia_id` e `az` (C-4); o consumidor de eventos grava em `zonas.<az>` o último município concluído com um segundo `UpdateItem` condicional (só se `em` for mais novo), separado do `ADD` do conjunto, para um evento atrasado não sobrescrever o mais novo nem bloquear o progresso. `GET /relatorios/{id}` devolve `municipios_concluidos`, `zonas` e `servidor_agora` (C-6.2).
- **RF-4B3.2 `features/novo-relatorio/`** (tela 2): início e fim em horário de Belém, atalho "2024 inteiro", satélite fixo "referência"; validação local com as mensagens do handoff (início depois do fim, fora dos anos disponíveis); `Idempotency-Key` gerada com `crypto.randomUUID()` uma vez por envio; botão desabilitado e novo clique ignorado enquanto o envio está em andamento.
- **RF-4B3.3 `features/acompanhamento/`** (telas 3 e 4): `useAcompanhamento(pedidoId)` consulta `GET /relatorios/{id}` a cada 2 s e para em `CONCLUIDO`, `FALHOU` e com a aba oculta (`visibilitychange`), voltando quando a aba reaparece; selo de status; barra "x de 144"; um cartão por zona presente em `zonas`.
- **RF-4B3.4 Regra de "sem resposta".** Com o pedido em `PROCESSANDO`, uma zona fica "sem resposta" quando `servidor_agora − max(zonas[az].em, processando_em)` passa de 15 s. O aviso diz que as tarefas daquela zona voltam para a fila em até 30 s.
- **RF-4B3.5** `app/` passa os `municipios_concluidos` para o mapa, que colore esses municípios durante o pedido.

**Critérios de aceitação**

| ID | Critério | Como verificar |
| --- | --- | --- |
| CA-4B3.1 | Clique duplo em "Gerar relatório" cria 1 pedido | Console do DynamoDB + teste |
| CA-4B3.2 | Mesma chave em todas as tentativas de um envio | Teste Vitest |
| CA-4B3.3 | Consulta para em `CONCLUIDO`, em `FALHOU` e com a aba oculta | Teste com relógio simulado |
| CA-4B3.4 | Regra de "sem resposta" com 14 s (não) e 16 s (sim) | Teste |
| CA-4B3.5 | Com `kill -9` num trabalhador, o cartão da zona vira "sem resposta" e o pedido termina | Teste manual gravado no pull request |
| CA-4B3.6 | Evento de zona atrasado não sobrescreve um mais novo | Teste Python com moto |

---

## 4B.4 — Resultado, detalhe do município e histórico

**Requisitos**

- **RF-4B4.1 `features/resultado/`** (tela 5): métricas (total de focos, municípios com focos, `duracao_s`), ranking dos 10 municípios, "Baixar CSV" e "Mapa do Pará" pelos links de C-6.3. Link expirado (403 do S3) gera nova chamada ao resultado.
- **RF-4B4.2 `features/municipio/`** (tela 6): nome, código IBGE, total, gráfico de focos por mês em SVG próprio (sem biblioteca de gráficos) e miniatura do PNG; aberto pelo popup do mapa e pelo ranking, ligados em `app/`.
- **RF-4B4.3 `features/historico/`** (tela 7): tabela de `GET /relatorios` com id curto, período, status, criado em e duração; nota de que a lista pode levar alguns segundos para atualizar (leitura eventual); pedido concluído abre o resultado.
- **RF-4B4.4** Estados de carregamento, vazio e erro de cada tela conforme a tela 8, com "Tentar de novo" que repete a chamada.
- **RF-4B4.5** Tabela dos municípios como alternativa acessível ao mapa.

**Critérios de aceitação**

| ID | Critério | Como verificar |
| --- | --- | --- |
| CA-4B4.1 | Total de 3 municípios na tela confere com `resumo.csv` | Conferência no pull request |
| CA-4B4.2 | Soma do gráfico mensal = total do município | Teste |
| CA-4B4.3 | Com a API desligada, cada tela mostra o erro e "Tentar de novo" funciona ao religar | Teste manual |
| CA-4B4.4 | Testes de renderização das três features passam | `npm run test` |

---

## 4B.5 — Build servido pela API e conferência com o design

**Requisitos**

- **RF-4B5.1** A FastAPI serve `frontend/dist` em `/` com `StaticFiles` e devolve `index.html` nas rotas do front (C-6.9). Mesma origem, sem CORS na API.
- **RF-4B5.2** Cada tela comparada com `docs/design/telas/` em 1440 × 900; diferenças restantes listadas em `docs/frontend.md` com motivo e aprovação da equipe.
- **RF-4B5.3 Acessibilidade:** fluxo inteiro (novo relatório → acompanhamento → resultado → detalhe → histórico) só pelo teclado, foco visível, contraste de texto de pelo menos 4,5:1 nos tokens usados em texto.
- **RF-4B5.4** `scripts/publicar_artefato.sh` (Fase 5) inclui `frontend/dist`; as instâncias não precisam de Node.

**Critérios de aceitação**

| ID | Critério | Como verificar |
| --- | --- | --- |
| CA-4B5.1 | `http://localhost:8000/` funciona sem o servidor do Vite, inclusive recarregando numa rota interna | Navegador |
| CA-4B5.2 | `typecheck`, `lint`, `test`, `build` e `make test` passando | Saída do terminal |
| CA-4B5.3 | Fluxo completo só pelo teclado | Teste manual de um integrante |
| CA-4B5.4 | Lista de diferenças aprovada pela equipe | Comentário no pull request |

## 4. Rastreabilidade

R3 (cliente com prazo, tentativas e chave), R4 (leitura forte no acompanhamento, eventual no histórico, cache no mapa público, mostrados ao usuário), apresentação (comunicação e falha visíveis ao vivo).

## 5. Pontos em aberto

- **Fonte da imagem de satélite**: resolvido, Esri World Imagery com atribuição. Fundo claro: Esri World Light Gray Canvas, porque o CARTO Positron sugerido no handoff passou a exigir chave de API (D-4B2.3).
- **CORS do bucket** (RF-4B2.4) é acréscimo da spec ao plano: sem ele, o `fetch` dos GeoJSON por link pré-assinado é bloqueado pelo navegador. A alternativa é a API repassar o conteúdo, mais simples no CORS e mais pesada na API.
- Zonas locais: rodando fora da AWS, só existe a zona `local`; o front mostra as zonas que vierem na resposta.
- **Rotas do front × caminhos da API** (D-4B1.4): as rotas sugeridas no handoff (`/relatorios/...`) coincidem com os caminhos da API, e o C-6.9 só devolve `index.html` fora deles. Decidir na 4B.3 (prefixo próprio, rotas por hash ou `Accept: text/html`).
- **Campo de data com ou sem hora** (D-4B1.5): o handoff desenha "dd/mm/aaaa hh:mm"; o C-6.1 recebe só datas. Decidir na 4B.3.
- Medidas da seção 2 do handoff que não estão no bloco de tokens ficam em `shared/styles/componentes.css` (D-4B1.2).
