import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  parsear,
  PROMPT_SISTEMA_LLM,
  montarEntradaLlm,
  TIMEOUT_LLM_PADRAO_MS,
  type FallbackLlm,
} from './index.js';
import { distancia } from './texto.js';
import { lerNumero, lerValorToken } from './valor.js';

const profissionais = ['Rafa', 'Bia', 'Ana Paula', 'João Pedro'];

describe('tabela da seção 5', () => {
  it('vendi 150 pix ração', async () => {
    expect(await parsear('vendi 150 pix ração')).toEqual({
      tipo: 'venda',
      valorCentavos: 15000,
      metodo: 'pix',
      metodoAssumido: false,
      descricao: 'Ração',
      profissional: null,
      fonte: 'regras',
    });
  });
  it('Corte + barba 70 pix', async () => {
    expect(await parsear('Corte + barba 70 pix')).toMatchObject({
      tipo: 'venda',
      valorCentavos: 7000,
      metodo: 'pix',
      descricao: 'Corte + barba',
    });
  });
  it('corte 45 dinheiro rafa', async () => {
    expect(await parsear('corte 45 dinheiro rafa', { profissionais })).toMatchObject({
      tipo: 'venda',
      valorCentavos: 4500,
      metodo: 'dinheiro',
      descricao: 'Corte',
      profissional: 'Rafa',
    });
  });
  it('recebi R$ 1.250,00 no cartão', async () => {
    expect(await parsear('recebi R$ 1.250,00 no cartão')).toMatchObject({
      tipo: 'venda',
      valorCentavos: 125000,
      metodo: 'cartao',
      descricao: 'Venda avulsa',
    });
  });
  it('80', async () => {
    expect(await parsear('80')).toMatchObject({
      tipo: 'venda',
      valorCentavos: 8000,
      metodo: 'pix',
      metodoAssumido: true,
      descricao: 'Venda avulsa',
    });
  });
  it('como está hoje?', async () => {
    expect(await parsear('como está hoje?')).toEqual({
      tipo: 'comando',
      comando: 'hoje',
      fonte: 'regras',
    });
  });
  it('quero ver o painel', async () => {
    expect(await parsear('quero ver o painel')).toEqual({
      tipo: 'comando',
      comando: 'painel',
      fonte: 'regras',
    });
  });
  it('oi', async () => {
    expect(await parsear('oi')).toEqual({ tipo: 'comando', comando: 'ajuda', fonte: 'regras' });
  });
  it('vendi pix', async () => {
    expect(await parsear('vendi pix')).toEqual({
      tipo: 'erro',
      motivo: 'valor_ausente',
      fonte: 'regras',
    });
  });
});

describe('vendas: casos próprios', () => {
  const casos: [string, Record<string, unknown>][] = [
    ['70,50 pix', { valorCentavos: 7050, metodo: 'pix' }],
    ['70,5 pix', { valorCentavos: 7050 }],
    ['70.50 dinheiro', { valorCentavos: 7050, metodo: 'dinheiro' }],
    ['1.250 cartão', { valorCentavos: 125000, metodo: 'cartao' }],
    ['R$1.250,00 debito', { valorCentavos: 125000, metodo: 'cartao', descricao: 'Venda avulsa' }],
    [
      'banho e tosa 90 reais no crédito',
      { valorCentavos: 9000, metodo: 'cartao', descricao: 'Banho e tosa' },
    ],
    ['camiseta 59,90reais pix', { valorCentavos: 5990, descricao: 'Camiseta' }],
    ['VENDI 150 PIX RAÇÃO', { valorCentavos: 15000, metodo: 'pix', descricao: 'Ração' }],
    ['racao 150 pix', { descricao: 'Racao' }],
    [
      'Ração Golden 15kg 189,90 no cartão de crédito',
      { valorCentavos: 18990, metodo: 'cartao', descricao: 'Ração Golden 15kg' },
    ],
    ['corte 45 dinehiro', { valorCentavos: 4500, metodo: 'dinheiro', descricao: 'Corte' }],
    ['escova 60 em espécie', { metodo: 'dinheiro', descricao: 'Escova' }],
    ['manicure 35 crédto', { metodo: 'cartao', descricao: 'Manicure' }],
    ['Rafa corte 45 pix', { profissional: 'Rafa', descricao: 'Corte' }],
    ['corte com a bia 50', { profissional: 'Bia', descricao: 'Corte', metodoAssumido: true }],
    ['progressiva 250 ana paula cartao', { profissional: 'Ana Paula', descricao: 'Progressiva' }],
    ['barba 30 joão pix', { profissional: 'João Pedro', descricao: 'Barba' }],
    ['2 mil cartão reforma', { valorCentavos: 200000, descricao: 'Reforma' }],
    ['3k pix pacote', { valorCentavos: 300000, descricao: 'Pacote' }],
    ['2 cortes R$ 90 pix', { valorCentavos: 9000, descricao: '2 cortes' }],
    ['corte 45 hoje', { valorCentavos: 4500, descricao: 'Corte' }],
    ['oi, vendi 50 no pix', { valorCentavos: 5000, descricao: 'Venda avulsa' }],
    ['lança 120 de ração no pix.', { valorCentavos: 12000, descricao: 'Ração' }],
    ['  coleira   35   pix  ', { valorCentavos: 3500, descricao: 'Coleira' }],
    ['100000 pix', { valorCentavos: 10_000_000 }],
  ];
  it.each(casos)('%s', async (mensagem, esperado) => {
    expect(await parsear(mensagem, { profissionais })).toMatchObject({
      tipo: 'venda',
      fonte: 'regras',
      ...esperado,
    });
  });
});

describe('comandos e erros', () => {
  const comandos: [string, string][] = [
    ['hoje', 'hoje'],
    ['HOJE', 'hoje'],
    ['quanto vendi hoje', 'hoje'],
    ['semana', 'semana'],
    ['como foi a semna?', 'semana'],
    ['meta', 'meta'],
    ['e a meta?', 'meta'],
    ['painel', 'painel'],
    ['me manda o link', 'painel'],
    ['desfazer', 'desfazer'],
    ['desfaser', 'desfazer'],
    ['cancela o último', 'desfazer'],
    ['ajuda', 'ajuda'],
    ['como funciona?', 'ajuda'],
    ['Bom dia!', 'ajuda'],
    ['?', 'ajuda'],
    ['', 'ajuda'],
  ];
  it.each(comandos)('%s → %s', async (mensagem, comando) => {
    expect(await parsear(mensagem)).toEqual({ tipo: 'comando', comando, fonte: 'regras' });
  });

  it.each([
    ['vendi no cartão', 'valor_ausente'],
    ['recebi dinheiro do corte', 'valor_ausente'],
    ['0 pix', 'valor_invalido'],
    ['0,00 dinheiro', 'valor_invalido'],
    ['100.000,01 pix', 'valor_acima_limite'],
    ['200 mil pix', 'valor_acima_limite'],
  ])('%s → erro %s', async (mensagem, motivo) => {
    expect(await parsear(mensagem)).toEqual({ tipo: 'erro', motivo, fonte: 'regras' });
  });

  it.each([
    'paguei 50 de luz',
    'metade 50 pix metade 50 cartão',
    '40 pix 30 dinheiro',
    'corte 45 rafa bia',
    '1,250 pix',
    'corte e barba',
    'meta 5000',
  ])('sem certeza e sem fallback vira ajuda: %s', async (mensagem) => {
    expect(await parsear(mensagem, { profissionais })).toEqual({
      tipo: 'comando',
      comando: 'ajuda',
      fonte: 'regras',
    });
  });
});

describe('fallback LLM', () => {
  afterEach(() => vi.useRealTimers());

  const saida = (extra: Record<string, unknown> = {}) => ({
    intencao: 'venda',
    valor_centavos: 4000,
    metodo: 'pix',
    descricao: 'banho',
    profissional: null,
    ...extra,
  });

  it('não é chamado quando as regras têm certeza', async () => {
    const llm = vi.fn<FallbackLlm>();
    await parsear('corte 45 pix', { fallbackLlm: llm });
    expect(llm).not.toHaveBeenCalled();
  });

  it('recebe mensagem e profissionais; venda validada', async () => {
    const llm = vi.fn<FallbackLlm>(async () => saida({ profissional: 'bia', metodo: null }));
    const r = await parsear('40 pix 30 dinheiro banho', { fallbackLlm: llm, profissionais });
    expect(llm).toHaveBeenCalledWith(
      { mensagem: '40 pix 30 dinheiro banho', profissionais },
      expect.objectContaining({ signal: expect.any(AbortSignal) }),
    );
    expect(r).toEqual({
      tipo: 'venda',
      valorCentavos: 4000,
      metodo: 'pix',
      metodoAssumido: true,
      descricao: 'Banho',
      profissional: 'Bia',
      fonte: 'llm',
    });
  });

  it('aceita JSON em string, com texto em volta', async () => {
    const llm: FallbackLlm = async () =>
      'Aqui: ' + JSON.stringify(saida({ descricao: null, metodo: 'cartao' })) + ' fim';
    expect(await parsear('40 pix 30 dinheiro', { fallbackLlm: llm })).toMatchObject({
      tipo: 'venda',
      valorCentavos: 4000,
      metodo: 'cartao',
      metodoAssumido: false,
      descricao: 'Venda avulsa',
    });
  });

  it('comando vindo do LLM', async () => {
    const llm: FallbackLlm = async () => saida({ intencao: 'meta', valor_centavos: null });
    expect(await parsear('quanto falta pra bater o mês', { fallbackLlm: llm })).toMatchObject({
      tipo: 'comando',
      fonte: 'llm',
    });
  });

  it('profissional fora da lista é ignorado', async () => {
    const llm: FallbackLlm = async () => saida({ profissional: 'Zé' });
    expect(await parsear('40 pix 30 dinheiro', { fallbackLlm: llm, profissionais })).toMatchObject({
      profissional: null,
    });
  });

  it('nunca aceita valor que não está na mensagem', async () => {
    const llm: FallbackLlm = async () => saida({ valor_centavos: 7000 });
    expect(await parsear('40 pix 30 dinheiro', { fallbackLlm: llm })).toEqual({
      tipo: 'erro',
      motivo: 'valor_ausente',
      fonte: 'llm',
    });
    const semNumero: FallbackLlm = async () => saida({ valor_centavos: 4500 });
    expect(await parsear('corte e barba', { fallbackLlm: semNumero })).toMatchObject({
      motivo: 'valor_ausente',
    });
    const nulo: FallbackLlm = async () => saida({ valor_centavos: null });
    expect(await parsear('corte e barba', { fallbackLlm: nulo })).toMatchObject({
      motivo: 'valor_ausente',
    });
  });

  it('valor zero, negativo ou acima do limite vira erro', async () => {
    expect(
      await parsear('0 pix 30 dinheiro', { fallbackLlm: async () => saida({ valor_centavos: 0 }) }),
    ).toMatchObject({
      motivo: 'valor_invalido',
      fonte: 'llm',
    });
    expect(
      await parsear('corte', { fallbackLlm: async () => saida({ valor_centavos: -5 }) }),
    ).toMatchObject({
      motivo: 'valor_invalido',
    });
    expect(
      await parsear('200.000 pix 30 dinheiro', {
        fallbackLlm: async () => saida({ valor_centavos: 20_000_000 }),
      }),
    ).toMatchObject({ motivo: 'valor_acima_limite', fonte: 'llm' });
  });

  it.each([
    ['JSON fora do schema', async () => ({ intencao: 'comprar' })],
    ['valor não inteiro', async () => saida({ valor_centavos: 40.5 })],
    ['string sem JSON', async () => 'não sei'],
    ['JSON quebrado', async () => '{"intencao": '],
    [
      'erro na chamada',
      async () => {
        throw new Error('500');
      },
    ],
  ] as [string, FallbackLlm][])('%s → ajuda', async (_nome, llm) => {
    expect(await parsear('40 pix 30 dinheiro', { fallbackLlm: llm })).toEqual({
      tipo: 'comando',
      comando: 'ajuda',
      fonte: 'regras',
    });
  });

  it('timeout padrão de 5 s aborta o sinal e responde ajuda', async () => {
    vi.useFakeTimers();
    expect(TIMEOUT_LLM_PADRAO_MS).toBe(5000);
    let sinal: AbortSignal | undefined;
    const llm: FallbackLlm = (_e, { signal }) => {
      sinal = signal;
      return new Promise(() => {});
    };
    const promessa = parsear('40 pix 30 dinheiro', { fallbackLlm: llm });
    await vi.advanceTimersByTimeAsync(4999);
    expect(sinal?.aborted).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    expect(await promessa).toEqual({ tipo: 'comando', comando: 'ajuda', fonte: 'regras' });
    expect(sinal?.aborted).toBe(true);
  });

  it('timeout configurável', async () => {
    const lento: FallbackLlm = () => new Promise((ok) => setTimeout(() => ok(saida()), 200));
    expect(
      await parsear('40 pix 30 dinheiro', { fallbackLlm: lento, timeoutLlmMs: 10 }),
    ).toMatchObject({ comando: 'ajuda' });
  });

  it('prompt e entrada do LLM', () => {
    expect(PROMPT_SISTEMA_LLM).toContain('valor_centavos');
    expect(montarEntradaLlm({ mensagem: 'x', profissionais: ['Rafa'] })).toBe(
      'Profissionais da loja: Rafa\nMensagem: x',
    );
    expect(montarEntradaLlm({ mensagem: 'x', profissionais: [] })).toContain('(nenhum)');
  });
});

describe('utilitários', () => {
  it('lerNumero', () => {
    expect(lerNumero('1.250,00')).toBe(125000);
    expect(lerNumero('12.345.678')).toBe(1234567800);
    expect(lerNumero('0,99')).toBe(99);
    expect(lerNumero('1,250')).toBeNull();
    expect(lerNumero('abc')).toBeNull();
  });
  it('lerValorToken', () => {
    expect(lerValorToken('r$70')).toEqual({ centavos: 7000, comMoeda: true, multiplicado: false });
    expect(lerValorToken('1,5mil')).toEqual({
      centavos: 150000,
      comMoeda: false,
      multiplicado: true,
    });
    expect(lerValorToken('10x').centavos).toBeNull();
  });
  it('distancia', () => {
    expect(distancia('dinheiro', 'dinehiro')).toBe(1);
    expect(distancia('pix', 'pix')).toBe(0);
    expect(distancia('', 'abc')).toBe(3);
  });
});
