import { describe, expect, it } from 'vitest';
import {
  FILAS,
  SCHEMAS_FILA,
  idJobFechamentoDiario,
  idJobMensagemRecebida,
  jobMensagemRecebidaSchema,
} from './fila.js';

describe('fila', () => {
  it('nomes das filas', () => {
    expect(Object.values(FILAS)).toEqual([
      'mensagem-recebida',
      'fechamento-diario',
      'alerta-movimento',
    ]);
    expect(Object.keys(SCHEMAS_FILA)).toHaveLength(3);
  });

  it('valida job de mensagem recebida', () => {
    const job = {
      mensagemId: '0f8fad5b-d9cb-469f-a165-70867728950e',
      waMessageId: 'wamid.ABC',
      telefone: '+5511999998888',
      tipo: 'text',
      corpo: 'corte 45 pix',
      recebidaEm: '2026-11-02T20:00:00-03:00',
    };
    expect(jobMensagemRecebidaSchema.parse(job)).toEqual(job);
  });

  it('jobId determinístico', () => {
    expect(idJobFechamentoDiario('l1', '2026-11-02')).toBe('fechamento.l1.2026-11-02');
  });

  it('ids de job não têm `:` (o BullMQ recusa)', () => {
    expect(idJobMensagemRecebida('wamid.ABC:1')).toBe('msg.wamid.ABC_1');
    expect(idJobMensagemRecebida('wamid.ABC')).not.toContain(':');
  });
});
