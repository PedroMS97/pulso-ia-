import { NaoImplementado } from '../tipos.js';
import type { EntradaMensagem } from './tipos.js';

export * from './tipos.js';

/**
 * Monta o texto (pt-BR) enviado pelo WhatsApp. Usa "vendas" para `comercio`
 * e "atendimentos" para `servico` (seção 6 da especificação).
 * Implementação: tarefa 03 (ia-mensagens).
 */
export function formatarMensagem(_entrada: EntradaMensagem): string {
  throw new NaoImplementado('formatarMensagem');
}
