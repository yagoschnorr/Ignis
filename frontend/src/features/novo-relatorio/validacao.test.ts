// Validação do formulário (item 5 do prompt da 4B.3, RF-4B3.2).
import { describe, expect, it } from "vitest";
import { MENSAGENS, resumoDosErros, validarPeriodo } from "./validacao";

const HOJE = "2026-11-28";

describe("validarPeriodo", () => {
  it("2024 inteiro é válido", () => {
    expect(validarPeriodo("2024-01-01", "2024-12-31", HOJE)).toEqual({});
  });

  it("um dia só (início igual ao fim) é válido: as datas são inclusivas", () => {
    expect(validarPeriodo("2024-07-01", "2024-07-01", HOJE)).toEqual({});
  });

  it("campos vazios", () => {
    expect(validarPeriodo("", "", HOJE)).toEqual({
      inicio: MENSAGENS.inicioVazio,
      fim: MENSAGENS.fimVazio,
    });
  });

  it("fim antes do início: o erro fica no campo de fim (tela 8a)", () => {
    expect(validarPeriodo("2024-12-31", "2024-01-01", HOJE)).toEqual({ fim: MENSAGENS.fimAntes });
  });

  it("fora dos anos disponíveis (2003 a 2025)", () => {
    expect(validarPeriodo("2002-12-01", "2003-01-31", HOJE)).toEqual({
      inicio: MENSAGENS.foraDosAnos,
    });
    expect(validarPeriodo("2025-12-01", "2026-01-31", HOJE).fim).toBe(MENSAGENS.foraDosAnos);
  });

  it("fim no futuro", () => {
    expect(validarPeriodo("2025-01-01", "2026-12-31", HOJE).fim).toBe(MENSAGENS.futuro);
  });

  it("data que não existe", () => {
    expect(validarPeriodo("2024-02-30", "2024-03-31", HOJE).inicio).toBe(MENSAGENS.invalida);
  });

  it("resumo no singular e no plural", () => {
    expect(resumoDosErros(1)).toBe("Corrija 1 campo para gerar o relatório.");
    expect(resumoDosErros(2)).toBe("Corrija 2 campos para gerar o relatório.");
  });
});
