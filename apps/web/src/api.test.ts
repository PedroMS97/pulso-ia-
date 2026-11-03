import { describe, expect, it } from 'vitest';
import { periodoSchema } from '@pulso/shared';
import { PERIODOS } from './api';

describe('web', () => {
  it('usa os períodos do contrato', () => {
    expect(PERIODOS).toEqual(periodoSchema.options);
  });
});
