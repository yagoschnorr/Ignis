# Tabela de falhas (RF-6.6)

Cada linha é uma falha provocada **com um pedido em andamento**, por volta de 35% dos municípios concluídos. As medições foram feitas no EC2 em 2026-11-29, com 2 instâncias de API e 2 de trabalho (uma de cada em us-east-1a e us-east-1b) e créditos de CPU em `unlimited` (D-6.1).

Todas usaram pedidos do período da demonstração, 2020–2024. Nesse período, o pedido leva 62,8 s com 2 instâncias e 121,8 s com 1 (`desempenho.md`).

Os tempos vêm de:
- `falha.csv`, para a instância de trabalho (`make teste-falha`);
- `outras_falhas.csv`, para as outras falhas (`make outras-falhas MODO=…`).

`T1 − T0` vai da falha (T0) até o `concluido_em` do pedido (T1).

| O que falha | Como é provocado | O que o usuário percebe | O que a arquitetura faz com o pedido | Tempo medido |
| --- | --- | --- | --- | --- |
| **Instância de trabalho encerrada** | `make teste-falha`: `terminate-instance-in-auto-scaling-group` sem diminuir a capacidade desejada | Nada além do pedido demorar mais. No front, a zona da instância encerrada para de avançar e aparece "Sem resposta"; a outra zona continua | No desligamento, o sistema operacional manda SIGTERM: os consumidores param de receber e terminam a tarefa que tinham. A outra instância faz o resto. Nas 4 execuções, **nenhuma tarefa precisou voltar para a fila**. Se a queda fosse abrupta, as mensagens não apagadas voltariam quando a visibilidade vencesse (até 30 s); a linha do `kill -9` mostra esse caminho. A gravação condicional e o `ADD` de conjunto impedem resultado duplicado. O Auto Scaling cria uma substituta em 3 a 5 min | `T1 − T0` = **82,6 s** (média de 4: 82,0, 80,2, 81,8 e 86,3; desvio 2,6 s); reprocessadas: 0; 144 itens, 144 códigos e DLQ vazia nas 4 |
| **Processo trabalhador morto** (`kill -9`) | `make outras-falhas MODO=processo` | Nada. O pedido demorou 13,7 s a mais do que sem a falha | O supervisor criou outro processo na mesma vaga. A mensagem da tarefa morta voltou pela fila quando a visibilidade venceu, e outro consumidor a refez (`receive_count` 2), com resultado único | `T1 − T0` = **54,3 s** (sem a falha, seriam cerca de 40,6 s); reprocessadas: **1** |
| **SIGTERM no trabalhador** (`systemctl stop`) | `make outras-falhas MODO=sigterm` | Nada | O supervisor parou de receber; cada consumidor terminou a tarefa atual, apagou a mensagem e saiu. Nada voltou para a fila, e a outra instância fez o resto. O script ligou o serviço de novo no fim | Parada do serviço: **3,4 s**; `T1 − T0` = **80,5 s**; reprocessadas: 0 |
| **Instância da API encerrada** | `make outras-falhas MODO=api`: `ec2 terminate-instances`, como uma queda, sem o Auto Scaling tirar o alvo do ALB antes | Quem usa o cliente ou o front não vê nada, porque eles repetem a requisição (C-8). Sem repetição, 3 de 8 requisições a `/saude` falharam antes de o ALB tirar o alvo | O ALB tirou o alvo depois de o health check falhar (2 falhas seguidas, a cada 10 s). O pedido não dependia da instância: tarefas e eventos estão no SQS, e o consumidor de eventos da outra API continuou. O Auto Scaling criou uma substituta | Alvo fora do ALB: **22,2 s**; falhas sem repetição: 3 de 8; `T1 − T0` = **48,4 s** (sem a falha, cerca de 41,0 s); reprocessadas: 0 |

## Os tempos fazem sentido? (CA-6.4)

A conta de referência: com cerca de 35% concluídos em T0, faltam cerca de 65% do pedido.

| Falha | Quem faz o resto | Esperado | Medido | Diferença |
| --- | --- | ---: | ---: | --- |
| Instância de trabalho encerrada | 1 instância | 0,65 × 121,8 ≈ **78,7 s** | 82,6 s | +3,9 s: a consolidação e a tarefa que a instância encerrada ainda terminava |
| SIGTERM no trabalhador | 1 instância | 0,66 × 121,8 ≈ **80,4 s** | 80,5 s | Nenhuma |
| `kill -9` num processo | 2 instâncias, com 1 processo a menos por alguns segundos | 0,65 × 62,8 ≈ **40,6 s** | 54,3 s | +13,7 s. Ficou abaixo dos 30 s do prazo de visibilidade, como esperado: a tarefa morta só voltou quando o prazo venceu |
| API encerrada | 2 trabalhadores | 0,65 × 62,8 ≈ **41,0 s** | 48,4 s | +7,4 s. Explicação provável, não medida: eventos que o consumidor da API encerrada tinha recebido só voltaram quando a visibilidade da fila de eventos venceu |

**Conclusão:** todas as diferenças ficaram abaixo dos 30 s do prazo de visibilidade. O tempo de recuperação é, basicamente, o tempo de a instância que sobrou fazer o resto do pedido.

## O que mostrar na apresentação

**Encerramento da instância** (o teste ao vivo, `make teste-falha`):
- **Reprocessadas = 0:** a instância terminou as próprias tarefas no desligamento e a outra fez o resto. Nada se perdeu e nada se duplicou.
- **A prova:** 144 itens, 144 códigos e DLQ vazia.

**`kill -9`** (a linha do `outras_falhas.csv`): mostra o caminho de uma queda abrupta.
- 1 tarefa reprocessada, que voltou pela fila depois do prazo de visibilidade.
- Mesmo assim, um resultado só por município, porque a gravação é condicional.

Usem os dois na explicação (spec, seção 9).

## Prova de não perda e não duplicação

Nas 7 execuções (4 de instância de trabalho e 3 de outras falhas):
- 144 itens em `resultados` (um por município: a chave é pedido + município);
- 144 códigos em `municipios_concluidos`;
- 0 mensagens nas DLQs.

A única tarefa recebida mais de uma vez (a do `kill -9`) virou **um** item só, porque a gravação é condicional.
