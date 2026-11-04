/** R-06: dia aberto que terminou sem fechamento registrado gera log `error`, uma vez por loja/dia. */
import { describe, expect, it } from 'vitest';
import { FILAS, type JobAlertaMovimento, type JobFechamentoDiario } from '@pulso/shared';
import { rodarAgendador, verificarFechamentosPerdidos, type FilaJobs } from './agendador.js';
import type { Log } from './log.js';
import { LOJA_ID, TELEFONE, cenario } from './testes/cenario.js';

function logQueGuarda() {
  const erros: { dados: Record<string, unknown>; mensagem: string }[] = [];
  const log: Log = {
    info() {},
    warn() {},
    error(dados, mensagem) {
      erros.push({ dados, mensagem });
    },
  };
  return { log, erros };
}

function filaQueExecuta(c: ReturnType<typeof cenario>): FilaJobs {
  const vistos = new Set<string>();
  return {
    async adicionar(nome, dados, jobId) {
      if (vistos.has(jobId)) return;
      vistos.add(jobId);
      if (nome === FILAS.fechamentoDiario) {
        await c.processadores[FILAS.fechamentoDiario]({ data: dados as JobFechamentoDiario });
      } else {
        await c.processadores[FILAS.alertaMovimento]({ data: dados as JobAlertaMovimento });
      }
    },
  };
}

/** Avança o relógio falso de minuto em minuto, rodando agendador e verificação a cada passo. */
async function passarMinutos(
  c: ReturnType<typeof cenario>,
  deps: { fila?: FilaJobs; log: Log; verificados: Set<string> },
  minutos: number,
) {
  for (let i = 0; i < minutos; i++) {
    if (deps.fila) await rodarAgendador({ repo: c.repo, fila: deps.fila, agora: c.agora });
    await verificarFechamentosPerdidos({ repo: c.repo, agora: c.agora, ...deps });
    c.relogio.atual = new Date(c.relogio.atual.getTime() + 60_000);
  }
}

// Horários em São Paulo (UTC−3). Loja fecha às 20:00 e não abre no domingo.
const TERCA_23H50 = '2026-11-04T02:50:00Z';
const QUARTA_0H = '2026-11-04T03:00:00Z';

describe('fechamento perdido (R-06)', () => {
  it('worker fora no horário: um log error por loja/dia, sem telefone', async () => {
    // Loja cadastrada na terça 10:00 (segunda não conta).
    const c = cenario({ agora: TERCA_23H50, loja: { criadoEm: new Date('2026-11-03T13:00:00Z') } });
    const { log, erros } = logQueGuarda();
    const verificados = new Set<string>();

    // Terça 23:50 → quarta 01:00, agendador sem fila (o fechamento de terça nunca saiu).
    await passarMinutos(c, { log, verificados }, 70);

    expect(erros).toHaveLength(1);
    expect(erros[0]!.dados).toEqual({
      lojaId: LOJA_ID,
      data: '2026-11-03',
      tipo: 'fechamento_diario',
    });
    expect(JSON.stringify(erros)).not.toContain(TELEFONE.slice(-8));
    expect(c.textos()).toEqual([]); // não reenvia o fechamento atrasado
  });

  it('o dia em curso não é avisado antes da meia-noite', async () => {
    // Loja cadastrada na terça 10:00: segunda não conta; terça só é olhada depois de 00:00.
    const c = cenario({ agora: TERCA_23H50, loja: { criadoEm: new Date('2026-11-03T13:00:00Z') } });
    const { log, erros } = logQueGuarda();
    await passarMinutos(c, { log, verificados: new Set() }, 10); // até 23:59
    expect(erros).toEqual([]);
  });

  it('fechamento enviado no horário: nenhum aviso', async () => {
    const c = cenario({ agora: '2026-11-03T22:59:00Z' }); // terça 19:59
    const { log, erros } = logQueGuarda();
    const verificados = new Set<string>();
    await c.receber('corte 45 pix');
    // Terça 19:59 → quarta 00:10 com o agendador rodando.
    await passarMinutos(c, { fila: filaQueExecuta(c), log, verificados }, 4 * 60 + 11);
    expect(c.textos().some((t) => t.includes('Fechamento'))).toBe(true);
    expect(erros.filter((e) => e.dados.data === '2026-11-03')).toEqual([]);
  });

  it('dia fechado (domingo) não gera aviso', async () => {
    const c = cenario({ agora: '2026-11-09T03:00:00Z' }); // segunda 00:00
    const { log, erros } = logQueGuarda();
    await passarMinutos(c, { log, verificados: new Set() }, 30);
    expect(erros).toEqual([]);
  });

  it('cada dia perdido é avisado no dia seguinte, uma vez', async () => {
    const c = cenario({ agora: QUARTA_0H });
    const { log, erros } = logQueGuarda();
    const verificados = new Set<string>();
    await passarMinutos(c, { log, verificados }, 5); // quarta 00:00–00:04: terça perdida
    c.relogio.atual = new Date('2026-11-05T03:00:00Z'); // quinta 00:00
    await passarMinutos(c, { log, verificados }, 5); // quarta perdida
    expect(erros.map((e) => e.dados.data)).toEqual(['2026-11-03', '2026-11-04']);
    expect(verificados.size).toBe(1); // só o dia atual fica guardado
  });

  it('loja cadastrada depois do horário de fechamento de ontem não é avisada', async () => {
    const c = cenario({
      agora: QUARTA_0H,
      loja: { criadoEm: new Date('2026-11-03T23:30:00Z') }, // terça 20:30
    });
    const { log, erros } = logQueGuarda();
    await passarMinutos(c, { log, verificados: new Set() }, 5);
    expect(erros).toEqual([]);
  });
});
