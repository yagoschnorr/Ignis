# Atalhos do projeto. Rode "make" sem nada para ver a lista.
#
# O venv usa python3.12 (padrão do Ubuntu 24.04). Para testar com o 3.11
# (plano B da AMI): make venv PYTHON=python3.11

PYTHON ?= python3.12
VENV := .venv
PY := $(VENV)/bin/python
REQUISITOS := requirements-dev.txt servico_entrada/requirements.txt \
	servico_processamento/requirements.txt cliente/requirements.txt \
	ingestao/requirements.txt

# Ingestão (Fase 1): todos os anos (2003 a 2025) ou só alguns: make ingestao ANOS="2023 2024"
ANOS ?= $(shell seq 2003 2025)

.PHONY: ajuda venv test verificar-segredos ingestao implantar-dados remover-dados enviar-dados \
	teste-fumaca api eventos trabalhador teste-integracao malha-web front front-dev \
	implantar religar pausar remover-tudo status lint-infra \
	teste-falha outras-falhas medir-desempenho medir-historico

ajuda:
	@echo "Alvos disponíveis:"
	@echo "  make venv               cria .venv e instala as dependências"
	@echo "  make test               roda os testes (cria o .venv se faltar)"
	@echo "  make verificar-segredos procura credenciais nos arquivos versionados"
	@echo "  make ingestao           baixa focos (2003-2025) e malha; gera Parquets, GeoJSON e relatórios"
	@echo "  make malha-web          gera a malha simplificada do front (frontend/public/dados/)"
	@echo "  make implantar-dados    cria ou atualiza só a stack de dados (S3, DynamoDB, SQS) e grava .env.local"
	@echo "  make enviar-dados       envia focos, malha e manifesto para s3://<bucket>/dados/"
	@echo "  make teste-fumaca       cria e encerra uma t3.micro para testar o Learner Lab"
	@echo "  make api                sobe a API local (porta 8000) contra a stack de dados; serve o front em /"
	@echo "  make front              gera o build do front-end (frontend/dist), servido pela API em /"
	@echo "  make front-dev          front-end em desenvolvimento (http://localhost:5173, com make api ligado)"
	@echo "  make eventos            sobe o consumidor de eventos do serviço de entrada"
	@echo "  make trabalhador        sobe um supervisor com NUM_PROCESSOS consumidores (simula 1 instância)"
	@echo "  make teste-integracao   kill -9 num trabalhador no meio da tarefa, contra a AWS (CA-4.7)"
	@echo "  make remover-dados      esvazia os buckets e apaga a stack de dados (pede confirmação)"
	@echo "  make implantar          tudo do zero: dados (se faltar), artefato e stack de aplicação (ALB + EC2)"
	@echo "  make religar            início de sessão: confere credenciais, IP novo, recria a app, URL nova"
	@echo "  make pausar             fim de sessão: remove só a stack de aplicação (a de dados fica)"
	@echo "  make status             instâncias por zona, alvos do ALB, filas, DLQs e heartbeats"
	@echo "  make remover-tudo       remove aplicação e dados (pede confirmação; Fase 7)"
	@echo "  make lint-infra         cfn-lint nos templates e shellcheck nos scripts"
	@echo "  make teste-falha        encerra um trabalhador com o pedido em andamento e prova (Fase 6)"
	@echo "  make outras-falhas MODO=processo|sigterm|api   outras falhas medidas (Fase 6)"
	@echo "  make medir-desempenho   pedido com 1 e com 2 trabalhadores, 3 vezes cada (Fase 6)"
	@echo "  make medir-historico    atraso da leitura eventual do histórico (Fase 6)"

venv: $(VENV)/.instalado

# O arquivo .instalado marca quando o pip rodou. Se algum requirements.txt
# mudar, o make percebe que ele ficou mais novo e reinstala.
$(VENV)/.instalado: $(REQUISITOS)
	$(PYTHON) -m venv $(VENV)
	$(PY) -m pip install --upgrade pip
	$(PY) -m pip install -r requirements-dev.txt
	touch $(VENV)/.instalado

test: venv
	$(PY) -m pytest

verificar-segredos:
	bash scripts/verificar_segredos.sh

# Para cada ano: baixa (zip do Pará ou, se não existir, o do Brasil) e prepara.
# "|| exit 1" faz o make parar no primeiro ano que falhar.
ingestao: venv
	$(PY) -m ingestao.baixar_malha
	for ano in $(ANOS); do \
		$(PY) -m ingestao.baixar_focos --ano $$ano && \
		$(PY) -m ingestao.preparar --ano $$ano || exit 1; \
	done
	$(PY) -m ingestao.resumir_anos

# Fase 4B.2: malha simplificada para o mapa do front-end (< 1 MB, versionada).
malha-web: venv
	$(PY) -m ingestao.malha_web

# ---- Fase 3: stack de dados (guia: docs/aws/01-stack-de-dados.md) ----
# Os alvos que usam a AWS leem os nomes dos recursos de .env.local, que o
# implantar grava. "set -a" exporta cada variável lida para o Python.
CARREGAR_ENV := set -a && . ./.env.local && set +a

implantar-dados:
	bash scripts/implantar_dados.sh

remover-dados:
	bash scripts/remover_dados.sh

enviar-dados: venv
	$(CARREGAR_ENV) && $(PY) -m ingestao.enviar_para_s3

teste-fumaca:
	bash scripts/teste_fumaca_learner_lab.sh

# --no-access-log: a própria API escreve uma linha JSON por requisição (RF-3.8).
api: venv
	$(CARREGAR_ENV) && $(PY) -m uvicorn servico_entrada.app:app --host 127.0.0.1 --port 8000 --no-access-log

# ---- Fase 4B: front-end (guia: docs/frontend.md) ----
# npm ci instala as versões exatas do package-lock.json. O build vai para
# frontend/dist, que a API serve em / (C-6.9).
front:
	cd frontend && npm ci && npm run build

front-dev:
	cd frontend && npm run dev

# ---- Fase 4: serviços locais contra a AWS (guia: docs/aws/02-servicos-contra-a-aws.md) ----
eventos: venv
	$(CARREGAR_ENV) && $(PY) -m servico_entrada.consumidor_eventos

# Um terminal por "instância". Ex.: NUM_PROCESSOS=2 make trabalhador
trabalhador: venv
	$(CARREGAR_ENV) && $(PY) -m servico_processamento.main

teste-integracao: venv
	$(CARREGAR_ENV) && $(PY) -m pytest -m aws tests/integracao -s

# ---- Fase 5: stack de aplicação e rotina de sessão (guias: docs/aws/00 e 03) ----
# CREDITOS_CPU: modo de crédito das T3. unlimited por padrão (D-6.1): instância nova
# nasce sem crédito, e em standard a CPU cai para 20% logo depois do religar.
# Para voltar ao padrão do app.yaml: make religar CREDITOS_CPU=standard
CREDITOS_CPU ?= unlimited
implantar:
	CREDITOS_CPU=$(CREDITOS_CPU) bash scripts/implantar.sh

religar:
	CREDITOS_CPU=$(CREDITOS_CPU) bash scripts/religar.sh

pausar:
	bash scripts/pausar.sh

status:
	bash scripts/status.sh

remover-tudo:
	bash scripts/remover_tudo.sh

# cfn-lint e shellcheck vêm do requirements-dev.txt (versões fixas, sem apt).
# shellcheck:
#   -x          também lê o scripts/aws_comum.sh que os scripts carregam;
#   -s bash     trata como bash o aws_comum.sh, que não tem shebang (só é carregado);
#   -S warning  falha em aviso e erro; sugestões de estilo e informativas não reprovam.
lint-infra: venv
	$(VENV)/bin/cfn-lint infra/cloudformation/*.yaml
	$(VENV)/bin/shellcheck -x -s bash -S warning scripts/*.sh infra/user-data/*.sh

# ---- Fase 6: teste de falha e medições (guia: docs/aws/04-teste-de-falha-e-medicoes.md) ----
# Período: INICIO e FIM (padrão: 2020 a 2024 nos testes de falha, 2024 no desempenho).
# Ex.: OPERADOR=<nome> make teste-falha    INICIO=2020-01-01 FIM=2024-12-31 make medir-desempenho
teste-falha:
	bash scripts/teste_falha.sh

outras-falhas:
	bash scripts/teste_outras_falhas.sh $(MODO)

medir-desempenho:
	bash scripts/medir_desempenho.sh

medir-historico:
	bash scripts/medir_historico.sh
