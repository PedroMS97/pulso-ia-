/**
 * Implementação em memória de `DadosPainel & DadosAdmin`, para testes de rota sem banco.
 * Segue as mesmas regras da implementação Prisma (filtro por loja, excluídas fora, token atômico).
 */
import { randomUUID } from 'node:crypto';
import type { MetodoPagamento, OrigemVenda, TipoLoja } from '@pulso/shared';
import { TelefoneEmUso, type DadosAdmin } from '../admin/dados.js';
import type { DadosPainel, LojaDaSessao, ProfissionalDaLoja } from './dados.js';

interface VendaMem {
  id: string;
  lojaId: string;
  valorCentavos: number;
  metodo: MetodoPagamento;
  descricao: string;
  profissionalId: string | null;
  origem: OrigemVenda;
  registradaEm: Date;
  excluidaEm: Date | null;
}

interface TokenMem {
  lojaId: string;
  tokenHash: string;
  expiraEm: Date;
  usadoEm: Date | null;
}

export interface DadosMemoria extends DadosPainel, DadosAdmin {
  lojas: Map<string, LojaDaSessao & { horaFechamento: string }>;
  profissionaisPorId: Map<string, ProfissionalDaLoja & { lojaId: string }>;
  telefones: Map<string, string>;
  vendas: VendaMem[];
  tokens: TokenMem[];
}

export function criarDadosMemoria(): DadosMemoria {
  const lojas: DadosMemoria['lojas'] = new Map();
  const profissionaisPorId: DadosMemoria['profissionaisPorId'] = new Map();
  const telefones = new Map<string, string>();
  const vendas: VendaMem[] = [];
  const tokens: TokenMem[] = [];

  return {
    lojas,
    profissionaisPorId,
    telefones,
    vendas,
    tokens,

    async consumirToken(tokenHash, agora) {
      const token = tokens.find((t) => t.tokenHash === tokenHash);
      if (!token) return { ok: false, motivo: 'invalido' };
      if (token.usadoEm) return { ok: false, motivo: 'usado' };
      if (token.expiraEm.getTime() <= agora.getTime()) return { ok: false, motivo: 'expirado' };
      token.usadoEm = agora;
      return { ok: true, lojaId: token.lojaId };
    },

    async buscarLoja(lojaId) {
      const loja = lojas.get(lojaId);
      if (!loja) return null;
      const { horaFechamento: _h, ...resto } = loja;
      return { ...resto, diasFechados: [...resto.diasFechados] };
    },

    async vendasEntre(lojaId, inicio, fim) {
      return vendas
        .filter(
          (v) =>
            v.lojaId === lojaId &&
            v.excluidaEm === null &&
            v.registradaEm.getTime() >= inicio.getTime() &&
            v.registradaEm.getTime() < fim.getTime(),
        )
        .map((v) => ({ ...v }));
    },

    async profissionais(lojaId) {
      return [...profissionaisPorId.values()]
        .filter((p) => p.lojaId === lojaId)
        .map(({ id, nome, comissaoPct }) => ({ id, nome, comissaoPct }));
    },

    async ultimasVendas(lojaId, limite) {
      // Desempate pela ordem de chegada: posição no array = `sequencia` do Prisma (decisão 011).
      // `reverse` + sort estável põe a mais nova primeiro entre as do mesmo instante.
      return vendas
        .filter((v) => v.lojaId === lojaId && v.excluidaEm === null)
        .reverse()
        .sort((a, b) => b.registradaEm.getTime() - a.registradaEm.getTime())
        .slice(0, limite)
        .map((v) => {
          const p = v.profissionalId ? profissionaisPorId.get(v.profissionalId) : undefined;
          return {
            id: v.id,
            valorCentavos: v.valorCentavos,
            metodo: v.metodo,
            descricao: v.descricao,
            origem: v.origem,
            registradaEm: v.registradaEm,
            profissional: p ? { id: p.id, nome: p.nome } : null,
          };
        });
    },

    async excluirVenda(lojaId, vendaId, agora) {
      const venda = vendas.find((v) => v.id === vendaId && v.lojaId === lojaId);
      if (!venda) return null;
      venda.excluidaEm ??= agora;
      return { id: venda.id, excluidaEm: venda.excluidaEm };
    },

    async criarLoja(corpo) {
      if (telefones.has(corpo.dono.telefone)) throw new TelefoneEmUso();
      const id = randomUUID();
      const diasFechados = [...new Set(corpo.diasFechados)].sort((a, b) => a - b);
      lojas.set(id, {
        id,
        nome: corpo.nome,
        tipo: corpo.tipo as TipoLoja,
        metaMensalCentavos: corpo.metaMensalCentavos,
        horaFechamento: corpo.horaFechamento,
        diasFechados,
        ativo: true,
      });
      const donoId = randomUUID();
      telefones.set(corpo.dono.telefone, donoId);
      const profissionais = corpo.profissionais.map((p) => {
        const prof = { id: randomUUID(), lojaId: id, nome: p.nome, comissaoPct: p.comissaoPct };
        profissionaisPorId.set(prof.id, prof);
        return { id: prof.id, nome: prof.nome, comissaoPct: prof.comissaoPct };
      });
      return {
        loja: {
          id,
          nome: corpo.nome,
          tipo: corpo.tipo,
          metaMensalCentavos: corpo.metaMensalCentavos,
          horaFechamento: corpo.horaFechamento,
          diasFechados,
        },
        dono: { id: donoId, nome: corpo.dono.nome, telefone: corpo.dono.telefone },
        profissionais,
      };
    },
  };
}
