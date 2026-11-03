import type { Job } from 'bullmq';
import { FILAS, type NomeFila, type PayloadsFila } from '@pulso/shared';
import type { Contexto } from './contexto.js';
import { processarAlertaMovimento, processarFechamentoDiario } from './jobs.js';
import { processarMensagemRecebida } from './mensagem.js';

export type { Contexto } from './contexto.js';

export type Processador<N extends NomeFila> = (
  job: Pick<Job<PayloadsFila[N]>, 'data'>,
) => Promise<void>;

/** Um processador por fila. Cada um valida `job.data` com o schema de `@pulso/shared/fila`. */
export function criarProcessadores(ctx: Contexto): { [N in NomeFila]: Processador<N> } {
  return {
    [FILAS.mensagemRecebida]: async (job) => {
      await processarMensagemRecebida(ctx, job.data);
    },
    [FILAS.fechamentoDiario]: async (job) => {
      await processarFechamentoDiario(ctx, job.data);
    },
    [FILAS.alertaMovimento]: async (job) => {
      await processarAlertaMovimento(ctx, job.data);
    },
  };
}
