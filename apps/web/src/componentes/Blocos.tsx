import type {
  MetodoPagamento,
  MetodosResposta,
  Periodo,
  RankingResposta,
  ResumoResposta,
  SerieResposta,
} from '@pulso/shared';
import { buscarMetodos, buscarRanking, buscarSerie } from '../api';
import { formatarBRL, formatarPct } from '../format';
import { useRecurso, type Recurso } from '../useRecurso';
import { Cartao, Dinheiro, Estados, Esqueleto } from './base';
import { Grafico } from './Grafico';

const COMPARACAO: Record<Periodo, string> = {
  hoje: 'vs. mesmo dia da semana passada',
  '7d': 'vs. 7 dias anteriores',
  mes: 'vs. mês anterior',
};

function Variacao({ pct, periodo }: { pct: number | null; periodo: Periodo }) {
  if (pct === null) {
    return <p className="mt-2 text-sm text-white">Sem período anterior para comparar</p>;
  }
  const sobe = pct >= 0;
  return (
    <p className="mt-2 flex flex-wrap items-center gap-2 text-sm text-white">
      <span
        className={`inline-flex items-center gap-1 rounded-full bg-white px-2.5 py-1 text-xs font-bold tabular-nums ${sobe ? 'text-green-800' : 'text-red-800'}`}
      >
        <span aria-hidden="true">{sobe ? '▲' : '▼'}</span>
        <span className="sr-only">{sobe ? 'Alta de' : 'Queda de'}</span>
        {formatarPct(Math.abs(pct))}
      </span>
      {COMPARACAO[periodo]}
    </p>
  );
}

function Kpi({ rotulo, children }: { rotulo: string; children: React.ReactNode }) {
  // Abaixo de 375 px (celulares pequenos) vira linha: rótulo à esquerda, valor à direita.
  // Acima disso, o valor encolhe com a largura do cartão (cqi) em vez de quebrar linha.
  return (
    <div className="@container flex min-w-0 flex-col justify-between rounded-2xl bg-white p-3 shadow-cartao max-[374px]:flex-row max-[374px]:items-center max-[374px]:gap-3 sm:p-4 lg:p-5">
      <dt className="text-xs text-slate-600 sm:text-sm">{rotulo}</dt>
      <dd className="mt-1 text-[min(1.125rem,18cqi)] font-bold whitespace-nowrap text-slate-900 tabular-nums max-[374px]:mt-0 max-[374px]:text-base sm:text-xl lg:text-2xl">
        {children}
      </dd>
    </div>
  );
}

export function VisaoGeral({
  resumo,
  periodo,
}: {
  resumo: Recurso<ResumoResposta>;
  periodo: Periodo;
}) {
  return (
    <section aria-labelledby="t-resumo" className="space-y-3">
      <h2 id="t-resumo" className="sr-only">
        Resumo do período
      </h2>
      <Estados
        recurso={resumo}
        esqueleto={
          <div className="space-y-3 lg:grid lg:grid-cols-12 lg:gap-5 lg:space-y-0">
            <Esqueleto className="h-36 rounded-3xl lg:col-span-5" />
            <div className="grid grid-cols-3 gap-2 sm:gap-3 lg:col-span-7 lg:gap-5">
              <Esqueleto className="h-20 rounded-2xl" />
              <Esqueleto className="h-20 rounded-2xl" />
              <Esqueleto className="h-20 rounded-2xl" />
            </div>
          </div>
        }
      >
        {(r) => (
          <div className="space-y-3 lg:grid lg:grid-cols-12 lg:gap-5 lg:space-y-0">
            <div className="flex flex-col justify-center rounded-3xl bg-primaria p-5 text-white shadow-cartao sm:p-6 lg:col-span-5">
              <p className="text-sm font-medium text-white">Faturamento</p>
              <p className="mt-1 text-4xl font-bold tracking-tight tabular-nums sm:text-5xl">
                {formatarBRL(r.faturamentoCentavos)}
              </p>
              {r.quantidade === 0 ? (
                <p className="mt-2 text-sm text-white">Nenhuma venda neste período ainda</p>
              ) : (
                <Variacao pct={r.variacaoFaturamentoPct} periodo={periodo} />
              )}
            </div>
            <dl className="grid grid-cols-3 gap-2 max-[374px]:grid-cols-1 sm:gap-3 lg:col-span-7 lg:gap-5">
              <Kpi rotulo={r.loja.tipo === 'servico' ? 'Atendimentos' : 'Vendas'}>
                {r.quantidade}
              </Kpi>
              <Kpi rotulo="Ticket médio">
                <Dinheiro centavos={r.ticketMedioCentavos} />
              </Kpi>
              {r.loja.tipo === 'servico' ? (
                <Kpi rotulo="Faltas">
                  <span aria-label="Sem dados">—</span>
                </Kpi>
              ) : (
                <Kpi rotulo="Meta do mês">
                  {r.meta.percentual === null ? '—' : formatarPct(Math.round(r.meta.percentual))}
                </Kpi>
              )}
            </dl>
          </div>
        )}
      </Estados>
    </section>
  );
}

export function BlocoGrafico({ periodo }: { periodo: Periodo }) {
  const serie = useRecurso<SerieResposta>(`serie:${periodo}`, (s) => buscarSerie(periodo, s));
  return (
    <Cartao id="t-grafico" titulo={periodo === 'hoje' ? 'Vendas por hora' : 'Vendas por dia'}>
      <Estados
        recurso={serie}
        esqueleto={<Esqueleto className="h-48" />}
        vazio={(s) => s.pontos.length === 0 || s.pontos.every((p) => p.totalCentavos === 0)}
      >
        {(s) => <Grafico serie={s} idBase="grafico" />}
      </Estados>
    </Cartao>
  );
}

const METODO: Record<MetodoPagamento, { nome: string; cor: string }> = {
  pix: { nome: 'Pix', cor: '#2557E6' },
  cartao: { nome: 'Cartão', cor: '#7C3AED' },
  dinheiro: { nome: 'Dinheiro', cor: '#0B8A5F' },
};

export function BlocoMetodos({ periodo }: { periodo: Periodo }) {
  const metodos = useRecurso<MetodosResposta>(`metodos:${periodo}`, (s) =>
    buscarMetodos(periodo, s),
  );
  return (
    <Cartao id="t-metodos" titulo="Formas de pagamento">
      <Estados
        recurso={metodos}
        esqueleto={<Esqueleto className="h-32" />}
        vazio={(m) => m.totalCentavos === 0}
      >
        {(m) => (
          <>
            <div aria-hidden="true" className="flex h-3 gap-0.5 overflow-hidden rounded-full">
              {m.metodos
                .filter((x) => x.percentual > 0)
                .map((x) => (
                  <span
                    key={x.metodo}
                    style={{ width: `${x.percentual}%`, background: METODO[x.metodo].cor }}
                  />
                ))}
            </div>
            <ul className="mt-4 space-y-3">
              {m.metodos.map((x) => (
                <li key={x.metodo} className="flex items-center justify-between gap-3 text-sm">
                  <span className="flex items-center gap-2 text-slate-800">
                    <span
                      aria-hidden="true"
                      className="size-3 rounded-full"
                      style={{ background: METODO[x.metodo].cor }}
                    />
                    {METODO[x.metodo].nome}
                  </span>
                  <span className="tabular-nums">
                    <span className="font-semibold text-slate-900">
                      {formatarBRL(x.totalCentavos)}
                    </span>
                    <span className="ml-2 text-slate-600">{formatarPct(x.percentual)}</span>
                  </span>
                </li>
              ))}
            </ul>
          </>
        )}
      </Estados>
    </Cartao>
  );
}

function Posicao({ n }: { n: number }) {
  return (
    <span
      aria-hidden="true"
      className="grid size-7 shrink-0 place-items-center rounded-full bg-slate-100 text-xs font-bold text-slate-700"
    >
      {n}
    </span>
  );
}

export function BlocoProfissionais({ periodo }: { periodo: Periodo }) {
  const r = useRecurso<RankingResposta>(`prof:${periodo}`, (s) =>
    buscarRanking(periodo, 'profissional', 5, s),
  );
  return (
    <Cartao id="t-prof" titulo="Ranking por profissional">
      <Estados
        recurso={r}
        esqueleto={<Esqueleto className="h-36" />}
        vazio={(d) => d.itens.length === 0}
      >
        {(d) => (
          <ol className="space-y-4">
            {d.itens.map((p, i) => (
              <li key={p.profissionalId ?? p.nome} className="flex items-center gap-3">
                <Posicao n={i + 1} />
                <div className="min-w-0 flex-1">
                  <div className="flex items-baseline justify-between gap-3">
                    <p className="min-w-0 truncate text-sm font-semibold text-slate-900">
                      {p.nome}
                    </p>
                    <p className="shrink-0 text-sm font-bold text-slate-900 tabular-nums">
                      {formatarBRL(p.totalCentavos)}
                    </p>
                  </div>
                  <p className="text-xs text-slate-600">
                    {p.quantidade} {p.quantidade === 1 ? 'atendimento' : 'atendimentos'}
                    {p.comissaoCentavos !== null ? (
                      <span className="tabular-nums">
                        {' '}
                        · comissão {p.comissaoPct}% = {formatarBRL(p.comissaoCentavos)}
                      </span>
                    ) : null}
                  </p>
                </div>
              </li>
            ))}
          </ol>
        )}
      </Estados>
    </Cartao>
  );
}

export function BlocoItens({ periodo, servico }: { periodo: Periodo; servico: boolean }) {
  const r = useRecurso<RankingResposta>(`item:${periodo}`, (s) =>
    buscarRanking(periodo, 'item', 5, s),
  );
  return (
    <Cartao id="t-itens" titulo={servico ? 'Serviços mais vendidos' : 'Produtos mais vendidos'}>
      <Estados
        recurso={r}
        esqueleto={<Esqueleto className="h-36" />}
        vazio={(d) => d.itens.length === 0}
      >
        {(d) => {
          const maior = Math.max(...d.itens.map((i) => i.totalCentavos), 1);
          return (
            <ol className="space-y-4">
              {d.itens.map((it, i) => (
                <li key={it.nome}>
                  <div className="flex items-center gap-3">
                    <Posicao n={i + 1} />
                    <p className="min-w-0 flex-1 truncate text-sm font-semibold text-slate-900">
                      {it.nome}
                    </p>
                    <p className="text-sm font-bold text-slate-900 tabular-nums">
                      {formatarBRL(it.totalCentavos)}
                    </p>
                  </div>
                  <div aria-hidden="true" className="mt-2 ml-10 h-1.5 rounded-full bg-slate-100">
                    <div
                      className="h-full rounded-full bg-primaria"
                      style={{ width: `${(it.totalCentavos / maior) * 100}%` }}
                    />
                  </div>
                  <p className="mt-1 ml-10 text-xs text-slate-600 tabular-nums">
                    {it.quantidade} {it.quantidade === 1 ? 'venda' : 'vendas'}
                  </p>
                </li>
              ))}
            </ol>
          );
        }}
      </Estados>
    </Cartao>
  );
}

export function BlocoMeta({ resumo }: { resumo: Recurso<ResumoResposta> }) {
  return (
    <Cartao id="t-meta" titulo="Meta do mês">
      <Estados
        recurso={resumo}
        esqueleto={<Esqueleto className="h-28" />}
        vazio={(r) => r.meta.metaMensalCentavos === 0}
        textoVazio="Nenhuma meta definida para este mês"
      >
        {({ meta }) => {
          const pct = meta.percentual ?? 0;
          return (
            <>
              <div className="flex items-end justify-between gap-3">
                <p className="text-3xl font-bold text-slate-900 tabular-nums">
                  {formatarPct(Math.round(pct))}
                </p>
                <p className="pb-1 text-right text-xs text-slate-600 tabular-nums">
                  {formatarBRL(meta.realizadoMesCentavos)} de {formatarBRL(meta.metaMensalCentavos)}
                </p>
              </div>
              <div
                role="progressbar"
                aria-label="Progresso da meta do mês"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={Math.min(100, Math.round(pct))}
                className="mt-3 h-3 overflow-hidden rounded-full bg-slate-100"
              >
                <div
                  className="h-full rounded-full bg-primaria"
                  style={{ width: `${Math.min(100, pct)}%` }}
                />
              </div>
              <p className="mt-3 text-sm text-slate-700 tabular-nums">
                {meta.faltaPorDiaCentavos === null
                  ? pct >= 100
                    ? 'Meta batida. Parabéns!'
                    : 'Sem dias abertos restantes neste mês'
                  : `Faltam ${formatarBRL(meta.faltaPorDiaCentavos)} por dia`}
                {meta.diasAbertosRestantes > 0
                  ? ` · ${meta.diasAbertosRestantes} ${meta.diasAbertosRestantes === 1 ? 'dia aberto restante' : 'dias abertos restantes'}`
                  : ''}
              </p>
            </>
          );
        }}
      </Estados>
    </Cartao>
  );
}
