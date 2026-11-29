# Ignis — focos de queimada no Pará

Trabalho da disciplina (Tema F). O sistema recebe um período, divide o pedido em **144 tarefas** (uma por município do Pará), processa as tarefas em paralelo em instâncias EC2 e devolve a contagem de focos de queimada e um mapa PNG de cada município, além de um resumo consolidado do estado.

O padrão é **serviço de entrada + fila + trabalhadores**:
- uma API (FastAPI atrás de um Application Load Balancer) publica as tarefas numa fila SQS;
- os trabalhadores consomem as tarefas, contam os focos por ponto em polígono e devolvem o resultado por uma fila de eventos;
- os dados ficam no DynamoDB e no S3;
- tudo é criado por CloudFormation, na AWS Academy Learner Lab (`us-east-1`), com uma instância de API e uma de trabalho em cada zona (`us-east-1a` e `us-east-1b`).

O requisito principal é **não perder nem duplicar resultado quando uma instância de trabalho é encerrada no meio do pedido**. Isso foi medido em `docs/medicoes/tabela_falhas.md`.

Fonte dos dados: focos do [Programa Queimadas do INPE](https://dataserver-coids.inpe.br/queimadas/queimadas/focos/csv/) (satélite de referência) e malha municipal do [IBGE](https://servicodados.ibge.gov.br/api/docs/malhas?versao=3).

---

## 1. Pré-requisitos (cada integrante, uma vez)

Ubuntu 24.04 com CPython 3.12 (o código também roda em 3.11) e Node.js 22.12 ou mais novo.

**Ferramentas do sistema:**

```bash
sudo apt update
sudo apt install -y git make jq unzip curl python3-venv python3.12-venv python3-pip
curl "https://awscli.amazonaws.com/awscli-exe-linux-x86_64.zip" -o awscliv2.zip
unzip awscliv2.zip && sudo ./aws/install
aws --version && python3 --version && node -v
```

**Ambiente Python e testes:**

```bash
make venv     # cria .venv com python3.12 e instala as dependências com versão fixa
make test     # roda os testes
```

Se o `make venv` reclamar de `ensurepip`, falta o `python3.12-venv`. Ou use o 3.11 em todos os alvos: `make venv PYTHON=python3.11`.

**Hook contra credenciais no Git** (uma vez, na raiz do repositório):

```bash
ln -sf ../../scripts/verificar_segredos.sh .git/hooks/pre-commit
make verificar-segredos
```

A partir daí, todo `git commit` é bloqueado se o índice tiver uma chave `AKIA…`/`ASIA…`, um nome de credencial da AWS ou um arquivo `.pem`.

**Learner Lab:** siga o guia [`docs/aws/00-learner-lab-e-cli.md`](docs/aws/00-learner-lab-e-cli.md) até `aws sts get-caller-identity` funcionar. A cada sessão, as credenciais mudam: cole o bloco novo em `~/.aws/credentials`.

**Dados:** os focos e a malha são baixados uma vez, para `dados/`, que fica fora do Git:

```bash
make ingestao     # focos de 2003 a 2025 + malha do IBGE (cerca de 25 MB de download)
```

Quem já tem a stack de dados com os dados no S3 pode pular esse passo.

## 2. Implantar tudo do zero

Com o Learner Lab ligado e as credenciais desta sessão:

```bash
make implantar
```

Leva de 5 a 10 minutos e faz, em ordem:
1. Cria a stack de dados `queimadas-dados` (S3, DynamoDB, SQS), se faltar.
2. Envia os dados para o S3, se faltarem.
3. Publica o pacote do código do commit atual. Ele recusa se houver alteração não commitada no código.
4. Detecta o IP da equipe para a porta 22.
5. Cria a stack de aplicação `queimadas-app` (VPC, ALB, 2 Auto Scaling groups).
6. Espera os 2 alvos do ALB ficarem saudáveis.

No fim, imprime a URL do ALB e grava em `.env.local` como `QUEIMADAS_URL`.

```bash
make status      # instâncias por zona, alvos do ALB, filas, DLQs e heartbeats
```

Esperado no `make status`: 4 instâncias (uma API e um trabalhador em cada zona), 2 alvos `healthy`, filas zeradas e 2 heartbeats `VIVA`.

Guia detalhado: [`docs/aws/03-stack-de-aplicacao.md`](docs/aws/03-stack-de-aplicacao.md).

## 3. Enviar um pedido de teste

**Pelo terminal** (cliente com `Idempotency-Key` e retentativas):

```bash
set -a; source .env.local; set +a       # carrega a QUEIMADAS_URL
.venv/bin/python -m cliente.queimadas_cli enviar --inicio 2024-01-01 --fim 2024-12-31
.venv/bin/python -m cliente.queimadas_cli acompanhar <pedido_id>
.venv/bin/python -m cliente.queimadas_cli baixar <pedido_id> --destino resultados/
```

Um pedido de 2024 leva cerca de 24 s com 2 instâncias de trabalho.

**Pelo navegador:** abra a URL do ALB (`grep QUEIMADAS_URL .env.local`) e:
1. clique em **Novo**, escolha o período (o atalho "2024 inteiro" preenche) e envie;
2. acompanhe o progresso por zona e depois o resultado, com mapa, ranking e downloads.

## 4. Teste de falha e medições

```bash
OPERADOR=<nome> make teste-falha            # encerra um trabalhador com o pedido em andamento e prova
make outras-falhas MODO=processo            # kill -9 num processo trabalhador
make outras-falhas MODO=sigterm             # parada com SIGTERM
make outras-falhas MODO=api                 # queda de uma instância da API
make medir-desempenho                       # pedido com 1 e com 2 trabalhadores, 3 vezes cada
make medir-historico                        # atraso da leitura eventual do histórico
```

O `make teste-falha`:
1. envia um pedido de 2020–2024;
2. com 30% concluídos, encerra a instância de trabalho que tem mais tarefas desse pedido;
3. acompanha até `CONCLUIDO` e imprime a prova: 144 resultados, 144 municípios no pedido, DLQ vazia e tarefas reprocessadas.

Cada execução vira uma linha em `docs/medicoes/falha.csv`.

Roteiro ao vivo e o que fazer se algo travar: [`docs/aws/04-teste-de-falha-e-medicoes.md`](docs/aws/04-teste-de-falha-e-medicoes.md). Resultados:
- [`docs/medicoes/desempenho.md`](docs/medicoes/desempenho.md);
- [`docs/medicoes/tabela_falhas.md`](docs/medicoes/tabela_falhas.md).

## 5. Pausar e religar (toda sessão do Learner Lab)

```bash
make pausar      # fim de sessão: remove a stack de aplicação (ALB e EC2); a de dados fica
make religar     # início de sessão: confere credenciais, IP novo, recria a app, URL nova em .env.local
```

O ALB cobra por hora mesmo sem uso: **toda sessão termina com `make pausar`**. A URL do ALB muda a cada `pausar` + `religar`; os scripts gravam a nova em `.env.local`. Checklists de início e fim de sessão: [`docs/aws/README.md`](docs/aws/README.md).

## 6. Remover tudo (depois da apresentação)

```bash
make remover-tudo
```

Pede o nome da stack de dados (`queimadas-dados`) como confirmação. Depois remove a stack de aplicação e esvazia os buckets e remove a stack de dados.

**Apaga todos os dados e resultados.** Como conferir no console que não sobrou nada, e como recriar tudo: [`docs/aws/05-custos-e-remocao.md`](docs/aws/05-custos-e-remocao.md).

## 7. Desenvolvimento local

O que roda no computador, contra a stack de dados real:

```bash
make implantar-dados            # só a stack de dados (S3, DynamoDB, SQS); grava .env.local
make enviar-dados               # focos e malha para o S3
make api                        # API em http://localhost:8000 (serve o front em /)
make eventos                    # consumidor de eventos
NUM_PROCESSOS=2 make trabalhador   # um terminal por "instância"
make front                      # gera frontend/dist, servido pela API
make front-dev                  # front em desenvolvimento, http://localhost:5173
.venv/bin/python scripts/bench_local.py --densidade   # bench de processos × threads
make lint-infra                 # cfn-lint nos templates e shellcheck nos scripts
```

Guias: [`02-servicos-contra-a-aws.md`](docs/aws/02-servicos-contra-a-aws.md) e [`docs/frontend.md`](docs/frontend.md). `make` sem nada lista todos os alvos.

## 8. Onde está cada coisa

| Arquivo | Conteúdo |
| --- | --- |
| [`docs/specs/`](docs/specs/README.md) | O que cada fase entrega e como provar; contratos em `00-contratos.md` |
| [`docs/aws/README.md`](docs/aws/README.md) | Índice dos guias da AWS e rotina de início e fim de sessão |
| [`docs/medicoes/`](docs/medicoes/) | Medições: validação dos dados, bench local, desempenho, falhas, histórico, créditos de CPU |
| [`docs/custos.md`](docs/custos.md) | Estimativa mensal recurso por recurso (Pricing Calculator) e gasto real no Learner Lab |
| [`docs/decisoes.md`](docs/decisoes.md) | Decisões tomadas, alternativas descartadas e revisão de segurança |
| [`docs/frontend.md`](docs/frontend.md) | Front-end: telas, rotas, arquitetura, acessibilidade |
| [`docs/PLANO.md`](docs/PLANO.md) | Plano de implementação: arquitetura, fases, prompts e commits |
| [`CLAUDE.md`](CLAUDE.md) | Regras do projeto para o Claude Code |

```
comum/                  configuração por variável de ambiente, clientes boto3 com prazo, ids
servico_entrada/        API FastAPI + consumidor de eventos (dono da tabela "pedidos")
servico_processamento/  supervisor + processos trabalhadores (dono de "resultados" e "trabalhadores")
cliente/                CLI com Idempotency-Key e retentativas
frontend/               React + TypeScript + Leaflet, servido pela API
ingestao/               INPE + IBGE → Parquet/GeoJSON → S3
infra/                  CloudFormation (dados.yaml, app.yaml) e user data das instâncias
scripts/                implantar, religar, pausar, status, teste de falha, medições, segredos
tests/                  testes automatizados (pytest)
docs/                   plano, specs, guias, decisões, medições, custos
```

## Regras rápidas

- **Nenhuma credencial no repositório.** Na AWS, os serviços usam só o papel `LabRole` (perfil `LabInstanceProfile`). A revisão de segurança está em `docs/decisoes.md` (D-7.1).
- **Nenhum recurso AWS criado à mão:** só pelos scripts de `infra/` e `scripts/`.
- **Branches:** uma por fase, com merge na `main` por pull request revisado por outro integrante.
