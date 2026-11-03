import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { describe, expect, it, vi } from 'vitest';
import { App } from './App';
import { estadoMock, server } from './test/setup';

const TEXTO_EXPIRADO = 'Este link expirou. Mande painel no WhatsApp para receber outro.';
const textoDe = (el: HTMLElement) => el.textContent?.replace(/\s+/g, ' ').trim();

function irPara(caminho: string) {
  window.history.replaceState(null, '', caminho);
}

describe('/p/:token', () => {
  it('troca o token pela sessão (POST com credentials) e redireciona para / sem expor o token', async () => {
    let corpo: unknown;
    const fetchReal = globalThis.fetch;
    let credenciais: RequestCredentials | undefined;
    const espiao = vi.spyOn(globalThis, 'fetch').mockImplementation((url, init) => {
      if (String(url).endsWith('/painel/sessao')) credenciais = init?.credentials;
      return fetchReal(url, init);
    });
    server.events.on('request:start', async ({ request }) => {
      if (new URL(request.url).pathname === '/painel/sessao') {
        corpo = await request.clone().json();
      }
    });
    irPara('/p/segredo123');
    render(<App />);
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Studio Bela Vista' }),
    ).toBeVisible();
    expect(corpo).toEqual({ token: 'segredo123' });
    expect(credenciais).toBe('include');
    expect(window.location.pathname).toBe('/');
    expect(window.location.href).not.toContain('segredo123');
    espiao.mockRestore();
    server.events.removeAllListeners();
  });

  it('token expirado mostra a tela de link expirado', async () => {
    irPara('/p/expirado');
    render(<App />);
    const titulo = await screen.findByRole('heading', { level: 1, name: 'Este link expirou.' });
    expect(textoDe(titulo.parentElement!)).toContain(
      TEXTO_EXPIRADO.replace('Este link expirou. ', ''),
    );
    expect(screen.getByText('painel').tagName).toBe('STRONG');
    expect(window.location.pathname).toBe('/p/expirado');
    expect(screen.queryByText(/já foi usado/)).not.toBeInTheDocument();
  });

  it('token já usado com sessão válida no cookie abre o painel', async () => {
    estadoMock.definirSessao('servico');
    estadoMock.marcarUsado('segredo123');
    irPara('/p/segredo123');
    render(<App />);
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Studio Bela Vista' }),
    ).toBeVisible();
    expect(window.location.pathname).toBe('/');
    expect(screen.queryByText(/expirou|já foi usado/)).not.toBeInTheDocument();
  });

  it('abrir de novo o mesmo link na mesma sessão abre o painel', async () => {
    irPara('/p/reaberto');
    const { unmount } = render(<App />);
    await screen.findByRole('heading', { level: 1, name: 'Studio Bela Vista' });
    unmount();
    irPara('/p/reaberto');
    render(<App />);
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Studio Bela Vista' }),
    ).toBeVisible();
  });

  it('token já usado sem sessão mostra a tela de link já usado', async () => {
    irPara('/p/usado');
    render(<App />);
    const titulo = await screen.findByRole('heading', {
      level: 1,
      name: 'Este link já foi usado.',
    });
    expect(textoDe(titulo.parentElement!)).toContain(
      'Mande painel no WhatsApp para receber um novo.',
    );
    expect(screen.getByText('painel').tagName).toBe('STRONG');
    expect(screen.queryByText(/expirou/)).not.toBeInTheDocument();
  });

  it('token já usado e falha de rede ao conferir a sessão oferece tentar de novo', async () => {
    server.use(
      http.get('*/painel/resumo', () =>
        HttpResponse.json({ erro: 'interno', mensagem: 'x' }, { status: 500 }),
      ),
    );
    irPara('/p/usado');
    render(<App />);
    expect(await screen.findByRole('button', { name: 'Tentar de novo' })).toBeVisible();
  });

  it('token desconhecido (404) também mostra link expirado', async () => {
    irPara('/p/invalido');
    render(<App />);
    expect(await screen.findByRole('heading', { name: 'Este link expirou.' })).toBeVisible();
  });

  it('falha de rede/servidor oferece tentar de novo', async () => {
    let falhar = true;
    server.use(
      http.post('*/painel/sessao', () => {
        if (falhar) return HttpResponse.json({ erro: 'interno', mensagem: 'x' }, { status: 500 });
        return undefined;
      }),
    );
    irPara('/p/segredo');
    render(<App />);
    const botao = await screen.findByRole('button', { name: 'Tentar de novo' });
    falhar = false;
    await userEvent.click(botao);
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Studio Bela Vista' }),
    ).toBeVisible();
  });
});

describe('sessão ausente em /', () => {
  it('401 nao_autenticado mostra a tela de link expirado', async () => {
    estadoMock.definirSessao(null);
    render(<App />);
    await waitFor(() =>
      expect(screen.getByRole('heading', { level: 1, name: 'Este link expirou.' })).toBeVisible(),
    );
    expect(screen.getByText(/receber outro/)).toBeVisible();
  });
});
