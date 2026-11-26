"""Configuração do sistema, lida só de variáveis de ambiente (contrato C-7).

Nenhuma variável contém credencial: na AWS o acesso vem do papel LabRole
(perfil LabInstanceProfile) e, no computador da equipe, de ~/.aws/credentials.

Uso:
    from comum.config import carregar
    config = carregar()
    print(config.tabela_pedidos)

AMBIENTE=local (padrão) usa padrões de desenvolvimento.
AMBIENTE=aws exige as variáveis que vêm das saídas das stacks e falha com
uma mensagem clara se alguma estiver faltando.
"""

import os
import socket
from dataclasses import dataclass

# Variáveis que não têm padrão razoável fora do computador da equipe.
# Com AMBIENTE=aws, todas precisam estar definidas (em /etc/queimadas.env).
OBRIGATORIAS_NA_AWS = [
    "TABELA_PEDIDOS",
    "TABELA_RESULTADOS",
    "TABELA_TRABALHADORES",
    "FILA_TAREFAS_URL",
    "FILA_EVENTOS_URL",
    "BUCKET_PROCESSAMENTO",
    "BUCKET_ARTEFATOS",
    "INSTANCIA_ID",
    "AZ",
]


class ErroDeConfiguracao(Exception):
    """Falta uma variável obrigatória ou uma variável tem valor inválido."""


@dataclass(frozen=True)  # frozen: ninguém altera a configuração depois de carregada
class Config:
    ambiente: str
    regiao: str
    tabela_pedidos: str
    tabela_resultados: str
    tabela_trabalhadores: str
    fila_tarefas_url: str
    fila_eventos_url: str
    bucket_processamento: str
    bucket_artefatos: str
    anos_disponiveis: tuple[int, ...]
    num_processos: int
    visibilidade_s: int
    renovacao_s: int
    heartbeat_s: int
    cache_mapa_publico_s: int
    link_expira_s: int
    dpi_mapa: int
    camada_densidade: bool
    timeout_conexao_s: float
    timeout_leitura_s: float
    max_tentativas: int
    instancia_id: str
    az: str


def _inteiro(env, nome, padrao):
    valor = env.get(nome, str(padrao))
    try:
        return int(valor)
    except ValueError:
        raise ErroDeConfiguracao(f"{nome} precisa ser um número inteiro, veio {valor!r}")


def _decimal(env, nome, padrao):
    valor = env.get(nome, str(padrao))
    try:
        return float(valor)
    except ValueError:
        raise ErroDeConfiguracao(f"{nome} precisa ser um número, veio {valor!r}")


def carregar(env=None):
    """Lê as variáveis de ambiente e devolve um Config.

    `env` existe só para os testes passarem um dicionário; no sistema,
    fica vazio e a função lê os.environ.
    """
    if env is None:
        env = os.environ

    ambiente = env.get("AMBIENTE", "local")
    if ambiente not in ("local", "aws"):
        raise ErroDeConfiguracao(f"AMBIENTE precisa ser 'local' ou 'aws', veio {ambiente!r}")

    if ambiente == "aws":
        faltando = [nome for nome in OBRIGATORIAS_NA_AWS if not env.get(nome)]
        if faltando:
            raise ErroDeConfiguracao(
                "Com AMBIENTE=aws, defina em /etc/queimadas.env: " + ", ".join(faltando)
            )

    # Padrão: a série carregada na Fase 1, 2003 a 2025 (decisão D-1.2).
    anos_texto = env.get("ANOS_DISPONIVEIS", ",".join(str(ano) for ano in range(2003, 2026)))
    try:
        anos = tuple(int(ano) for ano in anos_texto.split(",") if ano.strip())
    except ValueError:
        raise ErroDeConfiguracao(
            f"ANOS_DISPONIVEIS precisa ser uma lista como '2023,2024', veio {anos_texto!r}"
        )

    # Fora da AWS: instancia_id = "local-<hostname>-<pid>" (C-3). O supervisor
    # da Fase 4 deve exportar INSTANCIA_ID antes de criar os processos, para
    # que todos os processos da mesma máquina usem o mesmo valor.
    instancia_local = f"local-{socket.gethostname()}-{os.getpid()}"

    return Config(
        ambiente=ambiente,
        regiao=env.get("AWS_REGION", "us-east-1"),
        # Padrões locais: nomes das tabelas do contrato C-3. Filas e buckets
        # não têm padrão: vêm das saídas da stack de dados (.env.local).
        tabela_pedidos=env.get("TABELA_PEDIDOS", "pedidos"),
        tabela_resultados=env.get("TABELA_RESULTADOS", "resultados"),
        tabela_trabalhadores=env.get("TABELA_TRABALHADORES", "trabalhadores"),
        fila_tarefas_url=env.get("FILA_TAREFAS_URL", ""),
        fila_eventos_url=env.get("FILA_EVENTOS_URL", ""),
        bucket_processamento=env.get("BUCKET_PROCESSAMENTO", ""),
        bucket_artefatos=env.get("BUCKET_ARTEFATOS", ""),
        anos_disponiveis=anos,
        num_processos=_inteiro(env, "NUM_PROCESSOS", os.cpu_count() or 1),
        visibilidade_s=_inteiro(env, "VISIBILIDADE_S", 30),
        renovacao_s=_inteiro(env, "RENOVACAO_S", 10),
        heartbeat_s=_inteiro(env, "HEARTBEAT_S", 10),
        cache_mapa_publico_s=_inteiro(env, "CACHE_MAPA_PUBLICO_S", 60),
        link_expira_s=_inteiro(env, "LINK_EXPIRA_S", 900),
        dpi_mapa=_inteiro(env, "DPI_MAPA", 150),
        # Ligada por padrão: é o trabalho real que leva o pedido a 30 s (decisão D-2.7).
        camada_densidade=env.get("CAMADA_DENSIDADE", "1") == "1",
        timeout_conexao_s=_decimal(env, "TIMEOUT_CONEXAO_S", 2),
        timeout_leitura_s=_decimal(env, "TIMEOUT_LEITURA_S", 5),
        max_tentativas=_inteiro(env, "MAX_TENTATIVAS", 4),
        instancia_id=env.get("INSTANCIA_ID", instancia_local),
        az=env.get("AZ", "local"),
    )
