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


---

## Fase 2 — Núcleo do processamento paralelo (local)

### D-2.1 Processos, e não threads: o GIL do CPython (CA-2.8, cai na arguição)

**Em português simples.** O Python que usamos (CPython, o `python3` do Ubuntu) tem uma trava interna chamada **GIL** (*Global Interpreter Lock*, "trava global do interpretador"). Dentro de **um processo**, só **uma thread por vez** pode executar código Python. As outras threads do mesmo processo ficam esperando a vez, mesmo que o computador tenha vários núcleos livres.

- **Por que isso importa aqui:** contar focos (ponto em polígono) e desenhar o mapa são trabalho de **CPU**: o processador passa o tempo todo calculando. Com 4 threads num processo, o GIL deixa só uma calcular de cada vez, e o resultado é praticamente o mesmo tempo de 1 thread, mais o custo de ficar trocando de thread.
- **Por que processos resolvem:** cada processo tem **o seu próprio interpretador e o seu próprio GIL**. Quatro processos são quatro Pythons independentes, e o sistema operacional coloca cada um num núcleo. Por isso o tempo cai quase pela metade quando dobramos os processos (`docs/medicoes/bench_local.md`: 8,7 s com 1 processo, 4,4 s com 2 e 2,3 s com 4, nos 144 municípios de 2024).
- **O preço dos processos:** eles não compartilham memória. Cada um carrega a própria cópia dos focos e da malha (algumas dezenas de MB), e o que vai de um processo para outro precisa ser copiado (serializado com `pickle`). Por isso cada trabalhador carrega os dados **uma vez**, ao nascer, e depois recebe só o código do município (a tarefa é pequena; o resultado também).
- **Onde threads ainda servem:** em **espera de rede**. Enquanto uma thread espera a resposta do SQS ou do DynamoDB, ela libera o GIL e outra thread pode rodar. Na Fase 4, cada processo trabalhador terá uma thread auxiliar para renovar a visibilidade da mensagem no SQS e outra para o heartbeat, enquanto a thread principal calcula.
- **Por que `spawn` e não `fork`:** com `fork`, o processo filho nasce como uma cópia do pai, incluindo conexões de rede abertas e travas que podem estar "fechadas" no momento da cópia (clientes do boto3, threads do pai). Com `spawn`, o filho começa um Python novo e limpo e cria os próprios clientes. É mais lento para nascer (o filho precisa importar geopandas e matplotlib de novo), mas isso acontece uma vez só, quando o trabalhador liga.
- **E o Python sem GIL?** O CPython 3.13 tem um build experimental sem GIL (*free-threaded*), mas geopandas, shapely e matplotlib ainda não são garantidos nele, e o Ubuntu 24.04 não o traz. Não vale o risco (plano, seção 5).

**Situação:** texto proposto; cada integrante lê e ajusta (etapa 6 do plano).

### D-2.2 `processar_municipio` é uma função pura

- **Decisão:** a função recebe os focos e a malha já carregados e devolve um dicionário com `cod_ibge`, `nome`, `total_focos`, `focos_por_mes`, `focos_por_bioma`, `png` (bytes) e `duracao_ms`. Não lê arquivo, não acessa rede nem AWS (teste com `socket` bloqueado; o módulo não importa `boto3`).
- **Por quê:** dá para testar com polígonos inventados, rodar em qualquer processo e repetir a mesma tarefa sem efeito colateral. Isso é o que permite reprocessar uma tarefa depois de uma falha (Fase 4) sem medo.
- **Situação:** proposta.

### D-2.3 Contagem em duas etapas e regra da divisa

- **Etapa 1 (barata):** filtra por período em `data_local` e pelo retângulo envolvente do município. Período = de `data_inicio` 00:00 até antes de `data_fim + 1 dia` 00:00, no horário de Belém. É o mesmo que "até 23:59:59,999" (RF-2.3), sem depender de quantas casas decimais o horário tem.
- **Etapa 2 (cara):** `shapely.covers(polígono, pontos)`, vetorizado (todos os pontos de uma vez), com `shapely.prepare` para acelerar. `covers` inclui a borda.
- **Divisa (RF-2.2):** um foco que está exatamente na borda e também é coberto por um município de **código menor** fica só com o de código menor. A conferência é feita só para os focos na borda (raros: de 0 a 2 por ano no Pará).
- **Prova:** testes com quadrados vizinhos (dentro, fora, divisa, canto comum, borda externa, furo) e, com os dados reais de 2024, a soma dos 144 municípios dá 56.068, o mesmo número da atribuição da Fase 1, calculado por outra implementação (`sjoin`).
- **Situação:** proposta.

### D-2.4 `focos_por_mes` inclui os meses sem foco

- **Decisão:** o dicionário tem **todos** os meses do período, inclusive os de valor 0 (ex.: pedido de janeiro a abril → 4 chaves). A soma dos valores é sempre igual a `total_focos` (teste).
- **Por quê:** o C-3 diz "só meses do período"; incluir os zeros mantém essa regra e deixa o gráfico mensal do front-end (Fase 4B) sem buracos.
- **Situação:** proposta; a equipe confirma (interpretação do C-3).

### D-2.5 Mapa

- **Decisão:** `matplotlib` com backend `Agg` e `Figure` criada direto (sem `pyplot`, que guarda estado global). Figura de 6 × 6 polegadas (900 × 900 pixels com DPI 150). Contorno do município como um único `PathPatch` (multipolígonos e furos corretos), pontos dos focos, título com nome, período e total, crédito "Dados: Programa Queimadas/INPE · Malha: IBGE", e a frase "Nenhum foco no período" quando o total é 0.
- **Densidade (KDE):** soma de uma gaussiana por foco numa grade de 200 × 200 sobre o município, com largura de banda pela regra de Scott, calculada com numpy em blocos de 500 focos (sem `scipy`, que seria mais uma dependência). A mancha é recortada no contorno do município. É trabalho de CPU de verdade, proporcional ao número de focos; nenhuma espera artificial (RNF-2.1).
- **Conferência visual (CA-2.5):** `scripts/mapas_exemplo.py` grava em `dados/mapas_exemplo/` os mapas de São Félix do Xingu (grande, 7.356 focos), Belém (pequeno, 9 focos) e Ananindeua (sem focos), com e sem densidade.
- **Atenção para a Fase 5:** na primeira importação, o matplotlib grava um cache de fontes em `~/.config/matplotlib` ou `~/.cache/matplotlib`. No EC2, o user data deve definir `MPLCONFIGDIR` para uma pasta gravável (ex.: `/tmp/matplotlib`).
- **Situação:** proposta.

### D-2.6 Bench local

- **Decisão:** `scripts/bench_local.py` mede o modo sequencial e o `ProcessPoolExecutor` (`spawn`) com 1, 2 e 4 processos, 3 repetições cada. Cada processo carrega os dados uma vez (`initializer`) e a criação dos processos fica fora da medição (aquecimento), porque no sistema os trabalhadores ficam ligados. O bench confere que os 144 totais são iguais em todos os modos (RNF-2.2).
- **Saídas:** `docs/medicoes/bench_local.csv` (`modo,processos,repeticao,segundos`, como na RF-2.4) e `bench_local.md` (média, desvio, tempo por município e ganho). Variantes com densidade ou outro DPI gravam com sufixo (`bench_local_densidade.*`).
- **Situação:** proposta.

### D-2.7 Calibração da duração (CA-2.7): densidade ligada e período de vários anos

Meta (RNF-2.3): pelo menos **0,83 s por tarefa no EC2**. Com 2 instâncias × 2 processos, são 36 tarefas por processo, e 30 s ÷ 36 = 0,83 s.

Medido nesta máquina (AMD Ryzen 5 5600X, 12 CPUs lógicas; o t3.small é mais lento e tem 2 vCPUs), 144 municípios, 2024:

| Configuração | Tempo médio por município (sequencial) | 144 municípios, sequencial | Com 4 processos | Ganho com 4 processos |
| --- | ---: | ---: | ---: | ---: |
| DPI 150, sem densidade (`bench_local.md`) | 0,060 s | 8,7 s | 2,3 s | 3,7× |
| DPI 150, com densidade (`bench_local_densidade.md`) | 0,23 s | 33,6 s | 15,3 s | 2,2× |

- **Mesmo com densidade, a média fica cerca de 3,5 vezes abaixo da meta.**
- **O custo é muito desigual entre municípios.** Com densidade, a mediana é cerca de 0,1 s e o máximo é cerca de 4 s (São Félix do Xingu, 7.356 focos); só 7 municípios passam de 0,83 s. A densidade custa na proporção do número de focos.
- **O ganho com 4 processos cai de 3,7× para 2,2× com densidade.** Prováveis causas: o cálculo da densidade movimenta muita memória (blocos de 40.000 células × 500 focos) e os processos disputam a memória; além disso, as poucas tarefas grandes seguram o fim do lote. Com 2 processos, que é o que cada t3.small terá, o ganho continua bom (1,8× com densidade e 1,9× sem).
- **Período maior aumenta o trabalho sem artifício.** Com densidade, São Félix do Xingu leva 3,8 s em 2024 e 11,8 s em 2020–2024 (22.977 focos); Moju vai de 0,65 s para 2,3 s.

**Opções para a equipe:**

- **(a)** Ligar a densidade (`CAMADA_DENSIDADE=1`) e usar um **período de vários anos** no pedido da demonstração (ex.: 2020–2024). É trabalho real e o contrato não muda. A carga mínima (1 ano) continua sendo processada nos testes e nas medições.
- **(b)** Ligar a densidade e aumentar a grade dela de 200 × 200 para 400 × 400 (cerca de 4 vezes o custo da densidade). Hoje a grade é uma constante no código; torná-la configurável seria uma variável nova no C-7.
- **(c)** Subir o DPI (`DPI_MAPA`). Ajuda pouco: o desenho é a parte barata (São Félix com densidade leva 3,26 s com DPI 150 e 3,31 s com DPI 300).

**Decisão: opção (a).** A densidade fica ligada por padrão (`CAMADA_DENSIDADE=1`; C-7 atualizado) e o pedido da demonstração usa um período de vários anos.

- **Quantos anos:** decidido na Fase 6, com o tempo medido no EC2. Ponto de partida: 2020–2024, que localmente custa cerca de 3 a 4 vezes o de 2024 nos municípios com muitos focos.
- **Efeitos para as próximas fases:**
  - **Fase 4:** o trabalhador carrega os Parquets de todos os anos do período do pedido (D-1.9).
  - **Fase 4:** uma tarefa grande pode passar de 30 s no EC2 (São Félix do Xingu leva 11,8 s com 5 anos nesta máquina). Por isso a renovação da visibilidade da mensagem a cada 10 s (C-4) é obrigatória, e não um detalhe.
  - **Fase 6:** medir com 1 ano (carga mínima) e com o período da demonstração.
- **Situação:** confirmada pela equipe.

---

## Fase 3 — Stack de dados na AWS e serviço de entrada

### D-3.1 Nomes fixos dos recursos

- **Decisão:** stack `queimadas-dados`. Tabelas `queimadas-pedidos`, `queimadas-resultados` e `queimadas-trabalhadores`; filas `queimadas-tarefas`, `queimadas-eventos` e as DLQs `-dlq`; buckets `queimadas-processamento-<AccountId>` e `queimadas-artefatos-<AccountId>`.
- **Por quê:** fica fácil achar cada recurso no console durante a demonstração. O número da conta torna o nome do bucket único no mundo. Os serviços não usam esses nomes direto: leem das variáveis de C-7, que o `implantar_dados.sh` grava em `.env.local` a partir das saídas da stack.
- **Alternativa descartada:** nomes gerados pelo CloudFormation (`queimadas-dados-TabelaPedidos-1A2B3C`). Garantem unicidade, mas são difíceis de reconhecer no console.
- **Situação:** proposta.

### D-3.2 A API lê a malha do S3 (RF-3.6)

- **Decisão:** ao iniciar, a API lê `s3://<BUCKET_PROCESSAMENTO>/dados/malha/municipios_pa.geojson` (chave de C-5) e tira dele os 144 códigos. Se o arquivo faltar ou não tiver 144 códigos `15xxxxx`, a API não sobe.
- **Por quê:** a spec citava `dados/malha/municipios_pa.geojson`, mas a Fase 1 grava o arquivo local em `dados/processados/`. Lendo do S3, a API funciona igual no computador da equipe e no EC2, onde o pacote do código (Fase 5) não leva a pasta `dados/`.
- **Contrato alterado:** C-1 (a entrada passa a ler `dados/malha/` no S3) e RF-3.6. Também a tabela "Dados e consistência" da seção 2 do plano.
- **Alternativa descartada:** ler o arquivo local `dados/processados/municipios_pa.geojson`. No EC2, o user data teria que baixar o arquivo antes de subir a API.
- **Situação:** confirmada pela equipe.

### D-3.3 Cliente de baixo nível do DynamoDB na API

- **Decisão:** a API usa `cliente("dynamodb")` com `TypeSerializer`/`TypeDeserializer`, e não `recurso("dynamodb").Table(...)`.
- **Por quê:** a FastAPI roda cada endpoint `def` numa thread. O cliente do boto3 pode ser usado por várias threads ao mesmo tempo; o `resource` não pode (documentação do boto3).
- **Situação:** proposta.

### D-3.4 Validação do corpo e códigos de erro novos

- **Decisão:** o corpo do POST é validado à mão em `pedidos.py`, não por um modelo do pydantic, para devolver os códigos de C-6.1 (`periodo_invalido`, `satelite_invalido`). Datas só no formato `AAAA-MM-DD` (o `date.fromisoformat` sozinho aceitaria `20240101`). Todos os anos do período precisam estar em `ANOS_DISPONIVEIS`, não só os das pontas.
- **Códigos acrescentados em C-6** (antes caíam no formato padrão da FastAPI): `corpo_invalido`, `parametro_invalido`, `rota_nao_encontrada`, `metodo_nao_permitido` e `satelite_invalido`.
- **CA-3.9 atualizado:** "período fora de 2024" virou "período fora dos anos carregados", porque desde a D-1.2 os anos são 2003 a 2025.
- **Situação:** proposta.

### D-3.5 Reenvio das entradas recusadas no `SendMessageBatch`

- **Decisão:** cada lote de 10 tem até 4 envios no total. Entre eles, a espera é de 0,2 s, 0,4 s e 0,8 s, e cada reenvio leva só as entradas que voltaram em `Failed`. Entrada com `SenderFault=True` (erro na própria mensagem) não é repetida: a API responde 503 na hora. Isso fica por cima das tentativas que o botocore já faz em cada chamada (C-8).
- **Situação:** proposta.

### D-3.6 Publicação interrompida

- **Como funciona (C-6.1):** se o SQS falhar depois do PutItem, o pedido fica com `tarefas_publicadas` falso e a API responde 503. Um POST repetido com a mesma chave **mais de 30 s depois** da criação publica as 144 tarefas de novo.
- **Limite conhecido:** as tentativas do cliente CLI acabam em cerca de 5 s. Se o SQS cair no meio da publicação, as tarefas só saem quando alguém repetir o envio depois de 30 s (`enviar --chave <a mesma> ...`). A espera de 30 s existe para não publicar enquanto a requisição original ainda pode estar publicando. Mesmo publicada duas vezes, cada tarefa é processada uma vez só, porque o consumidor é idempotente (Fase 4).
- **Situação:** proposta.

### D-3.7 `QUEIMADAS_URL` lida pelo próprio cliente CLI

- **Decisão:** o `cliente/queimadas_cli.py` lê `QUEIMADAS_URL` direto do ambiente. É a única variável lida fora de `comum/config.py` (C-7 atualizado).
- **Por quê:** o cliente roda no computador do usuário, só com `httpx`, sem o restante do repositório. A configuração em `comum/config.py` é a dos serviços.
- **Situação:** proposta.

### D-3.8 Logs em JSON

- **Decisão:** `comum/logs.py` escreve uma linha JSON por evento no stdout: `instante`, `nivel`, `evento` e os campos. A API grava uma linha por requisição (método, caminho, status, duração, `pedido_id`, `idempotency_key`) e roda com `--no-access-log`, porque o log de acesso do uvicorn não é JSON. Nenhum outro cabeçalho vai para o log.
- **Uso na Fase 4:** os trabalhadores usam o mesmo módulo.
- **Situação:** proposta.

### D-3.9 Prazos e tentativas nos scripts da AWS CLI

- **Decisão:** `scripts/aws_comum.sh` fixa a região `us-east-1`, liga o modo `standard` da CLI com `AWS_MAX_ATTEMPTS=4` e passa `--cli-connect-timeout 10 --cli-read-timeout 60` em toda chamada (C-8). Os três scripts carregam esse arquivo.
- **Situação:** proposta.

### D-3.10 Quem roda os scripts que criam recursos

- **Decisão:** o Claude Code escreve os scripts, mas não os executa. Quem roda `implantar_dados.sh`, `enviar_para_s3.py`, `teste_fumaca_learner_lab.sh` e `remover_dados.sh` é o integrante com o Learner Lab ligado, que cola as saídas no pull request como prova.
- **Situação:** confirmada pela equipe.

### D-3.11 Resultado do teste de fumaça (CA-3.3)

- **Resultado (2026-11-27, 23:52 UTC):** o Learner Lab **aceitou a AMI do Ubuntu 24.04** (`ami-0a951420c495183dc`, pelo parâmetro público do SSM) numa **t3.micro** com o perfil **`LabInstanceProfile`** e IMDSv2 obrigatório. O agente do **Session Manager ficou `Online`** e a instância foi encerrada pelo próprio script: a listagem final de instâncias do teste veio vazia. O plano B (Amazon Linux 2023) não foi necessário.
- **Efeito para a Fase 5:** as instâncias usam Ubuntu 24.04 (Python 3.12 do sistema, D-0.1), com o id da AMI lido do mesmo parâmetro do SSM, nunca fixo no template. O acesso principal é o Session Manager.
- **Prova:** `docs/medicoes/teste_fumaca_learner_lab.md`.
- **Situação:** confirmada pelo teste.

---

## Fase 4 — Serviço de processamento, eventos e consolidação

### D-4.1 `INSTANCIA_ID` e `AZ` continuam vindo do ambiente

- **Decisão:** não existe `metadados.py`. O Python só lê `INSTANCIA_ID` e `AZ` do ambiente (D-0.3). Na AWS, o user data da Fase 5 consulta o IMDSv2 e grava os dois em `/etc/queimadas.env` (RF-5.3). O supervisor exporta o próprio `INSTANCIA_ID` antes de criar os consumidores, para todos usarem o mesmo valor.
- **Por quê:** a spec da Fase 4 pedia `metadados.py`, mas isso contradizia a D-0.3 e o RF-5.3. Mantém a configuração sem chamada de rede.
- **Situação:** confirmada pela equipe (RF-4.7 e artefatos da spec atualizados).

### D-4.2 Falha de tarefa leva o pedido a `FALHOU`

- **Decisão:** ficam o RF-4.4 e os eventos `municipio_falhou` e `consolidacao_falhou`. No 5º recebimento com erro, o consumidor avisa a entrada e não apaga a mensagem; no 6º, o SQS a move para a DLQ.
- **Situação:** confirmada pela equipe.

### D-4.3 O trabalhador lê também o arquivo do ano seguinte

- **Problema encontrado:** os arquivos do INPE são separados por ano em UTC. Um foco de 01/01/2025 às 01:00 UTC é 31/12/2024 às 22:00 em Belém e está em `focos_pa_2025.parquet`. Lendo só os anos do período, um pedido que termina em 31/12 perderia os focos das últimas 3 horas do ano.
- **Decisão:** para o período de A a B, o trabalhador lê os anos de A a B+1, se B+1 existir no S3. O filtro exato por `data_local` continua em `processar_municipio`. Teste: `test_foco_de_31_12_em_belem_que_esta_no_arquivo_do_ano_seguinte_conta`.
- **Limite:** para 2025, não há arquivo de 2026, então os focos de 31/12/2025 entre 21:00 e 23:59 (horário de Belém) ficam de fora.
- **Situação:** proposta.

### D-4.4 Dados do S3 em cada consumidor

- **Decisão:** na partida, cada consumidor baixa a malha e os 23 Parquets para `/tmp/queimadas/` (cerca de 26 MB). Se o ETag do S3 é o mesmo da última vez, reaproveita o arquivo. Cada Parquet só é lido para a memória quando uma tarefa pede aquele ano, e só com as colunas `lat`, `lon`, `data_local` e `bioma`. O período da última tarefa fica guardado, porque as 144 tarefas de um pedido usam o mesmo período.
- **Download simultâneo:** dois consumidores da mesma máquina podem baixar o mesmo arquivo ao mesmo tempo. Cada um escreve num arquivo temporário com o próprio PID e troca o nome no fim com `os.replace`, que é atômico.
- **Situação:** proposta.

### D-4.5 Consolidação

- **Decisão:** com menos itens que municípios na malha, a consolidação levanta `ResultadosIncompletos`. O tratamento é o mesmo de qualquer erro: a mensagem volta depois de 30 s e, no 5º recebimento, vai o `consolidacao_falhou` (RF-4.5 + RF-4.4).
- **Mapa do Pará:** coroplético em escala de raiz quadrada (`PowerNorm` com gamma 0,5). Em escala linear, os poucos municípios com milhares de focos ficariam vermelhos e todo o resto quase branco. Município sem foco fica na cor de fundo.
- **Situação:** proposta.

### D-4.6 Condições do consumidor de eventos

- **Decisão:**
  - Toda condição inclui `attribute_exists(pedido_id)`: sem ela, um evento de pedido desconhecido faria o `UpdateItem` criar um item novo.
  - A passagem para `CONSOLIDANDO` exige também `status = PROCESSANDO`, o status de origem como pede o C-2. Sem isso, se o `pedido_consolidado` chegasse antes dessa marcação, o pedido voltaria de `CONCLUIDO` para `CONSOLIDANDO`.
- **RF-4.8 atualizado** com as duas condições.
- **Situação:** proposta.

### D-4.7 Sinais: o tratador só anota

- **Problema encontrado no ensaio local:** o supervisor travava no Ctrl+C. O tratador de sinal chamava `parar.set()` num `Event` do multiprocessing enquanto o próprio supervisor esperava nesse `Event`. O `set()` fica esperando que os processos em espera acordem, e o que estava esperando era o próprio supervisor.
- **Decisão:** no supervisor e nos consumidores, o tratador de `SIGTERM`/`SIGINT` só anota que o sinal chegou. O laço principal confere essa anotação. O consumidor ignora `SIGINT`, porque o Ctrl+C chega a todos os processos do terminal e quem coordena o desligamento é o supervisor.
- **Ensaio:** supervisor com 2 processos contra um endereço inexistente. Os consumidores morreram, foram recriados depois de 5 s e o Ctrl+C terminou tudo com `supervisor_encerrado`.
- **Situação:** proposta.

### D-4.8 Ajustes no código comum

- **Decisão:**
  - `para_dynamo`, `de_dynamo` e `para_json` foram para `comum/dynamo.py`, porque os dois serviços usam.
  - O cliente S3 usa assinatura v4 (`signature_version="s3v4"`): por padrão, o boto3 gerava link pré-assinado com a assinatura v2, que a AWS recusa em buckets novos.
- **Situação:** proposta.

### D-4.9 Testes contra a AWS fora do `make test`

- **Decisão:** o teste de integração (`tests/integracao/test_kill_consumidor.py`) tem o marcador `aws`, e o `pyproject.toml` usa `-m 'not aws'` por padrão. `make teste-integracao` roda o teste com o `.env.local` carregado.
- **Como o teste funciona:** publica UMA tarefa de São Félix do Xingu (2020–2024, a mais longa) e mata com `kill -9` o trabalhador A inteiro (supervisor e consumidor) no meio do cálculo. Depois confere que B termina depois do visibility timeout, com `receive_count` ≥ 2 e a DLQ vazia, e apaga o item e o PNG de teste. O pedido completo com 144 municípios e `kill -9` fica para a demonstração manual (guia 02).
- **Situação:** proposta.

### D-4.10 Execução contra a AWS (2026-11-28)

Dois trabalhadores locais (A e B, 2 processos cada, AMD Ryzen 5 5600X), API e consumidor de eventos no mesmo computador, stack de dados real no Learner Lab. Densidade ligada, DPI 150, período 2024.

| Pedido | Situação | Duração | Tarefas (A / B) | Observação |
| --- | --- | ---: | --- | --- |
| `7ab695a1…` | `CONCLUIDO` | 56,4 s | 84 / 59 nos logs | Pedido normal. Uma tarefa de B não aparece no log: o Ctrl+C no terminal derrubou também o `tee` antes das últimas linhas |
| `f807a733…` | `CONCLUIDO` | 74,5 s | 108 / 37 | **`kill -9` no trabalhador B** no meio do pedido. As 2 tarefas em andamento em B (`1504059`, `1504901`) voltaram depois do visibility timeout e A as terminou com `receive_count` 2. 144 itens em `resultados`, DLQ vazia |
| `e08cedca…` | `CONCLUIDO` depois da repetição | — | — | Publicação interrompida no 10º lote; recuperado repetindo o POST com a mesma chave (ver abaixo) |

- **Totais:** nos dois pedidos concluídos, `total_focos` = soma do `resumo.csv` = **56.068**. São os 56.070 focos do arquivo de 2024 menos os 2 que ficam fora da malha do IBGE, o mesmo número do `validacao_dados_2024.md`. Nenhum foco desse arquivo muda de ano no horário de Belém: as passagens do satélite de referência são entre 15h e 19h UTC (D-1.9). A regra da D-4.3 continua valendo para outros dados.
- **Pedido `e08cedca…`: publicação interrompida.** Ficou com 90 de 144 municípios e `tarefas_publicadas = false`, com as filas e a DLQ vazias. A API gravou o pedido e publicou 9 dos 15 lotes, exatamente 90 tarefas; o 10º lote falhou e a requisição terminou com erro. Os trabalhadores processaram as 90 tarefas que existiam. Esse é o caso da D-3.6.
  - **Causa do erro no 10º lote:** a confirmar no log da API daquele horário (00:38 UTC), na linha `dependencia_indisponivel`.
  - **Recuperação, feita e conferida (CA-3.10 na AWS real):** o POST foi repetido com a **mesma** `Idempotency-Key`, mais de 30 s depois. A API publicou de novo as 144 tarefas, os trabalhadores pularam na etapa 1 as 90 que já tinham resultado e o pedido terminou `CONCLUIDO`. No fim: `tarefas_publicadas = true`, 144 códigos no conjunto, 144 itens em `resultados` (nenhum duplicado) e `total_focos` 56.068, igual aos outros dois pedidos.
  - **Não foi `purge-queue`:** o integrante não rodou esse comando. O aviso de esperar 60 s depois de um `purge-queue` continua no guia 02, porque o risco existe.
- **Ctrl+C com `tee`:** o Ctrl+C chega também ao `tee`, que morre antes das últimas linhas do trabalhador. O desligamento em si funciona (D-4.7), mas o fim do log se perde. Na AWS não acontece, porque os logs vão para o journald.
- **Links pré-assinados (CA-4.11):** abertos no navegador. O `resumo.csv` baixou (144 linhas, soma 56.068) e os PNGs abriram: o mapa do Pará e o de São Félix do Xingu (7.356 focos). Para abrir, use `xdg-open "$(curl … | jq -r …)"`: copiar o link do terminal quebrou a URL numa tentativa (`AuthorizationQueryParametersError`).
- **Duração do pedido `e08cedca…`:** 1.500 s. Esse número inclui os ~25 minutos em que o pedido ficou parado até o POST ser repetido, então **não é medida de desempenho**.
- **`make teste-integracao` (CA-4.7, versão automatizada): `1 passed` em 71 s.** Tarefa de São Félix do Xingu, 2020–2024: 22.977 focos, 11,6 s de cálculo.
  - O trabalhador A recebeu a tarefa às 01:09:59,9 e foi morto com `kill -9` 2 s depois, antes da primeira renovação.
  - A mensagem reapareceu quando venceram os 30 s contados do recebimento. B a recebeu às 01:10:29,8, com `receive_count` 2.
  - B renovou a visibilidade 10 s depois, como previsto, e terminou as 5 etapas 41 s depois do kill.
  - Resultado gravado por B, fila vazia, DLQ sem mudança. O teste apagou o item e o PNG que gravou.

---

## Fase 4B.1 — Base do front-end, arquitetura e cliente da API

### D-4B1.1 Ferramentas e versões

- **Decisão:** Vite 8.4.0, React 19.3.1, TypeScript 6.0.3 (`strict` + `noUncheckedIndexedAccess`), ESLint 10.16.0 com typescript-eslint 8.74.0, Prettier 3.10.1, Vitest 5.1.2 (jsdom + Testing Library) e lucide-react 1.82.0 (ícones do handoff). Todas com versão exata no `package.json` (`--save-exact`) e `package-lock.json` versionado. Node.js 22.12 ou mais novo.
- **Por que TypeScript 6 e não 7:** o typescript-eslint 8.74 aceita TypeScript `>=4.8.4 <6.1.0`.
- **Navegação:** por estado em `app/`, sem biblioteca de rotas. A 4B.1 só abre e recolhe painéis. As rotas do handoff entram quando houver tela de dados (ver D-4B1.4).
- **Situação:** proposta.

### D-4B1.2 Medidas que não estão nos tokens

- **Problema:** a RG-4B.2 pede cores e medidas só por variáveis de `tokens.css`, mas o handoff dá várias medidas só na descrição dos componentes (seção 2), como o selo de 26 px, o painel largo de 720 px, o botão `sm` de 36 px, o crédito em branco 90% e o texto de erro #ff9b9b na barra.
- **Decisão:**
  - `tokens.css` fica **idêntico** ao bloco do handoff. Um teste compara os dois.
  - As medidas da seção 2 viram variáveis em `shared/styles/componentes.css`, cada uma com a seção de origem. Quando a medida sai de uma conta com tokens, a variável é a conta (ex.: 72 = `--topbar-h` + `--space-4`).
  - Fora desses dois arquivos, `tests/estilos.test.ts` reprova qualquer `px`, `#cor` ou `rgb()/rgba()` em `.css` e `.tsx`.
- **Selos sobre a barra escura:** o handoff só define o Concluído escuro (#7fe0b0 sobre #0f3d2a) e o Processando escuro (ciano sobre `--brand-900`). Para os outros, a proposta usa cores que já existem: Consolidando igual ao Processando, Recebido em `--night-text` sobre `--night-800` e Falhou em #ff9b9b, a cor de erro da própria barra, sobre `--night-800`.
- **Situação:** proposta.

### D-4B1.3 Formatos e esperas do handoff × contratos

- **Formatos:** a seção 5.2 do handoff traz formatos de resposta "sugeridos" (`id`, `inicio`/`fim` em ISO com hora, `focos` como lista de pares…) e pede para confirmar com o back-end. Valem os de C-6 (RG-4B.3): os tipos do front espelham C-6, e o handoff não é contrato.
- **Esperas:** a seção 8 do handoff sugere novas tentativas de 1 s, 2 s e 4 s. O cliente segue C-8 (0,5 s, 1 s e 2 s, mais variação), igual ao cliente CLI, como pedem a RF-4B1.4 e o prompt.
- **Situação:** proposta.

### D-4B1.4 Ponto em aberto: rotas do front × caminhos da API

- **Problema:** o handoff sugere rotas do front como `/relatorios/novo` e `/relatorios/:id`. Esses são os mesmos caminhos da API (C-6), e o C-6.9 manda devolver `index.html` só fora de `/relatorios`, `/mapa-publico` e `/saude`. Com essas rotas, recarregar a página em `/relatorios/<id>` traria o JSON da API, não a tela. Em desenvolvimento, o proxy do Vite faria o mesmo.
- **Opções para a 4B.3/4B.5:**
  - **(a)** rotas do front com outro prefixo, ex. `/pedidos/:id`;
  - **(b)** roteamento por hash (`/#/relatorios/:id`);
  - **(c)** a API decidir pelo cabeçalho `Accept: text/html`.
- **Situação:** pendente para a equipe. Não afeta a 4B.1, que não tem rotas.

### D-4B1.5 Ponto em aberto: campo de data com ou sem hora

- **Problema:** o handoff desenha os campos com "dd/mm/aaaa hh:mm" e o atalho "2024 inteiro" como 01/01/2024 00:00 – 31/12/2024 23:59. O C-6.1 recebe só datas (`AAAA-MM-DD`, dias inteiros no horário de Belém, D-1.3).
- **Proposta:** o `CampoData` da 4B.1 usa só a data (seletor do navegador, que devolve `AAAA-MM-DD`). Isso fica na lista de diferenças do `docs/frontend.md`.
- **Situação:** a equipe decide na 4B.3: manter só a data ou mudar o C-6.1 para aceitar hora.

### D-4B1.6 Detalhes visuais

- **Símbolo da marca:** ícone `Flame` do lucide num quadrado `--brand-500`, porque o handoff descreve o símbolo (32 px) mas não traz o arquivo.
- **Fontes:** Outfit e JetBrains Mono vêm do Google Fonts, pelo `@import` do próprio `tokens.css` do handoff. Sem internet, o navegador usa as fontes de reserva dos tokens (`system-ui`, `ui-monospace`).
- **Trilho:** cada item tem como nome acessível o rótulo visível ("Mapa"). A dica ("Mapa público") aparece no hover e no foco.
- **Conferência visual:** captura em 1440 × 900 do build com o painel fechado, comparada com o esqueleto das telas 1 e 3: barra, trilho, "Sobre" no pé e crédito em left 80 / bottom 16. A comparação lado a lado de cada estado fica para o pull request (CA-4B1.3).
- **Situação:** proposta.

---

## Fase 4B.2 — Feature mapa e os dados que ela usa

### D-4B2.1 Malha simplificada: tolerância de 0,005°

- **Decisão:** `shapely.coverage_simplify` com tolerância de **0,005°** (cerca de 550 m, meio pixel no zoom 7, que é o enquadramento do Pará) e coordenadas com 5 casas. A malha estática `frontend/public/dados/municipios_pa.geojson` ficou com **574 KB** e 144 municípios, abaixo de 1 MB (RF-4B2.1). Fica versionada no Git, porque é dado de referência pequeno e não muda. É gerada por `make malha-web`.
- **Por que `coverage_simplify`:** simplificar município por município abre frestas e sobreposições entre vizinhos. Essa função simplifica a malha inteira e mantém as divisas iguais dos dois lados.
- **Tolerâncias medidas:** 0,002° → 1,3 MB (passa do limite); 0,005° → 635 KB; 0,01° → 342 KB (fica serrilhado no zoom 8).
- **Contorno do estado:** `contorno_pa.geojson` (58 KB), a união dos municípios simplificados, para a linha de 2 px do handoff (4.3).
- **A consolidação usa a mesma tolerância** no `municipios_contagem.geojson` (`servico_processamento/geojson.py`).
- **Situação:** proposta.

### D-4B2.2 GeoJSON do pedido comprimidos com gzip

- **Decisão:** `municipios_contagem.geojson` e `focos.geojson` vão para o S3 com `ContentEncoding: gzip`, e o navegador descomprime sozinho. Com os dados reais de 2024, o `focos.geojson` cai para **695 KB** comprimido (56.068 pontos), e o de municípios para 182 KB.
- **Regra dos focos:** cada foco recebe o município pela mesma regra da contagem (RF-2.2: borda incluída; na divisa, o menor código). A soma por município bate com `resultados`. Conferido com os dados reais de 2024: 56.068 pontos, como no relatório da Fase 1.
- **Contratos alterados:**
  - **C-5:** ContentEncoding dos dois arquivos; `publico/mapa_atual.json` ganha `total_focos` e `municipios_com_focos`.
  - **C-6.5:** novo erro 404 `mapa_indisponivel`, para pedido consolidado antes da 4B.2.
  - **C-6.7:** a resposta ganha `total_focos` e `municipios_com_focos`, que o cartão da tela 1 mostra, e os dois links GeoJSON; esses campos vêm `null` se o mapa público for anterior à 4B.2.
- **Risco para a Fase 6:** um período de vários anos tem centenas de milhares de pontos (2020–2024 ≈ 230 mil). O download comprimido continua pequeno, mas o desenho no navegador fica mais lento. Medir na Fase 6; a camada "Pontos dos focos" pode ser desligada no menu.
- **Situação:** proposta.

### D-4B2.3 Fundos do mapa

- **Decisão:**
  - **Satélite:** Esri World Imagery, escolhido pela equipe, com a atribuição "Tiles © Esri — Source: Esri, Maxar, Earthstar Geographics…".
  - **Fundo claro:** Esri World Light Gray Canvas, com a atribuição "Tiles © Esri — Esri, HERE, Garmin, © OpenStreetMap contributors".
- **Mudança na implementação:** a equipe tinha escolhido o CARTO Positron, sugerido no handoff. Na conferência visual, os tiles do CARTO vieram com a marca "API KEY REQUIRED": o serviço passou a exigir chave de API. A equipe trocou pelo cinza-claro da Esri, que funciona sem chave e é o mais parecido com as telas. O OpenStreetMap padrão foi descartado: é colorido e com rótulos, e disputa com as cores do coroplético.
- **Atribuição:** o controle de atribuição do Leaflet fica no canto inferior direito, acima da escala. O crédito "Dados: Programa Queimadas/INPE" aparece em todas as camadas (RG-4B.4).
- **Spec atualizada:** RF-4B2.5 e o ponto em aberto da fonte de satélite.
- **Situação:** confirmada pela equipe.

### D-4B2.4 Como o front desenha o mapa

- **Cores pelos tokens:** o Leaflet recebe as cores como texto. Para não repetir `#fff1a8` no código (RG-4B.2), `lerToken("--map-c1")` lê o valor do `tokens.css` carregado na página.
- **Pontos dos focos:** `L.circleMarker` num `L.canvas()` próprio, no pane `focos` e sem clique, para o clique cair no município de baixo. O raio muda com o zoom, como no handoff 4.4.
  - **Erro encontrado na conferência:** o clique e o hover não chegavam aos municípios, então o popup não abria.
  - **Causa:** o elemento `<canvas>` cobre o mapa inteiro, acima do pane dos municípios, e recebe os eventos do mouse mesmo com os pontos marcados como não interativos.
  - **Correção:** `pointer-events: none` no canvas do pane `focos` (`MapaPara.module.css`).
- **Zoom fracionado:** `zoomSnap` de 0,25, para o Pará preencher a área livre ao enquadrar com o painel aberto ou fechado.
- **Popup:**
  - abre no ponto clicado, e não no centroide, que pode cair fora de um município côncavo (o handoff sugere `polylabel`, uma dependência a mais);
  - mostra nome, código IBGE, total, classe, posição no ranking e o crédito;
  - "Ver detalhes" só aparece quando o `app/` passa o `onVerDetalhes` (4B.4);
  - **Erro encontrado na conferência:** num município do norte, o popup abria atrás da barra superior e ficava cortado. O Leaflet desloca o mapa para mostrar o popup inteiro, mas só considera as bordas do mapa, que ocupa a tela toda. Agora o popup recebe a área livre (`autoPanPaddingTopLeft` e `autoPanPaddingBottomRight`): abaixo da barra, à direita do trilho ou do painel, longe dos controles e da legenda, com 12 px de folga (handoff 2.13). Se o popup não cabe, o mapa desliza até caber;
  - o gráfico mensal entra com o detalhe do município (4B.4).
- **Esc:** o mapa trata o Esc antes do `app/` (fase de captura) e marca o evento. A ordem do handoff 7.2 fica: primeiro o popup, depois o menu de camadas, depois o painel.
- **"Atualizado há N min":** calculado de `gerado_em`, a hora em que a API leu o mapa público. O `concluido_em` aparece no cartão como período do relatório. O mapa público é lido de novo a cada 60 s e os GeoJSON só são baixados de novo quando o pedido publicado muda.
- **Situação:** proposta.

### D-4B2.5 Conferência visual sem a AWS

- **Como foi feita:** com os dados locais de 2024, gerei os dois GeoJSON pela mesma função da consolidação e respondi o `/mapa-publico` com um servidor falso na porta 8000, só para a captura, fora do repositório. A captura em 1440 × 900 confere com a tela 1: barra com selo Concluído e "Último relatório", cartão do mapa público, "Atualizado agora", controles, legenda vertical, crédito, escala e atribuição.
- **Diferenças vistas:**
  - com os dados reais, os pontos cobrem boa parte do sul do Pará, enquanto as telas usam poucos pontos fictícios;
  - o fundo cinza-claro da Esri traz os nomes de países ("BRAZIL", "FRENCH GUIANA").
- **Conferência com a stack real (2026-11-28):** depois do `make implantar` (CORS no bucket) e de um pedido de 2024 (`#df94…`), o front em `npm run dev` carregou o mapa público e os dois GeoJSON direto do S3 pelo link pré-assinado. O mapa mostra o coroplético e os pontos, e o cartão traz 56.068 focos e 141 de 144 municípios com focos. Se o CORS do bucket não funcionasse, o navegador bloquearia os GeoJSON e o mapa ficaria só com a malha estática.

---

## Fase 4B.3 — Novo relatório e acompanhamento

### D-4B3.1 Campo de data: só a data (resolve a D-4B1.5)

- **Decisão:** os campos "Data de início" e "Data de fim" são só de data (dd/mm/aaaa no seletor do navegador, `AAAA-MM-DD` no corpo do POST). O atalho "2024 inteiro" preenche 01/01/2024 – 31/12/2024. O C-6.1 não muda: dias inteiros no horário de Belém, inclusivos nas duas pontas.
- **Mensagens:** as do handoff (seção 6). "Use o formato dd/mm/aaaa" fica sem o "hh:mm". Para datas fora dos anos carregados, o handoff não tem texto, e a mensagem é "Escolha datas entre 2003 e 2025, os anos com dados carregados." Os anos ficam numa constante da feature, igual ao padrão de `ANOS_DISPONIVEIS` (C-7).
- **Situação:** confirmada pela equipe.

### D-4B3.2 Rotas por hash (resolve a D-4B1.4)

- **Decisão:** `#/` (mapa público), `#/novo`, `#/pedidos/<id>`, `#/historico` e `#/sobre`, lidas e gravadas por `app/rotas.ts`, sem biblioteca de rotas.
- **Por quê:** recarregar a página e colar o link de um pedido funcionam no Vite e na FastAPI (4B.5) sem regra nova. O C-6.9 não muda.
- **Último pedido:** fica guardado em `localStorage` (`ignis.ultimoPedido`), para o item "Pedido" do trilho abrir o último pedido. Sem pedido nenhum, o item abre o Novo relatório.
- **Situação:** confirmada pela equipe.

### D-4B3.3 Zona e total de cada município no pedido

- **Decisão:** o consumidor de eventos grava no pedido o mapa `municipios`, `{ "<cod_ibge>": { "az", "total_focos" } }`, copiado do evento `municipio_concluido`, no mesmo `UpdateItem` do `ADD` do conjunto.
  - Gravar de novo o mesmo valor não muda nada, então evento repetido continua sem efeito.
  - O `GET /relatorios/{id}` devolve esse mapa.
- **Para que serve:** o mapa pinta os municípios concluídos pela classe durante o pedido (handoff, tela 3), e a barra e os cartões contam os municípios de cada zona.
- **Por que não quebra a separação dos serviços (R1):** a entrada só guarda o que recebeu no evento. Ela continua sem ler as tabelas do processamento.
- **Contratos:** C-3 ganhou o atributo `municipios`, criado como `{}` no POST (o DynamoDB só grava `municipios.<cod>` se o mapa existir). C-6.2 também mudou.
- **Situação:** confirmada pela equipe.

### D-4B3.4 Zonas: último concluído e "sem resposta"

- **Último concluído (RF-4B3.1):** `zonas.<az>` é gravado num **segundo** `UpdateItem`, com a condição `attribute_not_exists(zonas.<az>) OR zonas.<az>.em < :em`. Um evento atrasado não sobrescreve o mais novo e não trava o progresso, que já foi gravado no primeiro `UpdateItem`. Teste com moto: CA-4B3.6.
- **Sem resposta (RF-4B3.4):** a zona fica "sem resposta" quando `servidor_agora − max(zonas[az].em, processando_em) > 15 s`, com o pedido em PROCESSANDO. Usa o relógio do servidor. Testado com 14 s (não) e 16 s (sim).
  - **Depois do processamento** (CONSOLIDANDO, CONCLUIDO, FALHOU): a conta é contra o último município concluído no pedido inteiro. A zona que parou mais de 15 s antes das outras continua "Sem resposta".
    - **Erro encontrado na conferência:** a regra só valia em PROCESSANDO. Quando o pedido concluía, a zona que tinha caído voltava a aparecer como "Ativa".
    - **Depois do fim:** o cartão mostra "Sem resposta" sem o alerta das tarefas voltando para a fila.
  - **Pedido pausado só enquanto as tarefas voltam (pedido da equipe, como na tela 4):** de 15 s a 45 s sem notícia da zona (15 s + os 30 s do visibility timeout, C-4), o pedido fica pausado:
    - selo Pausado, barra listrada, nota "Pausado: realocando as tarefas da {zona}.";
    - aviso flutuante e ponto vermelho no trilho;
    - no cartão, o alerta "As tarefas dela voltam para a fila em até 30 s".

    Depois de 45 s, as tarefas da zona parada já voltaram para a fila e a outra zona as assumiu. O pedido volta ao normal ("Faltam N municípios.") e só o cartão continua "Sem resposta". Regras em `zonaRealocando` e `zonasPausandoOPedido`. Testes com 16 s e 45 s (pausado) e 46 s (sem pausa, ainda sem resposta), mais o teste do painel com 20 s e 50 s.
  - **Tela 4:** selo "Pausado", barra listrada, cartão da zona em vermelho, aviso flutuante e ponto vermelho no trilho.
- **Diferenças do design:**
  - "tarefas em andamento" de cada zona não aparece: viria da tabela `trabalhadores`, que a entrada não lê (C-1);
  - "Pausado: realocando N tarefas" virou "Pausado: realocando as tarefas da us-east-1b.", porque N não é conhecido;
  - os contornos tracejados dos municípios "processando agora" não aparecem, pelo mesmo motivo;
  - a zona só aparece depois de concluir o primeiro município. Rodando local, as zonas são as que os trabalhadores informarem: `AZ=us-east-1a NUM_PROCESSOS=2 make trabalhador` e `AZ=us-east-1b …` simulam as duas zonas.
- **Situação:** proposta.

### D-4B3.5 Envio do pedido e Idempotency-Key

- **Decisão:**
  - **Uma chave por envio:** `crypto.randomUUID()`, repetida nas 4 tentativas automáticas do cliente.
  - **Clique duplo:** um segundo clique enquanto o envio está em andamento é ignorado, por uma `ref`, e não pelo estado, porque o segundo clique pode chegar antes de o React redesenhar.
  - **Nova tentativa manual:** se o envio falhou (servidor fora) e o usuário clica de novo **sem mudar o período**, a chave é a mesma. Assim, se o pedido chegou a ser criado, a API devolve o mesmo pedido (C-6.1).
  - **Chave nova:** quando o período muda ou depois de um envio bem-sucedido.
- **Testes:** clique duplo = 1 POST; 503, 503, 202 com a mesma chave; quatro 503 e o "tentar de novo" com a mesma chave; 422 da API no campo de fim, como a validação local (tela 8a).
- **Situação:** proposta.

### D-4B3.6 Consulta periódica

- **Decisão:** `useAcompanhamento` consulta `GET /relatorios/{id}` a cada 2 s com `setTimeout` depois de cada resposta, e não com `setInterval`: uma consulta lenta não se sobrepõe à próxima.
- **Quando para:**
  - em CONCLUIDO e FALHOU;
  - num 404 (pedido não existe);
  - com a aba oculta (`visibilitychange`). Ao voltar para a aba, consulta na hora e retoma.
- **Erro numa consulta:** a tela mantém o último pedido lido e a consulta continua.
- **Situação:** proposta.

### D-4B3.7 Conferência visual sem a AWS

- **Como foi feita:** servidor falso na porta 8000, fora do repositório, com um pedido em PROCESSANDO: 72 municípios, as duas zonas e a 1b há 21 s sem concluir. A captura em 1440 × 900 confere com a tela 4: selos Processando e Pausado, barra listrada dividida por zona, cartão da 1b com "Sem resposta há 21 s", aviso flutuante, municípios concluídos pela classe e pendentes hachurados, legenda horizontal com "Não processado", ponto vermelho no trilho e "Pedido #8c21 · pausado em 72 de 144" na barra.
- **Tela 2:** também confere.
- **Diferença vista:** o seletor de data do Firefox mostra o próprio ícone de calendário à direita, além do ícone do design à esquerda.
- **Conferência com a stack real (2026-11-28):** pedido `#363e` com dois trabalhadores locais (`AZ=us-east-1a` e `AZ=us-east-1b`), gravado em vídeo. O trabalhador da 1a foi parado no meio do pedido com Ctrl+C. A tela mostrou "Sem resposta há 58 s" no cartão da 1a, o selo Pausado, a barra listrada, o aviso flutuante e o ponto vermelho no trilho. A 1b terminou o pedido, e a tabela de resultados ficou com exatamente 144 itens (`query --select COUNT`).
  - **Ctrl+C não é `kill -9`:** com o Ctrl+C, o trabalhador termina as tarefas que já tinha antes de sair, então nenhuma mensagem precisou voltar pela fila. A volta pela fila depois do `kill -9` já foi provada na Fase 4 (CA-4.7, `make teste-integracao`).
  - **O comando de `kill -9` com o PID tirado do log não funcionou** na sessão da equipe. O guia 02 (Passo 4, "Variante: duas zonas") ganhou um comando que não depende do log: ele acha o processo pelo `AZ` gravado no ambiente dele (`/proc/<pid>/environ`).

---

## Fase 4B.4 — Resultado, detalhe do município e histórico

### D-4B4.1 Telas e rotas

- **Decisão:**
  - `#/pedidos/<id>` mostra o **acompanhamento** enquanto o pedido roda (telas 3 e 4) e o **resultado** quando ele termina (tela 5, inclusive em FALHOU).
  - O detalhe do município tem rota própria, `#/pedidos/<id>/municipios/<cod>` (tela 6), com o item "Mapa" ativo no trilho, como na tela. "Voltar ao ranking" e o Esc voltam ao pedido.
  - O histórico abre qualquer pedido da lista: resultado se terminou, acompanhamento se ainda roda.
- **Ligações feitas no `app/`:**
  - "Ver detalhes" do popup do mapa e a linha do ranking abrem o detalhe. No mapa público, o detalhe usa o pedido publicado (`publico.pedido_id`).
  - "Ver ranking" do cartão do mapa público abre o resultado do pedido publicado.
- **Situação:** proposta.

### D-4B4.2 Detalhe do município sem chamada nova à API

- **Decisão:** a tela 6 usa o resultado do pedido (C-6.3), que já traz nome, total, `focos_por_mes` e o link do PNG de cada município. A feature `municipio` não chama a API: o `app/` passa os dados da feature `resultado`. A posição no ranking sai da mesma ordem do resultado (empate na mesma posição).
- **Gráfico mensal:** SVG próprio, sem biblioteca. Para períodos de mais de 12 meses, as barras ficam mais finas, os números saem de cima das barras (ficam na tabela oculta) e o mês aparece como "jan/24". Teste: a soma das barras é o total do município (CA-4B4.2).
- **Legenda do PNG:** "PNG · 900 × 900", lido da imagem. O handoff mostra "560 × 420", mas o PNG do processamento é 6 × 6 polegadas a 150 DPI.
- **Situação:** proposta.

### D-4B4.3 Downloads com nome de arquivo e links vencidos

- **Nome dos arquivos:** os links de C-6.3 levam `ResponseContentDisposition`, e o navegador baixa com os nomes do handoff:
  - `ignis-<id curto>-<início>-<fim>.csv`;
  - `ignis-<id curto>-para.png`;
  - `ignis-<id curto>-<cod_ibge>.png`.

  Mudança só no back-end da entrada (`resultado.py`); o C-6.3 ganhou uma nota.
- **Links vencidos (RF-4B4.1):** os links valem 15 min. Antes de "Baixar CSV", "Mapa do Pará" ou "Baixar PNG", o front confere `links_expiram_em` e, se faltar menos de 30 s, chama `GET /relatorios/{id}/resultado` de novo. Assim o usuário não recebe o 403 do S3. Uma miniatura PNG que não carrega mostra "Não foi possível gerar a miniatura." com "Tentar de novo", que também busca links novos.
- **Situação:** proposta.

### D-4B4.4 Pedido que falhou e erros de conexão

- **Pedido que falhou (tela 5 em erro):**
  - selo Falhou, aviso "O pedido falhou" e métricas em "—" com o motivo;
  - "Tentar de novo" cria um pedido **novo** com o mesmo período e uma chave nova (`criarPedidoComChaveNova`). A chave antiga devolveria o pedido que falhou.
- **Servidor fora (tela 8b):** quando o mapa público, o acompanhamento ou o resultado esgotam as tentativas com erro de rede, 5xx ou 429:
  - a barra superior mostra "Sem conexão com o servidor" e "Tentar de novo";
  - um véu cobre o mapa;
  - a legenda passa a "Último mapa carregado".

  Cada painel mostra o próprio erro com "Tentar de novo" (RF-4B4.4). O acompanhamento continua tentando sozinho a cada 2 s.
- **Situação:** proposta.

### D-4B4.5 Tabela dos 144 municípios (alternativa acessível ao mapa)

- **Decisão:** no resultado, "Ver todos os 144 municípios" abre a tabela completa (handoff 7.3, RF-4B4.5):
  - colunas Município, Código IBGE, Focos e Classe;
  - ordenação por coluna, com `aria-sort`;
  - busca por nome que ignora acentos ("sao felix" acha São Félix);
  - linha clicável e Enter para abrir o detalhe.

  No ranking dos 10, as setas ↑↓ andam entre as linhas.
- **Situação:** proposta.

### D-4B4.6 Conferência visual

- **Como foi feita:** servidor falso, fora do repositório, com o resultado de 2024 calculado dos dados locais: 56.068 focos e 141 municípios com focos.
- **Telas 5, 6 e 7 conferem:**
  - **Tela 5:** métricas, ranking com as 10 linhas e Baixar CSV / Mapa do Pará;
  - **Tela 6:** total, posição, selo da classe, gráfico mensal com o pico em setembro, miniatura do PNG e o município enquadrado no mapa com contorno duplo;
  - **Tela 7:** faixa informativa, tabela com a linha do pedido aberto selecionada e a nota.
- **Ajustes feitos depois da captura:** a tabela oculta do gráfico aparecia na tela (o `caption` escapava do `.sr-only`); as linhas do histórico quebravam; e o ranking tinha linhas mais altas que os ≈33 px do handoff.
- **Conferência com a stack real (2026-11-28, pedido `#df94`):**
  - **Downloads:** o CSV baixou como `ignis-df94-<início>-<fim>.csv` e o mapa como `ignis-df94-para.png`.
  - **Tela 6:** gráfico, miniatura, "Enquadrar no mapa" e "Baixar PNG" funcionaram, e o "Ver detalhes" do popup abriu o município.
  - **CA-4B4.3:** com a API desligada, apareceu "Sem conexão com o servidor"; depois de religar, o "Tentar de novo" recarregou.
  - **CA-4B4.1:** os totais de 3 municípios na tela bateram com o CSV baixado.

---

## Fase 4B.5 — Build servido pela API e conferência com o design

### D-4B5.1 A API serve o build do front (RF-4B5.1, C-6.9)

- **Decisão:** `servico_entrada/front.py` monta, em `/`, um `StaticFiles` sobre `frontend/dist`, depois de todas as rotas da API.
  - **Volta para o `index.html`:** qualquer caminho que não seja arquivo do build nem da API volta para o `index.html`. As rotas do front são por hash (D-4B3.2), então recarregar a página pede `/`; a volta cobre links digitados ou antigos.
  - **Caminhos da API:** inexistentes em `/relatorios`, `/mapa-publico` e `/saude` continuam 404 em JSON (`rota_nao_encontrada`). Métodos não aceitos dão 405 `metodo_nao_permitido`.
  - **Cache:** `index.html` com `Cache-Control: no-cache` (o navegador pega o build novo depois de uma implantação); `/assets/*` (nome com hash) com 1 ano.
  - **GeoJSON estáticos:** saem como `application/geo+json`.
  - **Sem o build:** `GET /` responde 404 dizendo para rodar `make front`, e a API sobe normalmente.
- **Mesma origem, sem CORS:** a página e a API vêm do mesmo endereço.
- **Testes:** `tests/test_front.py` (build falso numa pasta temporária): raiz, assets, GeoJSON, volta para o index, 404 da API, `../` bloqueado e sem build.
- **Alvos:** `make front` (npm ci + build) e `make front-dev`.
- **Conferência da equipe (2026-11-28, CA-4B5.1):** com `make front` e `make api`, a página abriu em `http://localhost:8000/` sem o Vite, o pedido rodou e recarregar (F5) na tela do pedido voltou para a mesma tela.
- **Situação:** proposta.

### D-4B5.2 Conferência com o design

- **Como foi feita:** cada tela foi comparada com `docs/design/telas/` em 1440 × 900 ao longo das subfases: telas 1 e 2 (D-4B2.5, D-4B3.7), 3 e 4 (D-4B3.7) e 5, 6 e 7 (D-4B4.6), por capturas com servidor falso e com a stack real. A 8a e a 8b estão cobertas por testes e pela conferência da equipe (CA-4B4.3).
- **Diferenças restantes:** listadas com o motivo em `docs/frontend.md` ("Diferenças conhecidas em relação ao design"), para a equipe aprovar no pull request (CA-4B5.4). Entraram:
  - o menu de camadas não abre sozinho na tela 6: no design ele aparece aberto só para demonstrar o controle;
  - a imagem de satélite é real, enquanto a do design era ilustrativa.
- **Situação:** proposta; a aprovação fica para a equipe.

- **Ajuste pedido pela equipe (atribuição do mapa):** com o painel aberto, a escala e a atribuição sobem 112 px (handoff 2.12) para não ficar atrás da legenda horizontal. Em telas de 1920 px ou mais (`@media (min-width: 120em)`), as duas cabem ao lado da legenda e voltam para o canto inferior direito. Em 1440 px, a referência do design, a regra do handoff continua, porque a atribuição do satélite cobriria a legenda.

### D-4B5.3 Acessibilidade

- **Teclado:**
  - "Pular para o conteúdo";
  - foco no título ao abrir cada painel;
  - Esc em camadas: popup, depois menu, depois painel; no detalhe do município, volta ao ranking;
  - foco no primeiro campo inválido do formulário;
  - ↑ ↓ e Enter nas três tabelas (`teclarNaLinha`, testado no ranking).
- **Contraste:** `tests/contraste.test.ts` calcula a razão WCAG dos 29 pares de tokens usados em texto (≥ 4,5:1) e do anel de foco (≥ 3:1), com os valores lidos do `tokens.css`. O teste achou uma falha, já corrigida: a etiqueta "1b" do cartão de zona tinha texto branco sobre `--zona-b` (3,36:1) e passou para `--zona-b-texto` (5,26:1), como o handoff 7.1 recomenda. A barra de progresso continua com `--zona-b`, porque lá não há texto.
- **Conferência da equipe (2026-11-28, CA-4B5.3):** o fluxo inteiro foi feito só pelo teclado (novo relatório, acompanhamento, resultado, detalhe e histórico), e tudo funcionou.
- **Situação:** proposta.

### D-4B5.4 Artefato da Fase 5

- **Decisão:** o `scripts/publicar_artefato.sh` ainda não existe. A instrução ficou em `docs/frontend.md` ("Implantação"):
  - gerar o build no computador da equipe;
  - incluir `frontend/dist/` no `app-<git_sha>.tar.gz`, no mesmo caminho relativo que a API procura;
  - não levar `node_modules`.

  As instâncias não precisam de Node (RF-4B5.4).
- **Situação:** resolvida na Fase 5 (D-5.2): o `publicar_artefato.sh` gera o build e empacota `frontend/dist/`.

---

## Fase 5 — EC2, Auto Scaling e ALB

### D-5.1 User data em duas partes: arranque no template, roteiro no artefato

- **Decisão:** o `UserData` de cada launch template é um arranque curto:
  1. instala o `python3-venv`;
  2. cria `/opt/queimadas/.venv` com o boto3;
  3. baixa `app-<versão>.tar.gz` do S3 com o papel da instância;
  4. extrai o pacote em `/opt/queimadas`;
  5. roda `infra/user-data/api.sh` ou `worker.sh`, que vêm **dentro** do pacote.

  Os roteiros completos (IMDSv2, usuário `queimadas`, dependências, `/etc/queimadas.env`, systemd) ficam em arquivos `.sh` versionados.
- **Por quê:**
  - o CloudFormation não lê arquivos do repositório;
  - o Ubuntu 24.04 da AMI não traz a AWS CLI.

  Com o roteiro no pacote, ele passa pelo `shellcheck`, é lido como um script normal na arguição e muda junto com o código, com a mesma versão.
- **Consequência:** o pacote (I-5.4) leva também `infra/user-data/`. Os nomes dos recursos chegam ao roteiro por variáveis exportadas pelo arranque (`!ImportValue` da stack de dados).
- **Alternativas descartadas:**
  - o roteiro inteiro dentro do `app.yaml`: duplicado nos dois launch templates, sem `shellcheck`, e com o risco de o `!Sub` trocar os `${…}` do bash;
  - instalar a AWS CLI na instância (`snap` ou zip oficial): mais lento e mais uma dependência só para baixar um arquivo;
  - `cfn-init`/metadados do CloudFormation: o Ubuntu não traz o `aws-cfn-bootstrap`.
- **Situação:** proposta.

### D-5.2 Artefato: versão = commit, recusa só pelo que vai no pacote

- **Decisão:** `scripts/publicar_artefato.sh`:
  - usa `git rev-parse --short=7 HEAD` como versão;
  - recusa publicar se houver alteração não commitada **nas pastas empacotadas** (`comum/`, `servico_entrada/`, `servico_processamento/`, `infra/user-data/`, `frontend/`);
  - não reenvia uma versão que já está no bucket (chave fixa, `head-object`);
  - escreve tudo no stderr, menos a última linha `ARTEFATO_VERSAO=<sha>`.
- **Por quê olhar só as pastas empacotadas:** o pacote precisa ser exatamente o commit do nome. Uma mudança em `docs/` não entra no pacote e não deve impedir uma implantação.
- **Situação:** proposta.

### D-5.3 Instâncias: usuário de sistema, `/opt/queimadas` e systemd

- **Decisão:**
  - os serviços rodam como o usuário de sistema `queimadas` (sem login, sem pasta pessoal), não como root;
  - o código fica em `/opt/queimadas`, de posse do root (só leitura para o serviço). As escritas vão para `/tmp`: o cache por ETag em `/tmp/queimadas` (RF-4.6) e o cache de fontes do matplotlib, com `MPLCONFIGDIR=/tmp/matplotlib` (D-2.5);
  - todos os serviços com `Restart=always`, `RestartSec=2` e `PYTHONUNBUFFERED=1`, para cada linha de log chegar na hora ao journald;
  - `queimadas-worker` com `TimeoutStopSec=70`. O systemd manda `SIGTERM` para o supervisor e os consumidores (D-4.7), e eles têm até 60 s para terminar a tarefa (RF-4.1);
  - `NUM_PROCESSOS` fica no padrão, `os.cpu_count()`, que dá 2 na t3.small.
- **Prazo e tentativas (C-8) na instalação:**
  - IMDSv2: `curl` com 2 s para conectar, 5 s no total e `--retry 4`, que espera 1, 2, 4 e 8 s entre as tentativas;
  - `apt-get`: `Acquire::Retries=4` e espera pelo lock do cloud-init;
  - `pip`: `--retries 4 --timeout 60`;
  - download do S3: boto3 em modo `standard`, com 4 tentativas, 10 s para conectar e 60 s de leitura.
- **Situação:** proposta.

### D-5.4 Rede e Auto Scaling

- **Decisão:**
  - VPC `10.20.0.0/16`, com sub-redes `10.20.1.0/24` (`us-east-1a`) e `10.20.2.0/24` (`us-east-1b`), públicas e sem NAT;
  - as zonas ficam fixas no template, porque a Fase 6 derruba uma zona conhecida. O aviso W3010 do `cfn-lint` ("zona escrita à mão") é ignorado só nas duas sub-redes, por `Metadata`, com o motivo no comentário;
  - *rolling update* nos dois ASGs com `MaxBatchSize: 1` e `MinInstancesInService: 1`, e pausa de 5 min (API) e 3 min (trabalhadores) entre trocas;
  - o ALB depende do Internet Gateway já ligado (`DependsOn`), porque um ALB voltado para a internet não é criado numa VPC sem gateway.
- **Sem `CreationPolicy`/`cfn-signal`:** o Ubuntu não traz o `cfn-signal`. Por isso o `CREATE_COMPLETE` sai quando os ASGs existem, não quando as instâncias terminam de instalar (mais 3 a 5 minutos). O guia 03 avisa, e quem implanta confere `describe-target-health` e `/var/log/queimadas-pronto`. Para a 5B, o `make implantar` deve esperar os 2 alvos `healthy` antes de imprimir a URL.
- **Alternativa descartada:** sinalizar com `aws cloudformation signal-resource`, o que exigiria a AWS CLI na instância (D-5.1).
- **Situação:** proposta.

### D-5.5 Memória dos trabalhadores na t3.small

- **Problema encontrado no teste da 5A (2026-11-28):** nos pedidos de 2024 pelo EC2, o kernel matou consumidores por falta de memória.
  - **Provas:** `journalctl -k` com `Out of memory: Killed process … (python)`, 6 a 8 vezes por instância, com 770 a 855 MB de `anon-rss` cada; `consumidor_morreu` com `codigo_saida: -9`.
  - **Efeito:** a t3.small tem 1,9 GB sem swap, e dois consumidores no meio do cálculo da densidade não cabem. Cada morte deixa a tarefa parada até o visibility timeout (30 s), e ela volta com `receive_count` 2 ou 3. O pedido conclui, mas um pedido de 2024 levou 93 s em vez de uns 25 s, e o front mostrou a zona "Sem resposta".
- **Causa:** `_densidade` monta matrizes de 40.000 células × `FOCOS_POR_BLOCO` focos, e a conta cria várias ao mesmo tempo. Com 500 focos por bloco, cada matriz tem 160 MB.
- **Decisão:** `FOCOS_POR_BLOCO` passa de 500 para **100**. Medição local com 5.300 focos (São Félix do Xingu, 2024):

  | Bloco | Tempo | Pico do processo |
  | --- | --- | --- |
  | 500 | 4,17 s | 741 MB |
  | 200 | 2,68 s | 377 MB |
  | 100 | 2,35 s | 255 MB |
  | 50 | 2,39 s | 194 MB |

  O resultado é igual (diferença relativa máxima de 8×10⁻¹⁶, só arredondamento) e a conta fica mais rápida, porque as matrizes menores cabem no cache do processador. Abaixo de 100 não há ganho de tempo.
- **Também:** `OOMPolicy=continue` no `queimadas-worker.service`. Com o padrão do systemd (`stop`), uma morte por falta de memória derrubava o **serviço inteiro**: o kernel registrou 8 mortes na 1b e o supervisor só 4. Agora o supervisor recria só o consumidor que morreu (Fase 4).
- **Alternativas descartadas:**
  - t3.medium (4 GB): dobra o custo do trabalhador;
  - um consumidor por instância: perde metade do paralelismo.
- **Efeito na Fase 6:** a tarefa ficou mais rápida que a calibração da D-2.7. As medições da Fase 6 usam o valor novo.
- **Conferência da equipe (2026-11-28):** depois da atualização da stack com o artefato novo (rolling update), um pedido de 2024 pelo ALB:
  - concluiu em **25,4 s** (antes, 93 s);
  - teve 2 PIDs por zona (67 municípios na 1a e 77 na 1b) e nenhuma tarefa recebida mais de uma vez;
  - nos dois trabalhadores, zero `Out of memory` no kernel e zero `consumidor_morreu`.
- **Situação:** confirmada.

### D-5.6 Créditos de CPU medidos (ponto em aberto da spec, para a Fase 6)

- **Medição (2026-11-28, `CPUCreditBalance` médio do ASG `queimadas-trabalhadores`, em períodos de 5 min):**
  - antes da troca das instâncias: 11,5 e 13,3 créditos;
  - logo depois do rolling update: **0,19**;
  - nos 15 minutos seguintes: 1,2, depois 3,2, depois 4,4.

  Instâncias T3 novas, em modo `standard`, nascem praticamente sem saldo. O saldo sobe só 1 a 2 créditos a cada 5 minutos, descontado o que se gasta.
- **Efeito:** um pedido de 2024 usa as 2 vCPU por cerca de 25 s, perto de 1 crédito por trabalhador. Logo depois de criar a stack, o saldo pode não bastar, e a CPU cai para a linha de base (20% por vCPU na t3.small). Isso distorceria as medições da Fase 6.
- **Situação:** em aberto, para a Fase 6. As opções são:
  - esperar cerca de 15 minutos depois do `implantar` antes de medir;
  - usar `CreditosCpu=unlimited`, que já é parâmetro do `app.yaml` (o excedente é cobrado por vCPU-hora);

  e anotar o `CPUCreditBalance` junto de cada medição.
- **Resolvido na D-6.1:** `unlimited` por padrão no Makefile.

### D-5.7 `make implantar` e `make religar` pelo mesmo caminho

- **Decisão:** o `religar.sh` só confere o que precisa existir desde a sessão anterior (credenciais e stack de dados) e chama o `implantar.sh`. Os dois fazem o mesmo deploy da `queimadas-app`, que já é idempotente: sem a stack, cria; com a stack, atualiza só o que mudou (por exemplo, o `AdminCidr` com o IP novo).
- **O que o `implantar.sh` faz além do deploy:**
  - **Dados.** Cria a stack de dados só se ela faltar. Envia os dados para o S3 (`make enviar-dados`) só se `dados/manifesto.json` não estiver no bucket. O manifesto é o último arquivo que o envio grava.
  - **Estados da stack de aplicação.** Em `ROLLBACK_COMPLETE` (a criação falhou e a stack não aceita deploy), apaga a stack antes de criar. Em `DELETE_IN_PROGRESS` (um `pausar` ainda está rodando), espera terminar.
  - **Espera.** Espera até 10 minutos pelos 2 alvos `healthy` antes de imprimir a URL, porque o `CREATE_COMPLETE` sai antes de as instâncias terminarem de instalar (D-5.4). Se não ficarem saudáveis, termina com código 1 e aponta o guia 03.
  - **`CREDITOS_CPU`.** É opcional (`make implantar CREDITOS_CPU=unlimited`). Sem ela, o deploy mantém o valor que a stack já tem, e a Fase 6 decide (D-5.6).
- **Consequência:** o `religar` publica o pacote do commit atual. Com alteração não commitada no código empacotado, ele para (D-5.2). O guia 00 avisa no checklist de início de sessão.
- **Alternativas descartadas:**
  - **Religar com a última versão publicada**, guardada em `.env.local`: o código que roda deixaria de ser o do commit em que a equipe está;
  - **Esperar também os heartbeats dos trabalhadores:** um pedido enviado antes só espera na fila, e o `status.sh` mostra os heartbeats.
- **Conferência da equipe, sessão 1 (2026-11-28, 22:00 a 22:13):**
  - `make implantar` sem a stack de aplicação: **4 min 37 s** do início até os 2 alvos `healthy` (RNF-5.3 pede menos de 15 min). O pacote do commit foi gerado e enviado, e a stack de dados foi aproveitada;
  - `make status`: uma API e um trabalhador em cada zona, todos `InService`; 2 alvos `healthy`; filas e DLQs zeradas; 2 heartbeats `VIVA` (1a e 1b);
  - pedido de 2024 pela `QUEIMADAS_URL` gravada: `CONCLUIDO` em 27,4 s;
  - `make remover-tudo` com a confirmação errada: `Nada foi apagado`;
  - `make pausar`: 3 min 5 s, sem instância do projeto ligada no fim. Depois dele, o `make status` mostrou só filas e heartbeats, estes como `parada`.
- **Conferência da equipe, sessão 2 (2026-11-28, 22:16 a 22:59, sessão nova do Learner Lab, com credenciais novas):**
  - `make religar`: 5 min 55 s, sem o aviso de stack esquecida. Reaproveitou o pacote do mesmo commit (`já existe; nada a enviar`). **URL do ALB diferente** da sessão 1 (RNF-5.4);
  - `make status`: de novo uma API e um trabalhador em cada zona, 2 alvos `healthy` e 2 heartbeats `VIVA`;
  - `make implantar` com o código novo (D-5.11), com a stack de pé: 11 min 44 s. As 4 instâncias foram trocadas uma por vez (rolling update, D-5.4), e o pedido pelo front-end concluiu;
  - `make pausar`: 2 min 35 s, sem instância do projeto ligada no fim.
- **Situação:** confirmada (CA-5.1, CA-5.7, CA-5.9).

### D-5.12 Último heartbeat quando a instância é encerrada (ponto em aberto para a Fase 6)

- **O que se viu (2026-11-28):**
  - `sudo systemctl stop queimadas-worker` numa instância: o supervisor gravou o último heartbeat com `processos 0`, como manda a Fase 4;
  - quando a instância foi encerrada pelo `make pausar` (o CloudFormation apaga o ASG), o último heartbeat ficou com `processos 2`.
- **Leitura:** o código para direito com SIGTERM. No encerramento pela AWS, ou o desligamento não deu tempo ao serviço, ou a rede caiu antes da última gravação.
- **Fase 6 (2026-11-29):** nos 4 encerramentos pelo Auto Scaling do teste de falha, nenhuma tarefa voltou para a fila (reprocessadas = 0): o SIGTERM do desligamento chegou, e os consumidores terminaram as tarefas antes de a instância sair. O que a D-5.12 viu no `make pausar` é só o último heartbeat sem `processos 0`, sem efeito sobre o pedido.
- **Situação:** fechada sem mudança. Quem lê julga pela idade do heartbeat (C-3), e não pelo `processos`.

### D-5.8 `remover-tudo` com uma confirmação só

- **Decisão:** o `remover_tudo.sh` pede o nome da stack de dados uma vez. Depois roda o `pausar.sh` e o `remover_dados.sh`, passando a mesma resposta pela entrada padrão (`echo queimadas-dados | bash scripts/remover_dados.sh`).
- **Por quê:** reaproveita o `remover_dados.sh` sem mudar o script nem perguntar duas vezes. A stack de aplicação sai primeiro porque importa as saídas da de dados: o CloudFormation não apaga uma stack cujas exportações ainda estão em uso.

### D-5.9 `make lint-infra` com ferramentas do pip

- **Decisão:** `cfn-lint==1.61.0` e `shellcheck-py==0.11.0.1` (o binário do shellcheck empacotado no pip) no `requirements-dev.txt`. O `make venv` instala os dois, sem `apt` nem `sudo`, com a mesma versão para todos.
- **Parâmetros do shellcheck:**
  - `-x`: também lê o `aws_comum.sh` que os scripts carregam;
  - `-s bash`: o `aws_comum.sh` não tem shebang, porque só é carregado;
  - `-S warning`: reprova em aviso e erro, e não em sugestão de estilo ou informativa.
- **O que o `-S warning` deixa passar:** os scripts das Fases 0 a 3 têm 1 nota informativa e 3 de estilo. A mais visível é `$sobras` sem aspas no `teste_fumaca_learner_lab.sh`, que é de propósito: são vários ids separados por espaço. Os 5 scripts da Fase 5 passam também em todas as severidades.

### D-5.10 `status.sh`: o que é "viva"

- **Decisão:** heartbeat com `atualizado_em` nos últimos 30 s é `VIVA` (C-3). Os outros aparecem como `parada`, com a idade em segundos, porque o TTL do DynamoDB apaga o item com horas de atraso.
- **Como lê:**
  - **Heartbeats:** `scan` com leitura forte na tabela `trabalhadores`, que tem um item por instância (poucos itens);
  - **Filas:** `get-queue-attributes` (visíveis e em voo; o SQS atualiza esses números com até 1 minuto de atraso).
- **Sem a stack de aplicação** (depois do `pausar`, ou com os serviços rodando no computador, guia 02), mostra só filas e heartbeats.

### D-5.11 Idempotency-Key do front-end sem `crypto.randomUUID()`

- **Problema encontrado na sessão 2 (2026-11-28):** pelo ALB, o botão "Enviar pedido" ficou para sempre em "Enviando pedido...". O console mostrou `TypeError: crypto.randomUUID is not a function`, e o pedido nunca saiu do navegador.
- **Causa:**
  - o navegador só oferece `crypto.randomUUID()` em página segura (HTTPS ou `localhost`). Em desenvolvimento (`localhost`) a função existia; pelo ALB a página é HTTP e ela não existe;
  - além disso, a chave era gerada fora do `try` do envio, então o erro escapava e o `finally` que libera o botão não rodava.
- **Decisão:**
  - `novaChaveIdempotencia()` em `shared/utils` monta o UUID v4 a partir de `crypto.getRandomValues()`, que existe em qualquer página;
  - a geração da chave passou para dentro do `try`, então qualquer erro mostra a mensagem de falha e libera o botão;
  - um teste simula a página HTTP, com um `crypto` sem `randomUUID`.
- **Alternativa descartada:** HTTPS no ALB. Exige certificado do ACM e um domínio, e o DNS do ALB muda a cada sessão (RNF-5.4).
- **Conferência da equipe (2026-11-28):** depois do `make implantar` com o commit da correção, o pedido enviado pelo front-end, pelo ALB, foi criado e concluiu. **Situação:** confirmada.

---

## Fase 6 — Teste de falha e medições

### D-6.1 Créditos de CPU: `unlimited` por padrão (resolve a D-5.6)

- **Decisão:** o Makefile passa `CREDITOS_CPU ?= unlimited`. O `make implantar` e o `make religar` sobem as T3 nesse modo. O `app.yaml` continua com `standard` como padrão do parâmetro (I-5.2), e o I-5.2 já previa que a Fase 6 preencheria o valor.
- **Por quê:**
  - em `standard`, instância nova nasce quase sem crédito (D-5.6: 0,19 logo depois da troca);
  - o `medir_desempenho.sh` sobe uma instância nova para a série com 2, então ela mediria com a CPU limitada a 20%, e a outra não;
  - a demonstração acontece logo depois do `religar`.
- **Custo:** o uso acima da linha de base sem crédito custa 0,05 USD por vCPU-hora. Um pedido usa 4 vCPU por uns 30 a 90 s, menos de 1 centavo de dólar (`docs/custos.md`).
- **Prova (RF-6.4):** cada série de medição grava em `creditos.csv` o modo e o saldo de cada trabalhador. Em `standard` com saldo abaixo de 10, o script para: a medição não valeria.
- **Alternativa descartada:** esperar uns 15 min depois de cada `religar` e de cada instância nova. Isso custa tempo de sessão e não funciona na série com 2 instâncias.

### D-6.2 Período da carga mínima e da demonstração (segue a D-2.7)

- **Decisão:**
  - 2024 é a carga mínima, medida com 1 e 2 instâncias para o R2 (`make medir-desempenho`, padrão);
  - o pedido da demonstração e os testes de falha usam um período de vários anos, com padrão 2020–2024 nos scripts (`INICIO`, `FIM`). Esse é o pedido que precisa passar de 30 s com 2 instâncias (CA-6.1).
- **Por quê:**
  - com 2 instâncias, 2024 leva de 25 a 27 s no EC2 (D-5.5, D-5.7);
  - a D-2.7 já tinha escolhido aumentar o trabalho real pelo período, e não por DPI ou pela grade da densidade. Assim o código e o contrato não mudam.
- **Medição (2026-11-29):** 2020–2024 com 2 instâncias, média de **62,8 s** (61,1, 63,3 e 63,9). Passa dos 30 s do CA-6.1 com folga.
- **Situação:** confirmada; o período da demonstração é 2020–2024.

### D-6.3 Como o teste de falha mede e prova

- **Escolha da instância:**
  - só heartbeats vivos (até 30 s, C-3);
  - a instância com **mais tarefas deste pedido** em andamento, para a falha atingir o pedido de fato;
  - escolhida com 30% do pedido concluído (44 de 144 municípios).
- **Encerramento:** `terminate-instance-in-auto-scaling-group --no-should-decrement-desired-capacity`. O ASG continua querendo 2 e cria uma substituta, como numa falha de verdade.
- **T0 e T1:**
  - **T0** é o relógio deste computador no momento da chamada;
  - **T1** é o `concluido_em` do pedido, gravado pela API quando consolida, e não o momento em que o script percebe. Assim, o T1 não depende da consulta a cada 1 s.

  Os dois relógios são sincronizados por NTP; a diferença fica em milissegundos.
- **Prova:**
  - **Itens:** `Query` com leitura forte em `resultados` (C-1 atualizado: o script só lê). Conta os itens e quantos têm `receive_count > 1`, e onde terminaram;
  - **Códigos:** `municipios_concluidos` lidos pela API, com leitura forte;
  - **DLQs:** as duas, com mensagens visíveis e em voo;
  - **Encerramento calmo (ponto em aberto da spec e D-5.12):** o script mostra quantas tarefas terminaram na instância encerrada **depois** de T0. Se for mais que zero, o SIGTERM do desligamento deixou a instância terminar a tarefa.
- **CSV:** `periodo` (o pedido pode ser 2024 ou vários anos), `codigos` (a prova dos 144 códigos) e `operador` (quem rodou, RNF-6.2) entram no `falha.csv` além das colunas da spec.
- **Números com ponto decimal:** os scripts exportam `LC_NUMERIC=C`. Com o pt_BR do Ubuntu, o `awk` leria "50.2" como 50 e escreveria vírgula no CSV.

### D-6.4 Outras falhas: SSM Run Command e queda da API pelo EC2

- **`kill -9` e `systemctl stop`:**
  - vão para dentro da instância pelo **SSM Run Command** (`AWS-RunShellScript`), o mesmo agente do Session Manager. Assim o teste é um comando só e mede T0 com precisão;
  - o PID morto é o de um consumidor com tarefa do pedido, lido do heartbeat (`tarefas_em_andamento[].pid`);
- **`sigterm`:** o script liga o serviço de novo em qualquer saída (`trap`).
- **Plano B (`MANUAL=1`):** se o SSM Run Command for bloqueado, o script diz em que instância e que comando digitar no Session Manager e espera um Enter. T0 é esse Enter, com erro de cerca de 1 s. T1, a prova e o CSV continuam automáticos, e o `detalhe` registra `manual=1`.
- **Queda da API:**
  - feita com `ec2 terminate-instances`, e não pelo Auto Scaling. O Auto Scaling tira o alvo do ALB **antes** de encerrar, e aí não haveria nada para medir;
  - pelo EC2, quem percebe é o ALB (health check ou estado do alvo), que é o que o prompt pede mostrar;
  - o script mede quanto tempo o alvo leva para sair de `healthy` e quantas requisições a `/saude` **sem repetição** falharam nesse intervalo. O cliente de verdade repete (C-8).
- **Registro:** `outras_falhas.csv`, com uma coluna `detalhe` para o que é próprio de cada modo.

### D-6.5 Medição de desempenho

- **Tempo:** o `duracao_s` da API (`concluido_em − criado_em`), medido pelo serviço.
- **Aquecimento:** 1 pedido de aquecimento por série, que não entra na conta. No primeiro pedido depois de uma instância nova, cada processo ainda lê os Parquets do período para a memória (D-4.4). Sem esse pedido, a primeira execução de cada série pesaria no desvio.
- **Mudança no ASG de trabalhadores:** a série muda o mínimo e o desejado do ASG (1 e depois 2). Em qualquer saída, um `trap` devolve 2 e 2, os valores do `app.yaml` (CA-6.5). Se o terminal for fechado no meio, o guia 04 traz o comando para devolver.
- **Aceleração:** média com 1 ÷ média com 2.

### D-6.6 Resultados das medições (2026-11-29)

Uma sessão do Learner Lab, com créditos em `unlimited` (todos os trabalhadores com `modo unlimited` em `creditos.csv`, CA-6.6).

- **Desempenho (`desempenho.md`, CA-6.2):**

  | Período | 1 instância (média ± desvio) | 2 instâncias (média ± desvio) | Aceleração |
  | --- | ---: | ---: | ---: |
  | 2024 (carga mínima) | 45,8 ± 0,4 s | 24,1 ± 0,8 s | 1,90× |
  | 2020–2024 (demonstração) | 121,8 ± 1,2 s | 62,8 ± 1,5 s | 1,94× |

  A aceleração fica perto de 2 porque as 144 tarefas são independentes. O que falta para 2 vem da consolidação, que roda num processo só, e das poucas tarefas grandes, que seguram o fim do pedido.
- **Teste de falha (`falha.csv`, CA-6.3 e CA-6.4):**
  - 4 execuções, uma por integrante (RNF-6.2), todas com 144 itens, 144 códigos e DLQ vazia;
  - `T1 − T0` = 82,6 ± 2,6 s, contra cerca de 78,7 s esperados, com a instância que sobrou fazendo os ~65% restantes;
  - nenhuma tarefa reprocessada: no desligamento, a instância encerrada terminou as próprias tarefas.
- **Outras falhas (`outras_falhas.csv`, CA-6.7):**
  - **`kill -9`:** 1 tarefa reprocessada e +13,7 s no pedido, abaixo dos 30 s de visibilidade;
  - **`systemctl stop`:** o serviço parou em 3,4 s, sem tarefa reprocessada;
  - **queda da API pelo EC2:** o ALB tirou o alvo em 22,2 s (2 falhas do health check, a cada 10 s). Nesse intervalo, 3 de 8 requisições **sem repetição** falharam; o cliente e o front repetem (C-8). O pedido concluiu sem tarefa reprocessada.

  O SSM Run Command funcionou no Learner Lab, então o `MANUAL=1` não foi necessário.
- **Histórico (`historico.csv`, CA-6.8):** em 10 de 10, o pedido apareceu já na primeira consulta a `GET /relatorios`, em 0,03 a 0,75 s, que é o próprio tempo da consulta. O atraso da leitura eventual ficou abaixo do que dá para medir pelo ALB. C-9 atualizado.
- **ASG de volta a 2 (CA-6.5):** depois das duas séries de desempenho, os testes de falha começaram com 2 trabalhadores vivos, um por zona. O `esperar_trabalhadores 2` só passa assim.
- **Situação:** confirmada.

---

## Fase 7 — Custos, README e remoção

### D-7.1 Revisão de segurança (R8)

Feita em 2026-11-29 sobre a branch da Fase 6, com a stack descrita nos templates.

- **Credenciais no histórico do Git (CA-7.3):** `bash scripts/verificar_segredos.sh --historico` respondeu `nenhum segredo encontrado no histórico`. Ele procura em todos os commits:
  - chaves `AKIA…`/`ASIA…`;
  - nomes de linhas de credencial;
  - arquivos `.pem`.

  Uma busca em `comum/`, `servico_*`, `cliente/`, `ingestao/`, `infra/`, `scripts/` e `frontend/src/` também não achou nenhuma das três linhas de credencial do `~/.aws/credentials` (chave de acesso, chave secreta e token de sessão).
- **Portas (`app.yaml`):**
  - `SgAlb`: 80 de `0.0.0.0/0`. É a única porta pública;
  - `SgApi`: 8000 **só** do `SgAlb` (`SourceSecurityGroupId`) e 22 **só** do `AdminCidr`;
  - `SgTrabalhador`: **só** 22 do `AdminCidr`. Os trabalhadores não recebem conexão nenhuma: eles é que buscam as tarefas no SQS.
  - O `AdminCidr` é o IP público da equipe com `/32`, detectado a cada `make religar` (D-5.7).
- **Acesso aos dados só pelo papel da instância:**
  - os serviços criam os clientes boto3 com a cadeia padrão de credenciais (`comum/aws.py`, `boto3.session.Session()`);
  - na instância, essa cadeia lê as credenciais temporárias do `LabInstanceProfile` pelo IMDSv2, que é obrigatório (`HttpTokens: required`, CA-5.8);
  - não há chave no user data, no launch template, no artefato nem no `/etc/queimadas.env`, que só tem nomes de recursos (C-7);
  - os templates não criam nada de IAM: `grep -c AWS::IAM` dá 0 nos dois.
- **Por que não há "porta de banco":**
  - o projeto não usa RDS. DynamoDB e S3 são serviços da AWS acessados pela API HTTPS da própria AWS, e não por uma conexão de banco aberta dentro da VPC;
  - cada chamada é assinada (SigV4) com as credenciais temporárias do papel;
  - o controle é por **identidade** (o que o `LabRole` pode fazer), e não por **rede** (quem alcança uma porta). Por isso não existe porta 5432 ou 3306 para proteger num security group.
- **Buckets:**
  - os dois têm `PublicAccessBlockConfiguration` com os quatro bloqueios ligados e criptografia SSE-S3 (AES256);
  - o usuário só baixa arquivos por link pré-assinado, que vale 900 s (`LINK_EXPIRA_S`, C-7).
- **Situação:** sem achados.

### D-7.2 Estimativa de custo: só preços da calculadora, premissas a partir do código

- **Decisão:** o `docs/custos.md` foi reescrito.
  - **Preços:** todo valor vem da AWS Pricing Calculator (RNF-7.1); enquanto ninguém lança, o campo fica `PENDENTE`.
  - **Removido:** a estimativa por hora da Fase 5, com preços de tabela anotados à mão. Os guias 03 e 04 apontam para o `custos.md`.
  - **Quantidades** (horas, pedidos, requisições, GB): são premissas da equipe, contadas a partir do código e das medições.
- **Dois cenários:**
  - **24 × 7:** 730 h e 300 pedidos por mês;
  - **só horário de uso:** 60 h (5 sessões de 3 h por semana) e 60 pedidos.
- **Achado da contagem:** sem pedido nenhum, a stack de pé já gasta, só para existir:
  - cerca de 526 mil escritas por mês no DynamoDB (heartbeats);
  - cerca de 790 mil requisições por mês no SQS (long polling).

  Isso alimenta a proposta 1 de redução (trabalhadores a zero pela fila).
- **Resultado (2026-11-29):** estimativa salva, só o cenário 24 × 7, com total de **88,32 USD/mês**. O item mais caro é o EC2 dos trabalhadores (31,65). EC2, IPv4 e ALB, que cobram por existir, são 98% do total. Link e valores por recurso em `docs/custos.md`.
- **Ajuste ao lançar:** **Average item size = 1 KB** no DynamoDB, porque as escritas e leituras das premissas já estão em unidades com o tamanho contado. Com 2 KB, o DynamoDB saía 1,46 em vez de 0,86. O disco de 8 GB entrou dentro do formulário do EC2.
- **Situação:** valores confirmados na calculadora. A escolha das reduções é da equipe.
