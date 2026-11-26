"""Mapeamento das colunas do CSV do INPE para o esquema do Parquet (C-10, RF-1.2).

Cabeçalho CONFERIDO em 2026-11-26, impresso por baixar_focos.py nos arquivos
focos_br_pa_ref_2024.csv (fonte "estado") e focos_br_ref_2024.csv (fonte "brasil"),
e confirmado pela equipe:

    id_bdq,foco_id,lat,lon,data_pas,pais,estado,municipio,bioma

    Codificação UTF-8, separador vírgula, 9 colunas. Exemplo real:
       1666218627 ,02f287db-91e7-35f8-8ae7-b84d78acbf95,   -1.962250 ,  -47.602200 ,
       2024-01-02 17:09:00,Brasil,PARÁ,SÃO DOMINGOS DO CAPIM,Amazônia

    Observações: id_bdq, lat e lon vêm com espaços em volta; data_pas vem sem
    fuso (é UTC); estado e municipio vêm em maiúsculas com acento.

Se o INPE mudar o arquivo, o preparar.py para com uma mensagem dizendo qual
coluna faltou. Nesse caso: rodar baixar_focos.py, conferir o cabeçalho
impresso e atualizar este arquivo (e a data acima).
"""

# Coluna do INPE -> coluna do Parquet (C-10). id_bdq e pais não são usados.
MAPEAMENTO = {
    "foco_id": "foco_id",
    "lat": "lat",
    "lon": "lon",
    "data_pas": "data_utc",
    "municipio": "municipio_inpe",
    "bioma": "bioma",
}

# Se não houver foco_id, o C-10 manda usar id_bdq.
COLUNA_ID_RESERVA = "id_bdq"

COLUNA_ESTADO = "estado"
# O arquivo do Brasil escreve "PARÁ". Comparamos sem acento e em minúsculas, e o
# nome INTEIRO, porque "PARANÁ" e "PARAÍBA" também começam com "PAR".
ESTADO_PARA_NORMALIZADO = "para"

FORMATO_DATA_PAS = "%Y-%m-%d %H:%M:%S"  # ex.: 2024-01-02 17:09:00, em UTC
FUSO_LOCAL = "America/Belem"  # UTC-3, sem horário de verão; a conversão usa a base de fusos

# Retângulo que contém o Brasil (com folga e com as ilhas oceânicas).
# Foco fora dele é erro de coordenada e é descartado (RF-1.3).
LAT_MIN, LAT_MAX = -34.0, 6.0
LON_MIN, LON_MAX = -74.5, -28.5

# Ordem das colunas no Parquet (C-10).
COLUNAS_PARQUET = ["foco_id", "lat", "lon", "data_utc", "data_local", "municipio_inpe", "bioma"]
