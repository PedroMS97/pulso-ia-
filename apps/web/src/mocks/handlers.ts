import { delay, http, HttpResponse } from 'msw';
import type { ErroResposta, TipoLoja, VendaPainel } from '@pulso/shared';
import { gerarMetodos, gerarRanking, gerarResumo, gerarSerie, gerarVendas, isoSP } from './dados';

/**
 * Mock da API do painel (rotas /painel/*). Tokens de demonstração:
 *  - `/p/expirado`  -> 401 token_expirado
 *  - `/p/invalido`  -> 404 nao_encontrado
 *  - `/p/usado`     -> 401 token_usado (sem abrir sessão)
 *  - `/p/comercio`  -> loja do tipo comercio
 *  - qualquer outro -> loja do tipo servico (com profissionais)
 * Como na API real, o token é de uso único: abrir de novo o mesmo link responde `token_usado`
 * e não mexe na sessão que já está no "cookie" (`estado.sessao`).
 */

const CHAVE_SESSAO = 'pulso-mock-sessao';
const CHAVE_USADOS = 'pulso-mock-tokens-usados';

export interface EstadoMock {
  sessao: TipoLoja | null;
  vendas: VendaPainel[];
  /** Tokens já trocados por sessão (uso único). */
  tokensUsados: Set<string>;
  definirSessao(tipo: TipoLoja | null): void;
  marcarUsado(token: string): void;
  reiniciar(): void;
}

function lerUsados(armazenamento: Storage | undefined): string[] {
  try {
    const lista: unknown = JSON.parse(armazenamento?.getItem(CHAVE_USADOS) ?? '[]');
    return Array.isArray(lista) ? lista.filter((t): t is string => typeof t === 'string') : [];
  } catch {
    return [];
  }
}

export function criarEstadoMock(opcoes: { persistir?: boolean } = {}): EstadoMock {
  const armazenamento = opcoes.persistir ? globalThis.sessionStorage : undefined;
  const lida = armazenamento?.getItem(CHAVE_SESSAO);
  const estado: EstadoMock = {
    sessao: lida === 'comercio' || lida === 'servico' ? lida : null,
    vendas: [],
    tokensUsados: new Set(lerUsados(armazenamento)),
    definirSessao(tipo) {
      estado.sessao = tipo;
      if (!armazenamento) return;
      if (tipo) armazenamento.setItem(CHAVE_SESSAO, tipo);
      else armazenamento.removeItem(CHAVE_SESSAO);
    },
    marcarUsado(token) {
      estado.tokensUsados.add(token);
      armazenamento?.setItem(CHAVE_USADOS, JSON.stringify([...estado.tokensUsados]));
    },
    reiniciar() {
      estado.sessao = null;
      estado.tokensUsados.clear();
      estado.vendas = gerarVendas('servico');
    },
  };
  estado.vendas = gerarVendas(estado.sessao ?? 'servico');
  return estado;
}

const erro = (status: number, codigo: string, mensagem: string) =>
  HttpResponse.json({ erro: codigo, mensagem } satisfies ErroResposta, { status });

const periodoDe = (url: string) => {
  const p = new URL(url).searchParams.get('periodo');
  return p === '7d' || p === 'mes' ? p : 'hoje';
};

export function criarHandlers(estado: EstadoMock, opcoes: { latenciaMs?: number } = {}) {
  const espera = () => (opcoes.latenciaMs ? delay(opcoes.latenciaMs) : Promise.resolve());
  const naoAutenticado = () =>
    erro(401, 'nao_autenticado', 'Sessão expirada. Peça um novo link pelo WhatsApp.');

  return [
    http.post('*/painel/sessao', async ({ request }) => {
      await espera();
      const { token } = (await request.json()) as { token?: string };
      if (token === 'expirado') return erro(401, 'token_expirado', 'Este link expirou.');
      if (!token || token === 'invalido')
        return erro(404, 'nao_encontrado', 'Link não encontrado.');
      if (token === 'usado' || estado.tokensUsados.has(token))
        return erro(401, 'token_usado', 'Este link já foi usado.');
      estado.marcarUsado(token);
      const tipo: TipoLoja = token === 'comercio' ? 'comercio' : 'servico';
      estado.definirSessao(tipo);
      estado.vendas = gerarVendas(tipo);
      return HttpResponse.json({
        loja: gerarResumo('hoje', tipo).loja,
        expiraEm: isoSP(new Date(Date.now() + 24 * 3_600_000)),
      });
    }),

    http.get('*/painel/resumo', async ({ request }) => {
      await espera();
      if (!estado.sessao) return naoAutenticado();
      return HttpResponse.json(gerarResumo(periodoDe(request.url), estado.sessao));
    }),

    http.get('*/painel/serie', async ({ request }) => {
      await espera();
      if (!estado.sessao) return naoAutenticado();
      return HttpResponse.json(gerarSerie(periodoDe(request.url)));
    }),

    http.get('*/painel/metodos', async ({ request }) => {
      await espera();
      if (!estado.sessao) return naoAutenticado();
      return HttpResponse.json(gerarMetodos(periodoDe(request.url)));
    }),

    http.get('*/painel/ranking', async ({ request }) => {
      await espera();
      if (!estado.sessao) return naoAutenticado();
      const q = new URL(request.url).searchParams;
      const por = q.get('por') === 'profissional' ? 'profissional' : 'item';
      const limite = Math.min(20, Math.max(1, Number(q.get('limite') ?? 5) || 5));
      return HttpResponse.json(gerarRanking(periodoDe(request.url), por, estado.sessao, limite));
    }),

    http.get('*/painel/vendas', async ({ request }) => {
      await espera();
      if (!estado.sessao) return naoAutenticado();
      const limite = Number(new URL(request.url).searchParams.get('limite') ?? 20) || 20;
      return HttpResponse.json({ vendas: estado.vendas.slice(0, limite) });
    }),

    http.delete('*/painel/vendas/:id', async ({ params }) => {
      await espera();
      if (!estado.sessao) return naoAutenticado();
      const id = String(params.id);
      if (!estado.vendas.some((v) => v.id === id)) {
        return erro(404, 'nao_encontrado', 'Venda não encontrada.');
      }
      estado.vendas = estado.vendas.filter((v) => v.id !== id);
      return HttpResponse.json({ id, excluidaEm: isoSP(new Date()) });
    }),
  ];
}
