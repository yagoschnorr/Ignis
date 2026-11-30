# Guia 05 — Custos e remoção total (Fase 7)

Este guia tem três partes:
- como lançar a estimativa mensal na AWS Pricing Calculator (R7);
- como remover tudo depois da apresentação e conferir no console que não sobrou nada (R6);
- como recriar tudo do zero (CA-7.4).

**Tempo:**
- estimativa: 30 a 40 minutos, sem precisar do Learner Lab;
- remoção: cerca de 10 minutos;
- recriação: 5 a 10 minutos.

> Nada é removido à mão no console. A remoção é só pelo `make remover-tudo`. O console serve para **conferir**.

---

## Parte 1 — Estimativa de custo (R7)

O passo a passo completo, serviço por serviço, está em [`docs/custos.md`](../custos.md), seção 4. Em resumo:

1. Abra <https://calculator.aws/>, clique em **Create estimate** e crie dois grupos: `24x7` e `Horario de uso`.
2. Em cada grupo, lance, sempre em **US East (N. Virginia)**:
   - EC2 (API e trabalhadores);
   - EBS;
   - Elastic Load Balancing;
   - VPC (IPv4 públicos);
   - DynamoDB;
   - SQS;
   - S3, com a transferência de dados.

   Use as quantidades da seção 2 do `custos.md`.
3. Clique em **View summary** e depois em **Save and share**, e copie o link.
4. Preencha no `custos.md`:
   - os valores, na seção 3;
   - o total, o item mais caro e o link, na seção 1;
   - o efeito de cada redução, na seção 6.

   Para cada redução, duplique o grupo `24x7` e mude só o campo indicado.
5. Confira que não sobrou nenhum `PENDENTE` nas seções 1, 3 e 6:

   ```bash
   grep -n PENDENTE docs/custos.md
   ```

   Só pode sobrar o da seção 7, que é o gasto real de uma sessão futura.

**Os valores vêm só da calculadora** (RNF-7.1). Se um campo não existir na calculadora, escreva de onde veio o número.

---

## Parte 2 — Remoção total (depois da apresentação)

### Antes de remover

- [ ] A apresentação acabou e ninguém da equipe vai mais usar a AWS.
- [ ] O que precisa ficar está no Git: `docs/medicoes/*.csv`, `docs/custos.md` (com o link da estimativa) e os prints dos critérios.

  Os resultados no S3 (mapas e resumos dos pedidos) **serão apagados**.
- [ ] Learner Lab ligado e credenciais desta sessão em `~/.aws/credentials`.

### Remover

```bash
make remover-tudo
```

O que aparece, em ordem:

1. **A lista do que será apagado** e o pedido de confirmação:

   ```
   Digite o nome da stack de dados (queimadas-dados) para confirmar:
   ```

   Digite `queimadas-dados` e Enter. Qualquer outra coisa cancela, sem apagar nada.
2. **Stack de aplicação** (o mesmo `make pausar`, 3 a 5 min):

   ```
   Stack queimadas-app removida; nenhuma instância do projeto ligada. A stack queimadas-dados continua.
   ```

3. **Stack de dados** (1 a 3 min). O script esvazia os dois buckets e apaga a stack:

   ```
   Esvaziando os buckets...
   Apagando a stack queimadas-dados (acompanhe na aba Events do CloudFormation)...
   Stack queimadas-dados removida.
   As duas stacks foram removidas. Para recriar tudo: make implantar.
   ```

A ordem importa: a stack de aplicação sai primeiro, porque importa as saídas da de dados (D-5.8).

### Conferir que não sobrou nada (CA-7.4)

**No console**, abra pelo link **AWS** do Learner Lab e confira cada item:

| Onde | O esperado |
| --- | --- |
| **CloudFormation → Pilhas**, filtro **Excluídas** | `queimadas-app` e `queimadas-dados` em `DELETE_COMPLETE`. **Tire print da aba Events de cada uma**: é a prova do CA-7.4 |
| **EC2 → Instâncias** | Nenhuma instância do projeto em execução. `Encerrada` pode aparecer por até uma hora e depois some |
| **EC2 → Volumes** | Nenhum volume `Disponível` ou `Em uso` do projeto |
| **EC2 → Load balancers** e **Grupos de destino** | Vazios |
| **EC2 → Grupos do Auto Scaling** | Vazio |
| **VPC → Suas VPCs** | Nenhuma `queimadas-vpc`. Só a VPC padrão da conta |
| **S3 → Buckets** | Nenhum `queimadas-processamento-…` nem `queimadas-artefatos-…` |
| **DynamoDB → Tabelas** | Nenhuma `queimadas-*` |
| **SQS → Filas** | Nenhuma `queimadas-*` |

**Pelo terminal**, a mesma conferência. Todas as saídas devem vir vazias:

```bash
aws cloudformation list-stacks \
  --stack-status-filter CREATE_COMPLETE UPDATE_COMPLETE ROLLBACK_COMPLETE DELETE_FAILED \
  --query "StackSummaries[?starts_with(StackName,'queimadas')].StackName" --output text
aws ec2 describe-instances \
  --filters Name=tag:projeto,Values=queimadas Name=instance-state-name,Values=pending,running,stopping,stopped \
  --query 'Reservations[].Instances[].InstanceId' --output text
aws ec2 describe-volumes --filters Name=status,Values=available \
  --query 'Volumes[].VolumeId' --output text
aws elbv2 describe-load-balancers --query "LoadBalancers[?starts_with(LoadBalancerName,'queimadas')].LoadBalancerName" --output text
aws autoscaling describe-auto-scaling-groups --query "AutoScalingGroups[?starts_with(AutoScalingGroupName,'queimadas')].AutoScalingGroupName" --output text
aws ec2 describe-vpcs --filters Name=tag:projeto,Values=queimadas --query 'Vpcs[].VpcId' --output text
aws s3 ls | grep queimadas
aws dynamodb list-tables --query "TableNames[?starts_with(@,'queimadas')]" --output text
aws sqs list-queues --queue-name-prefix queimadas --output text
```

Os volumes são conferidos pelo status `available`, sem filtro de projeto. Um volume em uso pertence a uma instância que ainda existe, e essa já aparece no segundo comando.

---

## Parte 3 — Recriar do zero (CA-7.4)

A prova do CA-7.4 é apagar **e** recriar. Os dados do INPE e do IBGE precisam estar em `dados/` no computador (`make ingestao`, ou copiados de outra pessoa da equipe), porque os buckets voltam vazios.

```bash
make implantar
make status
```

O `make implantar`:
1. cria a stack de dados de novo;
2. percebe que o S3 está vazio e roda o `make enviar-dados`;
3. publica o pacote e cria a stack de aplicação.

Anote os horários de início e fim e tire print da aba **Events** das duas stacks (`CREATE_COMPLETE`). Depois envie um pedido de teste (README, seção 3) e termine com `make pausar`, ou com `make remover-tudo` se for o fim do projeto.

---

## Erros comuns

### `DELETE_FAILED` na stack de dados: `The bucket you tried to delete is not empty`

Um bucket recebeu arquivo depois do esvaziamento, por exemplo um pedido que ainda terminava. Rode `make remover-dados`, que esvazia e apaga de novo.

### `Export queimadas-dados-… cannot be deleted as it is in use by queimadas-app`

A stack de aplicação ainda existe. Rode `make pausar` e depois `make remover-dados`. O `make remover-tudo` já faz nessa ordem, então isso só acontece com a remoção feita pela metade.

### A remoção da `queimadas-app` demora mais de 10 minutos em `DELETE_IN_PROGRESS`

As interfaces de rede do ALB levam alguns minutos para sair, e a VPC só é apagada depois delas. Espere. Se terminar em `DELETE_FAILED`:
1. veja o motivo na primeira linha `DELETE_FAILED` da aba Events;
2. rode `make pausar` de novo.

### `ExpiredToken` no meio da remoção

A sessão acabou. Clique em **Start Lab**, cole as credenciais novas e rode `make remover-tudo` de novo. Ele continua de onde parou: o que já foi apagado é pulado.

### `make implantar` para com `s3://…/dados/ está vazio e não há dados/ neste computador`

Faltam os dados locais para reenviar. Rode `make ingestao`, ou copie a pasta `dados/` de outra pessoa da equipe, e rode de novo.
