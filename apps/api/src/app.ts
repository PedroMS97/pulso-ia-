import Fastify, { type FastifyInstance, type FastifyServerOptions } from 'fastify';
import { rotasAdmin } from './rotas/admin/index.js';
import { rotasDev } from './rotas/dev/index.js';
import { rotasPainel } from './rotas/painel/index.js';
import { rotasWebhooks } from './rotas/webhooks/index.js';

export interface OpcoesApp {
  logger?: FastifyServerOptions['logger'];
  /** Expõe /dev/* (modo simulador). */
  simulador?: boolean;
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

  app.get('/saude', async () => ({ ok: true }));

  await app.register(rotasWebhooks, { prefix: '/webhooks' });
  await app.register(rotasPainel, { prefix: '/painel' });
  await app.register(rotasAdmin, { prefix: '/admin' });
  if (opcoes.simulador) {
    await app.register(rotasDev, { prefix: '/dev' });
  }

  return app;
}
