import { describe, expect, it } from "vitest";
import { montarRanking, posicaoNoRanking } from "./ranking";

const municipio = (cod: string, nome: string, total: number) => ({
  cod_ibge: cod,
  nome,
  total_focos: total,
  focos_por_mes: {},
  mapa_url: "u",
});

describe("ranking", () => {
  it("ordena por focos e, no empate, por nome; empate fica na mesma posição", () => {
    const ranking = montarRanking([
      municipio("1", "Itaituba", 988),
      municipio("2", "Altamira", 1611),
      municipio("3", "Aveiro", 301),
      municipio("4", "Óbidos", 301),
      municipio("5", "Belém", 9),
    ]);
    expect(ranking.map((linha) => [linha.posicao, linha.nome])).toEqual([
      [1, "Altamira"],
      [2, "Itaituba"],
      [3, "Aveiro"],
      [3, "Óbidos"],
      [5, "Belém"],
    ]);
  });

  it("posição de um município", () => {
    const lista = [
      municipio("1500602", "Altamira", 1611),
      municipio("1507300", "São Félix do Xingu", 7356),
    ];
    expect(posicaoNoRanking(lista, "1500602")).toBe(2);
    expect(posicaoNoRanking(lista, "9999999")).toBeNull();
  });
});
