/**
 * Token do link do painel (`https://<web>/p/<token>`). Usado pela API (troca por sessão)
 * e pelo worker (comando `painel`). Depende de `node:crypto`, por isso fica no subcaminho
 * `@pulso/shared/servidor` e não entra no índice usado pelo painel web.
 *
 * 32 bytes aleatórios em base64url. No banco só vai o sha256 (hex) em
 * `tokens_painel.token_hash`, com `expira_em` = emissão + 24 h. Uso único.
 */
import { createHash, randomBytes } from 'node:crypto';
import { VALIDADE_PAINEL_MS } from '../tipos.js';

/** Bytes aleatórios do token do link do painel. */
export const BYTES_TOKEN_PAINEL = 32;

/** sha256 (hex, 64 caracteres) do token em claro. */
export function hashTokenPainel(token: string): string {
  return createHash('sha256').update(token, 'utf8').digest('hex');
}

/**
 * Gera um token novo. Grave só `tokenHash` e `expiraEm` em `tokens_painel`;
 * o `token` vai apenas na mensagem.
 */
export function gerarTokenPainel(agora: Date = new Date()): {
  token: string;
  tokenHash: string;
  expiraEm: Date;
} {
  const token = randomBytes(BYTES_TOKEN_PAINEL).toString('base64url');
  return {
    token,
    tokenHash: hashTokenPainel(token),
    expiraEm: new Date(agora.getTime() + VALIDADE_PAINEL_MS),
  };
}

/** URL do painel para um token. `webUrl` sem barra final é normalizado. */
export function urlPainel(webUrl: string, token: string): string {
  return `${webUrl.replace(/\/+$/, '')}/p/${token}`;
}
