import { useRef, useState } from 'react';
import type { VendaPainel, VendasResposta } from '@pulso/shared';
import { ApiError, buscarVendas, excluirVenda } from '../api';
import { formatarBRL, formatarHora } from '../format';
import { SessaoContext, useRecurso } from '../useRecurso';
import { Cartao, Estados, Esqueleto } from './base';
import { useContext } from 'react';

const METODO = { pix: 'Pix', cartao: 'Cartão', dinheiro: 'Dinheiro' } as const;

function Linha({ venda, aoExcluida }: { venda: VendaPainel; aoExcluida: (id: string) => void }) {
  const { expirar } = useContext(SessaoContext);
  const [confirmando, setConfirmando] = useState(false);
  const [excluindo, setExcluindo] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const botaoExcluir = useRef<HTMLButtonElement>(null);

  const resumo = `${venda.descricao}, ${formatarBRL(venda.valorCentavos)}`;

  async function confirmar() {
    setExcluindo(true);
    setErro(null);
    try {
      await excluirVenda(venda.id);
      aoExcluida(venda.id);
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) return expirar();
      setErro(e instanceof Error ? e.message : 'Não foi possível excluir a venda. Tente de novo.');
      setExcluindo(false);
    }
  }

  function cancelar() {
    setConfirmando(false);
    setErro(null);
    // devolve o foco ao botão que abriu a confirmação (ele volta a existir no próximo render)
    setTimeout(() => botaoExcluir.current?.focus(), 0);
  }

  return (
    <li className="border-t border-slate-100 py-3 first:border-t-0 lg:[&:nth-child(2)]:border-t-0">
      <div className="flex items-center gap-3">
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-semibold text-slate-900">{venda.descricao}</p>
          <p className="text-xs text-slate-600 tabular-nums">
            {formatarHora(venda.registradaEm)} · {METODO[venda.metodo]}
            {venda.profissional ? ` · ${venda.profissional.nome}` : ''}
          </p>
        </div>
        <p className="text-sm font-bold text-slate-900 tabular-nums">
          {formatarBRL(venda.valorCentavos)}
        </p>
        {!confirmando ? (
          <button
            ref={botaoExcluir}
            type="button"
            onClick={() => setConfirmando(true)}
            aria-label={`Excluir venda: ${resumo}`}
            className="grid size-11 shrink-0 place-items-center rounded-xl text-slate-700 hover:bg-slate-100"
          >
            <svg
              aria-hidden="true"
              viewBox="0 0 24 24"
              className="size-5"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M3 6h18M8 6V4h8v2M6 6l1 14h10l1-14M10 11v5M14 11v5" />
            </svg>
          </button>
        ) : null}
      </div>

      {confirmando ? (
        <div
          role="group"
          aria-label={`Confirmar exclusão de ${resumo}`}
          className="mt-3 rounded-2xl bg-red-50 p-3"
        >
          <p className="text-sm font-medium text-red-900">
            Excluir esta venda de {formatarBRL(venda.valorCentavos)}?
          </p>
          {erro ? (
            <p role="alert" className="mt-2 text-sm text-red-900">
              {erro}
            </p>
          ) : null}
          <div className="mt-3 flex gap-2">
            <button
              type="button"
              onClick={confirmar}
              disabled={excluindo}
              className="min-h-11 flex-1 rounded-xl bg-red-700 px-3 text-sm font-semibold text-white disabled:opacity-70"
            >
              {excluindo ? 'Excluindo…' : 'Sim, excluir'}
            </button>
            <button
              type="button"
              onClick={cancelar}
              disabled={excluindo}
              autoFocus
              className="min-h-11 flex-1 rounded-xl bg-white px-3 text-sm font-semibold text-slate-900 ring-1 ring-slate-300"
            >
              Cancelar
            </button>
          </div>
        </div>
      ) : null}
    </li>
  );
}

export function BlocoLancamentos({ versao, aoExcluir }: { versao: number; aoExcluir: () => void }) {
  const vendas = useRecurso<VendasResposta>('vendas', (s) => buscarVendas(20, s), versao);
  const [removidas, setRemovidas] = useState<string[]>([]);

  return (
    <Cartao id="t-lancamentos" titulo="Últimos lançamentos">
      <Estados
        recurso={vendas}
        esqueleto={<Esqueleto className="h-48" />}
        vazio={(d) => d.vendas.filter((v) => !removidas.includes(v.id)).length === 0}
        textoVazio="Nenhuma venda registrada ainda"
      >
        {(d) => (
          <ul className="lg:grid lg:grid-cols-2 lg:gap-x-10">
            {d.vendas
              .filter((v) => !removidas.includes(v.id))
              .map((v) => (
                <Linha
                  key={v.id}
                  venda={v}
                  aoExcluida={(id) => {
                    setRemovidas((r) => [...r, id]);
                    aoExcluir();
                  }}
                />
              ))}
          </ul>
        )}
      </Estados>
    </Cartao>
  );
}
