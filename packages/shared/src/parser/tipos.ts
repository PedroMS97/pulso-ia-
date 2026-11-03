import { z } from 'zod';
import { metodoPagamentoSchema, type MetodoPagamento } from '../tipos.js';

export const comandoSchema = z.enum(['hoje', 'semana', 'meta', 'painel', 'ajuda', 'desfazer']);
export type Comando = z.infer<typeof comandoSchema>;

export const intencaoSchema = z.enum(['venda', ...comandoSchema.options]);
export type Intencao = z.infer<typeof intencaoSchema>;

/** De onde veio a interpretação. */
export type FonteParser = 'regras' | 'llm';

export type MotivoErroParser =
  /** Nenhum valor encontrado (ex.: "vendi pix"). */
  | 'valor_ausente'
  /** Valor zero ou ilegível. */
  | 'valor_invalido'
  /** Acima de VALOR_MAXIMO_CENTAVOS (R$ 100.000). */
  | 'valor_acima_limite';

export interface ResultadoVenda {
  tipo: 'venda';
  valorCentavos: number;
  metodo: MetodoPagamento;
  /** `true` quando o método não veio na mensagem e foi assumido `pix` (a resposta avisa). */
  metodoAssumido: boolean;
  /** Descrição com inicial maiúscula; `"Venda avulsa"` quando ausente. */
  descricao: string;
  /** Nome do profissional como reconhecido (ex.: `"Rafa"`), ou `null`. */
  profissional: string | null;
  fonte: FonteParser;
}

export interface ResultadoComando {
  tipo: 'comando';
  comando: Comando;
  fonte: FonteParser;
}

export interface ResultadoErro {
  tipo: 'erro';
  motivo: MotivoErroParser;
  fonte: FonteParser;
}

export type ResultadoParser = ResultadoVenda | ResultadoComando | ResultadoErro;

/** Saída JSON exigida do LLM (validada com zod antes de usar). */
export const saidaLlmSchema = z.object({
  intencao: intencaoSchema,
  valor_centavos: z.number().int().nullable(),
  metodo: metodoPagamentoSchema.nullable(),
  descricao: z.string().nullable(),
  profissional: z.string().nullable(),
});
export type SaidaLlm = z.infer<typeof saidaLlmSchema>;

export interface EntradaFallbackLlm {
  mensagem: string;
  /** Nomes dos profissionais ativos da loja, para o LLM reconhecer. */
  profissionais: string[];
}

/**
 * Fallback injetável (o worker passa uma implementação com a Claude API).
 * Deve devolver o JSON cru; o parser valida com `saidaLlmSchema` e aborta via `signal` no timeout.
 */
export type FallbackLlm = (
  entrada: EntradaFallbackLlm,
  opcoes: { signal: AbortSignal },
) => Promise<unknown>;

export interface OpcoesParser {
  /** Profissionais ativos da loja (ex.: `["Rafa", "Bia"]`). */
  profissionais?: string[];
  /** Sem fallback, mensagens incertas viram `ajuda`. */
  fallbackLlm?: FallbackLlm;
  /** Timeout do fallback em ms. Padrão 5000. */
  timeoutLlmMs?: number;
}

export const TIMEOUT_LLM_PADRAO_MS = 5000;
