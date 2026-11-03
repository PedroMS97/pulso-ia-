/**
 * Tipos de domínio do Pulso. Espelham os enums do `apps/api/prisma/schema.prisma`.
 * Dinheiro sempre em centavos (inteiro). Datas como `Date` dentro do código e
 * como string ISO 8601 com offset nos contratos HTTP e nos jobs.
 */
import { z } from 'zod';

export const FUSO_HORARIO = 'America/Sao_Paulo' as const;

/** Limite de valor por venda (R$ 100.000,00), em centavos. */
export const VALOR_MAXIMO_CENTAVOS = 10_000_000;

/** Janela em que `desfazer` ainda pode excluir a última venda. */
export const JANELA_DESFAZER_MS = 10 * 60 * 1000;

/** Validade do link do painel e da sessão criada a partir dele. */
export const VALIDADE_PAINEL_MS = 24 * 60 * 60 * 1000;

export const tipoLojaSchema = z.enum(['comercio', 'servico']);
export type TipoLoja = z.infer<typeof tipoLojaSchema>;

export const papelUsuarioSchema = z.enum(['dono']);
export type PapelUsuario = z.infer<typeof papelUsuarioSchema>;

export const metodoPagamentoSchema = z.enum(['pix', 'cartao', 'dinheiro']);
export type MetodoPagamento = z.infer<typeof metodoPagamentoSchema>;

export const origemVendaSchema = z.enum(['whatsapp', 'painel']);
export type OrigemVenda = z.infer<typeof origemVendaSchema>;

export const direcaoMensagemSchema = z.enum(['entrada', 'saida']);
export type DirecaoMensagem = z.infer<typeof direcaoMensagemSchema>;

export const statusMensagemSchema = z.enum([
  // entrada
  'recebida',
  'processada',
  'ignorada',
  'erro',
  // saída
  'enviada',
  'entregue',
  'lida',
  'falhou',
]);
export type StatusMensagem = z.infer<typeof statusMensagemSchema>;

export const tipoAlertaSchema = z.enum(['fechamento_diario', 'alerta_movimento', 'meta_atingida']);
export type TipoAlerta = z.infer<typeof tipoAlertaSchema>;

/** Período dos filtros do painel. */
export const periodoSchema = z.enum(['hoje', '7d', 'mes']);
export type Periodo = z.infer<typeof periodoSchema>;

/** Dias da semana: 0 = domingo … 6 = sábado. */
export const diaSemanaSchema = z.number().int().min(0).max(6);

/** Telefone em E.164 (ex.: +5511999998888). */
export const telefoneE164Schema = z
  .string()
  .regex(/^\+[1-9]\d{7,14}$/, 'telefone deve estar em E.164');

/** Hora local `HH:MM` (24 h). */
export const horaLocalSchema = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'hora deve ser HH:MM');

/** Data local `YYYY-MM-DD` no fuso America/Sao_Paulo. */
export const dataLocalSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'data deve ser YYYY-MM-DD');
export type DataLocal = string;

export const valorCentavosSchema = z.number().int().nonnegative();

export interface Loja {
  id: string;
  nome: string;
  tipo: TipoLoja;
  metaMensalCentavos: number;
  /** `HH:MM`, padrão `20:00`. */
  horaFechamento: string;
  /** 0 = domingo. */
  diasFechados: number[];
  ativo: boolean;
  criadoEm: Date;
}

export interface Profissional {
  id: string;
  lojaId: string;
  nome: string;
  /** 0–100 */
  comissaoPct: number;
  ativo: boolean;
}

export interface Venda {
  id: string;
  lojaId: string;
  valorCentavos: number;
  metodo: MetodoPagamento;
  descricao: string;
  profissionalId: string | null;
  origem: OrigemVenda;
  mensagemId: string | null;
  registradaEm: Date;
  excluidaEm: Date | null;
}

/** Subconjunto de `Venda` que as funções de `calculos` precisam. */
export type VendaParaCalculo = Pick<
  Venda,
  'valorCentavos' | 'metodo' | 'descricao' | 'profissionalId' | 'registradaEm' | 'excluidaEm'
>;

/** Erro lançado pelos stubs até a tarefa responsável implementar. */
export class NaoImplementado extends Error {
  constructor(funcao: string) {
    super(`${funcao}: não implementado`);
    this.name = 'NaoImplementado';
  }
}
