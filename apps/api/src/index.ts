import { criarApp } from './app.js';
import { carregarEnv } from './env.js';

const env = carregarEnv();
const app = await criarApp({
  logger: { level: env.NODE_ENV === 'production' ? 'info' : 'debug' },
  simulador: env.WHATSAPP_MODO === 'simulador',
});

await app.listen({ port: env.API_PORTA, host: '0.0.0.0' });
