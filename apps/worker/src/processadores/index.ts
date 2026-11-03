import type { Job } from 'bullmq';
import { FILAS, type NomeFila, type PayloadsFila } from '@pulso/shared';

export type Processador<N extends NomeFila> = (job: Job<PayloadsFila[N]>) => Promise<void>;

/** Implementação: tarefa 06 (whatsapp). Validar `job.data` com `SCHEMAS_FILA[nome]`. */
export const processadores: { [N in NomeFila]: Processador<N> } = {
  [FILAS.mensagemRecebida]: async () => {
    throw new Error('mensagem-recebida: não implementado');
  },
  [FILAS.fechamentoDiario]: async () => {
    throw new Error('fechamento-diario: não implementado');
  },
  [FILAS.alertaMovimento]: async () => {
    throw new Error('alerta-movimento: não implementado');
  },
};
