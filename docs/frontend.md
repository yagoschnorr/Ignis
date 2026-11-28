# Front-end do Ignis

Página única em React + TypeScript (Vite) que segue o design de `docs/design/` e conversa só com a API do serviço de entrada. O front-end é **cliente, não serviço**: não conta para o R1, não processa dados e não conta focos.

- **Spec:** `docs/specs/fase-4b-frontend.md`. As regras RG-4B.1 a RG-4B.5 valem para todas as subfases.
- **Referência visual:** `docs/design/HANDOFF_FRONTEND.md` e `docs/design/telas/*.png` (1440 × 900).
- **Plano:** `docs/PLANO.md`, Fase 4B (subfases 4B.1 a 4B.5).

## Como rodar

Pré-requisito: Node.js 22.12 ou mais novo (`node -v`). Na pasta `frontend/`:

```bash
npm ci            # instala as versões exatas do package-lock.json
npm run dev       # http://localhost:5173, com proxy para a API em http://localhost:8000
npm run typecheck # TypeScript strict
npm run lint      # ESLint, inclusive as regras da arquitetura
npm run test      # Vitest
npm run build     # gera dist/ (servido pela API na 4B.5)
```

Em desenvolvimento, suba também a API (`make api`, na raiz). O Vite repassa `/relatorios`, `/mapa-publico` e `/saude` para a porta 8000. O navegador vê uma origem só, como na AWS, onde a própria API serve o front (C-6.9).

O selo "Dados fictícios" só aparece com `VITE_DADOS_FICTICIOS=true` (ex.: `VITE_DADOS_FICTICIOS=true npm run dev`).

## Estrutura (feature-based)

```
frontend/
├── public/dados/municipios_pa.geojson   # malha simplificada (4B.2)
├── tests/                    # testes de arquitetura e de estilo (rodam no npm run test)
└── src/
    ├── main.tsx              # carrega os estilos e monta o App
    ├── app/                  # App.tsx, layout (barra superior, trilho, painel); liga as features
    ├── features/
    │   ├── mapa/             # mapa do Pará, camadas, coroplético, legenda, popup (4B.2)
    │   ├── novo-relatorio/   # formulário de período e envio do pedido (4B.3)
    │   ├── acompanhamento/   # progresso, cartões de zona, consulta periódica (4B.3)
    │   ├── resultado/        # métricas, ranking, downloads (4B.4)
    │   ├── municipio/        # detalhe do município (4B.4)
    │   └── historico/        # tabela de pedidos (4B.4)
    └── shared/
        ├── api/              # cliente HTTP: timeout, tentativas, Idempotency-Key (C-8)
        ├── ui/               # componentes do design system, sem dados
        ├── styles/           # tokens.css (do handoff), componentes.css, global.css
        └── utils/            # datas no horário de Belém, números pt-BR
```

Cada feature tem:

| Arquivo | O que vai nele |
| --- | --- |
| `components/` | componentes React da feature |
| `hooks/` | hooks (consulta periódica, estado da tela) |
| `api.ts` | chamadas da feature, sempre por `requisitar()` de `@/shared/api` |
| `types.ts` | tipos das respostas, espelhando C-6 |
| `index.ts` | **única porta de entrada**: exporta só componentes, hooks e tipos públicos |

Use no máximo um nível de subpasta (`components/`, `hooks/`).

## Regras da arquitetura (RG-4B.1), verificadas pelo ESLint

1. **Uma feature importa outra só pelo `index.ts`:** `import { MapaPara } from "@/features/mapa"`. Nunca `@/features/mapa/components/MapaPara`.
2. **Dentro da própria feature, use import relativo** (`../hooks/useX`, `./types`). Um import relativo não pode sair da feature (`../../outra-feature/...` é barrado).
3. **`shared/` não importa de `features/` nem de `app/`.** É a base: não conhece quem a usa.
4. **Uma feature não importa de `app/`.** Só `app/` liga uma feature à outra. Exemplo: o popup do mapa chama `onVerDetalhes(codIbge)`, e é o `app/` que abre o detalhe do município.

As quatro regras estão em `frontend/eslint.config.js` (`no-restricted-imports`). Cada uma é provada pelo `tests/arquitetura.test.ts` (CA-4B1.1). Para ver a regra em ação, crie em `src/features/historico/api.ts` a linha `import { x } from "@/features/mapa/types";` e rode `npm run lint`.

## Regras de design (RG-4B.2 e RG-4B.4)

- **Cores, fontes, espaçamentos, raios e sombras só por variáveis CSS** (`var(--...)`).
  - `shared/styles/tokens.css` é **cópia exata** do bloco do handoff. Não edite à mão: o `tests/estilos.test.ts` compara o arquivo com o handoff.
  - `shared/styles/componentes.css` guarda as medidas que o handoff dá só na descrição de cada componente (seção 2), como o selo de 26 px, o painel largo de 720 px e o fundo do crédito. Quando a medida sai de uma conta com tokens, a conta fica escrita ali (ex.: `--sobre-mapa-topo: calc(var(--topbar-h) + var(--space-4))`, que dá 72).
  - Fora desses dois arquivos, `tests/estilos.test.ts` reprova qualquer `px`, `#cor` ou `rgb()/rgba()` em `.css` e `.tsx`.
- **CSS Modules:** cada componente tem o seu `Nome.module.css`. As animações (`@keyframes`) ficam no módulo que as usa.
- **Textos da interface exatamente como no handoff** (seção 6). Botões com verbo no infinitivo; nunca "Erro desconhecido".
- **Números, datas e horas:** classe `.tnum` e as funções de `shared/utils/formatacao.ts`, sempre no horário de Belém.
- **Crédito:** "Dados: Programa Queimadas/INPE" sempre visível (`CreditoDados`), sem logos do INPE ou do Amazon Hacking.

## API (RG-4B.3)

- Toda chamada passa por `requisitar<T>(caminho, opcoes)` de `@/shared/api`:
  - 10 s por tentativa (`AbortController`);
  - até 4 tentativas, com espera de 0,5 s, 1 s e 2 s mais até 50% de variação;
  - repete só em erro de rede, prazo esgotado, 5xx e 429;
  - a `idempotencyKey` vai no cabeçalho `Idempotency-Key`, a mesma em todas as tentativas.
- **Erros:** viram `ErroApi`, com `status` (0 = sem resposta), `codigo` e `detalhe` de C-6 e `tentativas`, este último para mostrar "HTTP 503 · 3ª tentativa".
- **Tipos:** os das respostas ficam no `types.ts` de cada feature e espelham C-6. Mudou C-6, mudam os tipos no mesmo commit.
- **Formatos do handoff:** os da seção 5.2 do handoff são uma **sugestão** ("confirme com quem faz o back-end"). Valem os de C-6, que são o contrato.

## Qualidade (RG-4B.5)

Ao fim de cada subfase, passam `npm run typecheck`, `npm run lint`, `npm run test` e `npm run build`. O TypeScript fica em modo `strict` (mais `noUncheckedIndexedAccess`), sem `any` explícito.

## Feature `mapa` (4B.2)

- **O que exporta** (`@/features/mapa`): `MapaPara`, `CartaoMapaPublico`, `useMapaPublico()`, `useMapaDoPedido(pedidoId)` e os tipos públicos.
- **O mapa só desenha** o que o processamento produziu: `municipios_contagem.geojson` (coroplético) e `focos.geojson` (pontos), baixados do S3 por link pré-assinado (C-6.5 e C-6.7). Nenhuma contagem é feita no navegador.
- **Malha estática:** `public/dados/municipios_pa.geojson` (limites) e `public/dados/contorno_pa.geojson` (contorno do estado) aparecem antes do relatório carregar e no estado vazio. Para gerar de novo: `make malha-web`, na raiz.
- **Classes do coroplético:** `features/mapa/classes.ts`, com limites fixos 25, 100, 250, 500 e 1.000.
- **Fundos:** Esri Light Gray Canvas (claro, padrão) e Esri World Imagery (satélite), com as atribuições das fontes. O fundo e as camadas escolhidos ficam em `localStorage` (`ignis.camadas`).
- **Panes do Leaflet:** `focos` (450), `selecao` (440), `limites` (430) e `coropletico` (420). Controles, legenda e crédito são React por cima do mapa.

## Rotas (4B.3)

Rotas por hash (D-4B3.2), em `app/rotas.ts`: `#/` (mapa público), `#/novo`, `#/pedidos/<id>`, `#/historico` e `#/sobre`. Recarregar a página ou colar o link de um pedido funciona em qualquer servidor.

## Features `novo-relatorio` e `acompanhamento` (4B.3)

- **`novo-relatorio`** exporta `PainelNovoRelatorio` (telas 2 e 8a):
  - validação local em `validacao.ts`, com as mensagens do handoff;
  - POST com a `Idempotency-Key` gerada por `crypto.randomUUID()` uma vez por envio, repetida nas tentativas e no "tentar de novo" sem mudar o período;
  - clique duplo ignorado.
- **`acompanhamento`** exporta `useAcompanhamento(pedidoId)` e `PainelAcompanhamento` (telas 3 e 4):
  - `useAcompanhamento` consulta a cada 2 s e para em CONCLUIDO, FALHOU, num 404 ou com a aba oculta;
  - as regras das zonas ficam em `zonas.ts` (sem resposta = mais de 15 s sem concluir município, pelo relógio do servidor).
- **No `app/`:** o pedido lido pelo `useAcompanhamento` vai para o mapa como `andamento`. Os municípios concluídos são pintados pela classe; os outros, hachurados. A barra superior mostra o estado do pedido e o trilho acende o ponto do item "Pedido".
- **Para simular as duas zonas localmente:** `AZ=us-east-1a NUM_PROCESSOS=2 make trabalhador` num terminal e `AZ=us-east-1b NUM_PROCESSOS=2 make trabalhador` em outro.

## Features `resultado`, `municipio` e `historico` (4B.4)

- **`resultado`** (tela 5) exporta `PainelResultado`, `useResultado(pedidoId)` e `posicaoNoRanking`:
  - métricas, ranking dos 10 com empate na mesma posição e a tabela completa dos 144 municípios (busca e ordenação);
  - "Baixar CSV" e "Mapa do Pará" renovam os links antes de baixar se estiverem para vencer (15 min).
- **`municipio`** (tela 6) exporta `PainelMunicipio` e `GraficoMensal` (SVG próprio). Não chama a API: o `app/` passa os dados do resultado.
- **`historico`** (tela 7) exporta `PainelHistorico`, que lê `GET /relatorios?limite=20` (leitura eventual) e tem a faixa "A lista pode levar alguns segundos…".
- **Rota do detalhe:** `#/pedidos/<id>/municipios/<cod>`. O Esc e "Voltar ao ranking" voltam ao pedido.
- **Servidor fora (tela 8b):** barra superior "Sem conexão com o servidor" com "Tentar de novo", véu sobre o mapa e legenda "Último mapa carregado".

## Componentes de `shared/ui/` (4B.1)

| Componente | Handoff | Estados |
| --- | --- | --- |
| `Botao` | 2.5 | variantes primary, secondary, dark, ghost e danger; tamanhos lg, md e sm; carregando (spinner + gerúndio, `aria-busy`); desabilitado |
| `SeloStatus` | 2.6 | os 5 status de C-2, mais Pausado e Dados fictícios; versão escura para a barra; contorno; carregando; `role="status"` ao vivo |
| `CartaoMetrica` | 2.9 | grande ou compacto; destaque; carregando; erro ("—" + motivo, nunca 0) |
| `BarraProgresso` | 2.7 | carregando (indeterminada), processando, pausado (listrado), concluído, erro; segmentos por zona; `role="progressbar"` |
| `PainelLateral` | 2.3 | aberto, carregando, recolhido (aba vertical); foco no título ao abrir |
| `TrilhoIcones` | 2.2 | ativo (`aria-current`), hover com dica, foco ciano, indicador de pedido (ciano ou vermelho) |
| `Aviso` | 2.15 | flutuante ou inline; "Tentar de novo" com "Tentando…"; código técnico; `role="alert"` |
| `CampoData` | 2.4 | hover, foco (borda + halo), erro ligado por `aria-describedby`, desabilitado |
| `CreditoDados` | 2.16 | claro ou escuro (satélite) |
| `AvisoAtualizacao` | 2.14 | agora (ponto verde), 2 min (relógio), ≥ 3 min (âmbar + Atualizar), horas, falhou (Tentar de novo), atualizando |
| `Esqueleto`, `Girador` | 2 | carregando (param com `prefers-reduced-motion`) |

## Diferenças conhecidas em relação ao design

Lista mantida até a 4B.5 (RF-4B5.2). Cada item fica com o motivo e a aprovação da equipe.

| Onde | Diferença | Motivo | Situação |
| --- | --- | --- | --- |
| Barra superior | Símbolo da marca com o ícone `Flame` do lucide | O handoff descreve o símbolo (32 px) mas não traz o arquivo | Proposta (D-4B1.6) |
| Campo de data | Só a data (dd/mm/aaaa), sem hora | A API recebe dias inteiros (C-6.1, D-1.3); o handoff desenha dd/mm/aaaa hh:mm | Confirmada (D-4B3.1) |
| Rotas | `#/pedidos/<id>` em vez de `/relatorios/:id` | Os caminhos do handoff são os mesmos da API | Confirmada (D-4B3.2) |
| Cartão de zona | Sem "tarefas em andamento" | Viria da tabela `trabalhadores`, que a entrada não lê (C-1) | Proposta (D-4B3.4) |
| Barra pausada | "Pausado: realocando as tarefas da {zona}." sem o número de tarefas | O número de tarefas da zona não é conhecido pela entrada | Proposta (D-4B3.4) |
| Mapa durante o pedido | Sem contorno tracejado nos municípios "processando agora" | Também viria da tabela `trabalhadores` | Proposta (D-4B3.4) |
| Campo de data (Firefox) | Dois ícones de calendário | O seletor nativo do Firefox mostra o próprio ícone | Registro (D-4B3.7) |
| Miniatura do município | "PNG · 900 × 900" em vez de "560 × 420" | É o tamanho real do PNG do processamento (6 × 6 pol. a 150 DPI) | Registro (D-4B4.2) |
| Gráfico mensal | Períodos de mais de 12 meses mostram todos os meses, sem números em cima | O handoff só desenha um ano | Proposta (D-4B4.2) |
| Fundo claro do mapa | Esri World Light Gray Canvas, em vez do CARTO Positron | O CARTO passou a exigir chave de API; o fundo da Esri traz nomes de países | Confirmada (D-4B2.3) |
| Popup | Abre no ponto clicado, sem o gráfico mensal | O centroide pode cair fora do município; o gráfico entra com o detalhe (4B.4) | Proposta (D-4B2.4) |
| Pontos dos focos | Com os dados reais, cobrem boa parte do sul do Pará | As telas usam poucos pontos fictícios | Registro (D-4B2.5) |
