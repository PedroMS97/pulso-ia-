/** R-04: produção não sobe em modo simulador nem sem WHATSAPP_MODO explícito. */
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { carregarEnv } from './env.js';

const BASE = { DATABASE_URL: 'postgresql://x:y@127.0.0.1:1/nada' };
const REAL = { WHATSAPP_MODO: 'real', WHATSAPP_TOKEN: 't', WHATSAPP_PHONE_NUMBER_ID: '1' };

describe('carregarEnv (R-04)', () => {
  it('produção com WHATSAPP_MODO=simulador → erro', () => {
    expect(() =>
      carregarEnv({ ...BASE, NODE_ENV: 'production', WHATSAPP_MODO: 'simulador' }),
    ).toThrow(/simulador não é permitido com NODE_ENV=production/);
  });

  it('produção sem WHATSAPP_MODO → erro', () => {
    expect(() => carregarEnv({ ...BASE, NODE_ENV: 'production' })).toThrow(
      /exige WHATSAPP_MODO=real/,
    );
    expect(() => carregarEnv({ ...BASE, NODE_ENV: 'production', WHATSAPP_MODO: '' })).toThrow(
      /exige WHATSAPP_MODO=real/,
    );
  });

  it('produção com WHATSAPP_MODO=real → ok', () => {
    expect(carregarEnv({ ...BASE, ...REAL, NODE_ENV: 'production' }).WHATSAPP_MODO).toBe('real');
  });

  it('desenvolvimento e teste continuam com simulador por padrão', () => {
    expect(carregarEnv({ ...BASE }).WHATSAPP_MODO).toBe('simulador');
    expect(carregarEnv({ ...BASE, NODE_ENV: 'development' }).WHATSAPP_MODO).toBe('simulador');
    expect(carregarEnv({ ...BASE, NODE_ENV: 'test' }).WHATSAPP_MODO).toBe('simulador');
  });
});

describe('start do processo (R-04)', () => {
  it('recusa iniciar com NODE_ENV=production e WHATSAPP_MODO=simulador', () => {
    const raiz = fileURLToPath(new URL('..', import.meta.url));
    const r = spawnSync(process.execPath, ['--import', 'tsx', 'src/index.ts'], {
      cwd: raiz,
      env: { PATH: process.env.PATH, ...BASE, NODE_ENV: 'production', WHATSAPP_MODO: 'simulador' },
      encoding: 'utf8',
      timeout: 30_000,
    });
    expect(r.status).not.toBe(0);
    expect(r.stderr).toMatch(/simulador não é permitido com NODE_ENV=production/);
  }, 40_000);
});

describe('carregarEnv (modo twilio)', () => {
  const TWILIO = {
    WHATSAPP_MODO: 'twilio',
    TWILIO_ACCOUNT_SID: 'ACx',
    TWILIO_AUTH_TOKEN: 't',
    TWILIO_WHATSAPP_FROM: '+14155238886',
  };

  it('aceita com as três variáveis do Twilio', () => {
    expect(carregarEnv({ ...BASE, ...TWILIO }).WHATSAPP_MODO).toBe('twilio');
  });

  it('recusa sem token ou sem remetente', () => {
    expect(() => carregarEnv({ ...BASE, ...TWILIO, TWILIO_AUTH_TOKEN: '' })).toThrow(
      /WHATSAPP_MODO=twilio exige/,
    );
    expect(() => carregarEnv({ ...BASE, ...TWILIO, TWILIO_WHATSAPP_FROM: '' })).toThrow(
      /WHATSAPP_MODO=twilio exige/,
    );
  });
});
