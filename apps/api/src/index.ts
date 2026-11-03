import { criarApp } from './app.js';
import { carregarEnv } from './env.js';

const env = carregarEnv();
const app = await criarApp({
  logger: { level: env.NODE_ENV === 'production' ? 'info' : 'debug' },
  simulador: env.WHATSAPP_MODO === 'simulador',
  producao: env.NODE_ENV === 'production',
  sessaoSegredo: env.SESSAO_SEGREDO,
  adminChave: env.ADMIN_CHAVE,
});

await app.listen({ port: env.API_PORTA, host: '0.0.0.0' });
