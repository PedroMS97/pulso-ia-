import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import type { JobMensagemRecebida } from '@pulso/shared';
import { criarApp } from '../../app.js';
import { criarDadosMemoria } from '../painel/memoria.js';
import type { DadosWebhook } from './dados.js';
import type { FilaMensagens } from './fila.js';
import type { StatusSaida } from './meta.js';
import {
  assinarTwilio,
  assinaturaTwilioValida,
  extrairEventoTwilio,
  telefoneDoTwilio,
  type ParametrosTwilio,
} from './twilio.js';

const TOKEN = 'token-do-twilio';
const URL_PUBLICA = 'https://pulso-teste.trycloudflare.com/webhooks/twilio';

function recebida(sid: string, corpo: string, from = 'whatsapp:+5511987650001'): ParametrosTwilio {
  return [
    ['SmsMessageSid', sid],
    ['NumMedia', '0'],
    ['ProfileName', 'Dono'],
    ['MessageType', 'text'],
    ['SmsSid', sid],
    ['WaId', from.replace(/\D/g, '')],
    ['SmsStatus', 'received'],
    ['Body', corpo],
    ['To', 'whatsapp:+14155238886'],
    ['MessageSid', sid],
    ['AccountSid', 'ACteste'],
    ['From', from],
    ['ApiVersion', '2010-04-01'],
  ];
}

describe('assinatura do Twilio', () => {
  it('bate com o exemplo da documentação do Twilio', () => {
    const params: ParametrosTwilio = [
      ['CallSid', 'CA1234567890ABCDE'],
      ['Caller', '+12349013030'],
      ['Digits', '1234'],
      ['From', '+12349013030'],
      ['To', '+18005551212'],
    ];
    const url = 'https://mycompany.com/myapp.php?foo=1&bar=2';
    expect(assinarTwilio(url, params, '12345')).toBe('0/KCTR6DLpKmkAf8muzZqo1nDgQ=');
    // A ordem dos campos no corpo não importa.
    expect(
      assinaturaTwilioValida(url, [...params].reverse(), '0/KCTR6DLpKmkAf8muzZqo1nDgQ=', '12345'),
    ).toBe(true);
  });

  it('rejeita sem token, sem cabeçalho, com URL ou corpo diferentes', () => {
    const p = recebida('SM1', 'corte 45 pix');
    const ok = assinarTwilio(URL_PUBLICA, p, TOKEN);
    expect(assinaturaTwilioValida(URL_PUBLICA, p, ok, TOKEN)).toBe(true);
    expect(assinaturaTwilioValida(URL_PUBLICA, p, ok, '')).toBe(false);
    expect(assinaturaTwilioValida(URL_PUBLICA, p, undefined, TOKEN)).toBe(false);
    expect(assinaturaTwilioValida('http://localhost:8080/webhooks/twilio', p, ok, TOKEN)).toBe(
      false,
    );
    expect(assinaturaTwilioValida(URL_PUBLICA, recebida('SM1', 'corte 99 pix'), ok, TOKEN)).toBe(
      false,
    );
  });
});

describe('eventos do Twilio', () => {
  const agora = new Date('2026-11-08T13:00:00Z');

  it('mensagem recebida vira entrada com telefone E.164', () => {
    expect(extrairEventoTwilio(recebida('SM1', 'corte 45 pix'), agora)).toEqual({
      mensagem: {
        waMessageId: 'SM1',
        telefone: '+5511987650001',
        tipo: 'text',
        corpo: 'corte 45 pix',
        recebidaEm: agora,
      },
      status: null,
    });
    expect(telefoneDoTwilio('whatsapp:+5524999990000')).toBe('+5524999990000');
    expect(telefoneDoTwilio('whatsapp:abc')).toBeNull();
  });

  it('mídia não leva corpo; status de entrega é mapeado; o resto é ignorado', () => {
    const midia = recebida('SM2', '').map(([k, v]): [string, string] =>
      k === 'NumMedia' ? [k, '1'] : k === 'MessageType' ? [k, 'image'] : [k, v],
    );
    expect(extrairEventoTwilio(midia, agora).mensagem).toMatchObject({
      tipo: 'image',
      corpo: null,
    });

    const status = (s: string): ParametrosTwilio => [
      ['MessageSid', 'SM9'],
      ['MessageStatus', s],
      ['SmsStatus', s],
    ];
    expect(extrairEventoTwilio(status('delivered')).status).toEqual({
      waMessageId: 'SM9',
      status: 'entregue',
    });
    expect(extrairEventoTwilio(status('read')).status?.status).toBe('lida');
    expect(extrairEventoTwilio(status('undelivered')).status?.status).toBe('falhou');
    expect(extrairEventoTwilio(status('queued'))).toEqual({ mensagem: null, status: null });
    expect(extrairEventoTwilio([['Foo', 'bar']])).toEqual({ mensagem: null, status: null });
  });
});

describe('POST /webhooks/twilio', () => {
  let app: FastifyInstance;
  let entradas: { waMessageId: string; telefone: string }[];
  let statusRecebidos: StatusSaida[];
  let jobs: Map<string, JobMensagemRecebida>;

  beforeEach(async () => {
    entradas = [];
    statusRecebidos = [];
    jobs = new Map();
    const dados: DadosWebhook = {
      async registrarEntrada(m) {
        const i = entradas.findIndex((e) => e.waMessageId === m.waMessageId);
        if (i >= 0) return { id: `id-${i}`, status: 'processada', nova: false };
        entradas.push(m);
        return { id: `id-${entradas.length - 1}`, status: 'recebida', nova: true };
      },
      async atualizarStatusSaida(s) {
        statusRecebidos.push(s);
      },
      async conversa() {
        return [];
      },
    };
    const fila: FilaMensagens = {
      async enfileirar(job) {
        if (!jobs.has(job.waMessageId)) jobs.set(job.waMessageId, job);
      },
      async fechar() {},
    };
    app = await criarApp({
      dados: criarDadosMemoria(),
      dadosWebhook: dados,
      filaMensagens: fila,
      twilioAuthToken: TOKEN,
      twilioWebhookUrl: URL_PUBLICA,
    });
  });
  afterEach(async () => {
    await app.close();
  });

  const postar = (params: ParametrosTwilio, assinatura?: string) =>
    app.inject({
      method: 'POST',
      url: '/webhooks/twilio',
      headers: {
        'content-type': 'application/x-www-form-urlencoded',
        ...(assinatura ? { 'x-twilio-signature': assinatura } : {}),
      },
      payload: new URLSearchParams(params).toString(),
    });

  it('assinada: grava, enfileira e responde TwiML vazio', async () => {
    const p = recebida('SMabc', 'corte 45 pix');
    const r = await postar(p, assinarTwilio(URL_PUBLICA, p, TOKEN));
    expect(r.statusCode).toBe(200);
    expect(r.headers['content-type']).toContain('text/xml');
    expect(r.body).toContain('<Response></Response>');
    expect(jobs.get('SMabc')).toMatchObject({
      telefone: '+5511987650001',
      tipo: 'text',
      corpo: 'corte 45 pix',
    });
  });

  it('reenvio do mesmo MessageSid não gera job nem venda duplicada', async () => {
    const p = recebida('SMdup', 'corte 45 pix');
    const assinatura = assinarTwilio(URL_PUBLICA, p, TOKEN);
    await postar(p, assinatura);
    await postar(p, assinatura);
    expect(entradas).toHaveLength(1);
    expect(jobs.size).toBe(1);
  });

  it('sem assinatura ou com assinatura de outro token → 401, nada gravado', async () => {
    const p = recebida('SMx', 'corte 45 pix');
    expect((await postar(p)).statusCode).toBe(401);
    expect((await postar(p, assinarTwilio(URL_PUBLICA, p, 'outro'))).statusCode).toBe(401);
    expect(entradas).toHaveLength(0);
    expect(jobs.size).toBe(0);
  });

  it('status de entrega atualiza a mensagem de saída', async () => {
    const p: ParametrosTwilio = [
      ['MessageSid', 'SMsaida'],
      ['MessageStatus', 'read'],
      ['SmsStatus', 'read'],
    ];
    expect((await postar(p, assinarTwilio(URL_PUBLICA, p, TOKEN))).statusCode).toBe(200);
    expect(statusRecebidos).toEqual([{ waMessageId: 'SMsaida', status: 'lida' }]);
    expect(entradas).toHaveLength(0);
  });

  it('sem TWILIO_WEBHOOK_URL, confere com o host e o x-forwarded-proto da requisição', async () => {
    const semUrl = await criarApp({
      dados: criarDadosMemoria(),
      dadosWebhook: {
        registrarEntrada: async () => ({ id: 'x', status: 'recebida', nova: true }),
        atualizarStatusSaida: async () => {},
        conversa: async () => [],
      },
      filaMensagens: { enfileirar: async () => {}, fechar: async () => {} },
      twilioAuthToken: TOKEN,
    });
    const p = recebida('SMh', 'oi');
    const r = await semUrl.inject({
      method: 'POST',
      url: '/webhooks/twilio',
      headers: {
        'content-type': 'application/x-www-form-urlencoded',
        host: 'pulso-teste.trycloudflare.com',
        'x-forwarded-proto': 'https',
        'x-twilio-signature': assinarTwilio(URL_PUBLICA, p, TOKEN),
      },
      payload: new URLSearchParams(p).toString(),
    });
    expect(r.statusCode).toBe(200);
    await semUrl.close();
  });
});
