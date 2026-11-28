// Hooks do mapa com fetch simulado (RF-4B2.6, item 7 do prompt da 4B.2).
import { cleanup, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useMapaDoPedido } from "./useMapaDoPedido";
import { useMapaPublico } from "./useMapaPublico";

const PUBLICO = {
  pedido_id: "8b07aaaa-2222-5333-8444-555555555555",
  data_inicio: "2024-01-01",
  data_fim: "2024-12-31",
  concluido_em: "2026-11-27T12:00:48.200Z",
  total_focos: 56068,
  municipios_com_focos: 139,
  mapa_png_url: "https://s3.exemplo/publico/mapa_atual.png?assinatura",
  municipios_geojson_url: "https://s3.exemplo/municipios_contagem.geojson?assinatura",
  focos_geojson_url: "https://s3.exemplo/focos.geojson?assinatura",
  gerado_em: "2026-11-27T12:01:00.000Z",
  max_idade_s: 60,
};
const MUNICIPIOS = {
  type: "FeatureCollection",
  features: [
    {
      type: "Feature",
      properties: { cod_ibge: "1507300", nome: "São Félix do Xingu", total_focos: 7356 },
      geometry: null,
    },
  ],
};
const FOCOS = {
  type: "FeatureCollection",
  features: [
    {
      type: "Feature",
      properties: { data_local: "2024-07-01T15:00:00", cod_ibge: "1507300" },
      geometry: { type: "Point", coordinates: [-52, -6] },
    },
  ],
};

type Rota = (url: string) => { status: number; corpo: unknown };

/** fetch falso que responde conforme a URL e guarda as URLs pedidas. */
function simularFetch(rota: Rota) {
  const urls: string[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string) => {
      urls.push(url);
      const { status, corpo } = rota(url);
      return new Response(JSON.stringify(corpo), { status });
    }),
  );
  return urls;
}

const rotaNormal: Rota = (url) => {
  if (url === "/mapa-publico") return { status: 200, corpo: PUBLICO };
  if (url.includes("municipios_contagem")) return { status: 200, corpo: MUNICIPIOS };
  if (url.includes("focos.geojson")) return { status: 200, corpo: FOCOS };
  return { status: 404, corpo: { codigo: "nao_previsto", detalhe: url } };
};

beforeEach(() => vi.unstubAllGlobals());
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("useMapaPublico", () => {
  it("carrega o mapa público e os dois GeoJSON", async () => {
    const urls = simularFetch(rotaNormal);
    const { result } = renderHook(() => useMapaPublico());
    expect(result.current.estado).toBe("carregando");
    await waitFor(() => expect(result.current.estado).toBe("pronto"));
    expect(result.current.publico?.total_focos).toBe(56068);
    expect(result.current.dados?.municipios.features[0]?.properties.nome).toBe(
      "São Félix do Xingu",
    );
    expect(result.current.dados?.focos.features).toHaveLength(1);
    expect(urls).toEqual([
      "/mapa-publico",
      PUBLICO.municipios_geojson_url,
      PUBLICO.focos_geojson_url,
    ]);
  });

  it("sem pedido concluído (404 sem_mapa_publico): estado vazio", async () => {
    simularFetch(() => ({
      status: 404,
      corpo: { codigo: "sem_mapa_publico", detalhe: "Ainda não há pedido concluído." },
    }));
    const { result } = renderHook(() => useMapaPublico());
    await waitFor(() => expect(result.current.estado).toBe("vazio"));
    expect(result.current.dados).toBeNull();
  });

  it("atualizar com o mesmo pedido não baixa os GeoJSON de novo", async () => {
    const urls = simularFetch(rotaNormal);
    const { result } = renderHook(() => useMapaPublico());
    await waitFor(() => expect(result.current.estado).toBe("pronto"));
    result.current.atualizar();
    await waitFor(() => expect(urls.filter((url) => url === "/mapa-publico")).toHaveLength(2));
    await waitFor(() => expect(result.current.atualizando).toBe(false));
    expect(urls.filter((url) => url.includes(".geojson"))).toHaveLength(2);
  });

  it("falha numa atualização mantém o mapa anterior, com o erro", async () => {
    let falhar = false;
    simularFetch((url) =>
      falhar ? { status: 400, corpo: { codigo: "x", detalhe: "y" } } : rotaNormal(url),
    );
    const { result } = renderHook(() => useMapaPublico());
    await waitFor(() => expect(result.current.estado).toBe("pronto"));
    falhar = true;
    result.current.atualizar();
    await waitFor(() => expect(result.current.erro).not.toBeNull());
    expect(result.current.estado).toBe("pronto");
    expect(result.current.dados).not.toBeNull();
  });

  it("primeira carga com erro: estado erro", async () => {
    simularFetch(() => ({ status: 400, corpo: { codigo: "parametro_invalido", detalhe: "x" } }));
    const { result } = renderHook(() => useMapaPublico());
    await waitFor(() => expect(result.current.estado).toBe("erro"));
    expect(result.current.erro?.codigo).toBe("parametro_invalido");
  });
});

describe("useMapaDoPedido", () => {
  const ID = "11111111-2222-5333-8444-555555555555";

  it("sem pedido: vazio, sem chamar a API", () => {
    const urls = simularFetch(rotaNormal);
    const { result } = renderHook(() => useMapaDoPedido(null));
    expect(result.current.estado).toBe("vazio");
    expect(urls).toEqual([]);
  });

  it("pedido concluído: baixa os dois GeoJSON pelos links do C-6.5", async () => {
    const urls = simularFetch((url) =>
      url === `/relatorios/${ID}/mapa`
        ? {
            status: 200,
            corpo: {
              pedido_id: ID,
              municipios_geojson_url: PUBLICO.municipios_geojson_url,
              focos_geojson_url: PUBLICO.focos_geojson_url,
              links_expiram_em: "x",
            },
          }
        : rotaNormal(url),
    );
    const { result } = renderHook(() => useMapaDoPedido(ID));
    expect(result.current.estado).toBe("carregando");
    await waitFor(() => expect(result.current.estado).toBe("pronto"));
    expect(result.current.dados?.focos.features).toHaveLength(1);
    expect(urls[0]).toBe(`/relatorios/${ID}/mapa`);
  });

  it("pedido não concluído (409): erro com o código da API", async () => {
    simularFetch(() => ({
      status: 409,
      corpo: { codigo: "pedido_nao_concluido", detalhe: "O pedido está em PROCESSANDO" },
    }));
    const { result } = renderHook(() => useMapaDoPedido(ID));
    await waitFor(() => expect(result.current.estado).toBe("erro"));
    expect(result.current.erro?.codigo).toBe("pedido_nao_concluido");
  });
});
