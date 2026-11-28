// Tela 7 com fetch simulado (CA-4B4.4): lista, seleção, vazio e erro.
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PainelHistorico } from "./PainelHistorico";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const ITENS = [
  {
    pedido_id: "8c40aaaa-2222-5333-8444-555555555555",
    status: "RECEBIDO",
    data_inicio: "2025-01-01",
    data_fim: "2025-03-31",
    criado_em: "2026-11-26T15:44:00.000Z",
    duracao_s: null,
  },
  {
    pedido_id: "8c21aaaa-2222-5333-8444-555555555555",
    status: "CONCLUIDO",
    data_inicio: "2024-01-01",
    data_fim: "2024-12-31",
    criado_em: "2026-11-26T15:41:00.000Z",
    duracao_s: 38,
  },
  {
    pedido_id: "8a9eaaaa-2222-5333-8444-555555555555",
    status: "FALHOU",
    data_inicio: "2024-01-01",
    data_fim: "2024-06-30",
    criado_em: "2026-11-25T21:02:00.000Z",
    duracao_s: 72,
  },
];

function responder(...respostas: { status: number; corpo: unknown }[]) {
  const chamadas: string[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string) => {
      chamadas.push(url);
      const resposta = respostas[Math.min(chamadas.length - 1, respostas.length - 1)]!;
      return new Response(JSON.stringify(resposta.corpo), { status: resposta.status });
    }),
  );
  return chamadas;
}

function montar() {
  const onAbrirPedido = vi.fn();
  const onGerarRelatorio = vi.fn();
  render(
    <PainelHistorico
      pedidoSelecionado="8c21aaaa-2222-5333-8444-555555555555"
      aberto
      onRecolher={() => undefined}
      onReabrir={() => undefined}
      onAbrirPedido={onAbrirPedido}
      onGerarRelatorio={onGerarRelatorio}
    />,
  );
  return { onAbrirPedido, onGerarRelatorio };
}

describe("PainelHistorico", () => {
  it("lista os pedidos com id curto, período, status, criado em e duração", async () => {
    const chamadas = responder({ status: 200, corpo: { itens: ITENS, leitura: "eventual" } });
    const { onAbrirPedido } = montar();
    await waitFor(() => expect(screen.getByText("#8c21")).toBeTruthy());
    expect(chamadas[0]).toBe("/relatorios?limite=20");
    const linhas = within(screen.getByRole("table")).getAllByRole("row").slice(1);
    expect(linhas).toHaveLength(3);
    expect(linhas[1]?.textContent).toContain("01/01/2024 – 31/12/2024");
    expect(linhas[1]?.textContent).toContain("Concluído");
    expect(linhas[1]?.textContent).toContain("26/11/2026 12:41");
    expect(linhas[1]?.textContent).toContain("38 s");
    expect(linhas[0]?.textContent).toContain("—"); // sem duração
    expect(linhas[2]?.textContent).toContain("1 min 12 s");
    expect(linhas[1]?.getAttribute("aria-selected")).toBe("true");
    expect(
      screen.getByText("Mostrando os 3 pedidos mais recentes · horário de Belém."),
    ).toBeTruthy();
    expect(
      screen.getByText(
        "A lista pode levar alguns segundos para atualizar depois de um pedido novo.",
      ),
    ).toBeTruthy();
    fireEvent.click(linhas[1]!);
    expect(onAbrirPedido).toHaveBeenCalledWith("8c21aaaa-2222-5333-8444-555555555555");
  });

  it("vazio: 'Nenhum pedido ainda.' e 'Gerar relatório'", async () => {
    responder({ status: 200, corpo: { itens: [], leitura: "eventual" } });
    const { onGerarRelatorio } = montar();
    await waitFor(() => expect(screen.getByText("Nenhum pedido ainda.")).toBeTruthy());
    fireEvent.click(screen.getByRole("button", { name: "Gerar relatório" }));
    expect(onGerarRelatorio).toHaveBeenCalledOnce();
  });

  it("erro: aviso; 'Tentar de novo' carrega a lista quando o servidor volta", async () => {
    responder(
      { status: 400, corpo: { codigo: "x", detalhe: "y" } },
      { status: 200, corpo: { itens: ITENS, leitura: "eventual" } },
    );
    montar();
    await waitFor(() => expect(screen.getByText("Servidor indisponível")).toBeTruthy());
    fireEvent.click(screen.getByRole("button", { name: "Tentar de novo" }));
    await waitFor(() => expect(screen.getByText("#8c21")).toBeTruthy());
    expect(screen.queryByText("Servidor indisponível")).toBeNull();
  });
});
