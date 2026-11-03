/**
 * Formato do webhook da WhatsApp Cloud API (campo `messages`) e validação da assinatura.
 * Referência: developers.facebook.com/docs/whatsapp/cloud-api/webhooks/payload-examples
 *
 * Só lemos o que o Pulso usa; o resto do payload é ignorado (`z.looseObject`).
 */
import { createHmac, timingSafeEqual } from 'node:crypto';
import { z } from 'zod';
import { telefoneE164Schema, type StatusMensagem } from '@pulso/shared';

const mensagemMetaSchema = z.looseObject({
  from: z.string(),
  id: z.string().min(1),
  /** Segundos desde a época, em string. */
  timestamp: z.string(),
  type: z.string(),
  text: z.looseObject({ body: z.string() }).optional(),
});

const statusMetaSchema = z.looseObject({
  id: z.string().min(1),
  status: z.string(),
});

const valorMetaSchema = z.looseObject({
  messages: z.array(z.unknown()).optional(),
  statuses: z.array(z.unknown()).optional(),
});

export const webhookMetaSchema = z.looseObject({
  object: z.string(),
  entry: z
    .array(
      z.looseObject({
        changes: z
          .array(z.looseObject({ field: z.string().optional(), value: valorMetaSchema }))
          .default([]),
      }),
    )
    .default([]),
});
export type WebhookMeta = z.infer<typeof webhookMetaSchema>;

export interface MensagemEntrada {
  waMessageId: string;
  /** E.164 (`+` + `from`). */
  telefone: string;
  tipo: string;
  corpo: string | null;
  recebidaEm: Date;
}

export interface StatusSaida {
  waMessageId: string;
  status: Extract<StatusMensagem, 'enviada' | 'entregue' | 'lida' | 'falhou'>;
}

const STATUS_META: Record<string, StatusSaida['status']> = {
  sent: 'enviada',
  delivered: 'entregue',
  read: 'lida',
  failed: 'falhou',
};

/** `from` da Meta (só dígitos) → E.164, ou `null` se não for um telefone válido. */
export function telefoneDaMeta(from: string): string | null {
  const e164 = `+${from.replace(/\D/g, '')}`;
  return telefoneE164Schema.safeParse(e164).success ? e164 : null;
}

/**
 * Extrai mensagens recebidas e status de mensagens enviadas.
 * Itens malformados são descartados um a um (não derrubam o lote).
 */
export function extrairEventos(
  payload: WebhookMeta,
  agora: Date = new Date(),
): { mensagens: MensagemEntrada[]; status: StatusSaida[] } {
  const mensagens: MensagemEntrada[] = [];
  const status: StatusSaida[] = [];
  for (const entrada of payload.entry) {
    for (const mudanca of entrada.changes) {
      for (const bruta of mudanca.value.messages ?? []) {
        const m = mensagemMetaSchema.safeParse(bruta);
        if (!m.success) continue;
        const telefone = telefoneDaMeta(m.data.from);
        if (!telefone) continue;
        const segundos = Number(m.data.timestamp);
        mensagens.push({
          waMessageId: m.data.id,
          telefone,
          tipo: m.data.type,
          corpo: m.data.type === 'text' ? (m.data.text?.body ?? null) : null,
          recebidaEm: Number.isFinite(segundos) && segundos > 0 ? new Date(segundos * 1000) : agora,
        });
      }
      for (const bruto of mudanca.value.statuses ?? []) {
        const s = statusMetaSchema.safeParse(bruto);
        const mapeado = s.success ? STATUS_META[s.data.status] : undefined;
        if (s.success && mapeado) status.push({ waMessageId: s.data.id, status: mapeado });
      }
    }
  }
  return { mensagens, status };
}

/**
 * Valida `X-Hub-Signature-256: sha256=<hex>` = HMAC-SHA256(corpo cru, app secret).
 * Sem segredo configurado ou sem cabeçalho, rejeita.
 */
export function assinaturaValida(
  corpoCru: Buffer,
  cabecalho: string | undefined,
  appSecret: string,
): boolean {
  if (!appSecret || !cabecalho || !cabecalho.startsWith('sha256=')) return false;
  const hex = cabecalho.slice('sha256='.length);
  if (!/^[0-9a-f]{64}$/i.test(hex)) return false;
  const recebida = Buffer.from(hex, 'hex');
  const esperada = createHmac('sha256', appSecret).update(corpoCru).digest();
  return timingSafeEqual(recebida, esperada);
}

/** Assina um corpo como a Meta faz (testes). */
export function assinarCorpo(corpo: string | Buffer, appSecret: string): string {
  return `sha256=${createHmac('sha256', appSecret).update(corpo).digest('hex')}`;
}

export { mascararTelefone } from '@pulso/shared/servidor';
