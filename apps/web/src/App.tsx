import { useEffect, useState, type ReactNode } from 'react';
import { ApiError, buscarResumo, trocarToken } from './api';
import { Painel } from './Painel';
import { SessaoContext } from './useRecurso';

type Tela = 'trocando' | 'painel' | 'expirado' | 'usado' | 'falha';

function Aviso({ titulo, children }: { titulo: string; children: ReactNode }) {
  return (
    <main className="mx-auto grid min-h-dvh max-w-md place-items-center px-4">
      <div className="w-full rounded-3xl bg-white p-8 text-center shadow-cartao">
        <p className="text-sm font-semibold text-primaria">Pulso</p>
        <h1 className="mt-2 text-2xl font-bold text-slate-900">{titulo}</h1>
        <div className="mt-3 text-base text-slate-700">{children}</div>
      </div>
    </main>
  );
}

export function LinkExpirado() {
  return (
    <Aviso titulo="Este link expirou.">
      <p>
        Mande <strong>painel</strong> no WhatsApp para receber outro.
      </p>
    </Aviso>
  );
}

export function LinkUsado() {
  return (
    <Aviso titulo="Este link já foi usado.">
      <p>
        Mande <strong>painel</strong> no WhatsApp para receber um novo.
      </p>
    </Aviso>
  );
}

/** Link já usado sem sessão válida no cookie (ex.: navegador interno do WhatsApp). */
class LinkJaUsado extends Error {}

/**
 * Troca o token pela sessão. O token é de uso único: abrir de novo o mesmo link responde
 * `token_usado`. Aí a sessão do primeiro acesso pode continuar no cookie, então confere com
 * `GET /painel/resumo` e só desiste se der 401.
 */
async function abrirSessao(token: string): Promise<void> {
  try {
    await trocarToken(token);
  } catch (e) {
    if (!(e instanceof ApiError && e.codigo === 'token_usado')) throw e;
    try {
      await buscarResumo('hoje');
    } catch (e2) {
      throw e2 instanceof ApiError && e2.status === 401 ? new LinkJaUsado() : e2;
    }
  }
}

// O token é de uso único e o StrictMode roda efeitos duas vezes em dev: compartilha a mesma chamada.
const trocas = new Map<string, Promise<void>>();
function trocarUmaVez(token: string) {
  let p = trocas.get(token);
  if (!p) {
    p = abrirSessao(token);
    trocas.set(token, p);
    // Depois de resolvida não precisa mais: um novo acesso ao mesmo link refaz a checagem.
    p.catch(() => undefined).finally(() => trocas.delete(token));
  }
  return p;
}

const tokenDaUrl = () => /^\/p\/([^/]+)\/?$/.exec(window.location.pathname)?.[1] ?? null;

export function App() {
  const [token] = useState(tokenDaUrl);
  const [tela, setTela] = useState<Tela>(token ? 'trocando' : 'painel');
  const [tentativa, setTentativa] = useState(0);

  useEffect(() => {
    if (!token) return;
    let vivo = true;
    trocarUmaVez(decodeURIComponent(token))
      .then(() => {
        window.history.replaceState(null, '', '/');
        if (vivo) setTela('painel');
      })
      .catch((e: unknown) => {
        if (!vivo) return;
        if (e instanceof LinkJaUsado) setTela('usado');
        else setTela(e instanceof ApiError && e.linkExpirado ? 'expirado' : 'falha');
      });
    return () => {
      vivo = false;
    };
  }, [token, tentativa]);

  if (tela === 'trocando') {
    return (
      <Aviso titulo="Abrindo seu painel…">
        <p role="status">Só um instante.</p>
      </Aviso>
    );
  }
  if (tela === 'expirado') return <LinkExpirado />;
  if (tela === 'usado') return <LinkUsado />;
  if (tela === 'falha') {
    return (
      <Aviso titulo="Não foi possível abrir o painel">
        <p>Verifique sua conexão e tente de novo.</p>
        <button
          type="button"
          onClick={() => {
            setTela('trocando');
            setTentativa((n) => n + 1);
          }}
          className="mt-5 min-h-11 rounded-xl bg-primaria px-5 text-sm font-semibold text-white"
        >
          Tentar de novo
        </button>
      </Aviso>
    );
  }
  return (
    <SessaoContext.Provider value={{ expirar: () => setTela('expirado') }}>
      <Painel />
    </SessaoContext.Provider>
  );
}
