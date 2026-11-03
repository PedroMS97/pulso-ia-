import { useState } from 'react';
import type { Periodo, ResumoResposta } from '@pulso/shared';
import { buscarResumo, PERIODOS } from './api';
import {
  BlocoGrafico,
  BlocoItens,
  BlocoMeta,
  BlocoMetodos,
  BlocoProfissionais,
  VisaoGeral,
} from './componentes/Blocos';
import { BlocoLancamentos } from './componentes/Lancamentos';
import { useRecurso } from './useRecurso';

const ROTULO: Record<Periodo, string> = { hoje: 'Hoje', '7d': '7 dias', mes: 'Mês' };

export function Painel() {
  const [periodo, setPeriodo] = useState<Periodo>('hoje');
  const [versao, setVersao] = useState(0);

  const resumo = useRecurso<ResumoResposta>(
    `resumo:${periodo}`,
    (s) => buscarResumo(periodo, s),
    versao,
  );
  const loja = resumo.status === 'ok' ? resumo.dados.loja : null;

  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-md flex-col px-4 pt-5 pb-8">
      <header>
        <p className="text-sm font-semibold text-primaria">Pulso</p>
        <h1 className="mt-0.5 min-h-8 text-2xl font-bold tracking-tight text-slate-900">
          {loja ? loja.nome : 'Painel de vendas'}
        </h1>
        <div
          role="group"
          aria-label="Período"
          className="mt-4 grid grid-cols-3 gap-1 rounded-2xl bg-white p-1 shadow-cartao"
        >
          {PERIODOS.map((p) => (
            <button
              key={p}
              type="button"
              aria-pressed={p === periodo}
              onClick={() => setPeriodo(p)}
              className={`min-h-11 rounded-xl text-sm font-semibold ${
                p === periodo ? 'bg-primaria text-white' : 'text-slate-700 hover:bg-slate-100'
              }`}
            >
              {ROTULO[p]}
            </button>
          ))}
        </div>
      </header>

      <main className="mt-4 flex flex-1 flex-col gap-4">
        <VisaoGeral resumo={resumo} periodo={periodo} />
        <BlocoGrafico periodo={periodo} />
        <BlocoMetodos periodo={periodo} />
        {loja?.tipo === 'servico' ? <BlocoProfissionais periodo={periodo} /> : null}
        <BlocoItens periodo={periodo} servico={loja?.tipo === 'servico'} />
        <BlocoMeta resumo={resumo} />
        <BlocoLancamentos versao={versao} aoExcluir={() => setVersao((v) => v + 1)} />
      </main>

      <footer className="mt-8 text-center text-xs text-slate-600">
        Pulso, uma automação da Kernex
      </footer>
    </div>
  );
}
