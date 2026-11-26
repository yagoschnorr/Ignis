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

.PHONY: ajuda venv test verificar-segredos ingestao implantar religar pausar remover-tudo

ajuda:
	@echo "Alvos disponíveis:"
	@echo "  make venv               cria .venv e instala as dependências"
	@echo "  make test               roda os testes (cria o .venv se faltar)"
	@echo "  make verificar-segredos procura credenciais nos arquivos versionados"
	@echo "  make ingestao           baixa focos (2003-2025) e malha; gera Parquets, GeoJSON e relatórios"
	@echo "  make implantar | religar | pausar | remover-tudo   (TODO: Fase 3 e 5)"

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

implantar:
	@echo "TODO (Fase 3): implantar a stack de dados por script." && exit 1

religar:
	@echo "TODO (Fase 5): conferir credenciais, detectar o IP e recriar a stack de aplicação." && exit 1

pausar:
	@echo "TODO (Fase 5): remover a stack de aplicação e manter a de dados." && exit 1

remover-tudo:
	@echo "TODO (Fase 7): remover as duas stacks e esvaziar os buckets." && exit 1
