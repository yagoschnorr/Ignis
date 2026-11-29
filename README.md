# Ignis — focos de queimada no Pará

Trabalho da disciplina (Tema F). O sistema recebe um período, divide o pedido em **144 tarefas** (uma por município do Pará), processa as tarefas em paralelo em instâncias EC2 e devolve a contagem de focos de queimada e um mapa PNG de cada município, além de um resumo consolidado do estado.

O padrão é **serviço de entrada + fila + trabalhadores**: uma API (FastAPI atrás de um Application Load Balancer) publica as tarefas numa fila SQS; os trabalhadores consomem, contam os focos por ponto em polígono e devolvem o resultado por uma fila de eventos. Os dados ficam no DynamoDB e no S3, e tudo é criado por CloudFormation, na AWS Academy Learner Lab (`us-east-1`). O requisito principal é não perder nem duplicar resultado quando uma instância de trabalho é encerrada no meio do pedido.

Fonte dos dados: focos do [Programa Queimadas do INPE](https://dataserver-coids.inpe.br/queimadas/queimadas/focos/csv/) (satélite de referência) e malha municipal do [IBGE](https://servicodados.ibge.gov.br/api/docs/malhas?versao=3).

> **Estado atual: Fase 4B concluída.**
> - Stack de dados na AWS (S3, DynamoDB, SQS) criada por script.
> - API de pedidos idempotente, trabalhadores com processos em paralelo, eventos e consolidação, testados contra a AWS (inclusive com `kill -9` num trabalhador).
> - Front-end em React servido pela própria API.
>
> A Fase 5 (EC2, Auto Scaling e ALB) ainda não foi feita: por enquanto, a API e os trabalhadores rodam no computador da equipe.

## Dados (Fase 1)

```bash
make ingestao                  # focos de 2003 a 2025 + malha do IBGE (cerca de 25 MB de download)
make ingestao ANOS="2024"      # só alguns anos
```

Os arquivos baixados e gerados ficam em `dados/` (fora do Git). Relatórios em `docs/medicoes/`: `validacao_dados_<ano>.md` (um por ano), `focos_por_ano.md` (resumo da série) e `fontes_inpe_2024.md` (comparação das fontes do INPE, gerada por `.venv/bin/python -m ingestao.comparar_fontes --ano 2024`).

## Processamento local (Fase 2)

```bash
.venv/bin/python scripts/mapas_exemplo.py              # 3 mapas de exemplo em dados/mapas_exemplo/
.venv/bin/python scripts/bench_local.py                # 144 municípios em sequência e com 1, 2 e 4 processos
.venv/bin/python scripts/bench_local.py --densidade    # o mesmo, com a camada de densidade
```

Resultados em `docs/medicoes/bench_local.md` (e `bench_local_densidade.md`). A explicação de por que usamos processos e não threads está em `docs/decisoes.md` (D-2.1).

## Stack de dados e serviços contra a AWS (Fases 3 e 4)

Com o Learner Lab ligado e `~/.aws/credentials` atualizado:

```bash
make implantar-dados  # cria ou atualiza só a stack de dados e grava .env.local (só nomes)
make enviar-dados     # focos e malha para o S3
make api              # API em http://localhost:8000
make eventos          # consumidor de eventos
NUM_PROCESSOS=2 make trabalhador   # um terminal por "instância"
```

Guias: [`docs/aws/01-stack-de-dados.md`](docs/aws/01-stack-de-dados.md) e [`docs/aws/02-servicos-contra-a-aws.md`](docs/aws/02-servicos-contra-a-aws.md).

## Front-end (Fase 4B)

```bash
make front            # gera frontend/dist; a API serve em http://localhost:8000/
make front-dev        # desenvolvimento em http://localhost:5173 (com make api ligado)
```

Telas, rotas, endpoints, arquitetura e diferenças em relação ao design: [`docs/frontend.md`](docs/frontend.md).

## Na AWS: EC2, ALB e Auto Scaling (Fase 5)

```bash
make implantar        # tudo do zero: dados (se faltar), pacote do commit atual e stack de aplicação
make status           # instâncias por zona, alvos do ALB, filas, DLQs e heartbeats
make pausar           # fim de sessão: remove ALB e EC2; a stack de dados fica
make religar          # início de sessão: IP novo, recria ALB e EC2, grava a URL nova em .env.local
make lint-infra       # cfn-lint nos templates e shellcheck nos scripts
make teste-falha      # Fase 6: encerra um trabalhador com o pedido em andamento e prova
make medir-desempenho # Fase 6: pedido com 1 e com 2 trabalhadores, 3 vezes cada
```

A URL do ALB muda a cada `pausar` + `religar` e fica em `.env.local` (`QUEIMADAS_URL`). Rotina de sessão: [`docs/aws/00-learner-lab-e-cli.md`](docs/aws/00-learner-lab-e-cli.md) (checklists); stack de aplicação: [`docs/aws/03-stack-de-aplicacao.md`](docs/aws/03-stack-de-aplicacao.md); gasto de uma sessão: [`docs/custos.md`](docs/custos.md).

## Documentação

| Arquivo | Conteúdo |
| --- | --- |
| [`docs/PLANO.md`](docs/PLANO.md) | Plano de implementação: arquitetura, fases, prompts e commits |
| [`docs/specs/`](docs/specs/README.md) | O que cada fase entrega e como provar; contratos em `00-contratos.md` |
| [`docs/aws/00-learner-lab-e-cli.md`](docs/aws/00-learner-lab-e-cli.md) | Guia passo a passo: Learner Lab, credenciais, AWS CLI, chave SSH |
| [`docs/aws/01-stack-de-dados.md`](docs/aws/01-stack-de-dados.md) | Stack de dados: implantar, conferir no console, remover |
| [`docs/aws/02-servicos-contra-a-aws.md`](docs/aws/02-servicos-contra-a-aws.md) | API, eventos e trabalhadores locais contra a AWS; `kill -9`; DLQ |
| [`docs/aws/03-stack-de-aplicacao.md`](docs/aws/03-stack-de-aplicacao.md) | Stack de aplicação: VPC, ALB, Auto Scaling, user data, Session Manager, logs |
| [`docs/aws/04-teste-de-falha-e-medicoes.md`](docs/aws/04-teste-de-falha-e-medicoes.md) | Medições (1 × 2 instâncias, histórico) e roteiro do teste de falha ao vivo |
| [`docs/medicoes/tabela_falhas.md`](docs/medicoes/tabela_falhas.md) | O que falha, o que o usuário percebe, o que a arquitetura faz, tempo medido |
| [`docs/custos.md`](docs/custos.md) | Gasto de uma sessão de trabalho (rascunho para a Fase 7) |
| [`docs/frontend.md`](docs/frontend.md) | Front-end: como rodar, telas e endpoints, arquitetura, acessibilidade, diferenças do design |
| [`docs/decisoes.md`](docs/decisoes.md) | Decisões tomadas e alternativas descartadas |
| [`CLAUDE.md`](CLAUDE.md) | Regras do projeto para o Claude Code |

## Estrutura

```
comum/                  configuração por variável de ambiente, clientes boto3 com prazo, ids
servico_entrada/        API FastAPI + consumidor de eventos (dono da tabela "pedidos")
servico_processamento/  supervisor + processos trabalhadores (dono de "resultados")
cliente/                CLI com Idempotency-Key e retentativas
frontend/               React + TypeScript + Leaflet (Fase 4B)
ingestao/               INPE + IBGE → Parquet/GeoJSON → S3
infra/                  CloudFormation e user data
scripts/                implantar, religar, pausar, verificar segredos...
tests/                  testes automatizados (pytest)
docs/                   plano, specs, guias, decisões, medições
```

## Preparação do ambiente (cada integrante)

Ubuntu 24.04 com CPython 3.12 (o código também roda em 3.11).

**1. Ferramentas do sistema**

```bash
sudo apt update
sudo apt install -y git make jq unzip curl python3-venv python3-pip
curl "https://awscli.amazonaws.com/awscli-exe-linux-x86_64.zip" -o awscliv2.zip
unzip awscliv2.zip && sudo ./aws/install
aws --version && python3 --version
```

**2. Ambiente Python e testes**

```bash
make venv     # cria .venv com python3.12 e instala as dependências fixas
make test     # roda os testes
```

**Front-end:** Node.js 22.12 ou mais novo (`node -v`). Os testes do front rodam com `cd frontend && npm ci && npm run test`.

Se o seu `python3` não for o 3.12, ou se o `make venv` reclamar de `ensurepip`, instale o pacote do venv da versão (`sudo apt install python3.12-venv`) ou use o 3.11: `make test PYTHON=python3.11`.

**3. Hook contra credenciais no Git** (uma vez, na raiz do repositório)

```bash
ln -sf ../../scripts/verificar_segredos.sh .git/hooks/pre-commit
make verificar-segredos
```

A partir daí, todo `git commit` é bloqueado se o índice tiver uma chave `AKIA…`/`ASIA…`, um nome de credencial da AWS ou um arquivo `.pem`.

**4. Acesso ao Learner Lab**

Siga o guia [`docs/aws/00-learner-lab-e-cli.md`](docs/aws/00-learner-lab-e-cli.md) até `aws sts get-caller-identity` funcionar.

## Regras rápidas

- Nenhuma credencial no repositório. Na AWS, os serviços usam o papel `LabRole` (perfil `LabInstanceProfile`).
- Nenhum recurso AWS criado à mão: só pelos scripts de `infra/` e `scripts/`.
- Uma branch por fase e merge na `main` por pull request revisado por outro integrante.
