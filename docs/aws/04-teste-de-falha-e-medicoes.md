# Guia 04 — Teste de falha ao vivo e medições (Fase 6)

Este guia tem duas partes.
- **Medições:** feitas numa sessão de trabalho, antes da apresentação. Geram os CSV de `docs/medicoes/`.
- **Roteiro do teste ao vivo:** o que fazer na apresentação, na ordem, e o que fazer se algo travar.

**O teste é ao vivo, nunca gravado.** Gravado vale metade em comunicação, dados e falhas. E a instância é encerrada **com o pedido em andamento**, nunca antes: senão a parte de falhas zera.

**Tempo:**
- medições completas: cerca de 1 h 30 min numa sessão;
- teste ao vivo: cerca de 3 min.

**Custo:** o da stack de aplicação por hora (valor da calculadora em `docs/custos.md`), mais o excedente do modo `unlimited` (D-6.1). Termine a sessão com `make pausar`.

> Nada aqui cria recurso à mão. Os scripts só enviam pedidos, encerram instâncias que o Auto Scaling já gerencia e mudam a capacidade do ASG de trabalhadores, que eles mesmos devolvem para 2.

**Antes de começar:**

- [ ] Learner Lab ligado e credenciais desta sessão em `~/.aws/credentials` (guia 00).
- [ ] Nenhum serviço local ligado (`make api`, `make eventos`, `make trabalhador`). Senão, o seu computador também pega tarefas da fila e o teste deixa de provar o EC2.
- [ ] `make religar`. Desde a Fase 6, ele já sobe as T3 em modo `unlimited`, porque é o padrão do Makefile (D-6.1).
- [ ] `make status`: 4 instâncias (uma API e um trabalhador por zona), 2 alvos `healthy`, filas zeradas e 2 heartbeats `VIVA`.

---

## Parte 1 — Medições (antes da apresentação)

Rode na ordem abaixo, numa mesma sessão. Os scripts acrescentam linhas nos CSV de `docs/medicoes/`: rodar de novo **não apaga** o que já existe.

### 1. Desempenho com 1 e 2 instâncias (R2, CA-6.1, CA-6.2)

```bash
make medir-desempenho                                        # carga mínima: 2024
INICIO=2020-01-01 FIM=2024-12-31 make medir-desempenho       # período da demonstração
```

Cada série:
1. Põe o ASG de trabalhadores em 1 instância e espera sobrar 1 heartbeat vivo.
2. Registra os créditos de CPU (`creditos.csv`, CA-6.6).
3. Roda 1 pedido de aquecimento, que não conta, e mais 3 pedidos medidos.
4. Faz o mesmo com 2 instâncias. A instância nova leva de 3 a 5 min para instalar.

No fim:
- imprime a média, o desvio-padrão e a aceleração, e grava `desempenho.csv` e `desempenho.md`;
- **volta o ASG para 2 em qualquer saída**, mesmo com erro ou Ctrl+C (CA-6.5). Confira com `make status`.

Cada série leva de 20 a 40 minutos.

**Como ler:**
- **Aceleração:** média com 1 ÷ média com 2. Perto de 2 é o ideal. Fica abaixo de 2 por causa da consolidação, que roda num processo só, e das tarefas grandes (São Félix do Xingu), que seguram o fim do pedido.
- **Período da demonstração:** a média com 2 instâncias precisa passar de **30 s** (CA-6.1). Se não passar, aumente o período (por exemplo, 2018–2024) e meça de novo. Registre o período escolhido na D-6.2.

### 2. Teste de falha, 3 vezes, com integrantes diferentes (CA-6.3, CA-6.4, RNF-6.2)

```bash
OPERADOR=<nome> make teste-falha
make status          # antes do próximo: a substituta precisa estar VIVA (3 a 5 min)
```

Cada execução acrescenta uma linha em `falha.csv`. O roteiro de cada passo e a leitura da saída estão na [Parte 2](#parte-2--roteiro-do-teste-ao-vivo).

### 3. Outras falhas (CA-6.7)

```bash
make outras-falhas MODO=processo     # kill -9 num consumidor com tarefa do pedido
make outras-falhas MODO=sigterm      # systemctl stop queimadas-worker (e liga de novo no fim)
make outras-falhas MODO=api          # encerra uma instância da API pelo EC2
make status                          # depois do modo api, espere a API substituta (3 a 5 min)
```

O `kill -9` e o `systemctl` rodam dentro da instância pelo **SSM Run Command**, o mesmo agente do Session Manager. Se o Learner Lab recusar, veja [Se o SSM Run Command falhar](#se-o-ssm-run-command-falhar).

O que esperar de cada modo:

| Modo | `reprocessadas` esperado | Medida extra em `detalhe` | Por quê |
| --- | --- | --- | --- |
| `processo` | 1 | — | A mensagem da tarefa morta volta quando a visibilidade vence (até 30 s) |
| `sigterm` | 0 | `parada_s` | O consumidor termina a tarefa atual antes de sair |
| `api` | 0 | `alvo_fora_s` e `falhas_sem_repeticao` | Mostra quanto tempo o ALB levou para tirar o alvo |

### 4. Atraso do histórico (CA-6.8)

```bash
make medir-historico
```

Envia 10 pedidos de um dia (2024-08-15) e mede quanto tempo cada um leva para aparecer em `GET /relatorios`, que usa leitura eventual. O resultado vai para `historico.csv`.

Se a coluna `consultas` for 1, o pedido apareceu já na primeira consulta. Nesse caso, o atraso real é menor que o tempo de uma consulta (cerca de 0,3 s).

### 5. Preencher a tabela de falhas

Com os CSV prontos, preencha as médias em `docs/medicoes/tabela_falhas.md` e confira se o `T1 − T0` bate com a estimativa da seção "Como ler o tempo de recuperação".

---

## Parte 2 — Roteiro do teste ao vivo

### 15 minutos antes

1. **Start Lab**, credenciais novas, `make religar` (5 a 10 min). Não deixe para a hora: o religar demora.
2. `make status`: tudo `healthy` e 2 heartbeats `VIVA`, um em cada zona.
3. Um pedido de aquecimento, que também testa o caminho todo:

   ```bash
   set -a; source .env.local; set +a
   .venv/bin/python -m cliente.queimadas_cli enviar --inicio 2024-01-01 --fim 2024-12-31
   ```

### O que deixar aberto antes (abas e terminais)

| Onde | O que mostrar | Como abrir |
| --- | --- | --- |
| **Terminal 1** | Situação ao vivo | `watch -n 5 bash scripts/status.sh` |
| **Terminal 2** | O teste | `make teste-falha`, digitado mas sem apertar Enter |
| **Navegador, aba 1** | Front-end | A `QUEIMADAS_URL` (`grep QUEIMADAS_URL .env.local`) |
| **Console, aba 2** | Instâncias | **EC2 → Instâncias**, com filtro `projeto = queimadas` e as colunas **Zona de disponibilidade** e **Estado da instância** |
| **Console, aba 3** | Auto Scaling | **EC2 → Grupos do Auto Scaling → `queimadas-trabalhadores` → aba Atividade**. É onde aparece "Terminating" e depois "Launching" da substituta |
| **Console, aba 4** | Fila | **SQS → `queimadas-tarefas` → Monitoramento**, ou só "Mensagens disponíveis / em andamento" |

Abra o console **pelo link AWS do Learner Lab desta sessão**. Uma aba de sessão antiga dá `voc-cancel-cred`.

### O roteiro, comando a comando

| Momento | O que fazer | O que falar | O que aparece |
| --- | --- | --- | --- |
| 1 | Mostrar o terminal 1 | "Duas instâncias de trabalho, uma em cada zona, consumindo a mesma fila. Cada uma manda um heartbeat a cada 10 s." | 2 trabalhadores `VIVA`, 1a e 1b |
| 2 | Enter no terminal 2 | "Vou mandar um pedido de 5 anos do Pará: 144 tarefas, uma por município." | `pedido_id` e o link do front |
| 3 | Abrir o link do front | "Aqui o pedido andando, com o município que cada zona concluiu por último." | Barra de progresso e as duas zonas |
| 4 | Esperar 30% (o script espera sozinho) | "Com o pedido em andamento, o script escolhe pelo heartbeat a instância que está com mais tarefas deste pedido." | `== 3. Instância escolhida ==` |
| 5 | O script encerra (T0) | "T0: agora a instância está sendo encerrada pela AWS, no meio do pedido." | `T0 = …: instância … encerrada` |
| 6 | Console, aba 2 e aba 3 | "A instância está em *shutting-down*. O Auto Scaling já está criando outra." | Estado `Desligando` e atividade "Terminating" |
| 7 | Front e terminal 1 | "A zona dela parou e aparece *Sem resposta*. A outra zona continua; as tarefas que estavam com a instância voltam para a fila em até 30 s." | A zona fica "Sem resposta" e o heartbeat dela, `parada` |
| 8 | O pedido conclui (T1) | "Concluído. T1 − T0 = X s." | `T1 − T0 = … s` |
| 9 | A prova | "144 resultados, 144 municípios no pedido, DLQ vazia. N tarefas foram recebidas duas vezes, e mesmo assim cada município tem um resultado só, porque a gravação é condicional." | `RESULTADO: nada perdido, nada duplicado.` |

### Como ler a saída do teste

```
== 3. Instância escolhida ==
  i-0abc… em us-east-1a, com 2 tarefa(s) deste pedido em andamento   ← quem vai cair
  progresso do pedido: 51 de 144                                     ← em andamento (RNF-6.1)
== 4. T0 = 2026-11-29T15:21:37.190Z: instância i-0abc… encerrada
== 5. T1 = 2026-11-29T15:22:59.230Z: pedido CONCLUIDO ==
  T1 − T0 = 82.0 s                                                   ← tempo de recuperação
== Prova de não perda e não duplicação ==
  itens em resultados:            144 de 144
  códigos em municipios_concluidos: 144 de 144
  mensagens nas DLQs:              0
  tarefas recebidas mais de 1 vez: 0                ← a instância terminou as dela ao desligar
  municípios por instância:
    us-east-1a i-0abc…: 40
    us-east-1b i-0def…: 104                         ← a outra fez o resto
  terminadas na instância afetada depois de T0: 2   ← terminadas durante o desligamento
  RESULTADO: nada perdido, nada duplicado.
```

- **`tarefas recebidas mais de 1 vez` = 0** foi o que aconteceu nas 4 medições. No encerramento, o sistema operacional manda SIGTERM, e a instância termina as próprias tarefas antes de desligar (spec, seção 9). Para mostrar o caminho da visibilidade de 30 s, use a linha do `kill -9` em `outras_falhas.csv`: 1 tarefa reprocessada e, mesmo assim, um resultado só.
- **Tempo de recuperação coerente:** cerca de 0,65 × o tempo do pedido com 1 instância (medido: 82,6 s, contra 78,7 s esperados), e no máximo 30 s a mais. A explicação está em `docs/medicoes/tabela_falhas.md`.

---

## Se algo der errado na hora

Não troque por gravação. Diga o que aconteceu, use o plano B e siga.

### O `make teste-falha` para em `esperando 2` trabalhadores

A substituta de um teste anterior ainda está instalando, ou um trabalhador caiu.
- Espere: o script tenta por até 15 minutos.
- Enquanto isso, mostre o terminal 1 e a aba Atividade do Auto Scaling.

### `ERRO: o pedido chegou a CONCLUIDO antes de 44 municípios`

O pedido foi rápido demais para a falha acontecer no meio. Use um período maior: `INICIO=2015-01-01 FIM=2024-12-31 make teste-falha`.

### `ERRO: nenhuma instância com tarefa deste pedido no heartbeat`

Caso raro: no momento da leitura, os dois trabalhadores estavam entre uma tarefa e outra.
- Rode `make teste-falha` de novo. O pedido anterior termina sozinho.

### O pedido não conclui e o progresso parou

1. Olhe o `make status`:
   - **`queimadas-tarefas` com mensagens em voo e nenhum heartbeat `VIVA`:** não há trabalhador vivo. A substituta chega em 3 a 5 min, e o pedido continua sozinho.
   - **Mensagens na `queimadas-tarefas-dlq`:** uma tarefa falhou 5 vezes. O pedido vai para `FALHOU` (D-4.2). Mostre isso como resultado de verdade e explique a DLQ.
2. Plano B: rode o teste de novo com outro pedido, ou mostre a última linha do `falha.csv` de uma execução anterior. Isso é registro, não gravação.

### `ExpiredToken` ou `voc-cancel-cred`

A sessão do lab acabou ou a aba é de outra sessão. Clique em **Start Lab** (o relógio volta a 4 horas), cole as credenciais novas e abra o console pelo link do lab.

### O front não atualiza

Recarregue com **Ctrl+Shift+R**. Se a página não abrir, use o terminal 1 e as abas do console: elas mostram o mesmo.

### Se o SSM Run Command falhar

Mensagem: `o SSM Run Command não aceitou o comando`. Rode o mesmo teste com `MANUAL=1`:

```bash
MANUAL=1 make outras-falhas MODO=processo
MANUAL=1 make outras-falhas MODO=sigterm
```

O script envia o pedido, espera 30% e diz **em que instância** e **que comando** digitar. Por exemplo:

```
MANUAL: abra o Session Manager na instância i-0abc… (us-east-1a) e digite, SEM apertar Enter:
    sudo kill -9 4321
Aperte Enter lá e, logo em seguida, Enter aqui.
```

1. No console, vá em **EC2 → Instâncias**, marque essa instância e clique em **Conectar → Session Manager → Conectar**.
2. Digite o comando sem apertar Enter.
3. Aperte Enter no Session Manager e, logo depois, Enter no terminal. O T0 é esse segundo Enter (erro de cerca de 1 s).
4. **Só no modo `sigterm`:**
   - o script pede outro Enter quando o prompt voltar no Session Manager (é quando o serviço terminou de parar);
   - no fim, ligue o serviço de novo lá: `sudo systemctl start queimadas-worker`.

T1, a prova e a linha no `outras_falhas.csv` continuam automáticos. A coluna `detalhe` registra `manual=1`.

### O ASG ficou com 1 trabalhador depois do `medir-desempenho`

O script volta o ASG para 2 em qualquer saída. Se o terminal foi fechado no meio, devolva o ASG ao valor do `app.yaml`:

```bash
aws autoscaling update-auto-scaling-group --auto-scaling-group-name queimadas-trabalhadores \
  --min-size 2 --desired-capacity 2
```

O `make implantar` não serve aqui: sem mudança no template, o CloudFormation responde "No changes" e não mexe no ASG.
