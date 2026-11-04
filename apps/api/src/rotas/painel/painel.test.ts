/**
 * Testes de rota do painel e do admin. A mesma suíte roda:
 * - sempre, com os dados em memória;
 * - com Postgres real quando `DATABASE_URL_TESTE` está definido (aplica as migrações e
 *   limpa as tabelas entre os testes). Ex.: postgresql://pulso:pulso@localhost:5432/pulso_teste
 */
import { execSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { PrismaClient } from '@prisma/client';
import type { FastifyInstance } from 'fastify';
import type { CriarLojaEntrada, MetodoPagamento, ResumoResposta } from '@pulso/shared';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { criarApp } from '../../app.js';
import { criarDadosAdminPrisma, type DadosAdmin } from '../admin/dados.js';
import { NOME_COOKIE_SESSAO, gerarTokenPainel, hashTokenPainel } from '../../sessao/index.js';
import { criarDadosPainelPrisma, type DadosPainel } from './dados.js';
import { criarDadosMemoria } from './memoria.js';

const sp = (iso: string) => new Date(`${iso}-03:00`);
const AGORA = sp('2026-11-04T14:00:00'); // quarta-feira
const SEGREDO = 'segredo-de-teste-com-mais-de-32-caracteres';
const CHAVE_ADMIN = 'chave-admin-teste';

interface NovaVenda {
  valorCentavos: number;
  registradaEm: Date;
  metodo?: MetodoPagamento;
  descricao?: string;
  profissionalId?: string | null;
  excluidaEm?: Date | null;
}

interface Ambiente {
  dados: DadosPainel & DadosAdmin;
  inserirVenda(lojaId: string, venda: NovaVenda): Promise<string>;
  inserirToken(lojaId: string, tokenHash: string, expiraEm: Date): Promise<void>;
  tokenUsado(tokenHash: string): Promise<boolean>;
  tokenEmClaroNoBanco(token: string): Promise<boolean>;
  vendaExcluida(id: string): Promise<boolean>;
  limpar(): Promise<void>;
  fechar(): Promise<void>;
}

function ambienteMemoria(): Ambiente {
  let dados = criarDadosMemoria();
  return {
    get dados() {
      return dados;
    },
    async inserirVenda(lojaId, v) {
      const id = crypto.randomUUID();
      dados.vendas.push({
        id,
        lojaId,
        valorCentavos: v.valorCentavos,
        metodo: v.metodo ?? 'pix',
        descricao: v.descricao ?? 'Venda avulsa',
        profissionalId: v.profissionalId ?? null,
        origem: 'whatsapp',
        registradaEm: v.registradaEm,
        excluidaEm: v.excluidaEm ?? null,
      });
      return id;
    },
    async inserirToken(lojaId, tokenHash, expiraEm) {
      dados.tokens.push({ lojaId, tokenHash, expiraEm, usadoEm: null });
    },
    async tokenUsado(tokenHash) {
      return dados.tokens.find((t) => t.tokenHash === tokenHash)?.usadoEm != null;
    },
    async tokenEmClaroNoBanco(token) {
      return dados.tokens.some((t) => t.tokenHash === token);
    },
    async vendaExcluida(id) {
      return dados.vendas.find((v) => v.id === id)?.excluidaEm != null;
    },
    async limpar() {
      dados = criarDadosMemoria();
    },
    async fechar() {},
  };
}

function ambientePrisma(url: string): Ambiente {
  const prisma = new PrismaClient({ datasourceUrl: url });
  const dados = { ...criarDadosPainelPrisma(prisma), ...criarDadosAdminPrisma(prisma) };
  return {
    dados,
    async inserirVenda(lojaId, v) {
      const venda = await prisma.venda.create({
        data: {
          lojaId,
          valorCentavos: v.valorCentavos,
          metodo: v.metodo ?? 'pix',
          descricao: v.descricao ?? 'Venda avulsa',
          profissionalId: v.profissionalId ?? null,
          origem: 'whatsapp',
          registradaEm: v.registradaEm,
          excluidaEm: v.excluidaEm ?? null,
        },
      });
      return venda.id;
    },
    async inserirToken(lojaId, tokenHash, expiraEm) {
      await prisma.tokenPainel.create({ data: { lojaId, tokenHash, expiraEm } });
    },
    async tokenUsado(tokenHash) {
      return (await prisma.tokenPainel.findUnique({ where: { tokenHash } }))?.usadoEm != null;
    },
    async tokenEmClaroNoBanco(token) {
      return (await prisma.tokenPainel.count({ where: { tokenHash: token } })) > 0;
    },
    async vendaExcluida(id) {
      return (await prisma.venda.findUnique({ where: { id } }))?.excluidaEm != null;
    },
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

function suite(nome: string, criarAmbiente: () => Ambiente, prepararBanco?: () => void) {
  describe(nome, () => {
    let amb: Ambiente;
    let app: FastifyInstance;
    let relogio: Date;

    beforeAll(() => {
      prepararBanco?.();
      amb = criarAmbiente();
    });

    afterAll(async () => {
      await amb.fechar();
    });

    beforeEach(async () => {
      await amb.limpar();
      relogio = AGORA;
      app = await criarApp({
        dados: amb.dados,
        sessaoSegredo: SEGREDO,
        adminChave: CHAVE_ADMIN,
        agora: () => relogio,
      });
      return async () => {
        await app.close();
      };
    });

    const corpoLoja = (
      sufixo: string,
      extra: Partial<CriarLojaEntrada> = {},
    ): CriarLojaEntrada => ({
      nome: `Loja ${sufixo}`,
      tipo: 'servico',
      metaMensalCentavos: 2_500_000,
      diasFechados: [0],
      dono: { nome: `Dono ${sufixo}`, telefone: `+55119999900${sufixo === 'A' ? '01' : '02'}` },
      profissionais: [
        { nome: 'Rafa', comissaoPct: 40 },
        { nome: 'Bia', comissaoPct: 50 },
      ],
      ...extra,
    });

    async function criarLoja(sufixo: string, extra: Partial<CriarLojaEntrada> = {}) {
      const res = await app.inject({
        method: 'POST',
        url: '/admin/lojas',
        headers: { 'x-admin-key': CHAVE_ADMIN },
        payload: corpoLoja(sufixo, extra),
      });
      expect(res.statusCode).toBe(201);
      return res.json() as {
        loja: { id: string };
        profissionais: { id: string; nome: string }[];
      };
    }

    async function abrirSessao(lojaId: string): Promise<string> {
      const { token, tokenHash, expiraEm } = gerarTokenPainel(relogio);
      await amb.inserirToken(lojaId, tokenHash, expiraEm);
      const res = await app.inject({ method: 'POST', url: '/painel/sessao', payload: { token } });
      expect(res.statusCode).toBe(200);
      const cookie = res.cookies.find((c) => c.name === NOME_COOKIE_SESSAO);
      expect(cookie).toBeDefined();
      return `${NOME_COOKIE_SESSAO}=${cookie!.value}`;
    }

    const get = (url: string, cookie?: string) =>
      app.inject({ method: 'GET', url, headers: cookie ? { cookie } : {} });

    describe('POST /painel/sessao', () => {
      it('troca o token por cookie httpOnly, SameSite=Lax, de 24 h', async () => {
        const { loja } = await criarLoja('A');
        const { token, tokenHash, expiraEm } = gerarTokenPainel(relogio);
        await amb.inserirToken(loja.id, tokenHash, expiraEm);

        const res = await app.inject({ method: 'POST', url: '/painel/sessao', payload: { token } });
        expect(res.statusCode).toBe(200);
        expect(res.json()).toEqual({
          loja: { nome: 'Loja A', tipo: 'servico' },
          expiraEm: new Date(AGORA.getTime() + 24 * 3600_000).toISOString(),
        });
        const cookie = res.cookies.find((c) => c.name === NOME_COOKIE_SESSAO)!;
        expect(cookie.httpOnly).toBe(true);
        expect(cookie.sameSite).toBe('Lax');
        expect(cookie.secure).toBeFalsy();
        expect(cookie.path).toBe('/');
        expect(new Date(cookie.expires!).getTime()).toBe(AGORA.getTime() + 24 * 3600_000);
        expect(cookie.value).not.toContain(token);
        expect(await amb.tokenUsado(tokenHash)).toBe(true);
      });

      it('só o hash do token fica no banco', async () => {
        const { loja } = await criarLoja('A');
        const { token, tokenHash } = gerarTokenPainel(relogio);
        expect(Buffer.from(token, 'base64url')).toHaveLength(32);
        expect(tokenHash).toMatch(/^[0-9a-f]{64}$/);
        expect(tokenHash).toBe(hashTokenPainel(token));
        await amb.inserirToken(loja.id, tokenHash, new Date(relogio.getTime() + 1000));
        expect(await amb.tokenEmClaroNoBanco(token)).toBe(false);
      });

      it('token é de uso único', async () => {
        const { loja } = await criarLoja('A');
        const { token, tokenHash, expiraEm } = gerarTokenPainel(relogio);
        await amb.inserirToken(loja.id, tokenHash, expiraEm);
        const primeira = await app.inject({
          method: 'POST',
          url: '/painel/sessao',
          payload: { token },
        });
        expect(primeira.statusCode).toBe(200);
        const segunda = await app.inject({
          method: 'POST',
          url: '/painel/sessao',
          payload: { token },
        });
        expect(segunda.statusCode).toBe(401);
        expect(segunda.json()).toMatchObject({ erro: 'token_usado' });
        expect(segunda.cookies).toHaveLength(0);
      });

      it('token expira em 24 h', async () => {
        const { loja } = await criarLoja('A');
        const { token, tokenHash, expiraEm } = gerarTokenPainel(relogio);
        expect(expiraEm.getTime() - relogio.getTime()).toBe(24 * 3600_000);
        await amb.inserirToken(loja.id, tokenHash, expiraEm);
        relogio = new Date(expiraEm.getTime() + 1);
        const res = await app.inject({ method: 'POST', url: '/painel/sessao', payload: { token } });
        expect(res.statusCode).toBe(401);
        expect(res.json()).toMatchObject({ erro: 'token_expirado' });
        expect(await amb.tokenUsado(tokenHash)).toBe(false);
      });

      it('token desconhecido → 401; corpo inválido → 400', async () => {
        const res = await app.inject({
          method: 'POST',
          url: '/painel/sessao',
          payload: { token: 'x'.repeat(43) },
        });
        expect(res.statusCode).toBe(401);
        expect(res.json()).toMatchObject({ erro: 'token_invalido' });
        const vazio = await app.inject({ method: 'POST', url: '/painel/sessao', payload: {} });
        expect(vazio.statusCode).toBe(400);
        expect(vazio.json()).toMatchObject({ erro: 'requisicao_invalida' });
        expect(vazio.body).not.toContain('at ');
      });
    });

    describe('sessão', () => {
      const rotas = [
        '/painel/resumo',
        '/painel/serie',
        '/painel/metodos',
        '/painel/ranking',
        '/painel/vendas',
      ];

      it('sem cookie → 401 em todas as rotas', async () => {
        for (const url of rotas) {
          const res = await get(url);
          expect(res.statusCode, url).toBe(401);
          expect(res.json()).toMatchObject({ erro: 'nao_autenticado' });
        }
        const del = await app.inject({
          method: 'DELETE',
          url: `/painel/vendas/${crypto.randomUUID()}`,
        });
        expect(del.statusCode).toBe(401);
      });

      it('cookie adulterado → 401', async () => {
        const { loja: a } = await criarLoja('A');
        const { loja: b } = await criarLoja('B');
        const cookie = await abrirSessao(a.id);
        const adulterado = cookie.replace(a.id, b.id);
        const res = await get('/painel/resumo', adulterado);
        expect(res.statusCode).toBe(401);
        expect((await get('/painel/resumo', `${NOME_COOKIE_SESSAO}=lixo`)).statusCode).toBe(401);
      });

      it('sessão expira 24 h depois da troca', async () => {
        const { loja } = await criarLoja('A');
        const cookie = await abrirSessao(loja.id);
        relogio = new Date(AGORA.getTime() + 24 * 3600_000 - 1);
        expect((await get('/painel/resumo', cookie)).statusCode).toBe(200);
        relogio = new Date(AGORA.getTime() + 24 * 3600_000);
        const res = await get('/painel/resumo', cookie);
        expect(res.statusCode).toBe(401);
        expect(res.json()).toMatchObject({ erro: 'sessao_expirada' });
      });
    });

    describe('isolamento entre lojas', () => {
      it('loja A não enxerga dados da loja B', async () => {
        const { loja: a, profissionais: profA } = await criarLoja('A');
        const { loja: b, profissionais: profB } = await criarLoja('B');
        await amb.inserirVenda(a.id, {
          valorCentavos: 1000,
          registradaEm: sp('2026-11-04T09:00:00'),
          descricao: 'Corte A',
          profissionalId: profA[0]!.id,
        });
        const vendaB = await amb.inserirVenda(b.id, {
          valorCentavos: 99900,
          registradaEm: sp('2026-11-04T10:00:00'),
          metodo: 'cartao',
          descricao: 'Item B',
          profissionalId: profB[0]!.id,
        });

        const cookieA = await abrirSessao(a.id);

        const resumo = (await get('/painel/resumo?periodo=hoje', cookieA)).json() as ResumoResposta;
        expect(resumo.loja.nome).toBe('Loja A');
        expect(resumo.faturamentoCentavos).toBe(1000);
        expect(resumo.quantidade).toBe(1);

        const vendas = (await get(`/painel/vendas?lojaId=${b.id}`, cookieA)).json();
        expect(vendas.vendas.map((v: { descricao: string }) => v.descricao)).toEqual(['Corte A']);

        const metodos = (await get('/painel/metodos?periodo=mes', cookieA)).json();
        expect(metodos.totalCentavos).toBe(1000);

        const itens = (await get('/painel/ranking?periodo=mes&por=item', cookieA)).json();
        expect(itens.itens.map((i: { nome: string }) => i.nome)).toEqual(['Corte A']);
        const profs = (await get('/painel/ranking?periodo=mes&por=profissional', cookieA)).json();
        expect(profs.itens.map((i: { profissionalId: string }) => i.profissionalId)).toEqual([
          profA[0]!.id,
        ]);

        const serie = (await get('/painel/serie?periodo=7d', cookieA)).json();
        expect(
          serie.pontos.reduce((s: number, p: { totalCentavos: number }) => s + p.totalCentavos, 0),
        ).toBe(1000);

        const del = await app.inject({
          method: 'DELETE',
          url: `/painel/vendas/${vendaB}`,
          headers: { cookie: cookieA },
        });
        expect(del.statusCode).toBe(404);
        expect(await amb.vendaExcluida(vendaB)).toBe(false);
      });
    });

    describe('dados do painel', () => {
      async function cenario() {
        const { loja, profissionais } = await criarLoja('A');
        const rafa = profissionais[0]!;
        const bia = profissionais[1]!;
        const v = (registradaEm: string, valorCentavos: number, extra: Partial<NovaVenda> = {}) =>
          amb.inserirVenda(loja.id, { registradaEm: sp(registradaEm), valorCentavos, ...extra });
        // Hoje (quarta 04/11) até 14h
        await v('2026-11-04T09:00:00', 4500, { descricao: 'Corte', profissionalId: rafa.id });
        await v('2026-11-04T10:30:00', 7000, {
          descricao: 'Corte + barba',
          profissionalId: bia.id,
          metodo: 'cartao',
        });
        await v('2026-11-04T11:00:00', 4500, {
          descricao: 'corte',
          profissionalId: rafa.id,
          metodo: 'dinheiro',
        });
        await v('2026-11-04T12:00:00', 50000, {
          descricao: 'Excluída',
          excluidaEm: sp('2026-11-04T12:01:00'),
        });
        // Quarta anterior (28/10): antes e depois das 14h
        await v('2026-10-28T10:00:00', 8000);
        await v('2026-10-28T18:00:00', 9000);
        // Terça 03/11 às 23h30 (conta na terça)
        const tarde = await v('2026-11-03T23:30:00', 2000);
        // Futuro (depois de agora) não entra
        await v('2026-11-04T15:00:00', 1234);
        return { loja, rafa, bia, tarde };
      }

      it('resumo de hoje com comparação até a mesma hora e meta', async () => {
        const { loja } = await cenario();
        const res = await get('/painel/resumo?periodo=hoje', await abrirSessao(loja.id));
        expect(res.statusCode).toBe(200);
        expect(res.json()).toEqual({
          loja: { nome: 'Loja A', tipo: 'servico' },
          periodo: 'hoje',
          inicio: sp('2026-11-04T00:00:00').toISOString(),
          fim: AGORA.toISOString(),
          faturamentoCentavos: 16000,
          quantidade: 3,
          ticketMedioCentavos: 5333,
          variacaoFaturamentoPct: 100,
          variacaoQuantidadePct: 200,
          variacaoTicketPct: -33.3,
          meta: {
            metaMensalCentavos: 2_500_000,
            realizadoMesCentavos: 18000,
            percentual: 0.7,
            // Restam 23 dias abertos (04–30/11 sem domingos), contando hoje.
            faltaPorDiaCentavos: Math.ceil((2_500_000 - 18000) / 23),
            diasAbertosRestantes: 23,
          },
        });
      });

      it('período padrão é hoje e período inválido → 400', async () => {
        const { loja } = await cenario();
        const cookie = await abrirSessao(loja.id);
        expect((await get('/painel/resumo', cookie)).json().periodo).toBe('hoje');
        const res = await get('/painel/resumo?periodo=ano', cookie);
        expect(res.statusCode).toBe(400);
        expect(res.json()).toMatchObject({ erro: 'requisicao_invalida' });
      });

      it('série por hora em hoje e por dia em 7d com meta diária', async () => {
        const { loja } = await cenario();
        const cookie = await abrirSessao(loja.id);
        const hoje = (await get('/painel/serie?periodo=hoje', cookie)).json();
        expect(hoje.granularidade).toBe('hora');
        expect(hoje.pontos).toHaveLength(15);
        expect(hoje.metaDiariaCentavos).toBeNull();
        expect(hoje.pontos[10]).toMatchObject({ rotulo: '10h', totalCentavos: 7000 });

        const semana = (await get('/painel/serie?periodo=7d', cookie)).json();
        expect(semana.granularidade).toBe('dia');
        expect(semana.pontos.map((p: { rotulo: string }) => p.rotulo)).toEqual([
          'qui 29',
          'sex 30',
          'sáb 31',
          'dom 01',
          'seg 02',
          'ter 03',
          'qua 04',
        ]);
        expect(semana.pontos[3].fechado).toBe(true);
        expect(semana.pontos[5].totalCentavos).toBe(2000);
        expect(semana.pontos[6]).toMatchObject({ atual: true, totalCentavos: 16000 });
        expect(semana.metaDiariaCentavos).toBe(100_000); // 2.500.000 ÷ 25 dias abertos
      });

      it('métodos na ordem pix, cartao, dinheiro', async () => {
        const { loja } = await cenario();
        const res = (await get('/painel/metodos?periodo=hoje', await abrirSessao(loja.id))).json();
        expect(res).toEqual({
          periodo: 'hoje',
          totalCentavos: 16000,
          metodos: [
            { metodo: 'pix', totalCentavos: 4500, quantidade: 1, percentual: 28.1 },
            { metodo: 'cartao', totalCentavos: 7000, quantidade: 1, percentual: 43.8 },
            { metodo: 'dinheiro', totalCentavos: 4500, quantidade: 1, percentual: 28.1 },
          ],
        });
      });

      it('ranking por item e por profissional com comissão', async () => {
        const { loja, rafa, bia } = await cenario();
        const cookie = await abrirSessao(loja.id);
        const itens = (await get('/painel/ranking?periodo=hoje&por=item', cookie)).json();
        expect(
          itens.itens.map((i: { nome: string; totalCentavos: number }) => [
            i.nome,
            i.totalCentavos,
          ]),
        ).toEqual([
          ['corte', 9000],
          ['Corte + barba', 7000],
        ]);
        const profs = (await get('/painel/ranking?periodo=hoje&por=profissional', cookie)).json();
        expect(profs.itens).toEqual([
          {
            nome: 'Rafa',
            totalCentavos: 9000,
            quantidade: 2,
            profissionalId: rafa.id,
            comissaoPct: 40,
            comissaoCentavos: 3600,
          },
          {
            nome: 'Bia',
            totalCentavos: 7000,
            quantidade: 1,
            profissionalId: bia.id,
            comissaoPct: 50,
            comissaoCentavos: 3500,
          },
        ]);
        expect((await get('/painel/ranking?limite=99', cookie)).statusCode).toBe(400);
      });

      it('últimas vendas sem excluídas e exclusão lógica', async () => {
        const { loja, tarde } = await cenario();
        const cookie = await abrirSessao(loja.id);
        const lista = (await get('/painel/vendas?limite=3', cookie)).json();
        expect(lista.vendas).toHaveLength(3);
        expect(lista.vendas[0]).toMatchObject({ valorCentavos: 1234 }); // mais recente primeiro
        expect(lista.vendas.some((v: { descricao: string }) => v.descricao === 'Excluída')).toBe(
          false,
        );

        const del = await app.inject({
          method: 'DELETE',
          url: `/painel/vendas/${tarde}`,
          headers: { cookie },
        });
        expect(del.statusCode).toBe(200);
        expect(del.json()).toEqual({ id: tarde, excluidaEm: AGORA.toISOString() });
        expect(await amb.vendaExcluida(tarde)).toBe(true);

        const todas = (await get('/painel/vendas', cookie)).json();
        expect(todas.vendas.map((v: { id: string }) => v.id)).not.toContain(tarde);
        const resumo = (await get('/painel/resumo?periodo=7d', cookie)).json();
        expect(resumo.faturamentoCentavos).toBe(16000);

        // Repetir é idempotente; id inexistente → 404; id inválido → 400.
        expect(
          (
            await app.inject({
              method: 'DELETE',
              url: `/painel/vendas/${tarde}`,
              headers: { cookie },
            })
          ).statusCode,
        ).toBe(200);
        expect(
          (
            await app.inject({
              method: 'DELETE',
              url: `/painel/vendas/${crypto.randomUUID()}`,
              headers: { cookie },
            })
          ).statusCode,
        ).toBe(404);
        expect(
          (await app.inject({ method: 'DELETE', url: '/painel/vendas/abc', headers: { cookie } }))
            .statusCode,
        ).toBe(400);
      });

      it('últimas vendas no mesmo segundo: a que chegou por último vem primeiro (R-16)', async () => {
        const { loja } = await criarLoja('A');
        const instante = sp('2026-11-04T10:00:00');
        const ids: string[] = [];
        for (let i = 1; i <= 6; i++) {
          ids.push(
            await amb.inserirVenda(loja.id, { registradaEm: instante, valorCentavos: i * 100 }),
          );
        }
        const lista = (await get('/painel/vendas', await abrirSessao(loja.id))).json();
        expect(lista.vendas.map((v: { id: string }) => v.id)).toEqual([...ids].reverse());
      });

      it('loja sem vendas: tudo zerado', async () => {
        const { loja } = await criarLoja('A', { metaMensalCentavos: 0 });
        const cookie = await abrirSessao(loja.id);
        const resumo = (await get('/painel/resumo?periodo=mes', cookie)).json();
        expect(resumo).toMatchObject({
          faturamentoCentavos: 0,
          quantidade: 0,
          ticketMedioCentavos: 0,
          variacaoFaturamentoPct: null,
          meta: { percentual: null, faltaPorDiaCentavos: null },
        });
        expect(
          (await get('/painel/serie?periodo=mes', cookie)).json().metaDiariaCentavos,
        ).toBeNull();
        expect((await get('/painel/vendas', cookie)).json()).toEqual({ vendas: [] });
      });
    });

    describe('POST /admin/lojas', () => {
      it('exige a chave de admin', async () => {
        const sem = await app.inject({
          method: 'POST',
          url: '/admin/lojas',
          payload: corpoLoja('A'),
        });
        expect(sem.statusCode).toBe(401);
        const errada = await app.inject({
          method: 'POST',
          url: '/admin/lojas',
          headers: { 'x-admin-key': 'errada' },
          payload: corpoLoja('A'),
        });
        expect(errada.statusCode).toBe(401);
      });

      it('cria loja, dono e profissionais; telefone repetido → 409; corpo inválido → 400', async () => {
        const res = await app.inject({
          method: 'POST',
          url: '/admin/lojas',
          headers: { 'x-admin-key': CHAVE_ADMIN },
          payload: {
            nome: 'Pet da Ana',
            tipo: 'comercio',
            dono: { nome: 'Ana', telefone: '+5511988887777' },
            diasFechados: [0, 0],
          },
        });
        expect(res.statusCode).toBe(201);
        expect(res.json()).toMatchObject({
          loja: {
            nome: 'Pet da Ana',
            tipo: 'comercio',
            metaMensalCentavos: 0,
            horaFechamento: '20:00',
            diasFechados: [0],
          },
          dono: { nome: 'Ana', telefone: '+5511988887777' },
          profissionais: [],
        });

        const repetido = await app.inject({
          method: 'POST',
          url: '/admin/lojas',
          headers: { 'x-admin-key': CHAVE_ADMIN },
          payload: {
            nome: 'Outra',
            tipo: 'comercio',
            dono: { nome: 'Ana', telefone: '+5511988887777' },
          },
        });
        expect(repetido.statusCode).toBe(409);
        expect(repetido.json()).toMatchObject({ erro: 'telefone_em_uso' });

        const invalido = await app.inject({
          method: 'POST',
          url: '/admin/lojas',
          headers: { 'x-admin-key': CHAVE_ADMIN },
          payload: { nome: 'X', tipo: 'mercado', dono: { nome: 'Ana', telefone: '11988887777' } },
        });
        expect(invalido.statusCode).toBe(400);
      });
    });
  });
}

suite('rotas (memória)', ambienteMemoria);

const URL_TESTE = process.env.DATABASE_URL_TESTE;
describe.skipIf(!URL_TESTE)('com Postgres (DATABASE_URL_TESTE)', () => {
  if (!URL_TESTE) return;
  suite(
    'rotas (Postgres)',
    () => ambientePrisma(URL_TESTE),
    () => {
      execSync('pnpm exec prisma migrate deploy', {
        cwd: fileURLToPath(new URL('../../..', import.meta.url)),
        env: { ...process.env, DATABASE_URL: URL_TESTE },
        stdio: 'ignore',
      });
    },
  );
});

describe('admin desativado', () => {
  it('sem ADMIN_CHAVE → 503', async () => {
    const app = await criarApp({ dados: criarDadosMemoria(), sessaoSegredo: SEGREDO });
    const res = await app.inject({
      method: 'POST',
      url: '/admin/lojas',
      headers: { 'x-admin-key': '' },
      payload: {},
    });
    expect(res.statusCode).toBe(503);
    await app.close();
  });
});
