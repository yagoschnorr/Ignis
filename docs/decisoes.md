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

---

## Fase 1 — Ingestão (local)

### D-1.1 Satélite de referência

- **Decisão:** a carga usa os focos do **satélite de referência** do INPE (fonte `estado`: zip só do Pará).
- **Por quê:** é o satélite que o INPE usa para comparar períodos e regiões, porque a série histórica não muda quando entram ou saem satélites (plano, seção 3). Em `docs/medicoes/fontes_inpe_2024.md`, o satélite **AQUA_M-T** (AQUA, passagem da tarde) tem exatamente 56.070 focos no Pará na fonte de todos os satélites, o mesmo número da fonte de referência: em 2024, o satélite de referência é o AQUA da tarde.
- **Alternativa descartada:** todos os satélites (1.824.366 linhas no Pará em 2024, 32 vezes mais). O mesmo fogo aparece várias vezes (um registro por satélite e passagem), então "contar focos" deixaria de ter o significado usual. Ver D-1.5.
- **Situação:** confirmada pela equipe (plano e prompt da Fase 1).

### D-1.2 Anos carregados: 2003 a 2025 (carga mínima: 2024)

- **Decisão:** a ingestão carrega **todos os anos de 2003 a 2025** (`ANOS_DISPONIVEIS` passa a ter os 23 anos como padrão, C-7 atualizado). O ano de referência da carga mínima e da demonstração continua **2024**.
- **Por quê 2024 como referência:** é o ano mais recente com zip pronto do Pará e o maior desde 2010: 56.070 focos (plano, seção 3).
- **Por quê a série inteira:** pedido da equipe, para ter um intervalo de tempo maior e mostrar a evolução na apresentação. Os dados são pequenos (cerca de 25 MB de download, 987.682 focos no total) e o contrato já previa vários anos (chave `focos_pa_<ano>.parquet` na C-5 e lista em `ANOS_DISPONIVEIS` na C-7). Resumo em `docs/medicoes/focos_por_ano.md`.
- **De onde vem cada ano:** 2003 a 2024 do zip só do Pará; **2025 do arquivo do Brasil** filtrado pelo Pará, porque o INPE não publica o zip do estado para 2025. O filtro é seguro: em 2024, as duas fontes geram o mesmo Parquet (D-1.4).
- **Antes de 2003:** o servidor não tem arquivos anuais (HTTP 404).
- **Situação:** confirmada pela equipe.

### D-1.3 Período no horário de Belém

- **Decisão:** `data_inicio` e `data_fim` dos pedidos são datas no horário de Belém (`America/Belem`, UTC−3), inclusivas nas duas pontas. O Parquet guarda `data_utc` (o `data_pas` do INPE, que está em UTC) e `data_local` (convertida para Belém pela base de fusos do pandas/zoneinfo, sem somar −3 h à mão).
- **Por quê:** o usuário pensa em "focos do dia 1º de janeiro" no horário local; um foco às 01:00 UTC de 1º/jan ainda é 31/dez em Belém. O C-0 dos contratos já usava Belém.
- **Efeito prático em 2024:** nenhum. Os focos do satélite de referência no Pará são todos entre 16h e 18h59 UTC (passagem da tarde, 13h–15h59 em Belém), então nenhum muda de dia ao converter (conferido: 0 de 56.070). A regra está testada mesmo assim (CA-1.5).
- **Alternativa descartada:** período em UTC (mais simples, mas o resultado mudaria de dia para quem está no Pará).
- **Situação:** confirmada pela equipe.

### D-1.4 Mapeamento das colunas do INPE (CA-1.2)

- **Decisão:** `ingestao/colunas.py`, com o cabeçalho real conferido em 2026-11-26 (`id_bdq,foco_id,lat,lon,data_pas,pais,estado,municipio,bioma`): `foco_id`→`foco_id`, `lat`/`lon`→float64 (sem os espaços que vêm no arquivo), `data_pas`→`data_utc`→`data_local`, `municipio`→`municipio_inpe`, `bioma`→`bioma`; `id_bdq` e `pais` não são usados.
- **Filtro do Pará** (fontes `brasil` e `todos`): o nome **inteiro** do estado, sem acento e em minúsculas, igual a `para`. O arquivo escreve `PARÁ`; `PARANÁ` e `PARAÍBA` também começam com "PAR" e ficariam no filtro se a comparação fosse por prefixo. Prova: a fonte `brasil` filtrada gera um Parquet com o **mesmo SHA-256** da fonte `estado`.
- **Descartes:** lat/lon não numérica, fora do retângulo do Brasil (lat −34 a 6, lon −74,5 a −28,5) ou data inválida, contados por motivo no relatório. Em 2024: zero.
- **Bioma** (ponto em aberto da spec): a coluna existe e todos os 56.070 focos são `Amazônia`. O `focos_por_bioma` da Fase 2 terá uma chave só.
- **Situação:** confirmada pela equipe.

### D-1.5 Fonte `todos` não é usada

- **Fato:** o arquivo de todos os satélites tem outro cabeçalho (`latitude,longitude,data_pas,satelite,pais,estado,municipio,bioma,numero_dias_sem_chuva,precipitacao,risco_fogo,id_area_industrial,frp`) e **não tem identificador** (`foco_id` nem `id_bdq`). O C-10 exige `foco_id`.
- **O que foi feito:** o `preparar.py` recusa essa fonte com a lista das colunas que faltam. `baixar_focos.py --fonte todos` e `comparar_fontes.py` funcionam.
- **Opções para a equipe:** (a) não usar a fonte `todos` e, se o pedido não chegar a 30 s, aumentar o trabalho por tarefa com `DPI_MAPA` e `CAMADA_DENSIDADE` (RNF-2.3), sem mudar o contrato; (b) aceitar a fonte, mapeando `latitude`/`longitude` e criando um `foco_id` determinístico (hash de lat, lon, `data_pas` e `satelite`), o que muda o C-10 e a spec da Fase 1 no mesmo commit.
- **Decisão: opção (a).** O sistema não usa a fonte `todos`, e o C-10 não muda. Se o pedido não chegar a 30 s, o ajuste é feito com `DPI_MAPA` e `CAMADA_DENSIDADE` (Fase 2 e 6). A fonte continua disponível só para `comparar_fontes.py` (material da apresentação); o `preparar.py` não a aceita mais como opção.
- **Por quê:** a carga "focos de 1 ano no Pará" já está atendida, e contar o mesmo fogo várias vezes enfraqueceria o resultado na arguição.
- **Situação:** confirmada pela equipe.

### D-1.6 Malha do IBGE

- **Decisão:** API de malhas v3 com `qualidade=maxima` e nomes da API de localidades v1. O GeoJSON do IBGE não declara o CRS: o código marca SIRGAS 2000 (EPSG:4674) e converte para EPSG:4326 (C-5), com diferença menor que 1 m. Nenhuma geometria precisou de `make_valid` em 2024.
- **Plano B testado:** `baixar_malha.py --shapefile` lê a Malha Municipal Digital 2024 (`PA_Municipios_2024.zip`). Também deu 144 municípios válidos, com diferença mínima no limite norte (lat máx. 2,632 contra 2,591 da API).
- **Situação:** proposta.

### D-1.7 Organização da ingestão

- **Decisão:** os scripts rodam como módulo (`python -m ingestao.preparar --ano 2024`), ou todos juntos com `make ingestao` (todos os anos) ou `make ingestao ANOS="2023 2024"`. O download com tentativas fica em `ingestao/rede.py` e o manifesto em `ingestao/manifesto.py`, usados pelos dois scripts de download.
- **Fonte `auto` (padrão):** `baixar_focos.py` tenta o zip do Pará e, só se o INPE responder 404, usa o do Brasil. Erro de rede ou timeout não troca de fonte: o download falha. `preparar.py` usa o zip do Pará se ele estiver em `dados/brutos/` e, senão, o do Brasil. Os dois geram o mesmo arquivo `focos_pa_<ano>.parquet` (chave da C-5), e o relatório registra a fonte usada.
- **Extração do zip:** o CSV é gravado direto em `dados/brutos/`, usando só o nome do arquivo. O zip de 2025 guarda o CSV numa pasta `tmp/`, e ignorar as pastas também impede que um zip com `../` escreva fora de `dados/brutos/`.
- **Por quê:** rodar como módulo deixa `from ingestao import ...` funcionar igual nos scripts e nos testes, sem mexer em `sys.path`.
- **Situação:** proposta.

### D-1.8 Validação da Fase 1 (CA-1.6)

- **Resultado** (`docs/medicoes/validacao_dados_2024.md`): 56.070 focos; 56.068 dentro de algum município; **concordância com a coluna `municipio` do INPE de 99,99%** (4 focos diferentes); 2 focos fora de qualquer polígono, perto da divisa com o Maranhão (o INPE os atribui a Viseu e Cachoeira do Piriá); nenhum foco exatamente na divisa entre municípios.
- **Explicação provável das diferenças:** focos a poucos metros de uma divisa, com malhas de versões ou de resoluções diferentes entre o INPE e o IBGE. A contagem do sistema usa sempre a geometria do IBGE (RF-2.2), não a coluna do INPE.
- **Municípios sem foco em 2024:** Ananindeua, Benevides e Marituba (região metropolitana de Belém). Servem de caso "sem focos" na Fase 2 (CA-2.5).
- **Situação:** a equipe lê o relatório e comenta no pull request.

### D-1.9 Série histórica com a malha atual

- **Decisão:** todos os anos usam a **mesma malha** (IBGE, versão atual, 144 municípios). Um foco de 2003 que hoje está em Mojuí dos Campos (município instalado em 2013, desmembrado de Santarém) conta para Mojuí dos Campos.
- **Por quê:** assim a série de um município é comparável de um ano para outro. A própria coluna `municipio` do INPE segue a divisão atual: a concordância ficou acima de 99,9% em todos os anos, inclusive em 2003.
- **Satélite de referência ao longo da série:** os arquivos do Pará não têm a coluna `satelite`. Os horários dos focos (15h–19h UTC em todos os anos) são compatíveis com a passagem da tarde do AQUA, e em 2024 o número de focos bate exatamente com o `AQUA_M-T` (D-1.1). **A confirmar na documentação do INPE** antes de afirmar na apresentação que é o mesmo satélite em toda a série.
- **2025:** o ano tem 18.367 focos, o menor da série. O arquivo cobre de 01/01 a 31/12/2025 (gerado pelo INPE em fevereiro de 2026), então não é ano incompleto. **A equipe confere com os boletins do INPE** antes de usar esse número na apresentação.
- **Para a Fase 2:** o trabalhador deve ler só os Parquets dos anos que o período do pedido cobre, e não a série inteira.
- **Situação:** proposta (as duas conferências acima ficam com a equipe).

### D-1.10 Registro do uso de IA só no rodapé `IA:` dos commits

- **Decisão:** a equipe apagou `docs/uso-de-ia.md`. O uso de IA passa a ser registrado só no rodapé `IA:` da mensagem de commit de cada fase, e a seção 9 do documento de arquitetura (Fase 8) é montada a partir do `git log`.
- **Onde foi aplicado:** `CLAUDE.md`, specs das Fases 0 e 8 (RF-0.2, RNF-8.2), `docs/PLANO.md` e `README.md`.
- **Cuidado:** a lauda exige que a IA seja declarada. Por isso o rodapé `IA:` precisa dizer o que foi gerado e o que a equipe decidiu ou conferiu, e não só "usamos IA".
- **Situação:** confirmada pela equipe.

