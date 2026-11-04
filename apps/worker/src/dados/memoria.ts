/**
 * Repositório em memória com as mesmas regras do Prisma (únicos, exclusão lógica).
 * Usado nos testes do worker.
 */
import { randomUUID } from 'node:crypto';
import type { MetodoPagamento, StatusMensagem, TipoAlerta } from '@pulso/shared';
import type { LojaWorker, NovaSaida, ProfissionalWorker, Repositorio } from './tipos.js';

export interface VendaMemoria {
  id: string;
  lojaId: string;
  valorCentavos: number;
  metodo: MetodoPagamento;
  descricao: string;
  profissionalId: string | null;
  origem: 'whatsapp' | 'painel';
  mensagemId: string | null;
  registradaEm: Date;
  excluidaEm: Date | null;
}

export interface MensagemMemoria {
  id: string;
  lojaId: string | null;
  direcao: 'entrada' | 'saida';
  waMessageId: string;
  telefone: string;
  corpo: string | null;
  tipo: string;
  status: StatusMensagem;
  criadoEm: Date;
}

export interface EstadoMemoria {
  lojas: LojaWorker[];
  usuarios: { lojaId: string; telefone: string }[];
  profissionais: (ProfissionalWorker & { lojaId: string })[];
  vendas: VendaMemoria[];
  mensagens: MensagemMemoria[];
  tokens: { lojaId: string; tokenHash: string; expiraEm: Date }[];
  alertas: { lojaId: string; tipo: TipoAlerta; referencia: string; enviadoEm: Date }[];
}

export function criarRepositorioMemoria(
  inicial: Partial<EstadoMemoria> = {},
): Repositorio & { estado: EstadoMemoria } {
  const estado: EstadoMemoria = {
    lojas: [],
    usuarios: [],
    profissionais: [],
    vendas: [],
    mensagens: [],
    tokens: [],
    alertas: [],
    ...inicial,
  };
  const ativas = (lojaId: string) =>
    estado.vendas.filter((v) => v.lojaId === lojaId && v.excluidaEm === null);

  return {
    estado,

    async buscarMensagem(id) {
      const m = estado.mensagens.find((x) => x.id === id);
      return m ? { id: m.id, status: m.status } : null;
    },

    async concluirMensagem(id, status, lojaId) {
      const m = estado.mensagens.find((x) => x.id === id);
      if (!m) throw new Error('mensagem não existe');
      m.status = status;
      m.lojaId = lojaId;
    },

    async buscarDonoPorTelefones(telefones) {
      const u = estado.usuarios.find((x) => telefones.includes(x.telefone));
      const loja = u && estado.lojas.find((l) => l.id === u.lojaId);
      return u && loja ? { telefone: u.telefone, loja: { ...loja } } : null;
    },

    async buscarLoja(lojaId) {
      const l = estado.lojas.find((x) => x.id === lojaId);
      return l ? { ...l } : null;
    },

    async telefoneDono(lojaId) {
      return estado.usuarios.find((u) => u.lojaId === lojaId)?.telefone ?? null;
    },

    async profissionais(lojaId) {
      return estado.profissionais
        .filter((p) => p.lojaId === lojaId)
        .map(({ id, nome, ativo }) => ({ id, nome, ativo }));
    },

    async vendasEntre(lojaId, inicio, fim) {
      return ativas(lojaId)
        .filter((v) => v.registradaEm >= inicio && v.registradaEm < fim)
        .map((v) => ({ ...v }));
    },

    async primeiraVendaEm(lojaId) {
      const ts = ativas(lojaId).map((v) => v.registradaEm.getTime());
      return ts.length ? new Date(Math.min(...ts)) : null;
    },

    async registrarVendaDaMensagem(v) {
      const existente = estado.vendas.find((x) => x.mensagemId === v.mensagemId);
      if (existente) return { venda: { ...existente }, nova: false };
      const venda: VendaMemoria = {
        id: randomUUID(),
        origem: 'whatsapp',
        excluidaEm: null,
        ...v,
      };
      estado.vendas.push(venda);
      return { venda: { ...venda }, nova: true };
    },

    async ultimaVendaDesde(lojaId, desde) {
      // Desempate pela ordem de chegada (posição no array = `sequencia` do Prisma).
      const lista = ativas(lojaId)
        .filter((v) => v.registradaEm >= desde)
        .reverse()
        .sort((a, b) => b.registradaEm.getTime() - a.registradaEm.getTime());
      return lista[0] ? { ...lista[0] } : null;
    },

    async excluirVenda(lojaId, vendaId, agora) {
      const v = estado.vendas.find(
        (x) => x.id === vendaId && x.lojaId === lojaId && x.excluidaEm === null,
      );
      if (!v) return false;
      v.excluidaEm = agora;
      return true;
    },

    async criarTokenPainel(lojaId, tokenHash, expiraEm) {
      estado.tokens.push({ lojaId, tokenHash, expiraEm });
    },

    async reivindicarAlerta(lojaId, tipo, referencia, agora) {
      if (
        estado.alertas.some(
          (a) => a.lojaId === lojaId && a.tipo === tipo && a.referencia === referencia,
        )
      ) {
        return false;
      }
      estado.alertas.push({ lojaId, tipo, referencia, enviadoEm: agora });
      return true;
    },

    async alertaRegistrado(lojaId, tipo, referencia) {
      return estado.alertas.some(
        (a) => a.lojaId === lojaId && a.tipo === tipo && a.referencia === referencia,
      );
    },

    async liberarAlerta(lojaId, tipo, referencia) {
      estado.alertas = estado.alertas.filter(
        (a) => !(a.lojaId === lojaId && a.tipo === tipo && a.referencia === referencia),
      );
    },

    async registrarSaida(s: NovaSaida) {
      estado.mensagens.push({
        id: randomUUID(),
        direcao: 'saida',
        status: 'enviada',
        criadoEm: new Date(),
        ...s,
      });
    },

    async ultimaEntradaEm(lojaId) {
      const ts = estado.mensagens
        .filter((m) => m.lojaId === lojaId && m.direcao === 'entrada')
        .map((m) => m.criadoEm.getTime());
      return ts.length ? new Date(Math.max(...ts)) : null;
    },

    async lojasAtivas() {
      return estado.lojas.filter((l) => l.ativo).map((l) => ({ ...l }));
    },
  };
}
