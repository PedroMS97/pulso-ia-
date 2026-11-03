import { describe, expect, it } from 'vitest';
import {
  criarLojaCorpoSchema,
  rankingQuerySchema,
  resumoQuerySchema,
  vendasQuerySchema,
} from './contratos.js';

describe('contratos do painel', () => {
  it('periodo padrão é hoje e rejeita valores fora do enum', () => {
    expect(resumoQuerySchema.parse({}).periodo).toBe('hoje');
    expect(resumoQuerySchema.safeParse({ periodo: 'ano' }).success).toBe(false);
  });

  it('não aceita lojaId vindo do cliente (campo é descartado)', () => {
    const q = resumoQuerySchema.parse({ periodo: '7d', lojaId: 'x' });
    expect(q).toEqual({ periodo: '7d' });
  });

  it('converte limite de query string', () => {
    expect(vendasQuerySchema.parse({}).limite).toBe(20);
    expect(vendasQuerySchema.parse({ limite: '50' }).limite).toBe(50);
    expect(vendasQuerySchema.safeParse({ limite: '1000' }).success).toBe(false);
    expect(rankingQuerySchema.parse({ por: 'profissional' })).toEqual({
      periodo: 'hoje',
      por: 'profissional',
      limite: 5,
    });
  });

  it('valida corpo de criação de loja', () => {
    const corpo = criarLojaCorpoSchema.parse({
      nome: 'Barbearia do Zé',
      tipo: 'servico',
      dono: { nome: 'Zé', telefone: '+5511999998888' },
    });
    expect(corpo.horaFechamento).toBe('20:00');
    expect(corpo.diasFechados).toEqual([]);
    expect(
      criarLojaCorpoSchema.safeParse({ ...corpo, dono: { nome: 'Zé', telefone: '11999998888' } })
        .success,
    ).toBe(false);
  });
});
