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

.PHONY: ajuda venv test verificar-segredos ingestao implantar remover-dados enviar-dados \
	teste-fumaca api eventos trabalhador teste-integracao malha-web front front-dev \
	religar pausar remover-tudo

ajuda:
	@echo "Alvos disponíveis:"
	@echo "  make venv               cria .venv e instala as dependências"
	@echo "  make test               roda os testes (cria o .venv se faltar)"
	@echo "  make verificar-segredos procura credenciais nos arquivos versionados"
	@echo "  make ingestao           baixa focos (2003-2025) e malha; gera Parquets, GeoJSON e relatórios"
	@echo "  make malha-web          gera a malha simplificada do front (frontend/public/dados/)"
	@echo "  make implantar          cria ou atualiza a stack de dados (S3, DynamoDB, SQS) e grava .env.local"
	@echo "  make enviar-dados       envia focos, malha e manifesto para s3://<bucket>/dados/"
	@echo "  make teste-fumaca       cria e encerra uma t3.micro para testar o Learner Lab"
	@echo "  make api                sobe a API local (porta 8000) contra a stack de dados; serve o front em /"
	@echo "  make front              gera o build do front-end (frontend/dist), servido pela API em /"
	@echo "  make front-dev          front-end em desenvolvimento (http://localhost:5173, com make api ligado)"
	@echo "  make eventos            sobe o consumidor de eventos do serviço de entrada"
	@echo "  make trabalhador        sobe um supervisor com NUM_PROCESSOS consumidores (simula 1 instância)"
	@echo "  make teste-integracao   kill -9 num trabalhador no meio da tarefa, contra a AWS (CA-4.7)"
	@echo "  make remover-dados      esvazia os buckets e apaga a stack de dados (pede confirmação)"
	@echo "  make religar | pausar | remover-tudo   (TODO: Fase 5 e 7)"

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

implantar:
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

religar:
	@echo "TODO (Fase 5): conferir credenciais, detectar o IP e recriar a stack de aplicação." && exit 1

pausar:
	@echo "TODO (Fase 5): remover a stack de aplicação e manter a de dados." && exit 1

remover-tudo:
	@echo "TODO (Fase 7): remover as duas stacks e esvaziar os buckets." && exit 1
