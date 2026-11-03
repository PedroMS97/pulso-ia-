/**
 * Sessão do painel (cookie httpOnly de 24 h criado a partir do token do link).
 * A loja da requisição sai daqui, nunca do cliente.
 *
 * - Token do link: 32 bytes aleatórios em base64url. No banco só vai o sha256 (hex) em
 *   `tokens_painel.token_hash`, com `expira_em` = emissão + 24 h. Uso único (`usado_em`).
 * - Cookie: `<lojaId>.<expiraEmMs>.<hmac>` assinado com HMAC-SHA256 (`SESSAO_SEGREDO`).
 *   Sem tabela de sessão: a validade está no próprio cookie (24 h a partir da troca).
 */
import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { VALIDADE_PAINEL_MS } from '@pulso/shared';

export interface SessaoPainel {
  lojaId: string;
  expiraEm: Date;
}

export const NOME_COOKIE_SESSAO = 'pulso_sessao' as const;

/** Bytes aleatórios do token do link do painel. */
export const BYTES_TOKEN_PAINEL = 32;

/** sha256 (hex, 64 caracteres) do token em claro. */
export function hashTokenPainel(token: string): string {
  return createHash('sha256').update(token, 'utf8').digest('hex');
}

/**
 * Gera um token novo para o link `https://<web>/p/<token>`.
 * Grave só `tokenHash` e `expiraEm` em `tokens_painel`; o `token` vai apenas na mensagem.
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

export interface ConfigSessao {
  /** Segredo do HMAC do cookie. */
  segredo: string;
  /** `Secure` no cookie (produção). */
  cookieSeguro: boolean;
}

/**
 * Segredo efetivo da sessão. Em produção é obrigatório (32+ caracteres);
 * fora dela, sem segredo configurado, usa um aleatório do processo (sessões caem ao reiniciar).
 */
export function resolverSegredoSessao(segredo: string | undefined, producao: boolean): string {
  if (segredo && segredo.length > 0) {
    if (producao && segredo.length < 32) {
      throw new Error('SESSAO_SEGREDO precisa ter pelo menos 32 caracteres em produção.');
    }
    return segredo;
  }
  if (producao) throw new Error('SESSAO_SEGREDO é obrigatório em produção.');
  return randomBytes(32).toString('hex');
}

function assinar(conteudo: string, segredo: string): string {
  return createHmac('sha256', segredo).update(conteudo).digest('base64url');
}

/** Valor do cookie para a sessão. */
export function codificarSessao(sessao: SessaoPainel, segredo: string): string {
  const conteudo = `${sessao.lojaId}.${sessao.expiraEm.getTime()}`;
  return `${conteudo}.${assinar(conteudo, segredo)}`;
}

export type ResultadoSessao =
  { ok: true; sessao: SessaoPainel } | { ok: false; motivo: 'ausente' | 'invalida' | 'expirada' };

/** Valida assinatura e expiração do cookie. */
export function decodificarSessao(
  valor: string | undefined,
  segredo: string,
  agora: Date,
): ResultadoSessao {
  if (!valor) return { ok: false, motivo: 'ausente' };
  const partes = valor.split('.');
  if (partes.length !== 3) return { ok: false, motivo: 'invalida' };
  const [lojaId, expiraMs, assinatura] = partes as [string, string, string];
  const esperada = Buffer.from(assinar(`${lojaId}.${expiraMs}`, segredo));
  const recebida = Buffer.from(assinatura);
  if (esperada.length !== recebida.length || !timingSafeEqual(esperada, recebida)) {
    return { ok: false, motivo: 'invalida' };
  }
  const expira = Number(expiraMs);
  if (!Number.isSafeInteger(expira) || !lojaId) return { ok: false, motivo: 'invalida' };
  if (expira <= agora.getTime()) return { ok: false, motivo: 'expirada' };
  return { ok: true, sessao: { lojaId, expiraEm: new Date(expira) } };
}
