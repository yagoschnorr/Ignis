# Guia 01 — Stack de dados (S3, DynamoDB, SQS) e API local

No fim deste guia:

- a stack `queimadas-dados` existe na sua conta do Learner Lab;
- os focos e a malha estão no S3;
- o teste de fumaça já disse qual AMI o laboratório aceita;
- a API roda no seu computador contra os recursos reais.

**Tempo:** cerca de 30 minutos na primeira vez.
**Custo:** centavos de dólar. O teste de fumaça usa uma t3.micro por poucos minutos, e os dados ocupam cerca de 26 MB no S3.

> **Regra do projeto (R6):** nenhum recurso é criado à mão no console. Tudo nasce do `infra/cloudformation/dados.yaml` pelos scripts. Neste guia, o console serve só para **conferir**. Recurso criado à mão zera o item de implantação automatizada.

**Antes de começar:**

- [ ] Learner Lab ligado (bolinha verde) e `~/.aws/credentials` com o bloco desta sessão. Veja o `00-learner-lab-e-cli.md`, Passos 1 a 4.
- [ ] `aws sts get-caller-identity` responde sem erro.
- [ ] `make ingestao` já rodou: `ls dados/processados/` mostra `focos_pa_2003.parquet` … `focos_pa_2025.parquet` e `municipios_pa.geojson`.
- [ ] Você está na raiz do repositório.

---

## Passo 1 — Entender o que o `dados.yaml` cria

Arquivo: `infra/cloudformation/dados.yaml`. São 9 recursos e **nenhum de IAM**: os serviços usam o papel `LabRole` do laboratório, e o Learner Lab não deixa criar papéis.

| Recurso | Nome na AWS | Para que serve | Propriedades importantes |
| --- | --- | --- | --- |
| Bucket S3 | `queimadas-processamento-<conta>` | `dados/` (focos e malha), `resultados/<pedido>/` (mapas e resumos), `publico/` (último mapa) | **Bloqueio de acesso público** ligado nas 4 opções; **SSE-S3** (cada arquivo é criptografado com AES-256 pelo próprio S3); ACLs desligadas (`BucketOwnerEnforced`) |
| Bucket S3 | `queimadas-artefatos-<conta>` | Pacote do código que as instâncias baixam (Fase 5) | Iguais às do bucket acima |
| Tabela DynamoDB | `queimadas-pedidos` | Pedidos. Dono: serviço de entrada | Chave `pedido_id`; **sob demanda** (`PAY_PER_REQUEST`): paga por leitura e escrita, nada por hora |
| Tabela DynamoDB | `queimadas-resultados` | Um item por (pedido, município). Dono: processamento | Chave `pedido_id` + `cod_ibge`; sob demanda |
| Tabela DynamoDB | `queimadas-trabalhadores` | Heartbeat de cada instância. Dono: processamento | Chave `instancia_id`; **TTL** em `expira_em`: o DynamoDB apaga sozinho o item vencido, com atraso de minutos a horas |
| Fila SQS | `queimadas-tarefas` | Uma mensagem por município do pedido | `VisibilityTimeout` 30 s; `ReceiveMessageWaitTimeSeconds` 20 (long polling); DLQ depois de 5 recebimentos |
| Fila SQS | `queimadas-tarefas-dlq` | Tarefas que falharam 5 vezes | Guarda por 4 dias |
| Fila SQS | `queimadas-eventos` | Avisos do processamento para a entrada ("município concluído", "pedido consolidado") | Long polling de 20 s; DLQ depois de 5 recebimentos |
| Fila SQS | `queimadas-eventos-dlq` | Eventos que falharam 5 vezes | Guarda por 4 dias |

O que três dessas propriedades significam:

- **`VisibilityTimeout` 30 s.** Quando um trabalhador recebe uma mensagem, ela fica invisível para os outros por 30 s. Se o trabalhador terminar, apaga a mensagem. Se a instância cair, a mensagem reaparece sozinha e outro trabalhador a termina. É assim que o sistema sobrevive à queda de uma instância (R5). Na Fase 4, o trabalhador renova o prazo a cada 10 s enquanto processa.
- **Long polling de 20 s.** O `ReceiveMessage` espera até 20 s por uma mensagem, em vez de responder "vazio" na hora. Assim, um trabalhador parado faz 3 chamadas por minuto, e não centenas.
- **DLQ com `maxReceiveCount` 5.** Uma mensagem recebida 5 vezes sem ser apagada (porque deu erro 5 vezes) vai para a fila `-dlq` no 6º recebimento. Ela fica lá como prova e não trava a fila principal.

As **saídas** (`Outputs`) da stack são exportadas. A stack de aplicação da Fase 5 lê esses valores com `Fn::ImportValue`, e o script grava os nomes em `.env.local`.

## Passo 2 — Criar a stack

```bash
make implantar-dados    # o mesmo que: bash scripts/implantar_dados.sh
```

O script:

1. Confere as credenciais.
2. Valida o template com `aws cloudformation validate-template`.
3. Roda `aws cloudformation deploy` e espera terminar. Na primeira vez leva cerca de 1 a 2 minutos.
4. Imprime as saídas numa tabela.
5. Grava o `.env.local`.

Saída esperada no fim (os valores serão os seus):

```
Waiting for changeset to be created..
Waiting for stack create/update to complete
Successfully created/updated stack - queimadas-dados

Saídas da stack:
-------------------------------------------------------------------------
|                            DescribeStacks                             |
+-------------------------+---------------------------------------------+
|  BucketProcessamento    |  queimadas-processamento-123456789012       |
|  TabelaPedidos          |  queimadas-pedidos                          |
|  FilaTarefasUrl         |  https://sqs.us-east-1.amazonaws.com/.../queimadas-tarefas |
...
Gravado .env.local.
```

**Acompanhe no console enquanto roda:** CloudFormation → **Pilhas** (Stacks) → `queimadas-dados` → aba **Eventos** (Events). Cada recurso passa por `CREATE_IN_PROGRESS` → `CREATE_COMPLETE`, e a pilha termina em `CREATE_COMPLETE`. **Tire um print desta aba com os horários:** ele é a prova do CA-3.2.

**Rodar de novo não estraga nada:** sem mudança no `dados.yaml`, a saída diz `No changes to deploy. Stack queimadas-dados is up to date`. Se você mudar o template, o `deploy` aplica só a diferença.

**O `.env.local`** fica na raiz, fora do Git (`.gitignore` ignora `.env*`). Ele tem **só nomes de recursos**, nenhuma credencial:

```bash
cut -d= -f1 .env.local       # mostra só os nomes das variáveis
```

Para usar esses valores num terminal: `set -a; source .env.local; set +a`. Os alvos do `make` (`enviar-dados`, `api`) já fazem isso sozinhos.

## Passo 3 — Conferir cada recurso no console

Confira que a região no alto, à direita, é **N. Virginia (us-east-1)**.

| Onde | O que conferir |
| --- | --- |
| **S3** → Buckets | Os dois buckets `queimadas-…-<conta>`. Em cada um: aba **Permissões** → "Bloquear acesso público" **Ativado**; aba **Propriedades** → "Criptografia padrão" **SSE-S3** |
| **DynamoDB** → Tabelas | As 3 tabelas `queimadas-…`, com "Modo de capacidade" **Sob demanda**. Em `queimadas-trabalhadores` → aba **Configurações adicionais** → "Tempo de vida (TTL)" **Ativado**, atributo `expira_em` |
| **SQS** → Filas | As 4 filas. Em `queimadas-tarefas`: "Tempo limite de visibilidade" **30 segundos**, "Tempo de espera do recebimento de mensagens" **20 segundos**, e na aba **Fila de mensagens mortas** a fila `queimadas-tarefas-dlq` com "Máximo de recebimentos" **5** |
| **CloudFormation** → `queimadas-dados` | Aba **Recursos**: os 9 recursos. Aba **Saídas**: nomes, ARNs e URLs |

Na demonstração, mostre também o trecho do código com `ConsistentRead=True` em `servico_entrada/pedidos.py` (função `ler_pedido`). O DynamoDB guarda cópias em várias zonas, mas o console não mostra isso como no RDS Multi-AZ.

## Passo 4 — Enviar os dados para o S3

```bash
make enviar-dados       # o mesmo que: python -m ingestao.enviar_para_s3, com o .env.local carregado
```

O script envia `dados/processados/focos_pa_<ano>.parquet` para `dados/focos/`, a malha para `dados/malha/municipios_pa.geojson` e o manifesto para `dados/manifesto.json` (chaves de C-5).

Antes de enviar cada arquivo, ele compara o MD5 local com o ETag do objeto no S3. Rodar de novo responde `igual` para tudo e não envia nada.

Conferência (prova do CA-3.4):

```bash
set -a; source .env.local; set +a
aws s3 ls "s3://$BUCKET_PROCESSAMENTO/dados/" --recursive --human-readable
```

Saída esperada: 23 Parquets em `dados/focos/`, `dados/malha/municipios_pa.geojson` (cerca de 2,5 MB) e `dados/manifesto.json`.

## Passo 5 — Teste de fumaça do Learner Lab

O Learner Lab só aceita algumas AMIs e alguns tamanhos de instância. O teste descobre agora, e não na véspera, se o plano da Fase 5 funciona.

```bash
make teste-fumaca       # o mesmo que: bash scripts/teste_fumaca_learner_lab.sh
```

O script:

1. Busca o id da AMI do **Ubuntu 24.04** no parâmetro público do SSM (`/aws/service/canonical/ubuntu/server/24.04/...`).
2. Cria uma **t3.micro** com o perfil **`LabInstanceProfile`** e IMDSv2 obrigatório.
3. Espera ela ficar `running`.
4. Espera o agente do **Session Manager** aparecer como `Online` (`aws ssm describe-instance-information`), por até 5 minutos.
5. **Encerra a instância**, em qualquer caso: sucesso, erro ou Ctrl+C.
6. Se a AMI do Ubuntu for recusada, repete tudo com **Amazon Linux 2023**.
7. Acrescenta uma linha em `docs/medicoes/teste_fumaca_learner_lab.md` e lista as instâncias do teste que sobraram. O esperado é nenhuma.

Durante o teste dá para ver a instância em **EC2 → Instâncias**, com o nome `queimadas-teste-fumaca`. Ela deve terminar como **Encerrada** (Terminated).

Depois do teste:

- Copie o resultado (AMI aceita e situação do Session Manager) para a D-3.11 em `docs/decisoes.md`.
- Confira que nada ficou ligado (prova do CA-3.3):

```bash
aws ec2 describe-instances \
  --filters Name=instance-state-name,Values=pending,running,stopping,stopped \
  --query 'Reservations[].Instances[].InstanceId' --output text
```

Saída esperada: nada (linha vazia).

## Passo 6 — API local contra os recursos reais

Terminal 1:

```bash
make api
```

Na primeira linha aparece `{"evento": "api_iniciada", ..., "municipios": 144, ...}`. A API leu a malha do S3 e está pronta em `http://localhost:8000`. Deixe esse terminal aberto: cada requisição gera uma linha de log em JSON.

Terminal 2 (prova do CA-3.6):

```bash
source .venv/bin/activate
python -m cliente.queimadas_cli enviar --inicio 2024-01-01 --fim 2024-12-31 --repetir 3
```

Saída esperada:

```
Idempotency-Key: 5f0c…
envio 1: HTTP 202 pedido_id=… status=RECEBIDO
envio 2: HTTP 200 pedido_id=<o mesmo> status=RECEBIDO
envio 3: HTTP 200 pedido_id=<o mesmo> status=RECEBIDO
```

O `202` diz "pedido criado". Os dois `200` dizem "esse pedido já existe, aqui está ele": a mesma chave gerou um pedido só.

Conferência:

```bash
set -a; source .env.local; set +a
aws dynamodb scan --table-name "$TABELA_PEDIDOS" --select COUNT          # "Count": 1
aws sqs get-queue-attributes --queue-url "$FILA_TAREFAS_URL" \
  --attribute-names ApproximateNumberOfMessages                         # "144"
python -m cliente.queimadas_cli acompanhar <pedido_id> --max-espera 5     # RECEBIDO: 0/144
```

No console:

- **DynamoDB** → `queimadas-pedidos` → **Explorar itens** mostra 1 item com `tarefas_publicadas = true`.
- **SQS** → `queimadas-tarefas` mostra "Mensagens disponíveis: 144".

Se o banco já tinha pedidos de testes anteriores, o `Count` será maior. Procure o `pedido_id` impresso pelo cliente.

Na Fase 3, ninguém consome essas tarefas: o pedido fica em `RECEBIDO` e as mensagens ficam na fila por até 4 dias. Na Fase 4, os trabalhadores as processam.

> **Cuidado com "Pesquisar mensagens" no console.** O botão **Enviar e receber mensagens → Pesquisar mensagens** faz um `ReceiveMessage` de verdade. Cada pesquisa conta como um recebimento e, depois de 5, a mensagem vai para a DLQ. Para contar mensagens, use o número "Mensagens disponíveis" ou o comando acima.

## Passo 7 — Remover e recriar a stack (prova do R6)

```bash
make remover-dados      # o mesmo que: bash scripts/remover_dados.sh
```

O script mostra o que vai apagar e pede que você digite `queimadas-dados`. Depois:

1. Esvazia os dois buckets, inclusive versões antigas, se alguém tiver ligado o versionamento. O CloudFormation não apaga bucket com arquivos.
2. Apaga a stack.
3. Espera o fim e tira os nomes do `.env.local`.

**Tudo o que estava nas tabelas e filas é perdido.**

Recriar:

```bash
make implantar-dados
make enviar-dados
```

Para o CA-3.2, guarde o print da aba **Eventos**:

- da remoção: `DELETE_IN_PROGRESS` → `DELETE_COMPLETE`. Depois de apagada, a pilha só aparece com o filtro **Excluídas** (Deleted);
- da nova criação: `CREATE_COMPLETE`.

## Como conferir a DLQ

```bash
aws sqs get-queue-attributes --queue-url "$(aws sqs get-queue-url --queue-name queimadas-tarefas-dlq --query QueueUrl --output text)" \
  --attribute-names ApproximateNumberOfMessages
```

No console: **SQS** → `queimadas-tarefas-dlq` → "Mensagens disponíveis". Deve ser 0. Mensagem na DLQ quer dizer que uma tarefa falhou 5 vezes. Na Fase 4, o trabalhador também publica o evento `municipio_falhou`.

## O que cobra quando está parado

| Recurso | Cobra parado? | Ordem de grandeza |
| --- | --- | --- |
| S3 | Só o armazenamento | ~26 MB de dados = menos de 1 centavo de dólar por mês |
| DynamoDB sob demanda | Só o armazenamento (e cada leitura e escrita, quando há uso) | Tabelas de poucos KB: praticamente zero |
| SQS | Só as chamadas | Sem trabalhador ligado, zero. Na Fase 4, cada trabalhador parado faz 3 chamadas por minuto (long polling) |
| EC2 do teste de fumaça | Só enquanto existe | O script encerra a instância no fim |

Por isso a stack de dados pode ficar de pé até depois da apresentação. O que pesa no crédito é a stack de aplicação da Fase 5 (ALB e EC2, que cobram por hora). Ela é removida no fim de cada sessão com `make pausar`.

## Erros comuns

### `ExpiredToken` ou "a AWS CLI não conseguiu usar as credenciais"

A sessão do lab acabou ou o `~/.aws/credentials` é de uma sessão anterior. Siga os Passos 1 e 2 do `00-learner-lab-e-cli.md`.

### A pilha ficou em `ROLLBACK_COMPLETE`

A primeira criação falhou e o CloudFormation desfez tudo. O motivo aparece na aba **Eventos**, na primeira linha `CREATE_FAILED`. Uma pilha nesse estado não aceita `deploy`. Rode `make remover-dados` para apagá-la, corrija o problema e rode `make implantar-dados` de novo.

### `queimadas-processamento-<conta> already exists`

Já existe um bucket com esse nome. Provavelmente sobrou de uma stack apagada à mão, sem esvaziar. Não apague pelo console: avise a equipe e confira em **S3 → Buckets** de quem é.

### A API não sobe: `Não consegui ler s3://…/dados/malha/municipios_pa.geojson`

Falta o Passo 4 (`make enviar-dados`) ou a stack foi recriada e os dados ainda não foram reenviados.

### A API não sobe: `Faltam FILA_TAREFAS_URL, BUCKET_PROCESSAMENTO`

Não existe `.env.local` ou ele está sem os nomes. Rode `make implantar-dados`, que regrava o arquivo.

### `AccessDenied` ou `UnauthorizedOperation`

O Learner Lab bloqueia algumas ações e regiões. Confira a região (`aws configure get region` deve responder `us-east-1`). Se o erro for no teste de fumaça, ele mesmo já tenta o Amazon Linux 2023. Registre o erro na D-3.11.
