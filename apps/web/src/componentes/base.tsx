import type { ReactNode } from 'react';
import { formatarValor } from '../format';
import type { Recurso } from '../useRecurso';

export const TEXTO_VAZIO = 'Nenhuma venda neste período ainda';

export function Esqueleto({ className = '' }: { className?: string }) {
  return (
    <div aria-hidden="true" className={`animate-pulse rounded-xl bg-slate-200 ${className}`} />
  );
}

export function Cartao({
  id,
  titulo,
  extra,
  children,
}: {
  id: string;
  titulo: string;
  extra?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section aria-labelledby={id} className="h-full rounded-3xl bg-white p-5 shadow-cartao lg:p-6">
      <div className="mb-4 flex items-baseline justify-between gap-3">
        <h2 id={id} className="text-base font-semibold text-slate-900">
          {titulo}
        </h2>
        {extra ? <span className="text-xs text-slate-600">{extra}</span> : null}
      </div>
      {children}
    </section>
  );
}

export function Vazio({ texto = TEXTO_VAZIO }: { texto?: string }) {
  return <p className="py-6 text-center text-sm text-slate-600">{texto}</p>;
}

export function ErroBloco({ recurso }: { recurso: Extract<Recurso<unknown>, { status: 'erro' }> }) {
  return (
    <div role="alert" className="flex flex-col items-start gap-3 rounded-2xl bg-red-50 p-4">
      <p className="text-sm text-red-900">{recurso.erro.message}</p>
      <button
        type="button"
        onClick={recurso.recarregar}
        className="min-h-11 rounded-xl bg-primaria px-4 text-sm font-semibold text-white"
      >
        Tentar de novo
      </button>
    </div>
  );
}

/** Cuida de carregando / erro / vazio e entrega os dados para `children`. */
export function Estados<T>({
  recurso,
  esqueleto,
  vazio,
  textoVazio,
  children,
}: {
  recurso: Recurso<T>;
  esqueleto: ReactNode;
  vazio?: (dados: T) => boolean;
  textoVazio?: string;
  children: (dados: T) => ReactNode;
}) {
  if (recurso.status === 'carregando') {
    return (
      <div role="status" aria-live="polite">
        <span className="sr-only">Carregando…</span>
        {esqueleto}
      </div>
    );
  }
  if (recurso.status === 'erro') return <ErroBloco recurso={recurso} />;
  if (vazio?.(recurso.dados)) return <Vazio texto={textoVazio} />;
  return <>{children(recurso.dados)}</>;
}

/** Valor em reais com o "R$" menor, para caber nos cartões estreitos. */
export function Dinheiro({
  centavos,
  className = '',
  simboloClassName = 'text-[0.7em] font-medium',
}: {
  centavos: number;
  className?: string;
  simboloClassName?: string;
}) {
  return (
    <span className={`tabular-nums ${className}`}>
      <span className={simboloClassName}>R$</span>&nbsp;{formatarValor(centavos)}
    </span>
  );
}
