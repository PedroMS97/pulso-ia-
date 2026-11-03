/**
 * GET /painel/* e POST /painel/sessao (seção 8 de docs/mvp-spec.md).
 * A loja sai do cookie de sessão; nenhuma rota aceita `lojaId` do cliente.
 */
import cookie from '@fastify/cookie';
import type { FastifyPluginAsync, FastifyReply, FastifyRequest } from 'fastify';
import {
  VALIDADE_PAINEL_MS,
  calcularTotais,
  comissaoCentavos,
  excluirVendaParamsSchema,
  excluirVendaRespostaSchema,
  intervaloComparacao,
  intervaloDoPeriodo,
  metaDiariaCentavos,
  metodosQuerySchema,
  metodosRespostaSchema,
  progressoMeta,
  ranking,
  rankingQuerySchema,
  rankingRespostaSchema,
  resumoQuerySchema,
  resumoRespostaSchema,
  serieDoPeriodo,
  serieQuerySchema,
  serieRespostaSchema,
  sessaoCorpoSchema,
  sessaoRespostaSchema,
  somarCentavos,
  totaisPorMetodo,
  variacaoPct,
  vendasNoIntervalo,
  vendasQuerySchema,
  vendasRespostaSchema,
  type Intervalo,
  type Periodo,
} from '@pulso/shared';
import {
  NOME_COOKIE_SESSAO,
  codificarSessao,
  decodificarSessao,
  hashTokenPainel,
  type ConfigSessao,
} from '../../sessao/index.js';
import type { DadosPainel, LojaDaSessao } from './dados.js';
import { ErroHttp, registrarTratadorDeErros } from './erros.js';

export interface OpcoesPainel {
  dados: DadosPainel;
  sessao: ConfigSessao;
  agora: () => Date;
}

declare module 'fastify' {
  interface FastifyRequest {
    /** Loja autenticada pela sessão (só nas rotas protegidas do painel). */
    lojaSessao: LojaDaSessao | null;
  }
}

const MENSAGENS_TOKEN = {
  invalido: ['token_invalido', 'Link inválido. Peça um novo link mandando "painel" no WhatsApp.'],
  expirado: ['token_expirado', 'Este link expirou. Peça um novo mandando "painel" no WhatsApp.'],
  usado: ['token_usado', 'Este link já foi usado. Peça um novo mandando "painel" no WhatsApp.'],
} as const;

const iso = (d: Date) => d.toISOString();

export const rotasPainel: FastifyPluginAsync<OpcoesPainel> = async (app, opcoes) => {
  const { dados, sessao: configSessao, agora } = opcoes;

  await app.register(cookie);
  registrarTratadorDeErros(app);
  app.decorateRequest('lojaSessao', null);

  // POST /painel/sessao — troca o token do link por cookie httpOnly (24 h).
  app.post('/sessao', async (request, reply) => {
    const { token } = sessaoCorpoSchema.parse(request.body ?? {});
    const instante = agora();
    const resultado = await dados.consumirToken(hashTokenPainel(token), instante);
    if (!resultado.ok) {
      const [codigo, mensagem] = MENSAGENS_TOKEN[resultado.motivo];
      throw new ErroHttp(401, codigo, mensagem);
    }
    const loja = await dados.buscarLoja(resultado.lojaId);
    if (!loja?.ativo) throw new ErroHttp(403, 'loja_inativa', 'Esta loja está desativada.');

    const expiraEm = new Date(instante.getTime() + VALIDADE_PAINEL_MS);
    reply.setCookie(
      NOME_COOKIE_SESSAO,
      codificarSessao({ lojaId: loja.id, expiraEm }, configSessao.segredo),
      {
        httpOnly: true,
        sameSite: 'lax',
        secure: configSessao.cookieSeguro,
        path: '/',
        expires: expiraEm,
      },
    );
    return reply.send(
      sessaoRespostaSchema.parse({
        loja: { nome: loja.nome, tipo: loja.tipo },
        expiraEm: iso(expiraEm),
      }),
    );
  });

  // Rotas protegidas pela sessão.
  await app.register(async (protegidas) => {
    protegidas.addHook('onRequest', async (request: FastifyRequest, reply: FastifyReply) => {
      const resultado = decodificarSessao(
        request.cookies[NOME_COOKIE_SESSAO],
        configSessao.segredo,
        agora(),
      );
      if (!resultado.ok) {
        if (resultado.motivo !== 'ausente') reply.clearCookie(NOME_COOKIE_SESSAO, { path: '/' });
        throw resultado.motivo === 'expirada'
          ? new ErroHttp(
              401,
              'sessao_expirada',
              'Sua sessão expirou. Peça um novo link mandando "painel" no WhatsApp.',
            )
          : new ErroHttp(401, 'nao_autenticado', 'Abra o painel pelo link enviado no WhatsApp.');
      }
      const loja = await dados.buscarLoja(resultado.sessao.lojaId);
      if (!loja?.ativo) {
        reply.clearCookie(NOME_COOKIE_SESSAO, { path: '/' });
        throw new ErroHttp(401, 'nao_autenticado', 'Abra o painel pelo link enviado no WhatsApp.');
      }
      request.lojaSessao = loja;
    });

    const lojaDe = (request: FastifyRequest): LojaDaSessao => {
      if (!request.lojaSessao) throw new ErroHttp(401, 'nao_autenticado', 'Sessão ausente.');
      return request.lojaSessao;
    };

    /** Vendas do período (a partir de `inicio` mais antigo pedido) até agora, numa consulta. */
    const carregarVendas = (loja: LojaDaSessao, intervalos: Intervalo[], fim: Date) => {
      const inicio = new Date(Math.min(...intervalos.map((i) => i.inicio.getTime())));
      return dados.vendasEntre(loja.id, inicio, fim);
    };

    protegidas.get('/resumo', async (request) => {
      const loja = lojaDe(request);
      const { periodo } = resumoQuerySchema.parse(request.query);
      const instante = agora();
      const atual = intervaloDoPeriodo(periodo, instante);
      const anterior = intervaloComparacao(periodo, instante);
      const mes = intervaloDoPeriodo('mes', instante);
      const vendas = await carregarVendas(loja, [atual, anterior, mes], instante);

      const totais = calcularTotais(vendasNoIntervalo(vendas, atual));
      const totaisAnt = calcularTotais(vendasNoIntervalo(vendas, anterior));
      const realizadoMes = somarCentavos(vendasNoIntervalo(vendas, mes));
      const meta = progressoMeta(
        { metaMensalCentavos: loja.metaMensalCentavos, diasFechados: loja.diasFechados },
        realizadoMes,
        instante,
      );

      return resumoRespostaSchema.parse({
        loja: { nome: loja.nome, tipo: loja.tipo },
        periodo,
        inicio: iso(atual.inicio),
        fim: iso(atual.fim),
        faturamentoCentavos: totais.totalCentavos,
        quantidade: totais.quantidade,
        ticketMedioCentavos: totais.ticketMedioCentavos,
        variacaoFaturamentoPct: variacaoPct(totais.totalCentavos, totaisAnt.totalCentavos),
        variacaoQuantidadePct: variacaoPct(totais.quantidade, totaisAnt.quantidade),
        variacaoTicketPct: variacaoPct(totais.ticketMedioCentavos, totaisAnt.ticketMedioCentavos),
        meta,
      });
    });

    protegidas.get('/serie', async (request) => {
      const loja = lojaDe(request);
      const { periodo } = serieQuerySchema.parse(request.query);
      const instante = agora();
      const intervalo = intervaloDoPeriodo(periodo, instante);
      const vendas = await carregarVendas(loja, [intervalo], instante);
      const serie = serieDoPeriodo(vendas, periodo, instante, loja.diasFechados);
      return serieRespostaSchema.parse({
        periodo,
        granularidade: serie.granularidade,
        pontos: serie.pontos.map((p) => ({ ...p, inicio: iso(p.inicio) })),
        metaDiariaCentavos:
          serie.granularidade === 'hora'
            ? null
            : metaDiariaCentavos(
                { metaMensalCentavos: loja.metaMensalCentavos, diasFechados: loja.diasFechados },
                instante,
              ),
      });
    });

    protegidas.get('/metodos', async (request) => {
      const loja = lojaDe(request);
      const { periodo } = metodosQuerySchema.parse(request.query);
      const vendas = await vendasDoPeriodo(loja, periodo);
      return metodosRespostaSchema.parse({
        periodo,
        totalCentavos: somarCentavos(vendas),
        metodos: totaisPorMetodo(vendas),
      });
    });

    protegidas.get('/ranking', async (request) => {
      const loja = lojaDe(request);
      const { periodo, por, limite } = rankingQuerySchema.parse(request.query);
      const vendas = await vendasDoPeriodo(loja, periodo);
      const itens = ranking(vendas, por, limite);

      if (por === 'item') {
        return rankingRespostaSchema.parse({
          periodo,
          por,
          itens: itens.map((i) => ({
            nome: i.nome,
            totalCentavos: i.totalCentavos,
            quantidade: i.quantidade,
            profissionalId: null,
            comissaoPct: null,
            comissaoCentavos: null,
          })),
        });
      }

      const profissionais = new Map((await dados.profissionais(loja.id)).map((p) => [p.id, p]));
      return rankingRespostaSchema.parse({
        periodo,
        por,
        itens: itens.map((i) => {
          const p = profissionais.get(i.chave);
          return {
            nome: p?.nome ?? 'Profissional removido',
            totalCentavos: i.totalCentavos,
            quantidade: i.quantidade,
            profissionalId: i.chave,
            comissaoPct: p?.comissaoPct ?? null,
            comissaoCentavos: p ? comissaoCentavos(i.totalCentavos, p.comissaoPct) : null,
          };
        }),
      });
    });

    protegidas.get('/vendas', async (request) => {
      const loja = lojaDe(request);
      const { limite } = vendasQuerySchema.parse(request.query);
      const vendas = await dados.ultimasVendas(loja.id, limite);
      return vendasRespostaSchema.parse({
        vendas: vendas.map((v) => ({ ...v, registradaEm: iso(v.registradaEm) })),
      });
    });

    protegidas.delete('/vendas/:id', async (request) => {
      const loja = lojaDe(request);
      const { id } = excluirVendaParamsSchema.parse(request.params);
      const resultado = await dados.excluirVenda(loja.id, id, agora());
      if (!resultado) throw new ErroHttp(404, 'nao_encontrado', 'Venda não encontrada.');
      return excluirVendaRespostaSchema.parse({
        id: resultado.id,
        excluidaEm: iso(resultado.excluidaEm),
      });
    });

    async function vendasDoPeriodo(loja: LojaDaSessao, periodo: Periodo) {
      const instante = agora();
      const intervalo = intervaloDoPeriodo(periodo, instante);
      return vendasNoIntervalo(await carregarVendas(loja, [intervalo], instante), intervalo);
    }
  });
};
