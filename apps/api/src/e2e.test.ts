/**
 * Teste de ponta a ponta (tarefa 07): API + worker ligados no mesmo processo, no modo simulador.
 *
 *   POST /admin/lojas → 5 vendas por POST /dev/mensagem → "hoje", "semana", "meta", "painel"
 *   → abre o link (POST /painel/sessao) → GET /painel/* → os números batem com as mensagens.
 *
 * O caminho é o de produção: rota /dev/mensagem → receberMensagem (gravação idempotente) →
 * fila → processador do worker (parser, cálculos, mensageiro, enviador simulador) → banco →
 * rotas do painel. Só a fila BullMQ é trocada por uma chamada direta ao processador.
 *
 * Roda sempre com dados em memória (API e worker compartilhando os mesmos arrays) e, quando
 * `DATABASE_URL_TESTE` está definido, também com Postgres real (aplica as migrações e limpa as
 * tabelas) num banco `<nome>_e2e` criado pelo `migrate deploy`.
 * Ex.: DATABASE_URL_TESTE=postgresql://pulso:pulso@localhost:5432/pulso_teste → pulso_teste_e2e
 */
import { execSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { PrismaClient } from '@prisma/client';
import type { FastifyInstance } from 'fastify';
import {
  FILAS,
  type MetodosResposta,
  type RankingResposta,
  type ResumoResposta,
  type SerieResposta,
  type VendasResposta,
} from '@pulso/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
// Worker importado pelo código-fonte (o teste é a única peça que conhece os dois apps).
import { criarRepositorioMemoria } from '../../worker/src/dados/memoria.js';
import { criarRepositorioPrisma } from '../../worker/src/dados/prisma.js';
import type { Repositorio } from '../../worker/src/dados/tipos.js';
import { logMudo } from '../../worker/src/log.js';
import { criarProcessadores } from '../../worker/src/processadores/index.js';
import { criarEnviadorSimulador } from '../../worker/src/whatsapp/enviador.js';
import { criarMensageiro } from '../../worker/src/whatsapp/mensageiro.js';
import { criarApp } from './app.js';
import { criarDadosAdminPrisma, type DadosAdmin } from './rotas/admin/dados.js';
import { criarDadosPainelPrisma, type DadosPainel } from './rotas/painel/dados.js';
import { criarDadosMemoria } from './rotas/painel/memoria.js';
import { criarDadosWebhookPrisma, type DadosWebhook } from './rotas/webhooks/dados.js';
import type { FilaMensagens } from './rotas/webhooks/fila.js';
import { NOME_COOKIE_SESSAO } from './sessao/index.js';

const sp = (iso: string) => new Date(`${iso}-03:00`);
const SEGREDO = 'segredo-de-teste-e2e-com-mais-de-32-caracteres';
const CHAVE_ADMIN = 'chave-admin-e2e';
const TELEFONE = '+5511987650001'; // fictício
const WEB_URL = 'https://pulso.test';

interface Ambiente {
  dadosPainel: DadosPainel & DadosAdmin;
  dadosWebhook: DadosWebhook;
  repo: Repositorio;
  /** Memória: copia o cadastro feito pela API para o estado do worker. Prisma: nada. */
  aposCadastro(lojaId: string): Promise<void>;
  limpar(): Promise<void>;
  fechar(): Promise<void>;
}

/** API e worker em memória sobre os mesmos arrays de vendas, tokens e mensagens. */
function ambienteMemoria(): Ambiente {
  const api = criarDadosMemoria();
  const repo = criarRepositorioMemoria({ vendas: api.vendas as never, tokens: api.tokens });
  const { estado } = repo;
  const dadosWebhook: DadosWebhook = {
    async registrarEntrada(m) {
      const existente = estado.mensagens.find((x) => x.waMessageId === m.waMessageId);
      if (existente) return { id: existente.id, status: existente.status, nova: false };
      const linha = {
        id: randomUUID(),
        lojaId: null,
        direcao: 'entrada' as const,
        waMessageId: m.waMessageId,
        telefone: m.telefone,
        corpo: m.corpo,
        tipo: m.tipo,
        status: 'recebida' as const,
        criadoEm: m.recebidaEm,
      };
      estado.mensagens.push(linha);
      return { id: linha.id, status: linha.status, nova: true };
    },
    async atualizarStatusSaida() {},
    async conversa(telefone, limite) {
      return estado.mensagens.filter((m) => m.telefone === telefone).slice(-limite);
    },
  };
  return {
    dadosPainel: api,
    dadosWebhook,
    repo,
    async aposCadastro(lojaId) {
      const loja = api.lojas.get(lojaId)!;
      estado.lojas.push({ ...loja, diasFechados: [...loja.diasFechados] });
      for (const [telefone] of api.telefones) estado.usuarios.push({ lojaId, telefone });
      for (const p of api.profissionaisPorId.values()) {
        if (p.lojaId === lojaId) estado.profissionais.push({ ...p, ativo: true });
      }
    },
    async limpar() {},
    async fechar() {},
  };
}

function ambientePrisma(url: string): Ambiente {
  const prisma = new PrismaClient({ datasourceUrl: url });
  return {
    dadosPainel: { ...criarDadosPainelPrisma(prisma), ...criarDadosAdminPrisma(prisma) },
    dadosWebhook: criarDadosWebhookPrisma(prisma),
    // O worker tem a própria cópia de @prisma/client; o cliente gerado é o mesmo schema.
    repo: criarRepositorioPrisma(prisma as never),
    async aposCadastro() {},
    async limpar() {
      await prisma.$executeRawUnsafe(
        'TRUNCATE alertas_enviados, tokens_painel, vendas, mensagens, profissionais, usuarios, lojas CASCADE',
      );
    },
    async fechar() {
      await prisma.$disconnect();
    },
  };
}

/** "R$ 1.405,00" → 140500 (texto das mensagens → centavos). */
function centavos(texto: string): number {
  const m = /R\$ ([\d.]+),(\d{2})/.exec(texto);
  if (!m) throw new Error(`sem valor em: ${texto}`);
  return Number(m[1]!.replace(/\./g, '')) * 100 + Number(m[2]);
}

function capturar(texto: string, re: RegExp): string {
  const m = re.exec(texto);
  if (!m) throw new Error(`não achei ${re} em:\n${texto}`);
  return m[1]!;
}

function suite(nome: string, criarAmbiente: () => Ambiente, prepararBanco?: () => void) {
  describe(nome, () => {
    let amb: Ambiente;
    let app: FastifyInstance;
    const relogio = { atual: sp('2026-11-02T18:00:00') }; // segunda-feira
    const agora = () => new Date(relogio.atual);
    let simulador: ReturnType<typeof criarEnviadorSimulador>;
    let cookie = '';
    let lojaId = '';
    let rafaId = '';

    beforeAll(async () => {
      prepararBanco?.();
      amb = criarAmbiente();
      await amb.limpar();
      simulador = criarEnviadorSimulador(logMudo);
      const processadores = criarProcessadores({
        repo: amb.repo,
        mensageiro: criarMensageiro({ repo: amb.repo, enviador: simulador, agora, log: logMudo }),
        agora,
        webUrl: WEB_URL,
        log: logMudo,
      });
      // A fila entrega o job direto ao processador do worker (no lugar do BullMQ + Redis).
      const fila: FilaMensagens = {
        async enfileirar(job) {
          await processadores[FILAS.mensagemRecebida]({ data: job });
        },
        async fechar() {},
      };
      app = await criarApp({
        simulador: true,
        dados: amb.dadosPainel,
        dadosWebhook: amb.dadosWebhook,
        filaMensagens: fila,
        sessaoSegredo: SEGREDO,
        adminChave: CHAVE_ADMIN,
        agora,
      });
    });

    afterAll(async () => {
      await app?.close();
      await amb?.fechar();
    });

    /** Manda uma mensagem pelo simulador e devolve a(s) resposta(s) do Pulso. */
    async function mandar(texto: string): Promise<string> {
      const antes = simulador.enviados.length;
      const res = await app.inject({
        method: 'POST',
        url: '/dev/mensagem',
        payload: { telefone: TELEFONE, texto },
      });
      expect(res.statusCode).toBe(202);
      const novas = simulador.enviados.slice(antes);
      expect(novas.length).toBeGreaterThan(0);
      for (const e of novas) expect(e.telefone).toBe(TELEFONE);
      return novas
        .map((e) => (e.conteudo.tipo === 'text' ? e.conteudo.texto : '[template]'))
        .join('\n---\n');
    }

    const get = async <T>(url: string): Promise<T> => {
      const res = await app.inject({ method: 'GET', url, headers: { cookie } });
      expect(res.statusCode, `${url}: ${res.body}`).toBe(200);
      return res.json() as T;
    };

    it('cadastra a loja pelo admin', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/admin/lojas',
        headers: { 'x-admin-key': CHAVE_ADMIN },
        payload: {
          nome: 'Barbearia do Zé',
          tipo: 'servico',
          metaMensalCentavos: 1_000_000,
          diasFechados: [0],
          dono: { nome: 'Zé', telefone: TELEFONE },
          profissionais: [{ nome: 'Rafa', comissaoPct: 40 }],
        },
      });
      expect(res.statusCode, res.body).toBe(201);
      const corpo = res.json() as { loja: { id: string }; profissionais: { id: string }[] };
      lojaId = corpo.loja.id;
      rafaId = corpo.profissionais[0]!.id;
      await amb.aposCadastro(lojaId);
    });

    const lancados: string[] = [];

    it('lança 5 vendas pelo WhatsApp (uma ontem, quatro hoje)', async () => {
      relogio.atual = sp('2026-11-02T18:00:00');
      lancados.push(await mandar('Corte + barba 70 pix'));
      relogio.atual = sp('2026-11-03T09:00:00'); // terça
      lancados.push(await mandar('corte 45 dinheiro rafa'));
      relogio.atual = sp('2026-11-03T09:30:00');
      lancados.push(await mandar('barba 30 cartão'));
      relogio.atual = sp('2026-11-03T10:00:00');
      lancados.push(await mandar('80'));
      relogio.atual = sp('2026-11-03T10:30:00');
      lancados.push(await mandar('recebi R$ 1.250,00 no cartão'));

      expect(lancados).toEqual([
        '✅ Lançado! R$ 70,00 · PIX · Corte + barba\nHoje: R$ 70,00 em 1 atendimento',
        '✅ Lançado! R$ 45,00 · Dinheiro · Corte · Rafa\nHoje: R$ 45,00 em 1 atendimento',
        '✅ Lançado! R$ 30,00 · Cartão · Barba\nHoje: R$ 75,00 em 2 atendimentos',
        expect.stringMatching(
          /^✅ Lançado! R\$ 80,00 · PIX · Venda avulsa\nHoje: R\$ 155,00 em 3 atendimentos\n.*lancei como PIX/,
        ),
        '✅ Lançado! R$ 1.250,00 · Cartão · Venda avulsa\nHoje: R$ 1.405,00 em 4 atendimentos',
      ]);
    });

    it('o mesmo wa_message_id reenviado não lança a venda de novo', async () => {
      // Um minuto depois da última venda: com o mesmo instante o "desfazer" pode pegar a
      // outra (ver revisao.test.ts no worker e docs/revisao-mvp.md).
      relogio.atual = sp('2026-11-03T10:31:00');
      const antes = simulador.enviados.length;
      for (let i = 0; i < 2; i++) {
        const res = await app.inject({
          method: 'POST',
          url: '/dev/mensagem',
          payload: { telefone: TELEFONE, texto: '999 pix', waMessageId: 'wamid.E2E-REPETIDO' },
        });
        expect(res.statusCode).toBe(202);
      }
      expect(simulador.enviados.length).toBe(antes + 1);
      // Desfaz para não mexer nos números do resto do fluxo.
      expect(await mandar('desfazer')).toBe('↩️ Desfeito: R$ 999,00 · PIX · Venda avulsa');
    });

    const respostas = { hoje: '', semana: '', meta: '', painel: '' };

    it('pede hoje, semana, meta e painel', async () => {
      relogio.atual = sp('2026-11-03T11:00:00');
      respostas.hoje = await mandar('hoje');
      respostas.semana = await mandar('semana');
      respostas.meta = await mandar('meta');
      respostas.painel = await mandar('quero ver o painel');

      expect(respostas.hoje).toBe(
        '📊 Hoje até agora: R$ 1.405,00\n4 atendimentos · ticket médio R$ 351,25\nvs. semana passada até esta hora: sem base para comparar',
      );
      expect(respostas.semana).toMatch(/^📅 Últimos 7 dias: R\$ 1\.475,00\n5 atendimentos\n/);
      expect(respostas.semana).toContain('Melhor dia: ter, 03/11 · R$ 1.405,00');
      // Novembro/2026 a partir de terça 03, sem domingos: 24 dias abertos.
      expect(respostas.meta).toBe(
        '🎯 Meta do mês: R$ 1.475,00 de R$ 10.000,00 (15%)\nFaltam R$ 8.525,00: R$ 355,21 por dia nos 24 dias abertos que restam.',
      );
      expect(respostas.painel).toMatch(/^📱 Seu painel: https:\/\/pulso\.test\/p\/[\w-]{43}\n/);
    });

    it('abre o link do painel (token de uso único vira cookie de sessão)', async () => {
      const token = capturar(respostas.painel, /\/p\/([\w-]{43})/);
      const res = await app.inject({ method: 'POST', url: '/painel/sessao', payload: { token } });
      expect(res.statusCode, res.body).toBe(200);
      expect(res.json()).toMatchObject({ loja: { nome: 'Barbearia do Zé', tipo: 'servico' } });
      const c = res.cookies.find((x) => x.name === NOME_COOKIE_SESSAO);
      expect(c?.httpOnly).toBe(true);
      cookie = `${NOME_COOKIE_SESSAO}=${c!.value}`;

      const deNovo = await app.inject({
        method: 'POST',
        url: '/painel/sessao',
        payload: { token },
      });
      expect(deNovo.statusCode).toBe(401);
      expect(deNovo.json()).toMatchObject({ erro: 'token_usado' });
    });

    it('números do painel batem com os das mensagens', async () => {
      const hoje = await get<ResumoResposta>('/painel/resumo?periodo=hoje');
      const semana = await get<ResumoResposta>('/painel/resumo?periodo=7d');
      const mes = await get<ResumoResposta>('/painel/resumo?periodo=mes');

      // "hoje"
      expect(hoje.faturamentoCentavos).toBe(centavos(respostas.hoje));
      expect(hoje.quantidade).toBe(Number(capturar(respostas.hoje, /\n(\d+) atendimentos/)));
      expect(hoje.ticketMedioCentavos).toBe(
        centavos(capturar(respostas.hoje, /ticket médio (R\$ [\d.,]+)/)),
      );
      // Última linha "Hoje: …" do "Lançado".
      expect(hoje.faturamentoCentavos).toBe(
        centavos(capturar(lancados[4]!, /Hoje: (R\$ [\d.,]+)/)),
      );
      expect(hoje.variacaoFaturamentoPct).toBeNull(); // "sem base para comparar"

      // "semana"
      expect(semana.faturamentoCentavos).toBe(centavos(respostas.semana));
      expect(semana.quantidade).toBe(Number(capturar(respostas.semana, /\n(\d+) atendimentos/)));

      // "meta"
      const realizado = centavos(respostas.meta);
      const metaMsg = centavos(capturar(respostas.meta, / de (R\$ [\d.,]+)/));
      const porDia = centavos(capturar(respostas.meta, /: (R\$ [\d.,]+) por dia/));
      const dias = Number(capturar(respostas.meta, /nos (\d+) dias abertos/));
      const pctMsg = Number(capturar(respostas.meta, /\((\d+)%\)/));
      for (const r of [hoje, semana, mes]) {
        expect(r.meta.realizadoMesCentavos).toBe(realizado);
        expect(r.meta.metaMensalCentavos).toBe(metaMsg);
        expect(r.meta.faltaPorDiaCentavos).toBe(porDia);
        expect(r.meta.diasAbertosRestantes).toBe(dias);
        expect(Math.round(r.meta.percentual!)).toBe(pctMsg);
      }
      expect(mes.faturamentoCentavos).toBe(realizado);

      // Valores exatos (o fluxo inteiro, não só a coerência entre as duas pontas).
      expect([hoje.faturamentoCentavos, hoje.quantidade, hoje.ticketMedioCentavos]).toEqual([
        140_500, 4, 35_125,
      ]);
      expect([semana.faturamentoCentavos, semana.quantidade]).toEqual([147_500, 5]);
      expect(mes.meta).toEqual({
        metaMensalCentavos: 1_000_000,
        realizadoMesCentavos: 147_500,
        percentual: 14.8,
        faltaPorDiaCentavos: 35_521,
        diasAbertosRestantes: 24,
      });
    });

    it('série, métodos, ranking e lançamentos fecham com o mesmo total', async () => {
      const serie7d = await get<SerieResposta>('/painel/serie?periodo=7d');
      expect(serie7d.pontos.reduce((s, p) => s + p.totalCentavos, 0)).toBe(147_500);
      const serieHoje = await get<SerieResposta>('/painel/serie?periodo=hoje');
      expect(serieHoje.pontos.reduce((s, p) => s + p.totalCentavos, 0)).toBe(140_500);

      const metodos = await get<MetodosResposta>('/painel/metodos?periodo=hoje');
      expect(metodos.totalCentavos).toBe(140_500);
      const porMetodo = Object.fromEntries(metodos.metodos.map((m) => [m.metodo, m.totalCentavos]));
      expect(porMetodo).toMatchObject({ pix: 8_000, cartao: 128_000, dinheiro: 4_500 });

      const prof = await get<RankingResposta>('/painel/ranking?periodo=hoje&por=profissional');
      expect(prof.itens).toEqual([
        {
          nome: 'Rafa',
          totalCentavos: 4_500,
          quantidade: 1,
          profissionalId: rafaId,
          comissaoPct: 40,
          comissaoCentavos: 1_800,
        },
      ]);

      const itens = await get<RankingResposta>('/painel/ranking?periodo=7d&por=item');
      expect(itens.itens.reduce((s, i) => s + i.totalCentavos, 0)).toBe(147_500);

      const { vendas } = await get<VendasResposta>('/painel/vendas?limite=20');
      expect(vendas.map((v) => v.valorCentavos)).toEqual([125_000, 8_000, 3_000, 4_500, 7_000]);
    });

    it('excluir no painel reflete no "hoje" do WhatsApp', async () => {
      const { vendas } = await get<VendasResposta>('/painel/vendas?limite=20');
      const del = await app.inject({
        method: 'DELETE',
        url: `/painel/vendas/${vendas[0]!.id}`,
        headers: { cookie },
      });
      expect(del.statusCode).toBe(200);

      const hojeMsg = await mandar('hoje');
      const hoje = await get<ResumoResposta>('/painel/resumo?periodo=hoje');
      expect(hoje.faturamentoCentavos).toBe(15_500);
      expect(centavos(hojeMsg)).toBe(hoje.faturamentoCentavos);
    });

    it('o painel não aceita lojaId do cliente nem funciona sem sessão', async () => {
      const outra = randomUUID();
      const res = await app.inject({
        method: 'GET',
        url: `/painel/resumo?periodo=hoje&lojaId=${outra}`,
        headers: { cookie },
      });
      expect(res.statusCode).toBe(200);
      expect((res.json() as ResumoResposta).faturamentoCentavos).toBe(15_500);

      const semSessao = await app.inject({ method: 'GET', url: '/painel/resumo?periodo=hoje' });
      expect(semSessao.statusCode).toBe(401);
    });
  });
}

suite('ponta a ponta: simulador → worker → painel (memória)', ambienteMemoria);

/** Banco próprio (`<nome>_e2e`): o painel.test.ts limpa o dele em paralelo. */
function urlE2e(base: string): string {
  const u = new URL(base);
  u.pathname = `${u.pathname}_e2e`;
  return u.toString();
}

const urlTeste = process.env.DATABASE_URL_TESTE ? urlE2e(process.env.DATABASE_URL_TESTE) : '';
if (urlTeste) {
  suite(
    'ponta a ponta: simulador → worker → painel (Postgres)',
    () => ambientePrisma(urlTeste),
    () => {
      execSync('pnpm exec prisma migrate deploy', {
        cwd: fileURLToPath(new URL('../', import.meta.url)),
        env: { ...process.env, DATABASE_URL: urlTeste },
        stdio: 'ignore',
      });
    },
  );
}
