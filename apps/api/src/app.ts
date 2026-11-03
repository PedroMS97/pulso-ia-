import Fastify, { type FastifyInstance, type FastifyServerOptions } from 'fastify';
import { criarDadosAdminPrisma, type DadosAdmin } from './rotas/admin/dados.js';
import { rotasAdmin } from './rotas/admin/index.js';
import { rotasDev } from './rotas/dev/index.js';
import { criarDadosPainelPrisma, type DadosPainel } from './rotas/painel/dados.js';
import { rotasPainel } from './rotas/painel/index.js';
import { rotasWebhooks } from './rotas/webhooks/index.js';
import { resolverSegredoSessao } from './sessao/index.js';

export interface OpcoesApp {
  logger?: FastifyServerOptions['logger'];
  /** Expõe /dev/* (modo simulador). */
  simulador?: boolean;
  /** Produção: cookie `Secure` e `SESSAO_SEGREDO` obrigatório. */
  producao?: boolean;
  /** Segredo do cookie de sessão do painel (env SESSAO_SEGREDO). */
  sessaoSegredo?: string;
  /** Chave do header x-admin-key (env ADMIN_CHAVE). Vazia desativa /admin. */
  adminChave?: string;
  /** Acesso a dados (padrão: Prisma). Os testes injetam outra implementação. */
  dados?: DadosPainel & DadosAdmin;
  /** Relógio (padrão: `new Date()`). */
  agora?: () => Date;
}

/**
 * Monta o servidor. Cada grupo de rotas é um plugin dono de uma tarefa:
 * painel/admin/sessao → tarefa 02; webhooks/dev → tarefa 06.
 */
export async function criarApp(opcoes: OpcoesApp = {}): Promise<FastifyInstance> {
  const app = Fastify({
    logger: opcoes.logger ?? false,
    // Logs sem telefone completo nem conteúdo de mensagem (seção 10).
  });

  const producao = opcoes.producao ?? false;
  const agora = opcoes.agora ?? (() => new Date());
  const dados =
    opcoes.dados ??
    (await (async () => {
      const { prisma } = await import('./db.js');
      return { ...criarDadosPainelPrisma(prisma), ...criarDadosAdminPrisma(prisma) };
    })());

  app.get('/saude', async () => ({ ok: true }));

  await app.register(rotasWebhooks, { prefix: '/webhooks' });
  await app.register(rotasPainel, {
    prefix: '/painel',
    dados,
    agora,
    sessao: {
      segredo: resolverSegredoSessao(opcoes.sessaoSegredo, producao),
      cookieSeguro: producao,
    },
  });
  await app.register(rotasAdmin, { prefix: '/admin', dados, chave: opcoes.adminChave ?? '' });
  if (opcoes.simulador) {
    await app.register(rotasDev, { prefix: '/dev' });
  }

  return app;
}
