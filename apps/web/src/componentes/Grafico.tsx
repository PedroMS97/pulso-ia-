import { useLayoutEffect, useRef, useState } from 'react';
import type { SerieResposta } from '@pulso/shared';
import { formatarBRL, formatarEixo } from '../format';

/** Largura usada antes da primeira medição (e nos testes, sem ResizeObserver). */
const L_PADRAO = 340;
/** Espaço mínimo por rótulo do eixo X, em px. */
const ESPACO_ROTULO = 32;
const MARGEM = { e: 42, d: 8, t: 14, b: 26 };
const COR_BARRA = '#2557E6';
const COR_HOJE = '#FF5A4E';
const COR_FECHADO = '#CBD5E1';

/** Teto "redondo" (1, 2, 2,5, 5 ou 10 × 10^k) para a escala do eixo Y. */
export function tetoEscala(max: number): number {
  if (max <= 0) return 1;
  const exp = 10 ** Math.floor(Math.log10(max));
  const m = max / exp;
  const nice = m <= 1 ? 1 : m <= 2 ? 2 : m <= 2.5 ? 2.5 : m <= 5 ? 5 : 10;
  return nice * exp;
}

export function descricaoSerie(serie: SerieResposta): string {
  const { pontos, metaDiariaCentavos } = serie;
  const unidade = serie.granularidade === 'hora' ? 'hora' : 'dia';
  const total = pontos.reduce((s, p) => s + p.totalCentavos, 0);
  const maior = pontos.reduce((m, p) => (p.totalCentavos > m.totalCentavos ? p : m), pontos[0]!);
  const atual = pontos.find((p) => p.atual);
  const partes = [
    `Faturamento por ${unidade}, total de ${formatarBRL(total)}.`,
    `Maior valor: ${maior.rotulo}, ${formatarBRL(maior.totalCentavos)}.`,
  ];
  if (atual) partes.push(`Hoje (${atual.rotulo}): ${formatarBRL(atual.totalCentavos)}.`);
  if (metaDiariaCentavos) partes.push(`Meta diária: ${formatarBRL(metaDiariaCentavos)}.`);
  return partes.join(' ');
}

/** Largura do elemento em px, acompanhando redimensionamentos (rotação, janela). */
function useLargura<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [largura, setLargura] = useState(L_PADRAO);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const medir = (w: number) => {
      if (w > 0) setLargura(Math.round(w));
    };
    medir(el.getBoundingClientRect().width);
    const obs = new ResizeObserver(([e]) => medir(e?.contentRect.width ?? 0));
    obs.observe(el);
    return () => obs.disconnect();
  }, []);
  return [ref, largura] as const;
}

export function Grafico({ serie, idBase }: { serie: SerieResposta; idBase: string }) {
  const [ref, L] = useLargura<HTMLDivElement>();
  // Em telas largas o gráfico cresce na largura, mas a altura sobe pouco: barras proporcionais.
  const A = L < 480 ? 200 : L < 800 ? 240 : 260;
  const { pontos, metaDiariaCentavos } = serie;
  const n = pontos.length;
  const maxValor = Math.max(...pontos.map((p) => p.totalCentavos), metaDiariaCentavos ?? 0);
  const teto = tetoEscala(maxValor);
  const largura = L - MARGEM.e - MARGEM.d;
  const altura = A - MARGEM.t - MARGEM.b;
  const y = (v: number) => MARGEM.t + altura * (1 - v / teto);
  // Quantos rótulos cabem no eixo X nesta largura (no celular: ~9; no desktop, todos).
  const passo = Math.max(1, Math.ceil(n / Math.max(6, Math.floor(largura / ESPACO_ROTULO))));
  const idxAtual = pontos.findIndex((p) => p.atual);
  const slot = largura / n;
  const larguraBarra = Math.min(slot * 0.66, 28);
  const ticks = [0, teto / 2, teto];
  const unidade = serie.granularidade === 'hora' ? 'hora' : 'dia';

  return (
    <div ref={ref}>
      <svg
        viewBox={`0 0 ${L} ${A}`}
        role="img"
        aria-labelledby={`${idBase}-t`}
        aria-describedby={`${idBase}-d`}
        width={L}
        height={A}
        className="block h-auto w-full"
      >
        <title id={`${idBase}-t`}>{`Faturamento por ${unidade}`}</title>
        <desc id={`${idBase}-d`}>{descricaoSerie(serie)}</desc>

        {ticks.map((v) => (
          <g key={v}>
            <line
              x1={MARGEM.e}
              x2={L - MARGEM.d}
              y1={y(v)}
              y2={y(v)}
              stroke={v === 0 ? '#94A3B8' : '#E2E8F0'}
              strokeWidth={1}
            />
            <text x={MARGEM.e - 6} y={y(v) + 4} textAnchor="end" fontSize={11} fill="#475569">
              {formatarEixo(v)}
            </text>
          </g>
        ))}

        {pontos.map((p, i) => {
          const cx = MARGEM.e + slot * (i + 0.5);
          const h = p.fechado
            ? 3
            : p.totalCentavos > 0
              ? Math.max(2, y(0) - y(p.totalCentavos))
              : 0;
          const cor = p.atual ? COR_HOJE : p.fechado ? COR_FECHADO : COR_BARRA;
          const mostrarRotulo =
            p.atual ||
            (i % passo === 0 && (idxAtual < 0 || Math.abs(i - idxAtual) >= Math.ceil(passo / 2)));
          return (
            <g key={p.inicio}>
              {h > 0 ? (
                <rect
                  x={cx - larguraBarra / 2}
                  y={y(0) - h}
                  width={larguraBarra}
                  height={h}
                  rx={Math.min(5, larguraBarra / 2)}
                  fill={cor}
                  opacity={p.atual ? 1 : 0.9}
                />
              ) : null}
              {mostrarRotulo ? (
                <text
                  x={cx}
                  y={A - 8}
                  textAnchor="middle"
                  fontSize={11}
                  fontWeight={p.atual ? 700 : 400}
                  fill={p.fechado ? '#64748B' : '#334155'}
                >
                  {p.rotulo}
                </text>
              ) : null}
            </g>
          );
        })}

        {metaDiariaCentavos ? (
          <g>
            <line
              x1={MARGEM.e}
              x2={L - MARGEM.d}
              y1={y(metaDiariaCentavos)}
              y2={y(metaDiariaCentavos)}
              stroke="#0F172A"
              strokeWidth={1.5}
              strokeDasharray="5 4"
            />
            <text
              x={L - MARGEM.d}
              y={y(metaDiariaCentavos) - 5}
              textAnchor="end"
              fontSize={11}
              fontWeight={600}
              fill="#0F172A"
              stroke="#FFFFFF"
              strokeWidth={3}
              paintOrder="stroke"
            >
              Meta {formatarEixo(metaDiariaCentavos)}
            </text>
          </g>
        ) : null}
      </svg>

      <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-700">
        <li className="flex items-center gap-1.5">
          <span aria-hidden="true" className="inline-block size-2.5 rounded-sm bg-hoje" />
          {serie.granularidade === 'hora' ? 'Hora atual' : 'Hoje'}
        </li>
        <li className="flex items-center gap-1.5">
          <span aria-hidden="true" className="inline-block size-2.5 rounded-sm bg-primaria" />
          Anteriores
        </li>
        {metaDiariaCentavos ? (
          <li className="flex items-center gap-1.5 tabular-nums">
            <span
              aria-hidden="true"
              className="inline-block w-4 border-t-2 border-dashed border-slate-900"
            />
            Meta diária {formatarBRL(metaDiariaCentavos)}
          </li>
        ) : null}
        <li className="text-slate-600">Eixo em R$</li>
      </ul>
    </div>
  );
}
