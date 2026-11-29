import { afterEach, describe, expect, it, vi } from "vitest";
import { novaChaveIdempotencia } from "./chave";

const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

describe("novaChaveIdempotencia", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("gera um UUID versão 4", () => {
    expect(novaChaveIdempotencia()).toMatch(UUID_V4);
  });

  it("gera uma chave diferente a cada chamada", () => {
    const chaves = new Set(Array.from({ length: 200 }, () => novaChaveIdempotencia()));
    expect(chaves.size).toBe(200);
  });

  it("funciona em página HTTP, onde crypto.randomUUID não existe", () => {
    // Página não segura: o navegador oferece getRandomValues, mas não randomUUID.
    const original = globalThis.crypto;
    vi.stubGlobal("crypto", {
      getRandomValues: original.getRandomValues.bind(original),
    });
    expect("randomUUID" in globalThis.crypto).toBe(false);
    expect(novaChaveIdempotencia()).toMatch(UUID_V4);
  });
});
