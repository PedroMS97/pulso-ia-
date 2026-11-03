import { Worker } from 'bullmq';
import { FILAS, type NomeFila } from '@pulso/shared';
import { carregarEnv } from './env.js';
import { processadores } from './processadores/index.js';

const env = carregarEnv();
const conexao = { url: env.REDIS_URL };

const workers = (Object.values(FILAS) as NomeFila[]).map(
  (nome) => new Worker(nome, processadores[nome] as never, { connection: conexao }),
);

const encerrar = async () => {
  await Promise.all(workers.map((w) => w.close()));
  process.exit(0);
};
process.on('SIGINT', encerrar);
process.on('SIGTERM', encerrar);
