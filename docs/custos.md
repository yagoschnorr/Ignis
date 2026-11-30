# Custos (R7)

Estimativa mensal, recurso por recurso, de tudo o que `infra/cloudformation/dados.yaml` e `infra/cloudformation/app.yaml` criam. No fim está o gasto real medido no Learner Lab.

> **Valores só da AWS Pricing Calculator** (RNF-7.1), em `us-east-1`. Nada aqui é estimado de cabeça. Todo campo ainda sem valor está marcado **PENDENTE**. O passo a passo para preencher está na seção 4.
>
> As **quantidades de uso** (horas, pedidos, requisições) são premissas da equipe, explicadas na seção 2. Os **preços** vêm só da calculadora.

## 1. Resumo

Cenário lançado: **24 × 7** (stack de aplicação ligada o mês inteiro), que é o que o R7 pede ("custo mensal"). O cenário "só horário de uso" é opcional e não foi lançado.

| | 24 × 7 |
| ---: | ---: |
| **Total mensal (USD)** | **88,32** |
| **Custo inicial (upfront)** | 0,00 |
| **Total em 12 meses (USD)** | 1.059,84 |
| **Item mais caro** | **EC2 dos trabalhadores (2 × t3.small + discos): 31,65 USD/mês**. Somando as duas linhas de EC2: 48,11 USD/mês, 54% do total |

- **Link da estimativa salva:** <https://calculator.aws/#/estimate?id=30435f780a287572afcdf018ba534d3813bf361f>
- **Nome da estimativa:** "Ignis - queimadas-pa"
- **Data da estimativa:** 2026-11-29
- **Região de todas as linhas:** US East (N. Virginia)

## 2. Premissas de uso

| Premissa | 24 × 7 | Só horário de uso |
| --- | --- | --- |
| Horas por mês com a stack de aplicação de pé | 730 (o mês inteiro) | 60 (5 sessões por semana × 3 h × 4 semanas, com `make pausar` no fim de cada uma) |
| Pedidos por mês | 300 (10 por dia) | 60 (1 por hora de sessão) |
| Período de cada pedido | 2024 (carga mínima) | 2024 (carga mínima) |
| Instâncias de trabalho | 2 (o mínimo do ASG; o máximo de 4 não é usado) | 2 |
| Créditos de CPU | `unlimited` (D-6.1) | `unlimited` |

**O que um pedido gasta**, contado a partir do código. São ordens de grandeza para alimentar a calculadora; a equipe pode ajustar.

| Serviço | Por pedido | Por que |
| --- | --- | --- |
| SQS | ~630 requisições | 15 `SendMessageBatch`; por tarefa, 1 `ReceiveMessage`, 1 `DeleteMessage` e 1 evento enviado; recebimento e exclusão dos 144 eventos; consolidação |
| DynamoDB, escrita | ~1.450 WRU | Cerca de 290 `UpdateItem` no pedido (conjunto + zonas + estados), cada um pagando pelo tamanho do item (até ~8 KB no fim, média ~4 WRU), e 144 `PutItem` em `resultados` (~2 KB, 2 WRU) |
| DynamoDB, leitura | ~350 RRU | Consultas do acompanhamento com leitura forte, conferência de cada tarefa (`GetItem`) e a `Query` da consolidação |
| S3, escrita | ~150 PUT e ~15 MB guardados | 144 PNG de 50 a 160 KB (`dados/mapas_exemplo/`), mapa do Pará, resumo JSON e CSV, 2 GeoJSON e `publico/` |
| S3, leitura | ~10 GET e ~6 MB para a internet | O usuário baixa os 2 GeoJSON e alguns PNG pelo link pré-assinado |

Para conferir os 15 MB de um pedido real: `aws s3 ls --summarize --recursive s3://<BUCKET_PROCESSAMENTO>/resultados/<pedido_id>/`.

**O que existe mesmo sem pedido**, enquanto a stack de aplicação está de pé:

| Serviço | Uso | 24 × 7 | Só horário de uso |
| --- | --- | ---: | ---: |
| DynamoDB | Heartbeat: 2 trabalhadores × 6 por minuto | 525.600 escritas | 43.200 escritas |
| SQS | Long polling de 20 s: 6 consumidores (4 nos trabalhadores, 2 de eventos) × 3 por minuto | 788.400 requisições | 64.800 requisições |

**Totais para a calculadora:**

| Item | 24 × 7 | Só horário de uso |
| --- | ---: | ---: |
| DynamoDB, escritas (WRU) | 525.600 + 300 × 1.450 ≈ **960 mil** | 43.200 + 60 × 1.450 ≈ **130 mil** |
| DynamoDB, leituras (RRU) | 300 × 350 ≈ **105 mil** | 60 × 350 ≈ **21 mil** |
| DynamoDB, armazenamento | **1 GB** (menos de 0,1 GB de fato; 1 GB é o mínimo prático) | **1 GB** |
| SQS, requisições | 788.400 + 300 × 630 ≈ **0,98 milhão** | 64.800 + 60 × 630 ≈ **0,10 milhão** |
| S3, armazenamento | 26 MB de dados + 300 × 15 MB ≈ **4,5 GB** (cresce todo mês: não há regra de expiração) | 26 MB + 60 × 15 MB ≈ **0,9 GB** |
| S3, PUT | 300 × 150 = **45 mil** | 60 × 150 = **9 mil** |
| S3, GET | 300 × 10 + downloads dos Parquets a cada instância nova ≈ **5 mil** | 60 × 10 + 20 sessões × 4 consumidores × 24 arquivos ≈ **2,5 mil** |
| Transferência para a internet | 300 × 6 MB + front e JSON pelo ALB ≈ **3 GB** | 60 × 6 MB + front ≈ **0,6 GB** |
| Créditos `unlimited` (vCPU-hora acima da linha de base) | **~0**: ligadas o mês inteiro, as instâncias acumulam crédito parado | Até 60 × 4 vCPU × 24 s ≈ **1,6 vCPU-hora** (instâncias novas a cada sessão) |

## 3. Recurso por recurso (CA-7.1)

Todos os recursos dos dois templates, com o nome lógico. Os que não cobram aparecem também, para a comparação recurso a recurso.

### Recursos que cobram

| Recurso (template: nome lógico) | Quantidade | Cobra por | Na calculadora | 24 × 7 (USD/mês) | Horário de uso (USD/mês, não lançado) |
| --- | --- | --- | --- | ---: | ---: |
| EC2 t3.micro da API (`app`: `ModeloApi`, `AsgApiGrupo`) + os 2 discos | 2 | Hora de instância + GB-mês | Amazon EC2 (disco dentro do EC2) | **16,46** (15,18 instâncias + 1,28 discos) | — |
| EC2 t3.small dos trabalhadores (`app`: `ModeloTrabalhador`, `AsgTrabalhadoresGrupo`) + os 2 discos | 2 (máx. 4) | Hora de instância + GB-mês | Amazon EC2 (disco dentro do EC2) | **31,65** (30,37 instâncias + 1,28 discos) | — |
| Créditos de CPU `unlimited` (`app`: `CreditosCpu`) | — | vCPU-hora acima da linha de base | Não lançado | ~0: ligadas o mês inteiro, as instâncias acumulam crédito parado (seção 2) | — |
| Volumes EBS gp3 de 8 GB, um por instância (disco da AMI nos launch templates) | 4 | GB-mês | Dentro das duas linhas do EC2 (8 GB por instância, 3000 IOPS, 125 MBps) | **2,56** (1,28 em cada linha de EC2, já somado acima) | — |
| Application Load Balancer (`app`: `Alb`, com `ListenerHttp` e `TargetGroupApi`) | 1 | Hora de ALB + LCU | Elastic Load Balancing | **16,46** | — |
| IPv4 públicos: 4 instâncias (`MapPublicIpOnLaunch` em `SubRedeA` e `SubRedeB`) + 2 do ALB (um por zona) | 6 | Hora de endereço | Amazon VPC | **21,90** (6 × 730 h × 0,005) | — |
| DynamoDB sob demanda (`dados`: `TabelaPedidos`, `TabelaResultados`, `TabelaTrabalhadores`) | 3 tabelas | Escrita, leitura e GB-mês | Amazon DynamoDB | **0,86** | — |
| SQS Standard (`dados`: `FilaTarefas`, `FilaTarefasDlq`, `FilaEventos`, `FilaEventosDlq`) | 4 filas | Requisição | Amazon SQS | **0,39** (sem o desconto do nível gratuito) | — |
| S3 Standard (`dados`: `BucketProcessamento`, `BucketArtefatos`) | 2 buckets | GB-mês, requisição | Amazon S3 | **0,33** | — |
| Transferência de dados para a internet (downloads pelo S3 e respostas do ALB) | — | GB | Amazon S3, seção Data Transfer | **0,27** (3 GB) | — |
| **Total** | | | | **88,32** | — |

### Recursos sem cobrança própria

| Recurso (template: nome lógico) | Por que não cobra |
| --- | --- |
| `app`: `Vpc`, `SubRedeA`, `SubRedeB`, `InternetGateway`, `LigacaoInternetGateway`, `TabelaDeRotas`, `RotaParaInternet`, `RotasSubRedeA`, `RotasSubRedeB` | VPC, sub-redes, Internet Gateway e rotas não têm preço. Paga-se o que passa por eles (transferência) e os IPv4 públicos |
| `app`: `SgAlb`, `SgApi`, `SgTrabalhador` | Security groups não têm preço |
| `app`: `ModeloApi`, `ModeloTrabalhador`, `AsgApiGrupo`, `AsgTrabalhadoresGrupo` | Launch templates e Auto Scaling não têm preço; paga-se as instâncias e os volumes que eles criam (linhas acima) |
| `app`: `ListenerHttp`, `TargetGroupApi` | Entram no preço do ALB (hora + LCU) |
| CloudFormation, SSM (Session Manager e Run Command), métricas básicas do CloudWatch | Sem custo para este uso. Os logs ficam no journald das instâncias, então **não há CloudWatch Logs**. As consultas `GetMetricStatistics` dos scripts da Fase 6 ficam no nível gratuito |
| Papel `LabRole` / `LabInstanceProfile` | Já existe no Learner Lab; o projeto não cria IAM |

**O que o projeto deliberadamente não cria:** NAT Gateway e Elastic IP. As instâncias saem para a internet pelo próprio IPv4 público.

## 4. Passo a passo na AWS Pricing Calculator

**Como foi lançado de fato (2026-11-29):**
- só o grupo 24 × 7;
- o disco de 8 GB entrou na seção EBS do próprio formulário do EC2, e não como serviço EBS separado (4.4);
- no DynamoDB, **Average item size = 1 KB**. As escritas e leituras da seção 2 já estão em unidades (WRU/RRU) com o tamanho dos itens contado; com 2 KB, a calculadora contaria cada escrita duas vezes.

Os valores da calculadora não descontam o nível gratuito (SQS, transferência).

Leva de 30 a 40 minutos. Faça num computador com navegador, sem precisar do Learner Lab.

### 4.1 Criar a estimativa e os dois grupos

1. Abra <https://calculator.aws/> e clique em **Create estimate**. Se a página estiver em português, os nomes mudam um pouco, mas a ordem é a mesma.
2. Crie dois grupos com **Create group**: `24x7` e `Horario de uso`. Cada serviço vai ser lançado duas vezes, uma em cada grupo, com as premissas da seção 2.
3. Para cada serviço abaixo:
   1. Entre no grupo e clique em **Add service**.
   2. Procure o serviço pelo nome e clique em **Configure**.
   3. Escreva uma **Description** (por exemplo, `queimadas - EC2 API`).
   4. Escolha a **Region** **US East (N. Virginia)**.
   5. Preencha os campos e clique em **Save and add service**.

### 4.2 Amazon EC2 (duas entradas: API e trabalhadores)

| Campo | API | Trabalhadores |
| --- | --- | --- |
| Tenancy | Shared Instances | Shared Instances |
| Operating system | Linux | Linux |
| Workload | Constant usage | Constant usage |
| Number of instances | 2 | 2 |
| Instance type | `t3.micro` | `t3.small` |
| Pricing strategy | On-Demand | On-Demand |
| Usage (hours per month) | 730 no grupo `24x7`; 60 no `Horario de uso` | idem |
| Amazon EBS (dentro do EC2) | **0 GB**: o EBS vai separado, no 4.4 | **0 GB** |
| Data transfer | 0 (vai no 4.8) | 0 |

### 4.3 Créditos `unlimited`

Se o formulário do EC2 tiver um campo de créditos de CPU (*CPU credits* ou *Unlimited*), lance as vCPU-hora da seção 2: ~0 no `24x7` e 1,6 no `Horario de uso`.

Se não tiver, anote na tabela da seção 3:
- o preço por vCPU-hora da página oficial <https://aws.amazon.com/ec2/instance-types/t3/> (seção *Unlimited mode*);
- a conta: vCPU-hora × preço;

e registre de onde veio o preço.

### 4.4 Amazon Elastic Block Store (EBS)

- **Storage type:** General Purpose SSD (gp3).
- **Number of volumes:** 4.
- **Storage amount per volume:** 8 GB.
- **Average duration each volume runs:** 730 horas (`24x7`) ou 60 horas (`Horario de uso`). Os volumes só existem enquanto a stack de aplicação está de pé, porque a instância apaga o disco ao terminar.
- **Snapshots:** nenhum.

Para conferir os 8 GB: com a stack de pé, veja no console em **EC2 → Volumes**.

### 4.5 Elastic Load Balancing

- **Tipo:** Application Load Balancer.
- **Number of Application Load Balancers:** 1.
- **Premissas de tráfego, pequenas:**
  - processed bytes: 0,005 GB por hora;
  - new connections: 0,1 por segundo;
  - connection duration: 2 segundos;
  - requests: 0,5 por segundo;
  - rule evaluations: 0.

**Horas de uso:** se a calculadora não pedir horas e assumir o mês inteiro, lance assim no `24x7`. No `Horario de uso`, anote o valor da calculadora × 60/730 e escreva que foi feito assim. É proporção de um valor da calculadora, não preço de cabeça.

### 4.6 Amazon Virtual Private Cloud (VPC): IPv4 públicos

- **Public IPv4 addresses, number of in-use addresses:** 6.
- **Horas:** 730 (`24x7`) ou 60 (`Horario de uso`). Se o campo de horas não existir, use a mesma regra do ALB.
- **Não lance** NAT Gateway, VPN nem Transit Gateway: o projeto não usa.

### 4.7 Amazon DynamoDB

- **Capacity mode:** On-Demand.
- **Table class:** Standard.
- **Data storage size:** 1 GB.
- **Average item size:** 1 KB (veja a nota no início desta seção).
- **Writes:** 960 mil por mês (`24x7`) ou 130 mil (`Horario de uso`), com *standard writes*.
- **Reads:** 105 mil (`24x7`) ou 21 mil (`Horario de uso`), *strongly consistent* (a situação do pedido e a consolidação usam leitura forte).
- **Desligados:** backup, PITR, Streams e global tables. O template não liga nenhum deles.

### 4.8 Amazon Simple Queue Service (SQS)

- **Standard queue requests:** 0,98 milhão por mês (`24x7`) ou 0,10 milhão (`Horario de uso`).
- **FIFO requests:** 0.

**Nível gratuito:** o SQS tem 1 milhão de requisições grátis por mês. Se a calculadora não descontar sozinha, anote ao lado.

### 4.9 Amazon S3

- **S3 Standard storage:** 4,5 GB (`24x7`) ou 0,9 GB (`Horario de uso`).
- **PUT, COPY, POST, LIST requests:** 45 mil ou 9 mil.
- **GET, SELECT and all other requests:** 5 mil ou 2,5 mil.
- **Data Transfer → Outbound → Internet:** 3 GB ou 0,6 GB. Inclui as respostas do ALB, para não lançar duas vezes.
- **Data Transfer → Inbound:** 0, que é grátis.

### 4.10 Salvar o link e conferir

1. Clique em **View summary**. Cada grupo aparece com o total mensal.
2. Clique em **Save and share** (ou **Share**) e aceite os termos. Copie o link e cole na seção 1, com a data.
3. Opcional: **Export → CSV** e salve como `docs/medicoes/estimativa_calculadora.csv` para versionar os números.
4. Copie cada valor mensal para a tabela da seção 3 e os totais para a seção 1.

## 5. Como achar o item mais caro

1. No **View summary**, abra cada grupo.
2. A coluna **Monthly** mostra o valor de cada serviço lançado. O maior valor do grupo `24x7` é o item mais caro com a stack ligada o tempo todo. O maior do `Horario de uso` é o mais caro na rotina real.
3. Copie o nome e o valor para a seção 1.

Pense também em **por hora** e **por uso**:
- EC2, ALB, IPv4 e EBS cobram por existir, com ou sem pedido;
- DynamoDB, SQS, S3 e transferência cobram pelo uso.

Neste volume de pedidos, o grupo do "por existir" é que decide. É por isso que o `make pausar` existe.

## 6. Propostas de redução (RF-7.2)

O efeito de cada proposta é medido **na própria calculadora**:
1. Duplique o grupo `24x7` (**Duplicate group**).
2. Mude só os campos indicados.
3. Anote a diferença do total.

As propostas são escolha da equipe (spec, seção 9); estas são o ponto de partida.

| # | Proposta | O que muda na calculadora | Efeito (USD/mês) | Custo da mudança |
| --- | --- | --- | ---: | --- |
| 1 | **Trabalhadores escalam a zero pela fila.** ASG com mínimo 0 e uma política que sobe instâncias quando `ApproximateNumberOfMessagesVisible` da fila de tarefas passa de 0 e desce quando a fila fica vazia por alguns minutos | EC2 t3.small: horas por mês = só as horas com pedido (por exemplo, 300 pedidos × ~10 min com a subida da instância ≈ 50 h). Também reduz os IPv4 (−2 na maior parte do tempo), as escritas de heartbeat e o long polling do SQS | PENDENTE | O primeiro pedido espera de 3 a 5 min a instância subir. No teste de falha ao vivo, o mínimo precisa voltar a 2 |
| 2 | **API Gateway (HTTP API) + Lambda no lugar de ALB + 2 t3.micro.** A API vira funções Lambda; o consumidor de eventos vira uma Lambda disparada pela fila de eventos; o front vai para o S3 | Remover ALB, EC2 t3.micro e 2 IPv4 da API e 2 do ALB. Somar API Gateway (~300 pedidos × ~100 chamadas de acompanhamento) e Lambda (requisições e GB-s) | PENDENTE | Reescrever o serviço de entrada para Lambda; o cache de 60 s do mapa público precisa de outro lugar; mudam o R5 da API e a demonstração do ALB |
| 3 | **Instâncias Graviton (ARM):** `t4g.micro` e `t4g.small` | Trocar o *Instance type* nas duas entradas do EC2 | PENDENTE | AMI arm64 (outro parâmetro do SSM no `AmiId`) e conferir se todas as dependências têm wheel para aarch64 (numpy, shapely, geopandas e matplotlib têm). Conferir se o Learner Lab aceita t4g |
| 4 | **Expirar os resultados antigos no S3** (regra de ciclo de vida em `resultados/` depois de 30 dias) | S3 Standard storage: de 4,5 GB acumulando todo mês para ~4,5 GB fixos | PENDENTE | Pedido com mais de 30 dias perde os mapas e os links |

## 7. Gasto real no Learner Lab

O saldo do Learner Lab (`Used $X of $Y`, guia 00, Passo 1) é o número oficial. **O painel atrasa cerca de um dia.** Para medir uma sessão, anote o `Used` antes dela e confira no dia seguinte, antes de abrir outra.

| Data da leitura | O que já estava somado | `Used` (USD) |
| --- | --- | ---: |
| 2026-11-28, durante as duas sessões da 5B | Nada novo: o painel ainda não tinha atualizado | 0 |
| 2026-11-29, antes da sessão da Fase 6 | Tudo até 28/11: teste de fumaça da Fase 3, chamadas ao SQS, ao DynamoDB e ao S3 das Fases 3 e 4, testes da 5A (stack de aplicação de pé por algumas horas, 2 rolling updates) e as duas sessões da 5B | 0,30 |
| PENDENTE (dia seguinte à sessão da Fase 6) | Mais a sessão de medições da Fase 6 (~2 h 30 min de stack de aplicação, modo `unlimited`) | PENDENTE |

## 8. Se a sessão acabar sem `make pausar`

Quando a sessão do lab acaba, as instâncias são paradas, mas o resto continua (guia 00, Passo 7):
- o ALB, cobrando por hora;
- os 2 IPv4 públicos do ALB;
- os 4 volumes EBS.

Ou seja, a stack parada continua custando quase a parte "por existir" da seção 5, sem fazer nada. Por isso toda sessão termina com `make pausar`, e depois da apresentação, com `make remover-tudo` (guia 05).
