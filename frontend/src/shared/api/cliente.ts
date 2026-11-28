/**
 * Cliente HTTP do Ignis (RF-4B1.4, RG-4B.3). TODA chamada à API passa por aqui.
 *
 * Prazos e tentativas do contrato C-8 (iguais aos do cliente CLI em Python):
 * - cada tentativa tem 10 s; passou disso, o AbortController cancela o fetch;
 * - até 4 tentativas no total;
 * - espera de 0,5 s, 1 s e 2 s antes da 2ª, 3ª e 4ª, mais variação aleatória de
 *   até 50% (para vários navegadores não repetirem todos no mesmo instante);
 * - repete SÓ em erro de rede, prazo esgotado, 5xx e 429. Um 400, 404, 409 ou
 *   422 daria a mesma resposta de novo, então não repete;
 * - a Idempotency-Key, quando existe, é a MESMA em todas as tentativas: se a 1ª
 *   chegou ao servidor e só a resposta se perdeu, a repetição devolve o mesmo
 *   pedido em vez de criar outro (C-6.1).
 *
 * Erros viram ErroApi, com status, codigo e detalhe no formato de C-6.
 */

export const PRAZO_MS = 10_000;
export const TENTATIVAS = 4;
export const ESPERAS_MS = [500, 1000, 2000] as const;

/** Códigos que não vêm da API: o erro aconteceu antes de haver resposta. */
export const SEM_CONEXAO = "sem_conexao";
export const PRAZO_ESGOTADO = "prazo_esgotado";
export const CANCELADO = "cancelado";

export class ErroApi extends Error {
  /** Status HTTP; 0 quando não houve resposta (rede, prazo ou cancelamento). */
  readonly status: number;
  /** Código de C-6 (ex.: "periodo_invalido") ou um dos códigos locais acima. */
  readonly codigo: string;
  readonly detalhe: string;
  /** Quantas tentativas foram feitas (para "HTTP 503 · 3ª tentativa"). */
  readonly tentativas: number;

  constructor(status: number, codigo: string, detalhe: string, tentativas: number) {
    super(`${codigo}: ${detalhe}`);
    this.name = "ErroApi";
    this.status = status;
    this.codigo = codigo;
    this.detalhe = detalhe;
    this.tentativas = tentativas;
  }

  /** Erro que a tela trata como "servidor indisponível" (tela 8b). */
  get indisponivel(): boolean {
    return this.status === 0 || this.status >= 500 || this.status === 429;
  }
}

export interface OpcoesRequisicao {
  metodo?: "GET" | "POST";
  /** Vai como JSON no corpo. */
  corpo?: unknown;
  /** Enviada no cabeçalho Idempotency-Key e repetida em todas as tentativas. */
  idempotencyKey?: string;
  /** Para cancelar de fora (ex.: o componente saiu da tela). Cancelamento não é repetido. */
  sinal?: AbortSignal;
}

/** Peças trocáveis nos testes. No uso normal, ninguém passa este parâmetro. */
export interface Dependencias {
  fetch?: typeof fetch;
  dormir?: (ms: number) => Promise<void>;
  sortear?: () => number;
  prazoMs?: number;
}

const dormirDeVerdade = (ms: number) => new Promise<void>((pronto) => setTimeout(pronto, ms));

function deveRepetir(status: number): boolean {
  return status >= 500 || status === 429;
}

/** Lê o corpo de erro de C-6 ({codigo, detalhe}); se não for JSON, usa o status. */
async function erroDaResposta(resposta: Response, tentativas: number): Promise<ErroApi> {
  try {
    const corpo: unknown = await resposta.json();
    if (corpo && typeof corpo === "object" && "codigo" in corpo) {
      const { codigo, detalhe } = corpo as { codigo: unknown; detalhe?: unknown };
      return new ErroApi(resposta.status, String(codigo), String(detalhe ?? ""), tentativas);
    }
  } catch {
    // corpo vazio ou que não é JSON: cai no erro genérico abaixo
  }
  return new ErroApi(resposta.status, `http_${resposta.status}`, resposta.statusText, tentativas);
}

/**
 * Chama a API e devolve o corpo JSON da resposta como T.
 *
 * Exemplo: `await requisitar<Pedido>("/relatorios", { metodo: "POST", corpo, idempotencyKey })`
 */
export async function requisitar<T>(
  caminho: string,
  opcoes: OpcoesRequisicao = {},
  dependencias: Dependencias = {},
): Promise<T> {
  const buscar = dependencias.fetch ?? globalThis.fetch.bind(globalThis);
  const dormir = dependencias.dormir ?? dormirDeVerdade;
  const sortear = dependencias.sortear ?? Math.random;
  const prazoMs = dependencias.prazoMs ?? PRAZO_MS;

  const cabecalhos: Record<string, string> = { Accept: "application/json" };
  if (opcoes.corpo !== undefined) cabecalhos["Content-Type"] = "application/json";
  if (opcoes.idempotencyKey) cabecalhos["Idempotency-Key"] = opcoes.idempotencyKey;

  for (let tentativa = 1; ; tentativa++) {
    const ultima = tentativa === TENTATIVAS;
    const controle = new AbortController();
    let estourouPrazo = false;
    const relogio = setTimeout(() => {
      estourouPrazo = true;
      controle.abort();
    }, prazoMs);
    // Cancelamento de fora também cancela esta tentativa.
    const cancelarDeFora = () => controle.abort();
    opcoes.sinal?.addEventListener("abort", cancelarDeFora);

    let falha: ErroApi;
    try {
      const resposta = await buscar(caminho, {
        method: opcoes.metodo ?? "GET",
        headers: cabecalhos,
        body: opcoes.corpo === undefined ? undefined : JSON.stringify(opcoes.corpo),
        signal: controle.signal,
      });
      if (resposta.ok) {
        // 204 ou corpo vazio: não há JSON para ler.
        const texto = await resposta.text();
        return (texto ? JSON.parse(texto) : undefined) as T;
      }
      falha = await erroDaResposta(resposta, tentativa);
      if (!deveRepetir(resposta.status)) throw falha; // 4xx (exceto 429): repetir não muda nada
    } catch (erro) {
      if (erro instanceof ErroApi) throw erro;
      if (opcoes.sinal?.aborted) {
        throw new ErroApi(0, CANCELADO, "A requisição foi cancelada.", tentativa);
      }
      falha = estourouPrazo
        ? new ErroApi(
            0,
            PRAZO_ESGOTADO,
            `O servidor não respondeu em ${prazoMs / 1000} s.`,
            tentativa,
          )
        : new ErroApi(0, SEM_CONEXAO, "Não foi possível falar com o servidor.", tentativa);
    } finally {
      clearTimeout(relogio);
      opcoes.sinal?.removeEventListener("abort", cancelarDeFora);
    }

    if (ultima) throw falha;
    const espera = ESPERAS_MS[tentativa - 1] ?? 2000;
    await dormir(espera * (1 + 0.5 * sortear()));
  }
}
