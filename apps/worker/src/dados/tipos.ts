/**
 * Acesso a dados do worker. Toda função que lê ou escreve dados de uma loja recebe `lojaId`.
 * Exceções (identificação, sem loja ainda): `buscarMensagem`, `buscarDonoPorTelefones`
 * e `lojasAtivas` (agendador).
 */
import type {
  MetodoPagamento,
  StatusMensagem,
  TipoAlerta,
  TipoLoja,
  VendaParaCalculo,
} from '@pulso/shared';

export interface LojaWorker {
  id: string;
  nome: string;
  tipo: TipoLoja;
  metaMensalCentavos: number;
  /** `HH:MM` em America/Sao_Paulo. */
  horaFechamento: string;
  diasFechados: number[];
  ativo: boolean;
  /** Cadastro da loja (o Prisma sempre preenche; nos testes em memória é opcional). */
  criadoEm?: Date;
}

export interface ProfissionalWorker {
  id: string;
  nome: string;
  ativo: boolean;
}

export interface VendaRegistrada {
  id: string;
  valorCentavos: number;
  metodo: MetodoPagamento;
  descricao: string;
  registradaEm: Date;
}

export interface NovaVenda {
  lojaId: string;
  mensagemId: string;
  valorCentavos: number;
  metodo: MetodoPagamento;
  descricao: string;
  profissionalId: string | null;
  registradaEm: Date;
}

export interface NovaSaida {
  lojaId: string | null;
  waMessageId: string;
  /** E.164 do destinatário. */
  telefone: string;
  corpo: string;
  /** `text` ou `template`. */
  tipo: string;
}

export interface Repositorio {
  buscarMensagem(id: string): Promise<{ id: string; status: StatusMensagem } | null>;
  /** Fecha o processamento da mensagem recebida e associa a loja (se identificada). */
  concluirMensagem(id: string, status: StatusMensagem, lojaId: string | null): Promise<void>;
  /** Dono cujo telefone é um dos informados (variantes do mesmo número). */
  buscarDonoPorTelefones(
    telefones: string[],
  ): Promise<{ telefone: string; loja: LojaWorker } | null>;
  buscarLoja(lojaId: string): Promise<LojaWorker | null>;
  /** Telefone do dono da loja (destino dos jobs). */
  telefoneDono(lojaId: string): Promise<string | null>;
  profissionais(lojaId: string): Promise<ProfissionalWorker[]>;
  /** Vendas não excluídas em [inicio, fim). */
  vendasEntre(lojaId: string, inicio: Date, fim: Date): Promise<VendaParaCalculo[]>;
  /** Instante da venda mais antiga (não excluída) da loja. */
  primeiraVendaEm(lojaId: string): Promise<Date | null>;
  /**
   * Cria a venda da mensagem. Idempotente por `mensagemId`: se já existir,
   * devolve a existente com `nova: false`.
   */
  registrarVendaDaMensagem(v: NovaVenda): Promise<{ venda: VendaRegistrada; nova: boolean }>;
  /** Última venda não excluída registrada a partir de `desde`. */
  ultimaVendaDesde(lojaId: string, desde: Date): Promise<VendaRegistrada | null>;
  /** Exclusão lógica; `false` se a venda não existe nesta loja ou já estava excluída. */
  excluirVenda(lojaId: string, vendaId: string, agora: Date): Promise<boolean>;
  criarTokenPainel(lojaId: string, tokenHash: string, expiraEm: Date): Promise<void>;
  /**
   * Reserva o envio em `alertas_enviados` (único por loja, tipo e referência).
   * `false` se já foi reservado: não envie de novo.
   */
  reivindicarAlerta(
    lojaId: string,
    tipo: TipoAlerta,
    referencia: string,
    agora: Date,
  ): Promise<boolean>;
  /** Já existe linha em `alertas_enviados` (loja, tipo, referência)? */
  alertaRegistrado(lojaId: string, tipo: TipoAlerta, referencia: string): Promise<boolean>;
  /** Desfaz a reserva quando o envio falhou (o retry do job tenta de novo). */
  liberarAlerta(lojaId: string, tipo: TipoAlerta, referencia: string): Promise<void>;
  registrarSaida(s: NovaSaida): Promise<void>;
  /** Última mensagem recebida da loja (janela de 24 h da Meta). */
  ultimaEntradaEm(lojaId: string): Promise<Date | null>;
  lojasAtivas(): Promise<LojaWorker[]>;
}
