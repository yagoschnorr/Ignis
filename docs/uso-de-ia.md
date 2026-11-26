# Uso de IA no projeto

Registro do que foi gerado ou revisado com IA, por fase e por arquivo. Alimenta a seção 9 do documento de arquitetura. A lauda (seção 8) permite IA no código e nos scripts, desde que declarada; as decisões de arquitetura e o texto do documento são da equipe.

Ferramenta: **Claude Code** (modelo Claude Opus 5.5), rodando na raiz do repositório, com as regras de `CLAUDE.md`. O Claude Code não executa comandos Git que alteram o repositório nem usa o GitHub: commits, pushes e pull requests são feitos por integrantes.

Legenda da coluna "Revisão": **pendente** (ainda não lido pela equipe) · **revisado por <nome>** (lido, entendido e aceito, com ou sem ajustes).

---

## Fase 0 — Ambiente e repositório

Prompt usado: o bloco "Prompt para o Claude Code" da Fase 0 em `docs/PLANO.md`.

| Arquivo | O que a IA fez | Revisão |
| --- | --- | --- |
| `CLAUDE.md` | Escreveu as regras a partir da lista do prompt e da RF-0.2 | pendente |
| `README.md` | Escreveu o objetivo, a estrutura e a preparação do ambiente | pendente |
| `Makefile` | Escreveu os alvos `venv`, `test`, `verificar-segredos` e os TODO | pendente |
| `pyproject.toml` | Configuração mínima do pytest | pendente |
| `.gitignore` | Escreveu a lista do prompt e da CA-0.5 | pendente |
| `requirements-dev.txt`, `*/requirements.txt` | Escolheu as versões e conferiu que existem wheels para 3.11 e 3.12 | pendente |
| `comum/config.py` | Escreveu a leitura das variáveis do C-7 e a variável `AMBIENTE` (D-0.2) | pendente |
| `comum/aws.py` | Escreveu os clientes boto3 com prazos e tentativas (D-0.5, D-0.6) | pendente |
| `comum/ids.py` | Escreveu `pedido_id_de` e gerou o UUID de `NAMESPACE_PEDIDOS` | pendente |
| `tests/test_comum.py` | Escreveu os testes da configuração, dos clientes e dos ids | pendente |
| `scripts/verificar_segredos.sh` | Escreveu o script e o comando do hook (D-0.9) | pendente |
| `docs/aws/00-learner-lab-e-cli.md` | Escreveu o guia para iniciantes | pendente: cada integrante segue o guia e corrige o que não bater com a tela real do Learner Lab |
| `docs/specs/00-contratos.md` | Acrescentou `AMBIENTE` ao C-7 e trocou `max_attempts` por `total_max_attempts` no C-8 e no C-7 (D-0.2, D-0.6) | mudanças confirmadas pela equipe; texto pendente de revisão |
| `docs/specs/fase-0-ambiente.md` | RF-0.4 com `total_max_attempts` (D-0.6) | decisão confirmada pela equipe; texto pendente de revisão |
| `docs/specs/fase-5-infra-aplicacao.md` | RF-5.3: o user data grava `AMBIENTE=aws` (D-0.2) | decisão confirmada pela equipe; texto pendente de revisão |
| `docs/decisoes.md`, `docs/uso-de-ia.md` | Criou os arquivos e registrou as decisões da fase | pendente |
| Pastas vazias (`.gitkeep`) | Criou a árvore da seção 5 do plano | pendente |

O que a IA **encontrou** e a equipe **decidiu**: a diferença entre `max_attempts` e `total_max_attempts` no botocore (D-0.6, opção b) e a variável `AMBIENTE` (D-0.2).

O que **não** foi feito com IA nesta fase: criar o repositório no GitHub, os commits e o pull request, e seguir o guia do Learner Lab (cada integrante).
