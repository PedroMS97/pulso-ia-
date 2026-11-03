/**
 * Agendador: a cada minuto olha todas as lojas ativas e enfileira o que já venceu hoje.
 * - Fechamento: a partir de `hora_fechamento`, em dia aberto (se o worker estava fora no
 *   horário, sai assim que voltar, até 23:59 do mesmo dia).
 * - Alerta de movimento: entre 15:00 e 15:59, em dia aberto.
 *
 * Duplicados são barrados em duas camadas: jobId determinístico no BullMQ e a reserva em
 * `alertas_enviados` feita pelo processador. Rodar o agendador em mais de um worker é seguro.
 */
import {
  FILAS,
  HORA_ALERTA_MOVIMENTO,
  dataLocal,
  diaFechado,
  idJobAlertaMovimento,
  idJobFechamentoDiario,
  partesLocais,
  type JobAlertaMovimento,
  type JobFechamentoDiario,
} from '@pulso/shared';
import type { LojaWorker, Repositorio } from './dados/tipos.js';
import { descreverErro, type Log } from './log.js';

function minutosDoDia(hhmm: string): number {
  const [h = 0, m = 0] = hhmm.split(':').map(Number);
  return h * 60 + m;
}

/** Jobs que deveriam existir em `agora` (função pura). */
export function jobsDevidos(
  lojas: LojaWorker[],
  agora: Date,
): { fechamentos: JobFechamentoDiario[]; alertas: JobAlertaMovimento[] } {
  const data = dataLocal(agora);
  const p = partesLocais(agora);
  const minutos = p.hora * 60 + p.minuto;
  const alerta = minutosDoDia(HORA_ALERTA_MOVIMENTO);
  const fechamentos: JobFechamentoDiario[] = [];
  const alertas: JobAlertaMovimento[] = [];
  for (const loja of lojas) {
    if (!loja.ativo || diaFechado(agora, loja.diasFechados)) continue;
    if (minutos >= minutosDoDia(loja.horaFechamento)) fechamentos.push({ lojaId: loja.id, data });
    if (minutos >= alerta && minutos < alerta + 60) alertas.push({ lojaId: loja.id, data });
  }
  return { fechamentos, alertas };
}

export interface FilaJobs {
  adicionar(
    fila: typeof FILAS.fechamentoDiario | typeof FILAS.alertaMovimento,
    dados: JobFechamentoDiario | JobAlertaMovimento,
    jobId: string,
  ): Promise<void>;
}

/** Uma rodada do agendador. */
export async function rodarAgendador(deps: {
  repo: Repositorio;
  fila: FilaJobs;
  agora: () => Date;
}): Promise<{ fechamentos: number; alertas: number }> {
  const { fechamentos, alertas } = jobsDevidos(await deps.repo.lojasAtivas(), deps.agora());
  for (const j of fechamentos) {
    await deps.fila.adicionar(FILAS.fechamentoDiario, j, idJobFechamentoDiario(j.lojaId, j.data));
  }
  for (const j of alertas) {
    await deps.fila.adicionar(FILAS.alertaMovimento, j, idJobAlertaMovimento(j.lojaId, j.data));
  }
  return { fechamentos: fechamentos.length, alertas: alertas.length };
}

/** Roda já e a cada `intervaloMs`. Devolve a função que para. */
export function iniciarAgendador(deps: {
  repo: Repositorio;
  fila: FilaJobs;
  agora: () => Date;
  log: Log;
  intervaloMs: number;
}): () => void {
  let rodando = false;
  const rodada = async () => {
    if (rodando) return;
    rodando = true;
    try {
      await rodarAgendador(deps);
    } catch (e) {
      deps.log.error({ erro: descreverErro(e) }, 'agendador falhou');
    } finally {
      rodando = false;
    }
  };
  void rodada();
  const timer = setInterval(() => void rodada(), deps.intervaloMs);
  return () => clearInterval(timer);
}
