/**
 * Formatação pt-BR do handoff (seção 1, "Formatação"). Datas e horas SEMPRE no
 * horário de Belém (America/Belem, UTC−3), como o período dos pedidos (D-1.3).
 */

const FUSO = "America/Belem";

/** 12487 -> "12.487" */
export function formatarInteiro(n: number): string {
  return n.toLocaleString("pt-BR");
}

/** Porcentagem arredondada: 0.6 -> "60%" */
export function formatarPorcentagem(fracao: number): string {
  return `${Math.round(fracao * 100)}%`;
}

const formatoData = new Intl.DateTimeFormat("pt-BR", {
  timeZone: FUSO,
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
});

const formatoDataHora = new Intl.DateTimeFormat("pt-BR", {
  timeZone: FUSO,
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
});

const formatoHora = new Intl.DateTimeFormat("pt-BR", {
  timeZone: FUSO,
  hour: "2-digit",
  minute: "2-digit",
});

/**
 * "2024-03-01" (data do período, já em Belém) -> "01/03/2024".
 * Não passa por Date: "2024-03-01" seria lido como meia-noite UTC, que ainda
 * é 29/02 em Belém.
 */
export function formatarDataDoPeriodo(aaaaMmDd: string): string {
  const [ano, mes, dia] = aaaaMmDd.split("-");
  return `${dia}/${mes}/${ano}`;
}

/** Instante ISO em UTC ("…Z") -> "dd/mm/aaaa" em Belém. */
export function formatarData(instante: string | Date): string {
  return formatoData.format(new Date(instante));
}

/** Instante ISO em UTC -> "dd/mm/aaaa hh:mm" em Belém. */
export function formatarDataHora(instante: string | Date): string {
  return formatoDataHora.format(new Date(instante)).replace(",", "");
}

/** Instante ISO em UTC -> "hh:mm" em Belém. */
export function formatarHora(instante: string | Date): string {
  return formatoHora.format(new Date(instante));
}

/** "2024-01-01", "2024-12-31" -> "01/01/2024 – 31/12/2024" (travessão com espaços). */
export function formatarPeriodo(inicio: string, fim: string): string {
  return `${formatarDataDoPeriodo(inicio)} – ${formatarDataDoPeriodo(fim)}`;
}

/** Duração em segundos: 38 -> "38 s"; 72 -> "1 min 12 s"; 120 -> "2 min". */
export function formatarDuracao(segundos: number): string {
  const total = Math.round(segundos);
  if (total < 60) return `${total} s`;
  const minutos = Math.floor(total / 60);
  const resto = total % 60;
  return resto ? `${minutos} min ${resto} s` : `${minutos} min`;
}

/**
 * Tempo relativo, a partir da diferença em segundos: "há 2 s", "há 3 min", "há 2 h".
 * Use o relógio do servidor (servidor_agora, C-6.2) para não depender do relógio do navegador.
 */
export function formatarRelativo(segundos: number): string {
  const s = Math.max(0, Math.floor(segundos));
  if (s < 60) return `há ${s} s`;
  if (s < 3600) return `há ${Math.floor(s / 60)} min`;
  return `há ${Math.floor(s / 3600)} h`;
}

const formatoIso = new Intl.DateTimeFormat("en-CA", {
  timeZone: FUSO,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

/** Data de hoje no horário de Belém, no formato do contrato (AAAA-MM-DD). */
export function hojeEmBelem(agora: Date = new Date()): string {
  return formatoIso.format(agora);
}

/** Diferença em segundos entre dois instantes ISO (b − a). */
export function segundosEntre(a: string, b: string): number {
  return (new Date(b).getTime() - new Date(a).getTime()) / 1000;
}

/** "2024 inteiro" quando o período é um ano completo; senão, as duas datas (telas 3 e 5). */
export function formatarTituloDoPeriodo(inicio: string, fim: string): string {
  const ano = inicio.slice(0, 4);
  if (inicio === `${ano}-01-01` && fim === `${ano}-12-31`) return `${ano} inteiro`;
  return formatarPeriodo(inicio, fim);
}

/** Id curto do pedido, como nas telas: "#8c21". */
export function formatarIdCurto(pedidoId: string): string {
  return `#${pedidoId.slice(0, 4)}`;
}
