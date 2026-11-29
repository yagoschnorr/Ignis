# Guia 03 — Stack de aplicação: EC2, ALB e Auto Scaling (Fase 5)

No fim deste guia, a API e os trabalhadores estão em instâncias EC2, uma de cada em `us-east-1a` e em `us-east-1b`. Um pedido de 2024 enviado ao endereço do ALB termina em `CONCLUIDO`, e o front-end abre pelo mesmo endereço.

**Tempo:** cerca de 40 minutos na primeira vez. A criação da stack leva de 5 a 10 minutos.
**Custo:** cobra por hora enquanto a stack está de pé: o ALB, 2 t3.micro, 2 t3.small, os volumes e os IPv4 públicos (valores da calculadora em `docs/custos.md`). **Remova a stack no fim de cada sessão** (seção [Remover a stack](#remover-a-stack)). O ALB cobra por hora mesmo sem uso.

> Nada é criado à mão no console. Tudo sai do `infra/cloudformation/app.yaml`. O console serve só para **conferir**.
>
> Este guia usa só a AWS CLI (`aws cloudformation deploy` e `delete-stack`). Os alvos `make implantar`, `make religar` e `make pausar` fazem o mesmo, de forma automática.

**Antes de começar:**

- [ ] Learner Lab ligado e `~/.aws/credentials` desta sessão (`00-learner-lab-e-cli.md`, Passos 1 a 4).
- [ ] Chave `~/.ssh/labsuser.pem` baixada (`00-learner-lab-e-cli.md`, Passo 5). Só é necessária para o SSH; o Session Manager não usa chave.
- [ ] Stack de dados de pé, com os dados no S3 (`01-stack-de-dados.md`):

  ```bash
  aws cloudformation describe-stacks --stack-name queimadas-dados --query 'Stacks[0].StackStatus' --output text
  # CREATE_COMPLETE ou UPDATE_COMPLETE
  set -a; source .env.local; set +a
  aws s3 ls "s3://$BUCKET_PROCESSAMENTO/dados/malha/"     # municipios_pa.geojson
  ```

- [ ] Nenhum trabalhador local rodando (`make trabalhador` da Fase 4). Senão, ele disputa as tarefas com as instâncias e o teste não prova nada.
- [ ] Em todo terminal deste guia, as chamadas da CLI com prazo e tentativas (C-8):

  ```bash
  export AWS_RETRY_MODE=standard AWS_MAX_ATTEMPTS=4 AWS_REGION=us-east-1
  ```

---

## O que a stack cria

```
                        internet
                            │  porta 80
                ┌───────────▼───────────┐
                │   ALB  queimadas-alb   │   security group alb: 80 de qualquer lugar
                └─────┬─────────────┬───┘
        porta 8000    │             │     health check GET /saude a cada 10 s
   ┌──────────────────▼──┐     ┌────▼────────────────┐
   │ us-east-1a          │     │ us-east-1b          │   VPC 10.20.0.0/16
   │ sub-rede 10.20.1.0  │     │ sub-rede 10.20.2.0  │   (2 sub-redes públicas)
   │                     │     │                     │
   │  [API]  t3.micro    │     │  [API]  t3.micro    │ ← ASG queimadas-api (2/2/2)
   │  [trab] t3.small    │     │  [trab] t3.small    │ ← ASG queimadas-trabalhadores (2/4/2)
   └──────────┬──────────┘     └──────────┬──────────┘
              └──────── Internet Gateway ─┘
                            │
             S3, SQS, DynamoDB (stack queimadas-dados)
```

A API e os trabalhadores não se falam diretamente. A API publica tarefas na fila `tarefas`; os trabalhadores buscam lá e devolvem eventos na fila `eventos`; o consumidor de eventos, que roda junto da API, atualiza o pedido (CA-5.3).

| Recurso (`app.yaml`) | O que é | Por que está aqui |
| --- | --- | --- |
| **VPC** (`Vpc`) | Rede privada virtual: um bloco de endereços (`10.20.0.0/16`) só do projeto | Isola as instâncias de outras redes da conta |
| **Sub-rede** (`SubRedeA`, `SubRedeB`) | Fatia da VPC presa a **uma** zona de disponibilidade (`us-east-1a` e `us-east-1b`). `MapPublicIpOnLaunch` dá IP público a cada instância | Ter duas zonas é o que permite o sistema sobreviver à queda de uma (R5, teste da Fase 6) |
| **Internet Gateway** (`InternetGateway` + `LigacaoInternetGateway`) | A porta da VPC para a internet | As instâncias precisam baixar pacotes (apt, pip) e falar com S3, SQS e DynamoDB |
| **Tabela de rotas** (`TabelaDeRotas`, `RotaParaInternet`, associações) | Diz para onde vai o tráfego: `0.0.0.0/0` (tudo fora da VPC) vai para o Internet Gateway | É o que torna as sub-redes "públicas" |
| **Sem NAT Gateway** | Um NAT deixaria instâncias sem IP público saírem para a internet | Cobra cerca de US$ 0,045 por hora e por zona. Com IP público, não precisa |
| **Security group** (`SgAlb`, `SgApi`, `SgTrabalhador`) | Firewall de cada instância: só deixa **entrar** o que a regra permite (sair é livre) | `alb`: 80 de qualquer lugar. `api`: 8000 **só do SG do ALB**, 22 só do `AdminCidr`. `trabalhador`: nada entra, exceto 22 do `AdminCidr` (CA-5.4) |
| **ALB** (`Alb`) | Application Load Balancer: o endereço público do sistema, nas duas sub-redes | Distribui as requisições entre as APIs e para de mandar para a que não responde |
| **Listener** (`ListenerHttp`) | "Escuta" a porta 80 do ALB e encaminha para o target group | Sem ele, o ALB não aceita conexões |
| **Target group** (`TargetGroupApi`) | A lista de instâncias da API (porta 8000) e a regra de saúde: `GET /saude` a cada 10 s, prazo de 5 s, 2 acertos para entrar e 2 falhas para sair | O ALB só manda tráfego para alvo `healthy`. A instância que sai tem 30 s para terminar as requisições em andamento (*deregistration delay*) |
| **Launch template** (`ModeloApi`, `ModeloTrabalhador`) | A "receita" de uma instância: AMI (Ubuntu 24.04), tipo, perfil `LabInstanceProfile`, chave `vockey`, security group, IMDSv2 obrigatório, créditos de CPU e o **user data** | O ASG usa a receita sempre que precisa de uma instância nova |
| **Auto Scaling group** (`AsgApiGrupo`, `AsgTrabalhadoresGrupo`) | Mantém o número de instâncias pedido, espalhadas pelas duas sub-redes. Se uma morre, cria outra | API: 2/2/2 com health check **ELB** (instância que não responde `/saude` é trocada). Trabalhadores: mínimo 2, máximo 4, desejado 2, health check **EC2** (máquina ligada) |
| **User data** | Roteiro que a instância roda **uma vez**, como root, no primeiro boot | Instala e liga o serviço (próxima seção) |
| **`LabInstanceProfile`** | Perfil de instância que já existe no Learner Lab, ligado ao papel `LabRole` | Dá à instância acesso a S3, SQS e DynamoDB **sem credencial nenhuma**. O lab não deixa criar papéis, por isso o `app.yaml` não tem nada de IAM |
| **IMDSv2 obrigatório** (`HttpTokens: required`) | O serviço de metadados (`169.254.169.254`) só responde com um token de sessão | Protege as credenciais temporárias do papel contra ataques de SSRF (R8, CA-5.8) |

### Por que duas zonas

Uma zona de disponibilidade é um ou mais data centers com energia e rede próprias. Com uma API e um trabalhador em cada zona, a queda de uma zona inteira deixa a outra atendendo: o ALB tira os alvos mortos e os trabalhadores que restam continuam lendo a mesma fila. O teste de falha da Fase 6 derruba uma zona de propósito. Por isso as zonas são fixas no template.

### Como o código chega na instância

1. `scripts/publicar_artefato.sh` empacota o commit atual em `app-<sha>.tar.gz` e envia para o bucket de artefatos. O pacote leva `comum/`, os dois serviços, o build do front (`frontend/dist`) e os roteiros `infra/user-data/`.
2. O user data do launch template é só um **arranque** curto. O CloudFormation não lê arquivos do repositório, e o Ubuntu não traz a AWS CLI. O arranque instala o Python, cria o venv com o boto3, baixa o pacote do S3 com o papel da instância e o extrai em `/opt/queimadas`.
3. O arranque roda o roteiro completo que veio no pacote:
   - `infra/user-data/api.sh` ou `worker.sh` descobre o id da instância e a zona pelo IMDSv2;
   - cria o usuário `queimadas`, instala as dependências e escreve `/etc/queimadas.env`, só com nomes de recursos;
   - liga os serviços systemd;
   - grava `/var/log/queimadas-pronto`.

| Instância | Serviços systemd | O que roda |
| --- | --- | --- |
| API | `queimadas-api` | `uvicorn servico_entrada.app:app` na porta 8000 (API + front) |
| API | `queimadas-eventos` | `python -m servico_entrada.consumidor_eventos` |
| Trabalhador | `queimadas-worker` | `python -m servico_processamento.main` (supervisor + 1 consumidor por vCPU) |

Todos com `Restart=always`: se o processo cair, o systemd o sobe de novo em 2 s. No `systemctl stop` ou quando o Auto Scaling encerra a instância, o trabalhador recebe `SIGTERM`, termina a tarefa atual e sai. O `TimeoutStopSec=70` dá essa folga antes do `SIGKILL`.

---

## Passo 1 — Commit e publicar o artefato

O nome do pacote é o sha do commit. Por isso o script **recusa** publicar se houver alteração não commitada em `comum/`, `servico_entrada/`, `servico_processamento/`, `infra/user-data/` ou `frontend/`. Mudanças em `docs/` não atrapalham.

```bash
git status --short          # o código tem de estar commitado
bash scripts/publicar_artefato.sh
```

Saída esperada (a última linha é a que importa):

```
Gerando o build do front-end (npm ci && npm run build)...
...
Empacotando app-1a2b3c4.tar.gz...
  392K 160 arquivos
Enviando para s3://queimadas-artefatos-…/app-1a2b3c4.tar.gz...
ARTEFATO_VERSAO=1a2b3c4
```

Se a versão já está no bucket, o script não envia de novo e imprime a mesma última linha. Guarde a versão numa variável:

```bash
VERSAO=$(bash scripts/publicar_artefato.sh | tail -1 | cut -d= -f2)
echo "$VERSAO"
```

## Passo 2 — Criar a stack

O `AdminCidr` é o IP público da sua rede, o único que poderá abrir a porta 22:

```bash
MEU_IP=$(curl -s --max-time 5 --retry 3 https://checkip.amazonaws.com)
echo "$MEU_IP"              # ex.: 177.10.20.30
```

> O IP de casa muda de vez em quando (e o da universidade é outro). Se o SSH parar de responder, rode o deploy de novo com o IP novo. Só as regras dos security groups mudam; as instâncias continuam as mesmas.

Crie a stack (o comando espera terminar):

```bash
date +%T
aws cloudformation deploy \
  --stack-name queimadas-app \
  --template-file infra/cloudformation/app.yaml \
  --parameter-overrides ArtefatoVersao="$VERSAO" AdminCidr="$MEU_IP/32" \
  --no-fail-on-empty-changeset
date +%T
```

Não precisa de `--capabilities CAPABILITY_IAM`, porque a stack não cria nada de IAM. Os outros parâmetros (`AmiId`, `TipoApi`, `TipoTrabalhador`, `CreditosCpu`) ficam no padrão.

### Acompanhar pela aba Events

No console: **CloudFormation → Stacks → `queimadas-app` → aba Events**. A lista mais recente fica no topo. A ordem típica:

1. `Vpc`, `InternetGateway` → `CREATE_COMPLETE` em segundos;
2. sub-redes, rotas, security groups;
3. `Alb` → leva de 2 a 4 minutos (o mais demorado);
4. `TargetGroupApi`, `ListenerHttp`, launch templates;
5. `AsgApiGrupo`, `AsgTrabalhadoresGrupo`: o ASG é criado e começa a lançar as instâncias;
6. `queimadas-app` → `CREATE_COMPLETE`.

Para CA-5.1, anote os horários do primeiro e do último evento, ou tire um print da aba. Pela CLI:

```bash
aws cloudformation describe-stack-events --stack-name queimadas-app \
  --query 'StackEvents[].[Timestamp, LogicalResourceId, ResourceStatus, ResourceStatusReason]' --output table | head -40
```

> **`CREATE_COMPLETE` não quer dizer sistema pronto.** O CloudFormation termina quando os ASGs **existem**, mas as instâncias ainda estão instalando. Conte mais uns 3 a 5 minutos (os trabalhadores instalam geopandas e matplotlib). Se algo falhar, a stack volta (`ROLLBACK_COMPLETE`): o motivo está na primeira linha `CREATE_FAILED` da aba Events.

### As saídas

```bash
aws cloudformation describe-stacks --stack-name queimadas-app --query 'Stacks[0].Outputs' --output table
```

| Saída | Exemplo |
| --- | --- |
| `UrlAlb` | `http://queimadas-alb-123456789.us-east-1.elb.amazonaws.com` |
| `DnsAlb` | `queimadas-alb-123456789.us-east-1.elb.amazonaws.com` |
| `AsgApi` / `AsgTrabalhadores` | `queimadas-api` / `queimadas-trabalhadores` |
| `TargetGroupArn` | `arn:aws:elasticloadbalancing:us-east-1:…:targetgroup/queimadas-api/…` |

```bash
URL_ALB=$(aws cloudformation describe-stacks --stack-name queimadas-app \
  --query "Stacks[0].Outputs[?OutputKey=='UrlAlb'].OutputValue" --output text)
TG_ARN=$(aws cloudformation describe-stacks --stack-name queimadas-app \
  --query "Stacks[0].Outputs[?OutputKey=='TargetGroupArn'].OutputValue" --output text)
```

> O DNS do ALB **muda** toda vez que a stack é recriada (RNF-5.4). Não anote à mão: leia da saída.

## Passo 3 — Conferir instâncias e saúde (CA-5.2)

Instâncias por papel e zona:

```bash
aws ec2 describe-instances \
  --filters Name=tag:projeto,Values=queimadas Name=instance-state-name,Values=pending,running \
  --query 'Reservations[].Instances[].[Tags[?Key==`papel`]|[0].Value, Placement.AvailabilityZone, InstanceId, InstanceType, State.Name, PublicIpAddress]' \
  --output table
```

Esperado: 4 linhas, `api` e `trabalhador` em `us-east-1a` e de novo em `us-east-1b`.

Saúde no target group:

```bash
aws elbv2 describe-target-health --target-group-arn "$TG_ARN" \
  --query 'TargetHealthDescriptions[].[Target.Id, TargetHealth.State, TargetHealth.Reason]' --output table
```

| Estado | Quer dizer |
| --- | --- |
| `initial` | Ainda instalando ou ainda não respondeu 2 vezes. Normal nos primeiros minutos |
| `healthy` | Respondeu `/saude` 2 vezes seguidas: recebe tráfego |
| `unhealthy` | Errou 2 vezes. Passado o período de carência (300 s), o ASG troca a instância. Veja [Erros comuns](#erros-comuns) |

No console: **EC2 → Grupos de destino → `queimadas-api` → Destinos**, e **EC2 → Grupos do Auto Scaling** (os dois grupos, com 2 instâncias cada).

## Passo 4 — Entrar numa instância

### Pelo Session Manager (recomendado)

Não precisa de chave nem de porta 22 aberta: o agente do SSM, que já vem no Ubuntu, conversa com a AWS pelo papel da instância.

1. Console → **EC2 → Instâncias** → marque uma instância `queimadas-api`.
2. **Conectar** → aba **Session Manager** → **Conectar**.
3. Abre um terminal no navegador, como `ssm-user`. Vire root para ler os logs:

   ```bash
   sudo -i
   cat /var/log/queimadas-pronto      # versão do artefato: instalação terminou
   ```

Repita para uma instância `queimadas-trabalhador`.

> Se o botão Conectar disser que a instância não está ligada ao SSM, espere 1 ou 2 minutos depois do boot. O agente demora para registrar.

### Por SSH com `labsuser.pem`

Só funciona do IP que foi para o `AdminCidr`. O usuário da AMI Ubuntu é `ubuntu`:

```bash
ssh -i ~/.ssh/labsuser.pem ubuntu@<PublicIpAddress do Passo 3>
sudo -i
```

> Nunca copie o `labsuser.pem` para a instância, para o repositório ou para a IA.

## Passo 5 — Ler os logs

Cada papel tem os **seus** serviços. O `queimadas-worker` não existe na instância da API, e vice-versa. Rodar o comando na instância errada dá `-- No entries --` no `journalctl` e `Unit … could not be found` no `systemctl`. Para saber em qual você está, use `cat /etc/queimadas.env` (o `INSTANCIA_ID`) ou a última linha do log de instalação ("instalação da API concluída" ou "instalação do trabalhador concluída").

Em qualquer instância (como root):

```bash
tail -50 /var/log/queimadas-instalacao.log      # instalação (arranque + api.sh ou worker.sh)
cat /etc/queimadas.env                          # só nomes de recursos
```

Na instância **`queimadas-api`** (`-f` acompanha ao vivo; `-o cat` mostra só a mensagem, as linhas JSON do RNF-4.2):

```bash
systemctl status queimadas-api queimadas-eventos     # active (running)
journalctl -u queimadas-api -f -o cat                # GET /saude do ALB a cada poucos segundos, status 200
journalctl -u queimadas-eventos -f -o cat            # consumidor_eventos_iniciado; depois, um evento por município
```

Na instância **`queimadas-trabalhador`**:

```bash
systemctl status queimadas-worker                    # active (running)
journalctl -u queimadas-worker -f -o cat             # supervisor, consumidores e, durante um pedido, as tarefas
```

Filtros úteis (`grep '^{'` descarta as linhas que não são JSON):

```bash
journalctl -u queimadas-worker -o cat --since "10 min ago" | grep '^{' | grep '"nivel": "error"'
journalctl -u queimadas-worker -o cat | grep '"cod_ibge": "1507300"'
```

Os eventos (`tarefa`, `consolidado`, `consumidor_morreu`…) são os mesmos do guia 02, seção "Como ler os logs". Na AWS, o `instancia_id` é o `i-…` da instância e o `az` é a zona real.

## Passo 6 — Primeiro só os trabalhadores: pedido pela API local

Este passo prova os trabalhadores no EC2 sem depender do ALB. Também serve se as instâncias da API ainda estiverem `unhealthy`. No seu computador, em dois terminais:

```bash
make api          # terminal 1
make eventos      # terminal 2
```

Num terceiro:

```bash
source .venv/bin/activate
python -m cliente.queimadas_cli enviar --inicio 2024-01-01 --fim 2024-12-31
python -m cliente.queimadas_cli acompanhar <pedido_id>
```

O pedido conclui sem nenhum trabalhador local. No front local (`http://localhost:8000/#/pedidos/<pedido_id>`), as zonas aparecem como `us-east-1a` e `us-east-1b` com `i-…` das instâncias. Nos logs `journalctl -u queimadas-worker` das duas instâncias aparecem as tarefas.

Desligue os dois terminais (Ctrl+C) antes do próximo passo. O consumidor de eventos das instâncias assume os eventos (os dois juntos também funcionariam, porque o tratamento é idempotente).

## Passo 7 — Pedido de 2024 pelo ALB e front (CA-5.5 e CA-5.6)

```bash
curl -s --max-time 10 "$URL_ALB/saude"          # {"status": "ok", "instancia_id": "i-…", "az": "us-east-1a"}
for i in 1 2 3 4; do curl -s --max-time 10 "$URL_ALB/saude"; echo; done   # o ALB alterna entre as zonas

export QUEIMADAS_URL="$URL_ALB"
python -m cliente.queimadas_cli enviar --inicio 2024-01-01 --fim 2024-12-31
python -m cliente.queimadas_cli acompanhar <pedido_id>
```

Esperado: `CONCLUIDO: 144/144 municípios` e a duração.

Abra `$URL_ALB` no navegador (`echo "$URL_ALB"`). O front-end abre na tela inicial (CA-5.6). Abra o pedido no histórico e confira as duas zonas no acompanhamento.

> O ALB é **HTTP** (porta 80), sem HTTPS. Se o navegador forçar `https://`, digite o endereço com `http://` explícito.

## Passo 8 — Provas dos critérios de segurança

**CA-5.4, security groups:**

```bash
aws ec2 describe-security-groups --filters Name=tag:projeto,Values=queimadas \
  --query 'SecurityGroups[].{nome: GroupName, regras: IpPermissions[].{porta: FromPort, de_ip: IpRanges[].CidrIp, de_sg: UserIdGroupPairs[].GroupId}}' \
  --output json
```

Esperado:
- a porta 8000 do SG da API tem só `de_sg` (o id do SG do ALB);
- a porta 22 tem só o seu `/32`;
- o SG do ALB tem só a 80 de `0.0.0.0/0`.

No console: **EC2 → Security groups → `queimadas-sg-*` → Regras de entrada**.

**CA-5.8, IMDSv2:**

```bash
for modelo in queimadas-api queimadas-trabalhador; do
  aws ec2 describe-launch-template-versions --launch-template-name "$modelo" --versions '$Latest' \
    --query 'LaunchTemplateVersions[0].[LaunchTemplateName, LaunchTemplateData.MetadataOptions.HttpTokens]' --output text
done
# queimadas-api          required
# queimadas-trabalhador  required
```

**CA-5.3, serviços separados:** cada papel roda numa instância diferente (Passo 3), e os user data mostram que a API só fala com o SQS e o DynamoDB; ninguém chama o trabalhador por HTTP.

**Créditos de CPU (ponto em aberto da spec):** depois do pedido, anote o saldo dos trabalhadores. A métrica chega a cada 5 minutos:

```bash
aws cloudwatch get-metric-statistics --namespace AWS/EC2 --metric-name CPUCreditBalance \
  --dimensions Name=AutoScalingGroupName,Value=queimadas-trabalhadores \
  --start-time "$(date -u -d '-30 min' +%FT%TZ)" --end-time "$(date -u +%FT%TZ)" \
  --period 300 --statistics Average --output table
```

---

## Atualizar o código

1. Commit da mudança.
2. Publicar o artefato novo e rodar o mesmo deploy com a versão nova:

   ```bash
   VERSAO=$(bash scripts/publicar_artefato.sh | tail -1 | cut -d= -f2)
   aws cloudformation deploy --stack-name queimadas-app \
     --template-file infra/cloudformation/app.yaml \
     --parameter-overrides ArtefatoVersao="$VERSAO" AdminCidr="$MEU_IP/32" \
     --no-fail-on-empty-changeset
   ```

A versão nova muda o user data e o CloudFormation cria uma **versão nova** dos launch templates. A política de *rolling update* dos ASGs troca **uma instância por vez**: cria a nova, espera (5 min na API, 3 nos trabalhadores) e só então encerra a antiga. Sempre fica pelo menos uma de cada no ar. A atualização completa leva de 10 a 15 minutos.

Na sessão seguinte, quando a stack é criada do zero, as instâncias já nascem com a versão publicada. Mudar só o `AdminCidr` altera as regras dos security groups e não troca as instâncias.

## Remover a stack

No fim de **toda** sessão de teste (RNF-5.5):

```bash
aws cloudformation delete-stack --stack-name queimadas-app
aws cloudformation wait stack-delete-complete --stack-name queimadas-app && echo removida
```

Leva de 3 a 6 minutos. A stack de dados (filas, tabelas, buckets, artefatos) continua de pé: os pedidos e resultados não se perdem. Confira que não sobrou instância:

```bash
aws ec2 describe-instances --filters Name=tag:projeto,Values=queimadas Name=instance-state-name,Values=pending,running,stopping \
  --query 'length(Reservations[].Instances[])'
# 0
```

---

## Erros comuns

### `No export named queimadas-dados-… found`

A stack de dados não existe nesta conta, ou tem outro nome. Crie-a (`01-stack-de-dados.md`) e confira as exportações com `aws cloudformation list-exports --query 'Exports[].Name'`.

### `Stack is in ROLLBACK_COMPLETE state and can not be updated`

A primeira criação falhou e o CloudFormation desfez tudo. Leia o motivo na primeira linha `CREATE_FAILED` da aba Events. Depois remova a stack (`delete-stack` + `wait`) e rode o deploy de novo.

### AMI recusada (`not authorized to perform: ec2:RunInstances` ou `ImageId … not allowed`)

O Learner Lab só aceita algumas AMIs e tipos de instância. O padrão do `AmiId` é o Ubuntu 24.04 aceito no teste de fumaça da Fase 3 (D-3.11). Não troque a AMI nem os tipos sem rodar o teste de fumaça de novo. O erro aparece em **EC2 → Grupos do Auto Scaling → grupo → Atividade**, ou pela CLI:

```bash
aws autoscaling describe-scaling-activities --auto-scaling-group-name queimadas-api --max-items 5 \
  --query 'Activities[].[StartTime, StatusCode, StatusMessage]' --output table
```

### `Invalid IAM Instance Profile name` ou `Value (…) for parameter iamInstanceProfile.name is invalid`

O perfil tem de se chamar exatamente `LabInstanceProfile`, como no template. Ele existe em toda conta do Learner Lab; se sumiu, reinicie o lab. **Não** tente criar um perfil ou papel: o lab bloqueia, e a regra do projeto também.

### Alvos `unhealthy` no target group

Por ordem de probabilidade:
1. **Ainda instalando.** Espere o `/var/log/queimadas-pronto` aparecer (Passo 4).
2. **A API não subiu.** `journalctl -u queimadas-api -o cat | tail -30`:
   - `ErroDeConfiguracao`: falta variável em `/etc/queimadas.env`;
   - erro ao ler a malha do S3: faltou `make enviar-dados`.
   O systemd tenta de novo a cada 2 s, e `systemctl status queimadas-api` mostra quantas vezes já reiniciou.
3. **A instalação falhou.** `tail -50 /var/log/queimadas-instalacao.log`: artefato não encontrado (versão errada ou publicar não rodou), erro de rede no apt ou no pip.

Se a instância continuar `unhealthy` por mais de 300 s depois do boot, o ASG a encerra e cria outra. Se isso ficar em ciclo, o problema está na instalação, não na instância.

### Pedido parado em `RECEBIDO` ou com progresso parado

- Confira se os trabalhadores terminaram a instalação (`/var/log/queimadas-pronto`) e se `queimadas-worker` está `active (running)`.
- Os passos de "Erros comuns" do guia 02 (filas, DLQ, `tarefas_publicadas`) valem igual.

### Consumidores morrendo: `consumidor_morreu` com `"codigo_saida": -9`

`-9` é `SIGKILL`. Se ninguém rodou `kill -9`, foi o kernel por falta de memória:

```bash
journalctl -k --since "1 hour ago" | grep -iE "out of memory|killed process"
free -m
```

A tarefa do processo morto volta para a fila depois de 30 s (`receive_count` 2), e o pedido conclui, mas mais devagar. No front, a zona fica "Sem resposta" nesse intervalo. Foi o que aconteceu no primeiro teste da Fase 5, com o cálculo da densidade usando mais de 700 MB por processo (D-5.5).

### `You have requested more instances than your current instance limit` / limite de vCPU

O Learner Lab permite no máximo 9 instâncias e 32 vCPU ao mesmo tempo. A stack usa 4 (até 6 se o ASG dos trabalhadores crescer). Procure sobras, por exemplo do teste de fumaça ou de uma stack antiga:

```bash
aws ec2 describe-instances --filters Name=instance-state-name,Values=pending,running \
  --query 'Reservations[].Instances[].[InstanceId, InstanceType, Tags[?Key==`Name`]|[0].Value]' --output table
```

### "Falha ao conectar à sua instância: Erro ao estabelecer conexão SSH"

Você está na aba **EC2 Instance Connect** da tela Conectar, que o console abre primeiro. Ela faz SSH na porta 22 a partir de servidores da AWS, e a porta 22 só aceita o `AdminCidr` (CA-5.4). A recusa é o security group funcionando. Use a aba **Session Manager** (Passo 4). Não abra a porta 22 para outros endereços.

### SSH não conecta (`Connection timed out`)

O seu IP mudou desde o deploy. Rode o deploy de novo com o `MEU_IP` atual, ou use o Session Manager.

### `ExpiredToken` ou `explicit deny … voc-cancel-cred`

A sessão do Learner Lab acabou (4 horas) e as credenciais foram cortadas. Abra uma sessão nova e atualize o `~/.aws/credentials` (`00-learner-lab-e-cli.md`, Passos 1 a 4). Quando a sessão acaba, o lab **para** as instâncias, mas não remove a stack: na sessão seguinte, remova e crie de novo, porque as instâncias religadas e o DNS do ALB não valem mais como teste limpo.
