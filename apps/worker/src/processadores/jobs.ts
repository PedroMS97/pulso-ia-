/**
 * Jobs agendados (seção 7): fechamento diário e alerta de movimento.
 * Cada envio reserva antes uma linha em `alertas_enviados` (única por loja, tipo e data),
 * então o mesmo job rodando duas vezes — retry, dois workers, reagendamento — envia uma vez só.
 * Se o envio falhar, a reserva é desfeita e o job relança para o BullMQ tentar de novo.
 */
import {
  HORA_ALERTA_MOVIMENTO,
  avaliarMovimento,
  calcularTotais,
  diaFechado,
  instanteLocal,
  jobAlertaMovimentoSchema,
  jobFechamentoDiarioSchema,
  progressoMeta,
  ranking,
  somarCentavos,
  totaisPorMetodo,
  variacaoPct,
  SEMANAS_HISTORICO_ALERTA,
  type DataLocal,
  type EntradaMensagem,
  type TipoAlerta,
} from '@pulso/shared';
import type { LojaWorker } from '../dados/tipos.js';
import type { Contexto } from './contexto.js';

function partesData(data: DataLocal): [number, number, number] {
  const [a, m, d] = data.split('-').map(Number) as [number, number, number];
  return [a, m, d];
}

/** Início e fim do dia local `data` deslocado `dias` dias. */
function diaLocal(data: DataLocal, dias = 0): { inicio: Date; fim: Date } {
  const [a, m, d] = partesData(data);
  return { inicio: instanteLocal(a, m, d + dias), fim: instanteLocal(a, m, d + dias + 1) };
}

async function lojaAbertaNoDia(ctx: Contexto, lojaId: string, data: DataLocal) {
  const loja = await ctx.repo.buscarLoja(lojaId);
  if (!loja || !loja.ativo) return null;
  if (diaFechado(diaLocal(data).inicio, loja.diasFechados)) return null;
  return loja;
}

/** Reserva, envia e, se o envio falhar, libera a reserva. `false` se já tinha sido enviado. */
async function enviarUmaVez(
  ctx: Contexto,
  loja: LojaWorker,
  tipo: TipoAlerta,
  data: DataLocal,
  montar: () => Promise<EntradaMensagem>,
): Promise<boolean> {
  const telefone = await ctx.repo.telefoneDono(loja.id);
  if (!telefone) {
    ctx.log.warn({ lojaId: loja.id, tipo }, 'loja sem dono com telefone; envio ignorado');
    return false;
  }
  if (!(await ctx.repo.reivindicarAlerta(loja.id, tipo, data, ctx.agora()))) return false;
  try {
    const entrada = await montar();
    const via = await ctx.mensageiro.notificar({ lojaId: loja.id, telefone }, entrada, { data });
    ctx.log.info({ lojaId: loja.id, tipo, data, via }, 'job enviado');
    return true;
  } catch (e) {
    await ctx.repo.liberarAlerta(loja.id, tipo, data);
    throw e;
  }
}

/** Fechamento do dia `data` (dia aberto). Sem vendas: "Hoje não teve lançamento. Tudo certo?" */
export async function processarFechamentoDiario(ctx: Contexto, dados: unknown): Promise<boolean> {
  const { lojaId, data } = jobFechamentoDiarioSchema.parse(dados);
  const loja = await lojaAbertaNoDia(ctx, lojaId, data);
  if (!loja) return false;

  return enviarUmaVez(ctx, loja, 'fechamento_diario', data, async () => {
    const dia = diaLocal(data);
    const vendas = await ctx.repo.vendasEntre(loja.id, dia.inicio, dia.fim);
    if (!vendas.length) return { tipo: 'sem_lancamento' };

    const semanaPassada = diaLocal(data, -7);
    const anterior = somarCentavos(
      await ctx.repo.vendasEntre(loja.id, semanaPassada.inicio, semanaPassada.fim),
    );
    const t = calcularTotais(vendas);
    const [a, m] = partesData(data);
    const mes = await ctx.repo.vendasEntre(loja.id, instanteLocal(a, m, 1), dia.fim);
    // Meta vista no fim do dia fechado (ou agora, se o job rodou no mesmo dia).
    const momento = new Date(Math.min(ctx.agora().getTime(), dia.fim.getTime() - 1));
    const meta = progressoMeta(
      { metaMensalCentavos: loja.metaMensalCentavos, diasFechados: loja.diasFechados },
      somarCentavos(mes),
      momento,
    );
    const nomes = new Map((await ctx.repo.profissionais(loja.id)).map((p) => [p.id, p.nome]));

    return {
      tipo: 'fechamento',
      tipoLoja: loja.tipo,
      data,
      totalCentavos: t.totalCentavos,
      variacaoPct: variacaoPct(t.totalCentavos, anterior),
      quantidade: t.quantidade,
      ticketMedioCentavos: t.ticketMedioCentavos,
      metodos: totaisPorMetodo(vendas)
        .filter((x) => x.totalCentavos > 0)
        .map(({ metodo, percentual }) => ({ metodo, percentual })),
      maisVendido: ranking(vendas, 'item', 1)[0]?.nome ?? null,
      profissionais: ranking(vendas, 'profissional', 10).map((p) => ({
        nome: nomes.get(p.chave) ?? 'Profissional removido',
        totalCentavos: p.totalCentavos,
        quantidade: p.quantidade,
      })),
      percentualMeta: meta.percentual,
    };
  });
}

/**
 * Alerta das 15h: faturamento até 15h < 70% da média das últimas 4 semanas no mesmo dia
 * da semana até 15h (`avaliarMovimento`). Uma semana só conta como histórico se a loja já
 * tinha alguma venda antes das 15h daquele dia; com menos de 4 semanas, não alerta.
 */
export async function processarAlertaMovimento(ctx: Contexto, dados: unknown): Promise<boolean> {
  const { lojaId, data } = jobAlertaMovimentoSchema.parse(dados);
  const loja = await lojaAbertaNoDia(ctx, lojaId, data);
  if (!loja) return false;

  const [a, m, d] = partesData(data);
  const [hora, minuto] = HORA_ALERTA_MOVIMENTO.split(':').map(Number) as [number, number];
  const corte = (dias: number) => instanteLocal(a, m, d + dias, hora, minuto);
  if (ctx.agora().getTime() < corte(0).getTime()) return false; // cedo demais

  const totalHoje = somarCentavos(
    await ctx.repo.vendasEntre(loja.id, diaLocal(data).inicio, corte(0)),
  );
  const primeira = await ctx.repo.primeiraVendaEm(loja.id);
  const historico: number[] = [];
  for (let semana = 1; semana <= SEMANAS_HISTORICO_ALERTA; semana++) {
    const fim = corte(-7 * semana);
    if (!primeira || primeira.getTime() >= fim.getTime()) break;
    const inicio = diaLocal(data, -7 * semana).inicio;
    historico.push(somarCentavos(await ctx.repo.vendasEntre(loja.id, inicio, fim)));
  }

  const avaliacao = avaliarMovimento(totalHoje, historico);
  if (
    !avaliacao.deveAlertar ||
    avaliacao.mediaCentavos === null ||
    avaliacao.percentualDaMedia === null
  ) {
    return false;
  }
  const { mediaCentavos, percentualDaMedia } = avaliacao;
  return enviarUmaVez(ctx, loja, 'alerta_movimento', data, async () => ({
    tipo: 'alerta_movimento',
    tipoLoja: loja.tipo,
    totalCentavos: totalHoje,
    mediaCentavos,
    percentualDaMedia,
  }));
}
