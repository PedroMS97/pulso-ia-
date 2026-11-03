/**
 * Cálculos de faturamento usados pela API (painel) e pelo worker (mensagens e jobs).
 * Todas as funções são puras: recebem `agora` explicitamente e operam em America/Sao_Paulo.
 * Vendas com `excluidaEm` preenchido são ignoradas por todas as funções.
 * Implementação: tarefa 02 (backend).
 */
import type { DataLocal, MetodoPagamento, Periodo, VendaParaCalculo } from '../tipos.js';
import { NaoImplementado } from '../tipos.js';
import type { Granularidade, RankingPor } from '../contratos.js';

export interface Intervalo {
  /** Inclusivo. */
  inicio: Date;
  /** Exclusivo. */
  fim: Date;
}

export interface Totais {
  totalCentavos: number;
  quantidade: number;
  ticketMedioCentavos: number;
}

export interface TotalPorMetodo {
  metodo: MetodoPagamento;
  totalCentavos: number;
  quantidade: number;
  percentual: number;
}

export interface PontoCalculado {
  inicio: Date;
  rotulo: string;
  totalCentavos: number;
  quantidade: number;
  atual: boolean;
  fechado: boolean;
}

export interface ItemRankingCalculado {
  /** Descrição normalizada ou id do profissional (conforme `por`). */
  chave: string;
  totalCentavos: number;
  quantidade: number;
}

export interface ConfigMeta {
  metaMensalCentavos: number;
  /** 0 = domingo. */
  diasFechados: number[];
}

export interface ProgressoMeta {
  metaMensalCentavos: number;
  realizadoMesCentavos: number;
  percentual: number | null;
  faltaPorDiaCentavos: number | null;
  diasAbertosRestantes: number;
}

// ---------------------------------------------------------------------------
// Datas (America/Sao_Paulo)
// ---------------------------------------------------------------------------

/** Dia local `YYYY-MM-DD` de um instante. */
export function dataLocal(_instante: Date): DataLocal {
  throw new NaoImplementado('dataLocal');
}

/** Dia da semana local (0 = domingo). */
export function diaSemanaLocal(_instante: Date): number {
  throw new NaoImplementado('diaSemanaLocal');
}

/** Intervalo [00:00, 24:00) do dia local que contém `instante`. */
export function intervaloDoDia(_instante: Date): Intervalo {
  throw new NaoImplementado('intervaloDoDia');
}

/**
 * Intervalo do período do painel até `agora`:
 * `hoje` = início do dia → agora; `7d` = 6 dias atrás 00:00 → agora; `mes` = dia 1 00:00 → agora.
 */
export function intervaloDoPeriodo(_periodo: Periodo, _agora: Date): Intervalo {
  throw new NaoImplementado('intervaloDoPeriodo');
}

/**
 * Intervalo de comparação do período:
 * `hoje` → mesmo dia da semana anterior até a mesma hora; `7d` → 7 dias anteriores;
 * `mes` → mês anterior até o mesmo dia/hora (limitado ao último dia do mês anterior).
 */
export function intervaloComparacao(_periodo: Periodo, _agora: Date): Intervalo {
  throw new NaoImplementado('intervaloComparacao');
}

/** `true` se o dia local de `instante` está em `diasFechados`. */
export function diaFechado(_instante: Date, _diasFechados: number[]): boolean {
  throw new NaoImplementado('diaFechado');
}

// ---------------------------------------------------------------------------
// Totais e variações
// ---------------------------------------------------------------------------

/** Filtra vendas não excluídas dentro de [inicio, fim). */
export function vendasNoIntervalo<T extends VendaParaCalculo>(
  _vendas: T[],
  _intervalo: Intervalo,
): T[] {
  throw new NaoImplementado('vendasNoIntervalo');
}

/** Soma em centavos (ignora excluídas). */
export function somarCentavos(_vendas: VendaParaCalculo[]): number {
  throw new NaoImplementado('somarCentavos');
}

/** Ticket médio arredondado ao centavo; 0 quando `quantidade` = 0. */
export function ticketMedioCentavos(_totalCentavos: number, _quantidade: number): number {
  throw new NaoImplementado('ticketMedioCentavos');
}

/** Total, quantidade e ticket (ignora excluídas). */
export function calcularTotais(_vendas: VendaParaCalculo[]): Totais {
  throw new NaoImplementado('calcularTotais');
}

/** Variação % de `atual` sobre `anterior`; `null` quando `anterior` = 0. */
export function variacaoPct(_atual: number, _anterior: number): number | null {
  throw new NaoImplementado('variacaoPct');
}

/** Totais por método, sempre na ordem pix, cartao, dinheiro. */
export function totaisPorMetodo(_vendas: VendaParaCalculo[]): TotalPorMetodo[] {
  throw new NaoImplementado('totaisPorMetodo');
}

/** Série por hora (`hoje`) ou por dia (`7d`, `mes`) cobrindo o intervalo do período. */
export function serieDoPeriodo(
  _vendas: VendaParaCalculo[],
  _periodo: Periodo,
  _agora: Date,
  _diasFechados: number[],
): { granularidade: Granularidade; pontos: PontoCalculado[] } {
  throw new NaoImplementado('serieDoPeriodo');
}

/** Ranking por descrição normalizada (`item`) ou `profissionalId` (`profissional`), maior total primeiro. */
export function ranking(
  _vendas: VendaParaCalculo[],
  _por: RankingPor,
  _limite: number,
): ItemRankingCalculado[] {
  throw new NaoImplementado('ranking');
}

/** Comissão em centavos (arredondada) de um total com `comissaoPct` 0–100. */
export function comissaoCentavos(_totalCentavos: number, _comissaoPct: number): number {
  throw new NaoImplementado('comissaoCentavos');
}

/** Dia local com maior faturamento entre as vendas, ou `null`. */
export function melhorDia(
  _vendas: VendaParaCalculo[],
): { data: DataLocal; totalCentavos: number } | null {
  throw new NaoImplementado('melhorDia');
}

// ---------------------------------------------------------------------------
// Meta
// ---------------------------------------------------------------------------

/** Dias abertos no mês local de `agora` (exclui `diasFechados`). */
export function diasAbertosNoMes(_agora: Date, _diasFechados: number[]): number {
  throw new NaoImplementado('diasAbertosNoMes');
}

/** Dias abertos restantes no mês, incluindo hoje se aberto. */
export function diasAbertosRestantes(_agora: Date, _diasFechados: number[]): number {
  throw new NaoImplementado('diasAbertosRestantes');
}

/** Meta mensal ÷ dias abertos do mês; `null` se meta = 0. */
export function metaDiariaCentavos(_config: ConfigMeta, _agora: Date): number | null {
  throw new NaoImplementado('metaDiariaCentavos');
}

/** Realizado, % e quanto falta por dia aberto restante. */
export function progressoMeta(
  _config: ConfigMeta,
  _realizadoMesCentavos: number,
  _agora: Date,
): ProgressoMeta {
  throw new NaoImplementado('progressoMeta');
}

/** `true` quando o total do mês cruza 100% da meta com a última venda. */
export function cruzouMeta(
  _antesCentavos: number,
  _depoisCentavos: number,
  _metaMensalCentavos: number,
): boolean {
  throw new NaoImplementado('cruzouMeta');
}

// ---------------------------------------------------------------------------
// Alerta de movimento
// ---------------------------------------------------------------------------

export interface AvaliacaoMovimento {
  deveAlertar: boolean;
  totalCentavos: number;
  /** Média das semanas de histórico; `null` se histórico < 4 semanas. */
  mediaCentavos: number | null;
  percentualDaMedia: number | null;
}

/**
 * Compara o faturamento de hoje até `agora` (15h) com a média das últimas 4 semanas
 * no mesmo dia da semana até a mesma hora. Alerta se < 70%. Só com ≥ 4 semanas de histórico.
 * `historicoPorSemana`: totais das semanas anteriores (mais recente primeiro).
 */
export function avaliarMovimento(
  _totalHojeCentavos: number,
  _historicoPorSemana: number[],
): AvaliacaoMovimento {
  throw new NaoImplementado('avaliarMovimento');
}

export const LIMIAR_ALERTA_MOVIMENTO = 0.7;
export const SEMANAS_HISTORICO_ALERTA = 4;
