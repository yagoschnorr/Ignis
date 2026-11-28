// Regra de "sem resposta" (CA-4B3.4): 14 s não, 16 s sim.
import { describe, expect, it } from "vitest";
import type { Pedido } from "./types";
import {
  concluidosPorZona,
  etiquetaDaZona,
  zonaRealocando,
  zonaSemResposta,
  zonasDoPedido,
} from "./zonas";

function pedido(agoraSeg: number, mudancas: Partial<Pedido> = {}): Pedido {
  return {
    pedido_id: "p",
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
      "1500107": { az: "us-east-1a", total_focos: 10 },
      "1500131": { az: "us-east-1b", total_focos: 0 },
    },
    zonas: {
      "us-east-1a": {
        instancia_id: "i-a",
        cod_ibge: "1500107",
        nome: "Abaetetuba",
        em: "2026-11-27T12:00:10.000Z",
      },
      "us-east-1b": {
        instancia_id: "i-b",
        cod_ibge: "1500131",
        nome: "Abel Figueiredo",
        em: "2026-11-27T12:00:20.000Z",
      },
    },
    erro: null,
    servidor_agora: new Date(
      Date.parse("2026-11-27T12:00:10.000Z") + agoraSeg * 1000,
    ).toISOString(),
    leitura: "forte",
    ...mudancas,
  };
}

describe("zonaSemResposta (RF-4B3.4)", () => {
  it("14 s sem concluir município: ainda ativa", () => {
    expect(zonaSemResposta(pedido(14), "us-east-1a")).toBe(false);
  });

  it("16 s sem concluir município: sem resposta", () => {
    expect(zonaSemResposta(pedido(16), "us-east-1a")).toBe(true);
  });

  it("conta a partir do processando_em quando a zona ainda não concluiu nenhum", () => {
    const semZona = pedido(0, { zonas: {}, servidor_agora: "2026-11-27T12:00:17.000Z" });
    expect(zonaSemResposta(semZona, "us-east-1a")).toBe(true);
  });

  it("RECEBIDO nunca é sem resposta", () => {
    expect(zonaSemResposta(pedido(60, { status: "RECEBIDO" }), "us-east-1a")).toBe(false);
  });

  it("depois do fim, a zona que parou no meio continua sem resposta (não volta a 'Ativa')", () => {
    // 1a parou às 12:00:10; a 1b concluiu o último município às 12:01:08 (58 s depois).
    const concluido = pedido(600, {
      status: "CONCLUIDO",
      zonas: {
        "us-east-1a": {
          instancia_id: "i-a",
          cod_ibge: "1500107",
          nome: "Abaetetuba",
          em: "2026-11-27T12:00:10.000Z",
        },
        "us-east-1b": {
          instancia_id: "i-b",
          cod_ibge: "1500131",
          nome: "Terra Santa",
          em: "2026-11-27T12:01:08.000Z",
        },
      },
    });
    expect(zonaSemResposta(concluido, "us-east-1a")).toBe(true);
    expect(zonaSemResposta(concluido, "us-east-1b")).toBe(false);
  });

  it("depois do fim, zonas que trabalharam até o fim continuam ativas", () => {
    // 10 s de diferença entre os últimos municípios das duas: dentro dos 15 s.
    expect(zonaSemResposta(pedido(600, { status: "CONCLUIDO" }), "us-east-1a")).toBe(false);
    expect(zonaSemResposta(pedido(600, { status: "CONSOLIDANDO" }), "us-east-1b")).toBe(false);
  });
});

describe("zonaRealocando (pedido pausado, tela 4)", () => {
  it("16 s sem resposta: as tarefas estão voltando para a fila, o pedido está pausado", () => {
    expect(zonaRealocando(pedido(16), "us-east-1a")).toBe(true);
  });

  it("45 s: ainda pausado (15 s + 30 s do visibility timeout)", () => {
    expect(zonaRealocando(pedido(45), "us-east-1a")).toBe(true);
  });

  it("46 s: as tarefas já voltaram e a outra zona assumiu; continua sem resposta, mas não pausa", () => {
    expect(zonaSemResposta(pedido(46), "us-east-1a")).toBe(true);
    expect(zonaRealocando(pedido(46), "us-east-1a")).toBe(false);
  });

  it("zona ativa nunca pausa", () => {
    expect(zonaRealocando(pedido(14), "us-east-1a")).toBe(false);
  });
});

describe("zonas do pedido", () => {
  it("lista em ordem e conta os municípios de cada uma", () => {
    expect(zonasDoPedido(pedido(0))).toEqual(["us-east-1a", "us-east-1b"]);
    expect(concluidosPorZona(pedido(0))).toEqual({ "us-east-1a": 1, "us-east-1b": 1 });
  });

  it("etiqueta curta", () => {
    expect(etiquetaDaZona("us-east-1a")).toBe("1a");
    expect(etiquetaDaZona("local")).toBe("local");
  });
});
