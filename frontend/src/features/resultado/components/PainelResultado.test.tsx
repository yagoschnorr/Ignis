// Tela 5 com dados simulados (CA-4B4.4): métricas, ranking, tabela completa e falha.
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ResultadoDoHook } from "../hooks/useResultado";
import type { Resultado } from "../types";
import { PainelResultado, type PedidoDoResultado } from "./PainelResultado";

afterEach(cleanup);

const PEDIDO: PedidoDoResultado = {
  pedido_id: "8c21aaaa-2222-5333-8444-555555555555",
  status: "CONCLUIDO",
  data_inicio: "2024-01-01",
  data_fim: "2024-12-31",
  duracao_s: 38,
  erro: null,
};

// 12 municípios: o último sem focos; 2 empatados em 301.
const TOTAIS = [7356, 5996, 4787, 3334, 2000, 1500, 988, 731, 301, 301, 9, 0];
const RESULTADO: Resultado = {
  pedido_id: PEDIDO.pedido_id,
  data_inicio: "2024-01-01",
  data_fim: "2024-12-31",
  duracao_s: 38,
  total_focos: TOTAIS.reduce((a, b) => a + b, 0),
  municipios_com_focos: 11,
  municipios: TOTAIS.map((total, indice) => ({
    cod_ibge: `15000${String(indice).padStart(2, "0")}`,
    nome: indice === 0 ? "São Félix do Xingu" : `Município ${String.fromCharCode(65 + indice)}`,
    total_focos: total,
    focos_por_mes: { "2024-01": total },
    mapa_url: "https://s3/x.png",
  })),
  links: { csv: "https://s3/r.csv", json: "https://s3/r.json", mapa_para: "https://s3/p.png" },
  links_expiram_em: "2099-01-01T00:00:00.000Z",
};

function situacao(mudancas: Partial<ResultadoDoHook> = {}): ResultadoDoHook {
  return {
    estado: "pronto",
    resultado: RESULTADO,
    erro: null,
    recarregar: vi.fn(),
    linksValidos: vi.fn(async () => RESULTADO),
    ...mudancas,
  };
}

function montar(props: Partial<Parameters<typeof PainelResultado>[0]> = {}) {
  const onAbrirMunicipio = vi.fn();
  const onTentarDeNovo = vi.fn();
  render(
    <PainelResultado
      pedido={PEDIDO}
      situacao={situacao()}
      aberto
      onRecolher={() => undefined}
      onReabrir={() => undefined}
      onAbrirMunicipio={onAbrirMunicipio}
      onTentarDeNovo={onTentarDeNovo}
      {...props}
    />,
  );
  return { onAbrirMunicipio, onTentarDeNovo };
}

describe("PainelResultado", () => {
  it("mostra as métricas da tela 5", () => {
    montar();
    expect(screen.getByText("RELATÓRIO CONCLUÍDO")).toBeTruthy();
    expect(screen.getByRole("heading", { name: "2024 inteiro" })).toBeTruthy();
    expect(screen.getByText("27.303")).toBeTruthy();
    expect(screen.getByText("11")).toBeTruthy();
    expect(screen.getByText("38 s")).toBeTruthy();
  });

  it("ranking com os 10 primeiros; clicar na linha abre o município", () => {
    const { onAbrirMunicipio } = montar();
    const ranking = screen.getByRole("table");
    const linhas = within(ranking).getAllByRole("row").slice(1); // tira o cabeçalho
    expect(linhas).toHaveLength(10);
    expect(linhas[0]?.textContent).toContain("São Félix do Xingu");
    expect(linhas[0]?.textContent).toContain("7.356");
    // Empate em 301: os dois na posição 9.
    expect(linhas[8]?.textContent?.startsWith("9")).toBe(true);
    expect(linhas[9]?.textContent?.startsWith("9")).toBe(true);
    fireEvent.click(linhas[0]!);
    expect(onAbrirMunicipio).toHaveBeenCalledWith("1500000");
  });

  it("teclado: ↓ e ↑ andam entre as linhas do ranking e Enter abre o município", () => {
    const { onAbrirMunicipio } = montar();
    const linhas = within(screen.getByRole("table")).getAllByRole("row").slice(1);
    linhas[0]!.focus();
    fireEvent.keyDown(linhas[0]!, { key: "ArrowDown" });
    expect(document.activeElement).toBe(linhas[1]);
    fireEvent.keyDown(linhas[1]!, { key: "ArrowDown" });
    fireEvent.keyDown(linhas[2]!, { key: "ArrowUp" });
    expect(document.activeElement).toBe(linhas[1]);
    fireEvent.keyDown(linhas[1]!, { key: "Enter" });
    expect(onAbrirMunicipio).toHaveBeenCalledWith("1500001");
  });

  it("'Ver todos' mostra a tabela completa com busca (alternativa ao mapa)", () => {
    montar();
    fireEvent.click(screen.getByRole("button", { name: "Ver todos os 144 municípios" }));
    const busca = screen.getByLabelText("Buscar município");
    const tabelas = screen.getAllByRole("table");
    expect(within(tabelas[1]!).getAllByRole("row")).toHaveLength(13); // cabeçalho + 12
    fireEvent.change(busca, { target: { value: "sao felix" } });
    expect(within(tabelas[1]!).getAllByRole("row")).toHaveLength(2);
  });

  it("Baixar CSV usa o link do resultado (renovado se estiver vencendo)", async () => {
    const assign = vi.fn();
    vi.stubGlobal("location", { ...window.location, assign });
    const linksValidos = vi.fn(async () => RESULTADO);
    montar({ situacao: situacao({ linksValidos }) });
    fireEvent.click(screen.getByRole("button", { name: "Baixar CSV" }));
    await vi.waitFor(() => expect(assign).toHaveBeenCalledWith("https://s3/r.csv"));
    expect(linksValidos).toHaveBeenCalled();
    vi.unstubAllGlobals();
  });

  it("carregando: esqueletos no lugar dos números e da tabela", () => {
    montar({ situacao: situacao({ estado: "carregando", resultado: null }) });
    expect(screen.queryByText("27.303")).toBeNull();
    expect(screen.getAllByRole("row")).toHaveLength(11); // cabeçalho + 10 esqueletos
  });

  it("pedido que falhou: aviso, métricas em — e 'Tentar de novo' cria outro pedido", () => {
    const { onTentarDeNovo } = montar({
      pedido: { ...PEDIDO, status: "FALHOU", erro: { detalhe: "faltam 3 resultados" } },
      situacao: situacao({ estado: "vazio", resultado: null }),
    });
    expect(screen.getByText("O pedido falhou")).toBeTruthy();
    expect(
      screen.getByText("A consolidação não terminou. Os 144 municípios serão refeitos."),
    ).toBeTruthy();
    expect(screen.getAllByText("—")).toHaveLength(3);
    expect(screen.getAllByText("Não disponível: o pedido falhou.")).toHaveLength(3);
    fireEvent.click(screen.getByRole("button", { name: "Tentar de novo" }));
    expect(onTentarDeNovo).toHaveBeenCalledOnce();
  });

  it("resultado não carregou: aviso com Tentar de novo", () => {
    const recarregar = vi.fn();
    montar({ situacao: situacao({ estado: "erro", resultado: null, recarregar }) });
    fireEvent.click(screen.getByRole("button", { name: "Tentar de novo" }));
    expect(recarregar).toHaveBeenCalledOnce();
  });
});
