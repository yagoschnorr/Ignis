# Specs do sistema — Focos de queimada no Pará (Tema F)

Esta pasta diz **o que** cada fase precisa entregar e **como provar** que entregou. O `docs/PLANO.md` diz **como** fazer (etapas, prompts para o Claude Code, checklist e commit). As duas coisas andam juntas: o prompt de cada fase manda o Claude Code ler a spec da fase antes de escrever código.

Sistema: **Ignis** (nome da interface). Repositório: `queimadas-pa`.

## Arquivos

| Arquivo | Fase | Assunto |
| --- | --- | --- |
| [`00-contratos.md`](00-contratos.md) | Todas | Modelo de dados, mensagens SQS, API REST, chaves do S3, estados do pedido, prazos e variáveis de ambiente |
| [`fase-0-ambiente.md`](fase-0-ambiente.md) | 0 | Repositório, regras do Claude Code, configuração e clientes boto3, segredos |
| [`fase-1-ingestao.md`](fase-1-ingestao.md) | 1 | Download dos focos do INPE, malha do IBGE, Parquet e GeoJSON, validação |
| [`fase-2-processamento-local.md`](fase-2-processamento-local.md) | 2 | `processar_municipio`, regra de borda, mapa PNG, bench com processos |
| [`fase-3-dados-e-entrada.md`](fase-3-dados-e-entrada.md) | 3 | Stack de dados, teste de fumaça, API de pedidos idempotente, cliente CLI |
| [`fase-4-processamento-e-eventos.md`](fase-4-processamento-e-eventos.md) | 4 | Trabalhadores, eventos, consolidação, heartbeat, falha de tarefa |
| [`fase-4b-frontend.md`](fase-4b-frontend.md) | 4B.1–4B.5 | Front-end feature-based em TypeScript, por subfase |
| [`fase-5-infra-aplicacao.md`](fase-5-infra-aplicacao.md) | 5 | VPC, ALB, Auto Scaling, user data, rotina de sessão |
| [`fase-6-falha-e-medicoes.md`](fase-6-falha-e-medicoes.md) | 6 | Teste de falha ao vivo, medições com 1 e 2 instâncias |
| [`fase-7-custos-e-readme.md`](fase-7-custos-e-readme.md) | 7 | Pricing Calculator, README final, revisão de segurança, remoção |
| [`fase-8-handoff-documentacao.md`](fase-8-handoff-documentacao.md) | 8 | Handoff para o documento de arquitetura |
| [`fase-9-handoff-slides.md`](fase-9-handoff-slides.md) | 9 | Handoff para os slides e banco de perguntas |

## Como ler uma spec

Todas seguem a mesma estrutura:

1. **Objetivo** e **escopo** (o que entra e o que fica de fora).
2. **Requisitos funcionais** (`RF-<fase>.<n>`) e **não funcionais** (`RNF-<fase>.<n>`).
3. **Artefatos**: arquivos que a fase cria ou altera.
4. **Critérios de aceitação** (`CA-<fase>.<n>`), cada um com a forma de verificar.
5. **Testes exigidos**.
6. **Rastreabilidade** com os requisitos R1–R8 da lauda.
7. **Pontos em aberto**: suposições que a equipe precisa confirmar.

Os contratos compartilhados (formato de mensagem, campo de tabela, resposta da API) ficam só em `00-contratos.md`, identificados como `C-<n>`. As specs de fase apontam para eles em vez de repetir.

## Regras

- **A spec manda no contrato.** Se o código precisar de um campo, endpoint ou mensagem diferente, a spec é atualizada no mesmo commit. Mudança de contrato sem mudança de spec não passa na revisão do pull request.
- **Conflito entre spec e prompt do plano:** o Claude Code para e pergunta à equipe. Não escolhe sozinho.
- **Critério de aceitação só é marcado com prova:** saída de teste, saída de comando, arquivo em `docs/medicoes/` ou captura de tela do console.
- **Pontos em aberto** resolvidos vão para `docs/decisoes.md`, e a spec passa a citar a decisão.
- As specs também são proposta para a equipe discutir. As decisões de arquitetura continuam sendo da equipe (lauda, seção 8).

## Matriz de rastreabilidade (lauda → specs)

| Requisito da lauda | Onde é especificado | Onde é provado |
| --- | --- | --- |
| R1 Serviços separados | C-1, C-2, RF-3.x, RF-4.x | CA-4.9 (nenhum serviço lê tabela do outro), CA-5.3 |
| R2 Processamento paralelo | RF-2.4, RF-4.1 | CA-2.6, CA-6.2 (`desempenho.csv`) |
| R3 Comunicação | C-8, RF-0.4, RF-3.5, RF-3.9, RF-4.3 | CA-3.6, CA-3.7, CA-4.5, CA-4.6 |
| R4 Dados e consistência | C-1, C-3, C-9 | CA-3.8, CA-4.10, CA-8.4 |
| R5 Tolerância a falhas | RF-4.2, RF-4.3, RF-5.x, RF-6.1 | CA-4.7, CA-6.3, CA-6.4 |
| R6 Implantação automatizada | RF-3.1, RF-3.2, RF-5.x | CA-3.2, CA-5.1, CA-7.4 |
| R7 Custo | RF-7.1 | CA-7.1, CA-7.2 |
| R8 Segurança | RF-0.5, RNF-5.x, RF-7.3 | CA-0.4, CA-5.4, CA-7.3 |
| Apresentação e arguição | Specs 8 e 9 | CA-9.x |
