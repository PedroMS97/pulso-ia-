/**
 * Formato dos jobs BullMQ entre apps/api (produtor) e apps/worker (consumidor).
 * O produtor valida o payload com o schema antes de enfileirar; o consumidor valida ao receber.
 * Cada job tem um `jobId` determinístico para o BullMQ descartar duplicados.
 * O BullMQ rejeita `jobId` com `:` (fora do formato legado de 3 partes), então os ids usam `.`.
 */
import { z } from 'zod';
import { dataLocalSchema, telefoneE164Schema } from './tipos.js';

export const FILAS = {
  mensagemRecebida: 'mensagem-recebida',
  fechamentoDiario: 'fechamento-diario',
  alertaMovimento: 'alerta-movimento',
} as const;
export type NomeFila = (typeof FILAS)[keyof typeof FILAS];

// ---------------------------------------------------------------------------
// mensagem-recebida — enfileirado pelo webhook (e por POST /dev/mensagem no simulador)
// depois de gravar a linha em `mensagens` (direcao = entrada, status = recebida).
// ---------------------------------------------------------------------------

export const jobMensagemRecebidaSchema = z.object({
  /** id da linha em `mensagens`. */
  mensagemId: z.uuid(),
  /** `wa_message_id` da Meta (ou gerado pelo simulador). */
  waMessageId: z.string().min(1),
  /** Telefone de quem enviou, em E.164. Identifica a loja via `usuarios.telefone`. */
  telefone: telefoneE164Schema,
  /** Tipo da mensagem na Cloud API (`text`, `audio`, `image`…). Só `text` é interpretado no MVP. */
  tipo: z.string().min(1),
  /** Texto da mensagem; `null` para tipos sem texto. */
  corpo: z.string().nullable(),
  /** Instante informado pela Meta (timestamp da mensagem). */
  recebidaEm: z.iso.datetime({ offset: true }),
});
export type JobMensagemRecebida = z.infer<typeof jobMensagemRecebidaSchema>;

/** Sem `:` (o BullMQ recusa); o `wa_message_id` da Meta não tem `:`, mas é saneado por garantia. */
const semDoisPontos = (s: string): string => s.replaceAll(':', '_');

export const idJobMensagemRecebida = (waMessageId: string): string =>
  `msg.${semDoisPontos(waMessageId)}`;

// ---------------------------------------------------------------------------
// fechamento-diario — agendado para `hora_fechamento` de cada loja, em dias abertos.
// ---------------------------------------------------------------------------

export const jobFechamentoDiarioSchema = z.object({
  lojaId: z.uuid(),
  /** Dia local (America/Sao_Paulo) que está sendo fechado. */
  data: dataLocalSchema,
});
export type JobFechamentoDiario = z.infer<typeof jobFechamentoDiarioSchema>;

export const idJobFechamentoDiario = (lojaId: string, data: string): string =>
  `fechamento.${lojaId}.${data}`;

// ---------------------------------------------------------------------------
// alerta-movimento — 15h em dias abertos, uma vez por dia por loja.
// ---------------------------------------------------------------------------

export const HORA_ALERTA_MOVIMENTO = '15:00' as const;

export const jobAlertaMovimentoSchema = z.object({
  lojaId: z.uuid(),
  /** Dia local (America/Sao_Paulo) avaliado. */
  data: dataLocalSchema,
});
export type JobAlertaMovimento = z.infer<typeof jobAlertaMovimentoSchema>;

export const idJobAlertaMovimento = (lojaId: string, data: string): string =>
  `alerta-movimento.${lojaId}.${data}`;

/** Mapa fila → schema do payload. */
export const SCHEMAS_FILA = {
  [FILAS.mensagemRecebida]: jobMensagemRecebidaSchema,
  [FILAS.fechamentoDiario]: jobFechamentoDiarioSchema,
  [FILAS.alertaMovimento]: jobAlertaMovimentoSchema,
} as const;

export interface PayloadsFila {
  'mensagem-recebida': JobMensagemRecebida;
  'fechamento-diario': JobFechamentoDiario;
  'alerta-movimento': JobAlertaMovimento;
}
