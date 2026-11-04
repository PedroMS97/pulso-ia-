import { describe, expect, it } from 'vitest';
import { formatarMensagem, type EntradaMensagem } from '@pulso/shared';
import { criarRepositorioMemoria } from '../dados/memoria.js';
import { logMudo } from '../log.js';
import {
  CODIGO_FORA_DA_JANELA,
  ErroEnvio,
  corpoRequisicao,
  criarEnviadorCloudApi,
  type ConteudoEnvio,
  type Enviador,
} from './enviador.js';
import { criarMensageiro } from './mensageiro.js';
import { limparParametro, renderizarTemplate, templateDe } from './templates.js';

function resposta(status: number, corpo: unknown, headers: Record<string, string> = {}) {
  return new Response(JSON.stringify(corpo), { status, headers });
}

describe('cliente da Cloud API', () => {
  it('monta texto e template no formato da Meta', () => {
    expect(corpoRequisicao('+5511987650001', { tipo: 'text', texto: 'oi' })).toEqual({
      messaging_product: 'whatsapp',
      recipient_type: 'individual',
      to: '5511987650001',
      type: 'text',
      text: { preview_url: false, body: 'oi' },
    });
    expect(
      corpoRequisicao('+5511987650001', {
        tipo: 'template',
        template: { nome: 'pulso_alerta', idioma: 'pt_BR', corpo: ['a', 'b'] },
      }),
    ).toMatchObject({
      type: 'template',
      template: {
        name: 'pulso_alerta',
        language: { code: 'pt_BR' },
        components: [
          {
            type: 'body',
            parameters: [
              { type: 'text', text: 'a' },
              { type: 'text', text: 'b' },
            ],
          },
        ],
      },
    });
  });

  it('envia com o token e devolve o wa_message_id', async () => {
    const chamadas: { url: string; init: RequestInit }[] = [];
    const enviador = criarEnviadorCloudApi({
      token: 'TOKEN',
      phoneNumberId: '106540352242922',
      versaoGraph: 'v23.0',
      log: logMudo,
      fetch: async (url, init) => {
        chamadas.push({ url: String(url), init: init! });
        return resposta(200, { messages: [{ id: 'wamid.OK' }] });
      },
    });
    await expect(enviador.enviar('+5511987650001', { tipo: 'text', texto: 'oi' })).resolves.toEqual(
      {
        waMessageId: 'wamid.OK',
      },
    );
    expect(chamadas[0]!.url).toBe('https://graph.facebook.com/v23.0/106540352242922/messages');
    expect((chamadas[0]!.init.headers as Record<string, string>).authorization).toBe(
      'Bearer TOKEN',
    );
  });

  it('tenta de novo em 429/5xx com backoff e respeita Retry-After', async () => {
    const esperas: number[] = [];
    let n = 0;
    const enviador = criarEnviadorCloudApi({
      token: 't',
      phoneNumberId: '1',
      versaoGraph: 'v23.0',
      log: logMudo,
      esperaBaseMs: 100,
      dormir: async (ms) => {
        esperas.push(ms);
      },
      fetch: async () => {
        n++;
        if (n === 1) return resposta(429, { error: { code: 130429 } }, { 'retry-after': '3' });
        if (n === 2) return resposta(503, {});
        return resposta(200, { messages: [{ id: 'wamid.3' }] });
      },
    });
    await expect(enviador.enviar('+5511987650001', { tipo: 'text', texto: 'x' })).resolves.toEqual({
      waMessageId: 'wamid.3',
    });
    expect(n).toBe(3);
    expect(esperas[0]).toBe(3000);
    expect(esperas[1]).toBeGreaterThanOrEqual(200);
    expect(esperas[1]).toBeLessThan(300);
  });

  it('não insiste em erro permanente e desiste depois das tentativas', async () => {
    let n = 0;
    const permanente = criarEnviadorCloudApi({
      token: 't',
      phoneNumberId: '1',
      versaoGraph: 'v23.0',
      log: logMudo,
      dormir: async () => {},
      fetch: async () => {
        n++;
        return resposta(400, { error: { code: 131026, message: 'undeliverable' } });
      },
    });
    const erro = await permanente
      .enviar('+5511987650001', { tipo: 'text', texto: 'x' })
      .catch((e) => e);
    expect(erro).toBeInstanceOf(ErroEnvio);
    expect(erro).toMatchObject({ status: 400, codigo: 131026, transitorio: false });
    expect(n).toBe(1);

    n = 0;
    const sempre500 = criarEnviadorCloudApi({
      token: 't',
      phoneNumberId: '1',
      versaoGraph: 'v23.0',
      log: logMudo,
      tentativas: 3,
      dormir: async () => {},
      fetch: async () => {
        n++;
        return resposta(500, {});
      },
    });
    await expect(
      sempre500.enviar('+5511987650001', { tipo: 'text', texto: 'x' }),
    ).rejects.toThrow();
    expect(n).toBe(3);
  });
});

describe('templates', () => {
  it('parâmetros sem quebra de linha, tab nem espaços repetidos, e nunca vazios', () => {
    expect(limparParametro('a\nb\tc     d')).toBe('a · b · c d');
    expect(limparParametro('   ')).toBe('—');
    expect(limparParametro('x'.repeat(1000))).toHaveLength(400);
  });

  it('fechamento vira título + resumo', () => {
    const entrada: EntradaMensagem = {
      tipo: 'fechamento',
      tipoLoja: 'servico',
      data: '2026-11-03',
      totalCentavos: 10_000,
      variacaoPct: 25,
      quantidade: 2,
      ticketMedioCentavos: 5_000,
      metodos: [{ metodo: 'pix', percentual: 100 }],
      maisVendido: 'Corte',
      profissionais: [],
      percentualMeta: null,
    };
    const t = templateDe(entrada, formatarMensagem(entrada), { data: '2026-11-03' });
    expect(t.nome).toBe('pulso_fechamento_diario');
    expect(t.corpo).toHaveLength(2);
    expect(t.corpo[0]).toMatch(/^Fechamento de/);
    for (const p of t.corpo) expect(p).not.toMatch(/[\n\t]| {5}/);
    expect(renderizarTemplate(t)).toMatch(/^🌙 Fechamento de .*\n.*Faturamento: R\$ 100,00/);
  });
});

describe('janela de 24 h', () => {
  const entrada: EntradaMensagem = { tipo: 'sem_lancamento' };

  function montar(enviador: Enviador, ultimaEntrada: Date | null, agora: Date) {
    const repo = criarRepositorioMemoria();
    if (ultimaEntrada) {
      repo.estado.mensagens.push({
        id: 'e',
        lojaId: 'L',
        direcao: 'entrada',
        waMessageId: 'w',
        telefone: '+5511987650001',
        corpo: 'oi',
        tipo: 'text',
        status: 'processada',
        criadoEm: ultimaEntrada,
      });
    }
    return criarMensageiro({ repo, enviador, agora: () => agora, log: logMudo });
  }

  function gravador(falharTexto = false) {
    const enviados: ConteudoEnvio[] = [];
    const enviador: Enviador = {
      async enviar(_t, conteudo) {
        if (falharTexto && conteudo.tipo === 'text') {
          throw new ErroEnvio('fora da janela', 400, CODIGO_FORA_DA_JANELA, false);
        }
        enviados.push(conteudo);
        return { waMessageId: `w${enviados.length}` };
      },
    };
    return { enviados, enviador };
  }

  const agora = new Date('2026-11-03T23:00:00Z');
  const destino = { lojaId: 'L', telefone: '+5511987650001' };

  it('dentro da janela: texto livre', async () => {
    const g = gravador();
    const m = montar(g.enviador, new Date(agora.getTime() - 3600_000), agora);
    expect(await m.notificar(destino, entrada, { data: '2026-11-03' })).toBe('texto');
    expect(g.enviados[0]).toEqual({ tipo: 'text', texto: 'Hoje não teve lançamento. Tudo certo?' });
  });

  it('fora da janela (ou sem conversa): template', async () => {
    const g = gravador();
    const m = montar(g.enviador, new Date(agora.getTime() - 25 * 3600_000), agora);
    expect(await m.notificar(destino, entrada, { data: '2026-11-03' })).toBe('template');
    const g2 = gravador();
    const m2 = montar(g2.enviador, null, agora);
    expect(await m2.notificar(destino, entrada, { data: '2026-11-03' })).toBe('template');
  });

  it('Meta recusou o texto por janela fechada: cai para o template', async () => {
    const g = gravador(true);
    const m = montar(g.enviador, new Date(agora.getTime() - 3600_000), agora);
    expect(await m.notificar(destino, entrada, { data: '2026-11-03' })).toBe('template');
    expect(g.enviados).toHaveLength(1);
    expect(g.enviados[0]!.tipo).toBe('template');
  });
});
