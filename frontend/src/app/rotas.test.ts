import { describe, expect, it } from "vitest";
import { hashDaRota, lerRota } from "./rotas";

const ID = "8c21aaaa-2222-5333-8444-555555555555";

describe("rotas por hash (D-4B3.2)", () => {
  it.each([
    ["", { tela: "inicio" }],
    ["#/", { tela: "inicio" }],
    ["#/novo", { tela: "novo" }],
    ["#/historico", { tela: "historico" }],
    [`#/pedidos/${ID}`, { tela: "pedido", pedidoId: ID }],
    ["#/pedidos/nao-e-um-id", { tela: "inicio" }],
    [`#/pedidos/${ID}/municipios/1500602`, { tela: "municipio", pedidoId: ID, codIbge: "1500602" }],
  ])("%s", (hash, rota) => {
    expect(lerRota(hash)).toEqual(rota);
  });

  it("ida e volta", () => {
    expect(lerRota(hashDaRota({ tela: "pedido", pedidoId: ID }))).toEqual({
      tela: "pedido",
      pedidoId: ID,
    });
  });
});
