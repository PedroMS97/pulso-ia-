import { Prisma, type PrismaClient } from '@prisma/client';
import type { CriarLojaCorpo, CriarLojaResposta } from '@pulso/shared';

/** Telefone do dono já pertence a outro usuário (`usuarios.telefone` é único). */
export class TelefoneEmUso extends Error {
  constructor() {
    super('telefone em uso');
    this.name = 'TelefoneEmUso';
  }
}

export interface DadosAdmin {
  /** Cria loja, dono e profissionais numa transação. Lança `TelefoneEmUso`. */
  criarLoja(corpo: CriarLojaCorpo): Promise<CriarLojaResposta>;
}

export function criarDadosAdminPrisma(prisma: PrismaClient): DadosAdmin {
  return {
    async criarLoja(corpo) {
      try {
        const loja = await prisma.loja.create({
          data: {
            nome: corpo.nome,
            tipo: corpo.tipo,
            metaMensalCentavos: corpo.metaMensalCentavos,
            horaFechamento: corpo.horaFechamento,
            diasFechados: [...new Set(corpo.diasFechados)].sort((a, b) => a - b),
            usuarios: {
              create: { nome: corpo.dono.nome, telefone: corpo.dono.telefone, papel: 'dono' },
            },
            profissionais: {
              create: corpo.profissionais.map((p) => ({
                nome: p.nome,
                comissaoPct: p.comissaoPct,
              })),
            },
          },
          include: { usuarios: true, profissionais: true },
        });
        const dono = loja.usuarios[0]!;
        return {
          loja: {
            id: loja.id,
            nome: loja.nome,
            tipo: loja.tipo,
            metaMensalCentavos: loja.metaMensalCentavos,
            horaFechamento: loja.horaFechamento,
            diasFechados: loja.diasFechados,
          },
          dono: { id: dono.id, nome: dono.nome, telefone: dono.telefone },
          profissionais: loja.profissionais.map((p) => ({
            id: p.id,
            nome: p.nome,
            comissaoPct: p.comissaoPct,
          })),
        };
      } catch (erro) {
        if (erro instanceof Prisma.PrismaClientKnownRequestError && erro.code === 'P2002') {
          throw new TelefoneEmUso();
        }
        throw erro;
      }
    },
  };
}
