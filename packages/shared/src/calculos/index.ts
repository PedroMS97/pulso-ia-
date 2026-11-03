/**
 * Cálculos de faturamento usados pela API (painel) e pelo worker (mensagens e jobs).
 * Todas as funções são puras: recebem `agora` explicitamente e operam em America/Sao_Paulo.
 * Vendas com `excluidaEm` preenchido são ignoradas por todas as funções.
 *
 * Convenções:
 * - Dinheiro em centavos (inteiro); arredondamentos com `Math.round` (ticket, comissão,
 *   meta diária) e `Math.ceil` em "quanto falta por dia" (para não faltar 1 centavo).
 * - Percentuais com uma casa decimal (12.5 = 12,5%).
 * - Intervalos semiabertos [inicio, fim).
 */
import type { DataLocal, MetodoPagamento, Periodo, VendaParaCalculo } from '../tipos.js';
import { FUSO_HORARIO } from '../tipos.js';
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
  /** Nome para exibir: descrição da venda mais recente do grupo (item) ou o próprio id (profissional). */
  nome: string;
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

const METODOS: MetodoPagamento[] = ['pix', 'cartao', 'dinheiro'];
const DIAS_SEMANA_CURTOS = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'] as const;

/** Arredonda um percentual para uma casa decimal. */
export function arredondarPct(valor: number): number {
  return Math.round(valor * 10) / 10;
}

// ---------------------------------------------------------------------------
// Datas (America/Sao_Paulo)
// ---------------------------------------------------------------------------

export interface PartesLocais {
  ano: number;
  /** 1–12 */
  mes: number;
  dia: number;
  hora: number;
  minuto: number;
  segundo: number;
  milissegundo: number;
}

const formatador = new Intl.DateTimeFormat('en-US', {
  timeZone: FUSO_HORARIO,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hourCycle: 'h23',
});

/** Data e hora de parede em America/Sao_Paulo. */
export function partesLocais(instante: Date): PartesLocais {
  const partes: Record<string, number> = {};
  for (const p of formatador.formatToParts(instante)) {
    if (p.type !== 'literal') partes[p.type] = Number(p.value);
  }
  return {
    ano: partes.year ?? 0,
    mes: partes.month ?? 0,
    dia: partes.day ?? 0,
    hora: (partes.hour ?? 0) % 24,
    minuto: partes.minute ?? 0,
    segundo: partes.second ?? 0,
    milissegundo: ((instante.getTime() % 1000) + 1000) % 1000,
  };
}

/** Diferença (ms) entre a hora de parede local e UTC no instante. */
function offsetMs(instante: Date): number {
  const p = partesLocais(instante);
  const comoUtc = Date.UTC(p.ano, p.mes - 1, p.dia, p.hora, p.minuto, p.segundo, p.milissegundo);
  return comoUtc - instante.getTime();
}

/**
 * Instante correspondente a uma hora de parede em America/Sao_Paulo.
 * Aceita campos fora da faixa (ex.: dia 0 = último dia do mês anterior), como `Date.UTC`.
 */
export function instanteLocal(
  ano: number,
  mes: number,
  dia: number,
  hora = 0,
  minuto = 0,
  segundo = 0,
  milissegundo = 0,
): Date {
  const comoUtc = Date.UTC(ano, mes - 1, dia, hora, minuto, segundo, milissegundo);
  // Duas iterações resolvem mudanças de offset (horário de verão, se voltar a existir).
  let palpite = comoUtc - offsetMs(new Date(comoUtc));
  palpite = comoUtc - offsetMs(new Date(palpite));
  return new Date(palpite);
}

/** Mesmo horário de parede `dias` dias depois (negativo = antes). */
function deslocarDias(instante: Date, dias: number): Date {
  const p = partesLocais(instante);
  return instanteLocal(p.ano, p.mes, p.dia + dias, p.hora, p.minuto, p.segundo, p.milissegundo);
}

function doisDigitos(n: number): string {
  return String(n).padStart(2, '0');
}

/** Dia local `YYYY-MM-DD` de um instante. */
export function dataLocal(instante: Date): DataLocal {
  const p = partesLocais(instante);
  return `${p.ano}-${doisDigitos(p.mes)}-${doisDigitos(p.dia)}`;
}

/** Dia da semana local (0 = domingo). */
export function diaSemanaLocal(instante: Date): number {
  const p = partesLocais(instante);
  return new Date(Date.UTC(p.ano, p.mes - 1, p.dia)).getUTCDay();
}

/** Intervalo [00:00, 24:00) do dia local que contém `instante`. */
export function intervaloDoDia(instante: Date): Intervalo {
  const p = partesLocais(instante);
  return {
    inicio: instanteLocal(p.ano, p.mes, p.dia),
    fim: instanteLocal(p.ano, p.mes, p.dia + 1),
  };
}

/** Número de dias do mês (mes 1–12). */
function diasNoMes(ano: number, mes: number): number {
  return new Date(Date.UTC(ano, mes, 0)).getUTCDate();
}

/**
 * Intervalo do período do painel até `agora`:
 * `hoje` = início do dia → agora; `7d` = 6 dias atrás 00:00 → agora; `mes` = dia 1 00:00 → agora.
 */
export function intervaloDoPeriodo(periodo: Periodo, agora: Date): Intervalo {
  const p = partesLocais(agora);
  switch (periodo) {
    case 'hoje':
      return { inicio: instanteLocal(p.ano, p.mes, p.dia), fim: agora };
    case '7d':
      return { inicio: instanteLocal(p.ano, p.mes, p.dia - 6), fim: agora };
    case 'mes':
      return { inicio: instanteLocal(p.ano, p.mes, 1), fim: agora };
  }
}

/**
 * Intervalo de comparação do período:
 * `hoje` → mesmo dia da semana anterior até a mesma hora; `7d` → os 7 dias anteriores,
 * até a mesma hora (janela de mesmo tamanho); `mes` → mês anterior até o mesmo dia/hora.
 * Se o dia atual não existe no mês anterior (ex.: 31/03 → fevereiro), compara com o mês
 * anterior inteiro.
 */
export function intervaloComparacao(periodo: Periodo, agora: Date): Intervalo {
  const atual = intervaloDoPeriodo(periodo, agora);
  if (periodo === 'hoje' || periodo === '7d') {
    return { inicio: deslocarDias(atual.inicio, -7), fim: deslocarDias(agora, -7) };
  }
  const p = partesLocais(agora);
  const inicio = instanteLocal(p.ano, p.mes - 1, 1);
  const pi = partesLocais(inicio);
  if (p.dia > diasNoMes(pi.ano, pi.mes)) {
    return { inicio, fim: atual.inicio };
  }
  return {
    inicio,
    fim: instanteLocal(pi.ano, pi.mes, p.dia, p.hora, p.minuto, p.segundo, p.milissegundo),
  };
}

/** `true` se o dia local de `instante` está em `diasFechados`. */
export function diaFechado(instante: Date, diasFechados: number[]): boolean {
  return diasFechados.includes(diaSemanaLocal(instante));
}

// ---------------------------------------------------------------------------
// Totais e variações
// ---------------------------------------------------------------------------

function ativas<T extends VendaParaCalculo>(vendas: T[]): T[] {
  return vendas.filter((v) => v.excluidaEm == null);
}

/** Filtra vendas não excluídas dentro de [inicio, fim). */
export function vendasNoIntervalo<T extends VendaParaCalculo>(
  vendas: T[],
  intervalo: Intervalo,
): T[] {
  const ini = intervalo.inicio.getTime();
  const fim = intervalo.fim.getTime();
  return ativas(vendas).filter((v) => {
    const t = v.registradaEm.getTime();
    return t >= ini && t < fim;
  });
}

/** Soma em centavos (ignora excluídas). */
export function somarCentavos(vendas: VendaParaCalculo[]): number {
  return ativas(vendas).reduce((soma, v) => soma + v.valorCentavos, 0);
}

/** Ticket médio arredondado ao centavo; 0 quando `quantidade` = 0. */
export function ticketMedioCentavos(totalCentavos: number, quantidade: number): number {
  return quantidade > 0 ? Math.round(totalCentavos / quantidade) : 0;
}

/** Total, quantidade e ticket (ignora excluídas). */
export function calcularTotais(vendas: VendaParaCalculo[]): Totais {
  const lista = ativas(vendas);
  const totalCentavos = somarCentavos(lista);
  return {
    totalCentavos,
    quantidade: lista.length,
    ticketMedioCentavos: ticketMedioCentavos(totalCentavos, lista.length),
  };
}

/** Variação % de `atual` sobre `anterior` (uma casa decimal); `null` quando `anterior` = 0. */
export function variacaoPct(atual: number, anterior: number): number | null {
  if (anterior === 0) return null;
  return arredondarPct(((atual - anterior) / anterior) * 100);
}

/** Totais por método, sempre na ordem pix, cartao, dinheiro. */
export function totaisPorMetodo(vendas: VendaParaCalculo[]): TotalPorMetodo[] {
  const lista = ativas(vendas);
  const total = somarCentavos(lista);
  return METODOS.map((metodo) => {
    const doMetodo = lista.filter((v) => v.metodo === metodo);
    const totalCentavos = somarCentavos(doMetodo);
    return {
      metodo,
      totalCentavos,
      quantidade: doMetodo.length,
      percentual: total > 0 ? arredondarPct((totalCentavos / total) * 100) : 0,
    };
  });
}

/** Série por hora (`hoje`) ou por dia (`7d`, `mes`) cobrindo o intervalo do período. */
export function serieDoPeriodo(
  vendas: VendaParaCalculo[],
  periodo: Periodo,
  agora: Date,
  diasFechados: number[],
): { granularidade: Granularidade; pontos: PontoCalculado[] } {
  const intervalo = intervaloDoPeriodo(periodo, agora);
  const lista = vendasNoIntervalo(vendas, intervalo);
  const pontos: PontoCalculado[] = [];

  const acumular = (inicio: Date, fim: Date) => {
    const doPonto = vendasNoIntervalo(lista, { inicio, fim });
    return { totalCentavos: somarCentavos(doPonto), quantidade: doPonto.length };
  };

  if (periodo === 'hoje') {
    const p = partesLocais(agora);
    for (let h = 0; h <= p.hora; h++) {
      const inicio = instanteLocal(p.ano, p.mes, p.dia, h);
      const fim = instanteLocal(p.ano, p.mes, p.dia, h + 1);
      pontos.push({
        inicio,
        rotulo: `${h}h`,
        ...acumular(inicio, fim),
        atual: h === p.hora,
        fechado: false,
      });
    }
    return { granularidade: 'hora', pontos };
  }

  const hoje = dataLocal(agora);
  for (let inicio = intervalo.inicio; inicio.getTime() <= agora.getTime();) {
    const fim = intervaloDoDia(inicio).fim;
    const p = partesLocais(inicio);
    pontos.push({
      inicio,
      rotulo: `${DIAS_SEMANA_CURTOS[diaSemanaLocal(inicio)]} ${doisDigitos(p.dia)}`,
      ...acumular(inicio, fim),
      atual: dataLocal(inicio) === hoje,
      fechado: diaFechado(inicio, diasFechados),
    });
    inicio = fim;
  }
  return { granularidade: 'dia', pontos };
}

/** Chave de agrupamento de itens: minúsculas, sem acento e com espaços simples. */
export function normalizarDescricao(descricao: string): string {
  return descricao
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

/** Ranking por descrição normalizada (`item`) ou `profissionalId` (`profissional`), maior total primeiro. */
export function ranking(
  vendas: VendaParaCalculo[],
  por: RankingPor,
  limite: number,
): ItemRankingCalculado[] {
  const grupos = new Map<string, ItemRankingCalculado & { ultimaEm: number }>();
  for (const v of ativas(vendas)) {
    const chave = por === 'item' ? normalizarDescricao(v.descricao) : v.profissionalId;
    if (!chave) continue;
    const nome = por === 'item' ? v.descricao.replace(/\s+/g, ' ').trim() : chave;
    const t = v.registradaEm.getTime();
    const grupo = grupos.get(chave);
    if (!grupo) {
      grupos.set(chave, {
        chave,
        nome,
        totalCentavos: v.valorCentavos,
        quantidade: 1,
        ultimaEm: t,
      });
      continue;
    }
    grupo.totalCentavos += v.valorCentavos;
    grupo.quantidade += 1;
    if (t >= grupo.ultimaEm) {
      grupo.ultimaEm = t;
      grupo.nome = nome;
    }
  }
  return [...grupos.values()]
    .sort(
      (a, b) =>
        b.totalCentavos - a.totalCentavos ||
        b.quantidade - a.quantidade ||
        a.chave.localeCompare(b.chave),
    )
    .slice(0, Math.max(0, limite))
    .map(({ chave, nome, totalCentavos, quantidade }) => ({
      chave,
      nome,
      totalCentavos,
      quantidade,
    }));
}

/** Comissão em centavos (arredondada) de um total com `comissaoPct` 0–100. */
export function comissaoCentavos(totalCentavos: number, comissaoPct: number): number {
  return Math.round((totalCentavos * comissaoPct) / 100);
}

/** Dia local com maior faturamento entre as vendas, ou `null`. Empate: o dia mais antigo. */
export function melhorDia(
  vendas: VendaParaCalculo[],
): { data: DataLocal; totalCentavos: number } | null {
  const porDia = new Map<DataLocal, number>();
  for (const v of ativas(vendas)) {
    const d = dataLocal(v.registradaEm);
    porDia.set(d, (porDia.get(d) ?? 0) + v.valorCentavos);
  }
  let melhor: { data: DataLocal; totalCentavos: number } | null = null;
  for (const [data, totalCentavos] of [...porDia.entries()].sort(([a], [b]) =>
    a.localeCompare(b),
  )) {
    if (!melhor || totalCentavos > melhor.totalCentavos) melhor = { data, totalCentavos };
  }
  return melhor;
}

// ---------------------------------------------------------------------------
// Meta
// ---------------------------------------------------------------------------

function contarDiasAbertos(
  ano: number,
  mes: number,
  deDia: number,
  diasFechados: number[],
): number {
  let abertos = 0;
  for (let dia = deDia; dia <= diasNoMes(ano, mes); dia++) {
    if (!diasFechados.includes(new Date(Date.UTC(ano, mes - 1, dia)).getUTCDay())) abertos++;
  }
  return abertos;
}

/** Dias abertos no mês local de `agora` (exclui `diasFechados`). */
export function diasAbertosNoMes(agora: Date, diasFechados: number[]): number {
  const p = partesLocais(agora);
  return contarDiasAbertos(p.ano, p.mes, 1, diasFechados);
}

/** Dias abertos restantes no mês, incluindo hoje se aberto. */
export function diasAbertosRestantes(agora: Date, diasFechados: number[]): number {
  const p = partesLocais(agora);
  return contarDiasAbertos(p.ano, p.mes, p.dia, diasFechados);
}

/** Meta mensal ÷ dias abertos do mês (arredondada); `null` se meta = 0 ou sem dias abertos. */
export function metaDiariaCentavos(config: ConfigMeta, agora: Date): number | null {
  if (config.metaMensalCentavos <= 0) return null;
  const dias = diasAbertosNoMes(agora, config.diasFechados);
  return dias > 0 ? Math.round(config.metaMensalCentavos / dias) : null;
}

/**
 * Realizado, % e quanto falta por dia aberto restante (inclui hoje, se aberto).
 * `faltaPorDiaCentavos` é `null` sem meta, com meta batida ou sem dias abertos restantes.
 */
export function progressoMeta(
  config: ConfigMeta,
  realizadoMesCentavos: number,
  agora: Date,
): ProgressoMeta {
  const meta = config.metaMensalCentavos;
  const restantes = diasAbertosRestantes(agora, config.diasFechados);
  const falta = meta - realizadoMesCentavos;
  return {
    metaMensalCentavos: meta,
    realizadoMesCentavos,
    percentual: meta > 0 ? arredondarPct((realizadoMesCentavos / meta) * 100) : null,
    faltaPorDiaCentavos:
      meta > 0 && falta > 0 && restantes > 0 ? Math.ceil(falta / restantes) : null,
    diasAbertosRestantes: restantes,
  };
}

/** `true` quando o total do mês cruza 100% da meta com a última venda. */
export function cruzouMeta(
  antesCentavos: number,
  depoisCentavos: number,
  metaMensalCentavos: number,
): boolean {
  return (
    metaMensalCentavos > 0 &&
    antesCentavos < metaMensalCentavos &&
    depoisCentavos >= metaMensalCentavos
  );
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

export const LIMIAR_ALERTA_MOVIMENTO = 0.7;
export const SEMANAS_HISTORICO_ALERTA = 4;

/**
 * Compara o faturamento de hoje até `agora` (15h) com a média das últimas 4 semanas
 * no mesmo dia da semana até a mesma hora. Alerta se < 70%. Só com ≥ 4 semanas de histórico.
 * `historicoPorSemana`: totais das semanas anteriores (mais recente primeiro); usa as 4 primeiras.
 */
export function avaliarMovimento(
  totalHojeCentavos: number,
  historicoPorSemana: number[],
): AvaliacaoMovimento {
  if (historicoPorSemana.length < SEMANAS_HISTORICO_ALERTA) {
    return {
      deveAlertar: false,
      totalCentavos: totalHojeCentavos,
      mediaCentavos: null,
      percentualDaMedia: null,
    };
  }
  const semanas = historicoPorSemana.slice(0, SEMANAS_HISTORICO_ALERTA);
  const media = Math.round(semanas.reduce((s, v) => s + v, 0) / semanas.length);
  return {
    deveAlertar: media > 0 && totalHojeCentavos < media * LIMIAR_ALERTA_MOVIMENTO,
    totalCentavos: totalHojeCentavos,
    mediaCentavos: media,
    percentualDaMedia: media > 0 ? arredondarPct((totalHojeCentavos / media) * 100) : null,
  };
}
