"""Supervisor do serviço de processamento (RF-4.1).

Rodar localmente contra a stack de dados (Fase 4):
    set -a; source .env.local; set +a
    python -m servico_processamento.main          (ou: make trabalhador)

O supervisor não processa nada. Ele:
- cria NUM_PROCESSOS consumidores (processos, não threads: o GIL do CPython
  impede ganho com threads em trabalho de CPU; D-2.1), com o método `spawn`;
- confere a cada segundo se algum morreu e cria outro no lugar (em até 5 s);
- mantém o heartbeat da instância na tabela trabalhadores;
- no SIGTERM (systemd) ou Ctrl+C: avisa os consumidores para pararem de
  receber, espera até 60 s cada um terminar a tarefa atual e sai.
"""

import multiprocessing
import os
import signal
import sys
import threading
import time

from comum import config, logs
from servico_processamento import consumidor, heartbeat

PRAZO_PARA_TERMINAR_S = 60     # RF-4.1; o systemd espera 70 s (TimeoutStopSec, RF-5.3)
INTERVALO_MINIMO_REINICIO_S = 5   # evita recriar sem parar um processo que morre ao iniciar

OBRIGATORIAS = (
    ("FILA_TAREFAS_URL", "fila_tarefas_url"),
    ("FILA_EVENTOS_URL", "fila_eventos_url"),
    ("BUCKET_PROCESSAMENTO", "bucket_processamento"),
)


def main():
    cfg = config.carregar()
    faltando = [nome for nome, campo in OBRIGATORIAS if not getattr(cfg, campo)]
    if faltando:
        print(f"ERRO: faltam {', '.join(faltando)}. Rode 'set -a; source .env.local; set +a'.",
              file=sys.stderr)
        return 1

    # D-0.3: com spawn, cada filho recarrega a configuração. Exportamos o
    # instancia_id do supervisor para todos os filhos usarem o mesmo valor.
    os.environ["INSTANCIA_ID"] = cfg.instancia_id
    os.environ["AZ"] = cfg.az

    contexto = multiprocessing.get_context("spawn")
    parar = contexto.Event()      # visto por todos os processos
    avisos = contexto.Queue()     # consumidores -> heartbeat: tarefa começou / terminou
    processos = {}                # vaga (0..N-1) -> Process
    iniciados_em = {}             # vaga -> instante (time.monotonic) do último início
    trava = threading.Lock()      # o heartbeat lê `processos` de outra thread

    def iniciar(vaga):
        processo = contexto.Process(target=consumidor.executar, args=(parar, avisos),
                                    name=f"consumidor-{vaga}")
        processo.start()
        processos[vaga] = processo
        iniciados_em[vaga] = time.monotonic()
        logs.registrar("consumidor_criado", vaga=vaga, pid=processo.pid, instancia_id=cfg.instancia_id)

    def pids_vivos():
        with trava:
            return {p.pid for p in processos.values() if p.is_alive()}

    # O tratador de sinal só ANOTA o pedido. Chamar parar.set() aqui dentro pode
    # travar o processo: o sinal chega enquanto o próprio supervisor está esperando
    # no mesmo Event do multiprocessing, e o set() fica esperando por ele mesmo.
    sinal_recebido = []

    def pedir_parada(numero, _quadro):
        sinal_recebido.append(numero)

    signal.signal(signal.SIGTERM, pedir_parada)
    signal.signal(signal.SIGINT, pedir_parada)

    logs.registrar("supervisor_iniciado", instancia_id=cfg.instancia_id, az=cfg.az,
                   processos=cfg.num_processos, pid=os.getpid())
    with trava:
        for vaga in range(cfg.num_processos):
            iniciar(vaga)
    parar_heartbeat = heartbeat.iniciar(cfg, avisos, pids_vivos)

    # Vigia: a cada segundo, recria o consumidor que morreu (ex.: kill -9).
    while not sinal_recebido:
        time.sleep(1)
        with trava:
            for vaga, processo in list(processos.items()):
                recente = time.monotonic() - iniciados_em[vaga] < INTERVALO_MINIMO_REINICIO_S
                if not processo.is_alive() and not recente and not sinal_recebido:
                    logs.registrar("consumidor_morreu", nivel="warning", vaga=vaga, pid=processo.pid,
                                   codigo_saida=processo.exitcode, instancia_id=cfg.instancia_id)
                    iniciar(vaga)

    # Desligamento: avisa os consumidores, que terminam a tarefa atual e saem.
    logs.registrar("parada_pedida", sinal=signal.Signals(sinal_recebido[0]).name,
                   instancia_id=cfg.instancia_id)
    parar.set()
    limite = time.monotonic() + PRAZO_PARA_TERMINAR_S
    for processo in processos.values():
        processo.join(timeout=max(0, limite - time.monotonic()))
    for processo in processos.values():
        if processo.is_alive():
            logs.registrar("consumidor_forcado", nivel="warning", pid=processo.pid)
            processo.terminate()   # a mensagem dele volta para a fila depois de 30 s
    parar_heartbeat()
    logs.registrar("supervisor_encerrado", instancia_id=cfg.instancia_id)
    return 0


if __name__ == "__main__":
    sys.exit(main())
