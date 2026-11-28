// Envio do pedido (CA-4B3.1 e CA-4B3.2): clique duplo cria 1 pedido e a
// Idempotency-Key é a mesma nas tentativas automáticas e no "tentar de novo".
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MENSAGENS } from "../validacao";
import { PainelNovoRelatorio } from "./PainelNovoRelatorio";

interface Envio {
  chave: string | null;
  corpo: unknown;
}

/** fetch falso: cada POST consome um status da lista. */
function simular(status: number[]) {
  const envios: Envio[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (_url: string, init: RequestInit) => {
      const cabecalhos = init.headers as Record<string, string>;
      envios.push({
        chave: cabecalhos["Idempotency-Key"] ?? null,
        corpo: JSON.parse(String(init.body)),
      });
      const atual = status[envios.length - 1] ?? 202;
      const corpo =
        atual < 300
          ? { pedido_id: "novo-pedido", status: "RECEBIDO" }
          : { codigo: "x", detalhe: "falhou" };
      return new Response(JSON.stringify(corpo), { status: atual });
    }),
  );
  return { envios };
}

function preencherEEnviar() {
  fireEvent.click(screen.getByRole("button", { name: "2024 inteiro" }));
  fireEvent.click(screen.getByRole("button", { name: "Gerar relatório" }));
}

/** Avança o relógio (esperas entre tentativas) e deixa as promessas resolverem. */
async function passar(ms: number) {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
}

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

function montar(onCriado = vi.fn()) {
  render(
    <PainelNovoRelatorio
      aberto
      onRecolher={() => undefined}
      onReabrir={() => undefined}
      onCriado={onCriado}
    />,
  );
  return onCriado;
}

describe("PainelNovoRelatorio", () => {
  it("o atalho preenche 2024 inteiro e envia o corpo de C-6.1", async () => {
    const { envios } = simular([202]);
    const onCriado = montar();
    preencherEEnviar();
    await passar(0);
    expect(envios).toHaveLength(1);
    expect(envios[0]?.corpo).toEqual({
      data_inicio: "2024-01-01",
      data_fim: "2024-12-31",
      satelite: "referencia",
    });
    expect(envios[0]?.chave).toMatch(/^[0-9a-f-]{36}$/);
    expect(onCriado).toHaveBeenCalledWith("novo-pedido");
  });

  it("clique duplo cria um pedido só", async () => {
    const { envios } = simular([202]);
    montar();
    fireEvent.click(screen.getByRole("button", { name: "2024 inteiro" }));
    const botao = screen.getByRole("button", { name: "Gerar relatório" });
    fireEvent.click(botao);
    fireEvent.click(screen.getByRole("button", { name: "Enviando pedido…" }));
    await passar(0);
    expect(envios).toHaveLength(1);
  });

  it("mesma Idempotency-Key nas tentativas automáticas (503, 503, 202)", async () => {
    const { envios } = simular([503, 503, 202]);
    montar();
    preencherEEnviar();
    await passar(5000); // esperas de 0,5 s e 1 s (+ variação) entre as tentativas
    expect(envios).toHaveLength(3);
    expect(new Set(envios.map((envio) => envio.chave)).size).toBe(1);
  });

  it("'tentar de novo' depois de falhar, sem mudar o período, repete a mesma chave", async () => {
    const { envios } = simular([503, 503, 503, 503, 202]);
    montar();
    preencherEEnviar();
    await passar(10_000);
    expect(envios).toHaveLength(4);
    expect(screen.getByText("Servidor indisponível")).toBeTruthy();
    // Os dados continuam no formulário; o usuário clica de novo.
    fireEvent.click(screen.getByRole("button", { name: "Gerar relatório" }));
    await passar(0);
    expect(envios).toHaveLength(5);
    expect(new Set(envios.map((envio) => envio.chave)).size).toBe(1);
  });

  it("período inválido não envia, mostra o erro e desabilita o botão (tela 8a)", async () => {
    const { envios } = simular([202]);
    montar();
    fireEvent.change(screen.getByLabelText("Data de início"), { target: { value: "2024-12-31" } });
    fireEvent.change(screen.getByLabelText("Data de fim"), { target: { value: "2024-01-01" } });
    fireEvent.click(screen.getByRole("button", { name: "Gerar relatório" }));
    await passar(0);
    expect(envios).toHaveLength(0);
    expect(screen.getByText(MENSAGENS.fimAntes)).toBeTruthy();
    expect(screen.getByText("Corrija 1 campo para gerar o relatório.")).toBeTruthy();
    expect(
      (screen.getByRole("button", { name: "Gerar relatório" }) as HTMLButtonElement).disabled,
    ).toBe(true);
    expect(screen.getByText(MENSAGENS.botao)).toBeTruthy();
  });

  it("422 da API aparece no campo de fim, como o erro local", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(
        async () =>
          new Response(
            JSON.stringify({
              codigo: "periodo_invalido",
              detalhe: "Anos sem dados carregados: [2026].",
            }),
            { status: 422 },
          ),
      ),
    );
    montar();
    preencherEEnviar();
    await passar(0);
    expect(screen.getByText("Anos sem dados carregados: [2026].")).toBeTruthy();
  });
});
