import { createContext, useContext, useEffect, useState } from 'react';
import { ApiError } from './api';

/** Chamado quando qualquer requisição volta 401 (sessão ausente/expirada). */
export const SessaoContext = createContext<{ expirar: () => void }>({ expirar: () => {} });

export type Recurso<T> =
  | { status: 'carregando'; recarregar: () => void }
  | { status: 'erro'; erro: Error; recarregar: () => void }
  | { status: 'ok'; dados: T; recarregar: () => void };

interface Estado<T> {
  chave: string;
  dados?: T;
  erro?: Error;
}

/**
 * Busca um recurso. `chave` identifica o que está sendo pedido (muda -> volta ao esqueleto);
 * `versao` força nova busca mantendo os dados antigos na tela até a resposta chegar.
 */
export function useRecurso<T>(
  chave: string,
  buscar: (signal: AbortSignal) => Promise<T>,
  versao = 0,
): Recurso<T> {
  const { expirar } = useContext(SessaoContext);
  const [estado, setEstado] = useState<Estado<T>>({ chave });
  const [tentativa, setTentativa] = useState(0);

  useEffect(() => {
    const controle = new AbortController();
    buscar(controle.signal)
      .then((dados) => {
        if (!controle.signal.aborted) setEstado({ chave, dados });
      })
      .catch((e: unknown) => {
        if (controle.signal.aborted) return;
        const erro = e instanceof Error ? e : new Error('Algo deu errado.');
        if (erro instanceof ApiError && erro.status === 401) {
          expirar();
          return;
        }
        setEstado((anterior) => ({
          chave,
          dados: anterior.chave === chave ? anterior.dados : undefined,
          erro,
        }));
      });
    return () => controle.abort();
    // `buscar` é recriada a cada render; a identidade do pedido está em chave/versao/tentativa.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chave, versao, tentativa]);

  const recarregar = () => {
    setEstado({ chave });
    setTentativa((n) => n + 1);
  };

  const atual = estado.chave === chave ? estado : { chave };
  if (atual.dados !== undefined) return { status: 'ok', dados: atual.dados, recarregar };
  if (atual.erro) return { status: 'erro', erro: atual.erro, recarregar };
  return { status: 'carregando', recarregar };
}
