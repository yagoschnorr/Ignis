# Plano de Implementação — Focos de Queimada no Pará (Tema F)

Nov 26, 2026 · @Yago

## 1. Visão geral

O sistema recebe um período, divide o pedido em 144 tarefas (uma por município do Pará), processa as tarefas em paralelo em duas instâncias de trabalho e devolve a contagem de focos e um mapa PNG de cada município. O padrão é **serviço de entrada + fila + trabalhadores**, com os dados no DynamoDB, no S3 e no SQS, tudo criado por CloudFormation.

Requisito principal: processar a carga mínima (focos de 1 ano no Pará, satélite de referência) sem perder nem duplicar resultado quando uma instância de trabalho é encerrada no meio do pedido. O pedido da demonstração precisa durar pelo menos 30 s.

**Como usar este plano com o Claude Code**

1. Exporte este documento em Markdown, salve no repositório como `docs/PLANO.md` e copie as specs para `docs/specs/`. Todos os prompts abaixo mandam o Claude Code ler o plano e a spec da fase.
2. Em cada fase, abra o Claude Code na raiz do repositório (Ubuntu) e cole o bloco "Prompt para o Claude Code" da fase.
3. Só avance quando o "critério de saída" da fase estiver cumprido, testado e commitado.
4. Ao fim de cada fase, o Claude Code atualiza `docs/decisoes.md` (decisões e alternativas descartadas) e escreve o rodapé `IA:` da mensagem de commit (o que foi gerado com IA). O arquivo de decisões alimenta a seção 8 do documento de arquitetura; os rodapés `IA:` dos commits (`git log`), a seção 9.

**Plano e specs.** O plano diz como fazer cada fase: etapas, prompt, checklist e commit. A spec da fase, em `docs/specs/`, diz o que entregar e como provar: requisitos numerados (RF, RNF), critérios de aceitação (CA) e os contratos compartilhados de `docs/specs/00-contratos.md` (tabelas, mensagens SQS, respostas da API, chaves do S3). Um contrato só muda junto com a spec, no mesmo commit; se spec e prompt divergirem, o Claude Code para e pergunta à equipe.

**O Claude Code não mexe no Git nem no GitHub.** Ele não faz commit, push, merge, troca de branch, pull request, issue ou release, nem usa `gh` ou a API do GitHub. Pode só ler (`git status`, `git diff`, `git log`). Quando uma fase precisar de algo do tipo, ele para e entrega ao integrante responsável os comandos exatos, a lista de arquivos e a mensagem de commit sugerida; o integrante revisa e executa. Essa regra vai no `CLAUDE.md` na Fase 0, então vale para todas as sessões.

**Atenção à seção 8 da lauda.** A IA pode ajudar no código e nos scripts, desde que declarada, mas "as decisões de arquitetura e o texto do documento são da equipe" e cada integrante precisa explicar qualquer trecho na arguição. Tratem este plano como proposta: discutam cada decisão, mudem o que não fizer sentido para vocês e usem o Claude web nas fases 8 e 9 para estruturar e revisar, com o texto final escrito pela equipe.

## 2. Arquitetura e serviços AWS escolhidos

Padrão escolhido: serviço de entrada, fila e trabalhadores, com o pedido dividido em uma tarefa por município. Ele atende ao requisito de falha porque a tarefa em andamento numa instância que cai não é apagada da fila: ela reaparece e a outra instância a termina. Também faz um único pedido ficar mais rápido com duas instâncias, o que o R2 pede para medir.

&#91;embedded content: arquitetura proposta · 2 serviços, 2 filas, 3 armazenamentos, 2 zonas\]

O cliente só fala com o ALB; entrada e processamento nunca se chamam direto e trocam mensagens pelo SQS, e cada um grava apenas nas próprias tabelas.

| Componente | Serviço AWS | Configuração proposta | Por quê |
| --- | --- | --- | --- |
| Serviço de entrada (API REST) | EC2 t3.micro × 2 em 2 zonas, Auto Scaling + Application Load Balancer | FastAPI + Uvicorn na porta 8000; health check em `/saude` | O DNS do ALB fica fixo enquanto a stack existe e é regravado pelo make religar (o IP das instâncias muda) e o ALB tira do tráfego a instância doente |
| Serviço de processamento | EC2 t3.small × 2 em 2 zonas, Auto Scaling (mínimo 2) | N processos por instância (N = vCPUs), cada um com 1 tarefa por vez | R2 e R5; o teste de falha exige instância de verdade |
| Fila de tarefas | SQS Standard + DLQ | Visibility timeout 30 s com renovação; long polling 20 s; DLQ após 5 recebimentos | Mensagem não apagada volta sozinha para outro trabalhador |
| Fila de eventos | SQS Standard + DLQ | Trabalhador → entrada: "município concluído" e "pedido consolidado" | Cada serviço continua dono dos próprios dados (R1) |
| Pedidos | DynamoDB `pedidos`, sob demanda | Dono: entrada; leitura forte para a situação do pedido | A lauda exige a versão mais recente da situação do pedido |
| Resultados e heartbeat | DynamoDB `resultados` e `trabalhadores` | Dono: processamento; escrita condicional por (pedido, município) | Idempotência sem transação entre serviços |
| Arquivos | S3: bucket de processamento + bucket de artefatos | Focos e malha (entrada), mapas PNG, resumos, mapa público; pacote do código | Cópias em várias zonas; links pré-assinados para o usuário |
| Implantação | CloudFormation em 2 stacks, via AWS CLI | `queimadas-dados` fica de pé; `queimadas-app` é criada e removida por sessão | R6 e crédito limitado |
| Acesso administrativo | Session Manager e SSH | Porta 22 só do IP da equipe; papel `LabInstanceProfile` | R8 |

**Fluxo de um pedido**

1. O cliente envia `POST /relatorios` com o período e o cabeçalho `Idempotency-Key`.
2. A entrada grava o pedido no DynamoDB com escrita condicional. O id do pedido é derivado da chave, então repetir a chave devolve o mesmo pedido. Depois publica as 144 tarefas em lotes de 10 (15 chamadas `SendMessageBatch`).
3. Cada processo trabalhador retira 1 mensagem, conta os focos daquele município no período (ponto em polígono) e desenha o mapa.
4. Grava o PNG numa chave fixa do S3 e o resultado com escrita condicional em (pedido, município). Só depois publica o evento "município concluído" e apaga a mensagem.
5. A entrada consome o evento e adiciona o código do município a um conjunto no pedido; adicionar o mesmo código duas vezes não muda nada. Com 144 códigos, ela publica a tarefa de consolidação.
6. Um trabalhador consolida (JSON, CSV e mapa do Pará), publica "pedido consolidado" e a entrada marca o pedido como `CONCLUIDO`.

**Endpoints da API**

| Método e caminho | Devolve | Leitura |
| --- | --- | --- |
| `POST /relatorios` | 202 com `pedido_id` | Escrita condicional |
| `GET /relatorios/{id}` | Situação e progresso (x de 144) | Forte (`ConsistentRead=True`) |
| `GET /relatorios/{id}/resultado` | Total, contagem por município e links dos mapas | Resumo no S3 |
| `GET /relatorios` | Histórico de pedidos | Eventual |
| `GET /mapa-publico` | Último mapa consolidado do Pará | Cache de 60 s |
| `GET /saude` | 200 se a instância está apta | — |

Acréscimos para o front-end (Fase 4B): `GET /` serve a página; `GET /relatorios/{id}/mapa` devolve links pré-assinados de dois GeoJSON gerados na consolidação (municípios com contagem e focos do pedido); `GET /mapa-publico` passa a devolver os mesmos arquivos do último pedido concluído. O mapa só desenha o que os trabalhadores produziram: nenhuma contagem é feita no navegador nem na API.

**Comunicação: prazos, tentativas e idempotência (R3)**

| Chamada | Prazo | Tentativas e espera | Efeito duplicado evitado por |
| --- | --- | --- | --- |
| Cliente → ALB → API | Conexão 3 s, leitura 10 s | 4 tentativas; espera 0,5 s, 1 s e 2 s + variação aleatória | `Idempotency-Key` → mesmo `pedido_id` |
| API e trabalhador → DynamoDB e S3 | Conexão 2 s, leitura 5 s | botocore modo `standard`, até 4 tentativas, espera exponencial com variação | Escritas condicionais e chaves fixas no S3 |
| Trabalhador → SQS `ReceiveMessage` | Leitura 25 s (maior que os 20 s de long polling) | Idem | Mensagem só é apagada depois do evento |
| API → SQS `SendMessageBatch` | Conexão 2 s, leitura 5 s | Idem + reenvio das falhas parciais do lote | Consumidor idempotente |
| ALB → API (`/saude`) | 5 s, a cada 10 s | 2 falhas seguidas tiram a instância | — |

Os valores são o ponto de partida; a Fase 6 mede e ajusta.

**Dados e consistência (R4)**

| Dado | Onde fica | Quem escreve | Quem lê | Pode vir desatualizado? |
| --- | --- | --- | --- | --- |
| Situação do pedido | DynamoDB `pedidos` | Entrada | Entrada | Não: leitura forte |
| Resultado por município | DynamoDB `resultados` | Processamento | Processamento (consolidação) | Não: consulta forte na consolidação |
| Mapas PNG e resumos | S3 `resultados/` | Processamento | Usuário, por link pré-assinado | Não: o S3 tem leitura forte após escrita |
| Mapa público de focos | S3 `publico/` + cache da API | Processamento | Qualquer usuário | Sim: até 60 s de cache, e mostra o último pedido concluído |
| Histórico de pedidos | DynamoDB `pedidos` | Entrada | Entrada | Sim: leitura eventual (medir o atraso na Fase 6) |
| Heartbeat dos trabalhadores | DynamoDB `trabalhadores`, com TTL | Processamento | Script de demonstração | Sim: até 10 s |
| Tarefas e eventos | SQS | Entrada e processamento | Processamento e entrada | Entrega "pelo menos uma vez": duplicatas tratadas no consumidor |
| Focos e malha municipal | S3 `dados/` | Script de ingestão | Processamento; entrada só a malha, ao iniciar | Não muda depois da carga |

DynamoDB, S3 e SQS já guardam cópias em mais de uma zona, como a própria lauda registra. A cópia não aparece no console como no RDS Multi-AZ, então na demonstração mostrem a tabela ou o bucket e o trecho do código com `ConsistentRead=True`.

**Alternativas descartadas (rascunho para a seção 8)**

- **RDS PostgreSQL/PostGIS** para pedidos e contagem espacial: a lista de serviços do Learner Lab não aceita RDS Multi-AZ, o banco cobra por hora mesmo parado e a contagem sairia do serviço de trabalho.
- **Uma mensagem por pedido**, com um trabalhador fazendo os 144 municípios: o pedido não acelera com 2 instâncias e a falha obriga a refazer tudo.
- **SQS FIFO com deduplicação**: a deduplicação vale só no envio e numa janela de 5 minutos; a reentrega após falha ainda exige consumidor idempotente.
- **Lambda no processamento**: o teste de falha pede instância encerrada ao vivo, e geopandas + matplotlib deixam o pacote grande.
- **Threads em vez de processos**: o GIL do CPython impede ganho em trabalho de CPU (seção 5).
- **Trabalhador atualizando direto a tabela de pedidos**: mais simples, mas quebra "cada serviço dono dos seus dados".

## 3. Obtenção dos dados do BDQueimadas

Não existe API pública para baixar focos históricos por período e estado, mas vocês também não precisam baixar ano a ano pelo site. O Programa Queimadas publica os arquivos num servidor HTTP aberto, com URLs fixas, e um script Python baixa o ano do Pará com uma única requisição.

| Opção | Serve para 1 ano do Pará? | O que encontrei |
| --- | --- | --- |
| [Servidor de arquivos do INPE](https://dataserver-coids.inpe.br/queimadas/queimadas/focos/csv/) | **Sim, recomendada** | Pastas `anual`, `mensal`, `diario` e `10min`. O Pará tem um zip por ano em [`anual/EstadosBr_sat_ref/PA/`](https://dataserver-coids.inpe.br/queimadas/queimadas/focos/csv/anual/EstadosBr_sat_ref/PA/), de 2003 a 2024. O Brasil inteiro tem um zip por ano até 2025 em [`Brasil_sat_ref/`](https://dataserver-coids.inpe.br/queimadas/queimadas/focos/csv/anual/Brasil_sat_ref/) e, com todos os satélites, em [`Brasil_todos_sats/`](https://dataserver-coids.inpe.br/queimadas/queimadas/focos/csv/anual/Brasil_todos_sats/) |
| Exportação no WebGIS BDQueimadas | Sim, mas manual | Exporta CSV, GeoJSON, KML e Shapefile com filtros ([Setzer, Souza e Morelli, 2019](https://doaj.org/article/82e33efe1c8345868296eb745ebc489d)). Bom para conferir números, não para o pipeline |
| API do Sistema de Dados Abertos do Programa Queimadas | Não | Entrega só janelas de 24 h e 48 h ([artigo do sistema](https://doaj.org/article/e77b057fd53342019e804075209175ca)) |
| GeoServer WFS do Programa Queimadas | Não | O TerraBrasilis acessa com usuário e senha ([general-fires-data-task](https://github.com/terrabrasilis/general-fires-data-task)); não é público |

**Recomendações**

- **Ano da carga mínima: 2024.** O zip do Pará já vem pronto e é o maior da série (2,0 MB zipado, contra 1,5 MB em 2023). O ano de 2025 só existe no arquivo do Brasil, que precisa ser filtrado por estado; o script aceita as duas fontes.
- **Satélite de referência.** É o que o INPE usa para análises temporais e espaciais comparativas ([Infoqueima 03/2022](https://dataserver-coids.inpe.br/queimadas/queimadas/Infoqueima/2022/2022_03_infoqueima.pdf)). Se o pedido não chegar a 30 s, a opção mais pesada é usar todos os satélites: o zip do Brasil de 2024 tem 112 MB.
- **Conferir o cabeçalho real.** O arquivo anual de referência do Brasil tem 9 colunas (`id_bdq`, `foco_id`, `lat`, `lon`, `data_pas`, `pais`, `estado`, `municipio`, `bioma`), com `data_pas` em UTC e o estado por extenso ([descrição de terceiros](https://github.com/MahdaviZeinab/Data-engineering-project/issues/40)). O script deve imprimir o cabeçalho do arquivo do Pará antes de assumir qualquer coluna.
- **Horário.** Definam se o período do pedido é em UTC ou no horário de Belém (UTC−3): um foco às 01:00 UTC de 1º de janeiro ainda é 31 de dezembro em Belém. Recomendo horário de Belém, registrado em `docs/decisoes.md`.
- **Município por geometria.** A planilha traz o nome do município, não o código IBGE. Cada tarefa faz ponto em polígono com a malha municipal do IBGE do Pará (UF 15, [144 municípios](https://www.fapespa.pa.gov.br/wp-content/uploads/2025/12/1.-Para-em-Numeros-2025.pdf)), pela [API de malhas v3](https://servicodados.ibge.gov.br/api/docs/malhas?versao=3) (`/api/v3/malhas/estados/15` com divisão por município). A coluna `municipio` serve só de conferência.
- **O INPE fica fora do caminho do pedido.** A ingestão roda uma vez, no Ubuntu da equipe: baixa o zip com timeout e retentativas, guarda o SHA-256, extrai, filtra o Pará, salva em Parquet e envia para `s3://…/dados/`. Os trabalhadores leem só do S3, então a demonstração não depende do site do INPE.

URLs que o script usa:

```
https://dataserver-coids.inpe.br/queimadas/queimadas/focos/csv/anual/EstadosBr_sat_ref/PA/focos_br_pa_ref_2024.zip
https://dataserver-coids.inpe.br/queimadas/queimadas/focos/csv/anual/Brasil_sat_ref/focos_br_ref_2025.zip
https://dataserver-coids.inpe.br/queimadas/queimadas/focos/csv/anual/Brasil_todos_sats/focos_br_todos-sats_2024.zip
```

## 4. Quando colocar na AWS

Recomendação: implantar cedo e aos poucos, começando pelo que é barato. A stack de dados (S3, DynamoDB, SQS) sobe na Fase 3 e fica de pé até depois da apresentação. A stack de aplicação (VPC, ALB, EC2) sobe na Fase 5 e é criada no início e removida no fim de cada sessão, por script.

&#91;embedded content: fases 0 a 9 · quando cada stack existe e quando sai cada guia\]

Até a Fase 2 nada é criado na AWS; a stack de dados entra na Fase 3 e só sai depois da apresentação, enquanto a de aplicação vive só durante as sessões de trabalho.

**Por que não deixar tudo para o fim**

- O Learner Lab tem limites que só aparecem na hora de criar. Ele não cria papéis do IAM, aceita só tamanhos nano a large, até 9 instâncias e 32 vCPU por região, só AMIs fornecidas pela Amazon e, na lista de serviços, não aceita RDS Multi-AZ ([restrições do Learner Lab](https://cyberlab.pacific.edu/courses/comp175/resources/aws-academy/AWS_Academy_Learner_Lab-Foundational_Services.pdf)). Descobrir isso na véspera custa caro; por isso a Fase 3 já inclui um teste de fumaça com uma instância descartável.
- O R6 exige script para tudo. Escrever o CloudFormation junto com o código evita o "funciona no meu PC" e faz a implantação ser ensaiada dezenas de vezes antes do dia.
- O teste de falha precisa ser ensaiado várias vezes em instâncias reais.

**Por que não subir tudo no primeiro dia**

- ALB e EC2 cobram por hora mesmo sem tráfego, e o crédito é um só para o curso inteiro.
- A sessão dura 4 h e as instâncias param no fim; ao religar, voltam com IP público novo. Iterar o código localmente, apontando para a stack de dados real, é bem mais rápido.

**Rotina de sessão (a partir da Fase 5)**

1. Início: iniciar o lab, atualizar `~/.aws/credentials` e rodar `make religar` (confere credenciais, detecta o IP da equipe e recria a stack de aplicação).
2. Trabalho: o cliente sempre aponta para o DNS do ALB que o make religar gravou em .env.local. O ALB é recriado a cada sessão, então o DNS muda; ninguém deve anotá-lo à mão.
3. Fim: `make pausar` remove a stack de aplicação e mantém a de dados. O ALB parado continuaria cobrando, por isso ele sai junto.

**Guias .md gerados pelo Claude Code** — um por fase que mexe na AWS, em `docs/aws/`:

| Arquivo | Fase | Conteúdo |
| --- | --- | --- |
| `00-learner-lab-e-cli.md` | 0 | Iniciar o lab, credenciais temporárias, AWS CLI, chave `vockey`, rotina de sessão |
| `01-stack-de-dados.md` | 3 | Cada recurso de `dados.yaml`, como implantar, onde ver no console, como remover |
| `02-servicos-contra-a-aws.md` | 4 | Rodar API e trabalhadores locais contra a AWS, acompanhar filas, DLQ e tabelas |
| `03-stack-de-aplicacao.md` | 5 | VPC, security groups, ALB, Auto Scaling, user data, Session Manager, SSH, logs |
| `04-teste-de-falha-e-medicoes.md` | 6 | Roteiro do teste ao vivo e das medições com 1 e 2 instâncias |
| `05-custos-e-remocao.md` + `README.md` | 7 | Pricing Calculator passo a passo, remoção total, índice dos guias |

Os guias explicam como rodar os scripts e onde conferir cada recurso no console. Nenhum guia deve ensinar a criar recurso à mão: recurso criado no console sem script zera o item de implantação.

## 5. Ambiente: Ubuntu, CPython e paralelismo

Usem CPython 3.12, que é o `python3` padrão do Ubuntu 24.04, com paralelismo por **processos** (`multiprocessing` / `ProcessPoolExecutor`), não por threads.

- **Por que processos.** No CPython, o GIL deixa uma única thread executar código Python por vez. A contagem ponto em polígono e o desenho do mapa usam CPU, então threads não aceleram. Cada processo tem seu próprio interpretador e seu próprio GIL.
- **Onde threads ainda servem.** Em espera de rede: renovar a visibilidade da mensagem no SQS e gravar o heartbeat enquanto o processo calcula.
- **Por que CPython e não outro interpretador.** Vocês estavam certos em fixar o CPython, mas pelo motivo inverso: é por causa do GIL dele que o projeto usa processos. Ele é o interpretador para o qual geopandas, shapely, pyogrio e matplotlib publicam pacotes prontos; PyPy e o build experimental sem GIL não valem o risco aqui.
- **Cuidado com fork.** Usem o método de início `spawn` e criem os clientes boto3 dentro de cada processo, nunca antes de criar os processos.
- **Instâncias EC2.** Ubuntu 24.04 LTS, para ter o mesmo Python do desenvolvimento, com a AMI resolvida pelo parâmetro público do SSM. Se o teste de fumaça da Fase 3 mostrar que o Learner Lab recusa a AMI do Ubuntu, usem Amazon Linux 2023 com Python 3.11. Por isso o código deve rodar em Python 3.11 ou mais novo.

**Instalação no Ubuntu de cada integrante**

```bash
sudo apt update
sudo apt install -y git make jq unzip curl python3-venv python3-pip
curl "https://awscli.amazonaws.com/awscli-exe-linux-x86_64.zip" -o awscliv2.zip
unzip awscliv2.zip && sudo ./aws/install
aws --version && python3 --version
```

**Estrutura do repositório** (um diretório por serviço, como pede a lauda)

```
queimadas-pa/
├── CLAUDE.md                  # regras do projeto para o Claude Code
├── README.md                  # como implantar e enviar um pedido de teste
├── Makefile                   # implantar, religar, pausar, remover, test...
├── comum/                     # config por variável de ambiente, clientes boto3 com timeout
├── servico_entrada/           # API FastAPI + consumidor de eventos (dono de "pedidos")
├── servico_processamento/     # supervisor + processos trabalhadores (dono de "resultados")
├── cliente/                   # CLI com Idempotency-Key e retentativas
├── frontend/                  # React + TypeScript + Leaflet; o build é servido pela API
├── ingestao/                  # BDQueimadas + malha IBGE → Parquet/GeoJSON → S3
├── infra/
│   ├── cloudformation/        # dados.yaml, app.yaml
│   └── user-data/             # api.sh, worker.sh
├── scripts/                   # implantar, religar, pausar, teste_falha, medir_desempenho...
└── docs/
    ├── PLANO.md               # este plano
    ├── specs/                 # uma spec por fase + 00-contratos.md
    ├── decisoes.md            # decisões e alternativas descartadas
    ├── aws/                   # guias 00 a 05 + README
    ├── design/                # telas e HANDOFF_FRONTEND.md (resultado do Claude Design)
    ├── medicoes/              # CSVs e tabelas medidas
    └── handoff/               # arquivos para o Claude web
```

**Dependências principais:** entrada — fastapi, uvicorn, boto3, pydantic; processamento — boto3, geopandas, shapely, pyogrio, pyarrow, matplotlib; cliente — httpx; testes — pytest, moto; front-end — Node.js LTS, Vite, React, TypeScript, Leaflet, Vitest. Cada serviço tem o seu `requirements.txt` com versões fixas.

## 6. Fases de implementação

São 11 fases: 0 a 7 constroem o sistema, incluindo a 4B (front-end em TypeScript, em 5 subfases); 8 e 9 preparam o documento e a apresentação. Cada fase tem objetivo, spec, prompt para o Claude Code e critério de saída. Os prompts assumem que `docs/PLANO.md` e `CLAUDE.md` estão no repositório.

Cada fase segue a mesma ordem: **objetivo → spec → etapas → prompt → critério de saída → checklist → mensagem de commit**. As etapas são o que a equipe faz, inclusive o que o Claude Code não faz sozinho (iniciar o lab, revisar, testar, decidir). O checklist só é marcado com prova no repositório ou no terminal. Ele resume os critérios de aceitação da spec; em caso de dúvida, vale a spec.

**Convenção de commits** ([Conventional Commits](https://www.conventionalcommits.org/pt-br/v1.0.0/)): `<tipo>(<escopo>): <descrição no imperativo>`, linha em branco, corpo com o que mudou e rodapé. Tipos usados: `feat` (funcionalidade), `fix` (correção), `test` (testes), `docs` (documentação), `chore` (estrutura e ferramentas), `refactor` (mudança sem alterar comportamento). Escopos: `repo`, `ingestao`, `processamento`, `entrada`, `infra`, `falha`, `custos`, `handoff`.

- Trabalhem numa branch por fase e juntem na `main` por pull request revisado por outro integrante.
- **Nome da branch:** `<tipo>/<descricao-curta>`, em minúsculas, sem acento, palavras separadas por hífen. O tipo segue o tipo do commit: `feat` → `feature/`, `fix` → `fix/`, `docs` → `docs/`, `test` → `test/`, `chore` → `chore/`, `refactor` → `refactor/`. Branch de fase leva o número da fase na descrição (`feature/fase-1-ingestao`, `test/fase-6-falha-medicoes`); trabalho fora das fases, só a descrição (`fix/timeout-ingestao`, `docs/convencao-de-branches`). Decisão D-0.10 em `docs/decisoes.md`.
- Commits menores durante a fase são bem-vindos; a mensagem indicada em cada fase é a do commit que fecha a fase.
- O rodapé `IA:` registra o uso do Claude Code em cada fase e facilita a seção 9 do documento.

**Quem faz o quê no Git.** Branches, commits, pull requests e merges são feitos sempre por um integrante, nunca pelo Claude Code. Combinem um responsável por fase. No fim de cada prompt, o Claude Code apenas lista os arquivos alterados e repete a mensagem de commit da fase para esse integrante conferir e executar, por exemplo:

```bash
git switch -c feature/fase-1-ingestao
git add -A && git status          # conferir o que entra no commit
git commit                        # colar a mensagem de commit da fase
git push -u origin feature/fase-1-ingestao
# abrir o pull request no GitHub e pedir revisão de outro integrante
```

### Fase 0 — Ambiente, repositório e acesso ao Learner Lab

Objetivo: todos os integrantes com o Ubuntu pronto, a AWS CLI falando com o Learner Lab e o esqueleto do repositório criado. Nenhum recurso na AWS ainda.

**Spec:** `docs/specs/fase-0-ambiente.md` (requisitos RF-0.x e critérios de aceitação CA-0.x).

**Etapas**

1. Cada integrante instala as ferramentas da seção 5 no seu Ubuntu.
2. Um integrante cria o repositório privado da equipe, convida os demais e protege a branch `main` (merge só por pull request).
3. Exportar este plano em Markdown, salvar como `docs/PLANO.md`, copiar as specs para docs/specs/ e fazer o primeiro commit na `main`.
4. Criar a branch `chore/fase-0-ambiente` e rodar o prompt abaixo no Claude Code. (Na prática, a Fase 0 foi commitada direto na `main`; ver D-0.10.)
5. Todos leem `CLAUDE.md`, `Makefile`, `comum/config.py` e `comum/aws.py` e ajustam o que não entenderem.
6. Cada integrante segue o guia `docs/aws/00-learner-lab-e-cli.md` no próprio computador até o `aws sts get-caller-identity` funcionar.
7. Testar o hook: tentar commitar um arquivo com `ASIA` falso e confirmar que o commit é bloqueado.
8. Commit, pull request, revisão e merge.

Prompt para o Claude Code:

```
Leia docs/PLANO.md (seções 1, 2, 5 e 6), docs/specs/README.md e
docs/specs/fase-0-ambiente.md. Ambiente: Ubuntu 24.04, CPython 3.12. Fase 0.

1. Crie CLAUDE.md na raiz com as regras do projeto:
   - textos, comentários e mensagens em português;
   - código simples, sem abstrações desnecessárias: é trabalho acadêmico e cada
     integrante precisa explicar qualquer trecho na arguição;
   - nenhuma credencial em código, repositório, logs ou arquivos .env versionados;
   - região us-east-1; acesso dos serviços à AWS só pelo papel LabRole
     (perfil LabInstanceProfile); o Learner Lab não deixa criar papéis do IAM;
   - nenhum recurso AWS criado fora dos scripts de infra/ e scripts/;
   - toda chamada remota com timeout, número máximo de tentativas e espera crescente;
   - antes de escrever código, ler docs/specs/README.md, docs/specs/00-contratos.md
     e a spec da fase; um contrato (tabela, mensagem, endpoint, chave do S3) só
     muda junto com a spec; se a spec e o prompt divergirem, parar e perguntar;
   - ao fim de cada fase, atualizar docs/decisoes.md;
   - NUNCA executar comandos git que alterem o repositório (add, commit, push,
     pull, merge, rebase, switch/checkout de branch, tag, stash, reset) nem usar
     gh ou a API do GitHub (pull requests, issues, releases). Só leitura é
     permitida (git status, git diff, git log). Quando algo de Git/GitHub for
     necessário, parar e entregar ao integrante responsável os comandos exatos,
     a lista de arquivos e a mensagem de commit sugerida;
   - no fim de cada fase, listar os arquivos alterados e a mensagem de commit da
     fase (conforme docs/PLANO.md) para o integrante responsável;
   - no fim de cada fase, listar cada critério de aceitação (CA) da spec com a
     prova (saída de teste ou de comando) ou marcado como pendente para a equipe.
2. Crie a estrutura de diretórios da seção 5 do plano, um requirements.txt por serviço
   (versões fixas, compatíveis com Python 3.11+), pyproject.toml mínimo para pytest e um
   Makefile com os alvos venv, test e verificar-segredos (os outros ficam como TODO).
3. comum/config.py: lê configuração só de variáveis de ambiente, com padrões para
   desenvolvimento. comum/aws.py: cria clientes boto3 com botocore Config (connect_timeout,
   read_timeout e retries em modo standard, valores vindos do config), um cliente por processo.
4. .gitignore (.venv, __pycache__, dados/, *.pem, .env*, *.zip) e
   scripts/verificar_segredos.sh, que falha se achar AKIA, ASIA, aws_secret_access_key,
   aws_session_token ou arquivos .pem versionados. Mostre o comando para o integrante instalar como hook de pre-commit.
5. Escreva docs/aws/00-learner-lab-e-cli.md, um guia passo a passo para iniciantes:
   iniciar o Learner Lab e ver o saldo; copiar as credenciais temporárias (AWS Details →
   AWS CLI) para ~/.aws/credentials, incluindo aws_session_token; região us-east-1 em
   ~/.aws/config; testar com aws sts get-caller-identity; baixar a chave labsuser.pem
   (vockey) e usar chmod 400; descobrir o IP público da equipe; o que acontece no fim da
   sessão de 4 h; checklist de início e de fim de sessão; seção "Erros comuns"
   (ExpiredToken, região errada, credencial colada pela metade).
6. README.md inicial com o objetivo e a preparação do ambiente.

Não crie recursos na AWS e não execute nenhum comando git que altere o repositório.
No fim, rode make test e make verificar-segredos, mostre a árvore e liste os arquivos
e a mensagem de commit da Fase 0 para o integrante responsável.
```

Critério de saída: `aws sts get-caller-identity` funciona para cada integrante; `make test` passa; o hook de segredos bloqueia um commit de teste com `ASIA...`.

**Checklist da Fase 0**

- [ ] Git, make, jq, Python 3.12 e AWS CLI v2 instalados em todos os computadores
- [ ] Repositório criado, todos como colaboradores, `main` protegida
- [ ] `docs/PLANO.md` versionado
- [ ] `CLAUDE.md` com as regras do projeto
- [ ] Um diretório por serviço, cada um com `requirements.txt` de versões fixas
- [ ] `comum/aws.py` com timeout de conexão, timeout de leitura e retentativas
- [ ] `.gitignore` cobre `.venv`, `dados/`, `*.pem` e `.env*`
- [ ] Hook de segredos bloqueia `AKIA`/`ASIA`
- [ ] Guia `00-learner-lab-e-cli.md` seguido por todos, sem ajuda
- [ ] `aws sts get-caller-identity` funcionando para todos
- [ ] `make test` passando
- [ ] `docs/decisoes.md` criado

**Mensagem de commit**

```
chore(repo): cria estrutura inicial e acesso ao Learner Lab
```

### Fase 1 — Ingestão: BDQueimadas e malha do IBGE (local)

Objetivo: ter os focos do Pará de 2024 e a malha dos 144 municípios limpos, validados e em formato rápido de ler.

**Spec:** `docs/specs/fase-1-ingestao.md` (esquema do Parquet em `00-contratos.md`, C-10).

**Etapas**

1. Criar a branch `feature/fase-1-ingestao` e rodar o prompt abaixo.
2. Quando o Claude Code imprimir o cabeçalho e as 5 linhas reais do CSV, conferir com a equipe antes de deixar ele escrever o parser.
3. Rodar `baixar_focos.py --ano 2024 --fonte estado`, depois `baixar_malha.py` e `preparar.py`.
4. Ler `docs/medicoes/validacao_dados_2024.md`: 144 municípios, focos fora do Pará e concordância com a coluna `municipio`. Investigar se a concordância for baixa.
5. Decidir em equipe se o período é em UTC ou no horário de Belém e registrar em `docs/decisoes.md`.
6. Rodar os testes, commit, pull request e merge.

Prompt para o Claude Code:

```
Leia docs/PLANO.md, seção 3 (Obtenção dos dados), e docs/specs/fase-1-ingestao.md.
Fase 1, tudo local, sem AWS.

1. ingestao/baixar_focos.py --ano 2024 --fonte estado|brasil|todos
   Baixa o zip do servidor do INPE (URLs da seção 3) com timeout, até 4 tentativas e espera
   exponencial; grava em dados/brutos/ e registra URL, data e SHA-256 em
   dados/brutos/manifesto.json; não baixa de novo se o hash já existir.
2. Extraia o CSV e, ANTES de escrever o parser, imprima o cabeçalho, o separador, a
   codificação e 5 linhas reais. Não suponha colunas. Normalize lat/lon (float) e data_pas
   (datetime UTC) e crie data_local em America/Belem. Para --fonte brasil|todos, filtre o
   estado do Pará conferindo a grafia real (acento, maiúsculas).
3. ingestao/baixar_malha.py: malha municipal do Pará (UF 15) pela API de malhas v3 do IBGE
   em GeoJSON, com divisão por município, e nomes e códigos pela API de localidades.
   Valide: exatamente 144 municípios, geometrias válidas (make_valid se preciso),
   CRS EPSG:4674 ou 4326 coerente com os focos. Se a API falhar, documente a alternativa
   (download da Malha Municipal Digital do IBGE).
4. ingestao/preparar.py: gera dados/processados/focos_pa_2024.parquet e
   dados/processados/municipios_pa.geojson. Faça a atribuição ponto em polígono de todos
   os focos só para validar e gere docs/medicoes/validacao_dados_2024.md com: total de focos,
   focos fora do Pará, % de concordância entre o município espacial e a coluna municipio do
   INPE (normalizando acentos), os 10 municípios com mais focos.
5. Testes pytest do parser e da contagem com polígonos sintéticos.

Atualize docs/decisoes.md (satélite de referência, ano 2024, horário de Belém).
```

Critério de saída: Parquet e GeoJSON gerados, 144 municípios, relatório de validação commitado. Os dados ficam fora do Git e são regerados pelo script.

**Checklist da Fase 1**

- [ ] Zip de 2024 do Pará baixado por script, com URL e SHA-256 no manifesto
- [ ] Cabeçalho real do CSV conferido e registrado
- [ ] `data_local` em `America/Belem` criada a partir de `data_pas` (UTC)
- [ ] Malha com exatamente 144 municípios e geometrias válidas
- [ ] `focos_pa_2024.parquet` e `municipios_pa.geojson` gerados
- [ ] Relatório `validacao_dados_2024.md` commitado e lido pela equipe
- [ ] Pasta `dados/` fora do Git
- [ ] Testes do parser e da contagem passando
- [ ] `docs/decisoes.md`: satélite de referência, ano 2024 e fuso horário

**Mensagem de commit**

```
feat(ingestao): baixa focos do BDQueimadas e malha municipal do IBGE
```

### Fase 2 — Núcleo do processamento paralelo (local)

Objetivo: a função que processa um município, testada, e a primeira medição de quanto ela demora.

**Spec:** `docs/specs/fase-2-processamento-local.md` (inclui a regra de foco na borda entre dois municípios, RF-2.2).

**Etapas**

1. Criar a branch `feature/fase-2-processamento` e rodar o prompt abaixo.
2. Ler `processar_municipio` linha a linha: é o trecho mais cobrado na arguição.
3. Abrir 3 mapas PNG (um município grande, um pequeno e um sem focos) e conferir visualmente contorno, pontos e título.
4. Rodar `scripts/bench_local.py` e comparar os tempos com 1, 2 e 4 processos.
5. Comparar o tempo médio por município com a meta de 0,83 s; se estiver muito abaixo, testar DPI maior ou a camada de densidade.
6. Cada integrante lê a explicação sobre GIL e processos registrada em `docs/decisoes.md`.
7. Testes, commit, pull request e merge.

Prompt para o Claude Code:

```
Leia docs/PLANO.md, seções 2 e 5, e docs/specs/fase-2-processamento-local.md.
Fase 2, local.

1. servico_processamento/processamento.py com a função pura
   processar_municipio(cod_ibge, data_inicio, data_fim, focos, malha) -> dict
   com cod_ibge, nome, total_focos, focos_por_mes, focos_por_bioma e png (bytes).
   Contagem: filtro por período e pelo retângulo envolvente do município, depois ponto em
   polígono vetorizado com shapely. Mapa: matplotlib com backend Agg, contorno do município,
   pontos dos focos, título com nome, período e total; DPI configurável.
2. Opção de camada de densidade (KDE) no mapa: trabalho real a mais, para calibrar a duração
   do pedido. Nunca use sleep para "fazer demorar".
3. scripts/bench_local.py: processa os 144 municípios de 2024 em sequência e com
   ProcessPoolExecutor (método spawn) com 1, 2 e 4 processos, 3 repetições cada; grava
   docs/medicoes/bench_local.csv (média e desvio) e o tempo médio por município.
4. Testes: ponto na borda, dentro e fora; a soma dos 144 municípios é igual ao total de
   focos dentro do Pará.

No final, explique em português simples por que usamos processos e não threads (GIL do
CPython) e registre o texto em docs/decisoes.md: isso cai na arguição.
```

Critério de saída: o bench mostra ganho com processos e o tempo médio por município é conhecido. A meta no EC2 é de pelo menos 0,83 s por tarefa: com 2 instâncias × 2 processos, são 144 ÷ 4 = 36 tarefas por processo, e 30 s ÷ 36 = 0,83 s.

**Checklist da Fase 2**

- [ ] `processar_municipio` é função pura (não acessa rede nem AWS)
- [ ] Contagem testada com ponto dentro, fora e na borda
- [ ] Soma dos 144 municípios igual ao total de focos dentro do Pará
- [ ] Mapas PNG conferidos visualmente
- [ ] Paralelismo com `ProcessPoolExecutor` e método `spawn`
- [ ] Nenhum `sleep` usado para aumentar a duração
- [ ] `docs/medicoes/bench_local.csv` com média e desvio de 3 repetições
- [ ] Tempo médio por município anotado e comparado com 0,83 s
- [ ] Explicação de processos × threads em `docs/decisoes.md`

**Mensagem de commit**

```
feat(processamento): conta focos e gera mapa por município em paralelo
```

### Fase 3 — Stack de dados na AWS e serviço de entrada

Objetivo: primeira vez na AWS. Criar por script S3, DynamoDB e SQS, testar os limites do Learner Lab com uma instância descartável e ter a API rodando localmente contra os recursos reais.

**Spec:** `docs/specs/fase-3-dados-e-entrada.md` (respostas da API em `00-contratos.md`, C-6).

**Etapas**

1. Criar a branch `feature/fase-3-dados-entrada`, iniciar o Learner Lab e atualizar `~/.aws/credentials`.
2. Rodar o prompt abaixo e revisar o `dados.yaml` antes da primeira implantação.
3. Rodar `scripts/implantar_dados.sh` e acompanhar a criação na aba Events do CloudFormation.
4. Conferir no console: os 2 buckets, as 3 tabelas e as 2 filas com suas DLQs.
5. Rodar `ingestao/enviar_para_s3.py` e conferir os arquivos em `dados/`.
6. Rodar o teste de fumaça e registrar qual AMI o Learner Lab aceitou.
7. Subir a API local, enviar um pedido com `--repetir 3` e conferir 1 pedido no DynamoDB e 144 mensagens na fila.
8. Remover e recriar a stack de dados pelo script, para provar que o R6 funciona.
9. Testes, commit, pull request e merge.

Prompt para o Claude Code:

```
Leia docs/PLANO.md, seções 2 e 4, e docs/specs/fase-3-dados-e-entrada.md.
Fase 3. Learner Lab, us-east-1, credenciais em ~/.aws.

1. infra/cloudformation/dados.yaml:
   - bucket de processamento (bloqueio de acesso público ligado, SSE-S3, nome com o AccountId)
     e bucket de artefatos;
   - DynamoDB sob demanda: pedidos (pk pedido_id), resultados (pk pedido_id, sk cod_ibge),
     trabalhadores (pk instancia_id, TTL em expira_em);
   - SQS Standard tarefas e eventos, cada uma com DLQ (maxReceiveCount 5),
     ReceiveMessageWaitTimeSeconds 20; VisibilityTimeout 30 na fila tarefas;
   - Outputs exportados com nomes e URLs. Nada de IAM.
2. scripts/implantar_dados.sh (aws cloudformation deploy, idempotente, espera terminar,
   imprime os outputs e grava .env.local NÃO versionado só com nomes de recursos) e
   scripts/remover_dados.sh (esvazia os buckets e apaga a stack, pedindo confirmação).
3. ingestao/enviar_para_s3.py: sobe dados/processados/ para s3://<bucket>/dados/.
4. scripts/teste_fumaca_learner_lab.sh: cria por CLI uma t3.micro Ubuntu 24.04 (AMI pelo
   parâmetro público do SSM
   /aws/service/canonical/ubuntu/server/24.04/stable/current/amd64/hvm/ebs-gp3/ami-id)
   com o perfil LabInstanceProfile, espera ficar running, confirma acesso pelo Session
   Manager e encerra a instância. Se a AMI for recusada, repita com Amazon Linux 2023
   (/aws/service/ami-amazon-linux-latest/al2023-ami-kernel-default-x86_64) e registre o
   resultado em docs/decisoes.md.
5. servico_entrada/ com FastAPI e os endpoints da seção 2:
   - POST /relatorios exige Idempotency-Key; pedido_id = uuid5 da chave; PutItem condicional
     (attribute_not_exists). Mesma chave e mesmo corpo → devolve o pedido existente (200);
     corpo diferente → 409. Pedido com tarefas_publicadas falso há mais de 30 s → reenfileira as
     tarefas (seguro porque o consumidor é idempotente).
   - Publica as 144 tarefas com SendMessageBatch em lotes de 10 e reenvia as falhas
     parciais de cada lote. Valide o período contra os anos carregados (422 se fora).
   - GET /relatorios/{id} com ConsistentRead=True; GET /relatorios com leitura eventual;
     GET /saude.
6. cliente/queimadas_cli.py com os comandos enviar, acompanhar e baixar. Gera a
   Idempotency-Key, usa timeout de conexão 3 s e leitura 10 s, 4 tentativas com espera
   0,5 s, 1 s e 2 s + jitter, só em erro de rede, 5xx ou 429. Opção --repetir N reenvia
   com a MESMA chave.
7. Testes com moto para a idempotência do POST e para o lote parcialmente falho.
8. docs/aws/01-stack-de-dados.md: guia detalhado de como rodar os scripts desta fase; o que
   cada recurso e cada propriedade importante do dados.yaml faz; onde ver cada recurso no
   console (isso entra na demonstração); como conferir a DLQ; como apagar tudo; o que
   cobra quando está parado. Deixe claro que nada deve ser criado à mão no console.

Rode a API localmente contra os recursos reais e mostre um POST repetido 3 vezes com a
mesma chave gerando 1 pedido e 144 mensagens na fila.
```

Critério de saída: stack de dados criada e removida pelo script ao menos uma vez; resultado do teste de fumaça registrado; POST idempotente demonstrado.

**Checklist da Fase 3**

- [ ] `dados.yaml` sem nenhum recurso de IAM
- [ ] Buckets com acesso público bloqueado e criptografia SSE-S3
- [ ] Tabelas `pedidos`, `resultados` e `trabalhadores` sob demanda; TTL em `trabalhadores`
- [ ] Filas `tarefas` e `eventos` com DLQ, long polling de 20 s e visibility timeout de 30 s em `tarefas`
- [ ] `.env.local` fora do Git e sem credenciais
- [ ] Stack de dados removida e recriada pelo script
- [ ] Resultado do teste de fumaça (AMI aceita) em `docs/decisoes.md`
- [ ] Focos e malha em `s3://…/dados/`
- [ ] POST repetido 3 vezes com a mesma chave gera 1 pedido
- [ ] 144 tarefas publicadas em 15 chamadas `SendMessageBatch`
- [ ] `GET /relatorios/{id}` usa `ConsistentRead=True`
- [ ] Cliente com timeout e 4 tentativas com espera crescente
- [ ] Testes com moto passando
- [ ] Guia `01-stack-de-dados.md` escrito

**Mensagem de commit**

```
feat(entrada): cria stack de dados e API idempotente de pedidos
```

### Fase 4 — Serviço de processamento, eventos e consolidação

Objetivo: o fluxo inteiro de um pedido funcionando, com a API e dois trabalhadores rodando no Ubuntu contra a AWS real.

**Spec:** `docs/specs/fase-4-processamento-e-eventos.md` (ordem obrigatória do trabalhador em RF-4.3, consumidor de eventos em RF-4.8, mensagens em C-4).

**Etapas**

1. Criar a branch `feature/fase-4-processamento-eventos`, iniciar o lab e confirmar que a stack de dados está de pé.
2. Esvaziar a fila `tarefas` (sobras da Fase 3) e rodar o prompt abaixo.
3. Revisar a ordem do trabalhador: conferir resultado → calcular → gravar → evento → apagar mensagem.
4. Abrir 3 terminais: API + consumidor de eventos, trabalhador 1 e trabalhador 2.
5. Enviar um pedido de 2024 e acompanhar o progresso pelo cliente e a fila no console.
6. Matar um trabalhador no meio (`kill -9`) e ver o outro terminar as tarefas depois de 30 s.
7. Conferir 144 itens em `resultados`, o resumo no S3 e o mapa público.
8. Testes, commit, pull request e merge.

Prompt para o Claude Code:

```
Leia docs/PLANO.md, seção 2 (fluxo do pedido e tabelas de comunicação e de dados),
e docs/specs/fase-4-processamento-e-eventos.md. Fase 4.

1. servico_processamento/main.py: supervisor que inicia N processos consumidores
   (N = os.cpu_count(), configurável), reinicia o processo que morrer e trata SIGTERM
   (para de receber e termina a tarefa atual).
2. Cada consumidor: ReceiveMessage com MaxNumberOfMessages=1 e long polling de 20 s; uma
   thread renova a visibilidade (ChangeMessageVisibility) a cada 10 s enquanto processa;
   focos e malha vêm do S3 com cache local por ETag.
3. Para cada tarefa, nesta ordem:
   a) GetItem forte em resultados; se o item já existe, pula o cálculo;
   b) senão, processar_municipio da Fase 2; PUT do PNG em
      resultados/<pedido_id>/municipios/<cod_ibge>.png; PutItem condicional
      (attribute_not_exists) com total, contagem por mês, instancia_id, az, pid e
      ApproximateReceiveCount;
   c) envia o evento municipio_concluido;
   d) só então DeleteMessage.
4. Tarefa consolidar: Query forte dos resultados do pedido, exige 144 itens; gera
   resumo.json, resumo.csv e mapa_para.png (coroplético); copia para publico/mapa_atual.png
   e publico/mapa_atual.json; envia o evento pedido_consolidado.
5. servico_entrada/consumidor_eventos.py (processo separado, mesmo serviço):
   - municipio_concluido → ADD do cod_ibge num String Set do pedido, status PROCESSANDO;
   - com 144 códigos → envia a tarefa consolidar ANTES de mudar o status para
     CONSOLIDANDO (update condicional);
   - pedido_consolidado → status CONCLUIDO, chaves do resumo e concluido_em.
   Eventos repetidos não podem mudar o resultado.
6. Heartbeat: cada instância grava em trabalhadores a cada 10 s (instancia_id, az, tarefas
   em andamento), com TTL. Instância e zona vêm do metadata IMDSv2, com padrão "local".
7. GET /relatorios/{id}/resultado: total, lista por município e links pré-assinados de
   15 min; a API lê só o resumo.json cuja chave recebeu no evento. GET /mapa-publico com
   cache de 60 s em memória.
8. Testes: mensagem duplicada não duplica resultado nem progresso; evento repetido não
   muda o progresso; um teste de integração (marcado, roda contra a AWS) mata um
   consumidor no meio da tarefa e confirma que outro termina depois do visibility timeout.
9. docs/aws/02-servicos-contra-a-aws.md: como rodar 1 API + 2 trabalhadores locais
   (simulando 2 instâncias) contra a AWS; como acompanhar no console as mensagens visíveis
   e em voo, a DLQ e as tabelas; como fazer redrive da DLQ; como ler os logs.

Demonstre um pedido de 2024 completo com 2 trabalhadores locais e mostre que resultados
tem exatamente 144 itens desse pedido.
```

Critério de saída: pedido ponta a ponta concluído; testes de duplicação passando; nenhum serviço lê ou escreve tabela do outro.

**Checklist da Fase 4**

- [ ] Supervisor inicia N processos e reinicia o que morrer
- [ ] Cada processo recebe 1 mensagem por vez, com long polling de 20 s
- [ ] Visibilidade renovada a cada 10 s durante o cálculo
- [ ] Resultado gravado com `attribute_not_exists` e PNG em chave fixa
- [ ] Mensagem apagada só depois do evento `municipio_concluido`
- [ ] Consumidor de eventos usa conjunto (String Set) e ignora eventos repetidos
- [ ] Consolidação exige 144 itens e gera JSON, CSV e mapa do Pará
- [ ] Pedido termina em `CONCLUIDO` com as chaves do resumo
- [ ] Heartbeat com instância, zona e TTL
- [ ] Links pré-assinados de 15 min; mapa público com cache de 60 s
- [ ] Entrada não lê `resultados` e processamento não escreve em `pedidos`
- [ ] Teste de mensagem duplicada e de evento repetido passando
- [ ] Pedido completo com `kill -9` no meio sem duplicação
- [ ] Guia `02-servicos-contra-a-aws.md` escrito

**Mensagem de commit**

```
feat(processamento): consome tarefas do SQS, publica eventos e consolida pedido
```

### Fase 4B — Front-end em TypeScript

Objetivo: uma página única em React + TypeScript + Leaflet que segue `docs/design/` e conversa só com a API. Ela é servida pelo serviço de entrada na mesma origem, então não precisa de CORS nem de outra instância. O front-end é cliente, não serviço: não conta para o R1 e não processa dados.

**Spec:** `docs/specs/fase-4b-frontend.md`, com as regras RG-4B.1 a RG-4B.5, válidas para todas as subfases, e uma seção por subfase (4B.1 a 4B.5).

A fase é dividida em 5 subfases, cada uma com branch, pull request e commit próprios. Só comece a 4B.1 depois que a Fase 4 estiver concluída e o design estiver no repositório.

**Design: feito fora deste plano.** A identidade e as telas são criadas antes, no Claude web (Claude Design). No repositório entra só o resultado, que é a referência obrigatória do front-end:

- `docs/design/HANDOFF_FRONTEND.md` — tokens, componentes, telas, mapa, endpoints e textos da interface;
- `docs/design/telas/*.png` — uma imagem por tela;
- `docs/design/README.md` — links do design system e das telas.

O uso do Claude Design é registrado no rodapé `IA:` do commit da 4B.1, para a seção 9 do documento.

**Arquitetura do front-end (feature-based)**

```
frontend/
├── public/dados/municipios_pa.geojson   # malha simplificada (gerada pela ingestão)
└── src/
    ├── main.tsx
    ├── app/                  # App.tsx, layout (barra superior, trilho, painel)
    ├── features/
    │   ├── mapa/             # mapa do Pará, camadas, coroplético, legenda, popup
    │   ├── novo-relatorio/   # formulário de período e envio do pedido
    │   ├── acompanhamento/   # progresso, cartões de zona, consulta periódica
    │   ├── resultado/        # métricas, ranking, downloads
    │   ├── municipio/        # detalhe do município
    │   └── historico/        # tabela de pedidos
    └── shared/
        ├── api/              # cliente HTTP: timeout, retentativas, Idempotency-Key
        ├── ui/               # componentes do design system, sem dados
        ├── styles/           # tokens.css e global.css
        └── utils/            # datas, formatação de números
```

Cada feature tem `components/`, `hooks/`, `api.ts` (chamadas da feature), `types.ts` e `index.ts`, que é a única porta de entrada da feature. Regras, verificadas pelo ESLint: uma feature importa de `shared/` e do `index.ts` de outra feature, nunca de arquivos internos dela; `shared/` não importa de `features/`; `app/` compõe as features e é o único lugar que conecta uma à outra (por exemplo, o popup do mapa abrindo o detalhe do município).

**Antes da 4B.1:** instalar o Node.js LTS no Ubuntu pelo nvm (a versão LTS atual está em nodejs.org) e conferir com `node -v` e `npm -v`.

#### Fase 4B.1 — Base, arquitetura e cliente da API

**Etapas**

1. Criar a branch `feature/fase-4b1-base` e rodar o prompt abaixo.
2. Conferir a árvore de `frontend/src/` contra a arquitetura acima e testar a regra do ESLint importando, de propósito, um arquivo interno de outra feature.
3. Comparar `tokens.css` e os componentes de `shared/ui/` com o handoff.
4. Rodar `npm run dev` e comparar o layout vazio (barra, trilho, painel) com as telas do design.
5. O integrante responsável faz o commit, o pull request e o merge.

**Prompt para o Claude Code**

```
Leia docs/PLANO.md (seção 2 e Fase 4B), docs/specs/fase-4b-frontend.md (regras
RG-4B e seção 4B.1), docs/design/HANDOFF_FRONTEND.md e as
imagens de docs/design/telas/. Fase 4B.1: base do front-end, ainda sem telas de dados.

1. Crie frontend/ com Vite + React + TypeScript (strict), ESLint, Prettier e Vitest;
   scripts npm: dev, build, typecheck, lint e test.
2. Siga exatamente a arquitetura feature-based da Fase 4B do plano. Configure
   no-restricted-imports no ESLint para barrar: import de arquivo interno de outra
   feature (só pelo index.ts) e import de features/ dentro de shared/.
3. shared/styles/tokens.css com os tokens exatamente como no handoff, e global.css.
   Nenhuma cor, fonte ou medida fora dos tokens.
4. shared/ui/: componentes do design system que não dependem de dados (botão, selo de
   status, cartão de métrica, barra de progresso, painel lateral, trilho de ícones,
   aviso, campo de data), com os estados do handoff.
5. shared/api/cliente.ts: fetch com AbortController (timeout de 10 s); até 4
   tentativas com espera de 0,5 s, 1 s e 2 s mais variação aleatória, só em erro de
   rede, 5xx ou 429; parâmetro opcional idempotencyKey enviado no cabeçalho
   Idempotency-Key e repetido em todas as tentativas. Testes com Vitest e fetch
   simulado para cada caso.
6. app/: layout igual às telas do design (barra superior, trilho de ícones, painel
   lateral recolhível, área do mapa ainda vazia) e proxy do Vite para
   http://localhost:8000.
7. docs/frontend.md com a estrutura e as regras da arquitetura; acrescente essas
   regras ao CLAUDE.md numa seção "Front-end".
Siga o CLAUDE.md: nenhum comando git que altere o repositório; no fim, liste os
arquivos e a mensagem de commit da Fase 4B.1 para o integrante responsável.
```

**Checklist da Fase 4B.1**

- [ ] Vite + React + TypeScript strict; `dev`, `build`, `typecheck`, `lint` e `test` funcionando
- [ ] Pastas `app/`, `features/` e `shared/` como na arquitetura
- [ ] ESLint barra import interno entre features e de `features/` em `shared/`
- [ ] `tokens.css` igual ao handoff
- [ ] Componentes de `shared/ui/` com os estados do design
- [ ] Cliente da API com timeout, 4 tentativas, espera crescente e `Idempotency-Key` repetida nas tentativas
- [ ] Testes do cliente passando
- [ ] Layout vazio igual às telas do design
- [ ] Regras do front-end no `CLAUDE.md` e em `docs/frontend.md`

**Mensagem de commit**

```
feat(frontend): cria base feature-based com tokens e cliente da API
```

#### Fase 4B.2 — Feature mapa

**Etapas**

1. Criar a branch `feature/fase-4b2-mapa`, iniciar o lab e subir a API e os trabalhadores locais.
2. Rodar o prompt abaixo e revisar os ajustes no back-end antes de testar a tela.
3. Gerar um pedido de 2024 pelo CLI e conferir no S3 os dois GeoJSON da consolidação.
4. Abrir o front e conferir o mapa público: coroplético, pontos, legenda, camadas de fundo, atribuições e o aviso "atualizado há X min".
5. Comparar com a tela 1 do design.
6. O integrante responsável faz o commit, o pull request e o merge.

**Prompt para o Claude Code**

```
Leia docs/PLANO.md (Fase 4B), docs/specs/fase-4b-frontend.md (seção 4B.2),
docs/frontend.md e a parte do mapa em
docs/design/HANDOFF_FRONTEND.md. Fase 4B.2: feature mapa e os dados que ela usa.

1. Ingestão: gere uma versão simplificada da malha dos 144 municípios em
   frontend/public/dados/municipios_pa.geojson (dado de referência estático).
2. Processamento: na consolidação, gere municipios_contagem.geojson (código IBGE,
   nome e contagem) e focos.geojson do pedido, em chaves fixas no S3; o evento
   pedido_consolidado leva essas chaves.
3. Entrada: GET /relatorios/{id}/mapa devolve links pré-assinados dos dois arquivos
   usando as chaves recebidas no evento; GET /mapa-publico devolve os do último
   pedido concluído, com o período e a data, e cache de 60 s. A entrada continua
   sem ler tabelas do processamento. Atualize os testes Python.
   No dados.yaml, acrescente CORS de leitura (GET e HEAD) no bucket de
   processamento, como na RF-4B2.4 da spec: o navegador busca os GeoJSON
   direto no S3 pelo link pré-assinado, que é outra origem.
4. features/mapa/: MapaPara (react-leaflet) limitado ao Pará; fundo OpenStreetMap
   (padrão) e imagem de satélite de fonte pública, com atribuição; limites
   municipais; coroplético com as classes do handoff; focos como pontos com o
   renderizador canvas; legenda; popup com nome, código e total e um callback
   onVerDetalhes(codIbge), que o app/ vai ligar na 4B.4. Crédito "Dados: Programa
   Queimadas/INPE".
5. Hooks useMapaPublico() e useMapaDoPedido(pedidoId); exporte pelo index.ts só o
   componente, os hooks e os tipos públicos.
6. Estado inicial: mapa público com o aviso "atualizado há X min"; sem pedido
   concluído ainda, o estado vazio do design.
7. Testes: classificação da contagem nas classes do coroplético (valores nos
   limites) e hooks com fetch simulado.
Siga o CLAUDE.md: nenhum comando git que altere o repositório; no fim, liste os
arquivos e a mensagem de commit da Fase 4B.2 para o integrante responsável.
```

**Checklist da Fase 4B.2**

- [ ] Malha simplificada em `frontend/public/dados/`, com 144 municípios
- [ ] Consolidação gera os dois GeoJSON em chaves fixas
- [ ] `GET /relatorios/{id}/mapa` e `GET /mapa-publico` com links pré-assinados
- [ ] Entrada sem leitura de tabelas do processamento; testes Python passando; CORS de leitura no bucket de processamento
- [ ] Mapa limitado ao Pará, com coroplético, pontos, legenda e duas camadas de fundo
- [ ] Atribuições do mapa de fundo e crédito do INPE visíveis
- [ ] Popup com callback `onVerDetalhes`
- [ ] Estado inicial e estado vazio iguais ao design
- [ ] Testes do coroplético e dos hooks passando

**Mensagem de commit**

```
feat(frontend): adiciona mapa do Pará com coroplético e focos
```

#### Fase 4B.3 — Novo relatório e acompanhamento

**Etapas**

1. Criar a branch `feature/fase-4b3-acompanhamento` e subir a API e 2 trabalhadores locais contra a AWS.
2. Rodar o prompt abaixo e revisar o ajuste do consumidor de eventos (progresso por zona).
3. Enviar um pedido de 2024 pela tela, ver a barra subir e os municípios ganharem cor no mapa.
4. Dar `kill -9` num trabalhador no meio e ver o cartão da zona virar "sem resposta" e o pedido terminar.
5. Clicar duas vezes rápido em "Gerar relatório" e confirmar que só um pedido é criado.
6. Comparar com as telas 2, 3 e 4 do design.
7. O integrante responsável faz o commit, o pull request e o merge.

**Prompt para o Claude Code**

```
Leia docs/PLANO.md (Fase 4B), docs/specs/fase-4b-frontend.md (seção 4B.3),
docs/frontend.md e as telas 2, 3 e 4 do handoff.
Fase 4B.3: features novo-relatorio e acompanhamento.

1. Back-end: o evento municipio_concluido passa a levar instancia_id e az; o
   consumidor de eventos guarda no pedido, por zona, o último município concluído e
   o horário; GET /relatorios/{id} devolve também a lista de municípios concluídos
   e esse resumo por zona. A entrada continua sem ler tabelas do processamento.
   Atualize os testes Python.
2. features/novo-relatorio/: painel de filtros (início e fim em horário de Belém,
   atalho "2024 inteiro", satélite fixo "referência"); validação (início antes do
   fim, dentro dos anos disponíveis) com as mensagens do handoff; POST /relatorios
   com Idempotency-Key gerada uma vez por envio (crypto.randomUUID()); novo clique
   enquanto o envio está em andamento não cria outro pedido.
3. features/acompanhamento/: hook useAcompanhamento(pedidoId) com GET
   /relatorios/{id} a cada 2 s, parando em CONCLUIDO ou FALHOU e quando a aba fica
   oculta (visibilitychange); selo de status; barra "x de 144"; cartões das duas
   zonas com o último município concluído; "sem resposta" quando a zona passa 15 s
   sem evento, com o aviso de que as tarefas voltam para a fila em até 30 s.
4. app/: liga o acompanhamento ao mapa pela API pública da feature mapa, colorindo
   os municípios concluídos durante o pedido.
5. Testes: validação do formulário; mesma Idempotency-Key nas retentativas;
   parada da consulta periódica; regra de "sem resposta".
Siga o CLAUDE.md: nenhum comando git que altere o repositório; no fim, liste os
arquivos e a mensagem de commit da Fase 4B.3 para o integrante responsável.
```

**Checklist da Fase 4B.3**

- [ ] Evento `municipio_concluido` com `instancia_id` e `az`; testes Python passando
- [ ] `GET /relatorios/{id}` traz municípios concluídos e resumo por zona
- [ ] Formulário valida o período com as mensagens do design
- [ ] Clique duplo não cria dois pedidos
- [ ] Consulta a cada 2 s para ao concluir, ao falhar e com a aba oculta
- [ ] Municípios concluídos coloridos no mapa durante o pedido
- [ ] "Sem resposta" aparece quando um trabalhador cai e o pedido termina mesmo assim
- [ ] Features conectadas só pelo `app/` e pelos `index.ts`
- [ ] Testes passando

**Mensagem de commit**

```
feat(frontend): adiciona novo relatório e acompanhamento por zona

- adiciona formulário de período com validação e Idempotency-Key
- adiciona acompanhamento com consulta a cada 2 s e progresso x de 144
- mostra o último município concluído por zona e zona sem resposta
- inclui instancia_id e az no evento municipio_concluido

Refs: docs/PLANO.md, Fase 4B.3
IA: Claude Code (arquivos e partes geradas listados aqui)
```

#### Fase 4B.4 — Resultado, detalhe do município e histórico

**Etapas**

1. Criar a branch `feature/fase-4b4-resultado` e rodar o prompt abaixo.
2. Com um pedido concluído, conferir métricas, ranking e downloads.
3. Abrir o detalhe de 3 municípios pelo popup do mapa e pelo ranking; conferir o total com `resumo.csv`.
4. Abrir o histórico e reabrir um pedido antigo.
5. Desligar a API e conferir os estados de erro com "Tentar de novo".
6. Comparar com as telas 5, 6, 7 e 8 do design.
7. O integrante responsável faz o commit, o pull request e o merge.

**Prompt para o Claude Code**

```
Leia docs/PLANO.md (Fase 4B), docs/specs/fase-4b-frontend.md (seção 4B.4),
docs/frontend.md e as telas 5 a 8 do handoff.
Fase 4B.4: features resultado, municipio e historico.

1. features/resultado/: ao concluir, GET /relatorios/{id}/resultado; métricas (total
   de focos, municípios com focos, tempo do pedido), ranking dos 10 municípios e
   botões "Baixar CSV" e "Mapa do Pará" com os links pré-assinados.
2. features/municipio/: painel de detalhe com nome, código IBGE, total, gráfico de
   focos por mês (SVG simples, sem biblioteca de gráficos) e miniatura do mapa PNG.
   O app/ liga o onVerDetalhes do mapa e o clique no ranking a este painel.
3. features/historico/: tabela de GET /relatorios com id, período, status, criado em
   e duração, e a nota de que a lista pode levar alguns segundos para atualizar;
   clicar num pedido concluído abre o resultado dele.
4. Estados de carregamento, vazio e erro de todas as telas conforme o handoff, e a
   tabela de municípios como alternativa acessível ao mapa.
5. Testes de renderização das três features com dados simulados.
Siga o CLAUDE.md: nenhum comando git que altere o repositório; no fim, liste os
arquivos e a mensagem de commit da Fase 4B.4 para o integrante responsável.
```

**Checklist da Fase 4B.4**

- [ ] Métricas, ranking e downloads funcionando com um pedido real
- [ ] Total de cada município confere com `resumo.csv`
- [ ] Detalhe abre pelo popup do mapa e pelo ranking
- [ ] Gráfico por mês e miniatura do PNG no detalhe
- [ ] Histórico lista pedidos e reabre um pedido concluído
- [ ] Estados de carregamento, vazio e erro iguais ao design
- [ ] Tabela de municípios como alternativa ao mapa
- [ ] Testes de renderização passando

**Mensagem de commit**

```
feat(frontend): adiciona resultado, detalhe do município e histórico
```

#### Fase 4B.5 — Build servido pela API e conferência com o design

**Etapas**

1. Criar a branch `feature/fase-4b5-integracao` e rodar o prompt abaixo.
2. Rodar `npm run build` e abrir `http://localhost:8000/` com a API local: a página tem de funcionar sem o servidor do Vite.
3. Fazer o fluxo inteiro só pelo teclado (formulário, painéis, tabela).
4. Revisar a lista de diferenças em relação ao design e decidir em equipe o que fica.
5. O integrante responsável faz o commit, o pull request e o merge.

**Prompt para o Claude Code**

```
Leia docs/PLANO.md (Fases 4B e 5), docs/specs/fase-4b-frontend.md (seção 4B.5),
docs/frontend.md e docs/design/telas/.
Fase 4B.5: integração, build e conferência com o design.

1. A FastAPI serve frontend/dist em / com StaticFiles, com volta para index.html
   nas rotas do front; mesma origem, sem CORS.
2. Rode typecheck, lint, test e build e corrija o que falhar.
3. Compare cada tela com docs/design/telas/ em 1440 × 900, corrija o que for possível
   e liste em docs/frontend.md as diferenças restantes, com o motivo.
4. Acessibilidade: navegação por teclado no formulário, nos painéis e na tabela;
   contraste dos tokens.
5. Atualize docs/frontend.md (rodar em desenvolvimento, gerar o build, endpoint de
   cada tela) e o README.
6. Garanta que scripts/publicar_artefato.sh inclua frontend/dist; se o script ainda
   não existir, deixe a instrução anotada em docs/frontend.md para a Fase 5.
Siga o CLAUDE.md: nenhum comando git que altere o repositório; no fim, liste os
arquivos e a mensagem de commit da Fase 4B.5 para o integrante responsável.
```

Critério de saída da Fase 4B: fluxo completo no navegador contra a AWS, inclusive com um trabalhador morto no meio; build servido pela API; typecheck, lint e testes passando.

**Checklist da Fase 4B.5**

- [ ] `GET /` serve o build, sem CORS e sem o servidor do Vite
- [ ] `typecheck`, `lint`, `test` e `build` passando; testes Python passando
- [ ] Fluxo inteiro feito só pelo teclado
- [ ] Diferenças em relação ao design listadas e aprovadas pela equipe
- [ ] `docs/frontend.md` e README atualizados
- [ ] `frontend/dist` previsto no artefato da Fase 5

**Mensagem de commit**

```
feat(frontend): serve o build pela API e alinha telas ao design
```

### Fase 5 — EC2, Auto Scaling e ALB por script

Objetivo: os dois serviços rodando em instâncias, em duas zonas, criados e removidos por um comando.

**Spec:** `docs/specs/fase-5-infra-aplicacao.md`. A seção 3.0 traz a **interface entre as frentes** (nome da stack, parâmetros, saídas, artefato, serviços nas instâncias).

**Duas frentes em paralelo (D-5.1).** Duas pessoas, duas branches. Cada arquivo tem um dono só:

| Frente | Branch | Faz |
| --- | --- | --- |
| **5A: stack de aplicação** | `feature/fase-5a-stack-app` | artefato, `app.yaml`, user data, guia 03 |
| **5B: rotina de sessão e operação** | `feature/fase-5b-operacao` | `implantar`, `religar`, `pausar`, `remover-tudo`, `status.sh`, `lint-infra`, custos, checklists de sessão |

**Ordem:**
1. Interface combinada na `main` (já feita: spec 3.0).
2. 5A e 5B em paralelo.
3. A 5A faz merge primeiro.
4. A 5B traz a `main` para a branch, liga o `make implantar` ao `app.yaml` real, testa em duas sessões e faz merge.

**Contas:** cada pessoa usa a própria conta do Learner Lab. Quem ainda não tem a stack de dados roda `make ingestao` (ou copia a pasta `dados/` da outra pessoa), `make implantar` (ainda só dados, até a 5B) e `make enviar-dados`. Anotem o saldo de crédito antes e depois de cada sessão.

**Fim de cada sessão de teste:** até o `make pausar` existir, remover a stack de aplicação com `aws cloudformation delete-stack --stack-name queimadas-app`. O ALB cobra por hora.

#### Fase 5A — Stack de aplicação (pessoa A)

**Etapas**

1. Criar a branch `feature/fase-5a-stack-app` a partir da `main`, iniciar o lab e anotar o saldo de crédito.
2. Rodar o prompt abaixo e revisar o `app.yaml` com atenção aos security groups e ao `LabInstanceProfile`.
3. Primeiro só os trabalhadores: implantar com `aws cloudformation deploy` (comando no guia 03) e processar um pedido enviado pela API **local** (`make api` + `make eventos`).
4. Depois a API atrás do ALB: conferir no console as 4 instâncias (2 por zona), o target group com 2 alvos saudáveis e os 2 Auto Scaling groups.
5. Entrar numa instância de cada serviço pelo Session Manager e ler os logs com `journalctl`.
6. Enviar um pedido de 2024 pelo DNS do ALB (`QUEIMADAS_URL=http://<DNS>`) e abrir o front pelo ALB.
7. Remover a stack de aplicação, anotar o saldo de crédito e fazer commit, pull request e merge.

**Prompt para o Claude Code**

```
Leia docs/PLANO.md (seções 2 e 4 e Fase 5) e docs/specs/fase-5-infra-aplicacao.md,
principalmente a seção 3.0 (interface entre 5A e 5B, que não pode mudar sem combinar)
e a 3.1. Fase 5A: stack de aplicação. Você é dono só destes arquivos:
scripts/publicar_artefato.sh, infra/cloudformation/app.yaml,
infra/user-data/api.sh, infra/user-data/worker.sh e docs/aws/03-stack-de-aplicacao.md.
Não edite Makefile nem os scripts da 5B.

1. scripts/publicar_artefato.sh (RF-5.1, I-5.4): recusa se houver alteração não
   commitada; npm ci && npm run build em frontend/; empacota comum/, servico_entrada/,
   servico_processamento/, frontend/dist e os requirements.txt em app-<sha curto>.tar.gz;
   envia para a raiz do bucket de artefatos (saída queimadas-dados-BucketArtefatos);
   não reenvia versão existente; última linha do stdout ARTEFATO_VERSAO=<sha>.
2. infra/cloudformation/app.yaml (RF-5.2, I-5.1 a I-5.3): parâmetros, importações e
   saídas exatamente como na interface; VPC com 2 sub-redes públicas em us-east-1a e
   us-east-1b, Internet Gateway e rotas, SEM NAT Gateway; security groups alb, api e
   worker; ALB, listener 80, target group com health check em /saude; launch templates
   com LabInstanceProfile, vockey, IMDSv2 obrigatório e CreditosCpu; ASG da API 2/2/2
   (health check ELB) e ASG dos trabalhadores 2/4/2 (health check EC2), com rolling
   update. Nada de IAM.
3. infra/user-data/api.sh e worker.sh (RF-5.3, I-5.5): /opt/queimadas, usuário queimadas,
   venv, artefato baixado do S3 com o papel da instância, /etc/queimadas.env com
   AMBIENTE=aws e INSTANCIA_ID/AZ do IMDSv2, serviços systemd queimadas-api,
   queimadas-eventos e queimadas-worker (MPLCONFIGDIR=/tmp/matplotlib, TimeoutStopSec=70),
   /var/log/queimadas-pronto com a versão. Timeouts e tentativas nos downloads (C-8).
4. docs/aws/03-stack-de-aplicacao.md (RF-5.6), bem detalhado, incluindo os comandos
   aws cloudformation deploy / delete-stack para testar sem o make.

Valide com aws cloudformation validate-template. Valide primeiro só os trabalhadores
com a API local e depois um pedido de 2024 pelo DNS do ALB e o front em GET /.
Siga o CLAUDE.md: nenhum comando git que altere o repositório; no fim, liste os
arquivos, os CAs da 5A com prova e a mensagem de commit.
```

**Checklist da Fase 5A**

- [ ] `publicar_artefato.sh` recusa alteração não commitada e imprime `ARTEFATO_VERSAO=…`
- [ ] VPC com 2 sub-redes públicas em `us-east-1a` e `us-east-1b`, sem NAT Gateway
- [ ] Porta 8000 da API aberta só para o security group do ALB; porta 22 só para o `AdminCidr`
- [ ] Launch templates com `LabInstanceProfile`, `vockey` e IMDSv2 obrigatório
- [ ] ASG da API com health check do ELB; ASG dos trabalhadores com mínimo 2
- [ ] Health check em `/saude`: 10 s de intervalo, 5 s de timeout, 2 limiares
- [ ] User data baixa o artefato do S3 sem credenciais; serviços systemd com `Restart=always`
- [ ] `/etc/queimadas.env` só com nomes de recursos
- [ ] Parâmetros e saídas iguais à interface (I-5.2 e I-5.3)
- [ ] Pedido pelo DNS do ALB concluído e front aberto pelo ALB
- [ ] Guia `03-stack-de-aplicacao.md` escrito

**Mensagem de commit**

```
feat(infra): cria stack de aplicação com EC2, ALB e Auto Scaling
```

#### Fase 5B — Rotina de sessão e operação (pessoa B)

**Etapas**

1. Criar a branch `feature/fase-5b-operacao` a partir da `main` e rodar o prompt abaixo. A parte que não depende do `app.yaml` pode ser testada já:
   - `status.sh`, nas filas, DLQs e heartbeats;
   - detecção do IP;
   - `lint-infra`, no `dados.yaml` e nos scripts.
2. Esperar o merge da 5A e trazer a `main` para a branch (`git merge main`).
3. Testar `make implantar` do zero, enviar um pedido pelo ALB e rodar `scripts/status.sh`.
4. Rodar `make pausar`, encerrar a sessão, abrir uma sessão nova e rodar `make religar`. Anotar as datas.
5. Conferir o saldo de crédito, anotar o gasto da sessão em `docs/custos.md` e fazer commit, pull request e merge.

**Prompt para o Claude Code**

```
Leia docs/PLANO.md (seções 2 e 4 e Fase 5) e docs/specs/fase-5-infra-aplicacao.md,
principalmente a seção 3.0 (interface entre 5A e 5B, que não pode mudar sem combinar)
e a 3.2. Fase 5B: rotina de sessão e operação. Você é dono só destes arquivos:
scripts/implantar.sh, religar.sh, pausar.sh, remover_tudo.sh, status.sh, o Makefile,
requirements-dev.txt (cfn-lint), docs/custos.md, os checklists de
docs/aws/00-learner-lab-e-cli.md e as menções a "make implantar" nos guias 01 e 02 e
no README. Não edite app.yaml, user data nem publicar_artefato.sh (são da 5A).

1. Makefile (I-5.6): implantar-dados (a antiga implantar da Fase 3), implantar,
   religar, pausar, remover-tudo e lint-infra (cfn-lint + shellcheck).
2. scripts/implantar.sh (RF-5.4): dados se faltar, publicar_artefato.sh (lê a última
   linha ARTEFATO_VERSAO=), IP da equipe (checkip.amazonaws.com, /32) para AdminCidr,
   aws cloudformation deploy da stack queimadas-app; imprime UrlAlb e o horário de início
   e fim; grava QUEIMADAS_URL em .env.local (sem apagar as outras linhas).
3. religar.sh (confere credenciais, IP novo, recria a app, grava a URL nova),
   pausar.sh (remove só queimadas-app e espera) e remover_tudo.sh (app e dados, com
   confirmação digitada, reaproveitando remover_dados.sh).
4. status.sh (RF-5.5): instâncias por ASG e zona (saídas AsgApi e AsgTrabalhadores),
   saúde no target group (TargetGroupArn), filas e DLQs (visíveis e em voo), heartbeats da
   tabela trabalhadores com idade em segundos. Funciona mesmo sem a stack de aplicação
   (mostra só filas e heartbeats).
5. Checklists de sessão no guia 00, docs/custos.md (gasto de uma sessão) e as menções a
   make implantar -> make implantar-dados nos guias 01 e 02 e no README.
Todas as chamadas da AWS CLI com prazo e tentativas (scripts/aws_comum.sh).
Teste o que não depende do app.yaml antes do merge da 5A; depois do merge, teste
implantar, pausar e religar em duas sessões do Learner Lab.
Siga o CLAUDE.md: nenhum comando git que altere o repositório; no fim, liste os
arquivos, os CAs da 5B com prova e a mensagem de commit.
```

**Checklist da Fase 5B**

- [ ] `make implantar` cria tudo do zero, sem passo no console
- [ ] `make implantar-dados` continua criando só a stack de dados
- [ ] `religar` detecta o IP e grava a `QUEIMADAS_URL` nova; `pausar` remove só a app
- [ ] `remover-tudo` pede confirmação digitada
- [ ] `scripts/status.sh` mostra instâncias, zonas, saúde, filas e heartbeats
- [ ] `make lint-infra` passa em `dados.yaml`, `app.yaml` e nos scripts
- [ ] `make pausar` e `make religar` testados em sessões diferentes
- [ ] Gasto de uma sessão anotado em `docs/custos.md`
- [ ] Checklists de sessão do guia 00 atualizados

**Mensagem de commit**

```
feat(infra): automatiza implantação e rotina de sessão da stack de aplicação
```

**Critério de saída da Fase 5** (depois dos dois merges): `make implantar` cria tudo do zero; pedido pelo ALB conclui; `make pausar` e `make religar` funcionam numa sessão nova do Learner Lab.

### Fase 6 — Teste de falha e medições

Objetivo: provar e medir o R2 e o R5 exatamente como a lauda vai cobrar ao vivo.

**Spec:** `docs/specs/fase-6-falha-e-medicoes.md`.

**Etapas**

1. Criar a branch `test/fase-6-falha-medicoes`, iniciar o lab e rodar `make religar`.
2. Rodar o prompt abaixo e revisar como `teste_falha.sh` escolhe a instância e mede T0 e T1.
3. Rodar `scripts/medir_desempenho.sh` (1 e depois 2 instâncias, 3 execuções cada).
4. Se o pedido com 2 instâncias durar menos de 30 s, aumentar o trabalho real e medir de novo.
5. Rodar `scripts/teste_falha.sh` pelo menos 3 vezes, cada vez com um integrante diferente no comando.
6. Testar `kill -9` num processo trabalhador e o encerramento de uma instância da API.
7. Revisar `tabela_falhas.md` em equipe e conferir se os tempos fazem sentido.
8. `make pausar`, commit, pull request e merge.

Prompt para o Claude Code:

```
Leia docs/PLANO.md, seções 2 e 9, e docs/specs/fase-6-falha-e-medicoes.md. Fase 6.

1. scripts/teste_falha.sh:
   - envia um pedido de 2024 e espera cerca de 30% de progresso;
   - escolhe, pelo heartbeat, uma instância de trabalho com tarefa em andamento;
   - registra T0 e encerra a instância pela AWS CLI
     (terminate-instance-in-auto-scaling-group --no-should-decrement-desired-capacity);
   - acompanha até CONCLUIDO (T1) e imprime T1 − T0;
   - imprime quantas tarefas tiveram ApproximateReceiveCount > 1 e a prova de não
     duplicação: 144 itens em resultados, 144 códigos no pedido, DLQ vazia;
   - acrescenta uma linha em docs/medicoes/falha.csv.
2. scripts/medir_desempenho.sh: ASG de trabalhadores em 1 instância e depois em 2,
   3 execuções da carga mínima em cada; grava docs/medicoes/desempenho.csv (média, desvio,
   aceleração). Volta o ASG para 2 no fim.
3. Se com 2 instâncias o pedido levar menos de 30 s, aumente o trabalho real (DPI, camada
   de densidade ou focos de todos os satélites), nunca sleep, e registre em
   docs/decisoes.md.
4. Teste também: processo trabalhador morto com kill -9 e instância da API encerrada (o
   ALB deve tirá-la do target group). Meça e registre.
5. docs/medicoes/tabela_falhas.md: o que falha, o que o usuário percebe, o que a
   arquitetura faz com o pedido, tempo medido.
6. docs/aws/04-teste-de-falha-e-medicoes.md: roteiro passo a passo do teste ao vivo (o que
   deixar aberto no console antes, quais comandos, o que mostrar, como ler o resultado) e o
   que fazer se algo der errado na hora.
```

Critério de saída: pelo menos 3 execuções do teste de falha sem duplicação; tempos de 1 e 2 instâncias e tempo de recuperação registrados. O tempo de recuperação esperado é de até 30 s (visibility timeout) mais o tempo das tarefas que faltavam.

**Checklist da Fase 6**

- [ ] Pedido com 2 instâncias dura pelo menos 30 s, sem `sleep`
- [ ] `desempenho.csv` com média e desvio para 1 e 2 instâncias
- [ ] ASG dos trabalhadores volta para 2 ao fim da medição
- [ ] Teste de falha encerra a instância com o pedido em andamento
- [ ] Pedido concluído na outra instância, com 144 resultados e DLQ vazia
- [ ] T1 − T0 registrado em `falha.csv` em pelo menos 3 execuções
- [ ] Tarefas reprocessadas (`ApproximateReceiveCount` > 1) contadas
- [ ] `kill -9` e queda da API testados e medidos
- [ ] `tabela_falhas.md` completa
- [ ] Todos os integrantes já rodaram o teste de falha
- [ ] Guia `04-teste-de-falha-e-medicoes.md` escrito

**Mensagem de commit**

```
test(falha): automatiza teste de falha e medições com 1 e 2 instâncias
```

### Fase 7 — Custos, README e remoção

Objetivo: fechar o R7, o R8 e o README, e deixar a remoção total pronta para depois da apresentação.

**Spec:** `docs/specs/fase-7-custos-e-readme.md`.

**Etapas**

1. Criar a branch `docs/fase-7-custos-readme` e rodar o prompt abaixo.
2. Seguindo `docs/custos.md`, um integrante lança cada recurso na AWS Pricing Calculator (us-east-1), salva a estimativa e cola o link e os valores no arquivo.
3. Identificar o item mais caro e escolher em equipe as propostas de redução.
4. Um integrante que não escreveu o código segue o README do zero numa sessão nova e anota onde travou.
5. Rodar `verificar-segredos` no histórico inteiro do Git.
6. Percorrer o checklist da seção 9 e resolver as pendências.
7. Commit, pull request e merge.

Prompt para o Claude Code:

```
Fase 7.

Leia docs/specs/fase-7-custos-e-readme.md.

1. docs/custos.md: lista, recurso por recurso, do que os templates criam (EC2 por tipo e
   quantidade, volumes EBS, ALB, endereços IPv4 públicos, DynamoDB, SQS, S3, transferência
   de dados), com as premissas de uso mensal (24 × 7 e só horário de uso) e um passo a
   passo detalhado para lançar cada item na AWS Pricing Calculator em us-east-1 e salvar o
   link. Deixe campos para os valores e o link. Indique como achar o item mais caro e
   proponha 3 reduções (ex.: trabalhadores escalando a zero pela profundidade da fila,
   API + ALB trocados por API Gateway + Lambda, instâncias Graviton).
2. README.md final: pré-requisitos, como implantar (make implantar), como enviar um pedido de
   teste, como rodar o teste de falha, como pausar e religar, como remover tudo.
3. Revisão de segurança (R8): verificar-segredos no histórico inteiro do Git; porta 22 só
   do AdminCidr; acesso a dados só pelo papel da instância.
4. docs/aws/05-custos-e-remocao.md e docs/aws/README.md (índice dos guias e rotina de
   início e fim de sessão).
5. Percorra o checklist da seção 9 do plano e os critérios de aceitação de todas
   as specs e liste o que falta.
```

Critério de saída: link da calculadora salvo em `docs/custos.md`; README testado por um integrante que não escreveu o código; checklist sem pendências.

**Checklist da Fase 7**

- [ ] Todos os recursos dos templates listados em `docs/custos.md`
- [ ] Estimativa salva na Pricing Calculator com link no arquivo
- [ ] Total mensal, item mais caro e 3 propostas de redução registrados
- [ ] README cobre implantar, pedido de teste, teste de falha, pausar, religar e remover
- [ ] README testado por quem não escreveu o código
- [ ] Nenhuma credencial no histórico do Git
- [ ] `make remover-tudo` testado (e a stack recriada depois)
- [ ] Guias `05-custos-e-remocao.md` e `docs/aws/README.md` escritos
- [ ] Checklist da seção 9 sem pendências de código

**Mensagem de commit**

```
docs(custos): estima custo mensal e finaliza README e remoção
```

## 7. Fase 8 — Handoff para o documento de arquitetura

O Claude Code gera `docs/handoff/HANDOFF_DOCUMENTACAO.md`, um arquivo autocontido com todos os fatos do sistema. A equipe sobe esse arquivo neste projeto do Claude web para montar o documento em PDF de até 8 páginas, nas 9 seções da lauda.

**Spec:** `docs/specs/fase-8-handoff-documentacao.md`.

**Etapas**

1. Criar a branch `docs/fase-8-handoff-doc` e confirmar que `docs/decisoes.md`, os rodapés `IA:` dos commits, `docs/medicoes/` e `docs/custos.md` estão completos.
2. Tirar as capturas de tela que o documento vai usar (CloudFormation, ASG em 2 zonas, target group, tabelas, filas, bucket) numa sessão com a stack de pé.
3. Rodar o prompt abaixo e procurar `PENDENTE` no arquivo gerado; resolver cada um.
4. Conferir por amostragem 3 números e 3 referências de arquivo/linha contra o repositório.
5. Subir o handoff e as capturas neste projeto do Claude web e montar o documento como descrito abaixo.
6. Revisar o PDF final: até 8 páginas, 9 seções, tabelas coerentes com o código.
7. Commit do handoff e do PDF, pull request e merge.

Prompt para o Claude Code:

```
Fase 8. Leia docs/specs/fase-8-handoff-documentacao.md.
Gere docs/handoff/HANDOFF_DOCUMENTACAO.md, autocontido: o Claude web não verá o
repositório. Leia o código, infra/, scripts/, docs/decisoes.md, os rodapés IA: do git log,
docs/medicoes/, docs/custos.md e docs/specs/ e extraia os fatos. Não invente números: onde faltar
dado, escreva PENDENTE e diga como obtê-lo.

Estrutura obrigatória:
0. Instruções para o Claude web: documento de arquitetura em PDF, até 8 páginas, em
   português, nas seções 1 a 9 da lauda (copie o enunciado de cada seção); lembrar que as
   decisões e o texto final são da equipe, então o Claude web deve propor estrutura,
   tabelas e diagrama e revisar o texto que a equipe escrever.
1. Tema: o que o sistema faz, quem usa, requisito principal (carga, tempo, disponibilidade),
   carga mínima, fonte dos dados com as URLs.
2. Arquitetura: componentes, cada seta com o protocolo, a zona de cada instância e onde
   ficam os dados; o mesmo diagrama em Mermaid; padrão escolhido e o requisito que o
   justifica.
3. Tabela de serviços (serviço, o que faz, dados que possui, como é chamado, quantas cópias,
   em que zonas), preenchida a partir dos templates.
4. Tabela de comunicação: para cada chamada remota, prazo, tentativas, espera e proteção
   contra efeito duplicado, com arquivo e linha onde isso está no código.
5. Tabela de dados e consistência, coerente com o código (ConsistentRead, cache, leituras
   eventuais e por quanto tempo).
6. Tabela de falhas com os tempos medidos em docs/medicoes/.
7. Custos: valor por recurso, total, item mais caro, propostas de redução, link da
   calculadora.
8. Alternativas descartadas (pelo menos 2), com o motivo, a partir de docs/decisoes.md.
9. Uso de IA: ferramentas e em quais arquivos ou partes, a partir dos rodapés IA: dos commits (git log).
Anexos: tempos de 1 e 2 instâncias (R2), lista de capturas de tela a incluir com o que
cada uma prova, glossário curto.
```

Como usar no Claude web: suba o handoff no projeto e peça a estrutura do documento com as tabelas e o diagrama. Escrevam o texto de cada seção e usem o Claude web para revisar clareza, coerência com o código e o limite de 8 páginas. Declarem esse uso na seção 9.

**Checklist da Fase 8**

- [ ] Handoff sem `PENDENTE`
- [ ] As 9 seções da lauda cobertas no handoff
- [ ] Diagrama com protocolo em cada seta, zona de cada instância e onde ficam os dados
- [ ] Tabelas de serviços, comunicação, dados e falhas coerentes com o código
- [ ] Tempos de 1 e 2 instâncias e tempo de recuperação medidos incluídos
- [ ] Custo por recurso, total, item mais caro e link da calculadora
- [ ] Pelo menos 2 alternativas descartadas com motivo
- [ ] Seção 9 lista Claude Code e Claude web e em quais partes
- [ ] Texto final escrito pela equipe
- [ ] PDF com até 8 páginas

**Mensagem de commit**

```
docs(handoff): gera material e documento de arquitetura
```

## 8. Fase 9 — Handoff para os slides e a arguição

O Claude Code gera `docs/handoff/HANDOFF_SLIDES.md` com o roteiro dos 10 minutos na ordem da lauda, o que é ao vivo em cada parte e um banco de perguntas para a arguição. A equipe sobe esse arquivo no Claude web para montar os slides.

**Spec:** `docs/specs/fase-9-handoff-slides.md`.

**Etapas**

1. Criar a branch `docs/fase-9-handoff-slides` e rodar o prompt abaixo.
2. Dividir as 6 partes da apresentação entre os integrantes e preencher o campo "quem fala".
3. Subir o handoff no Claude web e montar os slides.
4. Cada integrante estuda o banco de perguntas, principalmente as partes que não vai apresentar.
5. Ensaiar duas vezes com cronômetro numa sessão real, com `make implantar` e teste de falha ao vivo.
6. Fazer uma arguição simulada: um integrante pergunta, outro responde sem consultar.
7. Commit, pull request e merge. Depois da apresentação, rodar `make remover-tudo`.

Prompt para o Claude Code:

```
Fase 9. Leia docs/specs/fase-9-handoff-slides.md.
Gere docs/handoff/HANDOFF_SLIDES.md, autocontido, para o Claude web montar os
slides da apresentação de 10 minutos. Use só fatos do repositório e de docs/medicoes/.

1. Roteiro na ordem e no tempo da lauda: Implantação 1 min, Arquitetura 2 min,
   Comunicação 2 min, Dados 1,5 min, Falha 2,5 min, Custo 1 min (total 10 min).
   Para cada parte: o que precisa aparecer na tela (copie da lauda); slides sugeridos com
   título e conteúdo; o que é ao vivo (terminal ou console) e o comando exato com a saída
   esperada; pontos-chave da fala; campo "quem fala" para dividir a fala entre os
   integrantes.
2. Material real para os slides: diagrama em Mermaid, tempos de 1 e 2 instâncias, tempo
   de recuperação, custo total e item mais caro.
3. Checklist da demonstração: rodar make implantar antes e mostrar a aba Events do
   CloudFormation com o horário; abas do console abertas (CloudFormation, EC2/ASG, target
   group, SQS, DynamoDB, S3); terminais prontos; ordem dos comandos; o que fazer se algo
   travar SEM trocar por gravação (demonstração gravada vale metade).
4. Banco de pelo menos 25 perguntas prováveis da arguição, cobrindo código e
   infraestrutura, cada uma com resposta curta e arquivo/linha de referência, para cada
   integrante estudar também o que não apresentou.
```

Ensaiem a apresentação inteira com cronômetro pelo menos duas vezes numa sessão real do Learner Lab: estourar o tempo em mais de 2 minutos zera o item de tempo e divisão da fala.

**Checklist da Fase 9**

- [ ] Roteiro na ordem da lauda, somando 10 minutos
- [ ] Fala dividida entre todos os integrantes
- [ ] Comandos da demonstração testados e na ordem certa
- [ ] Abas do console listadas e abertas antes de começar
- [ ] Plano para imprevistos que não depende de gravação
- [ ] Banco com pelo menos 25 perguntas e respostas com arquivo/linha
- [ ] Dois ensaios completos dentro de 12 minutos
- [ ] Arguição simulada feita com todos
- [ ] Link do repositório e PDF enviados no Classroom

**Mensagem de commit**

```
docs(handoff): gera roteiro dos slides e banco de perguntas da arguição
```

## 9. Checklist final

Marquem cada item só quando houver prova no repositório ou na demonstração.

**Requisitos da lauda**

- [ ] **R1** — Entrada e processamento em instâncias diferentes, falando por REST (cliente → API) e SQS; cada um dono das suas tabelas; nenhum serviço é só repasse.
- [ ] **R2** — Processos paralelos em cada instância; tempo da carga mínima com 1 e com 2 instâncias em `docs/medicoes/desempenho.csv`.
- [ ] **R3** — Prazo, tentativas e espera crescente em toda chamada remota (`comum/aws.py`, cliente); `Idempotency-Key` no POST; escritas condicionais no processamento.
- [ ] **R4** — DynamoDB, S3 e SQS; tabela de dados e consistência completa; situação do pedido lida com `ConsistentRead=True`.
- [ ] **R5** — 2 trabalhadores em us-east-1a e us-east-1b consumindo a mesma fila; ALB com health check na API; teste de falha com pedido em andamento, sem perda nem duplicação, tempo medido.
- [ ] **R6** — `make implantar` cria tudo do zero e `make remover-tudo` apaga tudo.
- [ ] **R7** — Estimativa na Pricing Calculator, recurso por recurso, com link salvo.
- [ ] **R8** — Nenhuma credencial no histórico do Git; acesso pelo `LabInstanceProfile`; porta 22 só do IP da equipe. Sem RDS não há porta de banco: o acesso ao DynamoDB e ao S3 é por chamada assinada com o papel da instância. Expliquem isso na arguição.

**Situações que reduzem a nota**

- [ ] Demonstração ao vivo, não gravada (gravada vale metade em comunicação, dados e falhas).
- [ ] Serviços em processos e instâncias diferentes, sem comunicação por arquivo local (senão, zero em comunicação).
- [ ] Instância encerrada com o pedido em andamento, não aplicação parada antes do pedido (senão, zero na parte de falhas da apresentação).
- [ ] Nenhum recurso criado à mão no console (senão, zero no item de implantação).
- [ ] Nenhuma credencial no código ou no repositório (senão, −0,3 na nota da equipe).
- [ ] Apresentação em até 12 minutos, com a fala dividida (estourar mais de 2 minutos zera o item).

**Entrega e encerramento**

- [ ] Link do repositório e PDF enviados no Google Classroom antes do encontro.
- [ ] Cada integrante consegue explicar qualquer arquivo do repositório.
- [ ] Todos os critérios de aceitação das specs em `docs/specs/` com prova registrada (saída de teste, comando ou arquivo em `docs/medicoes/`).
- [ ] Depois da apresentação, `make remover-tudo` e conferência no console de que não sobrou ALB, instância, volume ou bucket.

## Fontes

- Lauda do projeto — Sistemas Distribuídos e Paralelos 2026.2, Prof. Fábio Araújo (arquivo deste projeto)
- [Servidor de arquivos de focos do INPE](https://dataserver-coids.inpe.br/queimadas/queimadas/focos/csv/) e as pastas [anual](https://dataserver-coids.inpe.br/queimadas/queimadas/focos/csv/anual/), [Pará](https://dataserver-coids.inpe.br/queimadas/queimadas/focos/csv/anual/EstadosBr_sat_ref/PA/), [Brasil, satélite de referência](https://dataserver-coids.inpe.br/queimadas/queimadas/focos/csv/anual/Brasil_sat_ref/), [Brasil, todos os satélites](https://dataserver-coids.inpe.br/queimadas/queimadas/focos/csv/anual/Brasil_todos_sats/) e [mensal](https://dataserver-coids.inpe.br/queimadas/queimadas/focos/csv/mensal/Brasil/)
- [O banco de dados de queimadas do INPE (Biodiversidade Brasileira, 2019)](https://doaj.org/article/82e33efe1c8345868296eb745ebc489d)
- [Sistema de Dados Abertos do Programa Queimadas (Biodiversidade Brasileira, 2019)](https://doaj.org/article/e77b057fd53342019e804075209175ca)
- [terrabrasilis/general-fires-data-task](https://github.com/terrabrasilis/general-fires-data-task)
- [Infoqueima março/2022](https://dataserver-coids.inpe.br/queimadas/queimadas/Infoqueima/2022/2022_03_infoqueima.pdf)
- [Descrição das colunas do arquivo anual (issue de terceiros)](https://github.com/MahdaviZeinab/Data-engineering-project/issues/40)
- [API de malhas do IBGE, v3](https://servicodados.ibge.gov.br/api/docs/malhas?versao=3) e [API de localidades](https://servicodados.ibge.gov.br/api/docs/localidades)
- [Pará em Números 2025 (FAPESPA)](https://www.fapespa.pa.gov.br/wp-content/uploads/2025/12/1.-Para-em-Numeros-2025.pdf)
- [AWS Academy Learner Lab — Foundation Services (restrições)](https://cyberlab.pacific.edu/courses/comp175/resources/aws-academy/AWS_Academy_Learner_Lab-Foundational_Services.pdf)
- [Tutorial do Learner Lab (sessão de 4 h, créditos, limite de instâncias)](https://www.csd.uoc.gr/~hy559/fall23/CS559-AWS_Tutorial.pdf)
