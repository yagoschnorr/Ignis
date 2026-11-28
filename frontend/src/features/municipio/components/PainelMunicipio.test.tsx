// Tela 6 com dados simulados (CA-4B4.2 e CA-4B4.4).
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { DetalheDoMunicipio } from "../types";
import { GraficoMensal } from "./GraficoMensal";
import { PainelMunicipio } from "./PainelMunicipio";

afterEach(cleanup);

const POR_MES = {
  "2024-01": 4,
  "2024-02": 7,
  "2024-03": 11,
  "2024-04": 19,
  "2024-05": 40,
  "2024-06": 83,
  "2024-07": 158,
  "2024-08": 321,
  "2024-09": 414,
  "2024-10": 375,
  "2024-11": 128,
  "2024-12": 51,
};
const ALTAMIRA: DetalheDoMunicipio = {
  cod_ibge: "1500602",
  nome: "Altamira",
  total_focos: 1611,
  focos_por_mes: POR_MES,
  mapa_url: "https://s3/1500602.png",
};

function montar(
  detalhe: DetalheDoMunicipio | null = ALTAMIRA,
  extra: Record<string, unknown> = {},
) {
  const props = {
    detalhe,
    posicao: 2,
    periodo: { inicio: "2024-01-01", fim: "2024-12-31" },
    carregando: false,
    erro: false,
    aberto: true,
    onRecolher: vi.fn(),
    onReabrir: vi.fn(),
    onVoltar: vi.fn(),
    onEnquadrar: vi.fn(),
    onBaixarPng: vi.fn(),
    onTentarDeNovo: vi.fn(),
    ...extra,
  };
  render(<PainelMunicipio {...props} />);
  return props;
}

describe("GraficoMensal", () => {
  it("a soma das barras é o total do município (CA-4B4.2)", () => {
    const { container } = render(
      <GraficoMensal focosPorMes={POR_MES} nomeDoMunicipio="Altamira" />,
    );
    const barras = [...container.querySelectorAll("g[data-valor]")];
    expect(barras).toHaveLength(12);
    const soma = barras.reduce(
      (total, barra) => total + Number(barra.getAttribute("data-valor")),
      0,
    );
    expect(soma).toBe(ALTAMIRA.total_focos);
  });

  it("descreve o pico para leitor de tela", () => {
    render(<GraficoMensal focosPorMes={POR_MES} nomeDoMunicipio="Altamira" />);
    expect(screen.getByRole("img").getAttribute("aria-label")).toBe(
      "Focos por mês em Altamira: pico em set/24 com 414 focos.",
    );
  });
});

describe("PainelMunicipio", () => {
  it("mostra nome, código, total, posição e classe", () => {
    montar();
    expect(screen.getByRole("heading", { name: "Altamira" })).toBeTruthy();
    expect(screen.getByText("IBGE 1500602")).toBeTruthy();
    expect(screen.getByText("1.611")).toBeTruthy();
    expect(screen.getByText("focos em 2024 · 2º no ranking")).toBeTruthy();
    expect(screen.getByText("Classe 6 · mais de 1.000")).toBeTruthy();
    expect(screen.getByRole("img", { name: /Mapa de Altamira/ }).getAttribute("src")).toBe(
      ALTAMIRA.mapa_url,
    );
  });

  it("botões: voltar, enquadrar e baixar", () => {
    const props = montar();
    fireEvent.click(screen.getByRole("button", { name: "Voltar ao ranking" }));
    fireEvent.click(screen.getByRole("button", { name: "Enquadrar no mapa" }));
    fireEvent.click(screen.getByRole("button", { name: "Baixar PNG" }));
    expect(props.onVoltar).toHaveBeenCalledOnce();
    expect(props.onEnquadrar).toHaveBeenCalledOnce();
    expect(props.onBaixarPng).toHaveBeenCalledOnce();
  });

  it("município sem focos: total 0 e 'Nenhum foco no período' no lugar do gráfico", () => {
    montar({ ...ALTAMIRA, total_focos: 0, focos_por_mes: { "2024-01": 0 } }, { posicao: 140 });
    expect(screen.getByText("Nenhum foco no período")).toBeTruthy();
    expect(screen.queryByRole("img", { name: /Focos por mês/ })).toBeNull();
  });

  it("PNG que não carrega: aviso e 'Tentar de novo' pede links novos", () => {
    const props = montar();
    fireEvent.error(screen.getByRole("img", { name: /Mapa de Altamira/ }));
    expect(screen.getByText("Não foi possível gerar a miniatura.")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Tentar de novo" }));
    expect(props.onTentarDeNovo).toHaveBeenCalledOnce();
  });

  it("erro ao carregar: aviso com Tentar de novo", () => {
    montar(null, { erro: true });
    expect(screen.getByText("Não foi possível carregar os dados deste município.")).toBeTruthy();
  });
});
