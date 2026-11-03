/**
 * Log em JSON por linha. Nunca registre telefone completo (use `mascararTelefone`)
 * nem o conteúdo das mensagens (seção 10). Exceção: o envio simulado, que existe para
 * mostrar o texto no ambiente local.
 */
export interface Log {
  info(dados: Record<string, unknown>, mensagem: string): void;
  warn(dados: Record<string, unknown>, mensagem: string): void;
  error(dados: Record<string, unknown>, mensagem: string): void;
}

export function criarLog(nome = 'worker'): Log {
  const escrever =
    (nivel: 'info' | 'warn' | 'error') => (dados: Record<string, unknown>, mensagem: string) => {
      const linha = JSON.stringify({
        nivel,
        hora: new Date().toISOString(),
        nome,
        mensagem,
        ...dados,
      });
      (nivel === 'info' ? process.stdout : process.stderr).write(`${linha}\n`);
    };
  return { info: escrever('info'), warn: escrever('warn'), error: escrever('error') };
}

/** Log que descarta tudo (testes). */
export const logMudo: Log = { info() {}, warn() {}, error() {} };

/** Mensagem de erro sem stack nem dados sensíveis. */
export function descreverErro(e: unknown): string {
  return e instanceof Error ? `${e.name}: ${e.message}` : String(e);
}
