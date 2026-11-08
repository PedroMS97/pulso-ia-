import { criarApp } from './app.js';
import { carregarEnv } from './env.js';

const env = carregarEnv();
const app = await criarApp({
  logger: { level: env.NODE_ENV === 'production' ? 'info' : 'debug' },
  simulador: env.WHATSAPP_MODO === 'simulador',
  producao: env.NODE_ENV === 'production',
  sessaoSegredo: env.SESSAO_SEGREDO,
  adminChave: env.ADMIN_CHAVE,
  whatsappAppSecret: env.WHATSAPP_APP_SECRET,
  whatsappVerifyToken: env.WHATSAPP_VERIFY_TOKEN,
  twilioAuthToken: env.TWILIO_AUTH_TOKEN,
  twilioWebhookUrl: env.TWILIO_WEBHOOK_URL,
  redisUrl: env.REDIS_URL,
});

await app.listen({ port: env.API_PORTA, host: '0.0.0.0' });
