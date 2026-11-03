/** Produtor da fila `mensagem-recebida` (BullMQ). */
import { Queue } from 'bullmq';
import {
  FILAS,
  idJobMensagemRecebida,
  jobMensagemRecebidaSchema,
  type JobMensagemRecebida,
} from '@pulso/shared';

export interface FilaMensagens {
  enfileirar(job: JobMensagemRecebida): Promise<void>;
  fechar(): Promise<void>;
}

/** Retry do job: o worker relança em erro transitório (banco, envio). */
export const OPCOES_JOB_MENSAGEM = {
  attempts: 5,
  backoff: { type: 'exponential', delay: 2_000 },
  removeOnComplete: { age: 7 * 24 * 3600 },
  removeOnFail: { age: 30 * 24 * 3600 },
} as const;

/** A conexão com o Redis só abre no primeiro envio (testes e /saude não precisam dela). */
export function criarFilaMensagensBullmq(redisUrl: string): FilaMensagens {
  let fila: Queue | undefined;
  return {
    async enfileirar(job) {
      const dados = jobMensagemRecebidaSchema.parse(job);
      fila ??= new Queue(FILAS.mensagemRecebida, { connection: { url: redisUrl } });
      // jobId determinístico: o mesmo wa_message_id não vira dois jobs.
      await fila.add(FILAS.mensagemRecebida, dados, {
        ...OPCOES_JOB_MENSAGEM,
        jobId: idJobMensagemRecebida(dados.waMessageId),
      });
    },
    async fechar() {
      await fila?.close();
    },
  };
}
