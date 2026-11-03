/** Mesmo valor de FUSO_HORARIO em @pulso/shared (não importado para não levar o zod ao bundle). */
export const FUSO = 'America/Sao_Paulo';

const moeda = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
const decimal2 = new Intl.NumberFormat('pt-BR', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});
const decimal1 = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 1 });
const hora = new Intl.DateTimeFormat('pt-BR', {
  timeZone: FUSO,
  hour: '2-digit',
  minute: '2-digit',
});

/** "R$ 1.234,56" */
export const formatarBRL = (centavos: number) => moeda.format(centavos / 100);
/** "1.234,56" (sem símbolo) */
export const formatarValor = (centavos: number) => decimal2.format(centavos / 100);
/** "12,5%" */
export const formatarPct = (pct: number) => `${decimal1.format(pct)}%`;
/** "14:32" em America/Sao_Paulo */
export const formatarHora = (iso: string) => hora.format(new Date(iso));

/** Eixo do gráfico: "500", "1,5 mil", "12 mil". */
export function formatarEixo(centavos: number): string {
  const reais = centavos / 100;
  if (reais >= 1000) return `${decimal1.format(reais / 1000)} mil`;
  return decimal1.format(reais);
}
