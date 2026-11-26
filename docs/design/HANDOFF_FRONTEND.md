# HANDOFF_FRONTEND — Ignis

Guia de implementação do front-end do **Ignis** (React + TypeScript + Leaflet). Com ele dá para implementar o front-end sem abrir o Claude Design: tudo o que está nas telas está descrito aqui.

- **O que o sistema faz:** recebe um período, processa em paralelo na AWS (us-east-1a e us-east-1b) os 144 municípios do Pará e devolve a contagem de focos de queimada e o mapa de cada um.
- **Dados:** Programa Queimadas/INPE (BDQueimadas).
- **Identidade:** a do Amazon Hacking (CESUPA), mas com nome e marca próprios. A organização da tela segue o BDQueimadas.
- **Referência visual:** 9 telas desktop de 1440 × 900 (lista de PNGs no fim). Todos os números das telas são **fictícios**.

> Convenção: `--token` = variável CSS do `tokens.css` (seção 1). Medidas em px na tela de 1440 × 900. "Painel aberto" = painel lateral visível; "painel fechado" = só o trilho de ícones.

## Sumário
1. [Tokens (tokens.css)](#1-tokens-tokenscss)
2. [Componentes](#2-componentes)
3. [Telas](#3-telas)
4. [Mapa](#4-mapa)
5. [Dados: de onde vem cada coisa](#5-dados-de-onde-vem-cada-coisa)
6. [Textos da interface](#6-textos-da-interface)
7. [Acessibilidade](#7-acessibilidade)
8. [Organização sugerida do código](#8-organização-sugerida-do-código)
9. [PNGs das telas](#9-pngs-das-telas)

---

## 1. Tokens (tokens.css)

Copie o bloco abaixo para `src/styles/tokens.css` e importe uma vez no `main.tsx`. Os valores são exatamente os do design system Ignis.

```css
/* tokens.css — Ignis (gerado do design system Ignis). Não edite à mão sem atualizar o design system. */
@import url('https://fonts.googleapis.com/css2?family=Outfit:wght@300;400;500;600;700;800&family=JetBrains+Mono:wght@500&display=swap');

:root {
  /* ---- Cores: Marca ---- */
  --brand-500: #0165b7;
  --brand-600: #005194;
  --brand-700: #014a86;
  --brand-900: #00335b;
  --brand-300: #3484c5;
  --brand-200: #cce0f1;
  --brand-100: #e3effa;
  --accent-cyan: #06e2ff;
  --accent-sky: #70bae9;
  --accent-aqua: #0ae7bd;
  /* ---- Cores: Neutros ---- */
  --ink-1000: #000000;
  --ink-900: #222222;
  --ink-700: #595959;
  --ink-500: #717171;
  --ink-400: #8d8d8d;
  --line-200: #e7e7e7;
  --line-300: #c9ced4;
  --line-500: #8a929c;
  --surface-0: #ffffff;
  --surface-50: #f6f7f9;
  --surface-100: #eef1f4;
  --night-1000: #0a0a0a;
  --night-900: #161616;
  --night-800: #2e2e2e;
  --night-700: #3b3b3b;
  --night-600: #232323;
  --night-text: #9d9d9d;
  /* ---- Cores: Mapa ---- */
  --map-c1: #fff1a8;
  --map-c2: #fdcf62;
  --map-c3: #fb9f43;
  --map-c4: #ef6a2c;
  --map-c5: #cf2f1f;
  --map-c6: #7f0d24;
  --map-sem-focos: #fafaf7;
  --map-pendente: #c3c8cf;
  --map-limite: #7d8794;
  --map-limite-sat: #ffffff;
  --map-estado: #00335b;
  --map-agua: #dce7f0;
  --map-terra: #ecede8;
  --foco-ponto: #06e2ff;
  --foco-contorno: #00335b;
  /* ---- Cores: Status do pedido ---- */
  --status-recebido: #5b6470;
  --status-recebido-bg: #eef0f3;
  --status-processando: #0165b7;
  --status-processando-bg: #e3effa;
  --status-consolidando: #6b4fd8;
  --status-consolidando-bg: #efebfd;
  --status-concluido: #0f7a4b;
  --status-concluido-bg: #e3f5ec;
  --status-falhou: #c62828;
  --status-falhou-bg: #fdeaea;
  /* ---- Cores: Zonas de disponibilidade ---- */
  --zona-a: #0165b7;
  --zona-b: #0a9e86;
  --zona-b-texto: #087a68;
  /* ---- Cores: Avisos e foco ---- */
  --aviso: #9a5b00;
  --aviso-bg: #fff4e0;
  --foco-teclado: #0165b7;
  /* ---- Tipografia ---- */
  --font-sans: Outfit, "Gilroy", system-ui, "Segoe UI", sans-serif;
  --font-mono: "JetBrains Mono", ui-monospace, "SFMono-Regular", Menlo, monospace;
  --type-display-size: 56px; --type-display-line: 60px; --type-display-weight: 700; --type-display-tracking: -0.01em;
  --type-h1-size: 32px; --type-h1-line: 38px; --type-h1-weight: 700;
  --type-h2-size: 24px; --type-h2-line: 30px; --type-h2-weight: 700;
  --type-h3-size: 18px; --type-h3-line: 24px; --type-h3-weight: 600;
  --type-eyebrow-size: 12px; --type-eyebrow-line: 16px; --type-eyebrow-weight: 700; --type-eyebrow-tracking: 0.16em;
  --type-body-lg-size: 18px; --type-body-lg-line: 28px; --type-body-lg-weight: 300;
  --type-body-size: 15px; --type-body-line: 22px; --type-body-weight: 400;
  --type-body-sm-size: 13px; --type-body-sm-line: 18px; --type-body-sm-weight: 400;
  --type-label-size: 13px; --type-label-line: 16px; --type-label-weight: 600;
  --type-button-size: 14px; --type-button-line: 20px; --type-button-weight: 600;
  --type-caption-size: 12px; --type-caption-line: 16px; --type-caption-weight: 500;
  --type-num-xl-size: 40px; --type-num-xl-line: 44px; --type-num-xl-weight: 700; --type-num-xl-tracking: -0.01em;
  --type-num-lg-size: 24px; --type-num-lg-line: 28px; --type-num-lg-weight: 600;
  --type-num-md-size: 15px; --type-num-md-line: 22px; --type-num-md-weight: 600;
  --type-code-size: 13px; --type-code-line: 18px; --type-code-weight: 500;
  /* ---- Espaçamento (grade de 4px) ---- */
  --space-1: 4px;
  --space-2: 8px;
  --space-3: 12px;
  --space-4: 16px;
  --space-5: 20px;
  --space-6: 24px;
  --space-8: 32px;
  --space-12: 48px;
  --space-16: 64px;
  /* ---- Raios ---- */
  --radius-sm: 6px;
  --radius-md: 12px;
  --radius-lg: 16px;
  --radius-xl: 24px;
  --radius-pill: 999px;
  /* ---- Bordas ---- */
  --border-hair: 1px;
  --border-strong: 2px;
  --border-ring: 3px;
  /* ---- Sombras ---- */
  --shadow-sm: 0 1px 2px rgba(10, 10, 10, 0.06);
  --shadow-md: 0 4px 16px rgba(10, 10, 10, 0.08);
  --shadow-float: 0 12px 32px rgba(0, 51, 91, 0.18), 0 2px 6px rgba(0, 51, 91, 0.10);
  --shadow-bar: 0 4px 14px rgba(0, 0, 0, 0.22);
  /* ---- Camadas (z-index) ---- */
  --z-map: 0;
  --z-map-ui: 10;
  --z-panel: 20;
  --z-rail: 30;
  --z-topbar: 40;
  --z-popover: 50;
  --z-toast: 60;
  /* ---- Esqueleto ---- */
  --topbar-h: 56px;
  --rail-w: 64px;
  --panel-w: 400px;
  --control-size: 40px;
  --input-h: 44px;
  --button-h-lg: 48px;
}

/* Utilitários obrigatórios */
.tnum { font-variant-numeric: tabular-nums; font-feature-settings: "tnum" 1; }
.eyebrow { font: var(--type-eyebrow-weight) var(--type-eyebrow-size)/var(--type-eyebrow-line) var(--font-sans); letter-spacing: var(--type-eyebrow-tracking); text-transform: uppercase; color: var(--brand-500); }
:focus-visible { outline: 2px solid var(--foco-teclado); outline-offset: 2px; }
@media (prefers-reduced-motion: reduce) { *, *::before, *::after { animation: none !important; transition: none !important; } }
```

### Regras de uso das cores
| Uso | Token | Observação |
|---|---|---|
| Ação principal, seleção, progresso | `--brand-500` | uma ação primária por painel |
| Hover/pressionado do primário | `--brand-600` | |
| Barra superior | `--night-900` | com `--shadow-bar` e cantos de baixo `--radius-xl` |
| Trilho de ícones | `--night-1000` | |
| Texto | `--ink-900` corpo · `--ink-700` secundário · `--ink-500` apoio | `--ink-400` só desabilitado/placeholder |
| Borda de cartão / divisor | `--line-200` | |
| Borda de input e checkbox | `--line-500` | 3,15:1, atende 3:1 de componente |
| Foco de teclado | `--foco-teclado` (claro) · `--accent-cyan` (sobre preto) | |
| Ciano da marca | `--accent-cyan` | núcleo dos pontos de foco e foco no escuro; **nunca** texto sobre branco |

### Tipografia
- **Família:** Outfit (Google Fonts, pesos 300–800). Mono (`--font-mono`, JetBrains Mono) só para ID de pedido, código IBGE e código HTTP.
- **Números:** toda contagem, data, hora e porcentagem usa a classe `.tnum` (números tabulares). Sem isso, "87 de 144" treme ao atualizar.

| Estilo | Tamanho / linha | Peso | Uso |
|---|---|---|---|
| display | 56 / 60, −0,01em | 700 | telas vazias |
| h1 | 32 / 38 | 700 | título grande |
| h2 | 24 / 30 | 700 | título de painel (nas telas: 22 / 28) |
| h3 | 18 / 24 | 600 | cartão, popup |
| eyebrow | 12 / 16, +0,16em, CAIXA ALTA | 700 | rótulo acima do título (`.eyebrow`) |
| body-lg | 18 / 28 | 300 | abertura |
| body | 15 / 22 | 400 | texto padrão |
| body-sm | 13 / 18 | 400 | ajuda, legenda |
| label | 13 / 16 | 600 | rótulo de campo, cabeçalho de tabela |
| button | 14 / 20 | 600 | botões (frase, sem caixa alta) |
| caption | 12 / 16 | 500 | crédito, escala, metadados |
| num-xl | 40 / 44 | 700 | número principal |
| num-lg | 24 / 28 | 600 | progresso |
| num-md | 15 / 22 | 600 | tabela, popup |
| code | 13 / 18 mono | 500 | `#8c21`, `IBGE 1500602` |

### Formatação (pt-BR)
| O quê | Formato | Exemplo | Como |
|---|---|---|---|
| Inteiro | milhar com ponto | 12.487 | `n.toLocaleString('pt-BR')` |
| Data | dd/mm/aaaa | 01/03/2024 | `Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Belem' })` |
| Data e hora | dd/mm/aaaa hh:mm | 30/09/2024 23:59 | idem, com hour/minute |
| Período | início – fim (travessão com espaços) | 01/01/2024 – 31/12/2024 | |
| Duração | `38 s`, `1 min 12 s` | | |
| Relativo | `há 2 s`, `há 3 min`, `há 2 h` | | `Intl.RelativeTimeFormat` ou função própria |
| Fuso | sempre horário de Belém (UTC−3) | | enviar ao back-end em ISO com `-03:00` |

---

## 2. Componentes

Ícones: **lucide-react**, traço 2px, 20px (16px em selos e ajudas, 22px no trilho). Nomes usados: `Map`, `Plus`, `Activity`, `Clock`, `Info`, `Layers`, `Minus`, `Scan` (enquadrar), `Calendar`, `Lock`, `Download`, `TriangleAlert`, `RefreshCw`, `Pause`, `X`, `Check`, `ChevronLeft`, `ChevronRight`, `ChevronDown`, `WifiOff`.

Estados padrão de todo componente interativo:
- **Hover:** 150 ms de transição.
- **Foco:** `:focus-visible` com anel de 2px `--foco-teclado` e 2px de respiro (no escuro, `--accent-cyan`).
- **Carregando:** skeleton com o mesmo desenho (gradiente `--surface-50` → `--line-200`, 1,4 s).
- **Erro:** cor `--status-falhou` e texto explicando.
- **Movimento reduzido:** pulso, spinner e shimmer param com `prefers-reduced-motion`.

### 2.1 TopBar (barra superior)
- **Anatomia:** marca (símbolo 32px + "Ignis" Outfit 800 20px branco) · divisor 1px `--night-700` · contexto "Focos de queimada · Pará" 13px `--night-text` · selo "Dados fictícios" (só em protótipo/demonstração com dados inventados) · espaço · estado do sistema (selo + texto) · ação (botão `sm`).
- **Medidas:** 1440 × 56 (`--topbar-h`), padding horizontal 16, gap 16, cantos de baixo `--radius-xl` (24), `--shadow-bar`, `z-index: var(--z-topbar)`.
- **Estados:**
  - padrão;
  - hover nos itens (`--night-800`);
  - foco (anel ciano);
  - carregando (skeletons 90 × 22 e 180 × 14 em `--night-800`);
  - erro (ícone `WifiOff` + "Sem conexão com o servidor" em #ff9b9b, 8,97:1, e botão escuro "Tentar de novo").
- **Selo sobre a barra:** use as variantes escuras. Concluído: texto #7fe0b0 sobre #0f3d2a. Processando: `--accent-cyan` sobre `--brand-900`.
- **Quando usar:** sempre, em todas as telas. Nunca coloque filtros aqui.

### 2.2 IconRail (trilho de ícones)
- **Anatomia:** itens empilhados (ícone 22px + rótulo 10px/600) — **Mapa**, **Novo**, **Pedido**, **Histórico** — espaço flexível, divisor, **Sobre** no pé.
- **Medidas:** largura 64 (`--rail-w`), altura total da tela (começa embaixo da barra: `padding-top: 72`). Item 52 × ~50, raio `--radius-md`, gap 4.
- **Estados:**
  - ativo (fundo `--brand-500`, ícone branco, `aria-current="page"`);
  - hover (`--night-800` + dica à direita em `--brand-900`);
  - foco (anel ciano);
  - indicador de pedido: ponto 8px `--accent-cyan` (pedido rodando) ou `--status-falhou` (falha/zona sem resposta).
- **Comportamento:** clicar no item abre o painel correspondente. Clicar no item já ativo recolhe o painel.
- **Quando usar:** sempre visível. É a navegação principal.

### 2.3 SidePanel (painel lateral)
- **Anatomia:**
  - cabeçalho: eyebrow + título 22/28 + linha extra opcional (selo, código) + botão recolher 36 × 36 (`ChevronLeft`);
  - corpo rolável: padding 24, gap 20;
  - rodapé opcional com a ação principal: borda de cima `--line-200`, padding 16 24 24.
- **Medidas:** `left: 80; top: 72; bottom: 16; width: 400` (`--panel-w`). O Histórico usa largura 720. Fundo branco, `--radius-lg`, `--shadow-float`, `z-index: var(--z-panel)`.
- **Estados:**
  - aberto;
  - carregando (skeleton do conteúdo);
  - erro (aviso inline com "Tentar de novo", mantendo o que já foi preenchido);
  - recolhido (aba de 40 × 96 colada ao trilho, com o nome do painel em texto vertical).
- **Teclado:** `Esc` recolhe o painel e devolve o foco ao item do trilho.
- **Quando usar:** para tudo que é formulário, progresso, resultado e lista. O mapa continua interativo ao lado.

### 2.4 PeriodFilter (filtro de período)
- **Anatomia:**
  - **Data de início** e **Data de fim**: campos de largura total, um abaixo do outro, com ícone `Calendar` e valor `dd/mm/aaaa hh:mm` em `.tnum`;
  - ajuda "Horário de Belém (UTC−3). O servidor converte para UTC.";
  - **Atalho**: chip em pílula "2024 inteiro";
  - **Satélite**: campo só leitura "Referência (Aqua tarde)" com `Lock` e sufixo "fixo".
- **Medidas:**
  - inputs com altura 44 (`--input-h`), raio `--radius-md`, borda 1px `--line-500` e padding 0 12;
  - chip com 32 de altura, raio pílula e padding 0 16;
  - 6px entre rótulo e campo e 20px entre blocos.
- **Estados:**
  - hover: borda `--ink-700`;
  - foco: borda 2px `--brand-500` + halo 3px `--brand-100`;
  - erro: borda 2px `--status-falhou` + mensagem 12px com `TriangleAlert`, ligada por `aria-describedby`;
  - chip ativo: `--brand-100`, borda `--brand-500`, texto `--brand-600` e ícone `Check`;
  - só leitura: fundo `--surface-50`, borda `--line-200`.
- **Regras:**
  - o atalho preenche 01/01/2024 00:00 – 31/12/2024 23:59;
  - mexer em qualquer data desmarca o chip;
  - valide no cliente antes de enviar;
  - o botão "Gerar relatório" fica desabilitado enquanto houver erro.
- **Quando usar:** só na tela Novo relatório.

### 2.5 Button (botão)
- **Variantes:**
  - `primary`: `--brand-500`, texto branco 5,92:1. Hover `--brand-600`.
  - `secondary`: contorno 1px `--brand-500`. Hover com fundo `--brand-100`.
  - `dark`: `--night-800`, só na barra superior.
  - `ghost`: transparente. Hover `--surface-50`.
  - `danger`: contorno `--status-falhou`. Hover `--status-falhou-bg`.
- **Tamanhos:** `lg` 48 (padding 0 32, texto 15), padrão 44 (padding 0 24), `sm` 36 (padding 0 16, texto 13). Raio sempre pílula (`--radius-pill`), gap ícone–texto 8.
- **Estados:**
  - carregando: spinner 16px + verbo no gerúndio ("Enviando pedido…"), `aria-busy="true"`, largura fixa;
  - desabilitado: fundo `--surface-50`, texto `--ink-400`, borda `--line-200`, `cursor: not-allowed`. Sempre com o motivo escrito perto.
- **Quando usar:**
  - `primary`: uma por painel (Gerar relatório, Baixar CSV);
  - `secondary`: ações paralelas (Mapa do Pará, Ver detalhes, Baixar PNG);
  - `danger`: Tentar de novo.

### 2.6 StatusBadge (selo de status)
- **Anatomia:** pílula de 26 de altura, padding 0 10 0 8, marcador + texto 11px/700 em CAIXA ALTA com +0,08em.

| API | Texto | Cor do texto | Fundo | Marcador |
|---|---|---|---|---|
| RECEBIDO | Recebido | `--status-recebido` | `--status-recebido-bg` | ponto 8px |
| PROCESSANDO | Processando | `--status-processando` | `--status-processando-bg` | ponto pulsando |
| CONSOLIDANDO | Consolidando | `--status-consolidando` | `--status-consolidando-bg` | spinner 12px |
| CONCLUIDO | Concluído | `--status-concluido` | `--status-concluido-bg` | `Check` |
| FALHOU | Falhou | `--status-falhou` | `--status-falhou-bg` | `X` |

- **Variantes:**
  - `outline`: fundo transparente, borda 1px na cor do texto;
  - "Pausado": `Pause`, texto `--aviso` sobre `--aviso-bg`;
  - "Dados fictícios": `--aviso` sobre `--aviso-bg` com borda 1px.
- **Estados:** carregando (skeleton em pílula, 110 × 26). Na tabela do histórico, a linha inteira é clicável, não o selo.
- **Leitores de tela:** `role="status"` quando o selo muda ao vivo.

### 2.7 ProgressBar (barra "x de 144")
- **Anatomia:** contagem "87 *de 144 municípios*" (24/600 `.tnum` + 15/400 `--ink-700`) · porcentagem à direita (13/600) · trilho 10px `--brand-200` em pílula · segmentos `--zona-a` e `--zona-b` (filete branco de 2px entre eles) · chave "us-east-1a · 45 / us-east-1b · 42" (12px) · nota opcional.
- **Estados:**
  - carregando (RECEBIDO): contagem "—" e barra indeterminada;
  - processando: atualiza no máximo 1× por segundo;
  - pausado: segmentos listrados em diagonal + "Pausado: realocando N tarefas da us-east-1a." em `--aviso`;
  - concluído: trilho todo `--status-concluido` + "Todos os municípios processados em 38 s.";
  - erro: segmentos `--status-falhou` + "O pedido parou em 87 de 144."
- **A11y:** `role="progressbar" aria-valuemin=0 aria-valuemax=144 aria-valuenow={n} aria-valuetext="{n} de 144 municípios"`.
- **Quando usar:** telas de pedido em andamento e de falha.

### 2.8 ZoneCard (cartão de zona)
- **Anatomia:**
  - etiqueta quadrada de 30 × 30 com "1a"/"1b" (fundo `--zona-a`/`--zona-b`, texto branco 12/700);
  - nome `us-east-1a` em mono 14 e estado à direita ("Ativa" `--status-concluido` / "Sem resposta" `--status-falhou`, ponto 8px);
  - duas contagens (22/600 `.tnum`): *municípios concluídos* e *tarefas em andamento*;
  - linha "Último concluído · **Altamira** · há 2 s" com fundo `--surface-50`, raio 12, padding 10 12.
- **Medidas:** largura 100% do painel (352), padding 16, gap 12, borda 1px `--line-200`, raio `--radius-lg`, `--shadow-sm`.
- **Estados:**
  - hover: borda `--brand-200` + `--shadow-md`, e destaca no mapa os municípios da zona;
  - foco: anel;
  - carregando: skeleton;
  - erro "sem resposta": borda 2px `--status-falhou`, números em `--ink-400` e o alerta "**Sem resposta há 41 s.** As tarefas dela voltam para a fila em até 30 s." (fundo `--status-falhou-bg`).
- **Regras:** os dois cartões aparecem sempre, 1a em cima e 1b embaixo. A cor nunca aparece sem a etiqueta "1a"/"1b".

### 2.9 MetricCard (cartão de métrica)
- **Anatomia:** rótulo (eyebrow ou caption) · número `.tnum` · unidade menor · linha de contexto.
- **Tamanhos:**
  - grande: número 40/44, largura 220, padding 16;
  - compacto (painel de resultado): 3 cartões em grade de 3 colunas iguais com gap 8, padding 12, número 26/30, rótulo 12px.
- **Variante destaque:** fundo `--brand-500`, número e rótulos **brancos**. Uma por tela.
  > Correção: nas telas o rótulo do cartão destaque aparece em `--brand-200`, que dá 4,37:1 e não passa no AA. Use branco (5,92:1).
- **Estados:**
  - hover: só se for clicável;
  - carregando: skeleton do tamanho do número;
  - erro: "—" em `--ink-400` + motivo em `--status-falhou`. Nunca mostre 0 quando o valor é desconhecido.

### 2.10 RankingTable (tabela de ranking)
- **Colunas:**
  - `#` (28px, `--ink-500`, `.tnum`);
  - Município (quadradinho 10 × 10 da classe do coroplético + nome 500);
  - barra proporcional ao 1º colocado (60px de largura, 6px de altura, `--brand-500`, sem rótulo visual mas com texto oculto "Proporção");
  - Focos (alinhado à direita, 600, `.tnum`).
- **Medidas:**
  - cabeçalho 12/600 em CAIXA ALTA `--ink-500` com borda de baixo `--line-200`;
  - células com padding 6 8 e fonte 13, linhas de ≈33px;
  - 10 linhas cabem no painel de 400.
- **Estados:**
  - hover na linha: `--surface-50`, e o município pisca no mapa;
  - selecionada: `--brand-100` + filete de 3px `--brand-500` à esquerda;
  - foco por linha (setas ↑↓, `Enter` abre o detalhe);
  - carregando: 10 linhas skeleton;
  - erro: aviso inline com "Tentar de novo" dentro da tabela.
- **Regras:** empate fica na mesma posição, em ordem alfabética. Nome longo quebra a linha, nunca truncar.

### 2.11 MapLegend (legenda)
Duas formas, com o mesmo conteúdo:
- **Vertical (painel fechado):**
  - posição: `left: 80; bottom: 56`, largura 260, padding 16, gap 12, `--radius-lg`, `--shadow-float`;
  - conteúdo:
    - título "Focos por município" com botão recolher 28 × 28;
    - as 6 classes (amostra 22 × 14 + faixa);
    - divisor;
    - "Sem focos", "Ainda não processado" (só durante o pedido) e "Foco detectado";
    - período em 12px.
- **Horizontal (painel aberto):**
  - posição: `left: 512; bottom: 16`, largura automática (≈820–880), padding 12 20, gap 24, uma linha;
  - coluna de título: título, "01/01/2024 – 31/12/2024 · Belém" e "Dados: Programa Queimadas/INPE";
  - rampa de 6 amostras (60 × 12 cada, ou 52 quando houver 4 itens extras) com os rótulos abaixo em 11px;
  - grade de 2 colunas com os itens extras.
  - Existe porque a legenda vertical cobria o sul do Pará com o painel aberto.
- **Estados:**
  - hover numa classe: fundo `--surface-50` na linha, e o mapa realça só os municípios dela;
  - carregando: amostras skeleton;
  - erro: "Legenda indisponível: o relatório não carregou.";
  - recolhida: pílula com a mini-rampa + "Legenda" + `ChevronRight`.

### 2.12 MapControls (zoom, camadas, enquadrar)
- **Anatomia:** dois grupos de botões quadrados de 40 × 40 (`--control-size`), cada grupo com fundo branco, `--radius-md`, `--shadow-float` e divisor 1px `--line-200`. Grupo 1: **+** / **−**. Grupo 2: **Camadas** (`Layers`) / **Enquadrar o Pará** (`Scan`). Gap 8 entre grupos.
- **Posição:** `top: 72; right: 16; z-index: var(--z-map-ui)`.
- **Menu de camadas:**
  - posição: `top: 72; right: 64`, largura 280, padding 16, `--radius-lg`, `--shadow-float`, `z-index: var(--z-popover)`;
  - **MAPA DE FUNDO:** dois botões com miniatura de 44px de altura — Claro (padrão) e Satélite. O selecionado tem borda 2px `--brand-500` e `Check`;
  - **CAMADAS:** três interruptores (36 × 20), cada um com amostra à esquerda: Limites dos municípios · Coroplético da contagem · Pontos dos focos.
- **Estados:**
  - hover: `--brand-100` / `--brand-600`;
  - ativo (menu aberto): `--brand-500`, ícone branco, `aria-expanded="true"`;
  - foco: anel interno;
  - carregando: spinner no lugar do ícone enquanto a camada baixa;
  - erro: o satélite não carregou → aviso "O satélite não carregou. Voltamos ao mapa claro." e volta ao fundo claro;
  - desabilitado: + no zoom máximo, − no mínimo (`--ink-400`).
- **Escala:** controle de escala métrico. Fundo branco 88%, texto 11/500, barra com borda 2px `--ink-900`.
  - Posição: `right: 16; bottom: 16` com o painel fechado; `bottom: 112` com o painel aberto (124 quando a legenda tem 2 linhas de itens extras).

### 2.13 MunicipalityPopup (popup de município)
- **Anatomia:**
  - cabeçalho: nome (h3) e "IBGE 1500602" em mono 12 `--ink-500`, com botão fechar 28 × 28;
  - total (28/700 `.tnum`) + "focos";
  - classe ("Classe 6 · mais de 1.000 · 2º no ranking", com quadradinho);
  - mini-gráfico mensal de 40px de altura (12 barras `--brand-500`, rótulos J F M A M J J A S O N D);
  - rodapé com "Dados: Programa Queimadas/INPE" (11px) e "Ver detalhes" (secondary `sm`).
- **Medidas:** largura 320, `--radius-lg`, `--shadow-float`, `z-index: var(--z-popover)`.
- **Estados:**
  - carregando (skeleton);
  - erro ("Não foi possível carregar os dados deste município." + "Tentar de novo");
  - sem focos (total "0", sem gráfico, "Nenhum foco no período").
- **Comportamento:**
  - abre no clique, com 12px de folga e para o lado com mais espaço;
  - um popup por vez;
  - `Esc` fecha e devolve o foco ao mapa;
  - no hover (antes do clique), só uma dica com nome e total.

### 2.14 StaleNotice (aviso "atualizado há N min")
- **Anatomia:** pílula de 34 de altura, padding 0 8 0 12, gap 8, fundo branco, `--shadow-float`, texto 13px.
- **Regras de tempo:**

| Idade do dado | Aparência | Texto |
|---|---|---|
| ≤ 1 min | branco, ponto verde `--status-concluido` | "Atualizado **agora**" |
| 2 min | branco, `Clock` | "Atualizado **há 2 min**" |
| ≥ 3 min | `--aviso-bg`, texto `--aviso`, borda 1px | "Atualizado **há 3 min**" + link "Atualizar" |
| ≥ 60 min | idem | "Atualizado **há 1 h**" |
| falha ao atualizar | `--status-falhou-bg`, texto `--status-falhou` | "Não atualizou **há 12 min**" + "Tentar de novo" |
| atualizando | branco, spinner | "Atualizando…" |

- **Posição:** `top: 72`, centralizado na área livre do mapa. Com o painel fechado, o centro fica em x ≈ 912 (ao lado do cartão de resumo); com o painel aberto, em x ≈ 1128. `z-index: var(--z-toast)`.
- **A11y:** `role="status"`, anunciando só quando muda de faixa, não a cada minuto.

### 2.15 ErrorNotice (aviso de erro)
- **Anatomia:** círculo 40px `--status-falhou-bg` com `TriangleAlert` · título 15/700 · texto 13px `--ink-700` dizendo o que aconteceu **e o que não se perdeu** · "Tentar de novo" (`danger sm`) · código técnico em mono 11px à direita (ex.: "HTTP 503 · 3ª tentativa").
- **Variantes:**
  - flutuante: largura 380–420, `--radius-lg`, `--shadow-float`, `z-index: var(--z-toast)`, `role="alert"`;
  - inline: fundo `--status-falhou-bg`, sem sombra, ícone 28px, título em `--status-falhou`.
- **Estados:** padrão · hover/foco no botão · tentando ("Tentando…" com spinner, mostrando a tentativa) · depois de 3 tentativas: "Ainda sem resposta. Tente em alguns minutos."

### 2.16 DataCredit (crédito fixo)
- **Texto exato:** **Dados: Programa Queimadas/INPE**. Sem variações e sem logos do INPE/MCTI.
- **Aparência:** pílula de 26 de altura, texto 12/500, fundo branco 90% no mapa claro ou preto 72% (texto branco) no satélite.
- **Onde aparece:**
  - painel fechado: `left: 80; bottom: 16`;
  - painel aberto: dentro da legenda horizontal;
  - também no rodapé do popup, no PNG gerado e no CSV.
- **Comportamento:** pode ser link para o portal do Programa Queimadas.

### 2.17 Outros elementos das telas
- **Cartão de resumo do mapa público (Início):**
  - posição: `left: 80; top: 72`, largura 320, padding 20, gap 12;
  - conteúdo: eyebrow "MAPA PÚBLICO" · título 26/30 "Focos de queimada no Pará" · período · grade de 2 colunas (Total de focos, Municípios com focos "131 de 144") · ID do pedido + "Ver ranking".
- **Gráfico mensal (Detalhe):** 12 barras com o valor acima (10px `.tnum`), área de 100px de altura, o mês de pico em `--brand-900` e os demais em `--brand-500`, rótulos jan…dez. Tem `role="img"` com `aria-label` descrevendo o pico.
- **Faixa informativa (Histórico):** fundo `--brand-100`, texto `--brand-700` (7,74:1), `Info`, raio 12, padding 10 12, botão `ghost sm` "Atualizar".

---

## 3. Telas

Esqueleto comum (1440 × 900):

| Região | Posição e tamanho | Camada |
|---|---|---|
| Mapa (Leaflet) | tela inteira, 0,0 → 1440 × 900 | `--z-map` |
| Barra superior | 0,0, 1440 × 56 | `--z-topbar` |
| Trilho de ícones | 0,0, 64 × 900 (conteúdo a partir de y = 72) | `--z-rail` |
| Painel lateral | x 80, y 72, 400 × 812 (Histórico: 720 × 812) | `--z-panel` |
| Controles do mapa | right 16, top 72 | `--z-map-ui` |
| Aviso de atualização | top 72, centralizado na área livre | `--z-toast` |
| Legenda | vertical em left 80 / bottom 56 (painel fechado), ou horizontal em left 512 / bottom 16 (painel aberto) | `--z-map-ui` |
| Crédito | left 80 / bottom 16 (painel fechado), ou dentro da legenda horizontal | `--z-map-ui` |
| Escala | right 16 / bottom 16 (painel fechado) ou bottom 112 (painel aberto) | `--z-map-ui` |

**Enquadramento do Pará:** use `map.fitBounds(boundsDoPara, opções)` com o padding que deixa o estado inteiro na área livre:
- painel fechado: `paddingTopLeft: [80, 72]`, `paddingBottomRight: [72, 24]`;
- painel aberto: `paddingTopLeft: [496, 72]`, `paddingBottomRight: [72, 112]`.

Ao abrir ou fechar o painel, refaça o `fitBounds` com animação (o mapa desliza). "Enquadrar o Pará" chama a mesma função.

**Selo "Dados fictícios":** só aparece enquanto o front usa dados de exemplo (flag `VITE_DADOS_FICTICIOS=true`). Com dados reais, o selo some.

**Rotas sugeridas:**

| Rota | Tela |
|---|---|
| `/` | 1 |
| `/relatorios/novo` | 2 e 8a |
| `/relatorios/:id` | 3, 4 e 5, conforme o status |
| `/relatorios/:id/municipios/:codigo` | 6 |
| `/relatorios` | 7 |

A tela 8b é um estado de qualquer rota.

### Tela 1 — Início (mapa público)
- **Regiões:**
  - barra superior: selo Concluído (escuro) + "Último relatório: 01/07/2024 – 31/12/2024" + botão primary `sm` "Novo relatório";
  - trilho com Mapa ativo;
  - painel fechado;
  - cartão de resumo (2.17);
  - aviso de atualização em x ≈ 912;
  - controles;
  - legenda vertical;
  - crédito;
  - escala.
- **Mapa:** fundo claro, coroplético do último relatório concluído, limites e pontos ligados.
- **Estados:**
  - carregando: skeleton no cartão e na legenda, mapa só com o fundo e os limites;
  - vazio (nenhum relatório publicado): o cartão mostra "Ainda não há relatório publicado." + botão primary "Gerar o primeiro relatório", e a legenda fica recolhida;
  - dado velho: aviso âmbar com "Atualizar";
  - erro: tela 8b.
- **Transições:**
  - "Novo relatório" (barra ou trilho) → tela 2;
  - "Ver ranking" → tela 5 do relatório publicado;
  - clique num município → popup (2.13);
  - "Ver detalhes" no popup → tela 6.

### Tela 2 — Novo relatório
- **Regiões:**
  - barra superior com "Histórico" (`dark sm`) no lugar de "Novo relatório";
  - trilho com Novo ativo;
  - painel "NOVO RELATÓRIO / Escolha o período" com PeriodFilter e o cartão cinza "O que acontece ao gerar" (3 passos, 13px);
  - rodapé do painel com primary `lg` de largura total "Gerar relatório";
  - legenda horizontal intitulada "Último relatório".
- **Mapa:** o último relatório publicado, como contexto.
- **Estados:**
  - padrão;
  - atalho ativo;
  - validando (erro no campo → tela 8a);
  - enviando (botão "Enviando pedido…", campos desabilitados);
  - erro do servidor no envio (aviso inline no topo do painel, dados mantidos).
- **Transições:**
  - sucesso do POST (202) → `/relatorios/{id}` (tela 3), com o pedido em RECEBIDO;
  - o ponto ciano aparece no item "Pedido" do trilho.

### Tela 3 — Pedido em andamento
- **Regiões:**
  - barra superior: selo Processando (escuro) + "Pedido #8c21 · 87 de 144" + "Histórico";
  - trilho com Pedido ativo e ponto ciano;
  - cabeçalho do painel: "PEDIDO EM ANDAMENTO / 2024 inteiro", selo Processando e `#8c21`;
  - corpo do painel: "Criado às 12:41 · rodando há 23 s", ProgressBar, ZoneCard 1a e ZoneCard 1b;
  - legenda horizontal com os extras "Não processado", "Processando (1a)" e "Processando (1b)".
- **Mapa:**
  - municípios concluídos com a cor da classe;
  - pendentes em cinza hachurado;
  - os que estão sendo processados agora com contorno tracejado na cor da zona;
  - pontos só dos concluídos.
- **Estados por status:**
  - RECEBIDO: barra indeterminada e "— de 144";
  - PROCESSANDO: como na tela;
  - CONSOLIDANDO: selo Consolidando, barra cheia em `--brand-500` e nota "Juntando os 144 resultados…";
  - CONCLUIDO → tela 5;
  - FALHOU → tela 5 em estado de erro (ver 3.5).
- **Transições:** polling de `GET /relatorios/{id}`. Cada município que conclui muda de cor com fade de 300 ms.

### Tela 4 — Falha durante o pedido (zona sem resposta)
- **Regiões:**
  - a mesma estrutura da tela 3;
  - o cabeçalho do painel ganha o selo "Pausado";
  - a barra superior mostra "pausado em 87 de 144";
  - o ponto do trilho fica vermelho;
  - aviso flutuante em `top: 72; left: 768; width: 400`: "A zona us-east-1a parou de responder" + "As 4 tarefas dela voltam para a fila em até 30 s e a us-east-1b assume. Nenhum município é perdido."
- **Painel:** ProgressBar pausado, ZoneCard 1a em erro ("Sem resposta há 41 s…") e ZoneCard 1b ativo.
- **Mapa:** os 4 municípios da 1a com contorno tracejado `--status-falhou` (legenda: "Voltando à fila (1a)").
- **Transições:**
  - quando as tarefas são realocadas, o aviso some, o selo "Pausado" sai e a barra volta ao normal;
  - os municípios realocados passam a ter o contorno da 1b;
  - se a 1a voltar, o cartão volta a "Ativa";
  - se o pedido falhar de vez → FALHOU.

### Tela 5 — Pedido concluído
- **Regiões:**
  - barra superior: selo Concluído (escuro) + "Pedido #8c21 · 144 de 144 em 38 s" + primary `sm` "Novo relatório";
  - trilho com Pedido ativo;
  - cabeçalho do painel: "RELATÓRIO CONCLUÍDO / 2024 inteiro", selo Concluído e `#8c21`;
  - corpo do painel: linha "01/01/2024 – 31/12/2024 · Aqua tarde", 3 MetricCards compactos (Focos 12.487 em destaque · Municípios 131 *de 144 com focos* · Tempo 38 s *do pedido*), título "Os 10 municípios com mais focos" + "clique para ver" e a RankingTable com 10 linhas;
  - rodapé do painel: primary "Baixar CSV" e secondary "Mapa do Pará", lado a lado com `flex: 1`;
  - aviso "Atualizado agora";
  - legenda horizontal.
- **Mapa:** coroplético completo do pedido e pontos.
- **Estados:**
  - carregando o resultado: skeleton nas métricas e na tabela;
  - FALHOU: selo Falhou, ErrorNotice inline "O pedido falhou" + "A consolidação não terminou. Os 144 municípios serão refeitos." + "Tentar de novo" (cria um novo POST com uma nova chave), e as métricas em "—";
  - baixando: os botões entram em carregando ("Baixando…").
- **Transições:**
  - linha do ranking ou clique no mapa → tela 6;
  - "Baixar CSV" e "Mapa do Pará" baixam arquivos (ver 5);
  - "Novo relatório" → tela 2.

### Tela 6 — Detalhe do município
- **Regiões:**
  - trilho com Mapa ativo;
  - cabeçalho do painel: "MUNICÍPIO / Altamira" + "IBGE 1500602";
  - corpo do painel: link "‹ Voltar ao ranking", total 1.611 (40/700) + "focos em 2024 · 2º no ranking", selo de classe (fundo `--map-c6`, texto branco 10,58:1), "Focos por mês" (2.17) e "Mapa gerado pelo servidor" com o PNG (altura 190, `object-fit: contain`, borda `--line-200`, raio 12, legenda "PNG · 560 × 420");
  - rodapé do painel: secondary "Baixar PNG" e ghost "Enquadrar no mapa";
  - menu de camadas aberto, com Satélite selecionado (demonstração do controle);
  - crédito em versão escura.
- **Mapa:** o município selecionado com contorno duplo (5px `--accent-cyan` + 1,5px `--brand-900`) e enquadrado.
- **Estados:**
  - carregando (skeleton do gráfico e do PNG);
  - PNG com erro: caixa cinza com "Não foi possível gerar a miniatura." + "Tentar de novo";
  - município sem focos: total 0, gráfico vazio com "Nenhum foco no período".
- **Transições:** "Voltar ao ranking" → tela 5; o `Esc` também volta.

### Tela 7 — Histórico de pedidos
- **Regiões:**
  - trilho com Histórico ativo;
  - painel de **720** de largura: "HISTÓRICO / Pedidos";
  - faixa informativa "A lista pode levar alguns segundos para atualizar depois de um pedido novo." + "Atualizar";
  - tabela com Id (mono) · Período · Status (StatusBadge) · Criado em · Duração (à direita), linhas de 45px e a linha do pedido aberto selecionada;
  - nota "Mostrando os 9 pedidos mais recentes · horário de Belém.";
  - sem legenda; crédito em `left: 816; bottom: 16`.
- **Estados:**
  - carregando: 8 linhas skeleton;
  - vazio: "Nenhum pedido ainda." + "Gerar relatório";
  - erro: aviso inline;
  - um pedido recém-criado ausente da lista é **esperado** (leitura de réplica). A faixa explica isso; não trate como erro.
- **Transições:** clique na linha → `/relatorios/{id}` (tela 3, 4 ou 5, conforme o status).

### Tela 8a — Erro: período inválido
- **Regiões:**
  - a tela 2;
  - aviso inline no topo do corpo: "Corrija 1 campo para gerar o relatório" / "O período informado não é válido.";
  - campo Data de fim em erro, com a mensagem abaixo;
  - chip desmarcado;
  - botão desabilitado + "O botão volta quando o período estiver certo."
- **Transições:** corrigiu a data → o erro some ao sair do campo e o botão volta. Os erros do back-end (400/422) usam a mesma apresentação.

### Tela 8b — Erro: servidor indisponível
- **Regiões:**
  - barra superior em erro ("Sem conexão com o servidor" + "Tentar de novo");
  - véu `rgba(236,237,232,.55)` sobre o mapa;
  - aviso de atualização "Não atualizou há 12 min" + "Tentar de novo";
  - ErrorNotice flutuante em `top: 120; left: 542`, largura 420 (centralizado na área livre do mapa): "Servidor indisponível" / "Não conseguimos falar com o Ignis agora. O mapa abaixo é o último que carregou; nenhum pedido foi perdido." / "Tentar de novo" / "HTTP 503 · 3ª tentativa";
  - legenda "Último mapa carregado".
- **Comportamento:**
  - tentativas automáticas com espera crescente (2 s, 4 s, 8 s), depois só manual;
  - "Tentar de novo" mostra "Tentando…";
  - ao voltar, o véu some e aparece "Atualizado agora".

---

## 4. Mapa

### 4.1 Geometria
- Malha municipal do IBGE do Pará: **144 municípios**. Inclui Mojuí dos Campos, 1504752.
- Guarde-a como arquivo estático (`public/geo/pa-municipios.geojson`, simplificado para ≈1 px no zoom 7).
- A ligação com os dados é pelo `codigo_ibge` (7 dígitos), em `feature.properties.codigo_ibge`.
- O contorno do estado (2px) vem da união dos municípios ou da malha estadual do IBGE.

### 4.2 Coroplético (classes fixas)
| Classe | Focos | Cor | Token | Texto sobre a cor |
|---|---|---|---|---|
| — | 0 | #fafaf7 | `--map-sem-focos` | — |
| 1 | 1 – 25 | #fff1a8 | `--map-c1` | `--ink-900` |
| 2 | 26 – 100 | #fdcf62 | `--map-c2` | `--ink-900` |
| 3 | 101 – 250 | #fb9f43 | `--map-c3` | `--ink-900` |
| 4 | 251 – 500 | #ef6a2c | `--map-c4` | `--ink-900` (5,13:1) |
| 5 | 501 – 1.000 | #cf2f1f | `--map-c5` | branco (5,15:1) |
| 6 | mais de 1.000 | #7f0d24 | `--map-c6` | branco (10,58:1) |
| — | ainda não processado | #c3c8cf + hachura | `--map-pendente` | — |

```ts
export const LIMITES = [25, 100, 250, 500, 1000] as const;
export const CORES = ['#fff1a8', '#fdcf62', '#fb9f43', '#ef6a2c', '#cf2f1f', '#7f0d24'];
export function classe(focos: number): number { // -1 = sem focos; 0..5 = classes 1..6
  if (focos <= 0) return -1;
  const i = LIMITES.findIndex((l) => focos <= l);
  return i === -1 ? 5 : i;
}
```

- **Por que classes fixas:** com elas, relatórios de períodos diferentes podem ser comparados. Os limites são uma sugestão inicial e devem ser revisados com os dados reais de 2024.
- **Daltonismo:** a luminosidade cai sempre (L\* 95 → 27). Na simulação, a diferença entre classes vizinhas ficou entre ΔE 11 e 35 (deuteranopia e protanopia).

### 4.3 Estilo dos polígonos (Leaflet `L.geoJSON` com `style`)
| Situação | Fundo claro | Fundo satélite |
|---|---|---|
| Preenchimento | cor da classe, `fillOpacity: 1` | cor da classe, `fillOpacity: 0.9`; sem focos: `fillOpacity: 0` |
| Limite municipal | `color: '#7d8794'`, `weight: 1` | `color: '#ffffff'`, `opacity: 0.7`, `weight: 1` |
| Contorno do estado | `color: '#00335b'`, `weight: 2` | `color: '#ffffff'`, `weight: 2` |
| Hover | `color: '#0165b7'`, `weight: 2` + `bringToFront()` | idem |
| Selecionado | duas camadas: `#06e2ff` weight 5 por baixo + `#00335b` weight 1,5 por cima | idem |
| Pendente | `fill: url(#hachura)` (ver abaixo) | idem |
| Processando agora (1a/1b) | sem preenchimento extra; `color` = `--zona-a`/`--zona-b`, `weight: 2.5`, `dashArray: '5 3'` | idem |
| Voltando à fila | `color: '#c62828'`, `weight: 2.5`, `dashArray: '5 3'` | idem |

- **Hachura:** o Leaflet não preenche com padrão por conta própria. Insira uma vez, no `<svg>` do renderer, um `<defs><pattern id="hachura" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="6" height="6" fill="#c3c8cf"/><rect width="1.4" height="6" fill="#7d8794"/></pattern></defs>`. Depois aplique `className: 'mun-pendente'` com CSS `.mun-pendente { fill: url(#hachura); fill-opacity: 1; }`. Outra opção é o plugin `leaflet.pattern`.

**Panes (ordem de cima para baixo):**
- `focos` (zIndex 450);
- `selecao` (440);
- `limites` (430);
- `coropletico` (420);
- tiles de fundo (padrão).

A UI (painel, legenda, controles) fica **fora** do container do Leaflet, em elementos React posicionados por cima. Desligue os controles nativos (`zoomControl: false`) e use os componentes 2.12.

### 4.4 Pontos de foco
- **Desenho:** `L.circleMarker` com `fillColor: '#06e2ff'`, `fillOpacity: 1`, `color: '#00335b'`, `weight: 1`.
- **Raio por zoom:** 2,5 até o zoom 6, 3 nos zooms 7–8 e 4 a partir do 9.
- **Desempenho:** use `L.canvas()` como renderer, porque o ano pode ter dezenas de milhares de focos.
- **Por que ciano:** o BDQueimadas usa cruz vermelha, que sumiria sobre o coroplético quente. O ciano com anel escuro tem 11:1 no mapa claro e o núcleo claro aparece sobre as classes escuras e o satélite.
- **Interação:** os pontos não abrem popup próprio. O clique cai no município.

### 4.5 Camadas de fundo
| Fundo | Sugestão de tiles | Atribuição obrigatória |
|---|---|---|
| **Claro (padrão)** | CARTO Positron sem rótulos (`light_nolabels`) | © OpenStreetMap contributors © CARTO |
| **Satélite** | Esri World Imagery | Tiles © Esri |

- **Água e terra:** no protótipo usei `--map-agua` (#dce7f0) e `--map-terra` (#ecede8). Com tiles reais, as cores vêm dos tiles.
- **Atribuição:** mantenha o `attributionControl` do Leaflet, com o estilo do crédito: 11px, fundo branco 80%, canto inferior direito, acima da escala.
- **Satélite das telas:** a imagem usada no protótipo é ilustrativa.
- **Erro de tiles:** se o satélite falhar (`tileerror` repetido em 5 s), volte ao fundo claro e mostre o aviso de 2.12.

### 4.6 Interruptores de camada
- **Limites dos municípios:** liga/desliga só a linha (`weight: 0`), mantendo o polígono clicável.
- **Coroplético da contagem:** `fillOpacity: 0`. Os limites continuam visíveis.
- **Pontos dos focos:** remove ou adiciona a camada de pontos.
- **Persistência:** guarde a escolha em `localStorage` (`ignis.camadas`). Envolva em try/catch e use o padrão (claro + tudo ligado) se não houver valor.

### 4.7 Legenda e popup
- **Legenda:** componente 2.11. Muda conforme a tela: com "Ainda não processado" e os contornos de zona durante o pedido, e "Último relatório" / "Último mapa carregado" quando o mapa é de contexto.
- **Popup:** componente 2.13, ancorado no centroide do polígono clicado (use `polylabel` para ficar dentro do município). Em `zoom < 7`, abra o popup e também destaque o município.

---

## 5. Dados: de onde vem cada coisa

> **Contrato sugerido.** A lauda define o fluxo (entrada → fila → trabalhadores), mas não os campos. Os formatos abaixo são os que as telas precisam: confirme com quem faz o back-end e ajuste os nomes.

### 5.1 Endpoints
| Endpoint | Para quê | Consistência (lauda, tema F) | Front |
|---|---|---|---|
| `POST /relatorios` | criar pedido | — | envia `Idempotency-Key` |
| `GET /relatorios/{id}` | situação do pedido | **precisa da versão mais recente** (lê do primário) | polling |
| `GET /relatorios/{id}/resultado` | contagens, ranking, série mensal, pontos, CSV | após CONCLUIDO | cache por id |
| `GET /relatorios/{id}/mapa` | PNG do Pará ou de um município | após CONCLUIDO | `<img>` / download |
| `GET /relatorios` | histórico | pode vir alguns segundos atrasado | faixa informativa |
| `GET /mapa-publico` | mapa da tela Início | **pode vir desatualizado** | aviso "atualizado há N min" |

### 5.2 Formatos
```ts
type Status = 'RECEBIDO' | 'PROCESSANDO' | 'CONSOLIDANDO' | 'CONCLUIDO' | 'FALHOU';
type Zona = 'us-east-1a' | 'us-east-1b';

// POST /relatorios  —  headers: Idempotency-Key: <uuid v4 gerado ao abrir o formulário>
interface NovoRelatorio { inicio: string; fim: string } // ISO 8601 com -03:00, ex.: "2024-01-01T00:00:00-03:00"
// 202 Accepted
interface RelatorioCriado { id: string; status: 'RECEBIDO'; criado_em: string }
// 400/422
interface ErroValidacao { erro: string; campo?: 'inicio' | 'fim'; mensagem: string }

// GET /relatorios/{id}
interface Relatorio {
  id: string; status: Status; inicio: string; fim: string; satelite: 'AQUA_M-T';
  criado_em: string; atualizado_em: string; concluido_em?: string; duracao_s?: number;
  total_municipios: 144; concluidos: number;
  zonas: Record<Zona, {
    estado: 'ATIVA' | 'SEM_RESPOSTA'; concluidos: number; em_andamento: number;
    ultima_resposta_em: string;
    ultimo_concluido?: { codigo_ibge: string; nome: string; em: string };
  }>;
  pausado?: { motivo: 'ZONA_SEM_RESPOSTA'; zona: Zona; tarefas: number; requeue_em_s: number };
  municipios: Array<{ codigo_ibge: string; estado: 'PENDENTE' | 'PROCESSANDO' | 'CONCLUIDO' | 'REALOCANDO';
                      zona?: Zona; focos?: number }>;
  erro?: { mensagem: string };
}

// GET /relatorios/{id}/resultado   (?formato=csv devolve o CSV para "Baixar CSV")
interface Resultado {
  relatorio_id: string; inicio: string; fim: string;
  total_focos: number; municipios_com_focos: number; duracao_s: number;
  municipios: Array<{ codigo_ibge: string; nome: string; focos: number; focos_por_mes: number[] /* 12 */ }>;
  focos: Array<[lat: number, lon: number]>; // pontos; se pesar, mover para ?incluir=focos
}

// GET /relatorios/{id}/mapa                 → image/png do Pará ("Mapa do Pará")
// GET /relatorios/{id}/mapa?municipio=1500602 → image/png do município (miniatura da tela 6)

// GET /relatorios?limite=20
type Historico = Array<Pick<Relatorio, 'id' | 'status' | 'inicio' | 'fim' | 'criado_em' | 'duracao_s'>>;

// GET /mapa-publico
interface MapaPublico {
  relatorio_id: string; inicio: string; fim: string; atualizado_em: string;
  total_focos: number; municipios_com_focos: number;
  municipios: Array<{ codigo_ibge: string; nome: string; focos: number }>;
  focos: Array<[number, number]>;
}
```

### 5.3 Cada dado de cada tela
| Tela | Elemento | Fonte |
|---|---|---|
| 1 | período, total, municípios com focos, `#id` | `GET /mapa-publico` → `inicio/fim`, `total_focos`, `municipios_com_focos`, `relatorio_id` |
| 1 | coroplético e pontos | `GET /mapa-publico` → `municipios[].focos`, `focos` |
| 1 | "Atualizado há N min" | `agora − atualizado_em`; refaz o GET a cada 60 s e no "Atualizar" |
| 1 | popup (total, classe, posição) | `GET /mapa-publico` (posição = ordem por `focos`) |
| 1 | popup (série mensal) | `GET /relatorios/{relatorio_id}/resultado` → `focos_por_mes`, sob demanda no clique |
| 2 | último relatório (contexto) | o mesmo `GET /mapa-publico` |
| 2 | envio | `POST /relatorios` com `Idempotency-Key`. Um clique duplo ou uma nova tentativa usa **a mesma chave** e devolve o mesmo id |
| 3 | selo, "x de 144", porcentagem | `GET /relatorios/{id}` → `status`, `concluidos` (porcentagem = `concluidos/144`, arredondada) |
| 3 | chave por zona e cartões | `zonas[z].concluidos`, `em_andamento`, `ultimo_concluido`, `estado` |
| 3 | "Criado às", "rodando há" | `criado_em`, relógio local |
| 3 | mapa | `municipios[].estado` (cor = classe de `focos` quando CONCLUIDO; hachura quando PENDENTE; contorno da zona quando PROCESSANDO) |
| 3 | polling | a cada 1 s enquanto RECEBIDO/PROCESSANDO/CONSOLIDANDO; pare em CONCLUIDO/FALHOU; espera crescente (1→2→4 s) se a chamada falhar |
| 4 | "Sem resposta há N s" | `agora − zonas['us-east-1a'].ultima_resposta_em` |
| 4 | "voltam para a fila em até 30 s", "realocando N tarefas" | `pausado.requeue_em_s`, `pausado.tarefas` |
| 4 | contornos vermelhos | `municipios[].estado === 'REALOCANDO'` |
| 5 | métricas | `GET /relatorios/{id}/resultado` → `total_focos`, `municipios_com_focos`, `duracao_s` |
| 5 | ranking | `resultado.municipios` ordenado por `focos` desc, depois `nome`; os 10 primeiros |
| 5 | "Baixar CSV" | `GET /relatorios/{id}/resultado?formato=csv` (arquivo `ignis-{id}-{inicio}-{fim}.csv`) |
| 5 | "Mapa do Pará" | `GET /relatorios/{id}/mapa` (arquivo `ignis-{id}-para.png`) |
| 6 | nome, total, série mensal, posição | `resultado.municipios[]` do código da rota |
| 6 | código IBGE | rota / `codigo_ibge` |
| 6 | miniatura PNG | `GET /relatorios/{id}/mapa?municipio={codigo}` |
| 7 | tabela | `GET /relatorios` (réplica: pode não trazer o pedido recém-criado) |
| 8a | erro de campo | validação local; depois `400/422` → `ErroValidacao.campo/mensagem` |
| 8b | servidor indisponível | falha de rede, `502/503/504` ou timeout de 10 s em qualquer GET |

**Validação local (antes do POST):**
- os dois campos preenchidos;
- `fim > inicio`;
- `fim ≤ agora`;
- período de até 1 ano, se o back-end tiver esse limite (confirme).

---

## 6. Textos da interface

Português do Brasil, frases curtas, voz ativa e botões com verbo no infinitivo. Para guardar em `src/i18n/pt-BR.ts`.

### Fixos
| Chave | Texto |
|---|---|
| marca | Ignis |
| contexto | Focos de queimada · Pará |
| credito | Dados: Programa Queimadas/INPE |
| fuso | Horário de Belém (UTC−3). O servidor converte para UTC. |
| satelite | Referência (Aqua tarde) |
| satelite.sufixo | fixo |
| dadosFicticios | Dados fictícios |

### Navegação (trilho)
Mapa · Novo · Pedido · Histórico · Sobre. Dicas: "Mapa público", "Novo relatório", "Pedido em andamento", "Histórico de pedidos", "Sobre o Ignis".

### Barra superior
"Último relatório: {período}" · "Pedido #{id} · {n} de 144" · "Pedido #{id} · pausado em {n} de 144" · "Pedido #{id} · 144 de 144 em {duração}" · "Novo relatório" · "Histórico" · "Sem conexão com o servidor" · "Tentar de novo".

### Início
"MAPA PÚBLICO" · "Focos de queimada no Pará" · "{período} · satélite de referência (Aqua tarde)" · "Total de focos" · "Municípios com focos" · "{n} de 144" · "Pedido #{id}" · "Ver ranking".
**Vazio:** "Ainda não há relatório publicado." · "Gerar o primeiro relatório".

### Novo relatório
"NOVO RELATÓRIO" · "Escolha o período" · "Data de início" · "Data de fim" · "Atalho" · "2024 inteiro" · "Satélite" · "O que acontece ao gerar" · "1. O pedido entra na fila (Recebido)." · "2. Os 144 municípios viram tarefas em paralelo nas zonas us-east-1a e us-east-1b." · "3. Os resultados são consolidados no mapa e no CSV." · "Gerar relatório" · "Enviando pedido…".

### Erros de formulário
| Caso | Texto |
|---|---|
| resumo | Corrija {n} campo(s) para gerar o relatório. / O período informado não é válido. |
| início vazio | Preencha a data de início. |
| fim vazio | Preencha a data de fim. |
| fim antes do início | A data de fim precisa ser depois da data de início. |
| no futuro | A data de fim não pode passar de hoje. |
| período longo | Escolha um período de até 1 ano. |
| data inválida | Use o formato dd/mm/aaaa hh:mm. |
| botão | O botão volta quando o período estiver certo. |

### Pedido
"PEDIDO EM ANDAMENTO" · "RELATÓRIO CONCLUÍDO" · "Criado às {hh:mm} · rodando há {duração}" · "{n} de 144 municípios" · "Faltam {n} municípios." · "Pausado: realocando {n} tarefas da {zona}." · "Todos os municípios processados em {duração}." · "O pedido parou em {n} de 144." · "Juntando os 144 resultados…".

**Zonas:** "Ativa" · "Sem resposta" · "municípios concluídos" · "tarefas em andamento" · "Último concluído" · "{município} · há {n} s" · "**Sem resposta há {n} s.** As tarefas dela voltam para a fila em até 30 s."

**Aviso de zona:** "A zona {zona} parou de responder" · "As {n} tarefas dela voltam para a fila em até 30 s e a {outra} assume. Nenhum município é perdido."

**Status:** Recebido · Processando · Consolidando · Concluído · Falhou · Pausado.

### Resultado
"Focos" · "no Pará" · "Municípios" · "de 144 com focos" · "Tempo" · "do pedido" · "Os 10 municípios com mais focos" · "clique para ver" · cabeçalhos "#", "Município", "Focos" · "Baixar CSV" · "Mapa do Pará" · "Baixando…".
**Falha:** "O pedido falhou" · "A consolidação não terminou. Os 144 municípios serão refeitos." · "Tentar de novo".
**Métrica indisponível:** "—" · "Não disponível: o pedido falhou."

### Município
"MUNICÍPIO" · "IBGE {código}" · "Voltar ao ranking" · "focos em {ano} · {n}º no ranking" · "Classe {n} · {faixa}" · "Focos por mês" · jan fev mar abr mai jun jul ago set out nov dez · "Mapa gerado pelo servidor" · "PNG · 560 × 420" · "Baixar PNG" · "Enquadrar no mapa" · "Ver detalhes" · "focos".
**Vazio:** "Nenhum foco no período". **Erros:** "Não foi possível carregar os dados deste município." · "Não foi possível gerar a miniatura."

### Histórico
"HISTÓRICO" · "Pedidos" · "A lista pode levar alguns segundos para atualizar depois de um pedido novo." · "Atualizar" · cabeçalhos "Id", "Período", "Status", "Criado em", "Duração" · "Mostrando os {n} pedidos mais recentes · horário de Belém." · "—" (sem duração).
**Vazio:** "Nenhum pedido ainda." · "Gerar relatório".

### Mapa
"Focos por município" · "Último relatório" · "Último mapa carregado" · "Período: {período} · Horário de Belém" · "Sem focos" · "Ainda não processado" / "Não processado" · "Processando (1a)" · "Processando (1b)" · "Voltando à fila (1a)" · "Foco detectado" · "Legenda" · "Legenda indisponível: o relatório não carregou."

**Controles:** "Aproximar" · "Afastar" · "Camadas" · "Enquadrar o Pará" · "MAPA DE FUNDO" · "Claro" · "Satélite" · "CAMADAS" · "Limites dos municípios" · "Coroplético da contagem" · "Pontos dos focos" · "O satélite não carregou. Voltamos ao mapa claro."

**Atualização:** "Atualizado agora" · "Atualizado há {n} min" · "Atualizado há {n} h" · "Atualizar" · "Atualizando…" · "Não atualizou há {n} min" · "Tentar de novo".

### Erros gerais
| Caso | Título | Texto |
|---|---|---|
| servidor fora (502/503/504, rede) | Servidor indisponível | Não conseguimos falar com o Ignis agora. O mapa abaixo é o último que carregou; nenhum pedido foi perdido. |
| timeout | O servidor demorou para responder | Vamos tentar de novo em alguns segundos. |
| depois de 3 tentativas | Ainda sem resposta | Tente em alguns minutos. |
| 404 de pedido | Pedido não encontrado | Confira o número do pedido ou abra o histórico. |
| 500 | Algo deu errado no servidor | Seu pedido não foi perdido. Tente de novo. |
| botão | — | Tentar de novo / Tentando… |

Nunca use "Erro desconhecido". O código técnico (ex.: "HTTP 503 · 3ª tentativa") aparece pequeno, em mono, à direita do botão.

---

## 7. Acessibilidade

### 7.1 Contraste (WCAG 2.x, calculado)
| Par | Razão | Uso |
|---|---|---|
| `--ink-900` / branco | 15,9:1 | corpo |
| `--ink-700` / branco | 7,0:1 | secundário |
| `--ink-500` / branco | 4,88:1 | apoio (limite AA) |
| `--ink-400` / branco | 3,3:1 | **só** desabilitado/placeholder |
| branco / `--brand-500` | 5,92:1 | botão primário |
| `--brand-500` / branco | 5,92:1 | links, eyebrow |
| `--brand-700` / `--brand-100` | 7,74:1 | faixa informativa |
| `--brand-200` / `--brand-500` | 4,37:1 | **reprovado** para texto pequeno: use branco |
| status sobre o próprio fundo | ≥ 4,75:1 | selos |
| `--aviso` / `--aviso-bg` | 4,98:1 | aviso desatualizado |
| `--zona-b-texto` / branco | 5,26:1 | texto na cor da 1b (`--zona-b` puro é 3,36:1: só fundo/ícone) |
| `--night-text` / `--night-1000` | 7,3:1 | trilho |
| `--line-500` / branco | 3,15:1 | borda de input (mínimo de 3:1) |
| `--accent-cyan` / `--night-1000` | 12,57:1 | foco no escuro |

Estados, zonas e classes nunca dependem só da cor:
- estados levam texto + ícone;
- zonas levam a etiqueta "1a"/"1b";
- classes têm luminosidade crescente e a faixa escrita na legenda e no popup.

### 7.2 Teclado e foco
- **Ordem do Tab:** pular para o conteúdo → barra superior → trilho → painel → controles do mapa → mapa → legenda.
- **Link "Pular para o conteúdo":** o primeiro elemento da página, visível quando recebe foco.
- **Anel de foco:** sempre visível (`:focus-visible`), nunca `outline: none` sem substituto.
- **Atalhos:**
  - `Esc` fecha popup, menu de camadas e painel, nessa ordem;
  - setas ↑↓ navegam no ranking e `Enter` abre o município;
  - no mapa, o Leaflet já aceita setas e +/−. Mantenha `keyboard: true`.
- **Foco ao mudar de tela:** mova o foco para o título do painel (h2 com `tabIndex={-1}`).
- **Erros de formulário:** o foco vai para o primeiro campo inválido. O resumo usa `role="alert"`.
- **Atualizações ao vivo:**
  - selo e barra de progresso numa região `aria-live="polite"`, anunciando no máximo a cada 10 municípios ou quando o status muda;
  - zona sem resposta e servidor fora usam `role="alert"`.
- **Alvos de clique:** ≥ 40 × 40 nos controles do mapa e ≥ 44 de altura nos botões e campos.

### 7.3 Tabela como alternativa ao mapa
O mapa não é acessível a leitores de tela. Toda informação dele precisa existir também em tabela:
- **Ranking (tela 5):** as 10 linhas principais e um botão **"Ver todos os 144 municípios"** que expande a tabela completa no painel. Colunas: Município, Código IBGE, Focos, Classe. Deve ser ordenável e ter busca por nome.
- **Durante o pedido:** a mesma tabela com uma coluna "Situação" (Concluído / Processando (1a) / Processando (1b) / Pendente / Voltando à fila).
- **Mapa público (tela 1):** link "Ver em tabela" no cartão de resumo.
- **Container do mapa:** `role="region"` com `aria-label="Mapa de focos de queimada por município do Pará"`, e um `aria-describedby` que aponta para um resumo em texto ("131 de 144 municípios com focos; maior contagem: São Félix do Xingu, 1.842").
- **Gráfico mensal:** `role="img"` com `aria-label` e uma tabela oculta (`.sr-only`) com os 12 meses.
- **PNG gerado:** `alt="Mapa de {município} com os focos de {período}, gerado pelo servidor"`.

---

## 8. Organização sugerida do código
Estrutura por funcionalidade (feature-based):

```
src/
  styles/tokens.css            ← seção 1
  i18n/pt-BR.ts                ← seção 6
  shared/ui/                   ← Button, StatusBadge, MetricCard, ErrorNotice, StaleNotice, DataCredit, Skeleton
  shared/api/                  ← cliente HTTP (timeout 10 s, novas tentativas 1→2→4 s, Idempotency-Key)
  shared/format/               ← números, datas (America/Belem), durações
  features/layout/             ← TopBar, IconRail, SidePanel, rotas
  features/mapa/               ← MapView (Leaflet), camadas, MapLegend, MapControls, MunicipalityPopup, classes.ts
  features/mapa-publico/       ← tela 1
  features/novo-relatorio/     ← PeriodFilter, telas 2 e 8a
  features/pedido/             ← ProgressBar, ZoneCard, polling, telas 3, 4 e 5
  features/municipio/          ← tela 6
  features/historico/          ← tela 7
public/geo/pa-municipios.geojson
```

---

## 9. PNGs das telas

Salve em `docs/design/telas/`:

| Tela | Arquivo |
|---|---|
| 1 · Início | `01-inicio.png` |
| 2 · Novo relatório | `02-novo-relatorio.png` |
| 3 · Pedido em andamento | `03-pedido-em-andamento.png` |
| 4 · Falha durante o pedido | `04-falha-durante-o-pedido.png` |
| 5 · Pedido concluído | `05-pedido-concluido.png` |
| 6 · Detalhe do município | `06-detalhe-do-municipio.png` |
| 7 · Histórico de pedidos | `07-historico-de-pedidos.png` |
| 8a · Erro: período inválido | `08a-erro-periodo-invalido.png` |
| 8b · Erro: servidor indisponível | `08b-erro-servidor-indisponivel.png` |

Todas em 1440 × 900, exportadas do canvas "Ignis — Telas desktop" no Claude Design.
