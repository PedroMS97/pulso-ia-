import { z } from 'zod';

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  DATABASE_URL: z.string().min(1),
  REDIS_URL: z.string().min(1).default('redis://localhost:6379'),
  WEB_URL: z.string().url().default('http://localhost:5173'),
  WHATSAPP_MODO: z.enum(['real', 'simulador']).default('simulador'),
  WHATSAPP_TOKEN: z.string().default(''),
  WHATSAPP_PHONE_NUMBER_ID: z.string().default(''),
  ANTHROPIC_API_KEY: z.string().default(''),
  ANTHROPIC_MODELO: z.string().default('claude-haiku-5-5'),
});

export type Env = z.infer<typeof envSchema>;

export function carregarEnv(origem: NodeJS.ProcessEnv = process.env): Env {
  return envSchema.parse(origem);
}
