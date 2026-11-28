// Comportamento do layout: trilho abre e recolhe o painel, Esc recolhe e devolve
// o foco, e a tela 1 mostra o cartão do mapa público. A feature do mapa é
// substituída por versões falsas: aqui só interessa o que o app/ faz com ela.
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { SituacaoMapaPublico } from "@/features/mapa";
import { App } from "./App";

const situacao: { atual: SituacaoMapaPublico } = {
  atual: { estado: "vazio", publico: null, dados: null, erro: null, atualizando: false },
};

vi.mock("@/features/mapa", () => ({
  MapaPara: ({ painel, tituloLegenda }: { painel: string; tituloLegenda: string }) => (
    <div data-testid="mapa" data-painel={painel} data-legenda={tituloLegenda} />
  ),
  CartaoMapaPublico: ({
    estado,
    onGerarPrimeiro,
  }: {
    estado: string;
    onGerarPrimeiro: () => void;
  }) => (
    <section aria-label="Mapa público">
      {estado === "vazio" ? (
        <button onClick={onGerarPrimeiro}>Gerar o primeiro relatório</button>
      ) : (
        estado
      )}
    </section>
  ),
  useMapaPublico: () => ({ ...situacao.atual, atualizar: () => undefined }),
}));

beforeEach(() => {
  situacao.atual = { estado: "vazio", publico: null, dados: null, erro: null, atualizando: false };
});
afterEach(cleanup);

// Itens do trilho e botões da barra superior procurados só dentro de cada região,
// porque "Histórico" existe nos dois lugares.
const itemDoTrilho = (nome: string) =>
  within(screen.getByRole("navigation", { name: "Navegação principal" })).getByRole("button", {
    name: nome,
  });
const botaoDaBarra = (nome: string) =>
  within(screen.getByRole("banner")).getByRole("button", { name: nome });

describe("layout do Ignis", () => {
  it("abre na tela 1: Mapa ativo, sem painel, cartão do mapa público e mapa com painel fechado", () => {
    render(<App />);
    expect(screen.getByText("Ignis")).toBeTruthy();
    expect(itemDoTrilho("Mapa").getAttribute("aria-current")).toBe("page");
    expect(screen.queryByRole("heading", { level: 2 })).toBeNull();
    expect(screen.getByRole("region", { name: "Mapa público" })).toBeTruthy();
    expect(screen.getByTestId("mapa").dataset.painel).toBe("fechado");
  });

  it("estado vazio: 'Gerar o primeiro relatório' abre o painel Novo relatório", () => {
    render(<App />);
    fireEvent.click(screen.getByRole("button", { name: "Gerar o primeiro relatório" }));
    expect(screen.getByRole("heading", { name: "Escolha o período" })).toBeTruthy();
    expect(screen.getByTestId("mapa").dataset.legenda).toBe("Último relatório");
  });

  it("clicar em Novo abre o painel com o título em foco; clicar de novo recolhe", () => {
    render(<App />);
    fireEvent.click(itemDoTrilho("Novo"));
    const titulo = screen.getByRole("heading", { name: "Escolha o período" });
    expect(document.activeElement).toBe(titulo);
    expect(screen.getByTestId("mapa").dataset.painel).toBe("aberto");
    expect(screen.queryByRole("region", { name: "Mapa público" })).toBeNull();

    fireEvent.click(itemDoTrilho("Novo"));
    expect(screen.queryByRole("heading", { name: "Escolha o período" })).toBeNull();
    expect(screen.getByTestId("mapa").dataset.painel).toBe("fechado");
    fireEvent.click(screen.getByRole("button", { name: "Abrir o painel Novo relatório" }));
    expect(screen.getByRole("heading", { name: "Escolha o período" })).toBeTruthy();
  });

  it("Esc recolhe o painel e devolve o foco ao item do trilho", () => {
    render(<App />);
    fireEvent.click(itemDoTrilho("Histórico"));
    expect(screen.getByTestId("mapa").dataset.painel).toBe("largo");
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("heading", { name: "Pedidos" })).toBeNull();
    expect(document.activeElement).toBe(itemDoTrilho("Histórico"));
  });

  it("Esc já usado pelo mapa (popup ou menu) não recolhe o painel", () => {
    render(<App />);
    fireEvent.click(itemDoTrilho("Novo"));
    const evento = new KeyboardEvent("keydown", { key: "Escape", cancelable: true });
    evento.preventDefault();
    document.dispatchEvent(evento);
    expect(screen.getByRole("heading", { name: "Escolha o período" })).toBeTruthy();
  });

  it("a barra superior troca 'Novo relatório' por 'Histórico' com o painel Novo aberto", () => {
    render(<App />);
    fireEvent.click(botaoDaBarra("Novo relatório"));
    fireEvent.click(botaoDaBarra("Histórico"));
    expect(screen.getByRole("heading", { name: "Pedidos" })).toBeTruthy();
  });

  it("com mapa público: selo Concluído e 'Último relatório' na barra superior", () => {
    situacao.atual = {
      estado: "pronto",
      publico: {
        pedido_id: "8b07",
        data_inicio: "2024-07-01",
        data_fim: "2024-12-31",
        concluido_em: "2026-11-27T12:00:00.000Z",
        total_focos: 10120,
        municipios_com_focos: 131,
        mapa_png_url: "u",
        municipios_geojson_url: "u",
        focos_geojson_url: "u",
        gerado_em: new Date().toISOString(),
        max_idade_s: 60,
      },
      dados: null,
      erro: null,
      atualizando: false,
    };
    render(<App />);
    const barra = screen.getByRole("banner");
    expect(within(barra).getByText("Concluído")).toBeTruthy();
    expect(barra.textContent).toContain("Último relatório: 01/07/2024 – 31/12/2024");
    expect(screen.getByText(/Atualizado/)).toBeTruthy();
  });
});
