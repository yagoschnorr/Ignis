// Teste de fumaça do MapaPara no jsdom: controles, legenda e crédito aparecem
// (CA-4B2.5: crédito do INPE visível). O desenho do Leaflet em si se confere no navegador.
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MapaPara } from "./MapaPara";

beforeEach(() => {
  // Malha estática indisponível no teste: o mapa fica só com o fundo.
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => new Response(JSON.stringify({ codigo: "x", detalhe: "y" }), { status: 404 })),
  );
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("MapaPara", () => {
  it("painel fechado: controles, legenda vertical e crédito", () => {
    render(
      <MapaPara dados={null} carregando periodo={{ inicio: "2024-01-01", fim: "2024-12-31" }} />,
    );
    expect(screen.getByRole("button", { name: "Aproximar" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Enquadrar o Pará" })).toBeTruthy();
    expect(screen.getByRole("region", { name: "Focos por município" })).toBeTruthy();
    expect(screen.getByText("Dados: Programa Queimadas/INPE")).toBeTruthy();
  });

  it("painel aberto: legenda horizontal com o crédito dentro", () => {
    render(
      <MapaPara
        dados={null}
        painel="aberto"
        tituloLegenda="Último relatório"
        periodo={{ inicio: "2024-01-01", fim: "2024-12-31" }}
      />,
    );
    const legenda = screen.getByRole("region", { name: "Último relatório" });
    expect(legenda.textContent).toContain("Dados: Programa Queimadas/INPE");
    expect(legenda.textContent).toContain("01/01/2024 – 31/12/2024 · Belém");
  });

  it("sem relatório e sem carregar: a legenda vertical começa recolhida", () => {
    render(<MapaPara dados={null} />);
    expect(screen.getByRole("button", { name: /Legenda/ })).toBeTruthy();
  });
});
