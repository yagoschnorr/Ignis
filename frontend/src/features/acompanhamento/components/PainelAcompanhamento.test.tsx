// Tela 4: o pedido fica "Pausado" enquanto as tarefas da zona parada voltam para a
// fila (até 45 s); depois, só o cartão da zona continua "Sem resposta".
import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import type { Pedido } from "../types";
import { PainelAcompanhamento } from "./PainelAcompanhamento";

afterEach(cleanup);

function pedidoComZonaParadaHa(segundos: number): Pedido {
  const parada = Date.parse("2026-11-27T12:00:10.000Z");
  return {
    pedido_id: "8c21aaaa-2222-5333-8444-555555555555",
    status: "PROCESSANDO",
    data_inicio: "2024-01-01",
    data_fim: "2024-12-31",
    satelite: "referencia",
    criado_em: "2026-11-27T12:00:00.000Z",
    processando_em: "2026-11-27T12:00:01.000Z",
    concluido_em: null,
    duracao_s: null,
    progresso: { concluidos: 2, total: 144 },
    municipios_concluidos: ["1500107", "1500131"],
    municipios: {
      "1500107": { az: "us-east-1a", total_focos: 1 },
      "1500131": { az: "us-east-1b", total_focos: 1 },
    },
    zonas: {
      "us-east-1a": {
        instancia_id: "i-a",
        cod_ibge: "1500107",
        nome: "Abaetetuba",
        em: new Date(parada).toISOString(),
      },
      // A 1b concluiu um município agora há pouco: está ativa.
      "us-east-1b": {
        instancia_id: "i-b",
        cod_ibge: "1500131",
        nome: "Terra Santa",
        em: new Date(parada + (segundos - 1) * 1000).toISOString(),
      },
    },
    erro: null,
    servidor_agora: new Date(parada + segundos * 1000).toISOString(),
    leitura: "forte",
  };
}

function montar(pedido: Pedido) {
  render(
    <PainelAcompanhamento
      pedidoId={pedido.pedido_id}
      situacao={{ pedido, erro: null }}
      aberto
      onRecolher={() => undefined}
      onReabrir={() => undefined}
    />,
  );
}

describe("PainelAcompanhamento: zona parada", () => {
  it("20 s: pedido pausado, aviso flutuante e alerta no cartão", () => {
    montar(pedidoComZonaParadaHa(20));
    expect(screen.getByText("Pausado")).toBeTruthy();
    expect(screen.getByText("A zona us-east-1a parou de responder")).toBeTruthy();
    const cartao = screen.getByRole("article", { name: "Zona us-east-1a" });
    expect(within(cartao).getByText("Sem resposta")).toBeTruthy();
    expect(within(cartao).getByText(/As tarefas dela voltam para a fila/)).toBeTruthy();
  });

  it("50 s: a outra zona já assumiu; sem Pausado e sem aviso, o cartão continua Sem resposta", () => {
    montar(pedidoComZonaParadaHa(50));
    expect(screen.queryByText("Pausado")).toBeNull();
    expect(screen.queryByText("A zona us-east-1a parou de responder")).toBeNull();
    const cartao = screen.getByRole("article", { name: "Zona us-east-1a" });
    expect(within(cartao).getByText("Sem resposta")).toBeTruthy();
    expect(within(cartao).queryByText(/As tarefas dela voltam para a fila/)).toBeNull();
    expect(screen.getByText(/Faltam 142 municípios/)).toBeTruthy();
  });
});
