import { describe, expect, it } from 'vitest';
import { VALIDADE_PAINEL_MS } from '../tipos.js';
import { gerarTokenPainel, hashTokenPainel, urlPainel } from './index.js';

describe('token do painel', () => {
  it('gera 32 bytes em base64url, hash sha256 hex e validade de 24 h', () => {
    const agora = new Date('2026-11-03T12:00:00Z');
    const t = gerarTokenPainel(agora);
    expect(Buffer.from(t.token, 'base64url')).toHaveLength(32);
    expect(t.tokenHash).toMatch(/^[0-9a-f]{64}$/);
    expect(t.tokenHash).toBe(hashTokenPainel(t.token));
    expect(t.expiraEm.getTime() - agora.getTime()).toBe(VALIDADE_PAINEL_MS);
    expect(gerarTokenPainel(agora).token).not.toBe(t.token);
  });

  it('monta a URL /p/<token>', () => {
    expect(urlPainel('https://pulso.app/', 'abc')).toBe('https://pulso.app/p/abc');
  });
});
