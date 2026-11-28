// Comportamento do layout: rotas por hash, trilho, painéis e Esc. As features
// mapa e acompanhamento são trocadas por versões falsas: aqui só interessa o
// que o app/ faz com elas. A feature novo-relatorio é a real.
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { SituacaoAcompanhamento } from "@/features/acompanhamento";
import type { SituacaoMapaPublico } from "@/features/mapa";
import { App } from "./App";

const ID = "8c21aaaa-2222-5333-8444-555555555555";

const estado: { publico: SituacaoMapaPublico; acompanhamento: SituacaoAcompanhamento } = {
  publico: { estado: "vazio", publico: null, dados: null, erro: null, atualizando: false },
  acompanhamento: { pedido: null, erro: null },
};

vi.mock("@/features/mapa", () => ({
  MapaPara: (props: { painel: string; tituloLegenda: string; andamento: object | null }) => (
    <div
      data-testid="mapa"
      data-painel={props.painel}
      data-legenda={props.tituloLegenda}
      data-andamento={props.andamento ? Object.keys(props.andamento).length : "nenhum"}
    />
  ),
  CartaoMapaPublico: ({
    estado: e,
    onGerarPrimeiro,
  }: {
    estado: string;
    onGerarPrimeiro: () => void;
  }) => (
    <section aria-label="Mapa público">
      {e === "vazio" ? <button onClick={onGerarPrimeiro}>Gerar o primeiro relatório</button> : e}
    </section>
  ),
  useMapaPublico: () => ({ ...estado.publico, atualizar: () => undefined }),
  useMapaDoPedido: () => ({ estado: "vazio", dados: null, erro: null }),
  classe: () => -1,
  descricaoDaClasse: () => null,
  tokenDaClasse: () => "--map-sem-focos",
  FAIXAS: [],
}));

vi.mock("@/features/acompanhamento", async (original) => {
  const real = await original<typeof import("@/features/acompanhamento")>();
  return {
    ...real,
    useAcompanhamento: () => estado.acompanhamento,
    PainelAcompanhamento: ({ pedidoId }: { pedidoId: string }) => (
      <h2 tabIndex={-1}>Pedido {pedidoId}</h2>
    ),
  };
});

beforeEach(() => {
  // Painéis reais (histórico, resultado) chamam a API: aqui ela responde 404 na hora.
  vi.stubGlobal(
    "fetch",
    vi.fn(
      async () =>
        new Response(JSON.stringify({ codigo: "nao_encontrado", detalhe: "teste" }), {
          status: 404,
        }),
    ),
  );
  window.location.hash = "";
  localStorage.clear();
  estado.publico = { estado: "vazio", publico: null, dados: null, erro: null, atualizando: false };
  estado.acompanhamento = { pedido: null, erro: null };
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const itemDoTrilho = (nome: string) =>
  within(screen.getByRole("navigation", { name: "Navegação principal" })).getByRole("button", {
    name: nome,
  });
const botaoDaBarra = (nome: string) =>
  within(screen.getByRole("banner")).getByRole("button", { name: nome });

function pedidoCom(
  status: string,
  municipios: Record<string, { az: string; total_focos: number }> = {},
) {
  return {
    pedido_id: ID,
    status,
    data_inicio: "2024-01-01",
    data_fim: "2024-12-31",
    satelite: "referencia",
    criado_em: "2026-11-27T12:00:00.000Z",
    processando_em: "2026-11-27T12:00:01.000Z",
    concluido_em: null,
    duracao_s: null,
    progresso: { concluidos: Object.keys(municipios).length, total: 144 },
    municipios_concluidos: Object.keys(municipios),
    municipios,
    zonas: {},
    erro: null,
    servidor_agora: "2026-11-27T12:00:02.000Z",
    leitura: "forte",
  } as SituacaoAcompanhamento["pedido"];
}

describe("layout do Ignis", () => {
  it("abre na tela 1: Mapa ativo, sem painel, cartão do mapa público e mapa com painel fechado", () => {
    render(<App />);
    expect(itemDoTrilho("Mapa").getAttribute("aria-current")).toBe("page");
    expect(screen.queryByRole("heading", { level: 2 })).toBeNull();
    expect(screen.getByRole("region", { name: "Mapa público" })).toBeTruthy();
    expect(screen.getByTestId("mapa").dataset.painel).toBe("fechado");
  });

  it("Novo abre o formulário real, muda a rota e passa o mapa para 'Último relatório'", () => {
    render(<App />);
    fireEvent.click(itemDoTrilho("Novo"));
    expect(screen.getByRole("heading", { name: "Escolha o período" })).toBeTruthy();
    expect(screen.getByLabelText("Data de início")).toBeTruthy();
    expect(window.location.hash).toBe("#/novo");
    expect(screen.getByTestId("mapa").dataset.legenda).toBe("Último relatório");
    // Na tela 2 a ação da barra é "Histórico".
    expect(botaoDaBarra("Histórico")).toBeTruthy();
  });

  it("clicar de novo no item ativo recolhe; a aba reabre", () => {
    render(<App />);
    fireEvent.click(itemDoTrilho("Novo"));
    fireEvent.click(itemDoTrilho("Novo"));
    expect(screen.queryByRole("heading", { name: "Escolha o período" })).toBeNull();
    expect(screen.getByTestId("mapa").dataset.painel).toBe("fechado");
    fireEvent.click(screen.getByRole("button", { name: "Abrir o painel Novo relatório" }));
    expect(screen.getByRole("heading", { name: "Escolha o período" })).toBeTruthy();
  });

  it("Esc recolhe o painel e devolve o foco ao item do trilho; Esc já usado pelo mapa não", () => {
    render(<App />);
    fireEvent.click(itemDoTrilho("Histórico"));
    expect(screen.getByTestId("mapa").dataset.painel).toBe("largo");

    const usadoPeloMapa = new KeyboardEvent("keydown", { key: "Escape", cancelable: true });
    usadoPeloMapa.preventDefault();
    document.dispatchEvent(usadoPeloMapa);
    expect(screen.getByRole("heading", { name: "Pedidos" })).toBeTruthy();

    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("heading", { name: "Pedidos" })).toBeNull();
    expect(document.activeElement).toBe(itemDoTrilho("Histórico"));
  });

  it("rota #/pedidos/<id> ao carregar: painel do pedido e mapa com o andamento", () => {
    window.location.hash = `#/pedidos/${ID}`;
    estado.acompanhamento = {
      pedido: pedidoCom("PROCESSANDO", { "1500107": { az: "us-east-1a", total_focos: 3 } }),
      erro: null,
    };
    render(<App />);
    expect(screen.getByRole("heading", { name: `Pedido ${ID}` })).toBeTruthy();
    expect(itemDoTrilho("Pedido").getAttribute("aria-current")).toBe("page");
    expect(screen.getByTestId("mapa").dataset.andamento).toBe("1");
    const barra = screen.getByRole("banner");
    expect(barra.textContent).toContain("Pedido #8c21 · 1 de 144");
    expect(within(barra).getByText("Processando")).toBeTruthy();
  });

  it("pedido rodando acende o ponto do item Pedido no trilho", () => {
    window.location.hash = `#/pedidos/${ID}`;
    estado.acompanhamento = { pedido: pedidoCom("PROCESSANDO"), erro: null };
    const { container } = render(<App />);
    const item = itemDoTrilho("Pedido");
    expect(item.querySelector("[class*='andamento']")).toBeTruthy();
    expect(container).toBeTruthy();
  });

  it("estado vazio: 'Gerar o primeiro relatório' abre o Novo relatório", () => {
    render(<App />);
    fireEvent.click(screen.getByRole("button", { name: "Gerar o primeiro relatório" }));
    expect(screen.getByRole("heading", { name: "Escolha o período" })).toBeTruthy();
  });
});

describe("telas da 4B.4", () => {
  it("pedido CONCLUIDO na rota: painel do resultado em vez do acompanhamento", () => {
    window.location.hash = `#/pedidos/${ID}`;
    estado.acompanhamento = { pedido: pedidoCom("CONCLUIDO"), erro: null };
    render(<App />);
    expect(screen.getByText("RELATÓRIO CONCLUÍDO")).toBeTruthy();
    expect(screen.queryByRole("heading", { name: `Pedido ${ID}` })).toBeNull();
  });

  it("rota do município: painel MUNICÍPIO com o item Mapa ativo; Esc volta ao pedido", () => {
    window.location.hash = `#/pedidos/${ID}/municipios/1500602`;
    estado.acompanhamento = { pedido: pedidoCom("CONCLUIDO"), erro: null };
    render(<App />);
    expect(screen.getByText("MUNICÍPIO")).toBeTruthy();
    expect(itemDoTrilho("Mapa").getAttribute("aria-current")).toBe("page");
    fireEvent.keyDown(document, { key: "Escape" });
    expect(window.location.hash).toBe(`#/pedidos/${ID}`);
  });

  it("histórico: painel largo com a faixa informativa", () => {
    render(<App />);
    fireEvent.click(itemDoTrilho("Histórico"));
    expect(
      screen.getByText(
        "A lista pode levar alguns segundos para atualizar depois de um pedido novo.",
      ),
    ).toBeTruthy();
    expect(screen.getByTestId("mapa").dataset.painel).toBe("largo");
  });

  it("servidor fora: a barra mostra 'Sem conexão com o servidor' e 'Tentar de novo'", () => {
    estado.publico = {
      estado: "erro",
      publico: null,
      dados: null,
      erro: Object.assign(new Error("x"), {
        status: 503,
        codigo: "x",
        detalhe: "y",
        tentativas: 4,
        indisponivel: true,
      }) as never,
      atualizando: false,
    };
    render(<App />);
    const barra = screen.getByRole("banner");
    expect(within(barra).getByText("Sem conexão com o servidor")).toBeTruthy();
    expect(within(barra).getByRole("button", { name: "Tentar de novo" })).toBeTruthy();
    expect(screen.getByTestId("mapa").dataset.legenda).toBe("Último mapa carregado");
  });
});
