import { describe, expect, it } from 'vitest';
import { NaoImplementado, formatarMensagem, parsear, saidaLlmSchema } from './index.js';

// Substitua por testes reais nas tarefas 02 (calculos) e 03 (parser/mensagens).
describe('stubs', () => {
  it('parsear e formatarMensagem existem com as assinaturas finais', async () => {
    await expect(parsear('80')).rejects.toBeInstanceOf(NaoImplementado);
    expect(() => formatarMensagem({ tipo: 'sem_lancamento' })).toThrow(NaoImplementado);
  });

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
