import { TIMEOUT_LLM_PADRAO_MS, type OpcoesParser, type ResultadoParser } from './tipos.js';
import { aplicarRegras } from './regras.js';
import { interpretarComLlm } from './llm.js';

export * from './tipos.js';
export { PROMPT_SISTEMA_LLM, montarEntradaLlm } from './llm.js';
export { DESCRICAO_PADRAO } from './regras.js';

/**
 * Interpreta uma mensagem recebida pelo WhatsApp (seção 5 da especificação).
 *
 * 1. Regras determinísticas (valor, método, profissional, comandos).
 * 2. Se as regras não tiverem certeza e houver `opcoes.fallbackLlm`, consulta o LLM
 *    (timeout `opcoes.timeoutLlmMs`, padrão 5 s) e valida o JSON com `saidaLlmSchema`.
 * 3. Sem fallback, ou se o LLM falhar/estourar o tempo/devolver JSON inválido,
 *    responde `comando: 'ajuda'` com `fonte: 'regras'` (a ajuda traz exemplos).
 *
 * Nunca inventa valor: sem número escrito na mensagem, uma venda vira `erro`.
 */
export async function parsear(
  mensagem: string,
  opcoes: OpcoesParser = {},
): Promise<ResultadoParser> {
  const profissionais = opcoes.profissionais ?? [];
  const regras = aplicarRegras(mensagem, profissionais);
  if (regras.tipo !== 'incerto') return regras;

  if (opcoes.fallbackLlm) {
    const llm = await interpretarComLlm(
      mensagem,
      profissionais,
      opcoes.fallbackLlm,
      opcoes.timeoutLlmMs ?? TIMEOUT_LLM_PADRAO_MS,
    );
    if (llm) return llm;
  }
  return { tipo: 'comando', comando: 'ajuda', fonte: 'regras' };
}
