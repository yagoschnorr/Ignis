#!/usr/bin/env bash
# Procura credenciais da AWS no que está (ou vai estar) no Git.
#
#   bash scripts/verificar_segredos.sh              arquivos versionados e no índice (git add)
#   bash scripts/verificar_segredos.sh --historico  todos os commits de todas as branches (Fase 7)
#
# Sai com código 1 se achar algo, 0 se estiver limpo e 2 se não der para rodar.
# Mostra só arquivo e linha, nunca o valor encontrado (o valor não pode ir
# para o terminal nem para logs).
#
# Instalar como hook de pre-commit (uma vez, na raiz do repositório):
#   ln -sf ../../scripts/verificar_segredos.sh .git/hooks/pre-commit
#
# Só usa comandos Git de leitura (rev-parse, grep, ls-files, log, rev-list).

set -u

raiz=$(git rev-parse --show-toplevel 2>/dev/null) || {
    echo "verificar_segredos: rode dentro do repositório Git." >&2
    exit 2
}
cd "$raiz" || exit 2

# Chave de acesso da AWS: AKIA (permanente) ou ASIA (temporária, a do Learner Lab).
PADRAO_CHAVE='(AKIA|ASIA)[0-9A-Z]{16}'
# Nomes das linhas do ~/.aws/credentials (maiúsculas ou minúsculas).
PADRAO_NOMES='aws_secret_access_key|aws_session_token'

# Arquivos que podem citar os NOMES acima porque explicam o assunto.
# A procura por AKIA/ASIA continua valendo para eles.
PERMITIDOS_NOMES=(
    scripts/verificar_segredos.sh
    docs/PLANO.md
    docs/specs/fase-0-ambiente.md
    docs/aws/00-learner-lab-e-cli.md
)
excluir=()
for arquivo in "${PERMITIDOS_NOMES[@]}"; do
    excluir+=(":(exclude)$arquivo")
done

achou=0

if [ "${1:-}" = "--historico" ]; then
    commits=$(git rev-list --all)
    if [ -z "$commits" ]; then
        echo "verificar_segredos: nenhum commit para varrer."
        exit 0
    fi
    # Saída do git grep com revisões: commit:arquivo:linha:conteúdo -> cortamos o conteúdo.
    # shellcheck disable=SC2086
    encontrados=$(git grep -I -n -E "$PADRAO_CHAVE" $commits -- . | cut -d: -f1-3)
    # shellcheck disable=SC2086
    nomes=$(git grep -I -n -i -E "$PADRAO_NOMES" $commits -- . "${excluir[@]}" | cut -d: -f1-3)
    pems=$(git log --all --pretty=format: --name-only | grep -E '\.pem$' | sort -u)
    onde="no histórico"
elif [ -z "${1:-}" ]; then
    # --cached: procura no índice, que é exatamente o que vai entrar no próximo commit.
    encontrados=$(git grep --cached -I -n -E "$PADRAO_CHAVE" -- . | cut -d: -f1-2)
    nomes=$(git grep --cached -I -n -i -E "$PADRAO_NOMES" -- . "${excluir[@]}" | cut -d: -f1-2)
    pems=$(git ls-files --cached -- '*.pem')
    onde="nos arquivos versionados ou no índice"
else
    echo "uso: $0 [--historico]" >&2
    exit 2
fi

if [ -n "$encontrados" ]; then
    echo "ERRO: possível chave de acesso da AWS (AKIA/ASIA) $onde:"
    echo "$encontrados" | sed 's/^/  /'
    achou=1
fi
if [ -n "$nomes" ]; then
    echo "ERRO: nome de credencial da AWS $onde (arquivo copiado de ~/.aws/credentials?):"
    echo "$nomes" | sed 's/^/  /'
    achou=1
fi
if [ -n "$pems" ]; then
    echo "ERRO: arquivo .pem $onde (chave SSH não vai para o Git):"
    echo "$pems" | sed 's/^/  /'
    achou=1
fi

if [ "$achou" -ne 0 ]; then
    echo
    echo "Tire o arquivo do índice (git restore --staged <arquivo>) e apague o valor."
    echo "Se a credencial era real, trate como vazada: avise a equipe e não reutilize."
    exit 1
fi

echo "verificar_segredos: nenhum segredo encontrado $onde."
exit 0
