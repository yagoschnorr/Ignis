# Spec — Fase 0: ambiente, repositório e acesso ao Learner Lab

> Depende de: nada · Plano: `docs/PLANO.md`, Fase 0 · Contratos: C-7, C-8

## 1. Objetivo

Repositório com a estrutura da seção 5 do plano, regras do Claude Code em `CLAUDE.md`, configuração por variável de ambiente, clientes boto3 com prazo e tentativas, proteção contra credenciais versionadas e um guia que leva qualquer integrante até o `aws sts get-caller-identity`.

## 2. Escopo

- **Dentro:** estrutura de pastas, `CLAUDE.md`, `Makefile`, `requirements.txt` por serviço, `comum/config.py`, `comum/aws.py`, `comum/ids.py`, `.gitignore`, verificação de segredos, guia `docs/aws/00-learner-lab-e-cli.md`, README inicial, `docs/decisoes.md` e `docs/uso-de-ia.md` vazios com cabeçalho.
- **Fora:** qualquer recurso na AWS; código de serviço.

## 3. Requisitos funcionais

- **RF-0.1** A árvore segue a seção 5 do plano, com `docs/specs/` (esta pasta) e `docs/design/` (resultado do Claude Design, copiado pelo integrante).
- **RF-0.2** `CLAUDE.md` contém, no mínimo: idioma português; código simples e explicável; nenhuma credencial; região `us-east-1` e acesso só pelo `LabInstanceProfile`; nenhum recurso fora de `infra/` e `scripts/`; toda chamada remota com prazo e tentativas; ler `docs/specs/README.md`, `docs/specs/00-contratos.md` e a spec da fase antes de escrever código; mudar contrato só junto com a spec; em conflito entre spec e plano, parar e perguntar; atualizar `docs/decisoes.md` e `docs/uso-de-ia.md` no fim da fase; **proibição de comandos Git que alterem o repositório e de qualquer uso de `gh` ou da API do GitHub**, com entrega dos comandos e da mensagem de commit ao integrante.
- **RF-0.3** `comum/config.py` expõe um objeto de configuração imutável lido só de variáveis de ambiente (C-7), com padrões de desenvolvimento e erro claro quando falta uma variável obrigatória fora do modo local.
- **RF-0.4** `comum/aws.py` expõe `cliente(nome_servico)` e `recurso(nome_servico)` que criam clientes boto3 com `botocore.config.Config(connect_timeout, read_timeout, retries={"mode": "standard", "total_max_attempts": 4})` usando C-8 (`total_max_attempts` conta todas as chamadas, incluindo a primeira; decisão D-0.6). Há uma variante para `ReceiveMessage` com leitura de 25 s. Os clientes são criados por processo, nunca no módulo na importação.
- **RF-0.5** `scripts/verificar_segredos.sh` sai com código diferente de zero se encontrar, nos arquivos versionados ou no índice, `AKIA[0-9A-Z]{16}`, `ASIA[0-9A-Z]{16}`, `aws_secret_access_key`, `aws_session_token` ou arquivo `*.pem`. Aceita `--historico` para varrer todo o histórico (usado na Fase 7).
- **RF-0.6** `Makefile` com `venv`, `test` e `verificar-segredos` funcionando; demais alvos (`implantar`, `religar`, `pausar`, `remover-tudo`) presentes como TODO que falham com mensagem.
- **RF-0.7** `comum/ids.py` com `NAMESPACE_PEDIDOS` (UUID fixo) e `pedido_id_de(chave)`.

## 4. Requisitos não funcionais

- **RNF-0.1** Código roda em Python 3.11 e 3.12 (o 3.11 é o plano B se a AMI do Ubuntu for recusada).
- **RNF-0.2** Versões fixas (`==`) em todos os `requirements.txt`.
- **RNF-0.3** O guia é seguível por um iniciante sem ajuda: cada passo diz onde clicar, o comando e a saída esperada.

## 5. Artefatos

`CLAUDE.md`, `README.md`, `Makefile`, `pyproject.toml`, `.gitignore`, `comum/{__init__,config,aws,ids}.py`, `*/requirements.txt`, `scripts/verificar_segredos.sh`, `docs/aws/00-learner-lab-e-cli.md`, `docs/decisoes.md`, `docs/uso-de-ia.md`, `tests/test_comum.py`.

## 6. Critérios de aceitação

| ID | Critério | Como verificar |
| --- | --- | --- |
| CA-0.1 | `make test` passa num clone limpo | Saída do terminal |
| CA-0.2 | `comum/aws.py` aplica os prazos e o modo `standard` | Teste que inspeciona `cliente._client_config` |
| CA-0.3 | `pedido_id_de("abc")` é igual em duas execuções e diferente para `"abd"` | Teste |
| CA-0.4 | Um arquivo com `ASIA` + 16 caracteres no índice faz `verificar_segredos.sh` falhar e o hook de pre-commit bloquear o commit | Teste manual da etapa 7 do plano |
| CA-0.5 | `.gitignore` cobre `.venv/`, `dados/`, `*.pem`, `.env*`, `*.zip`, `frontend/node_modules/`, `frontend/dist/` | Leitura do arquivo |
| CA-0.6 | `CLAUDE.md` contém todas as regras de RF-0.2 | Revisão no pull request |
| CA-0.7 | Todos os integrantes executaram `aws sts get-caller-identity` seguindo o guia | Cada um registra no pull request |

## 7. Testes exigidos

`tests/test_comum.py`: configuração com e sem variáveis; prazos dos clientes; `pedido_id_de`.

## 8. Rastreabilidade

R3 (prazos centralizados em `comum/aws.py`), R6 (nada fora dos scripts), R8 (verificação de segredos, papel da instância).

## 9. Pontos em aberto

- Nenhum. A escolha de Python 3.12 com compatibilidade 3.11 vem do plano (seção 5).
