/** Utilitários de texto do parser (funções puras). */

/** Minúsculas e sem acentos: `"Cartão"` → `"cartao"`. */
export function normalizar(texto: string): string {
  return texto.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
}

/** Tira pontuação das pontas de um token já normalizado (mantém `r$`, `+` interno etc.). */
export function limparPontas(token: string): string {
  return token
    .replace(/^[.,;:!?()[\]{}"'“”‘’*_~\-–—/]+/, '')
    .replace(/[.,;:!?()[\]{}"'“”‘’*_~\-–—/]+$/, '');
}

/** Distância de edição com transposição (Damerau restrita / OSA). */
export function distancia(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  const d: number[][] = Array.from({ length: m + 1 }, (_, i) =>
    Array.from({ length: n + 1 }, (_, j) => (i === 0 ? j : j === 0 ? i : 0)),
  );
  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      const custo = a[i - 1] === b[j - 1] ? 0 : 1;
      const linha = d[i]!;
      const anterior = d[i - 1]!;
      let v = Math.min(anterior[j]! + 1, linha[j - 1]! + 1, anterior[j - 1]! + custo);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        v = Math.min(v, d[i - 2]![j - 2]! + 1);
      }
      linha[j] = v;
    }
  }
  return d[m]![n]!;
}

/** Primeira letra maiúscula; texto todo em CAIXA ALTA vira frase normal. */
export function capitalizar(texto: string): string {
  const temMinuscula = /\p{Ll}/u.test(texto);
  const temLetra = /\p{L}/u.test(texto);
  const base = temLetra && !temMinuscula ? texto.toLocaleLowerCase('pt-BR') : texto;
  return base.charAt(0).toLocaleUpperCase('pt-BR') + base.slice(1);
}
