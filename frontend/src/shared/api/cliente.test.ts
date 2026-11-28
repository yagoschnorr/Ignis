// Testes do cliente HTTP (CA-4B1.2) com fetch simulado: nenhuma chamada sai da máquina.
import { describe, expect, it } from "vitest";
import {
  CANCELADO,
  ErroApi,
  PRAZO_ESGOTADO,
  PRAZO_MS,
  requisitar,
  SEM_CONEXAO,
  TENTATIVAS,
  type Dependencias,
} from "./cliente";

type Passo = number | "rede" | "pendurar" | { status: number; corpo: unknown };

interface Chamada {
  url: string;
  metodo: string;
  cabecalhos: Record<string, string>;
  corpo: string | undefined;
}

/**
 * fetch falso: cada chamada consome um passo da lista.
 * - número: responde com esse status (corpo de erro de C-6 se >= 400);
 * - "rede": falha como o navegador quando não há conexão (TypeError);
 * - "pendurar": nunca responde, até o AbortController cancelar.
 */
function simular(passos: Passo[]) {
  const chamadas: Chamada[] = [];
  const esperas: number[] = [];
  const fila = [...passos];

  const fetchFalso = (async (url: RequestInfo | URL, init?: RequestInit) => {
    chamadas.push({
      url: String(url),
      metodo: init?.method ?? "GET",
      cabecalhos: { ...(init?.headers as Record<string, string>) },
      corpo: init?.body as string | undefined,
    });
    const passo = fila.shift();
    if (passo === undefined) throw new Error("o teste não previu esta chamada");
    if (passo === "rede") throw new TypeError("Failed to fetch");
    if (passo === "pendurar") {
      return new Promise<Response>((_, falhar) => {
        init?.signal?.addEventListener("abort", () =>
          falhar(new DOMException("The operation was aborted.", "AbortError")),
        );
      });
    }
    if (typeof passo === "number") {
      const corpo = passo >= 400 ? { codigo: `erro_${passo}`, detalhe: "simulado" } : { ok: true };
      return new Response(JSON.stringify(corpo), { status: passo });
    }
    return new Response(JSON.stringify(passo.corpo), { status: passo.status });
  }) as typeof fetch;

  const dependencias: Dependencias = {
    fetch: fetchFalso,
    dormir: async (ms) => {
      esperas.push(ms);
    },
    sortear: () => 0, // sem variação: as esperas ficam exatas
    prazoMs: 20, // prazo curto para o teste de timeout não demorar 10 s
  };
  return { chamadas, esperas, dependencias };
}

describe("requisitar: quando repete", () => {
  it("repete em 503 e devolve a resposta que deu certo", async () => {
    const { chamadas, esperas, dependencias } = simular([503, 503, 200]);
    await expect(requisitar("/saude", {}, dependencias)).resolves.toEqual({ ok: true });
    expect(chamadas).toHaveLength(3);
    expect(esperas).toEqual([500, 1000]);
  });

  it("repete quando o prazo estoura (timeout com AbortController)", async () => {
    const { chamadas, dependencias } = simular(["pendurar", 200]);
    await expect(requisitar("/saude", {}, dependencias)).resolves.toEqual({ ok: true });
    expect(chamadas).toHaveLength(2);
  });

  it("repete em erro de rede e em 429", async () => {
    const { chamadas, dependencias } = simular(["rede", 429, 200]);
    await expect(requisitar("/saude", {}, dependencias)).resolves.toEqual({ ok: true });
    expect(chamadas).toHaveLength(3);
  });

  it.each([400, 404, 409, 422])("não repete em %i", async (status) => {
    const { chamadas, esperas, dependencias } = simular([status, 200]);
    const erro = await requisitar("/relatorios", {}, dependencias).catch((e: unknown) => e);
    expect(erro).toBeInstanceOf(ErroApi);
    expect((erro as ErroApi).status).toBe(status);
    expect(chamadas).toHaveLength(1);
    expect(esperas).toEqual([]);
  });

  it("desiste depois de 4 tentativas, com esperas de 0,5 s, 1 s e 2 s", async () => {
    const { chamadas, esperas, dependencias } = simular([503, 503, 503, 503]);
    const erro = (await requisitar("/saude", {}, dependencias).catch((e: unknown) => e)) as ErroApi;
    expect(chamadas).toHaveLength(TENTATIVAS);
    expect(esperas).toEqual([500, 1000, 2000]);
    expect(erro.status).toBe(503);
    expect(erro.tentativas).toBe(4);
    expect(erro.indisponivel).toBe(true);
  });

  it("a variação aleatória acrescenta até 50% à espera", async () => {
    const { esperas, dependencias } = simular([503, 200]);
    await requisitar("/saude", {}, { ...dependencias, sortear: () => 1 });
    expect(esperas).toEqual([750]);
  });

  it("sem conexão nenhuma, termina com o código sem_conexao", async () => {
    const { dependencias } = simular(["rede", "rede", "rede", "rede"]);
    const erro = (await requisitar("/saude", {}, dependencias).catch((e: unknown) => e)) as ErroApi;
    expect(erro.status).toBe(0);
    expect(erro.codigo).toBe(SEM_CONEXAO);
  });

  it("prazo esgotado em todas as tentativas termina com prazo_esgotado", async () => {
    const { dependencias } = simular(["pendurar", "pendurar", "pendurar", "pendurar"]);
    const erro = (await requisitar("/saude", {}, dependencias).catch((e: unknown) => e)) as ErroApi;
    expect(erro.codigo).toBe(PRAZO_ESGOTADO);
  });
});

describe("requisitar: Idempotency-Key e corpo", () => {
  it("mantém a mesma chave nas 4 tentativas", async () => {
    const { chamadas, dependencias } = simular([503, "rede", "pendurar", 202]);
    await requisitar(
      "/relatorios",
      { metodo: "POST", corpo: { data_inicio: "2024-01-01" }, idempotencyKey: "chave-1" },
      dependencias,
    );
    expect(chamadas).toHaveLength(4);
    expect(chamadas.map((c) => c.cabecalhos["Idempotency-Key"])).toEqual([
      "chave-1",
      "chave-1",
      "chave-1",
      "chave-1",
    ]);
  });

  it("envia o corpo em JSON com Content-Type", async () => {
    const { chamadas, dependencias } = simular([202]);
    await requisitar("/relatorios", { metodo: "POST", corpo: { a: 1 } }, dependencias);
    expect(chamadas[0]).toMatchObject({
      metodo: "POST",
      corpo: '{"a":1}',
      cabecalhos: { "Content-Type": "application/json", Accept: "application/json" },
    });
  });

  it("sem chave, não manda o cabeçalho", async () => {
    const { chamadas, dependencias } = simular([200]);
    await requisitar("/saude", {}, dependencias);
    expect(chamadas[0]?.cabecalhos).not.toHaveProperty("Idempotency-Key");
  });
});

describe("requisitar: erros no formato de C-6", () => {
  it("lê codigo e detalhe do corpo de erro", async () => {
    const { dependencias } = simular([
      {
        status: 422,
        corpo: { codigo: "periodo_invalido", detalhe: "data_inicio depois de data_fim" },
      },
    ]);
    const erro = (await requisitar("/relatorios", {}, dependencias).catch(
      (e: unknown) => e,
    )) as ErroApi;
    expect(erro).toMatchObject({
      status: 422,
      codigo: "periodo_invalido",
      detalhe: "data_inicio depois de data_fim",
      tentativas: 1,
    });
    expect(erro.indisponivel).toBe(false);
  });

  it("corpo de erro que não é JSON vira http_<status>", async () => {
    const dependencias: Dependencias = {
      fetch: (async () =>
        new Response("<html>Bad Gateway</html>", { status: 404 })) as typeof fetch,
    };
    const erro = (await requisitar("/x", {}, dependencias).catch((e: unknown) => e)) as ErroApi;
    expect(erro.codigo).toBe("http_404");
  });

  it("cancelamento de fora não é repetido", async () => {
    const { chamadas, dependencias } = simular(["pendurar", 200]);
    const controle = new AbortController();
    const promessa = requisitar(
      "/saude",
      { sinal: controle.signal },
      { ...dependencias, prazoMs: 5000 },
    );
    controle.abort();
    const erro = (await promessa.catch((e: unknown) => e)) as ErroApi;
    expect(erro.codigo).toBe(CANCELADO);
    expect(chamadas).toHaveLength(1);
  });

  it("o prazo padrão é 10 s (C-8)", () => {
    expect(PRAZO_MS).toBe(10_000);
  });
});
