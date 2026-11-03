import { describe, expect, it } from 'vitest';
import { FILAS } from '@pulso/shared';
import { processadores } from './index.js';

describe('processadores', () => {
  it('tem um processador para cada fila', () => {
    expect(Object.keys(processadores).sort()).toEqual(Object.values(FILAS).sort());
  });
});
