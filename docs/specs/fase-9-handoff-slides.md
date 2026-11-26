# Spec — Fase 9: handoff para os slides e a arguição

> Depende de: Fase 8 · Plano: `docs/PLANO.md`, seção 8 · Lauda: seções 6 e 7

## 1. Objetivo

Gerar `docs/handoff/HANDOFF_SLIDES.md` com o roteiro dos 10 minutos na ordem da lauda, a demonstração ao vivo passo a passo e um banco de perguntas para a arguição.

## 2. Escopo

- **Dentro:** roteiro, material real para os slides, checklist da demonstração, banco de perguntas, ensaios.
- **Fora:** os slides em si (feitos no Claude web, com a equipe).

## 3. Requisitos funcionais

- **RF-9.1** Roteiro com as 6 partes da lauda na ordem e no tempo de referência: Implantação 1 min, Arquitetura 2 min, Comunicação 2 min, Dados 1,5 min, Falha 2,5 min, Custo 1 min (total 10 min). Para cada parte: o que a lauda exige na tela, slides sugeridos, o que é ao vivo com o comando exato e a saída esperada, pontos da fala e campo "quem fala".
- **RF-9.2** A parte de Comunicação mostra uma requisição atravessando os serviços e a **mesma** requisição repetida sem efeito duplicado (`--repetir 3` ou clique duplo no front-end, com o console do DynamoDB aberto).
- **RF-9.3** A parte de Dados mostra no console a tabela e o bucket e explica a cópia em várias zonas e o modelo de cada dado (C-9).
- **RF-9.4** A parte de Falha usa `scripts/teste_falha.sh` com o pedido em andamento e mostra o tempo de recuperação.
- **RF-9.5** Banco com pelo menos 25 perguntas prováveis, cada uma com resposta curta e referência de arquivo e linha, cobrindo código e infraestrutura, inclusive as ordens de RF-4.3 e RF-4.8, o GIL, a regra de borda e o CORS do bucket.

## 4. Requisitos não funcionais

- **RNF-9.1** Nenhum trecho da demonstração depende de gravação ou de captura de tela (gravação vale metade).
- **RNF-9.2** Dois ensaios completos com cronômetro numa sessão real, cada um dentro de 12 minutos.

## 5. Artefatos

`docs/handoff/HANDOFF_SLIDES.md`, registro dos ensaios (data e duração) no próprio handoff.

## 6. Critérios de aceitação

| ID | Critério | Como verificar |
| --- | --- | --- |
| CA-9.1 | Roteiro na ordem da lauda somando 10 minutos | Soma dos tempos |
| CA-9.2 | Todos os integrantes com parte de fala | Campo "quem fala" |
| CA-9.3 | Comandos da demonstração testados na ordem do roteiro | Ensaio |
| CA-9.4 | Plano para imprevistos sem gravação | Handoff |
| CA-9.5 | Pelo menos 25 perguntas com referência | Contagem |
| CA-9.6 | Dois ensaios dentro de 12 minutos e uma arguição simulada com todos | Registro |

## 7. Testes exigidos

Os ensaios.

## 8. Rastreabilidade

Seção 6 da lauda (apresentação) e seção 7 (critérios na apresentação e arguição individual).

## 9. Pontos em aberto

- Nenhum.
