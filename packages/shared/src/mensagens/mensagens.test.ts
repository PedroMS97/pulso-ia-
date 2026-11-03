import { describe, expect, it } from 'vitest';
import { formatarMensagem, exemploLancamento, type EntradaMensagem } from './index.js';
import { contagem, dataCurta, dataHora, mesmoDiaPassado, reais, variacao } from './formato.js';

/** No máximo um emoji, e só no começo da primeira linha. */
function conferirEmoji(texto: string) {
  const emojis = texto.match(/\p{Extended_Pictographic}/gu) ?? [];
  expect(emojis.length).toBeLessThanOrEqual(1);
  if (emojis.length) expect(texto.startsWith(emojis[0]!)).toBe(true);
}

describe('formato', () => {
  it('reais', () => {
    expect(reais(118500)).toBe('R$ 1.185,00');
    expect(reais(7000)).toBe('R$ 70,00');
    expect(reais(5)).toBe('R$ 0,05');
    expect(reais(10_000_000)).toBe('R$ 100.000,00');
    expect(reais(-1250)).toBe('-R$ 12,50');
  });
  it('variação, contagem e datas', () => {
    expect(variacao(12.4)).toBe('+12%');
    expect(variacao(-8)).toBe('-8%');
    expect(variacao(0)).toBe('0%');
    expect(contagem(1, 'servico')).toBe('1 atendimento');
    expect(contagem(21, 'comercio')).toBe('21 vendas');
    expect(dataCurta('2026-10-31')).toBe('sáb, 31/10');
    expect(mesmoDiaPassado('2026-11-02')).toBe('segunda passada');
    expect(dataHora(new Date('2026-11-03T00:30:00Z'))).toBe('02/11 às 21:30');
  });
});

describe('formatarMensagem', () => {
  it('lançado (serviço) segue o exemplo da seção 6', () => {
    const texto = formatarMensagem({
      tipo: 'lancado',
      tipoLoja: 'servico',
      valorCentavos: 7000,
      metodo: 'pix',
      metodoAssumido: false,
      descricao: 'Corte + barba',
      profissional: null,
      hoje: { totalCentavos: 118500, quantidade: 21 },
    });
    expect(texto).toBe(
      '✅ Lançado! R$ 70,00 · PIX · Corte + barba\nHoje: R$ 1.185,00 em 21 atendimentos',
    );
  });

  it('lançado (comércio), com profissional e método assumido', () => {
    const texto = formatarMensagem({
      tipo: 'lancado',
      tipoLoja: 'comercio',
      valorCentavos: 8000,
      metodo: 'pix',
      metodoAssumido: true,
      descricao: 'Venda avulsa',
      profissional: 'Rafa',
      hoje: { totalCentavos: 8000, quantidade: 1 },
    });
    expect(texto).toContain('R$ 80,00 · PIX · Venda avulsa · Rafa');
    expect(texto).toContain('Hoje: R$ 80,00 em 1 venda');
    expect(texto).toContain('lancei como PIX');
    expect(texto).toContain('desfazer');
  });

  it('hoje', () => {
    const base = {
      tipo: 'hoje',
      tipoLoja: 'servico',
      totalCentavos: 118500,
      quantidade: 21,
      ticketMedioCentavos: 5643,
      anteriorTotalCentavos: 105800,
      variacaoPct: 12,
    } as const;
    const texto = formatarMensagem(base);
    expect(texto).toContain('R$ 1.185,00');
    expect(texto).toContain('21 atendimentos · ticket médio R$ 56,43');
    expect(texto).toContain('+12% (R$ 1.058,00)');
    expect(formatarMensagem({ ...base, variacaoPct: null })).toContain('sem base para comparar');
    expect(formatarMensagem({ ...base, quantidade: 0, totalCentavos: 0 })).toContain(
      'ainda não teve lançamento',
    );
  });

  it('semana com melhor dia e top 3', () => {
    const texto = formatarMensagem({
      tipo: 'semana',
      tipoLoja: 'comercio',
      totalCentavos: 842000,
      quantidade: 150,
      anteriorTotalCentavos: 780000,
      variacaoPct: 7.9,
      melhorDia: { data: '2026-10-31', totalCentavos: 190000 },
      topItens: [
        { nome: 'Ração', totalCentavos: 300000, quantidade: 20 },
        { nome: 'Banho', totalCentavos: 200000, quantidade: 40 },
        { nome: 'Coleira', totalCentavos: 50000, quantidade: 10 },
        { nome: 'Extra', totalCentavos: 1, quantidade: 1 },
      ],
    });
    expect(texto).toContain('150 vendas');
    expect(texto).toContain('vs. 7 dias anteriores: +8% (R$ 7.800,00)');
    expect(texto).toContain('Melhor dia: sáb, 31/10 · R$ 1.900,00');
    expect(texto).toContain('Mais vendidos:');
    expect(texto).toContain('3. Coleira · R$ 500,00 (10)');
    expect(texto).not.toContain('Extra');
    const servico = formatarMensagem({
      tipo: 'semana',
      tipoLoja: 'servico',
      totalCentavos: 0,
      quantidade: 0,
      anteriorTotalCentavos: 0,
      variacaoPct: null,
      melhorDia: null,
      topItens: [{ nome: 'Corte', totalCentavos: 100, quantidade: 1 }],
    });
    expect(servico).toContain('0 atendimentos');
    expect(servico).toContain('Serviços mais feitos:');
    expect(servico).not.toContain('Melhor dia');
  });

  it('meta', () => {
    const base = {
      tipo: 'meta',
      metaMensalCentavos: 2_000_000,
      realizadoCentavos: 1_240_000,
      percentual: 62,
      faltaPorDiaCentavos: 50667,
      diasAbertosRestantes: 15,
    } as const;
    expect(formatarMensagem(base)).toBe(
      '🎯 Meta do mês: R$ 12.400,00 de R$ 20.000,00 (62%)\nFaltam R$ 7.600,00: R$ 506,67 por dia nos 15 dias abertos que restam.',
    );
    expect(formatarMensagem({ ...base, diasAbertosRestantes: 1 })).toContain('1 dia aberto');
    expect(
      formatarMensagem({ ...base, diasAbertosRestantes: 0, faltaPorDiaCentavos: null }),
    ).toContain('não há mais dias abertos');
    expect(formatarMensagem({ ...base, realizadoCentavos: 2_100_000, percentual: 105 })).toContain(
      'Meta batida',
    );
    expect(formatarMensagem({ ...base, metaMensalCentavos: 0, percentual: null })).toContain(
      'ainda não tem meta',
    );
  });

  it('fechamento completo e mínimo', () => {
    const completo = formatarMensagem({
      tipo: 'fechamento',
      tipoLoja: 'servico',
      data: '2026-10-31',
      totalCentavos: 118500,
      variacaoPct: 12,
      quantidade: 21,
      ticketMedioCentavos: 5643,
      metodos: [
        { metodo: 'pix', percentual: 60 },
        { metodo: 'cartao', percentual: 30 },
        { metodo: 'dinheiro', percentual: 10 },
      ],
      maisVendido: 'Corte',
      profissionais: [{ nome: 'Rafa', totalCentavos: 70000, quantidade: 12 }],
      percentualMeta: 62,
    });
    expect(completo).toContain('Fechamento de sáb, 31/10');
    expect(completo).toContain('Faturamento: R$ 1.185,00 (+12% vs. sábado passado)');
    expect(completo).toContain('21 atendimentos');
    expect(completo).toContain('PIX 60% · Cartão 30% · Dinheiro 10%');
    expect(completo).toContain('Mais feito: Corte');
    expect(completo).toContain('Rafa: R$ 700,00 (12)');
    expect(completo).toContain('Meta do mês: 62%');
    const minimo = formatarMensagem({
      tipo: 'fechamento',
      tipoLoja: 'comercio',
      data: '2026-11-02',
      totalCentavos: 5000,
      variacaoPct: null,
      quantidade: 1,
      ticketMedioCentavos: 5000,
      metodos: [],
      maisVendido: 'Ração',
      profissionais: [],
      percentualMeta: null,
    });
    expect(minimo).toContain('Faturamento: R$ 50,00\n');
    expect(minimo).toContain('1 venda');
    expect(minimo).toContain('Mais vendido: Ração');
    expect(minimo).not.toContain('profissional');
    expect(minimo).not.toContain('Meta');
  });

  it('textos curtos', () => {
    expect(formatarMensagem({ tipo: 'sem_lancamento' })).toBe(
      'Hoje não teve lançamento. Tudo certo?',
    );
    expect(formatarMensagem({ tipo: 'nada_para_desfazer' })).toContain('10 minutos');
    expect(formatarMensagem({ tipo: 'nao_cadastrado' })).toContain('não está cadastrado');
    expect(
      formatarMensagem({
        tipo: 'desfeito',
        valorCentavos: 7000,
        metodo: 'cartao',
        descricao: 'Corte',
      }),
    ).toBe('↩️ Desfeito: R$ 70,00 · Cartão · Corte');
    expect(
      formatarMensagem({
        tipo: 'painel',
        url: 'https://pulso.app/p/abc',
        expiraEm: new Date('2026-11-03T00:30:00Z'),
      }),
    ).toBe('📱 Seu painel: https://pulso.app/p/abc\nO link vale por 24 h (até 02/11 às 21:30).');
    expect(
      formatarMensagem({
        tipo: 'meta_atingida',
        metaMensalCentavos: 2_000_000,
        realizadoCentavos: 2_035_000,
      }),
    ).toContain('(102%)');
    expect(
      formatarMensagem({ tipo: 'meta_atingida', metaMensalCentavos: 0, realizadoCentavos: 10 }),
    ).toContain('(100%)');
  });

  it('alerta de movimento por tipo de loja', () => {
    const base = {
      tipo: 'alerta_movimento',
      totalCentavos: 30000,
      mediaCentavos: 66000,
      percentualDaMedia: 45.4,
    } as const;
    expect(formatarMensagem({ ...base, tipoLoja: 'servico' })).toContain('Poucos atendimentos');
    const comercio = formatarMensagem({ ...base, tipoLoja: 'comercio' });
    expect(comercio).toContain('Vendas fracas');
    expect(comercio).toContain('R$ 300,00, 45% do normal');
  });

  it('erro e ajuda trazem exemplo conforme o tipo', () => {
    expect(
      formatarMensagem({ tipo: 'erro', tipoLoja: 'servico', motivo: 'valor_ausente' }),
    ).toContain('Exemplo: corte + barba 70 pix');
    expect(
      formatarMensagem({ tipo: 'erro', tipoLoja: 'comercio', motivo: 'valor_invalido' }),
    ).toContain('maior que zero');
    expect(
      formatarMensagem({ tipo: 'erro', tipoLoja: 'comercio', motivo: 'valor_acima_limite' }),
    ).toContain('R$ 100.000,00');
    const ajudaServico = formatarMensagem({ tipo: 'ajuda', tipoLoja: 'servico' });
    expect(ajudaServico).toContain('hoje: atendimentos de hoje');
    expect(ajudaServico).toContain(exemploLancamento('servico'));
    const ajudaComercio = formatarMensagem({ tipo: 'ajuda', tipoLoja: 'comercio' });
    expect(ajudaComercio).toContain('hoje: vendas de hoje');
    expect(ajudaComercio).toContain('ração 150 pix');
    for (const c of ['semana', 'meta', 'painel', 'desfazer'])
      expect(ajudaComercio).toContain(`${c}:`);
  });

  it('nenhum texto tem mais de um emoji nem emoji fora do início', () => {
    const entradas: EntradaMensagem[] = [
      {
        tipo: 'lancado',
        tipoLoja: 'servico',
        valorCentavos: 1,
        metodo: 'pix',
        metodoAssumido: true,
        descricao: 'x',
        profissional: 'R',
        hoje: { totalCentavos: 1, quantidade: 1 },
      },
      {
        tipo: 'hoje',
        tipoLoja: 'comercio',
        totalCentavos: 1,
        quantidade: 1,
        ticketMedioCentavos: 1,
        anteriorTotalCentavos: 1,
        variacaoPct: 1,
      },
      {
        tipo: 'meta',
        metaMensalCentavos: 10,
        realizadoCentavos: 1,
        percentual: 10,
        faltaPorDiaCentavos: 1,
        diasAbertosRestantes: 9,
      },
      {
        tipo: 'alerta_movimento',
        tipoLoja: 'comercio',
        totalCentavos: 1,
        mediaCentavos: 2,
        percentualDaMedia: 50,
      },
      { tipo: 'meta_atingida', metaMensalCentavos: 1, realizadoCentavos: 1 },
      { tipo: 'painel', url: 'u', expiraEm: new Date() },
      { tipo: 'desfeito', valorCentavos: 1, metodo: 'pix', descricao: 'x' },
      { tipo: 'ajuda', tipoLoja: 'servico' },
      { tipo: 'erro', tipoLoja: 'servico', motivo: 'valor_ausente' },
    ];
    for (const e of entradas) conferirEmoji(formatarMensagem(e));
  });
});
