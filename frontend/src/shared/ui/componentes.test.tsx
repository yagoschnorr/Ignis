// Estados dos componentes do design system (RF-4B1.3).
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  Aviso,
  AvisoAtualizacao,
  BarraProgresso,
  Botao,
  CampoData,
  CartaoMetrica,
  SeloStatus,
} from "./index";

afterEach(cleanup);

describe("Botao", () => {
  it("carregando: mostra o gerúndio, marca aria-busy e ignora o clique", () => {
    const clique = vi.fn();
    render(
      <Botao carregando textoCarregando="Enviando pedido…" onClick={clique}>
        Gerar relatório
      </Botao>,
    );
    const botao = screen.getByRole("button", { name: "Enviando pedido…" });
    expect(botao.getAttribute("aria-busy")).toBe("true");
    fireEvent.click(botao);
    expect(clique).not.toHaveBeenCalled();
  });

  it("desabilitado não dispara o clique", () => {
    const clique = vi.fn();
    render(
      <Botao disabled onClick={clique}>
        Gerar relatório
      </Botao>,
    );
    fireEvent.click(screen.getByRole("button", { name: "Gerar relatório" }));
    expect(clique).not.toHaveBeenCalled();
  });
});

describe("SeloStatus", () => {
  it.each([
    ["RECEBIDO", "Recebido"],
    ["PROCESSANDO", "Processando"],
    ["CONSOLIDANDO", "Consolidando"],
    ["CONCLUIDO", "Concluído"],
    ["FALHOU", "Falhou"],
    ["PAUSADO", "Pausado"],
  ] as const)("%s → %s", (tipo, texto) => {
    render(<SeloStatus tipo={tipo} />);
    expect(screen.getByText(texto)).toBeTruthy();
  });

  it("ao vivo usa role=status", () => {
    render(<SeloStatus tipo="PROCESSANDO" aoVivo />);
    expect(screen.getByRole("status").textContent).toBe("Processando");
  });
});

describe("CartaoMetrica", () => {
  it("formata o número em pt-BR", () => {
    render(<CartaoMetrica rotulo="Focos" valor={12487} contexto="no Pará" />);
    expect(screen.getByText("12.487")).toBeTruthy();
  });

  it("valor desconhecido mostra — e o motivo, nunca 0", () => {
    render(<CartaoMetrica rotulo="Focos" valor={null} erro="Não disponível: o pedido falhou." />);
    expect(screen.getByText("—")).toBeTruthy();
    expect(screen.queryByText("0")).toBeNull();
    expect(screen.getByText("Não disponível: o pedido falhou.")).toBeTruthy();
  });
});

describe("BarraProgresso", () => {
  it("mostra x de 144, a porcentagem e os valores ARIA", () => {
    render(
      <BarraProgresso
        concluidos={87}
        segmentos={[
          { rotulo: "us-east-1a", valor: 45, cor: "a" },
          { rotulo: "us-east-1b", valor: 42, cor: "b" },
        ]}
        nota="Faltam 57 municípios."
      />,
    );
    const barra = screen.getByRole("progressbar");
    expect(barra.getAttribute("aria-valuenow")).toBe("87");
    expect(barra.getAttribute("aria-valuetext")).toBe("87 de 144 municípios");
    expect(screen.getByText("60%")).toBeTruthy();
    expect(screen.getByText("Faltam 57 municípios.")).toBeTruthy();
  });

  it("RECEBIDO (sem contagem): — e barra indeterminada", () => {
    render(<BarraProgresso concluidos={null} estado="carregando" />);
    expect(screen.getByText("—")).toBeTruthy();
    expect(screen.getByRole("progressbar").getAttribute("aria-valuenow")).toBeNull();
  });
});

describe("CampoData", () => {
  it("erro fica ligado ao campo por aria-describedby", () => {
    render(
      <CampoData
        id="fim"
        rotulo="Data de fim"
        valor="2024-01-01"
        onChange={() => undefined}
        erro="A data de fim precisa ser depois da data de início."
      />,
    );
    const campo = screen.getByLabelText("Data de fim");
    expect(campo.getAttribute("aria-invalid")).toBe("true");
    expect(campo.getAttribute("aria-describedby")).toBe("fim-erro");
  });
});

describe("Aviso", () => {
  it("tem role=alert, mostra o código técnico e o botão Tentar de novo", () => {
    const tentar = vi.fn();
    render(
      <Aviso
        titulo="Servidor indisponível"
        texto="Não conseguimos falar com o Ignis agora."
        onTentarDeNovo={tentar}
        codigo="HTTP 503 · 3ª tentativa"
      />,
    );
    expect(screen.getByRole("alert")).toBeTruthy();
    expect(screen.getByText("HTTP 503 · 3ª tentativa")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Tentar de novo" }));
    expect(tentar).toHaveBeenCalledOnce();
  });
});

describe("AvisoAtualizacao (faixas do handoff 2.14)", () => {
  it.each([
    [30, "Atualizado agora", false],
    [130, "Atualizado há 2 min", false],
    [200, "Atualizado há 3 min", true],
    [3700, "Atualizado há 1 h", true],
  ])("%i s → %s", (segundos, texto, temAtualizar) => {
    render(<AvisoAtualizacao idadeSegundos={segundos} onAtualizar={() => undefined} />);
    expect(screen.getByRole("status").textContent?.startsWith(texto)).toBe(true);
    expect(screen.queryByRole("button", { name: "Atualizar" }) !== null).toBe(temAtualizar);
  });

  it("falha ao atualizar: 'Não atualizou' + Tentar de novo", () => {
    render(<AvisoAtualizacao idadeSegundos={720} falhou onAtualizar={() => undefined} />);
    expect(screen.getByRole("status").textContent).toContain("Não atualizou há 12 min");
    expect(screen.getByRole("button", { name: "Tentar de novo" })).toBeTruthy();
  });
});
