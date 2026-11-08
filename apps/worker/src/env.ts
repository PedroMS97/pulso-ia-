import { z } from 'zod';

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  DATABASE_URL: z.string().min(1),
  REDIS_URL: z.string().min(1).default('redis://localhost:6379'),
  WEB_URL: z.string().url().default('http://localhost:5173'),
  /** real = Meta Cloud API; twilio = WhatsApp pelo Twilio (testes com o sandbox). */
  WHATSAPP_MODO: z.enum(['real', 'simulador', 'twilio']).default('simulador'),
  WHATSAPP_TOKEN: z.string().default(''),
  WHATSAPP_PHONE_NUMBER_ID: z.string().default(''),
  /** Versão da Graph API usada no envio. */
  WHATSAPP_GRAPH_VERSAO: z
    .string()
    .regex(/^v\d+\.\d+$/)
    .default('v23.0'),
  TWILIO_ACCOUNT_SID: z.string().default(''),
  TWILIO_AUTH_TOKEN: z.string().default(''),
  /** Remetente do WhatsApp no Twilio (no sandbox: +14155238886). */
  TWILIO_WHATSAPP_FROM: z.string().default(''),
  /** URL pública de /webhooks/twilio para os status de entrega (opcional). */
  TWILIO_STATUS_CALLBACK_URL: z.union([z.literal(''), z.string().url()]).default(''),
  /** Intervalo do agendador de jobs (ms). */
  AGENDADOR_INTERVALO_MS: z.coerce.number().int().min(5_000).default(60_000),
  ANTHROPIC_API_KEY: z.string().default(''),
  ANTHROPIC_MODELO: z.string().default('claude-haiku-5-5'),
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
  if (env.WHATSAPP_MODO === 'real' && (!env.WHATSAPP_TOKEN || !env.WHATSAPP_PHONE_NUMBER_ID)) {
    throw new Error('WHATSAPP_MODO=real exige WHATSAPP_TOKEN e WHATSAPP_PHONE_NUMBER_ID.');
  }
  if (
    env.WHATSAPP_MODO === 'twilio' &&
    (!env.TWILIO_ACCOUNT_SID || !env.TWILIO_AUTH_TOKEN || !env.TWILIO_WHATSAPP_FROM)
  ) {
    throw new Error(
      'WHATSAPP_MODO=twilio exige TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN e TWILIO_WHATSAPP_FROM.',
    );
  }
  return env;
}
