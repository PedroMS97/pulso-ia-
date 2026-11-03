import type { FastifyBaseLogger } from 'fastify';
import type { DadosWebhook } from './dados.js';
import type { FilaMensagens } from './fila.js';
import { mascararTelefone, type MensagemEntrada } from './meta.js';

export interface DepsRecebimento {
  dados: DadosWebhook;
  fila: FilaMensagens;
  log: FastifyBaseLogger;
}

/**
 * Caminho único de entrada (webhook da Meta e POST /dev/mensagem):
 * grava em `mensagens` (idempotente) e enfileira para o worker.
 * Um `wa_message_id` repetido só é reenfileirado se ainda estiver `recebida`
 * (o jobId determinístico impede job duplicado e a venda é única por `mensagem_id`).
 */
export async function receberMensagem(
  m: MensagemEntrada,
  deps: DepsRecebimento,
): Promise<{ mensagemId: string; nova: boolean; enfileirada: boolean }> {
  const gravada = await deps.dados.registrarEntrada(m);
  const enfileirar = gravada.nova || gravada.status === 'recebida';
  if (enfileirar) {
    await deps.fila.enfileirar({
      mensagemId: gravada.id,
      waMessageId: m.waMessageId,
      telefone: m.telefone,
      tipo: m.tipo,
      corpo: m.corpo,
      recebidaEm: m.recebidaEm.toISOString(),
    });
  }
  // Sem conteúdo e com telefone mascarado (seção 10).
  deps.log.info(
    {
      mensagemId: gravada.id,
      telefone: mascararTelefone(m.telefone),
      tipo: m.tipo,
      repetida: !gravada.nova,
      enfileirada: enfileirar,
    },
    'mensagem recebida',
  );
  return { mensagemId: gravada.id, nova: gravada.nova, enfileirada: enfileirar };
}
