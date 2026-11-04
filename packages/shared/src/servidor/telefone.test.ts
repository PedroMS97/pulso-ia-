import { describe, expect, it } from 'vitest';
import { mascararTelefone, variantesTelefone } from './telefone.js';

describe('telefone', () => {
  it('mascara para log', () => {
    expect(mascararTelefone('+5511987650001')).toBe('+55 11 9****-0001');
    expect(mascararTelefone('+14155550123')).toBe('+14****0123');
    expect(mascararTelefone('+123')).toBe('****');
  });

  it('gera a variante com e sem o 9º dígito para celular BR', () => {
    expect(variantesTelefone('+5511987650001')).toEqual(['+5511987650001', '+551187650001']);
    expect(variantesTelefone('+551187650001')).toEqual(['+551187650001', '+5511987650001']);
    // Fixo (começa com 2–5) e números de fora não ganham variante.
    expect(variantesTelefone('+551133330001')).toEqual(['+551133330001']);
    expect(variantesTelefone('+14155550123')).toEqual(['+14155550123']);
  });
});
