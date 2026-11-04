import { Prisma, type PrismaClient } from '@prisma/client';
import type { Repositorio } from './tipos.js';

const lojaSelect = {
  id: true,
  nome: true,
  tipo: true,
  metaMensalCentavos: true,
  horaFechamento: true,
  diasFechados: true,
  ativo: true,
  criadoEm: true,
} as const;

const vendaSelect = {
  id: true,
  valorCentavos: true,
  metodo: true,
  descricao: true,
  registradaEm: true,
} as const;

function violouUnico(e: unknown): boolean {
  return e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002';
}

export function criarRepositorioPrisma(prisma: PrismaClient): Repositorio {
  return {
    async buscarMensagem(id) {
      return prisma.mensagem.findUnique({ where: { id }, select: { id: true, status: true } });
    },

    async concluirMensagem(id, status, lojaId) {
      await prisma.mensagem.update({ where: { id }, data: { status, lojaId } });
    },

    async buscarDonoPorTelefones(telefones) {
      const u = await prisma.usuario.findFirst({
        where: { telefone: { in: telefones } },
        select: { telefone: true, loja: { select: lojaSelect } },
      });
      return u ? { telefone: u.telefone, loja: u.loja } : null;
    },

    async buscarLoja(lojaId) {
      return prisma.loja.findUnique({ where: { id: lojaId }, select: lojaSelect });
    },

    async telefoneDono(lojaId) {
      const u = await prisma.usuario.findFirst({
        where: { lojaId, papel: 'dono' },
        orderBy: { criadoEm: 'asc' },
        select: { telefone: true },
      });
      return u?.telefone ?? null;
    },

    async profissionais(lojaId) {
      return prisma.profissional.findMany({
        where: { lojaId },
        select: { id: true, nome: true, ativo: true },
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

    async primeiraVendaEm(lojaId) {
      const v = await prisma.venda.findFirst({
        where: { lojaId, excluidaEm: null },
        orderBy: { registradaEm: 'asc' },
        select: { registradaEm: true },
      });
      return v?.registradaEm ?? null;
    },

    async registrarVendaDaMensagem(v) {
      try {
        const venda = await prisma.venda.create({
          data: { ...v, origem: 'whatsapp' },
          select: vendaSelect,
        });
        return { venda, nova: true };
      } catch (e) {
        if (!violouUnico(e)) throw e;
        const venda = await prisma.venda.findFirstOrThrow({
          where: { lojaId: v.lojaId, mensagemId: v.mensagemId },
          select: vendaSelect,
        });
        return { venda, nova: false };
      }
    },

    async ultimaVendaDesde(lojaId, desde) {
      return prisma.venda.findFirst({
        where: { lojaId, excluidaEm: null, registradaEm: { gte: desde } },
        orderBy: [{ registradaEm: 'desc' }, { sequencia: 'desc' }],
        select: vendaSelect,
      });
    },

    async excluirVenda(lojaId, vendaId, agora) {
      const { count } = await prisma.venda.updateMany({
        where: { id: vendaId, lojaId, excluidaEm: null },
        data: { excluidaEm: agora },
      });
      return count === 1;
    },

    async criarTokenPainel(lojaId, tokenHash, expiraEm) {
      await prisma.tokenPainel.create({ data: { lojaId, tokenHash, expiraEm } });
    },

    async reivindicarAlerta(lojaId, tipo, referencia, agora) {
      try {
        await prisma.alertaEnviado.create({
          data: { lojaId, tipo, referencia, enviadoEm: agora },
        });
        return true;
      } catch (e) {
        if (violouUnico(e)) return false;
        throw e;
      }
    },

    async alertaRegistrado(lojaId, tipo, referencia) {
      return (await prisma.alertaEnviado.count({ where: { lojaId, tipo, referencia } })) > 0;
    },

    async liberarAlerta(lojaId, tipo, referencia) {
      await prisma.alertaEnviado.deleteMany({ where: { lojaId, tipo, referencia } });
    },

    async registrarSaida(s) {
      await prisma.mensagem.create({
        data: { ...s, direcao: 'saida', status: 'enviada' },
      });
    },

    async ultimaEntradaEm(lojaId) {
      const m = await prisma.mensagem.findFirst({
        where: { lojaId, direcao: 'entrada' },
        orderBy: { criadoEm: 'desc' },
        select: { criadoEm: true },
      });
      return m?.criadoEm ?? null;
    },

    async lojasAtivas() {
      return prisma.loja.findMany({ where: { ativo: true }, select: lojaSelect });
    },
  };
}
