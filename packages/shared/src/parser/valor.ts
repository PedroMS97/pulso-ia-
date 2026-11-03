/** Leitura de valores em formato brasileiro, sem `float`: tudo em centavos inteiros. */

function centavos(inteiro: string, decimais = ''): number {
  const dec = (decimais + '00').slice(0, 2);
  return Number(inteiro) * 100 + Number(dec);
}

/**
 * Converte um número escrito à brasileira em centavos.
 * Aceita `70`, `70,5`, `70,50`, `1.250`, `1.250,00`, `70.50` (ponto decimal com 1–2 casas).
 * Devolve `null` se não for um número reconhecível (ex.: `1,250`, `12.34.5`).
 */
export function lerNumero(texto: string): number | null {
  let m = /^(\d{1,3}(?:\.\d{3})+)(?:,(\d{1,2}))?$/.exec(texto);
  if (m) return centavos(m[1]!.replace(/\./g, ''), m[2]);
  m = /^(\d+)(?:,(\d{1,2}))?$/.exec(texto);
  if (m) return centavos(m[1]!, m[2]);
  m = /^(\d+)\.(\d{1,2})$/.exec(texto);
  if (m) return centavos(m[1]!, m[2]);
  return null;
}

export interface ValorNoToken {
  centavos: number | null;
  /** O token trazia `r$` ou `reais`. */
  comMoeda: boolean;
  /** O token já trazia o multiplicador (`2mil`, `2k`). */
  multiplicado: boolean;
}

/**
 * Interpreta um token normalizado que contém dígito.
 * `centavos: null` indica número ilegível (o parser fica sem certeza).
 */
export function lerValorToken(chave: string): ValorNoToken {
  let texto = chave;
  let comMoeda = false;
  let multiplicado = false;
  if (texto.startsWith('r$')) {
    texto = texto.slice(2);
    comMoeda = true;
  }
  const sufixoMoeda = /(reais|real|rs)$/.exec(texto);
  if (sufixoMoeda && /\d/.test(texto.slice(0, sufixoMoeda.index))) {
    texto = texto.slice(0, sufixoMoeda.index);
    comMoeda = true;
  }
  let fator = 1;
  const sufixoMil = /(mil|k)$/.exec(texto);
  if (sufixoMil && /\d$/.test(texto.slice(0, sufixoMil.index))) {
    texto = texto.slice(0, sufixoMil.index);
    fator = 1000;
    multiplicado = true;
  }
  const valor = lerNumero(texto);
  return { centavos: valor === null ? null : valor * fator, comMoeda, multiplicado };
}
