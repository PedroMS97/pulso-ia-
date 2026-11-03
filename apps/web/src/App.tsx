import { useEffect, useState, type ReactNode } from 'react';
import { ApiError, trocarToken } from './api';
import { Painel } from './Painel';
import { SessaoContext } from './useRecurso';

type Tela = 'trocando' | 'painel' | 'expirado' | 'falha';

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

// O token é de uso único e o StrictMode roda efeitos duas vezes em dev: compartilha a mesma chamada.
const trocas = new Map<string, ReturnType<typeof trocarToken>>();
function trocarUmaVez(token: string) {
  let p = trocas.get(token);
  if (!p) {
    p = trocarToken(token);
    trocas.set(token, p);
    p.catch(() => trocas.delete(token));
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
        if (vivo) setTela(e instanceof ApiError && e.linkExpirado ? 'expirado' : 'falha');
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
