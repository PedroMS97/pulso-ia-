/** Formatação pt-BR usada nos textos do Pulso (sem `float` para dinheiro). */
import { FUSO_HORARIO, type DataLocal, type MetodoPagamento, type TipoLoja } from '../tipos.js';

/** `118500` → `"R$ 1.185,00"`. */
export function reais(centavos: number): string {
  const sinal = centavos < 0 ? '-' : '';
  const abs = Math.abs(Math.round(centavos));
  const inteiro = Math.floor(abs / 100)
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  const dec = (abs % 100).toString().padStart(2, '0');
  return `${sinal}R$ ${inteiro},${dec}`;
}

/** `62.4` → `"62%"`. */
export function pct(valor: number): string {
  return `${Math.round(valor)}%`;
}

/** Variação com sinal: `12.3` → `"+12%"`, `-8` → `"-8%"`. */
export function variacao(valor: number): string {
  const r = Math.round(valor);
  return `${r > 0 ? '+' : ''}${r}%`;
}

const NOMES_METODO: Record<MetodoPagamento, string> = {
  pix: 'PIX',
  cartao: 'Cartão',
  dinheiro: 'Dinheiro',
};
export function nomeMetodo(metodo: MetodoPagamento): string {
  return NOMES_METODO[metodo];
}

/** `"21 atendimentos"`, `"1 venda"`. */
export function contagem(quantidade: number, tipoLoja: TipoLoja): string {
  const [um, varios] =
    tipoLoja === 'servico' ? ['atendimento', 'atendimentos'] : ['venda', 'vendas'];
  return `${quantidade} ${quantidade === 1 ? um : varios}`;
}

export function palavraPlural(tipoLoja: TipoLoja): string {
  return tipoLoja === 'servico' ? 'atendimentos' : 'vendas';
}

const DIAS = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];

/** `"2026-10-31"` → `"sáb, 31/10"`. */
export function dataCurta(data: DataLocal): string {
  const [a, m, d] = data.split('-').map(Number) as [number, number, number];
  const dia = new Date(Date.UTC(a, m - 1, d)).getUTCDay();
  return `${DIAS[dia]}, ${String(d).padStart(2, '0')}/${String(m).padStart(2, '0')}`;
}

const PASSADOS = [
  'domingo passado',
  'segunda passada',
  'terça passada',
  'quarta passada',
  'quinta passada',
  'sexta passada',
  'sábado passado',
];

/** `"2026-10-31"` → `"sábado passado"`. */
export function mesmoDiaPassado(data: DataLocal): string {
  const [a, m, d] = data.split('-').map(Number) as [number, number, number];
  return PASSADOS[new Date(Date.UTC(a, m - 1, d)).getUTCDay()]!;
}

/** Data e hora em America/Sao_Paulo: `"02/11 às 21:30"`. */
export function dataHora(instante: Date): string {
  const partes = new Intl.DateTimeFormat('pt-BR', {
    timeZone: FUSO_HORARIO,
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(instante);
  const p = (tipo: Intl.DateTimeFormatPartTypes) =>
    partes.find((x) => x.type === tipo)?.value ?? '';
  return `${p('day')}/${p('month')} às ${p('hour')}:${p('minute')}`;
}
