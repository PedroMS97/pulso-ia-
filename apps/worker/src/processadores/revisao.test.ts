/**
 * Problemas encontrados na revisão (tarefa 07, docs/revisao-mvp.md).
 * `it.fails` documenta um defeito conhecido: o teste passa enquanto o defeito existe e
 * começa a falhar quando for corrigido — aí troque `it.fails` por `it`.
 */
import { describe, expect, it } from 'vitest';
import { cenario } from '../testes/cenario.js';

// Terça, 03/11/2026, 10:00 em São Paulo.
const TERCA_10H = '2026-11-03T13:00:00Z';

describe('revisão: desfazer com duas vendas no mesmo instante (R-02)', () => {
  // O timestamp da Meta tem resolução de segundos: duas mensagens mandadas no mesmo segundo
  // geram vendas com o mesmo `registrada_em`. O desempate do "desfazer" é a ordem de inserção
  // (memória) ou `id desc` (Prisma, uuid aleatório): pode excluir a venda anterior.
  it.fails('exclui a última venda lançada, não a anterior', async () => {
    const c = cenario({ agora: TERCA_10H });
    await c.receber('corte 45 pix');
    await c.receber('barba 30 pix');
    await c.receber('desfazer');
    expect(c.ultima()).toBe('↩️ Desfeito: R$ 30,00 · PIX · Barba');
    expect(c.vendasAtivas().map((v) => v.descricao)).toEqual(['Corte']);
  });
});
