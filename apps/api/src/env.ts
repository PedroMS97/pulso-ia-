import { z } from 'zod';

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  API_PORTA: z.coerce.number().int().default(3000),
  DATABASE_URL: z.string().min(1),
  REDIS_URL: z.string().min(1).default('redis://localhost:6379'),
  WEB_URL: z.string().url().default('http://localhost:5173'),
  SESSAO_SEGREDO: z.string().default(''),
  ADMIN_CHAVE: z.string().default(''),
  /** real = Meta Cloud API; twilio = WhatsApp pelo Twilio (testes com o sandbox). */
  WHATSAPP_MODO: z.enum(['real', 'simulador', 'twilio']).default('simulador'),
  WHATSAPP_APP_SECRET: z.string().default(''),
  WHATSAPP_VERIFY_TOKEN: z.string().default(''),
  TWILIO_AUTH_TOKEN: z.string().default(''),
  /** URL pública exata de /webhooks/twilio, igual à configurada no console do Twilio. */
  TWILIO_WEBHOOK_URL: z.union([z.literal(''), z.string().url()]).default(''),
});

/**
 * R-04: em produção o modo do WhatsApp precisa ser explícito e real. O simulador troca o envio
 * por log e expõe `/dev/*`; subir assim em produção ninguém perceberia.
 */
function exigirModoDeProducao(origem: NodeJS.ProcessEnv): void {
  if (origem.NODE_ENV !== 'production') return;
  if (!origem.WHATSAPP_MODO) {
    throw new Error('NODE_ENV=production exige WHATSAPP_MODO=real definido explicitamente.');
  }
  if (origem.WHATSAPP_MODO === 'simulador') {
    throw new Error(
      'WHATSAPP_MODO=simulador não é permitido com NODE_ENV=production. Use WHATSAPP_MODO=real.',
    );
  }
}

export type Env = z.infer<typeof envSchema>;

export function carregarEnv(origem: NodeJS.ProcessEnv = process.env): Env {
  exigirModoDeProducao(origem);
  const env = envSchema.parse(origem);
  return env;
}
