import { z } from 'zod';

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  API_PORTA: z.coerce.number().int().default(3000),
  DATABASE_URL: z.string().min(1),
  REDIS_URL: z.string().min(1).default('redis://localhost:6379'),
  WEB_URL: z.string().url().default('http://localhost:5173'),
  SESSAO_SEGREDO: z.string().default(''),
  ADMIN_CHAVE: z.string().default(''),
  WHATSAPP_MODO: z.enum(['real', 'simulador']).default('simulador'),
  WHATSAPP_APP_SECRET: z.string().default(''),
  WHATSAPP_VERIFY_TOKEN: z.string().default(''),
});

export type Env = z.infer<typeof envSchema>;

export function carregarEnv(origem: NodeJS.ProcessEnv = process.env): Env {
  return envSchema.parse(origem);
}
