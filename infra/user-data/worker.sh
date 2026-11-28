#!/usr/bin/env bash
# Instalação da instância do trabalhador (RF-5.3, I-5.5).
#
# Quem chama: o arranque do launch template ModeloTrabalhador (infra/cloudformation/app.yaml),
# como root, depois de criar /opt/queimadas/.venv e extrair o artefato em /opt/queimadas.
# O arranque exporta ARTEFATO_VERSAO e os nomes dos recursos da stack de dados
# (TABELA_*, FILA_*_URL, BUCKET_*). Nenhuma credencial: o acesso à AWS vem do
# papel da instância (LabInstanceProfile).
#
# O que faz:
#   1. descobre o id da instância e a zona pelo IMDSv2;
#   2. cria o usuário de sistema "queimadas" (o serviço não roda como root);
#   3. instala as dependências do serviço de processamento no venv;
#   4. escreve /etc/queimadas.env (C-7, só nomes de recursos);
#   5. cria e liga queimadas-worker (supervisor com os consumidores da fila de tarefas);
#   6. grava a versão em /var/log/queimadas-pronto.
# Saída deste roteiro: /var/log/queimadas-instalacao.log. Logs do serviço: journalctl.

set -euo pipefail

# ---- 1. IMDSv2: primeiro um token de sessão (PUT), depois a leitura com o token.
# curl com prazo (2 s para conectar, 5 s no total) e 4 novas tentativas; sem --retry-delay,
# o curl espera 1, 2, 4 e 8 s entre elas (espera crescente, C-8).
CURL_IMDS=(curl -sf --connect-timeout 2 --max-time 5 --retry 4)
TOKEN=$("${CURL_IMDS[@]}" -X PUT http://169.254.169.254/latest/api/token \
  -H "X-aws-ec2-metadata-token-ttl-seconds: 300")
INSTANCIA_ID=$("${CURL_IMDS[@]}" -H "X-aws-ec2-metadata-token: $TOKEN" \
  http://169.254.169.254/latest/meta-data/instance-id)
AZ=$("${CURL_IMDS[@]}" -H "X-aws-ec2-metadata-token: $TOKEN" \
  http://169.254.169.254/latest/meta-data/placement/availability-zone)
echo "instância $INSTANCIA_ID em $AZ, artefato $ARTEFATO_VERSAO"

# ---- 2. Usuário de sistema, sem login e sem senha.
id queimadas >/dev/null 2>&1 || useradd --system --no-create-home --shell /usr/sbin/nologin queimadas

# ---- 3. Dependências com versão fixa (geopandas, matplotlib...). Os pacotes vêm prontos
# (wheels), sem compilar. pip: 4 tentativas e 60 s de prazo por download.
/opt/queimadas/.venv/bin/pip install -q --retries 4 --timeout 60 \
  -r /opt/queimadas/servico_processamento/requirements.txt

# ---- 4. Configuração (C-7). Só nomes de recursos: nada de chave, token ou senha.
# NUM_PROCESSOS fica no padrão (os.cpu_count(): 2 numa t3.small).
cat > /etc/queimadas.env <<EOF
AMBIENTE=aws
AWS_REGION=us-east-1
INSTANCIA_ID=$INSTANCIA_ID
AZ=$AZ
TABELA_PEDIDOS=$TABELA_PEDIDOS
TABELA_RESULTADOS=$TABELA_RESULTADOS
TABELA_TRABALHADORES=$TABELA_TRABALHADORES
FILA_TAREFAS_URL=$FILA_TAREFAS_URL
FILA_EVENTOS_URL=$FILA_EVENTOS_URL
BUCKET_PROCESSAMENTO=$BUCKET_PROCESSAMENTO
BUCKET_ARTEFATOS=$BUCKET_ARTEFATOS
EOF
chmod 644 /etc/queimadas.env

# ---- 5. Serviço systemd.
# - Restart=always: se o supervisor cair, o systemd o sobe de novo em 2 s.
# - No "systemctl stop" (ou quando o Auto Scaling encerra a instância), o systemd manda
#   SIGTERM para o supervisor e os consumidores: eles param de receber mensagens e
#   terminam a tarefa atual (até 60 s, RF-4.1). TimeoutStopSec=70 dá essa folga antes
#   do SIGKILL.
# - MPLCONFIGDIR: o matplotlib grava um cache de fontes; o usuário queimadas não tem
#   pasta pessoal, então o cache vai para /tmp (D-2.5).
# - OOMPolicy=continue: se o kernel matar um consumidor por falta de memória, o
#   systemd NÃO derruba o serviço inteiro (o padrão é "stop"); o supervisor recria
#   só o consumidor morto, como no kill -9 da Fase 4 (D-5.5).
cat > /etc/systemd/system/queimadas-worker.service <<'EOF'
[Unit]
Description=Ignis - supervisor dos trabalhadores (fila de tarefas)
After=network-online.target
Wants=network-online.target

[Service]
User=queimadas
WorkingDirectory=/opt/queimadas
EnvironmentFile=/etc/queimadas.env
Environment=PYTHONUNBUFFERED=1
Environment=MPLCONFIGDIR=/tmp/matplotlib
ExecStart=/opt/queimadas/.venv/bin/python -m servico_processamento.main
Restart=always
RestartSec=2
TimeoutStopSec=70
OOMPolicy=continue

[Install]
WantedBy=multi-user.target
EOF

systemctl daemon-reload
systemctl enable --now queimadas-worker.service

# ---- 6. Marca de instalação concluída (lida no Session Manager e pelo guia 03).
echo "$ARTEFATO_VERSAO" > /var/log/queimadas-pronto
echo "instalação do trabalhador concluída (artefato $ARTEFATO_VERSAO)"
