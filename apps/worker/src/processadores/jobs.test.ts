import { describe, expect, it } from 'vitest';
import { FILAS, type JobAlertaMovimento, type JobFechamentoDiario } from '@pulso/shared';
import { jobsDevidos, rodarAgendador, type FilaJobs } from '../agendador.js';
import { LOJA_ID, cenario, lojaPadrao } from '../testes/cenario.js';

/** Fila falsa com a mesma regra do BullMQ: jobId repetido é descartado. Roda os jobs na hora. */
function filaQueExecuta(c: ReturnType<typeof cenario>) {
  const vistos = new Set<string>();
  const fila: FilaJobs = {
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
  return { fila, vistos };
}

/** Avança o relógio falso de minuto em minuto rodando o agendador a cada passo. */
async function passarMinutos(c: ReturnType<typeof cenario>, fila: FilaJobs, minutos: number) {
  for (let i = 0; i < minutos; i++) {
    await rodarAgendador({ repo: c.repo, fila, agora: c.agora });
    c.relogio.atual = new Date(c.relogio.atual.getTime() + 60_000);
  }
}

function venda(iso: string, valorCentavos: number, extra: Record<string, unknown> = {}) {
  return {
    id: `v-${iso}-${valorCentavos}`,
    lojaId: LOJA_ID,
    valorCentavos,
    metodo: 'pix' as const,
    descricao: 'Corte',
    profissionalId: null,
    origem: 'painel' as const,
    mensagemId: null,
    registradaEm: new Date(iso),
    excluidaEm: null,
    ...extra,
  };
}

describe('agendador (função pura)', () => {
  const loja = lojaPadrao();
  it('fechamento só a partir de hora_fechamento, em dia aberto', () => {
    // Terça 03/11 19:59 e 20:00 em São Paulo.
    expect(jobsDevidos([loja], new Date('2026-11-03T22:59:00Z')).fechamentos).toEqual([]);
    expect(jobsDevidos([loja], new Date('2026-11-03T23:00:00Z')).fechamentos).toEqual([
      { lojaId: LOJA_ID, data: '2026-11-03' },
    ]);
    // Domingo 08/11 (fechado).
    expect(jobsDevidos([loja], new Date('2026-11-08T23:30:00Z')).fechamentos).toEqual([]);
    // Loja inativa.
    expect(
      jobsDevidos([{ ...loja, ativo: false }], new Date('2026-11-03T23:30:00Z')).fechamentos,
    ).toEqual([]);
  });

  it('alerta de movimento entre 15:00 e 15:59', () => {
    expect(jobsDevidos([loja], new Date('2026-11-03T17:59:00Z')).alertas).toEqual([]);
    expect(jobsDevidos([loja], new Date('2026-11-03T18:00:00Z')).alertas).toHaveLength(1);
    expect(jobsDevidos([loja], new Date('2026-11-03T18:59:00Z')).alertas).toHaveLength(1);
    expect(jobsDevidos([loja], new Date('2026-11-03T19:00:00Z')).alertas).toEqual([]);
  });
});

describe('fechamento diário (relógio falso)', () => {
  it('sai uma vez às 20h com os números do dia', async () => {
    const c = cenario({ agora: '2026-11-03T22:50:00Z', loja: { metaMensalCentavos: 100_000 } });
    c.repo.estado.profissionais[0]!.nome = 'Rafa';
    c.repo.estado.vendas.push(
      venda('2026-11-03T13:00:00Z', 7000, {
        descricao: 'Corte + barba',
        profissionalId: c.repo.estado.profissionais[0]!.id,
      }),
      venda('2026-11-03T14:00:00Z', 3000, { metodo: 'dinheiro' }),
      venda('2026-10-27T14:00:00Z', 8000), // terça passada
    );
    // O dono falou com o Pulso hoje: dentro da janela de 24 h, vai texto livre.
    c.repo.estado.mensagens.push({
      id: 'm1',
      lojaId: LOJA_ID,
      direcao: 'entrada',
      waMessageId: 'w1',
      telefone: '+5524981232947',
      corpo: 'x',
      tipo: 'text',
      status: 'processada',
      criadoEm: new Date('2026-11-03T13:00:00Z'),
    });
    const { fila } = filaQueExecuta(c);

    await passarMinutos(c, fila, 9); // até 19:59
    expect(c.textos()).toHaveLength(0);

    await passarMinutos(c, fila, 30); // 20:00 → 20:29
    expect(c.textos()).toHaveLength(1);
    const texto = c.ultima();
    expect(texto).toMatch(/^🌙 Fechamento de/);
    expect(texto).toContain('Faturamento: R$ 100,00 (+25%');
    expect(texto).toContain('2 atendimentos · ticket médio R$ 50,00');
    expect(texto).toContain('PIX 70% · Dinheiro 30%');
    expect(texto).toContain('Rafa: R$ 70,00 (1)');
    expect(texto).toContain('Meta do mês: 10%');
    expect(c.repo.estado.alertas).toEqual([
      expect.objectContaining({ tipo: 'fechamento_diario', referencia: '2026-11-03' }),
    ]);
  });

  it('o mesmo job rodando de novo (retry, outro worker) não duplica', async () => {
    const c = cenario({ agora: '2026-11-03T23:00:00Z' });
    c.repo.estado.vendas.push(venda('2026-11-03T13:00:00Z', 7000));
    const job = { data: { lojaId: LOJA_ID, data: '2026-11-03' } };
    await c.processadores[FILAS.fechamentoDiario](job);
    await c.processadores[FILAS.fechamentoDiario](job);
    expect(c.simulador.enviados).toHaveLength(1);
  });

  it('dia sem vendas: "Hoje não teve lançamento. Tudo certo?" (fora da janela, por template)', async () => {
    const c = cenario({ agora: '2026-11-03T23:00:00Z' });
    await c.processadores[FILAS.fechamentoDiario]({
      data: { lojaId: LOJA_ID, data: '2026-11-03' },
    });
    const enviado = c.simulador.enviados[0]!.conteudo;
    expect(enviado).toEqual({
      tipo: 'template',
      template: {
        nome: 'pulso_fechamento_diario',
        idioma: 'pt_BR',
        corpo: ['Fechamento de 03/11', 'Hoje não teve lançamento. Tudo certo?'],
      },
    });
    const saida = c.repo.estado.mensagens.find((m) => m.direcao === 'saida')!;
    expect(saida.tipo).toBe('template');
    expect(saida.corpo).toBe(
      '🌙 Fechamento de 03/11\nHoje não teve lançamento. Tudo certo?\n\nResponda "painel" para ver os detalhes.',
    );
  });

  it('não sai em dia fechado', async () => {
    // Domingo 08/11, 20h.
    const c = cenario({ agora: '2026-11-08T22:55:00Z' });
    c.repo.estado.vendas.push(venda('2026-11-08T13:00:00Z', 7000));
    const { fila } = filaQueExecuta(c);
    await passarMinutos(c, fila, 60);
    expect(c.simulador.enviados).toHaveLength(0);
    // Mesmo enfileirado à mão, o processador confere o dia.
    await c.processadores[FILAS.fechamentoDiario]({
      data: { lojaId: LOJA_ID, data: '2026-11-08' },
    });
    expect(c.simulador.enviados).toHaveLength(0);
  });

  it('envio que falha libera a reserva para o retry', async () => {
    let falhar = true;
    const c = cenario({
      agora: '2026-11-03T23:00:00Z',
      enviador: {
        async enviar() {
          if (falhar) throw new Error('fora do ar');
          return { waMessageId: 'ok' };
        },
      },
    });
    const job = { data: { lojaId: LOJA_ID, data: '2026-11-03' } };
    await expect(c.processadores[FILAS.fechamentoDiario](job)).rejects.toThrow();
    expect(c.repo.estado.alertas).toHaveLength(0);
    falhar = false;
    await c.processadores[FILAS.fechamentoDiario](job);
    expect(c.repo.estado.alertas).toHaveLength(1);
  });
});

describe('alerta de movimento (relógio falso)', () => {
  /** Vendas de R$ 100 às 10h nas terças anteriores (semanas 1..n). */
  function historico(semanas: number) {
    return Array.from({ length: semanas }, (_, i) => {
      const dia = new Date(Date.UTC(2026, 10, 3 - 7 * (i + 1), 13));
      return venda(dia.toISOString(), 10_000);
    });
  }

  it('alerta uma vez às 15h com 4 semanas de histórico e movimento < 70%', async () => {
    const c = cenario({ agora: '2026-11-03T17:55:00Z' });
    c.repo.estado.vendas.push(...historico(4), venda('2026-11-03T13:00:00Z', 5_000));
    const { fila } = filaQueExecuta(c);
    await passarMinutos(c, fila, 5);
    expect(c.simulador.enviados).toHaveLength(0); // antes das 15h
    await passarMinutos(c, fila, 70); // 15:00 → 16:09
    expect(c.simulador.enviados).toHaveLength(1);
    const enviado = c.simulador.enviados[0]!.conteudo;
    expect(enviado.tipo).toBe('template'); // dono não falou nas últimas 24 h
    expect(enviado.tipo === 'template' && enviado.template).toEqual({
      nome: 'pulso_alerta',
      idioma: 'pt_BR',
      corpo: [
        'Poucos atendimentos hoje',
        'Até agora: R$ 50,00, 50% do normal para este horário (média R$ 100,00).',
      ],
    });
    // Rodar o job de novo não reenvia.
    await c.processadores[FILAS.alertaMovimento]({ data: { lojaId: LOJA_ID, data: '2026-11-03' } });
    expect(c.simulador.enviados).toHaveLength(1);
  });

  it('não alerta com menos de 4 semanas de histórico', async () => {
    const c = cenario({ agora: '2026-11-03T18:00:00Z' });
    c.repo.estado.vendas.push(...historico(3));
    await c.processadores[FILAS.alertaMovimento]({ data: { lojaId: LOJA_ID, data: '2026-11-03' } });
    expect(c.simulador.enviados).toHaveLength(0);
  });

  it('não alerta com movimento normal', async () => {
    const c = cenario({ agora: '2026-11-03T18:00:00Z' });
    c.repo.estado.vendas.push(...historico(4), venda('2026-11-03T13:00:00Z', 8_000));
    await c.processadores[FILAS.alertaMovimento]({ data: { lojaId: LOJA_ID, data: '2026-11-03' } });
    expect(c.simulador.enviados).toHaveLength(0);
  });

  it('vendas depois das 15h não contam', async () => {
    const c = cenario({ agora: '2026-11-03T18:30:00Z' });
    c.repo.estado.vendas.push(...historico(4), venda('2026-11-03T18:10:00Z', 50_000));
    await c.processadores[FILAS.alertaMovimento]({ data: { lojaId: LOJA_ID, data: '2026-11-03' } });
    expect(c.simulador.enviados).toHaveLength(1);
  });
});
