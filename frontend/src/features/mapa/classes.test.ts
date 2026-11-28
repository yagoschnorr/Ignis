// CA-4B2.4: classificação nos valores-limite das classes do coroplético.
import { describe, expect, it } from "vitest";
import { classe, descricaoDaClasse, tokenDaClasse } from "./classes";

describe("classes do coroplético", () => {
  it.each([
    [0, -1],
    [1, 0],
    [25, 0],
    [26, 1],
    [100, 1],
    [101, 2],
    [250, 2],
    [251, 3],
    [500, 3],
    [501, 4],
    [1000, 4],
    [1001, 5],
    [7356, 5],
  ])("%i focos → classe %i", (focos, esperado) => {
    expect(classe(focos)).toBe(esperado);
  });

  it("cor de cada classe vem dos tokens do mapa", () => {
    expect(tokenDaClasse(0)).toBe("--map-sem-focos");
    expect(tokenDaClasse(25)).toBe("--map-c1");
    expect(tokenDaClasse(1001)).toBe("--map-c6");
  });

  it("descrição usada no popup", () => {
    expect(descricaoDaClasse(1611)).toBe("Classe 6 · mais de 1.000");
    expect(descricaoDaClasse(30)).toBe("Classe 2 · 26 – 100");
    expect(descricaoDaClasse(0)).toBeNull();
  });
});
