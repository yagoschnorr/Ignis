# Decisões do projeto

Registro das decisões tomadas em cada fase, com as alternativas descartadas e os pontos em aberto. Alimenta a seção 8 do documento de arquitetura.

Formato: **D-<fase>.<n>** — decisão · por quê · alternativas descartadas · situação (proposta pelo Claude Code / confirmada pela equipe).

As decisões de arquitetura são da equipe (lauda, seção 8). Tudo o que aparece como "proposta" aqui precisa ser discutido e confirmado no pull request da fase.

---

## Fase 0 — Ambiente e repositório

### D-0.1 Python 3.12 por padrão, com teste em 3.11

- **Decisão:** o `Makefile` cria o `.venv` com `python3.12` (variável `PYTHON`, que pode ser trocada: `make test PYTHON=python3.11`). `pyproject.toml` declara `requires-python = ">=3.11"`.
- **Por quê:** plano, seção 5 (3.12 é o padrão do Ubuntu 24.04; 3.11 é o plano B se a AMI do Ubuntu for recusada e for preciso usar o Amazon Linux 2023). O Makefile chama `python3.12` explicitamente, e não `python3`, porque em versões mais novas do Ubuntu o `python3` já é outra versão.
- **Observação:** na máquina onde a Fase 0 foi gerada (Ubuntu 26.04, `python3` = 3.14), o `python3.12-venv` não estava instalado. `make test` foi provado com `PYTHON=python3.11`, e os mesmos testes passaram em Python 3.12.3 num venv separado (sem `ensurepip`, instalado com o pip do sistema). Falta a equipe rodar `make test` com o padrão (3.12) no Ubuntu 24.04.
- **Situação:** proposta.

### D-0.2 Variável `AMBIENTE` (local | aws)

- **Decisão:** `comum/config.py` lê `AMBIENTE` (padrão `local`). Com `aws`, exige `TABELA_*`, `FILA_*_URL`, `BUCKET_*`, `INSTANCIA_ID` e `AZ` e dá erro com a lista do que falta.
- **Por quê:** a RF-0.3 pede "erro claro quando falta uma variável obrigatória fora do modo local", mas o C-7 não dizia como o código sabe que está fora do modo local. Adivinhar pela presença de outra variável seria frágil.
- **Contrato:** o C-7 em `docs/specs/00-contratos.md` ganhou a linha `AMBIENTE` nesta mesma fase.
- **Alternativas descartadas:** consultar o IMDS da EC2 para descobrir se está na AWS (chamada remota dentro do carregamento da configuração, mais lenta e mais difícil de testar); exigir as variáveis sempre (atrapalha os testes locais).
- **Onde a variável é definida:** só na AWS. O user data da Fase 5 grava `AMBIENTE=aws` em `/etc/queimadas.env` (a RF-5.3 em `docs/specs/fase-5-infra-aplicacao.md` já cita isso). No computador da equipe não é preciso definir nada: o padrão é `local`, inclusive na Fase 4, quando os serviços locais usam a stack de dados real pelo `.env.local`.
- **Situação:** confirmada pela equipe (Fase 0).

### D-0.3 `INSTANCIA_ID` e `AZ` vêm de variável de ambiente

- **Decisão:** o `config.py` não chama o IMDSv2. Na AWS, o user data (Fase 5) consulta o IMDSv2 e grava `INSTANCIA_ID` e `AZ` em `/etc/queimadas.env`. Fora da AWS, os padrões são `local-<hostname>-<pid>` e `local` (C-3).
- **Por quê:** "configuração só de variáveis de ambiente" (prompt da Fase 0) e configuração sem chamada de rede.
- **Ponto para a Fase 4:** o supervisor precisa exportar `INSTANCIA_ID` antes de criar os processos, para que todos usem o mesmo valor (com `spawn`, cada filho recarrega a configuração com o próprio PID).
- **Situação:** proposta.

### D-0.4 Padrões locais das tabelas, sem padrão para filas e buckets

- **Decisão:** em modo local, as tabelas têm como padrão os nomes do C-3 (`pedidos`, `resultados`, `trabalhadores`); filas e buckets ficam vazios até a stack de dados existir e o `.env.local` ser preenchido (Fase 3).
- **Por quê:** URL de fila e nome de bucket dependem da conta e da stack; inventar um valor só esconderia o erro.
- **Situação:** proposta. Rever na Fase 3 quando os nomes reais saírem de `dados.yaml`.

### D-0.5 Um cliente boto3 por processo, criado na primeira chamada

- **Decisão:** `comum/aws.py` guarda os clientes num dicionário do módulo, junto com o PID do processo que os criou. Se o PID mudar (processo filho de um `fork`), os clientes são recriados. Uma trava (`threading.Lock`) protege a criação, porque threads do mesmo processo (heartbeat, renovação de visibilidade) podem pedir clientes ao mesmo tempo e a sessão do boto3 não é segura entre threads.
- **Por quê:** RF-0.4 e plano, seção 5 ("cuidado com fork"). Clientes do boto3 podem ser usados por várias threads, mas não devem passar de um processo para outro.
- **Alternativas descartadas:** criar um cliente novo a cada chamada (lento e desperdiça conexões); `functools.lru_cache` (não percebe o fork).
- **Situação:** proposta.

### D-0.6 Tentativas do botocore: `total_max_attempts`, 4 chamadas no total

- **Fato:** no `botocore.config.Config`, `retries={"max_attempts": 4}` significa **4 novas tentativas além da primeira chamada**, ou seja, **até 5 chamadas** (o botocore converte para `total_max_attempts: 5`). Já `total_max_attempts` conta todas as chamadas, incluindo a primeira. É fácil confundir os dois.
- **Divergência encontrada:** a RF-0.4 e o C-8 mandavam usar `"max_attempts": 4`, enquanto a seção 2 do plano diz "até 4 tentativas" e o cliente da API usa "4 no total".
- **Decisão:** `comum/aws.py` usa `retries={"mode": "standard", "total_max_attempts": MAX_TENTATIVAS}`. Com o padrão 4, cada chamada à AWS é feita **no máximo 4 vezes**, o mesmo significado de "4 no total" do cliente da API. A RF-0.4, o C-8 e a linha `MAX_TENTATIVAS` do C-7 foram atualizados no mesmo commit.
- **Alternativa descartada:** manter `max_attempts: 4` (5 chamadas) e corrigir o texto do plano. "Tentativas" teria significados diferentes no cliente da API e no boto3.
- **Prova:** `test_config_botocore_segue_rf_0_4`, `test_cliente_aplica_prazos_e_modo_standard` e `test_recurso_aplica_prazos_e_modo_standard` conferem `total_max_attempts == 4`.
- **Situação:** confirmada pela equipe (Fase 0, opção b).

### D-0.7 Versões fixas só das dependências diretas

- **Decisão:** cada `requirements.txt` fixa com `==` as bibliotecas que o serviço importa. As dependências das dependências (numpy, botocore, starlette...) não são fixadas. `requirements-dev.txt` na raiz inclui os quatro arquivos + `pytest` e `moto`, num único `.venv`.
- **Por quê:** RNF-0.2 exige `==`; fixar a árvore inteira (com `pip-compile` ou `pip freeze`) deixaria os arquivos longos e difíceis de explicar. Mesma versão de `boto3`, `geopandas` etc. em todos os serviços, para não conflitar no `.venv` único.
- **Verificação:** as versões foram resolvidas com wheels prontos para Python 3.11 e 3.12 em Linux x86_64 (`pip install --dry-run --only-binary=:all:`). `shapely 2.2.0` só publica wheel `manylinux_2_28` (glibc 2.28 ou mais nova): Ubuntu 24.04 (glibc 2.39) e Amazon Linux 2023 (glibc 2.34) atendem.
- **Alternativa descartada:** fixar a árvore inteira (mais reprodutível, mas mais difícil de manter e explicar). Pode ser revista na Fase 5, se a instalação nas instâncias variar.
- **Situação:** proposta.

### D-0.8 `httpx` também na ingestão

- **Decisão:** a ingestão usa `httpx` (o mesmo do cliente CLI) para baixar do INPE e do IBGE, com timeout e retentativas.
- **Por quê:** uma biblioteca HTTP só no projeto inteiro; `httpx` tem timeout separado de conexão e leitura (C-8: 10 s e 60 s).
- **Alternativa descartada:** `requests` (também serviria; seriam duas bibliotecas para a mesma coisa).
- **Situação:** proposta.

### D-0.9 Verificação de segredos: índice do Git e lista curta de exceções

- **Decisão:** `scripts/verificar_segredos.sh` procura no **índice** (`git grep --cached`), que é exatamente o que entra no próximo commit, e com `--historico` em todos os commits. Mostra só arquivo e linha, nunca o valor. Os **nomes** das linhas de credencial são aceitos só em quatro arquivos que explicam o assunto (o próprio script, `docs/PLANO.md`, a spec da Fase 0 e o guia `docs/aws/00-learner-lab-e-cli.md`); nesses arquivos a procura por chaves `AKIA…`/`ASIA…` continua valendo.
- **Por quê:** sem a exceção, o próprio plano e o guia que ensina a configurar o `~/.aws/credentials` bloqueariam todo commit.
- **Limite conhecido:** arquivos ainda não adicionados (`git add`) não são verificados. O hook de pre-commit cobre isso, porque roda depois do `git add`.
- **Alternativas descartadas:** ferramentas prontas (gitleaks, detect-secrets): mais completas, mas são mais uma dependência e mais difíceis de explicar na arguição.
- **Situação:** proposta.

### D-0.10 Padrão de nome das branches

- **Decisão:** `<tipo>/<descricao-curta>`, em minúsculas, sem acento, com hífens. O prefixo segue o tipo do commit (Conventional Commits): `feat` → `feature/`, `fix` → `fix/`, `docs` → `docs/`, `test` → `test/`, `chore` → `chore/`, `refactor` → `refactor/`. Branch de fase leva o número da fase (`feature/fase-1-ingestao`, `test/fase-6-falha-medicoes`, `docs/fase-8-handoff-doc`); trabalho fora das fases usa só a descrição (`fix/timeout-ingestao`).
- **Por quê:** pedido da equipe; o prefixo mostra o tipo de mudança na lista de branches e nos pull requests, e casa com o tipo do commit que fecha a fase.
- **Onde foi aplicado:** seção 6 e etapas de cada fase em `docs/PLANO.md`; regra em `CLAUDE.md`.
- **Registro:** a Fase 0 foi commitada direto na `main` (commit `73287f1`), antes desta convenção. Daqui em diante, tudo entra por branch e pull request.
- **Situação:** confirmada pela equipe.
