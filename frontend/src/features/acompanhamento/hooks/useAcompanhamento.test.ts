// Parada da consulta periódica (CA-4B3.3), com relógio simulado.
import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { INTERVALO_CONSULTA_MS, useAcompanhamento } from "./useAcompanhamento";

const ID = "8c21aaaa-2222-5333-8444-555555555555";

function pedidoCom(status: string) {
  return {
    pedido_id: ID,
    status,
    data_inicio: "2024-01-01",
    data_fim: "2024-12-31",
    satelite: "referencia",
    criado_em: "2026-11-27T12:00:00.000Z",
    processando_em: null,
    concluido_em: null,
    duracao_s: null,
    progresso: { concluidos: 0, total: 144 },
    municipios_concluidos: [],
    municipios: {},
    zonas: {},
    erro: null,
    servidor_agora: "2026-11-27T12:00:01.000Z",
    leitura: "forte",
  };
}

/** fetch falso: devolve os status da lista, um por consulta (o último se repete). */
function simular(status: string[]) {
  const chamadas: string[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string) => {
      chamadas.push(url);
      const atual = status[Math.min(chamadas.length - 1, status.length - 1)] ?? "PROCESSANDO";
      return new Response(JSON.stringify(pedidoCom(atual)), { status: 200 });
    }),
  );
  return chamadas;
}

function esconderAba(oculta: boolean) {
  Object.defineProperty(document, "hidden", { configurable: true, get: () => oculta });
  document.dispatchEvent(new Event("visibilitychange"));
}

/** Avança o relógio e deixa as promessas resolverem. */
async function passar(ms: number) {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
}

beforeEach(() => {
  vi.useFakeTimers();
  Object.defineProperty(document, "hidden", { configurable: true, get: () => false });
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("useAcompanhamento", () => {
  it("consulta a cada 2 s enquanto o pedido roda", async () => {
    const chamadas = simular(["RECEBIDO", "PROCESSANDO", "PROCESSANDO"]);
    const { result } = renderHook(() => useAcompanhamento(ID));
    await passar(0);
    expect(chamadas).toEqual([`/relatorios/${ID}`]);
    expect(result.current.pedido?.status).toBe("RECEBIDO");
    await passar(INTERVALO_CONSULTA_MS);
    await passar(INTERVALO_CONSULTA_MS);
    expect(chamadas).toHaveLength(3);
    expect(result.current.pedido?.status).toBe("PROCESSANDO");
  });

  it.each(["CONCLUIDO", "FALHOU"])("para em %s", async (final) => {
    const chamadas = simular(["PROCESSANDO", final]);
    const { result } = renderHook(() => useAcompanhamento(ID));
    await passar(0);
    await passar(INTERVALO_CONSULTA_MS);
    expect(result.current.pedido?.status).toBe(final);
    await passar(10 * INTERVALO_CONSULTA_MS);
    expect(chamadas).toHaveLength(2);
  });

  it("para com a aba oculta e retoma na hora quando ela volta", async () => {
    const chamadas = simular(["PROCESSANDO"]);
    renderHook(() => useAcompanhamento(ID));
    await passar(0);
    expect(chamadas).toHaveLength(1);

    esconderAba(true);
    await passar(10 * INTERVALO_CONSULTA_MS);
    // A consulta agendada antes de esconder ainda roda uma vez; depois, nada.
    expect(chamadas.length).toBeLessThanOrEqual(2);
    const antes = chamadas.length;
    await passar(10 * INTERVALO_CONSULTA_MS);
    expect(chamadas).toHaveLength(antes);

    esconderAba(false);
    await passar(0);
    expect(chamadas).toHaveLength(antes + 1);
    await passar(INTERVALO_CONSULTA_MS);
    expect(chamadas).toHaveLength(antes + 2);
  });

  it("sem pedido, não consulta", async () => {
    const chamadas = simular(["PROCESSANDO"]);
    const { result } = renderHook(() => useAcompanhamento(null));
    await passar(10 * INTERVALO_CONSULTA_MS);
    expect(chamadas).toEqual([]);
    expect(result.current.pedido).toBeNull();
  });
});
