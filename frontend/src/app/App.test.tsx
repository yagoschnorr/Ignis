// Comportamento do layout (RF-4B1.5): trilho abre e recolhe o painel, Esc
// recolhe e devolve o foco, e o crédito do INPE está sempre na tela (RG-4B.4).
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { App } from "./App";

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
  it("abre na tela do mapa: Mapa ativo, sem painel, crédito visível", () => {
    render(<App />);
    expect(screen.getByText("Ignis")).toBeTruthy();
    expect(screen.getByText("Focos de queimada · Pará")).toBeTruthy();
    expect(itemDoTrilho("Mapa").getAttribute("aria-current")).toBe("page");
    expect(screen.queryByRole("heading", { level: 2 })).toBeNull();
    expect(screen.getByRole("region", { name: /Mapa de focos de queimada/ })).toBeTruthy();
    expect(screen.getByText("Dados: Programa Queimadas/INPE")).toBeTruthy();
  });

  it("clicar em Novo abre o painel com o título em foco; clicar de novo recolhe", () => {
    render(<App />);
    fireEvent.click(itemDoTrilho("Novo"));
    const titulo = screen.getByRole("heading", { name: "Escolha o período" });
    expect(screen.getByText("NOVO RELATÓRIO")).toBeTruthy();
    expect(document.activeElement).toBe(titulo);
    expect(itemDoTrilho("Novo").getAttribute("aria-current")).toBe("page");

    fireEvent.click(itemDoTrilho("Novo"));
    expect(screen.queryByRole("heading", { name: "Escolha o período" })).toBeNull();
    // Recolhido: sobra a aba com o nome do painel, que reabre.
    fireEvent.click(screen.getByRole("button", { name: "Abrir o painel Novo relatório" }));
    expect(screen.getByRole("heading", { name: "Escolha o período" })).toBeTruthy();
  });

  it("Esc recolhe o painel e devolve o foco ao item do trilho", () => {
    render(<App />);
    fireEvent.click(itemDoTrilho("Histórico"));
    expect(screen.getByRole("heading", { name: "Pedidos" })).toBeTruthy();
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("heading", { name: "Pedidos" })).toBeNull();
    expect(document.activeElement).toBe(itemDoTrilho("Histórico"));
  });

  it("a barra superior troca 'Novo relatório' por 'Histórico' com o painel Novo aberto", () => {
    render(<App />);
    fireEvent.click(botaoDaBarra("Novo relatório"));
    expect(screen.getByRole("heading", { name: "Escolha o período" })).toBeTruthy();
    fireEvent.click(botaoDaBarra("Histórico"));
    expect(screen.getByRole("heading", { name: "Pedidos" })).toBeTruthy();
  });

  it("Mapa fecha o painel", () => {
    render(<App />);
    fireEvent.click(itemDoTrilho("Pedido"));
    expect(screen.getByRole("heading", { name: "Pedido em andamento" })).toBeTruthy();
    fireEvent.click(itemDoTrilho("Mapa"));
    expect(screen.queryByRole("heading", { level: 2 })).toBeNull();
  });
});
