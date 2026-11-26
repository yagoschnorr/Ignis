# Spec — Fase 7: custos, README e remoção

> Depende de: Fase 6 · Plano: `docs/PLANO.md`, Fase 7 · Lauda: R6, R7, R8 e seção 5

## 1. Objetivo

Fechar R7 e R8, deixar o README seguível por quem não escreveu o código e garantir que a remoção total funciona.

## 2. Escopo

- **Dentro:** `docs/custos.md`, README final, revisão de segurança, `make remover-tudo`, índice dos guias da AWS.
- **Fora:** documento de arquitetura (Fase 8).

## 3. Requisitos funcionais

- **RF-7.1** `docs/custos.md` lista cada recurso que os templates criam, com quantidade e premissa de uso: EC2 por tipo, volumes EBS, ALB (horas e LCU), IPv4 públicos, DynamoDB (leituras, escritas, armazenamento), SQS (requisições), S3 (armazenamento, requisições, transferência), CloudWatch Logs se usado e créditos de CPU se `unlimited`. Duas premissas: 24 × 7 e só horas de uso. Passo a passo para lançar cada item na AWS Pricing Calculator em `us-east-1` e salvar o link.
- **RF-7.2** O arquivo registra o total mensal, o item mais caro e pelo menos 3 propostas de redução com o efeito estimado de cada uma.
- **RF-7.3** Revisão de segurança: `scripts/verificar_segredos.sh --historico` sem achados; porta 22 só do `AdminCidr`; nenhum serviço com chave de acesso; explicação de por que não há "porta de banco" (DynamoDB e S3 por chamada assinada com o papel da instância).
- **RF-7.4** README final: pré-requisitos, `make implantar`, enviar um pedido de teste (CLI e navegador), rodar o teste de falha, `pausar`, `religar`, `remover-tudo`, onde estão as specs, os guias e as medições.
- **RF-7.5** `docs/aws/05-custos-e-remocao.md` e `docs/aws/README.md` (índice dos guias e rotina de início e fim de sessão).

## 4. Requisitos não funcionais

- **RNF-7.1** Valores só da calculadora, nunca estimados de cabeça; campo vazio marcado `PENDENTE`.
- **RNF-7.2** O README é testado do zero por um integrante que não escreveu o código, numa sessão nova.

## 5. Artefatos

`docs/custos.md`, `README.md`, `docs/aws/05-custos-e-remocao.md`, `docs/aws/README.md`, registro da revisão de segurança em `docs/decisoes.md`.

## 6. Critérios de aceitação

| ID | Critério | Como verificar |
| --- | --- | --- |
| CA-7.1 | Todos os recursos de `dados.yaml` e `app.yaml` aparecem em `custos.md` | Comparação recurso a recurso |
| CA-7.2 | Link da estimativa salva, total, item mais caro e 3 reduções | Arquivo |
| CA-7.3 | Nenhuma credencial em todo o histórico do Git | Saída de `verificar_segredos.sh --historico` |
| CA-7.4 | `make remover-tudo` apaga tudo e `make implantar` recria | Console sem ALB, instância, volume ou bucket + Events |
| CA-7.5 | README seguido sem ajuda por quem não escreveu o código | Anotações do integrante no pull request |
| CA-7.6 | Checklist da seção 9 do plano sem pendência de código | Revisão |

## 7. Testes exigidos

Nenhum teste novo de código; `make test` continua passando.

## 8. Rastreabilidade

R6 (remoção e recriação), R7 (estimativa recurso por recurso), R8 (segurança), entrega (README da seção 5 da lauda).

## 9. Pontos em aberto

- As propostas de redução são escolha da equipe; o plano sugere três como ponto de partida.
