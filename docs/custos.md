# Custos: gasto de uma sessão de trabalho

> Rascunho da Fase 5 (RF-5.7). A Fase 7 refaz as contas na AWS Pricing Calculator e junta o gasto total do projeto.

## O que existe durante uma sessão

| Stack | Quando existe | Recursos que cobram |
| --- | --- | --- |
| `queimadas-dados` | Sempre, até depois da apresentação | S3, DynamoDB sob demanda, SQS: só armazenamento e chamadas |
| `queimadas-app` | Só entre o `make religar` e o `make pausar` | 2 × t3.micro (API), 2 × t3.small (trabalhadores, até 4), 1 ALB, IPv4 públicos, discos EBS |

## Estimativa por hora (preço de tabela on-demand, `us-east-1`)

Preços de tabela, sem nível gratuito. A Fase 7 confere cada valor na Pricing Calculator.

| Item | Quantidade | Preço unitário | Por hora (USD) |
| --- | --- | --- | --- |
| EC2 t3.micro (API) | 2 | 0,0104 / h | 0,0208 |
| EC2 t3.small (trabalhadores) | 2 | 0,0208 / h | 0,0416 |
| Application Load Balancer | 1 | 0,0225 / h | 0,0225 |
| LCU do ALB (pouco tráfego, no máximo 1 LCU) | ≤ 1 | 0,008 / LCU-h | ≤ 0,0080 |
| IPv4 público (4 instâncias + 2 do ALB, um por zona) | 6 | 0,005 / h | 0,0300 |
| EBS gp3 (disco de 8 GB da AMI, por instância) | 4 × 8 GB | 0,08 / GB-mês | 0,0035 |
| **Total da stack de aplicação** | | | **≈ 0,13** |
| Stack de dados (S3 com ~26 MB, tabelas de poucos KB, SQS no nível gratuito de 1 milhão de chamadas) | | | ≈ 0 |

- **Sessão de 4 horas:** cerca de **0,50 USD**.
- **Pior caso, com os 4 trabalhadores ligados** (máximo do ASG): mais 2 t3.small, 2 IPv4 e 2 discos, cerca de 0,05 USD/h. A sessão sai por cerca de 0,73 USD.
- **Créditos de CPU em `unlimited`** (padrão do Makefile desde a Fase 6, D-6.1): o uso acima da linha de base, quando não há crédito acumulado, custa 0,05 USD por vCPU-hora. Um pedido de 2024 leva cerca de 25 s, então o acréscimo fica abaixo de 1 centavo de dólar por pedido (4 vCPU × 25 s × 0,05 USD ≈ 0,0014 USD).

## O que acontece se a sessão acabar sem `make pausar`

Quando a sessão do lab acaba, as instâncias são paradas, mas o resto continua (guia 00, Passo 7):

| Continua cobrando | Por hora (USD) |
| --- | --- |
| ALB | 0,0225 |
| 2 IPv4 públicos do ALB | 0,0100 |
| 4 discos EBS de 8 GB | 0,0035 |
| **Total** | **≈ 0,036** |

Uma noite de 20 horas sai por cerca de **0,72 USD**, mais do que uma sessão inteira de trabalho. Por isso, toda sessão termina com `make pausar`.

## Gasto medido

O saldo do Learner Lab (`Used $X of $Y`, guia 00, Passo 1) é o número oficial. Ele pode levar algumas horas para refletir o gasto, então anote o valor antes da sessão e confira o depois no início da sessão seguinte.

Durante as duas sessões de 28/11, o painel ficou em `0 of 50`: ainda não tinha atualizado. No dia seguinte (29/11), antes de qualquer sessão nova, ele mostrava **`Used $0.3 of $50`**.

Esse valor é o acumulado de tudo até 28/11, sem separar por sessão:
- o teste de fumaça da Fase 3;
- as chamadas ao SQS, ao DynamoDB e ao S3 das Fases 3 e 4;
- os testes da 5A (stack de aplicação de pé por algumas horas, com 2 rolling updates);
- as duas sessões da tabela abaixo.

Bate com a estimativa de cerca de 0,13 USD por hora de stack de aplicação: 0,3 USD corresponde a pouco mais de 2 horas de stack de pé no total.

**Conclusão prática:** o painel atrasa cerca de um dia. Para medir uma sessão, anote o `Used` no início dela e confira no dia seguinte, antes de abrir outra.

| Data | Sessão | `Used` antes (USD) | `Used` depois (USD) | Gasto (USD) | O que rodou |
| --- | --- | --- | --- | --- | --- |
| 2026-11-28 | Sessão 1: `make implantar` + 1 pedido de 2024 + `make pausar`; stack de aplicação de pé das 22:00 às 22:12 (12 min) | 0 | 0 | 0 no painel (estimativa: 0,13 USD/h × 0,2 h ≈ 0,03 USD, abaixo do que o painel mostra) | 4 instâncias + ALB; pedido em 27,4 s |
| 2026-11-28 | Sessão 2: `make religar` + `make implantar` com código novo (rolling update) + pedido pelo front + `make pausar`; stack de aplicação de pé das 22:17 às 22:58 (41 min) | 0 | 0 | 0 no painel (estimativa: 0,13 USD/h × 0,7 h ≈ 0,09 USD) | 4 instâncias + ALB; 4 instâncias novas na atualização |
| 2026-11-29 | Leitura do painel antes da sessão da Fase 6 (acumulado das Fases 3 a 5) | — | 0,3 | 0,3 no total até 28/11 | Fases 3 e 4, testes da 5A e as duas sessões da 5B |
