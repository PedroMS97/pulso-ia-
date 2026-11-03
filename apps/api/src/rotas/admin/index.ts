/** POST /admin/lojas — onboarding, protegido pelo header `x-admin-key` (env ADMIN_CHAVE). */
import { createHash, timingSafeEqual } from 'node:crypto';
import type { FastifyPluginAsync } from 'fastify';
import { CABECALHO_ADMIN, criarLojaCorpoSchema, criarLojaRespostaSchema } from '@pulso/shared';
import { ErroHttp, registrarTratadorDeErros } from '../painel/erros.js';
import { TelefoneEmUso, type DadosAdmin } from './dados.js';

export interface OpcoesAdmin {
  dados: DadosAdmin;
  /** Vazia = rotas de admin desativadas. */
  chave: string;
}

/** Compara em tempo constante (hash para igualar tamanhos). */
function chaveConfere(recebida: string, esperada: string): boolean {
  const a = createHash('sha256').update(recebida).digest();
  const b = createHash('sha256').update(esperada).digest();
  return timingSafeEqual(a, b);
}

export const rotasAdmin: FastifyPluginAsync<OpcoesAdmin> = async (app, opcoes) => {
  registrarTratadorDeErros(app);

  app.addHook('onRequest', async (request) => {
    if (!opcoes.chave) {
      throw new ErroHttp(
        503,
        'admin_desativado',
        'Rotas de admin desativadas: defina ADMIN_CHAVE.',
      );
    }
    const recebida = request.headers[CABECALHO_ADMIN];
    if (typeof recebida !== 'string' || !chaveConfere(recebida, opcoes.chave)) {
      throw new ErroHttp(401, 'nao_autorizado', 'Chave de admin ausente ou inválida.');
    }
  });

  app.post('/lojas', async (request, reply) => {
    const corpo = criarLojaCorpoSchema.parse(request.body ?? {});
    try {
      const criada = await opcoes.dados.criarLoja(corpo);
      return reply.status(201).send(criarLojaRespostaSchema.parse(criada));
    } catch (erro) {
      if (erro instanceof TelefoneEmUso) {
        throw new ErroHttp(
          409,
          'telefone_em_uso',
          'Este telefone já está cadastrado em outra loja.',
        );
      }
      throw erro;
    }
  });
};
