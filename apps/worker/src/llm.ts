/**
 * Fallback do parser com a Claude API (SDK oficial). Só é chamado quando as regras
 * determinísticas de `packages/shared/parser` não têm certeza.
 * Saída em JSON garantida por `output_config.format` (structured outputs); o parser
 * ainda valida com zod e nunca aceita valor que não esteja escrito na mensagem.
 */
import Anthropic from '@anthropic-ai/sdk';
import { PROMPT_SISTEMA_LLM, montarEntradaLlm, type FallbackLlm } from '@pulso/shared';

/** JSON Schema equivalente a `saidaLlmSchema` (packages/shared/parser/tipos.ts). */
export const SCHEMA_SAIDA_LLM = {
  type: 'object',
  properties: {
    intencao: {
      type: 'string',
      enum: ['venda', 'hoje', 'semana', 'meta', 'painel', 'ajuda', 'desfazer'],
    },
    valor_centavos: { anyOf: [{ type: 'integer' }, { type: 'null' }] },
    metodo: { anyOf: [{ type: 'string', enum: ['pix', 'cartao', 'dinheiro'] }, { type: 'null' }] },
    descricao: { anyOf: [{ type: 'string' }, { type: 'null' }] },
    profissional: { anyOf: [{ type: 'string' }, { type: 'null' }] },
  },
  required: ['intencao', 'valor_centavos', 'metodo', 'descricao', 'profissional'],
  additionalProperties: false,
} as const;

export function criarFallbackClaude(opcoes: { apiKey: string; modelo: string }): FallbackLlm {
  // O parser já impõe timeout (5 s) e cai para a ajuda; um retry curto basta.
  const cliente = new Anthropic({ apiKey: opcoes.apiKey, maxRetries: 1 });
  return async (entrada, { signal }) => {
    const resposta = await cliente.messages.create(
      {
        model: opcoes.modelo,
        max_tokens: 1024,
        // Sem temperature (rejeitada nos modelos atuais). Classificação curta: esforço baixo.
        output_config: { effort: 'low', format: { type: 'json_schema', schema: SCHEMA_SAIDA_LLM } },
        system: PROMPT_SISTEMA_LLM,
        messages: [{ role: 'user', content: montarEntradaLlm(entrada) }],
      },
      { signal },
    );
    if (resposta.stop_reason === 'refusal' || resposta.stop_reason === 'max_tokens') return null;
    return resposta.content
      .filter((b): b is Anthropic.TextBlock => b.type === 'text')
      .map((b) => b.text)
      .join('');
  };
}
