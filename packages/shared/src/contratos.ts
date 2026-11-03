/**
 * Contratos HTTP entre apps/web e apps/api (rotas /painel/*) e da rota /admin/lojas.
 * A API valida entrada e saída com estes schemas; o painel usa os tipos inferidos.
 *
 * Regras:
 * - Nenhum schema do painel aceita `lojaId`: a loja sai da sessão (cookie).
 * - Dinheiro em centavos (inteiro). Percentuais como número (ex.: 12.5 = 12,5%).
 * - Datas como string ISO 8601 com offset.
 */
import { z } from 'zod';
import {
  diaSemanaSchema,
  horaLocalSchema,
  metodoPagamentoSchema,
  origemVendaSchema,
  periodoSchema,
  telefoneE164Schema,
  tipoLojaSchema,
  valorCentavosSchema,
} from './tipos.js';

const dataIsoSchema = z.iso.datetime({ offset: true });
/** Variação percentual vs. período de comparação; `null` quando não há base (anterior = 0). */
const variacaoPctSchema = z.number().nullable();

// ---------------------------------------------------------------------------
// Erro padrão
// ---------------------------------------------------------------------------

export const erroRespostaSchema = z.object({
  erro: z.string(), // código curto, ex.: 'nao_autenticado', 'token_expirado', 'nao_encontrado'
  mensagem: z.string(), // texto em pt-BR para exibir
});
export type ErroResposta = z.infer<typeof erroRespostaSchema>;

// ---------------------------------------------------------------------------
// POST /painel/sessao — troca o token do link por cookie httpOnly (24 h)
// ---------------------------------------------------------------------------

export const sessaoCorpoSchema = z.object({
  token: z.string().min(1),
});
export type SessaoCorpo = z.infer<typeof sessaoCorpoSchema>;

export const lojaPainelSchema = z.object({
  nome: z.string(),
  tipo: tipoLojaSchema,
});
export type LojaPainel = z.infer<typeof lojaPainelSchema>;

export const sessaoRespostaSchema = z.object({
  loja: lojaPainelSchema,
  expiraEm: dataIsoSchema,
});
export type SessaoResposta = z.infer<typeof sessaoRespostaSchema>;

// ---------------------------------------------------------------------------
// Query comum
// ---------------------------------------------------------------------------

export const periodoQuerySchema = z.object({
  periodo: periodoSchema.default('hoje'),
});
export type PeriodoQuery = z.infer<typeof periodoQuerySchema>;

// ---------------------------------------------------------------------------
// GET /painel/resumo?periodo=hoje|7d|mes
// Comparação: hoje → mesmo dia da semana anterior até a mesma hora;
// 7d → 7 dias anteriores; mes → mês anterior até o mesmo dia/hora.
// ---------------------------------------------------------------------------

export const resumoQuerySchema = periodoQuerySchema;
export type ResumoQuery = z.infer<typeof resumoQuerySchema>;

export const metaResumoSchema = z.object({
  metaMensalCentavos: valorCentavosSchema,
  realizadoMesCentavos: valorCentavosSchema,
  /** % da meta do mês já realizada; `null` se a loja não tem meta (0). */
  percentual: z.number().nullable(),
  /** Quanto falta por dia aberto restante (inclui hoje); `null` se meta batida ou sem dias abertos. */
  faltaPorDiaCentavos: valorCentavosSchema.nullable(),
  diasAbertosRestantes: z.number().int().nonnegative(),
});
export type MetaResumo = z.infer<typeof metaResumoSchema>;

export const resumoRespostaSchema = z.object({
  loja: lojaPainelSchema,
  periodo: periodoSchema,
  inicio: dataIsoSchema,
  fim: dataIsoSchema,
  faturamentoCentavos: valorCentavosSchema,
  quantidade: z.number().int().nonnegative(),
  ticketMedioCentavos: valorCentavosSchema,
  variacaoFaturamentoPct: variacaoPctSchema,
  variacaoQuantidadePct: variacaoPctSchema,
  variacaoTicketPct: variacaoPctSchema,
  meta: metaResumoSchema,
});
export type ResumoResposta = z.infer<typeof resumoRespostaSchema>;

// ---------------------------------------------------------------------------
// GET /painel/serie?periodo=
// Por hora em `hoje`, por dia em `7d` e `mes`.
// ---------------------------------------------------------------------------

export const serieQuerySchema = periodoQuerySchema;
export type SerieQuery = z.infer<typeof serieQuerySchema>;

export const granularidadeSchema = z.enum(['hora', 'dia']);
export type Granularidade = z.infer<typeof granularidadeSchema>;

export const pontoSerieSchema = z.object({
  /** Rótulo curto para o eixo: `"14h"` (hora) ou `"seg 03"` (dia). */
  rotulo: z.string(),
  inicio: dataIsoSchema,
  totalCentavos: valorCentavosSchema,
  quantidade: z.number().int().nonnegative(),
  /** Ponto que contém o instante atual (destacado no gráfico). */
  atual: z.boolean(),
  /** Dia fechado da loja (só em granularidade `dia`). */
  fechado: z.boolean(),
});
export type PontoSerie = z.infer<typeof pontoSerieSchema>;

export const serieRespostaSchema = z.object({
  periodo: periodoSchema,
  granularidade: granularidadeSchema,
  pontos: z.array(pontoSerieSchema),
  /** Meta diária (meta mensal ÷ dias abertos do mês) para a linha tracejada; `null` sem meta ou em `hora`. */
  metaDiariaCentavos: valorCentavosSchema.nullable(),
});
export type SerieResposta = z.infer<typeof serieRespostaSchema>;

// ---------------------------------------------------------------------------
// GET /painel/metodos?periodo=
// ---------------------------------------------------------------------------

export const metodosQuerySchema = periodoQuerySchema;
export type MetodosQuery = z.infer<typeof metodosQuerySchema>;

export const totalMetodoSchema = z.object({
  metodo: metodoPagamentoSchema,
  totalCentavos: valorCentavosSchema,
  quantidade: z.number().int().nonnegative(),
  /** % do total do período (0–100). */
  percentual: z.number(),
});
export type TotalMetodo = z.infer<typeof totalMetodoSchema>;

export const metodosRespostaSchema = z.object({
  periodo: periodoSchema,
  totalCentavos: valorCentavosSchema,
  /** Sempre os três métodos, na ordem pix, cartao, dinheiro (zerados se não houver). */
  metodos: z.array(totalMetodoSchema),
});
export type MetodosResposta = z.infer<typeof metodosRespostaSchema>;

// ---------------------------------------------------------------------------
// GET /painel/ranking?periodo=&por=item|profissional
// ---------------------------------------------------------------------------

export const rankingPorSchema = z.enum(['item', 'profissional']);
export type RankingPor = z.infer<typeof rankingPorSchema>;

export const rankingQuerySchema = periodoQuerySchema.extend({
  por: rankingPorSchema.default('item'),
  limite: z.coerce.number().int().min(1).max(20).default(5),
});
export type RankingQuery = z.infer<typeof rankingQuerySchema>;

export const itemRankingSchema = z.object({
  /** Descrição normalizada (item) ou nome do profissional. */
  nome: z.string(),
  totalCentavos: valorCentavosSchema,
  quantidade: z.number().int().nonnegative(),
  /** Só em `por=profissional`. */
  profissionalId: z.uuid().nullable(),
  comissaoPct: z.number().int().min(0).max(100).nullable(),
  comissaoCentavos: valorCentavosSchema.nullable(),
});
export type ItemRanking = z.infer<typeof itemRankingSchema>;

export const rankingRespostaSchema = z.object({
  periodo: periodoSchema,
  por: rankingPorSchema,
  itens: z.array(itemRankingSchema),
});
export type RankingResposta = z.infer<typeof rankingRespostaSchema>;

// ---------------------------------------------------------------------------
// GET /painel/vendas?limite=20
// ---------------------------------------------------------------------------

export const vendasQuerySchema = z.object({
  limite: z.coerce.number().int().min(1).max(100).default(20),
});
export type VendasQuery = z.infer<typeof vendasQuerySchema>;

export const vendaPainelSchema = z.object({
  id: z.uuid(),
  valorCentavos: valorCentavosSchema,
  metodo: metodoPagamentoSchema,
  descricao: z.string(),
  profissional: z.object({ id: z.uuid(), nome: z.string() }).nullable(),
  origem: origemVendaSchema,
  registradaEm: dataIsoSchema,
});
export type VendaPainel = z.infer<typeof vendaPainelSchema>;

export const vendasRespostaSchema = z.object({
  /** Mais recentes primeiro; não inclui excluídas. */
  vendas: z.array(vendaPainelSchema),
});
export type VendasResposta = z.infer<typeof vendasRespostaSchema>;

// ---------------------------------------------------------------------------
// DELETE /painel/vendas/:id — exclusão lógica (excluida_em)
// ---------------------------------------------------------------------------

export const excluirVendaParamsSchema = z.object({
  id: z.uuid(),
});
export type ExcluirVendaParams = z.infer<typeof excluirVendaParamsSchema>;

export const excluirVendaRespostaSchema = z.object({
  id: z.uuid(),
  excluidaEm: dataIsoSchema,
});
export type ExcluirVendaResposta = z.infer<typeof excluirVendaRespostaSchema>;

// ---------------------------------------------------------------------------
// POST /admin/lojas — protegido pelo header `x-admin-key` (env ADMIN_CHAVE)
// ---------------------------------------------------------------------------

export const CABECALHO_ADMIN = 'x-admin-key' as const;

export const criarLojaCorpoSchema = z.object({
  nome: z.string().min(1).max(120),
  tipo: tipoLojaSchema,
  metaMensalCentavos: valorCentavosSchema.default(0),
  horaFechamento: horaLocalSchema.default('20:00'),
  diasFechados: z.array(diaSemanaSchema).max(6).default([]),
  dono: z.object({
    nome: z.string().min(1).max(120),
    telefone: telefoneE164Schema,
  }),
  profissionais: z
    .array(
      z.object({
        nome: z.string().min(1).max(120),
        comissaoPct: z.number().int().min(0).max(100).default(0),
      }),
    )
    .default([]),
});
export type CriarLojaCorpo = z.infer<typeof criarLojaCorpoSchema>;
export type CriarLojaEntrada = z.input<typeof criarLojaCorpoSchema>;

export const criarLojaRespostaSchema = z.object({
  loja: z.object({
    id: z.uuid(),
    nome: z.string(),
    tipo: tipoLojaSchema,
    metaMensalCentavos: valorCentavosSchema,
    horaFechamento: horaLocalSchema,
    diasFechados: z.array(diaSemanaSchema),
  }),
  dono: z.object({ id: z.uuid(), nome: z.string(), telefone: telefoneE164Schema }),
  profissionais: z.array(
    z.object({ id: z.uuid(), nome: z.string(), comissaoPct: z.number().int() }),
  ),
});
export type CriarLojaResposta = z.infer<typeof criarLojaRespostaSchema>;

// ---------------------------------------------------------------------------
// Mapa de rotas (útil para o cliente do painel e para testes)
// ---------------------------------------------------------------------------

export const ROTAS_PAINEL = {
  sessao: {
    metodo: 'POST',
    caminho: '/painel/sessao',
    corpo: sessaoCorpoSchema,
    resposta: sessaoRespostaSchema,
  },
  resumo: {
    metodo: 'GET',
    caminho: '/painel/resumo',
    query: resumoQuerySchema,
    resposta: resumoRespostaSchema,
  },
  serie: {
    metodo: 'GET',
    caminho: '/painel/serie',
    query: serieQuerySchema,
    resposta: serieRespostaSchema,
  },
  metodos: {
    metodo: 'GET',
    caminho: '/painel/metodos',
    query: metodosQuerySchema,
    resposta: metodosRespostaSchema,
  },
  ranking: {
    metodo: 'GET',
    caminho: '/painel/ranking',
    query: rankingQuerySchema,
    resposta: rankingRespostaSchema,
  },
  vendas: {
    metodo: 'GET',
    caminho: '/painel/vendas',
    query: vendasQuerySchema,
    resposta: vendasRespostaSchema,
  },
  excluirVenda: {
    metodo: 'DELETE',
    caminho: '/painel/vendas/:id',
    params: excluirVendaParamsSchema,
    resposta: excluirVendaRespostaSchema,
  },
} as const;
