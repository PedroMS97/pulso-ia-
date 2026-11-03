import type { FastifyError, FastifyInstance } from 'fastify';
import type { ErroResposta } from '@pulso/shared';
import { ZodError } from 'zod';

/** Erro com código HTTP e corpo `{ erro, mensagem }` (erroRespostaSchema). */
export class ErroHttp extends Error {
  constructor(
    readonly status: number,
    readonly codigo: string,
    mensagem: string,
  ) {
    super(mensagem);
    this.name = 'ErroHttp';
  }
}

/** Tratador de erros dos plugins: nada de stack trace na resposta. */
export function registrarTratadorDeErros(app: FastifyInstance): void {
  app.setErrorHandler((erro: FastifyError | Error, request, reply) => {
    let status = 500;
    let corpo: ErroResposta = { erro: 'erro_interno', mensagem: 'Erro interno. Tente de novo.' };

    if (erro instanceof ErroHttp) {
      status = erro.status;
      corpo = { erro: erro.codigo, mensagem: erro.message };
    } else if (erro instanceof ZodError) {
      status = 400;
      const campos = [...new Set(erro.issues.map((i) => i.path.join('.') || 'corpo'))].join(', ');
      corpo = { erro: 'requisicao_invalida', mensagem: `Dados inválidos: ${campos}.` };
    } else if ('statusCode' in erro && erro.statusCode && erro.statusCode < 500) {
      status = erro.statusCode;
      corpo = { erro: 'requisicao_invalida', mensagem: 'Requisição inválida.' };
    }

    if (status >= 500) request.log.error({ err: erro }, 'erro na rota');
    return reply.status(status).send(corpo);
  });
}
