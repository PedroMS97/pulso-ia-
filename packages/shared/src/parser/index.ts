import { NaoImplementado } from '../tipos.js';
import type { OpcoesParser, ResultadoParser } from './tipos.js';

export * from './tipos.js';

/**
 * Interpreta uma mensagem recebida pelo WhatsApp.
 * Regras determinísticas primeiro; se incerto, `opcoes.fallbackLlm` (seção 5 da especificação).
 * Implementação: tarefa 03 (ia-mensagens).
 */
export async function parsear(
  _mensagem: string,
  _opcoes: OpcoesParser = {},
): Promise<ResultadoParser> {
  throw new NaoImplementado('parsear');
}
