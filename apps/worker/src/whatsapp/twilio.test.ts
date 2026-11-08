import { describe, expect, it } from 'vitest';
import { logMudo } from '../log.js';
import { CODIGO_FORA_DA_JANELA, ErroEnvio } from './enviador.js';
import { TEMPLATES } from './templates.js';
import { criarEnviadorTwilio, formularioTwilio } from './twilio.js';

function resposta(status: number, corpo: unknown, headers: Record<string, string> = {}) {
  return new Response(JSON.stringify(corpo), { status, headers });
}

const BASE = { accountSid: 'ACteste', authToken: 'segredo', from: '+14155238886', log: logMudo };

describe('cliente do Twilio', () => {
  it('monta o formulário com prefixo whatsapp: e callback opcional', () => {
    const f = formularioTwilio(
      '+5511987650001',
      { tipo: 'text', texto: 'oi' },
      { from: '+14155238886' },
    );
    expect(Object.fromEntries(f)).toEqual({
      To: 'whatsapp:+5511987650001',
      From: 'whatsapp:+14155238886',
      Body: 'oi',
    });
    const comCallback = formularioTwilio(
      '+5511987650001',
      { tipo: 'text', texto: 'oi' },
      { from: 'whatsapp:+14155238886', statusCallbackUrl: 'https://x.test/webhooks/twilio' },
    );
    expect(comCallback.get('From')).toBe('whatsapp:+14155238886');
    expect(comCallback.get('StatusCallback')).toBe('https://x.test/webhooks/twilio');
  });

  it('template vira o texto aprovado com os parâmetros preenchidos', () => {
    const f = formularioTwilio(
      '+5511987650001',
      {
        tipo: 'template',
        template: { nome: TEMPLATES.alerta, idioma: 'pt_BR', corpo: ['A', 'B'] },
      },
      { from: '+14155238886' },
    );
    expect(f.get('Body')).toBeTruthy();
    expect(f.get('Body')).not.toMatch(/\{\{\d\}\}/);
  });

  it('envia com Basic auth e devolve o MessageSid', async () => {
    const chamadas: { url: string; init: RequestInit }[] = [];
    const enviador = criarEnviadorTwilio({
      ...BASE,
      fetch: async (url, init) => {
        chamadas.push({ url: String(url), init: init! });
        return resposta(201, { sid: 'SM123', status: 'queued' });
      },
    });
    await expect(enviador.enviar('+5511987650001', { tipo: 'text', texto: 'oi' })).resolves.toEqual(
      {
        waMessageId: 'SM123',
      },
    );
    expect(chamadas[0]!.url).toBe(
      'https://api.twilio.com/2010-04-01/Accounts/ACteste/Messages.json',
    );
    const headers = chamadas[0]!.init.headers as Record<string, string>;
    expect(headers.authorization).toBe(
      `Basic ${Buffer.from('ACteste:segredo').toString('base64')}`,
    );
    expect(headers['content-type']).toBe('application/x-www-form-urlencoded');
    expect(String(chamadas[0]!.init.body)).toContain('To=whatsapp%3A%2B5511987650001');
  });

  it('tenta de novo em 429 e desiste em erro permanente', async () => {
    let n = 0;
    const esperas: number[] = [];
    const comLimite = criarEnviadorTwilio({
      ...BASE,
      dormir: async (ms) => {
        esperas.push(ms);
      },
      fetch: async () =>
        ++n === 1
          ? resposta(429, { code: 20429 }, { 'retry-after': '2' })
          : resposta(201, { sid: 'SMok' }),
    });
    await expect(
      comLimite.enviar('+5511987650001', { tipo: 'text', texto: 'oi' }),
    ).resolves.toEqual({
      waMessageId: 'SMok',
    });
    expect(esperas).toEqual([2000]);

    let chamadas = 0;
    const invalido = criarEnviadorTwilio({
      ...BASE,
      fetch: async () => {
        chamadas++;
        return resposta(400, { code: 21211, message: 'Invalid To' });
      },
    });
    const erro = await invalido
      .enviar('+5511987650001', { tipo: 'text', texto: 'oi' })
      .catch((e) => e);
    expect(erro).toBeInstanceOf(ErroEnvio);
    expect(erro).toMatchObject({ codigo: 21211, transitorio: false });
    expect(chamadas).toBe(1);
  });

  it('janela de 24 h fechada (63016) é traduzida para o código que o mensageiro entende', async () => {
    const enviador = criarEnviadorTwilio({
      ...BASE,
      fetch: async () => resposta(400, { code: 63016 }),
    });
    const erro = await enviador
      .enviar('+5511987650001', { tipo: 'text', texto: 'oi' })
      .catch((e) => e);
    expect(erro).toMatchObject({ codigo: CODIGO_FORA_DA_JANELA, transitorio: false });
  });
});
