import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import type { JobMensagemRecebida, StatusMensagem } from '@pulso/shared';
import { criarApp } from '../../app.js';
import { criarDadosMemoria } from '../painel/memoria.js';
import { STATUS_ANTERIORES, type DadosWebhook } from './dados.js';
import type { FilaMensagens } from './fila.js';
import { assinarCorpo, mascararTelefone } from './meta.js';

const SEGREDO = 'segredo-do-app';
const VERIFY = 'verifica-pulso';

interface Linha {
  id: string;
  direcao: 'entrada' | 'saida';
  waMessageId: string;
  telefone: string;
  corpo: string | null;
  tipo: string;
  status: StatusMensagem;
  criadoEm: Date;
}

function dadosEmMemoria(): DadosWebhook & { linhas: Linha[] } {
  const linhas: Linha[] = [];
  return {
    linhas,
    async registrarEntrada(m) {
      const existente = linhas.find((l) => l.waMessageId === m.waMessageId);
      if (existente) return { id: existente.id, status: existente.status, nova: false };
      const id = `00000000-0000-4000-8000-${String(linhas.length + 1).padStart(12, '0')}`;
      linhas.push({ id, direcao: 'entrada', ...m, status: 'recebida', criadoEm: m.recebidaEm });
      return { id, status: 'recebida', nova: true };
    },
    async atualizarStatusSaida(s) {
      for (const l of linhas) {
        if (
          l.waMessageId === s.waMessageId &&
          l.direcao === 'saida' &&
          STATUS_ANTERIORES[s.status].includes(l.status)
        ) {
          l.status = s.status;
        }
      }
    },
    async conversa(telefone, limite) {
      return linhas.filter((l) => l.telefone === telefone).slice(-limite);
    },
  };
}

function filaEmMemoria(): FilaMensagens & { jobs: Map<string, JobMensagemRecebida> } {
  const jobs = new Map<string, JobMensagemRecebida>();
  return {
    jobs,
    async enfileirar(job) {
      // Igual ao BullMQ com jobId determinístico: repetido é descartado.
      if (!jobs.has(job.waMessageId)) jobs.set(job.waMessageId, job);
    },
    async fechar() {},
  };
}

function payloadTexto(id: string, texto: string, from = '5524981232947') {
  return {
    object: 'whatsapp_business_account',
    entry: [
      {
        id: '102290129340398',
        changes: [
          {
            field: 'messages',
            value: {
              messaging_product: 'whatsapp',
              metadata: { display_phone_number: '15550783881', phone_number_id: '106540352242922' },
              contacts: [{ profile: { name: 'Dono' }, wa_id: from }],
              messages: [
                { from, id, timestamp: '1762200000', type: 'text', text: { body: texto } },
              ],
            },
          },
        ],
      },
    ],
  };
}

describe('webhook do WhatsApp', () => {
  let app: FastifyInstance;
  let dados: ReturnType<typeof dadosEmMemoria>;
  let fila: ReturnType<typeof filaEmMemoria>;

  beforeEach(async () => {
    dados = dadosEmMemoria();
    fila = filaEmMemoria();
    app = await criarApp({
      dados: criarDadosMemoria(),
      dadosWebhook: dados,
      filaMensagens: fila,
      whatsappAppSecret: SEGREDO,
      whatsappVerifyToken: VERIFY,
      simulador: true,
    });
  });
  afterEach(async () => {
    await app.close();
  });

  const postar = (corpo: string, assinatura?: string) =>
    app.inject({
      method: 'POST',
      url: '/webhooks/whatsapp',
      headers: {
        'content-type': 'application/json',
        ...(assinatura ? { 'x-hub-signature-256': assinatura } : {}),
      },
      payload: corpo,
    });

  it('GET responde o hub.challenge com o verify token certo', async () => {
    const ok = await app.inject({
      method: 'GET',
      url: `/webhooks/whatsapp?hub.mode=subscribe&hub.verify_token=${VERIFY}&hub.challenge=1158201444`,
    });
    expect(ok.statusCode).toBe(200);
    expect(ok.body).toBe('1158201444');

    const errado = await app.inject({
      method: 'GET',
      url: '/webhooks/whatsapp?hub.mode=subscribe&hub.verify_token=outro&hub.challenge=1',
    });
    expect(errado.statusCode).toBe(403);
  });

  it('rejeita POST sem assinatura ou com assinatura errada', async () => {
    const corpo = JSON.stringify(payloadTexto('wamid.A', 'corte 45 pix'));
    expect((await postar(corpo)).statusCode).toBe(401);
    expect((await postar(corpo, assinarCorpo(corpo, 'outro-segredo'))).statusCode).toBe(401);
    expect((await postar(corpo, 'sha256=zz')).statusCode).toBe(401);
    // Assinatura de outro corpo (corpo alterado no caminho).
    expect((await postar(corpo + ' ', assinarCorpo(corpo, SEGREDO))).statusCode).toBe(401);
    expect(dados.linhas).toHaveLength(0);
    expect(fila.jobs.size).toBe(0);
  });

  it('grava e enfileira uma mensagem com assinatura válida', async () => {
    const corpo = JSON.stringify(payloadTexto('wamid.B', 'corte 45 pix'));
    const res = await postar(corpo, assinarCorpo(corpo, SEGREDO));
    expect(res.statusCode).toBe(200);
    expect(dados.linhas).toHaveLength(1);
    expect(dados.linhas[0]).toMatchObject({
      waMessageId: 'wamid.B',
      telefone: '+5524981232947',
      corpo: 'corte 45 pix',
      tipo: 'text',
      status: 'recebida',
    });
    expect([...fila.jobs.values()][0]).toMatchObject({
      mensagemId: dados.linhas[0]!.id,
      telefone: '+5524981232947',
      corpo: 'corte 45 pix',
      recebidaEm: new Date(1762200000 * 1000).toISOString(),
    });
  });

  it('webhook repetido não duplica a mensagem nem o job', async () => {
    const corpo = JSON.stringify(payloadTexto('wamid.C', 'corte 45 pix'));
    const assinatura = assinarCorpo(corpo, SEGREDO);
    expect((await postar(corpo, assinatura)).statusCode).toBe(200);
    expect((await postar(corpo, assinatura)).statusCode).toBe(200);
    expect(dados.linhas).toHaveLength(1);
    expect(fila.jobs.size).toBe(1);
  });

  it('repetição depois de processada não reenfileira', async () => {
    const corpo = JSON.stringify(payloadTexto('wamid.D', 'hoje'));
    const assinatura = assinarCorpo(corpo, SEGREDO);
    await postar(corpo, assinatura);
    dados.linhas[0]!.status = 'processada';
    fila.jobs.clear();
    await postar(corpo, assinatura);
    expect(fila.jobs.size).toBe(0);
  });

  it('atualiza status de mensagem enviada sem regredir', async () => {
    dados.linhas.push({
      id: 'x',
      direcao: 'saida',
      waMessageId: 'wamid.SAIDA',
      telefone: '+5524981232947',
      corpo: 'oi',
      tipo: 'text',
      status: 'enviada',
      criadoEm: new Date(),
    });
    const status = (s: string) =>
      JSON.stringify({
        object: 'whatsapp_business_account',
        entry: [
          {
            changes: [
              {
                field: 'messages',
                value: {
                  statuses: [
                    { id: 'wamid.SAIDA', status: s, timestamp: '1', recipient_id: '5524981232947' },
                  ],
                },
              },
            ],
          },
        ],
      });
    for (const s of ['read', 'delivered']) {
      const c = status(s);
      expect((await postar(c, assinarCorpo(c, SEGREDO))).statusCode).toBe(200);
    }
    expect(dados.linhas[0]!.status).toBe('lida');
  });

  it('ignora payload assinado de outro objeto e mensagens sem texto ficam com corpo nulo', async () => {
    const outro = JSON.stringify({ object: 'page', entry: [] });
    expect((await postar(outro, assinarCorpo(outro, SEGREDO))).statusCode).toBe(200);

    const audio = payloadTexto('wamid.E', '');
    const msg = audio.entry[0]!.changes[0]!.value.messages[0]! as Record<string, unknown>;
    msg.type = 'audio';
    delete msg.text;
    const corpo = JSON.stringify(audio);
    await postar(corpo, assinarCorpo(corpo, SEGREDO));
    expect(dados.linhas[0]).toMatchObject({ tipo: 'audio', corpo: null });
  });

  it('sem app secret configurado, rejeita tudo', async () => {
    const semSegredo = await criarApp({
      dados: criarDadosMemoria(),
      dadosWebhook: dados,
      filaMensagens: fila,
    });
    const corpo = JSON.stringify(payloadTexto('wamid.F', 'oi'));
    const res = await semSegredo.inject({
      method: 'POST',
      url: '/webhooks/whatsapp',
      headers: {
        'content-type': 'application/json',
        'x-hub-signature-256': assinarCorpo(corpo, ''),
      },
      payload: corpo,
    });
    expect(res.statusCode).toBe(401);
    await semSegredo.close();
  });
});

describe('simulador /dev', () => {
  it('POST /dev/mensagem grava e enfileira; GET /dev/conversa lista', async () => {
    const dados = dadosEmMemoria();
    const fila = filaEmMemoria();
    const app = await criarApp({
      dados: criarDadosMemoria(),
      dadosWebhook: dados,
      filaMensagens: fila,
      simulador: true,
    });
    const res = await app.inject({
      method: 'POST',
      url: '/dev/mensagem',
      payload: { telefone: '+5524981232947', texto: 'corte 45 pix', waMessageId: 'sim.1' },
    });
    expect(res.statusCode).toBe(202);
    expect(res.json()).toMatchObject({ waMessageId: 'sim.1', nova: true, enfileirada: true });
    // Mesmo id de novo: não duplica.
    await app.inject({
      method: 'POST',
      url: '/dev/mensagem',
      payload: { telefone: '+5524981232947', texto: 'corte 45 pix', waMessageId: 'sim.1' },
    });
    expect(dados.linhas).toHaveLength(1);
    expect(fila.jobs.size).toBe(1);

    const conversa = await app.inject({
      method: 'GET',
      url: '/dev/conversa?telefone=%2B5524981232947',
    });
    expect(conversa.json().mensagens).toHaveLength(1);

    const invalido = await app.inject({
      method: 'POST',
      url: '/dev/mensagem',
      payload: { telefone: '24981232947', texto: 'oi' },
    });
    expect(invalido.statusCode).toBe(400);
    await app.close();
  });

  it('sem modo simulador, /dev não existe', async () => {
    const app = await criarApp({
      dados: criarDadosMemoria(),
      dadosWebhook: dadosEmMemoria(),
      filaMensagens: filaEmMemoria(),
    });
    const res = await app.inject({
      method: 'POST',
      url: '/dev/mensagem',
      payload: { telefone: '+5524981232947', texto: 'oi' },
    });
    expect(res.statusCode).toBe(404);
    await app.close();
  });
});

describe('mascararTelefone', () => {
  it('mostra só DDD, primeiro dígito e os 4 últimos', () => {
    expect(mascararTelefone('+5524981232947')).toBe('+55 24 9****-2947');
  });
});
