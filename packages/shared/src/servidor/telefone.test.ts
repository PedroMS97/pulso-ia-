import { describe, expect, it } from 'vitest';
import { mascararTelefone, variantesTelefone } from './telefone.js';

describe('telefone', () => {
  it('mascara para log', () => {
    expect(mascararTelefone('+5524981232947')).toBe('+55 24 9****-2947');
    expect(mascararTelefone('+14155550123')).toBe('+14****0123');
    expect(mascararTelefone('+123')).toBe('****');
  });

  it('gera a variante com e sem o 9º dígito para celular BR', () => {
    expect(variantesTelefone('+5524981232947')).toEqual(['+5524981232947', '+552481232947']);
    expect(variantesTelefone('+552481232947')).toEqual(['+552481232947', '+5524981232947']);
    // Fixo (começa com 2–5) e números de fora não ganham variante.
    expect(variantesTelefone('+552433332947')).toEqual(['+552433332947']);
    expect(variantesTelefone('+14155550123')).toEqual(['+14155550123']);
  });
});
