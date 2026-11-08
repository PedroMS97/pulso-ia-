/**
 * Envio pela WhatsApp Cloud API (oficial da Meta) e o envio simulado.
 * POST https://graph.facebook.com/<versão>/<phone-number-id>/messages
 * Referência: developers.facebook.com/docs/whatsapp/cloud-api/reference/messages
 */
import { randomUUID } from 'node:crypto';
import { mascararTelefone } from '@pulso/shared/servidor';
import type { Log } from '../log.js';

export interface ParametrosTemplate {
  nome: string;
  /** Código do idioma aprovado na Meta (ex.: `pt_BR`). */
  idioma: string;
  /** Parâmetros `{{1}}`, `{{2}}`… do corpo, em ordem. */
  corpo: string[];
}

export type ConteudoEnvio =
  { tipo: 'text'; texto: string } | { tipo: 'template'; template: ParametrosTemplate };

export interface Enviador {
  /** Envia para o telefone (E.164) e devolve o `wa_message_id` da mensagem criada. */
  enviar(telefone: string, conteudo: ConteudoEnvio): Promise<{ waMessageId: string }>;
}

/** Erro devolvido pela Graph API. `codigo` é o `error.code` da Meta. */
export class ErroEnvio extends Error {
  constructor(
    mensagem: string,
    readonly status: number,
    readonly codigo: number | null,
    /** Vale tentar de novo (limite, erro temporário, rede). */
    readonly transitorio: boolean,
    /** `Retry-After` da resposta, em ms. */
    readonly retryAfterMs?: number,
  ) {
    super(mensagem);
    this.name = 'ErroEnvio';
  }
}

/** Fora da janela de 24 h: texto livre recusado, precisa de template. */
export const CODIGO_FORA_DA_JANELA = 131047;
/** Códigos de limite/erro temporário da Meta (além de HTTP 429 e 5xx). */
const CODIGOS_TRANSITORIOS = new Set([4, 80007, 130429, 131016, 131048, 131056, 133004]);

export interface OpcoesCloudApi {
  token: string;
  phoneNumberId: string;
  versaoGraph: string;
  log: Log;
  /** Tentativas por envio (padrão 4). */
  tentativas?: number;
  /** Espera base do backoff exponencial em ms (padrão 500). */
  esperaBaseMs?: number;
  fetch?: typeof fetch;
  dormir?: (ms: number) => Promise<void>;
}

export function corpoRequisicao(
  telefone: string,
  conteudo: ConteudoEnvio,
): Record<string, unknown> {
  const base = {
    messaging_product: 'whatsapp',
    recipient_type: 'individual',
    to: telefone.replace(/\D/g, ''),
  };
  if (conteudo.tipo === 'text') {
    return { ...base, type: 'text', text: { preview_url: false, body: conteudo.texto } };
  }
  return {
    ...base,
    type: 'template',
    template: {
      name: conteudo.template.nome,
      language: { code: conteudo.template.idioma },
      components: [
        {
          type: 'body',
          parameters: conteudo.template.corpo.map((text) => ({ type: 'text', text })),
        },
      ],
    },
  };
}

const dormirPadrao = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/**
 * Cliente da Cloud API com retry exponencial (com jitter) em 429, 5xx, erros temporários
 * da Meta e falhas de rede. Respeita `Retry-After` quando vier.
 */
export function criarEnviadorCloudApi(opcoes: OpcoesCloudApi): Enviador {
  const tentativas = opcoes.tentativas ?? 4;
  const esperaBase = opcoes.esperaBaseMs ?? 500;
  const http = opcoes.fetch ?? fetch;
  const dormir = opcoes.dormir;
  const url = `https://graph.facebook.com/${opcoes.versaoGraph}/${opcoes.phoneNumberId}/messages`;

  async function tentar(corpo: Record<string, unknown>): Promise<{ waMessageId: string }> {
    let resposta: Response;
    try {
      resposta = await http(url, {
        method: 'POST',
        headers: {
          authorization: `Bearer ${opcoes.token}`,
          'content-type': 'application/json',
        },
        body: JSON.stringify(corpo),
        signal: AbortSignal.timeout(15_000),
      });
    } catch (e) {
      throw new ErroEnvio(`falha de rede: ${(e as Error).message}`, 0, null, true);
    }
    const json = (await resposta.json().catch(() => ({}))) as {
      messages?: { id?: string }[];
      error?: { code?: number; message?: string };
    };
    if (resposta.ok && json.messages?.[0]?.id) return { waMessageId: json.messages[0].id };
    const codigo = json.error?.code ?? null;
    const transitorio =
      resposta.status === 429 ||
      resposta.status >= 500 ||
      (codigo !== null && CODIGOS_TRANSITORIOS.has(codigo));
    const retryAfter = Number(resposta.headers.get('retry-after'));
    throw new ErroEnvio(
      `Cloud API ${resposta.status}${codigo !== null ? ` (código ${codigo})` : ''}`,
      resposta.status,
      codigo,
      transitorio,
      Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter * 1000 : undefined,
    );
  }

  return {
    async enviar(telefone, conteudo) {
      const corpo = corpoRequisicao(telefone, conteudo);
      return repetirEnvio(() => tentar(corpo), telefone, {
        tentativas,
        esperaBaseMs: esperaBase,
        dormir,
        log: opcoes.log,
      });
    },
  };
}

/**
 * Repete `tentar` enquanto o erro for transitório, com backoff exponencial (com jitter) ou o
 * `Retry-After` do provedor. Usado pela Cloud API e pelo Twilio.
 */
export async function repetirEnvio<T>(
  tentar: () => Promise<T>,
  telefone: string,
  opcoes: {
    tentativas: number;
    esperaBaseMs: number;
    dormir?: (ms: number) => Promise<void>;
    log: Log;
  },
): Promise<T> {
  const dormir = opcoes.dormir ?? dormirPadrao;
  for (let n = 1; ; n++) {
    try {
      return await tentar();
    } catch (e) {
      const erro = e as ErroEnvio;
      if (!(erro instanceof ErroEnvio) || !erro.transitorio || n >= opcoes.tentativas) throw erro;
      const espera =
        erro.retryAfterMs ??
        opcoes.esperaBaseMs * 2 ** (n - 1) + Math.floor(Math.random() * opcoes.esperaBaseMs);
      opcoes.log.warn(
        {
          telefone: mascararTelefone(telefone),
          tentativa: n,
          esperaMs: espera,
          erro: erro.message,
        },
        'envio falhou, tentando de novo',
      );
      await dormir(espera);
    }
  }
}

/**
 * Modo simulador: nada sai para a Meta. O texto vai para o log (é o objetivo do simulador)
 * e para a tabela `mensagens`, visível em GET /dev/conversa.
 */
export function criarEnviadorSimulador(
  log: Log,
): Enviador & { enviados: { telefone: string; conteudo: ConteudoEnvio }[] } {
  const enviados: { telefone: string; conteudo: ConteudoEnvio }[] = [];
  return {
    enviados,
    async enviar(telefone, conteudo) {
      enviados.push({ telefone, conteudo });
      log.info(
        {
          simulador: true,
          para: mascararTelefone(telefone),
          ...(conteudo.tipo === 'text'
            ? { texto: conteudo.texto }
            : { template: conteudo.template.nome, parametros: conteudo.template.corpo }),
        },
        'mensagem enviada (simulador)',
      );
      return { waMessageId: `sim-saida.${randomUUID()}` };
    },
  };
}
