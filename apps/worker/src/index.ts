import { PrismaClient } from '@prisma/client';
import { Queue, UnrecoverableError, Worker } from 'bullmq';
import { FILAS, type NomeFila } from '@pulso/shared';
import { iniciarAgendador, type FilaJobs } from './agendador.js';
import { criarRepositorioPrisma } from './dados/prisma.js';
import { carregarEnv } from './env.js';
import { criarFallbackClaude } from './llm.js';
import { criarLog, descreverErro } from './log.js';
import { criarProcessadores } from './processadores/index.js';
import { ErroEnvio, criarEnviadorCloudApi, criarEnviadorSimulador } from './whatsapp/enviador.js';
import { criarMensageiro } from './whatsapp/mensageiro.js';
import { criarEnviadorTwilio } from './whatsapp/twilio.js';

const env = carregarEnv();
const log = criarLog();
const conexao = { url: env.REDIS_URL };
const prisma = new PrismaClient();
const repo = criarRepositorioPrisma(prisma);
const agora = () => new Date();

const enviador =
  env.WHATSAPP_MODO === 'simulador'
    ? criarEnviadorSimulador(log)
    : env.WHATSAPP_MODO === 'twilio'
      ? criarEnviadorTwilio({
          accountSid: env.TWILIO_ACCOUNT_SID,
          authToken: env.TWILIO_AUTH_TOKEN,
          from: env.TWILIO_WHATSAPP_FROM,
          ...(env.TWILIO_STATUS_CALLBACK_URL
            ? { statusCallbackUrl: env.TWILIO_STATUS_CALLBACK_URL }
            : {}),
          log,
        })
      : criarEnviadorCloudApi({
          token: env.WHATSAPP_TOKEN,
          phoneNumberId: env.WHATSAPP_PHONE_NUMBER_ID,
          versaoGraph: env.WHATSAPP_GRAPH_VERSAO,
          log,
        });

const processadores = criarProcessadores({
  repo,
  mensageiro: criarMensageiro({ repo, enviador, agora, log }),
  agora,
  webUrl: env.WEB_URL,
  ...(env.ANTHROPIC_API_KEY
    ? {
        fallbackLlm: criarFallbackClaude({
          apiKey: env.ANTHROPIC_API_KEY,
          modelo: env.ANTHROPIC_MODELO,
        }),
      }
    : {}),
  log,
});

const workers = (Object.values(FILAS) as NomeFila[]).map((nome) => {
  const worker = new Worker(
    nome,
    async (job) => {
      try {
        await (processadores[nome] as (j: typeof job) => Promise<void>)(job);
      } catch (e) {
        // Erro permanente da Meta (ex.: número inválido): não adianta tentar de novo.
        if (e instanceof ErroEnvio && !e.transitorio) throw new UnrecoverableError(e.message);
        throw e;
      }
    },
    {
      connection: conexao,
      concurrency: 5,
      // Bem abaixo do limite de envio da Cloud API.
      limiter: { max: 20, duration: 1_000 },
    },
  );
  worker.on('failed', (job, erro) => {
    log.error(
      { fila: nome, jobId: job?.id, tentativas: job?.attemptsMade, erro: descreverErro(erro) },
      'job falhou',
    );
  });
  return worker;
});

const filasAgendadas = {
  [FILAS.fechamentoDiario]: new Queue(FILAS.fechamentoDiario, { connection: conexao }),
  [FILAS.alertaMovimento]: new Queue(FILAS.alertaMovimento, { connection: conexao }),
};
const filaJobs: FilaJobs = {
  async adicionar(fila, dados, jobId) {
    await filasAgendadas[fila].add(fila, dados, {
      jobId,
      attempts: 5,
      backoff: { type: 'exponential', delay: 30_000 },
      // Retido por 3 dias: o jobId repetido no mesmo dia é descartado pelo BullMQ.
      removeOnComplete: { age: 3 * 24 * 3600 },
      removeOnFail: { age: 30 * 24 * 3600 },
    });
  },
};
const pararAgendador = iniciarAgendador({
  repo,
  fila: filaJobs,
  agora,
  log,
  intervaloMs: env.AGENDADOR_INTERVALO_MS,
});

log.info(
  { modo: env.WHATSAPP_MODO, filas: Object.values(FILAS), llm: Boolean(env.ANTHROPIC_API_KEY) },
  'worker iniciado',
);

const encerrar = async () => {
  pararAgendador();
  await Promise.all(workers.map((w) => w.close()));
  await Promise.all(Object.values(filasAgendadas).map((q) => q.close()));
  await prisma.$disconnect();
  process.exit(0);
};
process.on('SIGINT', encerrar);
process.on('SIGTERM', encerrar);
