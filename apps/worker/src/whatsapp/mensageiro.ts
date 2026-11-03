/**
 * Decide como cada mensagem sai e registra a saída em `mensagens`.
 * - Resposta a uma mensagem recebida: texto livre (a conversa acabou de abrir a janela).
 * - Mensagem iniciada pelo Pulso (jobs): texto livre só dentro da janela de 24 h desde a
 *   última mensagem do dono; fora dela, template aprovado. Se a Meta recusar o texto por
 *   janela fechada (código 131047), cai para o template.
 */
import { formatarMensagem, type DataLocal, type EntradaMensagem } from '@pulso/shared';
import { mascararTelefone } from '@pulso/shared/servidor';
import type { Repositorio } from '../dados/tipos.js';
import type { Log } from '../log.js';
import { CODIGO_FORA_DA_JANELA, ErroEnvio, type ConteudoEnvio, type Enviador } from './enviador.js';
import { renderizarTemplate, templateDe } from './templates.js';

/** Janela de atendimento da Meta, com folga de 10 min para não errar na borda. */
export const JANELA_ATENDIMENTO_MS = 24 * 60 * 60 * 1000 - 10 * 60 * 1000;

export interface Mensageiro {
  responder(
    destino: { lojaId: string | null; telefone: string },
    entrada: EntradaMensagem,
  ): Promise<void>;
  notificar(
    destino: { lojaId: string; telefone: string },
    entrada: EntradaMensagem,
    contexto: { data: DataLocal },
  ): Promise<'texto' | 'template'>;
}

export function criarMensageiro(deps: {
  repo: Repositorio;
  enviador: Enviador;
  agora: () => Date;
  log: Log;
}): Mensageiro {
  async function enviar(
    lojaId: string | null,
    telefone: string,
    conteudo: ConteudoEnvio,
  ): Promise<void> {
    const { waMessageId } = await deps.enviador.enviar(telefone, conteudo);
    await deps.repo.registrarSaida({
      lojaId,
      waMessageId,
      telefone,
      tipo: conteudo.tipo,
      corpo: conteudo.tipo === 'text' ? conteudo.texto : renderizarTemplate(conteudo.template),
    });
    deps.log.info(
      { lojaId, para: mascararTelefone(telefone), tipo: conteudo.tipo },
      'mensagem enviada',
    );
  }

  return {
    async responder(destino, entrada) {
      await enviar(destino.lojaId, destino.telefone, {
        tipo: 'text',
        texto: formatarMensagem(entrada),
      });
    },

    async notificar(destino, entrada, contexto) {
      const texto = formatarMensagem(entrada);
      const template = {
        tipo: 'template',
        template: templateDe(entrada, texto, contexto),
      } as const;
      const ultima = await deps.repo.ultimaEntradaEm(destino.lojaId);
      const naJanela =
        ultima !== null && deps.agora().getTime() - ultima.getTime() < JANELA_ATENDIMENTO_MS;
      if (!naJanela) {
        await enviar(destino.lojaId, destino.telefone, template);
        return 'template';
      }
      try {
        await enviar(destino.lojaId, destino.telefone, { tipo: 'text', texto });
        return 'texto';
      } catch (e) {
        if (!(e instanceof ErroEnvio) || e.codigo !== CODIGO_FORA_DA_JANELA) throw e;
        await enviar(destino.lojaId, destino.telefone, template);
        return 'template';
      }
    },
  };
}
