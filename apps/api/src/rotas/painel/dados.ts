/**
 * Acesso a dados do painel. Toda função recebe `lojaId` (vindo da sessão) e filtra por ele.
 * A implementação Prisma é a de produção; os testes também usam uma em memória (`memoria.ts`).
 */
import type { PrismaClient } from '@prisma/client';
import type { MetodoPagamento, OrigemVenda, TipoLoja, VendaParaCalculo } from '@pulso/shared';

export interface LojaDaSessao {
  id: string;
  nome: string;
  tipo: TipoLoja;
  metaMensalCentavos: number;
  diasFechados: number[];
  ativo: boolean;
}

export type ResultadoConsumoToken =
  { ok: true; lojaId: string } | { ok: false; motivo: 'invalido' | 'expirado' | 'usado' };

export interface ProfissionalDaLoja {
  id: string;
  nome: string;
  comissaoPct: number;
}

export interface VendaListada {
  id: string;
  valorCentavos: number;
  metodo: MetodoPagamento;
  descricao: string;
  origem: OrigemVenda;
  registradaEm: Date;
  profissional: { id: string; nome: string } | null;
}

export interface DadosPainel {
  /** Marca o token como usado se existir, não estiver usado e não tiver expirado (atômico). */
  consumirToken(tokenHash: string, agora: Date): Promise<ResultadoConsumoToken>;
  buscarLoja(lojaId: string): Promise<LojaDaSessao | null>;
  /** Vendas não excluídas da loja em [inicio, fim). */
  vendasEntre(lojaId: string, inicio: Date, fim: Date): Promise<VendaParaCalculo[]>;
  profissionais(lojaId: string): Promise<ProfissionalDaLoja[]>;
  /** Últimas vendas não excluídas, mais recentes primeiro. */
  ultimasVendas(lojaId: string, limite: number): Promise<VendaListada[]>;
  /**
   * Exclusão lógica. `null` se a venda não existe nesta loja.
   * Se já estava excluída, devolve a data original (idempotente).
   */
  excluirVenda(
    lojaId: string,
    vendaId: string,
    agora: Date,
  ): Promise<{ id: string; excluidaEm: Date } | null>;
}

export function criarDadosPainelPrisma(prisma: PrismaClient): DadosPainel {
  return {
    async consumirToken(tokenHash, agora) {
      const { count } = await prisma.tokenPainel.updateMany({
        where: { tokenHash, usadoEm: null, expiraEm: { gt: agora } },
        data: { usadoEm: agora },
      });
      const token = await prisma.tokenPainel.findUnique({
        where: { tokenHash },
        select: { lojaId: true, usadoEm: true, expiraEm: true },
      });
      if (!token) return { ok: false, motivo: 'invalido' };
      if (count === 1) return { ok: true, lojaId: token.lojaId };
      if (token.usadoEm) return { ok: false, motivo: 'usado' };
      return { ok: false, motivo: 'expirado' };
    },

    async buscarLoja(lojaId) {
      return prisma.loja.findUnique({
        where: { id: lojaId },
        select: {
          id: true,
          nome: true,
          tipo: true,
          metaMensalCentavos: true,
          diasFechados: true,
          ativo: true,
        },
      });
    },

    async vendasEntre(lojaId, inicio, fim) {
      return prisma.venda.findMany({
        where: { lojaId, excluidaEm: null, registradaEm: { gte: inicio, lt: fim } },
        select: {
          valorCentavos: true,
          metodo: true,
          descricao: true,
          profissionalId: true,
          registradaEm: true,
          excluidaEm: true,
        },
      });
    },

    async profissionais(lojaId) {
      return prisma.profissional.findMany({
        where: { lojaId },
        select: { id: true, nome: true, comissaoPct: true },
      });
    },

    async ultimasVendas(lojaId, limite) {
      return prisma.venda.findMany({
        where: { lojaId, excluidaEm: null },
        orderBy: [{ registradaEm: 'desc' }, { sequencia: 'desc' }],
        take: limite,
        select: {
          id: true,
          valorCentavos: true,
          metodo: true,
          descricao: true,
          origem: true,
          registradaEm: true,
          profissional: { select: { id: true, nome: true } },
        },
      });
    },

    async excluirVenda(lojaId, vendaId, agora) {
      await prisma.venda.updateMany({
        where: { id: vendaId, lojaId, excluidaEm: null },
        data: { excluidaEm: agora },
      });
      const venda = await prisma.venda.findFirst({
        where: { id: vendaId, lojaId },
        select: { id: true, excluidaEm: true },
      });
      if (!venda?.excluidaEm) return null;
      return { id: venda.id, excluidaEm: venda.excluidaEm };
    },
  };
}
