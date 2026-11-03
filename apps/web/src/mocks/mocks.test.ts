import { describe, expect, it } from 'vitest';
import {
  erroRespostaSchema,
  excluirVendaRespostaSchema,
  metodosRespostaSchema,
  periodoSchema,
  rankingRespostaSchema,
  resumoRespostaSchema,
  ROTAS_PAINEL,
  serieRespostaSchema,
  sessaoRespostaSchema,
  vendasRespostaSchema,
} from '@pulso/shared';
import { API_URL } from '../api';
import { estadoMock } from '../test/setup';

async function chamar(caminho: string, init?: RequestInit) {
  const r = await fetch(`${API_URL}${caminho}`, { credentials: 'include', ...init });
  return { status: r.status, corpo: await r.json() };
}

describe('mock da API segue os schemas de @pulso/shared', () => {
  it('sessão, resumo, série, métodos, ranking, vendas e exclusão', async () => {
    const sessao = await chamar('/painel/sessao', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ token: 'abc' }),
    });
    expect(sessaoRespostaSchema.parse(sessao.corpo).loja.tipo).toBe('servico');

    for (const periodo of periodoSchema.options) {
      resumoRespostaSchema.parse((await chamar(`/painel/resumo?periodo=${periodo}`)).corpo);
      const serie = serieRespostaSchema.parse(
        (await chamar(`/painel/serie?periodo=${periodo}`)).corpo,
      );
      expect(serie.pontos.filter((p) => p.atual)).toHaveLength(1);
      metodosRespostaSchema.parse((await chamar(`/painel/metodos?periodo=${periodo}`)).corpo);
      for (const por of ['item', 'profissional']) {
        rankingRespostaSchema.parse(
          (await chamar(`/painel/ranking?periodo=${periodo}&por=${por}&limite=5`)).corpo,
        );
      }
    }
    const { vendas } = vendasRespostaSchema.parse((await chamar('/painel/vendas?limite=20')).corpo);
    const del = await chamar(`/painel/vendas/${vendas[0]!.id}`, { method: 'DELETE' });
    expect(excluirVendaRespostaSchema.parse(del.corpo).id).toBe(vendas[0]!.id);
  });

  it('totais do resumo, da série e dos métodos batem entre si', async () => {
    estadoMock.definirSessao('comercio');
    const resumo = resumoRespostaSchema.parse((await chamar('/painel/resumo?periodo=7d')).corpo);
    const serie = serieRespostaSchema.parse((await chamar('/painel/serie?periodo=7d')).corpo);
    const metodos = metodosRespostaSchema.parse((await chamar('/painel/metodos?periodo=7d')).corpo);
    const soma = serie.pontos.reduce((s, p) => s + p.totalCentavos, 0);
    expect(resumo.faturamentoCentavos).toBe(soma);
    expect(metodos.totalCentavos).toBe(soma);
    expect(metodos.metodos.reduce((s, m) => s + m.totalCentavos, 0)).toBe(soma);
  });

  it('erros usam erroRespostaSchema', async () => {
    const semSessao = await chamar('/painel/resumo?periodo=hoje');
    expect(semSessao.status).toBe(401);
    expect(erroRespostaSchema.parse(semSessao.corpo).erro).toBe('nao_autenticado');

    const expirado = await chamar('/painel/sessao', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ token: 'expirado' }),
    });
    expect(expirado.status).toBe(401);
    expect(erroRespostaSchema.parse(expirado.corpo).erro).toBe('token_expirado');
  });

  it('token é de uso único: a segunda troca responde token_usado e mantém a sessão', async () => {
    const trocar = () =>
      chamar('/painel/sessao', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ token: 'unico' }),
      });
    expect((await trocar()).status).toBe(200);
    const deNovo = await trocar();
    expect(deNovo.status).toBe(401);
    expect(erroRespostaSchema.parse(deNovo.corpo).erro).toBe('token_usado');
    expect((await chamar('/painel/resumo?periodo=hoje')).status).toBe(200);
  });

  it('os caminhos usados em api.ts são os de ROTAS_PAINEL', () => {
    expect(ROTAS_PAINEL.sessao.caminho).toBe('/painel/sessao');
    expect(ROTAS_PAINEL.resumo.caminho).toBe('/painel/resumo');
    expect(ROTAS_PAINEL.serie.caminho).toBe('/painel/serie');
    expect(ROTAS_PAINEL.metodos.caminho).toBe('/painel/metodos');
    expect(ROTAS_PAINEL.ranking.caminho).toBe('/painel/ranking');
    expect(ROTAS_PAINEL.vendas.caminho).toBe('/painel/vendas');
    expect(ROTAS_PAINEL.excluirVenda.caminho).toBe('/painel/vendas/:id');
  });
});
