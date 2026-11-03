/**
 * Sessão do painel (cookie httpOnly de 24 h criado a partir do token do link).
 * Implementação: tarefa 02 (backend). A loja da requisição sai daqui, nunca do cliente.
 */
export interface SessaoPainel {
  lojaId: string;
  expiraEm: Date;
}

export const NOME_COOKIE_SESSAO = 'pulso_sessao' as const;
