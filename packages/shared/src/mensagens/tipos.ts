import type { DataLocal, MetodoPagamento, TipoLoja } from '../tipos.js';
import type { MotivoErroParser } from '../parser/tipos.js';

/** Totais de um item/profissional nos textos. */
export interface ItemTexto {
  nome: string;
  totalCentavos: number;
  quantidade: number;
}

/** Resposta a uma venda lançada: `✅ Lançado! R$ 70,00 · PIX · Corte + barba` + linha do dia. */
export interface MensagemLancado {
  tipo: 'lancado';
  tipoLoja: TipoLoja;
  valorCentavos: number;
  metodo: MetodoPagamento;
  metodoAssumido: boolean;
  descricao: string;
  profissional: string | null;
  hoje: { totalCentavos: number; quantidade: number };
}

/** Comando `hoje`. Comparação: mesmo dia da semana anterior até a mesma hora. */
export interface MensagemHoje {
  tipo: 'hoje';
  tipoLoja: TipoLoja;
  totalCentavos: number;
  quantidade: number;
  ticketMedioCentavos: number;
  anteriorTotalCentavos: number;
  variacaoPct: number | null;
}

/** Comando `semana`: últimos 7 dias vs. 7 anteriores. */
export interface MensagemSemana {
  tipo: 'semana';
  tipoLoja: TipoLoja;
  totalCentavos: number;
  quantidade: number;
  anteriorTotalCentavos: number;
  variacaoPct: number | null;
  melhorDia: { data: DataLocal; totalCentavos: number } | null;
  /** Até 3 itens. */
  topItens: ItemTexto[];
}

/** Comando `meta`. */
export interface MensagemMeta {
  tipo: 'meta';
  metaMensalCentavos: number;
  realizadoCentavos: number;
  percentual: number | null;
  faltaPorDiaCentavos: number | null;
  diasAbertosRestantes: number;
}

/** Job de fechamento diário (dia com vendas). */
export interface MensagemFechamento {
  tipo: 'fechamento';
  tipoLoja: TipoLoja;
  data: DataLocal;
  totalCentavos: number;
  /** vs. mesmo dia da semana passada. */
  variacaoPct: number | null;
  quantidade: number;
  ticketMedioCentavos: number;
  metodos: { metodo: MetodoPagamento; percentual: number }[];
  maisVendido: string | null;
  /** Vazio quando a loja não usa profissionais. */
  profissionais: ItemTexto[];
  percentualMeta: number | null;
}

/** Fechamento de dia sem vendas: "Hoje não teve lançamento. Tudo certo?" */
export interface MensagemSemLancamento {
  tipo: 'sem_lancamento';
}

/** Alerta de movimento abaixo do normal (até 15h). */
export interface MensagemAlertaMovimento {
  tipo: 'alerta_movimento';
  tipoLoja: TipoLoja;
  totalCentavos: number;
  mediaCentavos: number;
  /** total ÷ média × 100. */
  percentualDaMedia: number;
}

/** Meta do mês atingida. */
export interface MensagemMetaAtingida {
  tipo: 'meta_atingida';
  metaMensalCentavos: number;
  realizadoCentavos: number;
}

/** Comando `painel`: link `https://<web>/p/<token>` válido por 24 h. */
export interface MensagemPainel {
  tipo: 'painel';
  url: string;
  expiraEm: Date;
}

/** Comando `desfazer` bem-sucedido. */
export interface MensagemDesfeito {
  tipo: 'desfeito';
  valorCentavos: number;
  metodo: MetodoPagamento;
  descricao: string;
}

/** `desfazer` sem venda nos últimos 10 minutos. */
export interface MensagemNadaParaDesfazer {
  tipo: 'nada_para_desfazer';
}

/** Valor ausente/inválido: pede para repetir com exemplo. */
export interface MensagemErro {
  tipo: 'erro';
  tipoLoja: TipoLoja;
  motivo: MotivoErroParser;
}

/** Comando `ajuda` (e mensagens não entendidas). */
export interface MensagemAjuda {
  tipo: 'ajuda';
  tipoLoja: TipoLoja;
}

/** Telefone que não pertence a nenhuma loja. */
export interface MensagemNaoCadastrado {
  tipo: 'nao_cadastrado';
}

export type EntradaMensagem =
  | MensagemLancado
  | MensagemHoje
  | MensagemSemana
  | MensagemMeta
  | MensagemFechamento
  | MensagemSemLancamento
  | MensagemAlertaMovimento
  | MensagemMetaAtingida
  | MensagemPainel
  | MensagemDesfeito
  | MensagemNadaParaDesfazer
  | MensagemErro
  | MensagemAjuda
  | MensagemNaoCadastrado;

export type TipoMensagemTexto = EntradaMensagem['tipo'];
