/**
 * Webhook do WhatsApp pelo Twilio (modo `WHATSAPP_MODO=twilio`, usado nos testes com o
 * Sandbox). O Twilio manda `application/x-www-form-urlencoded`, tanto para mensagens
 * recebidas quanto para status de entrega (StatusCallback).
 *
 * Assinatura: `X-Twilio-Signature` = base64(HMAC-SHA1(authToken, URL + chaves ordenadas
 * concatenadas com seus valores)). Referência: twilio.com/docs/usage/webhooks/webhooks-security
 */
import { createHmac, timingSafeEqual } from 'node:crypto';
import { telefoneE164Schema } from '@pulso/shared';
import type { MensagemEntrada, StatusSaida } from './meta.js';

/** Corpo do formulário em pares (mantém chaves repetidas, como o Twilio assina). */
export type ParametrosTwilio = [string, string][];

export function lerFormulario(corpo: string): ParametrosTwilio {
  return [...new URLSearchParams(corpo).entries()];
}

function conteudoAssinado(url: string, params: ParametrosTwilio): string {
  const ordenados = [...params].sort(([a, va], [b, vb]) =>
    a < b ? -1 : a > b ? 1 : va < vb ? -1 : va > vb ? 1 : 0,
  );
  return url + ordenados.map(([k, v]) => k + v).join('');
}

/** Assina como o Twilio (usado nos testes e para conferir). */
export function assinarTwilio(url: string, params: ParametrosTwilio, authToken: string): string {
  return createHmac('sha1', authToken)
    .update(conteudoAssinado(url, params), 'utf8')
    .digest('base64');
}

/** Sem token configurado ou sem cabeçalho, rejeita. */
export function assinaturaTwilioValida(
  url: string,
  params: ParametrosTwilio,
  cabecalho: string | undefined,
  authToken: string,
): boolean {
  if (!authToken || !cabecalho) return false;
  const esperada = Buffer.from(assinarTwilio(url, params, authToken));
  const recebida = Buffer.from(cabecalho);
  return recebida.length === esperada.length && timingSafeEqual(recebida, esperada);
}

const STATUS_TWILIO: Record<string, StatusSaida['status']> = {
  sent: 'enviada',
  delivered: 'entregue',
  read: 'lida',
  failed: 'falhou',
  undelivered: 'falhou',
};

/** `whatsapp:+5511987650001` → `+5511987650001`, ou `null` se não for telefone válido. */
export function telefoneDoTwilio(from: string): string | null {
  const e164 = `+${from.replace(/^whatsapp:/, '').replace(/\D/g, '')}`;
  return telefoneE164Schema.safeParse(e164).success ? e164 : null;
}

/**
 * Status de entrega tem `MessageStatus`; mensagem recebida tem `SmsStatus=received`.
 * Qualquer outra coisa é ignorada (mas confirmada com 200).
 */
export function extrairEventoTwilio(
  params: ParametrosTwilio,
  agora: Date = new Date(),
): { mensagem: MensagemEntrada | null; status: StatusSaida | null } {
  const p = new Map(params);
  const sid = p.get('MessageSid') ?? p.get('SmsMessageSid') ?? '';
  if (!sid) return { mensagem: null, status: null };

  const situacao = p.get('MessageStatus');
  if (situacao !== undefined) {
    const mapeado = STATUS_TWILIO[situacao];
    return { mensagem: null, status: mapeado ? { waMessageId: sid, status: mapeado } : null };
  }

  if (p.get('SmsStatus') !== 'received') return { mensagem: null, status: null };
  const telefone = telefoneDoTwilio(p.get('From') ?? '');
  if (!telefone) return { mensagem: null, status: null };
  const temMidia = Number(p.get('NumMedia') ?? '0') > 0;
  const tipo = temMidia ? (p.get('MessageType') ?? 'midia') : 'text';
  return {
    mensagem: {
      waMessageId: sid,
      telefone,
      tipo,
      corpo: tipo === 'text' ? (p.get('Body') ?? '') : null,
      recebidaEm: agora,
    },
    status: null,
  };
}
