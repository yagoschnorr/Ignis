# Spec — Fase 8: handoff para o documento de arquitetura

> Depende de: Fase 7 · Plano: `docs/PLANO.md`, seção 7 · Lauda: seção 5 (as 9 seções do documento) e seção 8 (uso de IA)

## 1. Objetivo

Gerar `docs/handoff/HANDOFF_DOCUMENTACAO.md`, autocontido, com todos os fatos de que o Claude web precisa para ajudar a equipe a montar o PDF de até 8 páginas, sem ver o repositório.

## 2. Escopo

- **Dentro:** o handoff, a lista de capturas de tela, o PDF final versionado.
- **Fora:** escrever o texto final do documento: ele é da equipe (lauda, seção 8).

## 3. Requisitos funcionais

- **RF-8.1** Estrutura do handoff: 0 instruções para o Claude web; 1 a 9 na ordem das seções da lauda; anexos com tempos de 1 e 2 instâncias, lista de capturas de tela e glossário. O conteúdo de cada seção segue o prompt da Fase 8 do plano.
- **RF-8.2** Cada fato do handoff aponta a origem: arquivo e linha do código, arquivo de `docs/medicoes/`, `docs/decisoes.md` ou spec.
- **RF-8.3** O diagrama em Mermaid mostra os serviços, o protocolo de cada seta (HTTP, SQS, API do DynamoDB, API do S3), a zona de cada instância e onde ficam os dados.
- **RF-8.4** A tabela de dados e consistência é gerada a partir de C-9 e conferida contra o código (`ConsistentRead`, cache de 60 s, leitura eventual com o atraso medido).
- **RF-8.5** Dado que falta vira `PENDENTE` com a forma de obtê-lo; nenhum número é inventado.

## 4. Requisitos não funcionais

- **RNF-8.1** O PDF final tem até 8 páginas e as 9 seções da lauda.
- **RNF-8.2** A seção 9 cita Claude Code, Claude web e Claude Design e em quais partes, a partir dos rodapés `IA:` das mensagens de commit (`git log`).

## 5. Artefatos

`docs/handoff/HANDOFF_DOCUMENTACAO.md`, `docs/handoff/capturas/*.png`, `docs/arquitetura.pdf`.

## 6. Critérios de aceitação

| ID | Critério | Como verificar |
| --- | --- | --- |
| CA-8.1 | Nenhum `PENDENTE` no handoff final | `grep -c PENDENTE` = 0 |
| CA-8.2 | 3 números e 3 referências de arquivo/linha conferidos por amostragem | Comentário no pull request |
| CA-8.3 | Diagrama com protocolo em cada seta, zonas e dados | Revisão |
| CA-8.4 | Tabelas de serviços, comunicação, dados e falhas coerentes com o código e com C-8 e C-9 | Revisão cruzada |
| CA-8.5 | Pelo menos 2 alternativas descartadas com motivo | Seção 8 |
| CA-8.6 | PDF com até 8 páginas, texto escrito pela equipe | PDF |

## 7. Testes exigidos

Nenhum.

## 8. Rastreabilidade

Seção 5 da lauda (documento) e critérios do "documento e código" da seção 7.

## 9. Pontos em aberto

- Nenhum.
