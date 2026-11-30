# Guias da AWS

Passo a passo de tudo o que o projeto faz na AWS Academy Learner Lab (`us-east-1`). Os guias explicam como rodar os scripts e onde conferir cada recurso no console. **Nenhum guia ensina a criar recurso à mão**: tudo sai de `infra/cloudformation/` e `scripts/`.

## Índice

| Guia | Fase | Quando usar | Conteúdo |
| --- | --- | --- | --- |
| [`00-learner-lab-e-cli.md`](00-learner-lab-e-cli.md) | 0 | Primeira vez e toda sessão | Iniciar o lab, credenciais temporárias, AWS CLI, chave `vockey`, IP da equipe, checklists de sessão |
| [`01-stack-de-dados.md`](01-stack-de-dados.md) | 3 | Criar ou recriar só os dados | S3, DynamoDB e SQS: o que cada recurso faz, `make implantar-dados`, `make enviar-dados`, remoção |
| [`02-servicos-contra-a-aws.md`](02-servicos-contra-a-aws.md) | 4 | Desenvolver no computador | API, eventos e trabalhadores locais contra a stack de dados; `kill -9`; DLQ |
| [`03-stack-de-aplicacao.md`](03-stack-de-aplicacao.md) | 5 | Entender ou depurar o EC2 | VPC, security groups, ALB, Auto Scaling, user data, Session Manager, SSH, logs |
| [`04-teste-de-falha-e-medicoes.md`](04-teste-de-falha-e-medicoes.md) | 6 | Medições e apresentação | Desempenho 1 × 2, teste de falha, outras falhas, histórico; roteiro ao vivo e plano B |
| [`05-custos-e-remocao.md`](05-custos-e-remocao.md) | 7 | Estimativa e fim do projeto | Pricing Calculator, `make remover-tudo`, conferência no console, recriação |

Custos recurso por recurso: [`../custos.md`](../custos.md). Resultados das medições: [`../medicoes/`](../medicoes/).

## Rotina de sessão

O Learner Lab dá sessões de 4 horas. No fim, as credenciais expiram e as instâncias param, mas o ALB e os volumes continuam existindo e cobrando. Por isso:
- a **stack de dados** fica de pé o projeto inteiro;
- a **stack de aplicação** é criada no início e removida no fim de cada sessão.

### Início de sessão

- [ ] No Learner Lab: **Start Lab** e esperar a bolinha ficar verde.
- [ ] Anotar o `Used $X of $Y`. O valor de hoje mostra o gasto **de ontem**, porque o painel atrasa cerca de um dia.
- [ ] **AWS Details → AWS CLI → Show** e colar o bloco novo em `~/.aws/credentials`, apagando o antigo.
- [ ] `aws sts get-caller-identity` responde sem erro.
- [ ] Na raiz do repositório:

  ```bash
  make religar          # 5 a 10 min: confere credenciais, IP novo, recria ALB e EC2, URL nova em .env.local
  make status           # 4 instâncias, 2 alvos healthy, 2 heartbeats VIVA
  ```

  Na primeira vez, sem a stack de dados, use `make implantar`.
- [ ] Abrir o console pelo link **AWS** do Learner Lab. Uma aba de sessão anterior dá `voc-cancel-cred`.
- [ ] Para usar a URL no terminal: `set -a; source .env.local; set +a`.

Se o `religar` parar com `ERRO: há alteração não commitada`, há código mudado e não commitado em `comum/`, `servico_*`, `infra/user-data/` ou `frontend/`. Faça o commit e rode de novo: o pacote enviado às instâncias é sempre o de um commit.

### Fim de sessão

- [ ] Nenhum pedido em andamento (`make status`: filas zeradas).
- [ ] Rodar:

  ```bash
  make pausar           # 3 a 5 min: remove ALB e EC2; a stack de dados fica
  ```

  Última linha esperada: `Stack queimadas-app removida; nenhuma instância do projeto ligada. A stack queimadas-dados continua.`
- [ ] Clicar em **End Lab**. Rode o `pausar` **antes** de a sessão acabar: com a sessão expirada, a AWS CLI para de funcionar e o ALB cobra até a próxima.

### Depois da apresentação

```bash
make remover-tudo     # apaga aplicação e dados; pede o nome da stack de dados como confirmação
```

A conferência no console está no [guia 05](05-custos-e-remocao.md).
