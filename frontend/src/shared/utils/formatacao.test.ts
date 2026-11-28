import { describe, expect, it } from "vitest";
import {
  formatarData,
  formatarDataDoPeriodo,
  formatarDataHora,
  formatarDuracao,
  formatarHora,
  formatarInteiro,
  formatarPeriodo,
  formatarPorcentagem,
  formatarRelativo,
} from "./formatacao";

describe("formatação pt-BR", () => {
  it("inteiro com ponto de milhar", () => {
    expect(formatarInteiro(12487)).toBe("12.487");
    expect(formatarInteiro(56068)).toBe("56.068");
    expect(formatarInteiro(0)).toBe("0");
  });

  it("porcentagem arredondada", () => {
    expect(formatarPorcentagem(87 / 144)).toBe("60%");
  });

  it("datas no horário de Belém (UTC−3)", () => {
    // 02:30 UTC de 01/01/2025 ainda é 31/12/2024 em Belém.
    expect(formatarData("2025-01-01T02:30:00.000Z")).toBe("31/12/2024");
    expect(formatarDataHora("2024-09-30T15:41:00.000Z")).toBe("30/09/2024 12:41");
    expect(formatarHora("2024-09-30T15:41:00.000Z")).toBe("12:41");
  });

  it("data do período não passa por fuso", () => {
    expect(formatarDataDoPeriodo("2024-03-01")).toBe("01/03/2024");
    expect(formatarPeriodo("2024-01-01", "2024-12-31")).toBe("01/01/2024 – 31/12/2024");
  });

  it("duração", () => {
    expect(formatarDuracao(38)).toBe("38 s");
    expect(formatarDuracao(72)).toBe("1 min 12 s");
    expect(formatarDuracao(120)).toBe("2 min");
  });

  it("relativo", () => {
    expect(formatarRelativo(2)).toBe("há 2 s");
    expect(formatarRelativo(180)).toBe("há 3 min");
    expect(formatarRelativo(7300)).toBe("há 2 h");
  });
});

describe("datas de controle", () => {
  it("hoje em Belém, mesmo quando em UTC já é o dia seguinte", async () => {
    const { hojeEmBelem, segundosEntre } = await import("./formatacao");
    expect(hojeEmBelem(new Date("2026-11-28T02:00:00Z"))).toBe("2026-11-27");
    expect(segundosEntre("2026-11-27T12:00:00.000Z", "2026-11-27T12:00:16.000Z")).toBe(16);
  });
});
