/**
 * Problemas encontrados na revisão (tarefa 07, docs/revisao-mvp.md), corrigidos na tarefa 08.
 *
 * R-02: roda sempre em memória e, com `DATABASE_URL_TESTE`, também no Postgres, num banco
 * próprio `<nome>_worker` (criado pelo `migrate deploy`) para não colidir com as suítes da API.
 */
import { execSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { PrismaClient } from '@prisma/client';
import { FILAS } from '@pulso/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { criarRepositorioPrisma } from '../dados/prisma.js';
import { logMudo } from '../log.js';
import { cenario, TELEFONE } from '../testes/cenario.js';
import { criarEnviadorSimulador } from '../whatsapp/enviador.js';
import { criarMensageiro } from '../whatsapp/mensageiro.js';
import { criarProcessadores } from './index.js';

// Terça, 03/11/2026, 10:00 em São Paulo.
const TERCA_10H = '2026-11-03T13:00:00Z';

// O timestamp da Meta tem resolução de segundos: duas mensagens mandadas no mesmo segundo
// geram vendas com o mesmo `registrada_em`. O desempate é a ordem de chegada (`sequencia`).
describe('revisão: desfazer com duas vendas no mesmo instante (R-02)', () => {
  it('exclui a última venda lançada, não a anterior', async () => {
    const c = cenario({ agora: TERCA_10H });
    await c.receber('corte 45 pix');
    await c.receber('barba 30 pix');
    await c.receber('desfazer');
    expect(c.ultima()).toBe('↩️ Desfeito: R$ 30,00 · PIX · Barba');
    expect(c.vendasAtivas().map((v) => v.descricao)).toEqual(['Corte']);
  });
});

function urlWorker(base: string): string {
  const u = new URL(base);
  u.pathname = `${u.pathname}_worker`;
  return u.toString();
}

const urlTeste = process.env.DATABASE_URL_TESTE ? urlWorker(process.env.DATABASE_URL_TESTE) : '';

describe.skipIf(!urlTeste)('revisão: desfazer no mesmo instante, Postgres (R-02)', () => {
  let prisma: PrismaClient;

  beforeAll(() => {
    execSync('pnpm exec prisma migrate deploy', {
      cwd: fileURLToPath(new URL('../../../api', import.meta.url)),
      env: { ...process.env, DATABASE_URL: urlTeste },
      stdio: 'ignore',
    });
    prisma = new PrismaClient({ datasourceUrl: urlTeste });
  }, 120_000); // migrate deploy pode passar de 10 s com as suítes em paralelo

  afterAll(async () => {
    await prisma?.$disconnect();
  });

  it('exclui a última venda lançada, não a anterior', async () => {
    await prisma.$executeRawUnsafe(
      'TRUNCATE alertas_enviados, tokens_painel, vendas, mensagens, profissionais, usuarios, lojas CASCADE',
    );
    const loja = await prisma.loja.create({
      data: { nome: 'Barbearia do Zé', tipo: 'servico', diasFechados: [0] },
    });
    await prisma.usuario.create({ data: { lojaId: loja.id, nome: 'Zé', telefone: TELEFONE } });

    const agora = () => new Date(TERCA_10H);
    const repo = criarRepositorioPrisma(prisma);
    const simulador = criarEnviadorSimulador(logMudo);
    const processadores = criarProcessadores({
      repo,
      mensageiro: criarMensageiro({ repo, enviador: simulador, agora, log: logMudo }),
      agora,
      webUrl: 'https://pulso.test',
      log: logMudo,
    });
    const receber = async (texto: string) => {
      const waMessageId = `wamid.${randomUUID()}`;
      const m = await prisma.mensagem.create({
        data: {
          direcao: 'entrada',
          waMessageId,
          telefone: TELEFONE,
          corpo: texto,
          tipo: 'text',
          status: 'recebida',
          criadoEm: agora(),
        },
      });
      await processadores[FILAS.mensagemRecebida]({
        data: {
          mensagemId: m.id,
          waMessageId,
          telefone: TELEFONE,
          tipo: 'text',
          corpo: texto,
          recebidaEm: agora().toISOString(),
        },
      });
    };

    // Várias vendas no mesmo segundo: com desempate por uuid, acertar todas seria sorte.
    const itens = ['corte 45 pix', 'barba 30 pix', 'sobrancelha 15 pix', 'pezinho 10 pix'];
    for (const t of itens) await receber(t);
    for (let i = 0; i < 3; i++) await receber('desfazer');

    const textos = simulador.enviados.map((e) =>
      e.conteudo.tipo === 'text' ? e.conteudo.texto : '',
    );
    expect(textos.slice(-3)).toEqual([
      '↩️ Desfeito: R$ 10,00 · PIX · Pezinho',
      '↩️ Desfeito: R$ 15,00 · PIX · Sobrancelha',
      '↩️ Desfeito: R$ 30,00 · PIX · Barba',
    ]);
    const ativas = await prisma.venda.findMany({
      where: { lojaId: loja.id, excluidaEm: null },
      select: { descricao: true },
    });
    expect(ativas.map((v) => v.descricao)).toEqual(['Corte']);
  });
});
