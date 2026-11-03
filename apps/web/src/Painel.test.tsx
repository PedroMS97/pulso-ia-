import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { describe, expect, it, vi } from 'vitest';
import { App } from './App';
import { estadoMock, server } from './test/setup';

const brl = (texto: string) => new RegExp(texto.replace(/ /g, '[\\s\\u00a0]'));

function abrirPainel(tipo: 'servico' | 'comercio' = 'servico') {
  estadoMock.definirSessao(tipo);
  return render(<App />);
}

describe('estados de carregando, vazio e erro', () => {
  it('mostra esqueletos enquanto carrega e depois os dados', async () => {
    abrirPainel();
    expect(screen.getAllByRole('status').length).toBeGreaterThan(3);
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Studio Bela Vista' }),
    ).toBeVisible();
    expect(await screen.findByText('Ana Lima', { selector: 'p' })).toBeVisible();
    await waitFor(() => expect(screen.queryAllByRole('status')).toHaveLength(0));
  });

  it('mostra "Nenhuma venda neste período ainda" quando não há vendas', async () => {
    server.use(
      http.get('*/painel/serie', () =>
        HttpResponse.json({
          periodo: 'hoje',
          granularidade: 'hora',
          pontos: [],
          metaDiariaCentavos: null,
        }),
      ),
      http.get('*/painel/metodos', () =>
        HttpResponse.json({
          periodo: 'hoje',
          totalCentavos: 0,
          metodos: ['pix', 'cartao', 'dinheiro'].map((metodo) => ({
            metodo,
            totalCentavos: 0,
            quantidade: 0,
            percentual: 0,
          })),
        }),
      ),
      http.get('*/painel/ranking', () =>
        HttpResponse.json({ periodo: 'hoje', por: 'item', itens: [] }),
      ),
    );
    abrirPainel();
    await waitFor(() =>
      expect(
        screen.getAllByText('Nenhuma venda neste período ainda').length,
      ).toBeGreaterThanOrEqual(3),
    );
  });

  it('mostra erro com "Tentar de novo" e recupera ao clicar', async () => {
    let falhar = true;
    server.use(
      http.get('*/painel/metodos', () => {
        if (falhar) {
          return HttpResponse.json(
            { erro: 'interno', mensagem: 'Erro ao carregar as formas de pagamento.' },
            { status: 500 },
          );
        }
        return undefined; // segue para o handler padrão
      }),
    );
    abrirPainel();
    const alerta = await screen.findByRole('alert');
    expect(alerta).toHaveTextContent('Erro ao carregar as formas de pagamento.');
    falhar = false;
    await userEvent.click(within(alerta).getByRole('button', { name: 'Tentar de novo' }));
    expect(await screen.findByText('Pix')).toBeVisible();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('trocar o filtro de período busca os dados do novo período', async () => {
    const periodos: string[] = [];
    server.events.on('request:start', ({ request }) => {
      const u = new URL(request.url);
      if (u.pathname === '/painel/resumo') periodos.push(u.searchParams.get('periodo')!);
    });
    abrirPainel();
    await screen.findByRole('heading', { level: 1, name: 'Studio Bela Vista' });
    const botao = screen.getByRole('button', { name: '7 dias' });
    expect(screen.getByRole('button', { name: 'Hoje' })).toHaveAttribute('aria-pressed', 'true');
    await userEvent.click(botao);
    expect(botao).toHaveAttribute('aria-pressed', 'true');
    await waitFor(() => expect(periodos).toContain('7d'));
    server.events.removeAllListeners();
  });
});

describe('tipo de loja', () => {
  it('serviço mostra ranking por profissional com comissão e "Faltas"', async () => {
    abrirPainel('servico');
    expect(await screen.findByRole('heading', { name: 'Ranking por profissional' })).toBeVisible();
    expect(await screen.findByText(/comissão 40%/)).toBeVisible();
    expect(screen.getByText('Faltas')).toBeVisible();
  });

  it('comércio não mostra ranking por profissional e mostra a meta em %', async () => {
    abrirPainel('comercio');
    expect(await screen.findByText('Moda Centro')).toBeVisible();
    expect(
      screen.queryByRole('heading', { name: 'Ranking por profissional' }),
    ).not.toBeInTheDocument();
    expect(screen.queryByText('Faltas')).not.toBeInTheDocument();
    expect((await screen.findAllByText('Meta do mês')).length).toBeGreaterThan(0);
  });

  it('rodapé tem a assinatura e o gráfico tem descrição acessível', async () => {
    abrirPainel();
    expect(screen.getByText('Pulso, uma automação da Kernex')).toBeVisible();
    const grafico = await screen.findByRole('img', { name: /Faturamento por hora/ });
    expect(grafico).toHaveAccessibleDescription(/total de R\$/);
  });
});

describe('exclusão de lançamento', () => {
  const ABRIR = /^Excluir venda: Corte feminino, R\$\s85,00/;

  it('pede confirmação na própria linha, sem usar window.confirm', async () => {
    const confirmar = vi.spyOn(window, 'confirm');
    abrirPainel();
    await userEvent.click(await screen.findByRole('button', { name: ABRIR }));
    expect(confirmar).not.toHaveBeenCalled();
    const grupo = screen.getByRole('group', { name: /Confirmar exclusão/ });
    expect(grupo).toHaveTextContent('Excluir esta venda de');
    expect(within(grupo).getByRole('button', { name: 'Cancelar' })).toHaveFocus();
    confirmar.mockRestore();
  });

  it('cancelar mantém a venda e devolve o foco', async () => {
    abrirPainel();
    await userEvent.click(await screen.findByRole('button', { name: ABRIR }));
    await userEvent.click(screen.getByRole('button', { name: 'Cancelar' }));
    expect(screen.queryByRole('group', { name: /Confirmar exclusão/ })).not.toBeInTheDocument();
    expect(estadoMock.vendas).toHaveLength(8);
    await waitFor(() => expect(screen.getByRole('button', { name: ABRIR })).toHaveFocus());
  });

  it('confirmar chama DELETE, remove da lista e recarrega o resumo', async () => {
    const chamadas: string[] = [];
    server.events.on('request:start', ({ request }) => {
      chamadas.push(`${request.method} ${new URL(request.url).pathname}`);
    });
    abrirPainel();
    const ocorrencias = (c: string) => chamadas.filter((x) => x === c).length;
    await userEvent.click(await screen.findByRole('button', { name: ABRIR }));
    const resumosAntes = ocorrencias('GET /painel/resumo');
    await userEvent.click(screen.getByRole('button', { name: 'Sim, excluir' }));

    await waitFor(() =>
      expect(screen.queryByRole('button', { name: ABRIR })).not.toBeInTheDocument(),
    );
    expect(estadoMock.vendas).toHaveLength(7);
    expect(chamadas.some((c) => c.startsWith('DELETE /painel/vendas/'))).toBe(true);
    await waitFor(() => expect(ocorrencias('GET /painel/resumo')).toBeGreaterThan(resumosAntes));
    server.events.removeAllListeners();
  });

  it('mostra mensagem quando a exclusão falha e mantém a venda', async () => {
    server.use(
      http.delete('*/painel/vendas/:id', () =>
        HttpResponse.json(
          { erro: 'interno', mensagem: 'Não deu para excluir agora.' },
          { status: 500 },
        ),
      ),
    );
    abrirPainel();
    await userEvent.click(await screen.findByRole('button', { name: ABRIR }));
    await userEvent.click(screen.getByRole('button', { name: 'Sim, excluir' }));
    expect(await screen.findByText('Não deu para excluir agora.')).toBeVisible();
    expect(screen.getByRole('button', { name: 'Sim, excluir' })).toBeEnabled();
    expect(estadoMock.vendas).toHaveLength(8);
  });
});

describe('formatação', () => {
  it('usa pt-BR e BRL', async () => {
    abrirPainel();
    await screen.findByText('Ana Lima', { selector: 'p' });
    // lançamento de R$ 85,00 (8500 centavos) às 3 da tarde ou outra hora, em America/Sao_Paulo
    expect(screen.getAllByText(brl('R\\$ 85,00')).length).toBeGreaterThan(0);
  });
});
