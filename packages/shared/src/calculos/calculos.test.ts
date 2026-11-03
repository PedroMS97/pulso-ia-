import { describe, expect, it } from 'vitest';
import type { MetodoPagamento, VendaParaCalculo } from '../tipos.js';
import {
  avaliarMovimento,
  calcularTotais,
  comissaoCentavos,
  cruzouMeta,
  dataLocal,
  diaFechado,
  diaSemanaLocal,
  diasAbertosNoMes,
  diasAbertosRestantes,
  instanteLocal,
  intervaloComparacao,
  intervaloDoDia,
  intervaloDoPeriodo,
  melhorDia,
  metaDiariaCentavos,
  progressoMeta,
  ranking,
  serieDoPeriodo,
  somarCentavos,
  ticketMedioCentavos,
  totaisPorMetodo,
  variacaoPct,
  vendasNoIntervalo,
} from './index.js';

/** Instante a partir de hora local de São Paulo (UTC−3). */
const sp = (iso: string) => new Date(`${iso}-03:00`);

function venda(
  registradaEm: string,
  valorCentavos: number,
  extra: Partial<VendaParaCalculo> & { metodo?: MetodoPagamento } = {},
): VendaParaCalculo {
  return {
    valorCentavos,
    metodo: 'pix',
    descricao: 'Venda avulsa',
    profissionalId: null,
    registradaEm: sp(registradaEm),
    excluidaEm: null,
    ...extra,
  };
}

describe('datas em America/Sao_Paulo', () => {
  it('venda às 23h30 em São Paulo conta no dia local (já é dia seguinte em UTC)', () => {
    const v = sp('2026-11-02T23:30:00');
    expect(v.toISOString()).toBe('2026-11-03T02:30:00.000Z');
    expect(dataLocal(v)).toBe('2026-11-02');
    expect(diaSemanaLocal(v)).toBe(1); // segunda

    const dia = intervaloDoDia(v);
    expect(dia.inicio.toISOString()).toBe('2026-11-02T03:00:00.000Z');
    expect(dia.fim.toISOString()).toBe('2026-11-03T03:00:00.000Z');

    const agora = sp('2026-11-02T23:59:00');
    const hoje = vendasNoIntervalo(
      [venda('2026-11-02T23:30:00', 5000)],
      intervaloDoPeriodo('hoje', agora),
    );
    expect(hoje).toHaveLength(1);
    const amanha = vendasNoIntervalo(
      [venda('2026-11-02T23:30:00', 5000)],
      intervaloDoPeriodo('hoje', sp('2026-11-03T08:00:00')),
    );
    expect(amanha).toHaveLength(0);
  });

  it('00h00 local pertence ao novo dia', () => {
    expect(dataLocal(sp('2026-11-03T00:00:00'))).toBe('2026-11-03');
    expect(dataLocal(sp('2026-11-02T23:59:59'))).toBe('2026-11-02');
  });

  it('instanteLocal normaliza dia 0 e mês 13', () => {
    expect(instanteLocal(2026, 3, 0).toISOString()).toBe(sp('2026-02-28T00:00:00').toISOString());
    expect(instanteLocal(2026, 13, 1).toISOString()).toBe(sp('2027-01-01T00:00:00').toISOString());
  });
});

describe('intervalos de período', () => {
  const agora = sp('2026-11-04T14:20:00'); // quarta

  it('hoje, 7d e mes', () => {
    expect(intervaloDoPeriodo('hoje', agora)).toEqual({
      inicio: sp('2026-11-04T00:00:00'),
      fim: agora,
    });
    expect(intervaloDoPeriodo('7d', agora)).toEqual({
      inicio: sp('2026-10-29T00:00:00'),
      fim: agora,
    });
    expect(intervaloDoPeriodo('mes', agora)).toEqual({
      inicio: sp('2026-11-01T00:00:00'),
      fim: agora,
    });
  });

  it('comparação de hoje: mesmo dia da semana anterior até a mesma hora', () => {
    expect(intervaloComparacao('hoje', agora)).toEqual({
      inicio: sp('2026-10-28T00:00:00'),
      fim: sp('2026-10-28T14:20:00'),
    });
  });

  it('comparação de 7d: os 7 dias anteriores, janela de mesmo tamanho', () => {
    expect(intervaloComparacao('7d', agora)).toEqual({
      inicio: sp('2026-10-22T00:00:00'),
      fim: sp('2026-10-28T14:20:00'),
    });
  });

  it('virada de mês: 7d no dia 2 começa no mês anterior', () => {
    const dia2 = sp('2026-12-02T10:00:00');
    expect(intervaloDoPeriodo('7d', dia2).inicio).toEqual(sp('2026-11-26T00:00:00'));
    expect(intervaloDoPeriodo('mes', dia2).inicio).toEqual(sp('2026-12-01T00:00:00'));
  });

  it('virada de ano: mes em janeiro compara com dezembro', () => {
    expect(intervaloComparacao('mes', sp('2027-01-15T09:00:00'))).toEqual({
      inicio: sp('2026-12-01T00:00:00'),
      fim: sp('2026-12-15T09:00:00'),
    });
  });

  it('comparação de mes quando o dia não existe no mês anterior usa o mês anterior inteiro', () => {
    expect(intervaloComparacao('mes', sp('2026-03-31T18:00:00'))).toEqual({
      inicio: sp('2026-02-01T00:00:00'),
      fim: sp('2026-03-01T00:00:00'),
    });
  });
});

describe('totais', () => {
  it('período vazio: tudo zero e variação nula', () => {
    expect(calcularTotais([])).toEqual({ totalCentavos: 0, quantidade: 0, ticketMedioCentavos: 0 });
    expect(somarCentavos([])).toBe(0);
    expect(ticketMedioCentavos(0, 0)).toBe(0);
    expect(variacaoPct(0, 0)).toBeNull();
    expect(variacaoPct(1000, 0)).toBeNull();
    expect(totaisPorMetodo([])).toEqual([
      { metodo: 'pix', totalCentavos: 0, quantidade: 0, percentual: 0 },
      { metodo: 'cartao', totalCentavos: 0, quantidade: 0, percentual: 0 },
      { metodo: 'dinheiro', totalCentavos: 0, quantidade: 0, percentual: 0 },
    ]);
    expect(ranking([], 'item', 5)).toEqual([]);
    expect(melhorDia([])).toBeNull();
  });

  it('venda excluída não entra em nenhum cálculo', () => {
    const excluida = venda('2026-11-04T10:00:00', 99999, {
      metodo: 'cartao',
      descricao: 'Fantasma',
      profissionalId: 'p1',
      excluidaEm: sp('2026-11-04T10:05:00'),
    });
    const vendas = [
      venda('2026-11-04T09:00:00', 1000),
      venda('2026-11-04T11:00:00', 2001),
      excluida,
    ];
    expect(calcularTotais(vendas)).toEqual({
      totalCentavos: 3001,
      quantidade: 2,
      ticketMedioCentavos: 1501,
    });
    expect(somarCentavos(vendas)).toBe(3001);
    expect(vendasNoIntervalo(vendas, intervaloDoDia(sp('2026-11-04T12:00:00')))).toHaveLength(2);
    expect(totaisPorMetodo(vendas).find((m) => m.metodo === 'cartao')?.totalCentavos).toBe(0);
    expect(ranking(vendas, 'item', 10).map((i) => i.chave)).not.toContain('fantasma');
    expect(ranking(vendas, 'profissional', 10)).toEqual([]);
    expect(melhorDia([excluida])).toBeNull();
    const serie = serieDoPeriodo(vendas, 'hoje', sp('2026-11-04T12:00:00'), []);
    expect(serie.pontos.reduce((s, p) => s + p.totalCentavos, 0)).toBe(3001);
  });

  it('variação com uma casa decimal', () => {
    expect(variacaoPct(1500, 1000)).toBe(50);
    expect(variacaoPct(500, 1000)).toBe(-50);
    expect(variacaoPct(1000, 3000)).toBe(-66.7);
  });

  it('totais por método com percentual', () => {
    const vendas = [
      venda('2026-11-04T09:00:00', 3000, { metodo: 'cartao' }),
      venda('2026-11-04T09:10:00', 6000),
      venda('2026-11-04T09:20:00', 1000, { metodo: 'dinheiro' }),
    ];
    expect(totaisPorMetodo(vendas)).toEqual([
      { metodo: 'pix', totalCentavos: 6000, quantidade: 1, percentual: 60 },
      { metodo: 'cartao', totalCentavos: 3000, quantidade: 1, percentual: 30 },
      { metodo: 'dinheiro', totalCentavos: 1000, quantidade: 1, percentual: 10 },
    ]);
  });
});

describe('série', () => {
  it('hoje: uma barra por hora até a hora atual, 23h30 cai na barra 23h', () => {
    const agora = sp('2026-11-02T23:45:00');
    const { granularidade, pontos } = serieDoPeriodo(
      [venda('2026-11-02T23:30:00', 7000), venda('2026-11-01T23:30:00', 5000)],
      'hoje',
      agora,
      [],
    );
    expect(granularidade).toBe('hora');
    expect(pontos).toHaveLength(24);
    expect(pontos[23]).toMatchObject({
      rotulo: '23h',
      totalCentavos: 7000,
      quantidade: 1,
      atual: true,
    });
    expect(pontos.filter((p) => p.atual)).toHaveLength(1);
  });

  it('7d: sete dias com rótulo, dia fechado marcado e hoje atual', () => {
    const agora = sp('2026-11-04T14:00:00'); // quarta
    const { granularidade, pontos } = serieDoPeriodo(
      [venda('2026-10-29T23:30:00', 1000), venda('2026-11-04T08:00:00', 2000)],
      '7d',
      agora,
      [0], // domingo fechado
    );
    expect(granularidade).toBe('dia');
    expect(pontos.map((p) => p.rotulo)).toEqual([
      'qui 29',
      'sex 30',
      'sáb 31',
      'dom 01',
      'seg 02',
      'ter 03',
      'qua 04',
    ]);
    expect(pontos[0]?.totalCentavos).toBe(1000);
    expect(pontos[3]?.fechado).toBe(true);
    expect(pontos.filter((p) => p.fechado)).toHaveLength(1);
    expect(pontos[6]).toMatchObject({ atual: true, totalCentavos: 2000 });
  });

  it('mes: do dia 1 até hoje; virada de mês não mistura meses', () => {
    const agora = sp('2026-12-03T10:00:00');
    const { pontos } = serieDoPeriodo(
      [venda('2026-11-30T23:30:00', 9999), venda('2026-12-01T00:00:00', 100)],
      'mes',
      agora,
      [],
    );
    expect(pontos).toHaveLength(3);
    expect(pontos[0]).toMatchObject({ rotulo: 'ter 01', totalCentavos: 100 });
    expect(pontos.reduce((s, p) => s + p.totalCentavos, 0)).toBe(100);
  });
});

describe('ranking e comissão', () => {
  const vendas = [
    venda('2026-11-04T09:00:00', 4500, { descricao: 'Corte', profissionalId: 'rafa' }),
    venda('2026-11-04T10:00:00', 4500, { descricao: '  corte ', profissionalId: 'rafa' }),
    venda('2026-11-04T11:00:00', 7000, { descricao: 'Corte + barba', profissionalId: 'bia' }),
    venda('2026-11-04T12:00:00', 15000, { descricao: 'Ração' }),
    venda('2026-11-04T13:00:00', 1000, { descricao: 'racao' }),
  ];

  it('por item agrupa descrição normalizada', () => {
    const r = ranking(vendas, 'item', 2);
    expect(r).toEqual([
      { chave: 'racao', nome: 'racao', totalCentavos: 16000, quantidade: 2 },
      { chave: 'corte', nome: 'corte', totalCentavos: 9000, quantidade: 2 },
    ]);
  });

  it('por profissional ignora vendas sem profissional', () => {
    expect(ranking(vendas, 'profissional', 10)).toEqual([
      { chave: 'rafa', nome: 'rafa', totalCentavos: 9000, quantidade: 2 },
      { chave: 'bia', nome: 'bia', totalCentavos: 7000, quantidade: 1 },
    ]);
  });

  it('comissão arredondada', () => {
    expect(comissaoCentavos(9000, 40)).toBe(3600);
    expect(comissaoCentavos(4555, 33)).toBe(1503);
    expect(comissaoCentavos(0, 50)).toBe(0);
  });

  it('melhor dia usa o dia local', () => {
    expect(
      melhorDia([venda('2026-11-02T23:30:00', 5000), venda('2026-11-03T08:00:00', 4000)]),
    ).toEqual({ data: '2026-11-02', totalCentavos: 5000 });
  });
});

describe('meta e dias fechados', () => {
  it('dia fechado', () => {
    expect(diaFechado(sp('2026-11-01T12:00:00'), [0])).toBe(true); // domingo
    expect(diaFechado(sp('2026-11-01T23:30:00'), [1])).toBe(false); // ainda domingo local
    expect(diaFechado(sp('2026-11-02T00:30:00'), [1])).toBe(true);
  });

  it('dias abertos no mês e restantes (inclui hoje)', () => {
    // Novembro/2026: 30 dias, 5 domingos (1, 8, 15, 22, 29).
    expect(diasAbertosNoMes(sp('2026-11-10T10:00:00'), [0])).toBe(25);
    expect(diasAbertosNoMes(sp('2026-11-10T10:00:00'), [])).toBe(30);
    expect(diasAbertosRestantes(sp('2026-11-28T10:00:00'), [0])).toBe(2); // 28 (sáb) e 30 (seg)
    expect(diasAbertosRestantes(sp('2026-11-29T10:00:00'), [0])).toBe(1); // hoje fechado, só 30
  });

  it('meta diária', () => {
    expect(
      metaDiariaCentavos(
        { metaMensalCentavos: 2_500_000, diasFechados: [0] },
        sp('2026-11-10T10:00:00'),
      ),
    ).toBe(100_000);
    expect(
      metaDiariaCentavos({ metaMensalCentavos: 0, diasFechados: [] }, sp('2026-11-10T10:00:00')),
    ).toBeNull();
    expect(
      metaDiariaCentavos(
        { metaMensalCentavos: 1000, diasFechados: [0, 1, 2, 3, 4, 5, 6] },
        sp('2026-11-10T10:00:00'),
      ),
    ).toBeNull();
  });

  it('progresso da meta', () => {
    const config = { metaMensalCentavos: 1_000_000, diasFechados: [0] };
    expect(progressoMeta(config, 400_000, sp('2026-11-28T10:00:00'))).toEqual({
      metaMensalCentavos: 1_000_000,
      realizadoMesCentavos: 400_000,
      percentual: 40,
      faltaPorDiaCentavos: 300_000,
      diasAbertosRestantes: 2,
    });
    expect(
      progressoMeta(config, 1_000_001, sp('2026-11-28T10:00:00')).faltaPorDiaCentavos,
    ).toBeNull();
    expect(
      progressoMeta({ metaMensalCentavos: 0, diasFechados: [] }, 500, sp('2026-11-28T10:00:00')),
    ).toMatchObject({
      percentual: null,
      faltaPorDiaCentavos: null,
    });
    // Falta arredonda para cima.
    expect(
      progressoMeta({ metaMensalCentavos: 1000, diasFechados: [] }, 0, sp('2026-11-28T10:00:00'))
        .faltaPorDiaCentavos,
    ).toBe(334);
  });

  it('cruzou meta só na venda que passa de 100%', () => {
    expect(cruzouMeta(900, 1000, 1000)).toBe(true);
    expect(cruzouMeta(1000, 1100, 1000)).toBe(false);
    expect(cruzouMeta(100, 200, 1000)).toBe(false);
    expect(cruzouMeta(0, 100, 0)).toBe(false);
  });
});

describe('alerta de movimento', () => {
  it('exige 4 semanas de histórico', () => {
    expect(avaliarMovimento(0, [1000, 1000, 1000])).toEqual({
      deveAlertar: false,
      totalCentavos: 0,
      mediaCentavos: null,
      percentualDaMedia: null,
    });
  });

  it('alerta abaixo de 70% da média', () => {
    expect(avaliarMovimento(6000, [10000, 10000, 10000, 10000, 1])).toEqual({
      deveAlertar: true,
      totalCentavos: 6000,
      mediaCentavos: 10000,
      percentualDaMedia: 60,
    });
    expect(avaliarMovimento(7000, [10000, 10000, 10000, 10000]).deveAlertar).toBe(false);
    expect(avaliarMovimento(0, [0, 0, 0, 0]).deveAlertar).toBe(false);
  });
});
