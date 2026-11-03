import type {
  MetodosResposta,
  MetodoPagamento,
  Periodo,
  PontoSerie,
  RankingResposta,
  ResumoResposta,
  SerieResposta,
  TipoLoja,
  VendaPainel,
} from '@pulso/shared';

/** Dados de demonstração no formato exato dos contratos de @pulso/shared (validados em mocks.test.ts). */

const FUSO = 'America/Sao_Paulo';

const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

const PROFISSIONAIS = [
  { id: uuid(101), nome: 'Ana Lima', comissaoPct: 40, parte: 0.45 },
  { id: uuid(102), nome: 'Bruno Alves', comissaoPct: 35, parte: 0.35 },
  { id: uuid(103), nome: 'Carla Souza', comissaoPct: 30, parte: 0.2 },
];

const ITENS = {
  servico: ['Corte feminino', 'Escova', 'Corte masculino', 'Coloração', 'Barba'],
  comercio: ['Camiseta básica', 'Calça jeans', 'Boné', 'Tênis casual', 'Meia (par)'],
};

interface Partes {
  year: string;
  month: string;
  day: string;
  hour: string;
  minute: string;
  second: string;
}

function partes(d: Date): Partes {
  const mapa = Object.fromEntries(
    new Intl.DateTimeFormat('en-CA', {
      timeZone: FUSO,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hourCycle: 'h23',
    })
      .formatToParts(d)
      .map((x) => [x.type, x.value]),
  );
  return mapa as unknown as Partes;
}

/** ISO 8601 com offset de São Paulo (-03:00, sem horário de verão desde 2019). */
export function isoSP(d: Date): string {
  const p = partes(d);
  return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}:${p.second}-03:00`;
}

const DIA_MS = 24 * 60 * 60 * 1000;

function valorBase(i: number) {
  return 80_000 + ((i * 7919) % 13) * 18_000;
}

const META_DIARIA = 180_000;
const META_MENSAL = 5_000_000;

function ponto(
  rotulo: string,
  d: Date,
  total: number,
  atual: boolean,
  fechado: boolean,
): PontoSerie {
  return {
    rotulo,
    inicio: isoSP(d),
    totalCentavos: total,
    quantidade: total > 0 ? Math.max(1, Math.round(total / 8_500)) : 0,
    atual,
    fechado,
  };
}

export function gerarSerie(periodo: Periodo, agora = new Date()): SerieResposta {
  const pontos: PontoSerie[] = [];
  if (periodo === 'hoje') {
    const horaReal = Number(partes(agora).hour);
    const horaAtual = Math.min(20, Math.max(8, horaReal));
    for (let h = 8; h <= 20; h++) {
      const d = new Date(agora.getTime() + (h - horaReal) * 3_600_000);
      pontos.push(ponto(`${h}h`, d, h <= horaAtual ? valorBase(h) : 0, h === horaAtual, false));
    }
    return { periodo, granularidade: 'hora', pontos, metaDiariaCentavos: null };
  }
  const dias = periodo === '7d' ? 7 : Number(partes(agora).day);
  for (let k = dias - 1; k >= 0; k--) {
    const d = new Date(agora.getTime() - k * DIA_MS);
    const semana = new Intl.DateTimeFormat('pt-BR', { timeZone: FUSO, weekday: 'short' })
      .format(d)
      .replace('.', '');
    const fechado = semana === 'dom';
    pontos.push(
      ponto(`${semana} ${partes(d).day}`, d, fechado ? 0 : valorBase(dias - k), k === 0, fechado),
    );
  }
  return { periodo, granularidade: 'dia', pontos, metaDiariaCentavos: META_DIARIA };
}

export function gerarResumo(periodo: Periodo, tipo: TipoLoja, agora = new Date()): ResumoResposta {
  const serie = gerarSerie(periodo, agora);
  const faturamento = serie.pontos.reduce((s, p) => s + p.totalCentavos, 0);
  const quantidade = serie.pontos.reduce((s, p) => s + p.quantidade, 0);
  const realizado = 3_100_000;
  const diasRestantes = 12;
  return {
    loja: { nome: tipo === 'servico' ? 'Studio Bela Vista' : 'Moda Centro', tipo },
    periodo,
    inicio: serie.pontos[0]?.inicio ?? isoSP(agora),
    fim: isoSP(agora),
    faturamentoCentavos: faturamento,
    quantidade,
    ticketMedioCentavos: quantidade > 0 ? Math.floor(faturamento / quantidade) : 0,
    variacaoFaturamentoPct: 12.5,
    variacaoQuantidadePct: 4.2,
    variacaoTicketPct: -3.1,
    meta: {
      metaMensalCentavos: META_MENSAL,
      realizadoMesCentavos: realizado,
      percentual: (realizado / META_MENSAL) * 100,
      faltaPorDiaCentavos: Math.ceil((META_MENSAL - realizado) / diasRestantes),
      diasAbertosRestantes: diasRestantes,
    },
  };
}

export function gerarMetodos(periodo: Periodo, agora = new Date()): MetodosResposta {
  const total = gerarSerie(periodo, agora).pontos.reduce((s, p) => s + p.totalCentavos, 0);
  const pix = Math.round(total * 0.52);
  const cartao = Math.round(total * 0.33);
  const dinheiro = total - pix - cartao;
  const linha = (metodo: MetodoPagamento, t: number, q: number) => ({
    metodo,
    totalCentavos: t,
    quantidade: total > 0 ? q : 0,
    percentual: total > 0 ? (t / total) * 100 : 0,
  });
  return {
    periodo,
    totalCentavos: total,
    metodos: [linha('pix', pix, 20), linha('cartao', cartao, 13), linha('dinheiro', dinheiro, 6)],
  };
}

export function gerarRanking(
  periodo: Periodo,
  por: 'item' | 'profissional',
  tipo: TipoLoja,
  limite: number,
  agora = new Date(),
): RankingResposta {
  const total = gerarSerie(periodo, agora).pontos.reduce((s, p) => s + p.totalCentavos, 0);
  if (por === 'profissional') {
    const itens = PROFISSIONAIS.map((p) => {
      const t = Math.round(total * p.parte);
      return {
        nome: p.nome,
        totalCentavos: t,
        quantidade: total > 0 ? Math.round(t / 8_500) : 0,
        profissionalId: p.id,
        comissaoPct: p.comissaoPct,
        comissaoCentavos: Math.floor((t * p.comissaoPct) / 100),
      };
    });
    return { periodo, por, itens: total > 0 ? itens.slice(0, limite) : [] };
  }
  const partesItens = [0.32, 0.24, 0.2, 0.14, 0.1];
  const itens = ITENS[tipo].map((nome, i) => {
    const t = Math.round(total * (partesItens[i] ?? 0));
    return {
      nome,
      totalCentavos: t,
      quantidade: total > 0 ? Math.max(1, Math.round(t / 8_500)) : 0,
      profissionalId: null,
      comissaoPct: null,
      comissaoCentavos: null,
    };
  });
  return { periodo, por, itens: total > 0 ? itens.slice(0, limite) : [] };
}

export function gerarVendas(tipo: TipoLoja, agora = new Date()): VendaPainel[] {
  const metodos: MetodoPagamento[] = ['pix', 'cartao', 'dinheiro'];
  const valores = [8_500, 12_000, 4_500, 25_000, 6_000, 9_990, 15_000, 3_000];
  return valores.map((valorCentavos, i) => {
    const prof = PROFISSIONAIS[i % PROFISSIONAIS.length]!;
    const itens = ITENS[tipo];
    return {
      id: uuid(200 + i),
      valorCentavos,
      metodo: metodos[i % 3]!,
      descricao: itens[i % itens.length]!,
      profissional: tipo === 'servico' ? { id: prof.id, nome: prof.nome } : null,
      origem: i % 4 === 3 ? ('painel' as const) : ('whatsapp' as const),
      registradaEm: isoSP(new Date(agora.getTime() - (i + 1) * 37 * 60_000)),
    };
  });
}
