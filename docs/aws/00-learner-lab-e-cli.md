# Guia 00 — Learner Lab e AWS CLI

Para quem nunca usou a AWS. No fim deste guia o comando `aws sts get-caller-identity` funciona no seu Ubuntu e você sabe abrir e fechar uma sessão do laboratório sem perder crédito.

**Tempo:** cerca de 20 minutos na primeira vez e 2 minutos nas próximas.

**Antes de começar:** ter feito a instalação da seção 5 do `docs/PLANO.md` (git, make, jq, Python e AWS CLI v2). Confira:

```bash
aws --version
```

Saída esperada (o número pode ser outro, mas precisa começar com `aws-cli/2`):

```
aws-cli/2.x.x Python/3.x.x Linux/... exe/x86_64.ubuntu.24
```

> **Regra de ouro:** as credenciais e a chave `labsuser.pem` são só suas. Nunca cole esses valores no repositório, no chat da equipe, em print de tela, no Claude Code ou em qualquer IA. O `.gitignore` e o hook de pre-commit ajudam, mas não fazem milagre.

---

## Passo 1 — Iniciar o Learner Lab e ver o saldo

1. Entre no **AWS Academy** (awsacademy.instructure.com) com a conta da disciplina.
2. Clique em **Courses** (Cursos) e abra o curso do Learner Lab.
3. No menu da esquerda, clique em **Modules** (Módulos) e depois em **Launch AWS Academy Learner Lab** (Iniciar o Learner Lab).
4. Na primeira vez, aceite os termos de uso no fim da página.
5. Clique no botão **Start Lab** (no alto, à direita).
6. Espere a bolinha ao lado da palavra **AWS** (no alto, à esquerda) ficar **verde**. Vermelha = parado; amarela = ligando. Leva de 1 a 5 minutos.

Onde ver as informações da sessão, no alto da página:

- **Saldo:** o texto `Used $X of $Y` mostra quanto do crédito da disciplina já foi gasto. **O valor não é em tempo real**: pode levar horas para refletir o gasto do dia. Se o crédito acabar, a conta é desativada e **tudo o que foi criado é perdido**.
- **Tempo da sessão:** um relógio mostra quanto falta das **4 horas** da sessão (por exemplo `03:59`).

> **Não clique em Reset.** O botão **Reset** apaga todos os recursos da conta (stacks, buckets, tabelas). Só existe uma situação em que ele é usado: quando a equipe decidir recomeçar do zero.

## Passo 2 — Copiar as credenciais temporárias para `~/.aws/credentials`

As credenciais do Learner Lab são **temporárias**: valem só enquanto a sessão estiver ativa (até 4 h) e mudam a cada sessão. Por isso são **três** linhas, e a terceira (o token de sessão) é obrigatória.

1. Na página do lab, clique em **AWS Details** (no alto, à direita).
2. Em **Cloud Access → AWS CLI**, clique em **Show**. Aparece um bloco assim (os valores reais são bem mais longos):

   ```ini
   [default]
   aws_access_key_id=<valor-que-aparece-na-tela>
   aws_secret_access_key=<valor-que-aparece-na-tela>
   aws_session_token=<valor-muito-longo-que-aparece-na-tela>
   ```

3. Selecione o bloco inteiro, **da linha `[default]` até o fim do token**, e copie (Ctrl+C). O token é muito longo: confira que a seleção foi até o último caractere.
4. No terminal do Ubuntu, crie a pasta e abra o arquivo:

   ```bash
   mkdir -p ~/.aws
   nano ~/.aws/credentials
   ```

5. Se o arquivo já tiver conteúdo de uma sessão anterior, apague tudo (no nano, segure **Ctrl+K** até esvaziar).
6. Cole com **Ctrl+Shift+V**.
7. Salve com **Ctrl+O**, **Enter**, e saia com **Ctrl+X**.
8. Deixe o arquivo legível só por você:

   ```bash
   chmod 600 ~/.aws/credentials
   ```

9. Confira o formato **sem mostrar os valores** (o comando abaixo imprime só o nome de cada linha):

   ```bash
   cut -d= -f1 ~/.aws/credentials
   ```

   Saída esperada, exatamente 4 linhas:

   ```
   [default]
   aws_access_key_id
   aws_secret_access_key
   aws_session_token
   ```

> **Por que não usar `aws configure`?** Ele pergunta a chave e o segredo, mas não pergunta o token de sessão. Sem o token, as credenciais do Learner Lab não funcionam.

## Passo 3 — Região `us-east-1` em `~/.aws/config`

O projeto usa sempre a região **us-east-1** (Norte da Virgínia). Rode uma vez:

```bash
aws configure set region us-east-1
aws configure set output json
cat ~/.aws/config
```

Saída esperada:

```ini
[default]
region = us-east-1
output = json
```

Esse arquivo não tem segredo e não muda entre sessões: só precisa ser feito uma vez.

## Passo 4 — Testar com `aws sts get-caller-identity`

```bash
aws sts get-caller-identity
```

Saída esperada (os números e o nome serão os seus):

```json
{
    "UserId": "AROAXXXXXXXXXXXXXXXXX:user1234567=Seu_Nome",
    "Account": "123456789012",
    "Arn": "arn:aws:sts::123456789012:assumed-role/voclabs/user1234567=Seu_Nome"
}
```

O que olhar:

- `assumed-role/voclabs/...`: você está usando o papel do laboratório, como esperado.
- `Account`: é o número da **sua** conta do lab. Cada integrante tem uma conta diferente; a stack da equipe fica na conta de quem a implantou.

Se der erro, vá para **Erros comuns** no fim deste guia.

**Registre no pull request da Fase 0** que você chegou até aqui (critério CA-0.7). Escreva só "get-caller-identity OK"; **não cole a saída**, porque ela tem o número da conta.

## Passo 5 — Baixar a chave SSH `labsuser.pem` (par `vockey`)

O Learner Lab já vem com um par de chaves chamado **`vockey`**. A chave privada dele é o arquivo `labsuser.pem`. Ela é usada na Fase 5 para entrar por SSH nas instâncias (o acesso principal é o Session Manager, que não precisa de chave).

1. Na página do lab, clique em **AWS Details**.
2. Em **SSH key**, clique em **Download PEM**. O navegador salva `labsuser.pem` em `~/Downloads`. (O **Download PPK** é para o PuTTY no Windows; não precisa.)
3. Mova a chave para a pasta do SSH e proteja:

   ```bash
   mkdir -p ~/.ssh
   mv ~/Downloads/labsuser.pem ~/.ssh/labsuser.pem
   chmod 400 ~/.ssh/labsuser.pem
   ls -l ~/.ssh/labsuser.pem
   ```

   Saída esperada (começando com `-r--------`):

   ```
   -r-------- 1 voce voce 1674 ... /home/voce/.ssh/labsuser.pem
   ```

   O `chmod 400` deixa o arquivo só para leitura e só para você. Sem isso, o `ssh` se recusa a usar a chave.

4. **Nunca** coloque a chave dentro da pasta do repositório. O `.gitignore` ignora `*.pem` e o hook bloqueia o commit, mas a chave não deve nem chegar lá.

A chave do `vockey` é a mesma em todas as sessões; não precisa baixar de novo a cada vez.

## Passo 6 — Descobrir o seu IP público

Na Fase 5, a porta 22 (SSH) das instâncias só aceita conexões do IP da equipe. Para ver o IP público da rede onde você está:

```bash
curl -s --max-time 5 https://checkip.amazonaws.com
```

Saída esperada: um endereço como `200.123.45.67`.

- O IP muda quando você troca de rede (casa, universidade, celular) e, em muitas conexões domésticas, muda sozinho de tempos em tempos. Confira em cada sessão.
- Na Fase 5, o `make religar` detecta o IP sozinho com esse mesmo endereço. Ninguém precisa anotar.
- Na rede da universidade, todos da mesma rede costumam sair pelo mesmo IP.

## Passo 7 — O que acontece no fim da sessão de 4 horas

Quando o relógio da sessão zera (ou quando alguém clica em **End Lab**):

- **As credenciais param de funcionar.** Qualquer comando dá `ExpiredToken`. Na próxima sessão, é preciso copiar as credenciais novas (Passo 2).
- **As instâncias EC2 são paradas**, não apagadas. Quando voltarem a ligar, terão **IP público novo**.
- **O resto continua existindo e pode continuar cobrando:** stacks do CloudFormation, buckets S3, tabelas DynamoDB, filas SQS e, principalmente, o **Application Load Balancer**, que cobra por hora mesmo parado. Por isso, a partir da Fase 5, a sessão sempre termina com `make pausar`.
- Clicar em **Start Lab** durante uma sessão ativa reinicia o relógio para 4 horas. Use se a sessão estiver acabando no meio de um teste.

## Checklist de início de sessão

- [ ] Abrir o Learner Lab e clicar em **Start Lab**
- [ ] Esperar a bolinha do **AWS** ficar verde
- [ ] Olhar o saldo (`Used $X of $Y`) e avisar a equipe se algo mudou muito
- [ ] **AWS Details → AWS CLI → Show** e colar o bloco novo em `~/.aws/credentials` (apagando o antigo)
- [ ] `aws sts get-caller-identity` responde sem erro
- [ ] A partir da Fase 5: `make religar`. Ele:
  - confere as credenciais;
  - detecta o IP desta rede (Passo 6) para a porta 22;
  - recria a stack de aplicação (ALB e EC2) com o código do commit atual;
  - espera os 2 alvos do ALB ficarem saudáveis;
  - grava a URL nova do ALB em `.env.local` (`QUEIMADAS_URL`).

  Leva de 5 a 10 minutos. No fim, aparecem os horários de início e fim e a URL. Na primeira vez (sem a stack de dados), use `make implantar`, que também cria os dados.

  > O `religar` publica o pacote do commit atual. Se houver alteração não commitada em `comum/`, `servico_entrada/`, `servico_processamento/`, `infra/user-data/` ou `frontend/`, ele para com `ERRO: há alteração não commitada`. Faça o commit (ou deixe a alteração de lado) e rode de novo.

- [ ] `make status`: 4 instâncias (uma API e um trabalhador em cada zona), 2 alvos `healthy`, filas zeradas e 2 heartbeats `VIVA`
- [ ] Para usar a URL no terminal: `set -a; source .env.local; set +a` (o cliente lê `QUEIMADAS_URL`)

## Checklist de fim de sessão

- [ ] A partir da Fase 5: `make pausar`. Ele remove a stack de aplicação, com ALB e EC2, e espera terminar (3 a 5 minutos). A stack de dados fica. No fim, ele mesmo confere que nenhuma instância do projeto ficou ligada e tira a `QUEIMADAS_URL` do `.env.local`.

  Saída esperada na última linha: `Stack queimadas-app removida; nenhuma instância do projeto ligada. A stack queimadas-dados continua.`

- [ ] Rode o `make pausar` **antes** de a sessão acabar. Com a sessão expirada, a AWS CLI não funciona, e o ALB continua cobrando até a próxima sessão.
- [ ] Anotar o saldo (`Used $X of $Y`) para o `docs/custos.md`. O valor do lab pode levar algumas horas para refletir o gasto da sessão.
- [ ] Conferir que não sobrou instância ligada (o `make pausar` já confere as do projeto; este comando mostra todas):

  ```bash
  aws ec2 describe-instances \
    --filters Name=instance-state-name,Values=pending,running \
    --query 'Reservations[].Instances[].InstanceId' --output text
  ```

  Saída esperada: nada (linha vazia).

- [ ] Conferir as stacks que existem (a partir da Fase 3, o esperado é só `queimadas-dados`):

  ```bash
  aws cloudformation list-stacks \
    --stack-status-filter CREATE_COMPLETE UPDATE_COMPLETE ROLLBACK_COMPLETE \
    --query 'StackSummaries[].StackName' --output text
  ```

- [ ] Clicar em **End Lab** e confirmar
- [ ] Não precisa apagar `~/.aws/credentials`: as credenciais já expiraram. Só não compartilhe o arquivo.

---

## Erros comuns

### `ExpiredToken`

```
An error occurred (ExpiredToken) when calling the GetCallerIdentity operation:
The security token included in the request is expired
```

**Causa:** a sessão do lab acabou ou você está usando as credenciais de uma sessão anterior.
**Solução:** confira se a bolinha do **AWS** está verde (se não estiver, **Start Lab**) e cole as credenciais novas (Passo 2). Elas mudam **a cada sessão**.

### Região errada

Sintomas:

- `You must specify a region. You can also configure your region by running "aws configure".` → falta o Passo 3.
- O comando funciona, mas não acha a stack, a fila ou o bucket que a equipe criou (`does not exist`, `ResourceNotFoundException`, lista vazia) → a CLI ou o console estão em outra região.
- `AccessDenied` ou `UnauthorizedOperation` ao tentar algo que deveria funcionar → o Learner Lab bloqueia a maioria das regiões.

**Solução:**

```bash
aws configure get region     # precisa responder us-east-1
echo "${AWS_REGION:-}" "${AWS_DEFAULT_REGION:-}"   # se aparecer outra região, ela tem prioridade
```

Se a segunda linha mostrar algo diferente de vazio ou `us-east-1`, rode `unset AWS_REGION AWS_DEFAULT_REGION` e procure quem define essa variável no seu `~/.bashrc`. No console, confira no alto, à direita, se está escrito **N. Virginia** (us-east-1).

### Credencial colada pela metade

Sintomas:

```
An error occurred (InvalidClientTokenId) when calling the GetCallerIdentity operation:
The security token included in the request is invalid.
```

ou `SignatureDoesNotMatch`, ou `Unable to locate credentials`, ou `Partial credentials found`.

**Causas comuns:**

- A seleção não pegou o **token inteiro** (ele é muito longo e é fácil parar antes do fim).
- Faltou a linha `[default]` ou a linha do token.
- O token foi quebrado em duas linhas ao colar.
- Sobrou parte da sessão anterior no arquivo.
- Há variáveis `AWS_ACCESS_KEY_ID` etc. no terminal, que têm prioridade sobre o arquivo.

**Solução:**

```bash
cut -d= -f1 ~/.aws/credentials      # precisa mostrar exatamente as 4 linhas do Passo 2
env | grep -o '^AWS_[A-Z_]*'        # lista só os NOMES de variáveis AWS no terminal
```

Se o primeiro comando mostrar mais ou menos de 4 linhas, apague o arquivo inteiro e cole de novo (Passo 2). Se o segundo mostrar `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY` ou `AWS_SESSION_TOKEN`, rode `unset AWS_ACCESS_KEY_ID AWS_SECRET_ACCESS_KEY AWS_SESSION_TOKEN` e tente de novo.

### `WARNING: UNPROTECTED PRIVATE KEY FILE!` no SSH

**Causa:** a chave `labsuser.pem` está com permissão aberta demais.
**Solução:** `chmod 400 ~/.ssh/labsuser.pem` (Passo 5).

### `aws: command not found`

**Causa:** a AWS CLI v2 não foi instalada ou o terminal foi aberto antes da instalação.
**Solução:** feche e abra o terminal; se continuar, refaça a instalação da seção 5 do `docs/PLANO.md`.
