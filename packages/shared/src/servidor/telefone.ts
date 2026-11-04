/**
 * Telefones no servidor: máscara para logs (seção 10) e variantes do 9º dígito no Brasil.
 */

/** Mascara telefone para log: `+55 11 9****-0001`. Nunca logue o número completo. */
export function mascararTelefone(telefone: string): string {
  const d = telefone.replace(/\D/g, '');
  if (d.length < 8) return '****';
  if (d.startsWith('55') && d.length >= 12) {
    return `+55 ${d.slice(2, 4)} ${d.slice(4, 5)}****-${d.slice(-4)}`;
  }
  return `+${d.slice(0, 2)}****${d.slice(-4)}`;
}

/**
 * Formas equivalentes de um celular brasileiro em E.164. A Meta pode entregar o `wa_id`
 * sem o 9º dígito (contas antigas: `+55 11 8765-0001`), enquanto o cadastro tem
 * `+55 11 98765-0001`. Devolve o próprio número primeiro e, se for celular BR, a outra forma.
 */
export function variantesTelefone(e164: string): string[] {
  const d = e164.replace(/\D/g, '');
  const variantes = [`+${d}`];
  if (d.startsWith('55') && (d.length === 12 || d.length === 13)) {
    const ddd = d.slice(2, 4);
    const local = d.slice(4);
    if (local.length === 8 && /^[6-9]/.test(local)) variantes.push(`+55${ddd}9${local}`);
    if (local.length === 9 && local.startsWith('9')) variantes.push(`+55${ddd}${local.slice(1)}`);
  }
  return variantes;
}
