import { describe, expect, it } from 'vitest';
import { saidaLlmSchema } from './index.js';

// parsear/formatarMensagem têm testes em parser/ e mensagens/ (tarefa 03).
describe('stubs', () => {
  it('schema da saída do LLM', () => {
    expect(
      saidaLlmSchema.safeParse({
        intencao: 'venda',
        valor_centavos: 7000,
        metodo: 'pix',
        descricao: 'Corte + barba',
        profissional: null,
      }).success,
    ).toBe(true);
  });
});
