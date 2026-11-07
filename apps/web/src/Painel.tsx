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

  const servico = loja?.tipo === 'servico';

  /*
   * Layout por largura de tela:
   * - celular (< 768 px): uma coluna, na ordem da spec;
   * - tablet (md, 768 px+): duas colunas;
   * - desktop (lg, 1024 px+): grade de 12 colunas, gráfico ao lado das formas de pagamento
   *   e os rankings lado a lado.
   * A ordem no DOM é a mesma em todas as larguras (leitor de tela e teclado não mudam).
   */
  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-md flex-col px-4 pt-5 pb-8 sm:max-w-2xl sm:px-6 sm:pt-8 md:max-w-3xl lg:max-w-6xl lg:px-8 xl:max-w-7xl">
      <header className="lg:flex lg:items-end lg:justify-between lg:gap-6">
        <div className="min-w-0">
          <p className="text-sm font-semibold text-primaria">Pulso</p>
          <h1 className="mt-0.5 min-h-8 truncate text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
            {loja ? loja.nome : 'Painel de vendas'}
          </h1>
        </div>
        <div
          role="group"
          aria-label="Período"
          className="mt-4 grid grid-cols-3 gap-1 rounded-2xl bg-white p-1 shadow-cartao sm:max-w-sm lg:mt-0 lg:w-80 lg:shrink-0"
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

      <main className="mt-4 grid flex-1 grid-cols-1 content-start gap-4 sm:mt-6 md:grid-cols-2 lg:grid-cols-12 lg:gap-5">
        <div className="md:col-span-2 lg:col-span-12">
          <VisaoGeral resumo={resumo} periodo={periodo} />
        </div>
        <div className="md:col-span-2 lg:col-span-8">
          <BlocoGrafico periodo={periodo} />
        </div>
        <div className="lg:col-span-4">
          <BlocoMetodos periodo={periodo} />
        </div>
        {servico ? (
          <div className="lg:col-span-4">
            <BlocoProfissionais periodo={periodo} />
          </div>
        ) : null}
        <div className={servico ? 'lg:col-span-4' : 'lg:col-span-6'}>
          <BlocoItens periodo={periodo} servico={servico} />
        </div>
        <div className={servico ? 'lg:col-span-4' : 'md:col-span-2 lg:col-span-6'}>
          <BlocoMeta resumo={resumo} />
        </div>
        <div className="md:col-span-2 lg:col-span-12">
          <BlocoLancamentos versao={versao} aoExcluir={() => setVersao((v) => v + 1)} />
        </div>
      </main>

      <footer className="mt-8 text-center text-xs text-slate-600">
        Pulso, uma automação da Kernex
      </footer>
    </div>
  );
}
