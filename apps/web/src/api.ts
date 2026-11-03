import type {
  ErroResposta,
  ExcluirVendaResposta,
  MetodosResposta,
  Periodo,
  RankingPor,
  RankingResposta,
  ResumoResposta,
  SerieResposta,
  SessaoResposta,
  VendasResposta,
} from '@pulso/shared';

/*
 * Só `import type` de @pulso/shared no código de produção: os schemas zod (runtime) ficariam
 * no bundle e pesariam no Lighthouse. Os schemas são usados nos testes (src/mocks/mocks.test.ts),
 * que também conferem que os caminhos abaixo são os de ROTAS_PAINEL.
 */

/** Base da API vista pelo navegador. Cookies de sessão vão com `credentials: 'include'`. */
export const API_URL: string = import.meta.env.VITE_API_URL ?? 'http://localhost:3000';

export const PERIODOS: Periodo[] = ['hoje', '7d', 'mes'];

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly codigo: string,
    mensagem: string,
  ) {
    super(mensagem);
    this.name = 'ApiError';
  }

  /** Sessão ausente/expirada ou token de link inválido. */
  get linkExpirado(): boolean {
    return (
      this.status === 401 ||
      this.status === 404 ||
      this.codigo === 'token_expirado' ||
      this.codigo === 'nao_autenticado'
    );
  }
}

async function requisitar<T>(caminho: string, init: RequestInit = {}): Promise<T> {
  let resposta: Response;
  try {
    resposta = await fetch(`${API_URL}${caminho}`, { credentials: 'include', ...init });
  } catch (e) {
    if (e instanceof DOMException && e.name === 'AbortError') throw e;
    throw new ApiError(0, 'rede', 'Não foi possível conectar. Verifique sua internet.');
  }
  if (!resposta.ok) {
    const corpo = (await resposta.json().catch(() => null)) as Partial<ErroResposta> | null;
    throw new ApiError(
      resposta.status,
      corpo?.erro ?? 'erro',
      corpo?.mensagem ?? 'Algo deu errado. Tente de novo.',
    );
  }
  return (await resposta.json()) as T;
}

export const trocarToken = (token: string) =>
  requisitar<SessaoResposta>('/painel/sessao', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ token }),
  });

export const buscarResumo = (periodo: Periodo, signal?: AbortSignal) =>
  requisitar<ResumoResposta>(`/painel/resumo?periodo=${periodo}`, { signal });

export const buscarSerie = (periodo: Periodo, signal?: AbortSignal) =>
  requisitar<SerieResposta>(`/painel/serie?periodo=${periodo}`, { signal });

export const buscarMetodos = (periodo: Periodo, signal?: AbortSignal) =>
  requisitar<MetodosResposta>(`/painel/metodos?periodo=${periodo}`, { signal });

export const buscarRanking = (
  periodo: Periodo,
  por: RankingPor,
  limite = 5,
  signal?: AbortSignal,
) =>
  requisitar<RankingResposta>(`/painel/ranking?periodo=${periodo}&por=${por}&limite=${limite}`, {
    signal,
  });

export const buscarVendas = (limite = 20, signal?: AbortSignal) =>
  requisitar<VendasResposta>(`/painel/vendas?limite=${limite}`, { signal });

export const excluirVenda = (id: string) =>
  requisitar<ExcluirVendaResposta>(`/painel/vendas/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
