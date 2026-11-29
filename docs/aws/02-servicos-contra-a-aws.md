# Guia 02 — Serviços locais contra a AWS (Fase 4)

No fim deste guia, um pedido de 2024 termina em `CONCLUIDO`, processado por dois trabalhadores no seu computador, que simulam duas instâncias, contra a stack de dados real. Você também terá visto um trabalhador morrer com `kill -9` no meio do cálculo e o outro terminar o serviço.

**Tempo:** cerca de 30 minutos.
**Custo:** centavos de dólar. São só chamadas ao SQS, ao DynamoDB e ao S3; nenhuma instância é criada.

> Nada é criado à mão no console. O console serve só para **conferir** filas, tabelas e arquivos.

**Antes de começar:**

- [ ] Learner Lab ligado e `~/.aws/credentials` desta sessão (`00-learner-lab-e-cli.md`, Passos 1 a 4).
- [ ] Stack de dados de pé, com os dados no S3 (`01-stack-de-dados.md`):

  ```bash
  aws cloudformation describe-stacks --stack-name queimadas-dados --query 'Stacks[0].StackStatus' --output text
  # CREATE_COMPLETE ou UPDATE_COMPLETE
  set -a; source .env.local; set +a
  aws s3 ls "s3://$BUCKET_PROCESSAMENTO/dados/malha/"     # municipios_pa.geojson
  ```

- [ ] A fila `tarefas` vazia, sem sobras da Fase 3:

  ```bash
  aws sqs get-queue-attributes --queue-url "$FILA_TAREFAS_URL" \
    --attribute-names ApproximateNumberOfMessages ApproximateNumberOfMessagesNotVisible
  ```

  Se não estiver zerada, esvazie a fila. O comando apaga as **mensagens**, não a fila:

  ```bash
  aws sqs purge-queue --queue-url "$FILA_TAREFAS_URL"
  ```

  > **Espere 60 s depois do `purge-queue` antes de enviar qualquer pedido.** O SQS leva até 1 minuto para esvaziar a fila e, nesse intervalo, **também apaga mensagens que chegarem**. Um pedido enviado logo depois perde parte das tarefas e fica parado em `PROCESSANDO` para sempre: as tarefas somem sem erro e sem ir para a DLQ.

---

## Passo 1 — Entender quem é quem

| Terminal | Comando | Papel | Na AWS (Fase 5) |
| --- | --- | --- | --- |
| 1 | `make api` | API REST (C-6) | `queimadas-api.service` nas t3.micro |
| 2 | `make eventos` | Consumidor da fila `eventos`; único que escreve em `pedidos` | `queimadas-eventos.service` nas t3.micro |
| 3 | `NUM_PROCESSOS=2 make trabalhador` | Trabalhador A: supervisor + 2 consumidores | `queimadas-worker.service` numa t3.small |
| 4 | `NUM_PROCESSOS=2 make trabalhador` | Trabalhador B: outra "instância" | a outra t3.small, na outra zona |

Cada `make trabalhador` tem `instancia_id` próprio (`local-<máquina>-<pid do supervisor>`). Por isso a tabela `trabalhadores` mostra duas "instâncias".

O caminho de um pedido (seção 2 do `PLANO.md`):

1. A API grava o pedido e publica 144 tarefas na fila `tarefas`.
2. Cada consumidor pega 1 tarefa e cumpre as etapas na ordem:
   1. confere `resultados`;
   2. calcula e grava o PNG;
   3. grava o resultado;
   4. envia `municipio_concluido`;
   5. **só então** apaga a mensagem.
3. O consumidor de eventos soma o código ao conjunto do pedido. Com 144 códigos, envia a tarefa `consolidar`.
4. Um trabalhador consolida (resumo JSON e CSV, mapa do Pará e `publico/`) e envia `pedido_consolidado`.
5. O consumidor de eventos marca o pedido como `CONCLUIDO`.

## Passo 2 — Subir os quatro processos

Em cada terminal, na raiz do repositório:

```bash
make api                                                  # terminal 1
make eventos                                              # terminal 2
NUM_PROCESSOS=2 make trabalhador 2>&1 | tee trabalhador-a.log   # terminal 3
NUM_PROCESSOS=2 make trabalhador 2>&1 | tee trabalhador-b.log   # terminal 4
```

O `tee` guarda o log num arquivo para as contas do Passo 5. Os arquivos `*.log` não são versionados; apague depois.

Na partida, cada consumidor baixa os dados do S3 para `/tmp/queimadas/` e escreve `{"evento": "dados_prontos", ..., "arquivos_baixados": 24, ...}`. Na segunda vez, `arquivos_baixados` é 0, porque o ETag não mudou.

## Passo 3 — Enviar e acompanhar um pedido de 2024

Num quinto terminal:

```bash
source .venv/bin/activate
python -m cliente.queimadas_cli enviar --inicio 2024-01-01 --fim 2024-12-31
python -m cliente.queimadas_cli acompanhar <pedido_id>
```

Saída esperada do `acompanhar`:

```
RECEBIDO: 0/144 municípios
PROCESSANDO: 3/144 municípios
...
CONSOLIDANDO: 144/144 municípios
CONCLUIDO: 144/144 municípios
Duração: 41.3 s
```

**Acompanhe no console enquanto roda:**

| Onde | O que ver |
| --- | --- |
| **SQS** → `queimadas-tarefas` | "Mensagens disponíveis" cai de 144 para 0. "Mensagens em trânsito" fica perto de 4: são as tarefas que os 4 consumidores estão processando agora, invisíveis para os outros |
| **SQS** → `queimadas-eventos` | Sobe e desce rápido: o consumidor de eventos trata até 10 por vez |
| **DynamoDB** → `queimadas-resultados` → Explorar itens | Os itens do pedido aparecendo, com `instancia_id`, `pid` e `receive_count` |
| **DynamoDB** → `queimadas-trabalhadores` | Um item por trabalhador, com `processos`, `tarefas_em_andamento` e `atualizado_em` mudando a cada 10 s |
| **DynamoDB** → `queimadas-pedidos` | `status`, `municipios_concluidos` crescendo e, no fim, `chaves_resultado` |

> Não use **Pesquisar mensagens** na fila `tarefas`: cada pesquisa conta como recebimento e pode mandar tarefas para a DLQ (guia 01).

## Passo 4 — `kill -9` num trabalhador no meio do pedido

Envie outro pedido e, com o progresso em torno de 40/144, derrube o trabalhador B inteiro, como se a instância caísse:

```bash
grep '"supervisor_iniciado"' trabalhador-b.log       # anote o "pid" do supervisor B
pkill -9 -P <pid_do_supervisor>; kill -9 <pid_do_supervisor>
```

O que acontece:

1. As tarefas que B estava calculando **não foram apagadas** da fila. Elas aparecem em "Mensagens em trânsito".
2. Ninguém mais renova a visibilidade dessas mensagens. Em até 30 s elas voltam a "Mensagens disponíveis".
3. O trabalhador A as recebe de novo, com `receive_count` 2, e termina o pedido.
4. O item de B em `trabalhadores` para de ser atualizado. O `atualizado_em` fica velho e, depois de alguns minutos, o TTL apaga o item.

Conferência depois do `CONCLUIDO` (substitua `<id>`):

```bash
aws dynamodb query --table-name "$TABELA_RESULTADOS" \
  --key-condition-expression "pedido_id = :p" \
  --expression-attribute-values '{":p": {"S": "<id>"}}' --select COUNT     # "Count": 144 (CA-4.2)
aws sqs get-queue-attributes --queue-url "$(aws sqs get-queue-url --queue-name queimadas-tarefas-dlq --query QueueUrl --output text)" \
  --attribute-names ApproximateNumberOfMessages                            # "0"
```

Para ver quais municípios foram terminados por A depois da queda de B:

```bash
grep '^{' trabalhador-a.log | jq -c 'select(.evento=="tarefa" and .etapa==5 and .receive_count>1) | {cod_ibge, receive_count}'
```

**Variante: duas zonas (4B.3).** Com os trabalhadores ligados como `AZ=us-east-1a … make trabalhador` e `AZ=us-east-1b … make trabalhador`, derrube a zona 1b sem depender do log. O laço procura o processo pelo `AZ` gravado no ambiente dele:

```bash
for p in $(pgrep -f "servico_processamento.main"); do
  if tr '\0' '\n' < /proc/$p/environ 2>/dev/null | grep -qx "AZ=us-east-1b"; then
    echo "derrubando $p e os filhos"; pkill -9 -P "$p"; kill -9 "$p"
  fi
done
```

**Variante: matar só um consumidor.** Faça `kill -9 <pid>` com o `pid` de uma linha `"evento": "tarefa"`. O supervisor percebe em até 5 s, escreve `consumidor_morreu` e cria outro processo (`consumidor_criado`). A tarefa interrompida volta para a fila depois de 30 s.

**Versão automatizada (CA-4.7):** com a fila `tarefas` vazia e sem trabalhadores ligados, rode `make teste-integracao`. O teste:

1. sobe o trabalhador A;
2. mata A com `kill -9` no meio da tarefa de São Félix do Xingu (2020–2024);
3. sobe o trabalhador B e confere que B termina a tarefa depois do visibility timeout;
4. apaga o que gravou.

## Passo 5 — Conferir o resultado

```bash
aws s3 ls "s3://$BUCKET_PROCESSAMENTO/resultados/<id>/"        # resumo.json, resumo.csv, mapa_para.png (CA-4.3)
aws s3 ls "s3://$BUCKET_PROCESSAMENTO/publico/"                # mapa_atual.png e mapa_atual.json
# CA-4.4: soma do CSV = total do pedido
aws s3 cp "s3://$BUCKET_PROCESSAMENTO/resultados/<id>/resumo.csv" - | awk -F, 'NR>1 {s+=$NF} END {print s}'
curl -s localhost:8000/relatorios/<id> | jq '.status, .progresso'
```

**Links pré-assinados (CA-4.11):**

```bash
curl -s localhost:8000/relatorios/<id>/resultado | jq -r '.links.csv, .links.mapa_para, .municipios[0].mapa_url'
```

Abra cada link no navegador: o CSV baixa e o PNG aparece. Os links valem 15 minutos. Depois disso, o S3 responde `AccessDenied` / `Request has expired`.

Para baixar tudo de uma vez:

```bash
python -m cliente.queimadas_cli baixar <id> --destino resultados
```

**Mapa público:** `curl -s localhost:8000/mapa-publico | jq`. Repetido em menos de 60 s, a resposta vem do cache da API: o `gerado_em` é o mesmo.

Quantas tarefas cada trabalhador fez (anote na D-4.10):

```bash
for f in trabalhador-a.log trabalhador-b.log; do
  echo "$f: $(grep '^{' $f | jq -c 'select(.evento=="tarefa" and .etapa==5)' | wc -l) tarefas"
done
```

## Como ler os logs

Cada linha é um JSON (RNF-4.2):

```json
{"instante": "...", "nivel": "info", "evento": "tarefa", "etapa": 2, "pedido_id": "...", "cod_ibge": "1507300",
 "instancia_id": "local-yago-12345", "pid": 12346, "receive_count": 1, "total_focos": 7356, "duracao_ms": 3812}
```

| `evento` | Quando |
| --- | --- |
| `tarefa` com `etapa` 1 a 5 | Cada passo de RF-4.3. Na etapa 1, `resultado_ja_existia: true` quer dizer mensagem repetida |
| `visibilidade_renovada` | A cada 10 s numa tarefa longa |
| `tarefa_falhou` | Erro: a mensagem fica e volta em 30 s |
| `falha_avisada` | 5º recebimento com erro: `municipio_falhou` ou `consolidacao_falhou` enviado |
| `consolidado` | Fim da consolidação |
| `consumidor_morreu` / `consumidor_criado` | O supervisor recriou um processo |
| `evento` (no terminal 2) | Cada evento tratado, com `situacao`: `progresso 57/144`, `consolidar enviada`, `concluido`, `ignorado` (repetido ou atrasado) |

Filtros úteis (as linhas que não são JSON, como os tracebacks, são descartadas pelo `grep '^{'`):

```bash
grep '^{' trabalhador-a.log | jq -c 'select(.nivel=="error")'
grep '^{' trabalhador-a.log | jq -c 'select(.cod_ibge=="1507300")'
```

## A DLQ e o redrive

Uma tarefa que falha 5 vezes vai para `queimadas-tarefas-dlq`, e o pedido vai para `FALHOU` com o erro em `GET /relatorios/{id}` (campo `erro`).

**Conferir:** no console, **SQS** → `queimadas-tarefas-dlq` → "Mensagens disponíveis". Para ver o conteúdo sem tirar a mensagem da DLQ, use **Enviar e receber mensagens** → **Pesquisar mensagens**. Na DLQ não há o risco de mandar para outra DLQ.

**Redrive (devolver para a fila de origem), depois de corrigir a causa:**

- Console: **SQS** → `queimadas-tarefas-dlq` → **Iniciar redirecionamento de DLQ** (*Start DLQ redrive*) → "Redirecionar para fila de origem".
- CLI:

  ```bash
  DLQ_ARN=$(aws sqs get-queue-attributes --queue-url "$(aws sqs get-queue-url --queue-name queimadas-tarefas-dlq --query QueueUrl --output text)" \
    --attribute-names QueueArn --query Attributes.QueueArn --output text)
  aws sqs start-message-move-task --source-arn "$DLQ_ARN"
  ```

Atenção: `FALHOU` é final (C-2). Refazer as tarefas grava os resultados, mas o pedido continua `FALHOU`. Para ter o relatório, envie um pedido novo.

## Desligar

Ctrl+C em cada terminal.

- O trabalhador para de receber e espera até 60 s cada consumidor terminar a tarefa atual (`supervisor_encerrado`).
- O último heartbeat grava `processos: 0`.
- Se você matar com `kill -9`, as tarefas em andamento voltam para a fila em até 30 s, para quem ligar depois.

## Erros comuns

### `ERRO: faltam FILA_TAREFAS_URL, ...`

O `.env.local` não existe ou está sem os nomes. Rode `make implantar-dados`.

### `Nenhum Parquet em s3://…/dados/focos/` ou `Não consegui ler …/dados/malha/…`

Faltou o `make enviar-dados` depois de criar ou recriar a stack.

### O pedido fica parado em `PROCESSANDO` com 144/144

O consumidor de eventos (terminal 2) está desligado ou não há trabalhador para a tarefa `consolidar`. Ligue os dois e espere: a mensagem continua na fila.

### O pedido fica parado em `PROCESSANDO` com menos de 144 e as filas estão vazias

As tarefas que faltam não estão na fila. Confira o `tarefas_publicadas` do pedido:

```bash
aws dynamodb get-item --table-name "$TABELA_PEDIDOS" --key '{"pedido_id": {"S": "<id>"}}' \
  --consistent-read --query 'Item.[tarefas_publicadas.BOOL, idempotency_key.S]' --output text
```

- **`False`:** a publicação foi interrompida no meio (C-6.1, D-3.6). Repita o envio com a **mesma** chave, que é o segundo valor impresso. A API publica de novo as 144 tarefas, os trabalhadores pulam as que já têm resultado e o pedido termina:

  ```bash
  python -m cliente.queimadas_cli enviar --inicio <data_inicio> --fim <data_fim> --chave <idempotency_key>
  ```

- **`True`:** as tarefas foram publicadas e depois apagadas sem resultado. Quase sempre é um `purge-queue` feito pouco antes ou pouco depois do envio (veja "Antes de começar"). Esse pedido não se recupera. Envie um pedido novo.

### O pedido fica parado em `RECEBIDO`

Nenhum trabalhador está ligado, ou os eventos não estão sendo consumidos. Confira "Mensagens disponíveis" nas filas `tarefas` e `eventos`.

### `ExpiredToken` no meio do teste

A sessão do lab acabou. Atualize `~/.aws/credentials` e reinicie os processos. As mensagens não apagadas voltam sozinhas para a fila.
