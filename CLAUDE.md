# Regras do projeto para o Claude Code

Projeto: **Ignis** (repositório `queimadas-pa`) — focos de queimada no Pará, Tema F.
Serviço de entrada + fila SQS + trabalhadores na AWS Academy Learner Lab.
Plano em `docs/PLANO.md`; o que cada fase entrega está em `docs/specs/`.

## Antes de escrever código

1. Ler `docs/specs/README.md`, `docs/specs/00-contratos.md` e a spec da fase (`docs/specs/fase-<n>-*.md`).
2. Um contrato (tabela, atributo, mensagem SQS, endpoint, chave do S3, variável de ambiente) **só muda junto com a spec**, nos mesmos arquivos alterados da fase. Nunca mudar só o código.
3. Se a spec e o prompt (ou o plano) divergirem, **parar e perguntar** à equipe. Não escolher sozinho.

## Idioma e estilo

- Textos, comentários, docstrings, mensagens de erro, logs e documentação em **português**. Identificadores sem acento (`municipios_concluidos`).
- **Código simples, sem abstrações desnecessárias.** É trabalho acadêmico: cada integrante precisa explicar qualquer trecho na arguição. Preferir funções diretas a classes, herança, metaprogramação ou bibliotecas extras. Se uma linha precisa de explicação, ela ganha um comentário.
- Python 3.11 ou mais novo (desenvolvimento em 3.12). Paralelismo por **processos** com método de início `spawn`; threads só para espera de rede (renovar visibilidade, heartbeat).
- Dependências com versão fixa (`==`) no `requirements.txt` do serviço que as usa.

## Credenciais e segurança

- **Nenhuma credencial** em código, repositório, logs, mensagens de commit ou arquivos `.env` versionados. Nada de chave de acesso, token de sessão, senha ou `.pem`.
- Não ler, imprimir nem copiar `~/.aws/credentials`, `labsuser.pem` ou variáveis de ambiente com credenciais.
- Região **`us-east-1`**.
- Os serviços acessam a AWS **só pelo papel `LabRole`** (perfil de instância `LabInstanceProfile`). O Learner Lab **não deixa criar papéis do IAM**: nunca escrever `AWS::IAM::Role`, `CreateRole` ou políticas novas.
- Rodar `make verificar-segredos` antes de entregar qualquer fase.

## AWS

- **Nenhum recurso AWS criado fora dos scripts de `infra/` e `scripts/`.** Nada de criar recurso por console, por comando avulso da AWS CLI ou por boto3 fora desses scripts. O Claude Code não executa scripts que criem recursos sem a equipe pedir.
- Clientes boto3 só por `comum/aws.py` (`cliente`, `recurso`, `cliente_sqs_recebimento`), criados dentro de cada processo, nunca na importação.
- Configuração só por variável de ambiente, lida em `comum/config.py` (contrato C-7).

## Chamadas remotas

- **Toda chamada remota tem timeout, número máximo de tentativas e espera crescente** (contrato C-8). Isso vale para AWS (botocore modo `standard` via `comum/aws.py`), INPE, IBGE e chamadas do cliente à API.
- Repetir só o que é seguro repetir: escritas condicionais no DynamoDB, chaves fixas no S3, `Idempotency-Key` na API, consumidores idempotentes.

## Git e GitHub

- **NUNCA executar comandos Git que alterem o repositório**: `add`, `commit`, `push`, `pull`, `merge`, `rebase`, `switch`/`checkout` de branch, `tag`, `stash`, `reset`, `restore`, `rm`, `config` e afins.
- **NUNCA usar `gh` nem a API do GitHub** (pull requests, issues, releases, comentários).
- Permitido só ler: `git status`, `git diff`, `git log`, `git show`, `git grep`, `git ls-files`.
- Quando algo de Git/GitHub for necessário, **parar** e entregar ao integrante responsável os comandos exatos, a lista de arquivos e a mensagem de commit sugerida. O integrante revisa e executa.
- **Nome de branch** nos comandos entregues: `<tipo>/<descricao-curta>` (minúsculas, sem acento, hífens). Tipo do commit → prefixo: `feat` → `feature/`, `fix` → `fix/`, `docs` → `docs/`, `test` → `test/`, `chore` → `chore/`, `refactor` → `refactor/`. Branch de fase usa o nome que está nas etapas da fase em `docs/PLANO.md` (ex.: `feature/fase-1-ingestao`).

## Fim de cada fase

1. Rodar `make test` e `make verificar-segredos` e mostrar a saída.
2. Atualizar `docs/decisoes.md` (decisões, alternativas descartadas, pontos em aberto resolvidos). O uso de IA **não** tem arquivo próprio: fica no rodapé `IA:` da mensagem de commit do item 4, dizendo o que foi gerado com IA e o que a equipe decidiu ou conferiu.
3. Listar cada critério de aceitação (`CA-<fase>.<n>`) da spec com a **prova** (saída de teste ou de comando) ou marcado como **pendente para a equipe**, dizendo o que falta.
4. Listar os arquivos alterados e a mensagem de commit da fase (conforme `docs/PLANO.md`, Conventional Commits, com rodapé `IA:`) para o integrante responsável, junto com os comandos Git que ele deve rodar.

## Comandos úteis

```bash
make venv                 # cria .venv com python3.12 e instala requirements-dev.txt
make test                 # pytest
make verificar-segredos   # procura credenciais no índice do Git
```
