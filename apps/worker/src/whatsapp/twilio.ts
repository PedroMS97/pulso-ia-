/**
 * Envio pelo WhatsApp do Twilio (parceiro oficial da Meta). Pensado para testes com o
 * Sandbox do Twilio enquanto a conta própria na Meta não está liberada; a Meta direta
 * (`criarEnviadorCloudApi`) continua sendo o caminho de produção.
 *
 * POST https://api.twilio.com/2010-04-01/Accounts/<AccountSid>/Messages.json
 * Referência: twilio.com/docs/whatsapp/api e twilio.com/docs/api/errors
 */
import type { Log } from '../log.js';
import {
  CODIGO_FORA_DA_JANELA,
  ErroEnvio,
  repetirEnvio,
  type ConteudoEnvio,
  type Enviador,
} from './enviador.js';
import { renderizarTemplate } from './templates.js';

/** Twilio: fora da janela de 24 h (texto livre recusado). */
export const CODIGO_TWILIO_FORA_DA_JANELA = 63016;
/** Códigos de limite/erro temporário do Twilio (além de HTTP 429 e 5xx). */
const CODIGOS_TWILIO_TRANSITORIOS = new Set([20429, 63018]);

export interface OpcoesTwilio {
  accountSid: string;
  authToken: string;
  /** Número remetente, com ou sem o prefixo `whatsapp:` (ex.: `+14155238886`). */
  from: string;
  /** URL pública para o Twilio avisar sent/delivered/read/failed (`/webhooks/twilio`). */
  statusCallbackUrl?: string;
  log: Log;
  tentativas?: number;
  esperaBaseMs?: number;
  fetch?: typeof fetch;
  dormir?: (ms: number) => Promise<void>;
}

const comPrefixo = (telefone: string) =>
  telefone.startsWith('whatsapp:') ? telefone : `whatsapp:+${telefone.replace(/\D/g, '')}`;

/**
 * Parâmetros do formulário. Template vira texto (o corpo aprovado com os parâmetros
 * preenchidos): no sandbox, dentro da janela, chega igual ao template.
 */
export function formularioTwilio(
  telefone: string,
  conteudo: ConteudoEnvio,
  opcoes: Pick<OpcoesTwilio, 'from' | 'statusCallbackUrl'>,
): URLSearchParams {
  const corpo = conteudo.tipo === 'text' ? conteudo.texto : renderizarTemplate(conteudo.template);
  const form = new URLSearchParams({
    To: comPrefixo(telefone),
    From: comPrefixo(opcoes.from),
    Body: corpo,
  });
  if (opcoes.statusCallbackUrl) form.set('StatusCallback', opcoes.statusCallbackUrl);
  return form;
}

export function criarEnviadorTwilio(opcoes: OpcoesTwilio): Enviador {
  const http = opcoes.fetch ?? fetch;
  const url = `https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(opcoes.accountSid)}/Messages.json`;
  const autorizacao = `Basic ${Buffer.from(`${opcoes.accountSid}:${opcoes.authToken}`).toString('base64')}`;

  async function tentar(form: URLSearchParams): Promise<{ waMessageId: string }> {
    let resposta: Response;
    try {
      resposta = await http(url, {
        method: 'POST',
        headers: {
          authorization: autorizacao,
          'content-type': 'application/x-www-form-urlencoded',
        },
        body: form.toString(),
        signal: AbortSignal.timeout(15_000),
      });
    } catch (e) {
      throw new ErroEnvio(`falha de rede: ${(e as Error).message}`, 0, null, true);
    }
    const json = (await resposta.json().catch(() => ({}))) as { sid?: string; code?: number };
    if (resposta.ok && json.sid) return { waMessageId: json.sid };
    const codigoTwilio = typeof json.code === 'number' ? json.code : null;
    const transitorio =
      resposta.status === 429 ||
      resposta.status >= 500 ||
      (codigoTwilio !== null && CODIGOS_TWILIO_TRANSITORIOS.has(codigoTwilio));
    const retryAfter = Number(resposta.headers.get('retry-after'));
    throw new ErroEnvio(
      `Twilio ${resposta.status}${codigoTwilio !== null ? ` (código ${codigoTwilio})` : ''}`,
      resposta.status,
      // O mensageiro entende "fora da janela" pelo código da Meta.
      codigoTwilio === CODIGO_TWILIO_FORA_DA_JANELA ? CODIGO_FORA_DA_JANELA : codigoTwilio,
      transitorio,
      Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter * 1000 : undefined,
    );
  }

  return {
    async enviar(telefone, conteudo) {
      const form = formularioTwilio(telefone, conteudo, opcoes);
      return repetirEnvio(() => tentar(form), telefone, {
        tentativas: opcoes.tentativas ?? 4,
        esperaBaseMs: opcoes.esperaBaseMs ?? 500,
        ...(opcoes.dormir ? { dormir: opcoes.dormir } : {}),
        log: opcoes.log,
      });
    },
  };
}
