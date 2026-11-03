import { describe, expect, it } from 'vitest';
import { saidaLlmSchema } from '@pulso/shared';
import { SCHEMA_SAIDA_LLM } from './llm.js';

describe('schema do fallback LLM', () => {
  it('tem os mesmos campos de saidaLlmSchema, todos obrigatórios', () => {
    const campos = Object.keys(saidaLlmSchema.shape).sort();
    expect(Object.keys(SCHEMA_SAIDA_LLM.properties).sort()).toEqual(campos);
    expect([...SCHEMA_SAIDA_LLM.required].sort()).toEqual(campos);
    expect(SCHEMA_SAIDA_LLM.properties.intencao.enum).toEqual(
      saidaLlmSchema.shape.intencao.options,
    );
  });
});
