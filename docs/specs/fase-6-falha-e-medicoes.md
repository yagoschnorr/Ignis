# Spec — Fase 6: teste de falha e medições

> Depende de: Fase 5 · Plano: `docs/PLANO.md`, Fase 6 · Lauda: seção 6 (teste de falha) e R2, R5

## 1. Objetivo

Provar ao vivo, e medir, que uma instância de trabalho encerrada com o pedido em andamento não causa perda nem duplicação, e medir o tempo da carga mínima com 1 e com 2 instâncias.

## 2. Escopo

- **Dentro:** `teste_falha.sh`, `medir_desempenho.sh`, calibração da duração, outras falhas (processo, instância da API), tabela de falhas, guia do roteiro ao vivo.
- **Fora:** mudanças de arquitetura. Se um teste reprovar, a correção volta para a spec da fase correspondente.

## 3. Requisitos funcionais

- **RF-6.1** `scripts/teste_falha.sh`:
  1. envia um pedido do período da demonstração (D-2.7; padrão 2020–2024, D-6.2) com chave nova e acompanha até pelo menos 30% de progresso;
  2. escolhe, pelos heartbeats com menos de 30 s, uma instância de trabalho com tarefa em andamento e imprime qual e em que zona;
  3. registra T0 (UTC, milissegundos) e chama `aws autoscaling terminate-instance-in-auto-scaling-group --no-should-decrement-desired-capacity`;
  4. acompanha até `CONCLUIDO` (T1) e imprime `T1 − T0`;
  5. imprime a prova: 144 itens em `resultados`, 144 códigos em `municipios_concluidos`, DLQs vazias, e quantos itens têm `receive_count > 1` e em que instância terminaram;
  6. acrescenta uma linha em `docs/medicoes/falha.csv` com `data,pedido_id,periodo,instancia_encerrada,az,progresso_em_t0,t0,t1,recuperacao_s,reprocessadas,itens,codigos,dlq,operador` (D-6.3).
- **RF-6.2** `scripts/medir_desempenho.sh`: ajusta o ASG de trabalhadores para 1 e depois 2 instâncias (espera os heartbeats confirmarem a quantidade), roda 3 vezes a carga mínima em cada configuração (mais 1 pedido de aquecimento que não conta, D-6.5) e grava `docs/medicoes/desempenho.csv` (`data,periodo,instancias,execucao,pedido_id,segundos`) e o resumo com média, desvio-padrão e aceleração em `docs/medicoes/desempenho.md`. O período é parâmetro (`INICIO`, `FIM`): 2024 para o R2 e o período da demonstração para o CA-6.1. Volta o ASG para 2 em qualquer saída.
- **RF-6.3 Calibração.** Se a média com 2 instâncias ficar abaixo de 30 s, aumentar trabalho real (DPI, densidade ou todos os satélites), nunca `sleep`, medir de novo e registrar em `docs/decisoes.md`.
- **RF-6.4 Créditos de CPU.** Antes de cada série de medições, registrar o `CPUCreditBalance` (CloudWatch) de cada trabalhador. Se algum estiver perto de zero em modo `standard`, a medição não vale: decidir entre esperar, usar `CreditosCpu=unlimited` (e somar o custo em `docs/custos.md`) ou outro tipo de instância, e registrar.
- **RF-6.5 Outras falhas**, cada uma medida e registrada por `scripts/teste_outras_falhas.sh processo|sigterm|api` em `docs/medicoes/outras_falhas.csv` (D-6.4): `kill -9` num processo trabalhador (o supervisor o reinicia e a tarefa volta pela fila); instância da API encerrada (o ALB a tira do target group, o cliente repete e o pedido segue); `SIGTERM` no trabalhador (termina a tarefa atual e sai).
- **RF-6.6** `docs/medicoes/tabela_falhas.md`: o que falha, o que o usuário percebe, o que a arquitetura faz com o pedido, tempo medido (média de pelo menos 3 execuções no caso da instância de trabalho).
- **RF-6.7** `docs/aws/04-teste-de-falha-e-medicoes.md`: roteiro do teste ao vivo (abas do console abertas antes, comandos na ordem, o que falar, como ler a saída) e o que fazer se algo travar, sem trocar por gravação.

## 4. Requisitos não funcionais

- **RNF-6.1** O teste encerra a instância **com o pedido em andamento**, nunca antes do pedido (lauda, seção 7).
- **RNF-6.2** Cada integrante roda o teste de falha pelo menos uma vez.
- **RNF-6.3** Medição do atraso da leitura eventual do histórico: enviar um pedido e consultar `GET /relatorios` até ele aparecer, 10 vezes; registrar o maior atraso (alimenta C-9).

## 5. Artefatos

`scripts/{teste_falha,teste_outras_falhas,medir_desempenho,medir_historico,medicoes_comum}.sh`, `docs/medicoes/{falha.csv,outras_falhas.csv,desempenho.csv,desempenho.md,creditos.csv,tabela_falhas.md,historico.csv}`, `docs/aws/04-teste-de-falha-e-medicoes.md`.

## 6. Critérios de aceitação

| ID | Critério | Como verificar |
| --- | --- | --- |
| CA-6.1 | Pedido com 2 instâncias dura pelo menos 30 s em média, sem `sleep` | `desempenho.csv` |
| CA-6.2 | Tempos com 1 e 2 instâncias, 3 execuções cada, com média e desvio | `desempenho.csv` |
| CA-6.3 | 3 execuções do teste de falha com 144 itens, 144 códigos e DLQ vazia | `falha.csv` |
| CA-6.4 | Tempo de recuperação registrado e coerente (até 30 s de visibility timeout + tarefas restantes) | `falha.csv` + análise em `tabela_falhas.md` |
| CA-6.5 | ASG de trabalhadores volta para 2 depois das medições | `status.sh` |
| CA-6.6 | `CPUCreditBalance` registrado antes de cada série | `docs/medicoes/` |
| CA-6.7 | `kill -9`, `SIGTERM` e queda da API medidos | `tabela_falhas.md` |
| CA-6.8 | Atraso do histórico medido | `historico.csv` |

## 7. Testes exigidos

Os próprios scripts são o teste; cada execução fica registrada em CSV.

## 8. Rastreabilidade

R2 (1 × 2 instâncias), R4 (atraso da leitura eventual), R5 (falha com pedido em andamento, sem perda e sem duplicação, tempo medido).

## 9. Pontos em aberto

- **Resolvido (D-6.1):** modo de crédito das T3. O Makefile passa `CreditosCpu=unlimited` por padrão.

- No encerramento pela AWS, o sistema operacional envia `SIGTERM` antes de desligar, então a tarefa em andamento pode terminar na própria instância. Isso também é "sem perda": as tarefas que ainda estavam na fila e as que não terminarem a tempo vão para a outra instância. O `kill -9` mostra o caminho do visibility timeout; usem os dois na explicação.
