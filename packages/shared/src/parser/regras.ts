/**
 * Regras determinísticas do parser. Devolvem um resultado quando têm certeza
 * ou `{ tipo: 'incerto' }` para o parser decidir entre o LLM e a ajuda.
 */
import { VALOR_MAXIMO_CENTAVOS, type MetodoPagamento } from '../tipos.js';
import type { Comando, ResultadoParser } from './tipos.js';
import { capitalizar, distancia, limparPontas, normalizar } from './texto.js';
import { lerValorToken } from './valor.js';

export const DESCRICAO_PADRAO = 'Venda avulsa';

const METODOS = new Map<string, MetodoPagamento>([
  ['pix', 'pix'],
  ['pics', 'pix'],
  ['piz', 'pix'],
  ['cartao', 'cartao'],
  ['cartoes', 'cartao'],
  ['catao', 'cartao'],
  ['cartap', 'cartao'],
  ['carto', 'cartao'],
  ['debito', 'cartao'],
  ['credito', 'cartao'],
  ['maquininha', 'cartao'],
  ['dinheiro', 'dinheiro'],
  ['especie', 'dinheiro'],
  ['cash', 'dinheiro'],
]);
/** Só estas aceitam um erro de digitação (palavras longas, sem risco de confundir descrição). */
const METODOS_COM_ERRO = new Map<string, MetodoPagamento>([
  ['dinheiro', 'dinheiro'],
  ['especie', 'dinheiro'],
  ['debito', 'cartao'],
  ['credito', 'cartao'],
  ['maquininha', 'cartao'],
]);

const COMANDOS = new Map<string, Comando>([
  ['hoje', 'hoje'],
  ['semana', 'semana'],
  ['semanal', 'semana'],
  ['meta', 'meta'],
  ['metas', 'meta'],
  ['objetivo', 'meta'],
  ['painel', 'painel'],
  ['dashboard', 'painel'],
  ['link', 'painel'],
  ['desfazer', 'desfazer'],
  ['desfaz', 'desfazer'],
  ['desfaca', 'desfazer'],
  ['cancelar', 'desfazer'],
  ['cancela', 'desfazer'],
  ['apagar', 'desfazer'],
  ['apaga', 'desfazer'],
  ['estornar', 'desfazer'],
  ['ajuda', 'ajuda'],
  ['help', 'ajuda'],
  ['menu', 'ajuda'],
  ['comandos', 'ajuda'],
]);
const COMANDOS_COM_ERRO = new Map<string, Comando>([
  ['semana', 'semana'],
  ['painel', 'painel'],
  ['desfazer', 'desfazer'],
  ['cancelar', 'desfazer'],
  ['ajuda', 'ajuda'],
]);

const SAUDACOES = new Set([
  'oi',
  'oie',
  'ola',
  'opa',
  'eai',
  'e ai',
  'bom dia',
  'boa tarde',
  'boa noite',
  'tudo bem',
  'tudo bom',
  'obrigado',
  'obrigada',
  'valeu',
  'ok',
  'blz',
  'beleza',
  'como funciona',
  'teste',
  '?',
]);

const VERBOS_VENDA = new Set([
  'vendi',
  'vendido',
  'vendida',
  'venda',
  'vendas',
  'recebi',
  'recebido',
  'recebida',
  'lanca',
  'lancar',
  'lancei',
  'lance',
  'lancamento',
  'registra',
  'registrar',
  'anota',
  'anotar',
  'atendimento',
  'entrou',
  'fiz',
  'cobrei',
]);
const VERBOS_DESPESA = new Set([
  'paguei',
  'gastei',
  'comprei',
  'despesa',
  'gasto',
  'gastos',
  'saiu',
  'conta',
]);

const CONECTORES = new Set([
  'no',
  'na',
  'nos',
  'nas',
  'em',
  'de',
  'do',
  'da',
  'via',
  'com',
  'pelo',
  'pela',
  'por',
  'pro',
  'pra',
  'p',
  'o',
  'a',
  'os',
  'as',
  'pago',
  'paga',
  'pagou',
  'pagamento',
]);
const BORDA = new Set([
  ...CONECTORES,
  ...VERBOS_VENDA,
  'um',
  'uma',
  'e',
  'oi',
  'ola',
  'opa',
  'eai',
  'hoje',
  'agora',
  'ai',
  'valor',
  'total',
]);
const MOEDA = new Set(['r$', 'reais', 'real', 'conto', 'contos', 'pila', 'pilas']);
const MIL = new Set(['mil', 'k']);

type TipoToken = 'texto' | 'pontuacao' | 'valor' | 'moeda' | 'metodo' | 'profissional';

interface Token {
  bruto: string;
  chave: string;
  tipo: TipoToken;
  removido: boolean;
}

interface Valor {
  centavos: number | null;
  comMoeda: boolean;
  indice: number;
}

export type ResultadoRegras = ResultadoParser | { tipo: 'incerto' };

const INCERTO = { tipo: 'incerto' } as const;

function procurar<T>(
  chave: string,
  exatos: ReadonlyMap<string, T>,
  comErro: ReadonlyMap<string, T>,
): T | undefined {
  const exato = exatos.get(chave);
  if (exato !== undefined) return exato;
  if (chave.length < 4 || /\d/.test(chave)) return undefined;
  for (const [palavra, valor] of comErro) {
    if (Math.abs(palavra.length - chave.length) <= 1 && distancia(palavra, chave) <= 1)
      return valor;
  }
  return undefined;
}

function tokenizar(texto: string): Token[] {
  return texto
    .split(/\s+/)
    .filter(Boolean)
    .map((bruto) => {
      const chave = limparPontas(normalizar(bruto));
      return {
        bruto,
        chave,
        tipo: /[\p{L}\p{N}$]/u.test(chave) ? 'texto' : 'pontuacao',
        removido: false,
      };
    });
}

function marcar(token: Token | undefined, tipo: TipoToken): void {
  if (!token) return;
  token.tipo = tipo;
  token.removido = true;
}

function extrairValores(tokens: Token[]): Valor[] {
  const valores: Valor[] = [];
  tokens.forEach((token, i) => {
    if (token.tipo !== 'texto' || !/\d/.test(token.chave)) return;
    const lido = lerValorToken(token.chave);
    // "15kg", "45min", "2x": número com unidade faz parte da descrição
    if (lido.centavos === null && /^\d+(?:[.,]\d+)?\p{L}+$/u.test(token.chave)) return;
    let { centavos } = lido;
    let comMoeda = lido.comMoeda;
    marcar(token, 'valor');
    const anterior = tokens[i - 1];
    if (anterior && anterior.chave === 'r$') {
      marcar(anterior, 'moeda');
      comMoeda = true;
    }
    let proximo = tokens[i + 1];
    if (proximo && !lido.multiplicado && MIL.has(proximo.chave)) {
      marcar(proximo, 'moeda');
      if (centavos !== null) centavos *= 1000;
      proximo = tokens[i + 2];
    }
    if (proximo && MOEDA.has(proximo.chave) && proximo.chave !== 'r$') {
      marcar(proximo, 'moeda');
      comMoeda = true;
    }
    valores.push({ centavos, comMoeda, indice: i });
  });
  for (const token of tokens) if (token.chave === 'r$') marcar(token, 'moeda');
  return valores;
}

/** Reconhece os profissionais da loja (nome completo ou primeiro nome, se único). */
export function encontrarProfissionais(
  tokens: Pick<Token, 'chave'>[],
  profissionais: string[],
): {
  nomes: string[];
  indices: number[];
} {
  const nomes = new Set<string>();
  const indices: number[] = [];
  const candidatos = profissionais
    .map((nome) => ({ nome, partes: normalizar(nome).split(/\s+/).filter(Boolean) }))
    .filter((c) => c.partes.length > 0)
    // nomes mais longos primeiro para "Ana Paula" ganhar de "Ana"
    .sort((a, b) => b.partes.length - a.partes.length);
  const primeiros = new Map<string, number>();
  for (const c of candidatos) primeiros.set(c.partes[0]!, (primeiros.get(c.partes[0]!) ?? 0) + 1);
  const usados = new Set<number>();

  for (const c of candidatos) {
    for (let i = 0; i + c.partes.length <= tokens.length; i++) {
      if (c.partes.every((p, k) => !usados.has(i + k) && tokens[i + k]!.chave === p)) {
        nomes.add(c.nome);
        for (let k = 0; k < c.partes.length; k++) {
          usados.add(i + k);
          indices.push(i + k);
        }
      }
    }
  }
  for (const c of candidatos) {
    if (c.partes.length < 2 || nomes.has(c.nome) || primeiros.get(c.partes[0]!) !== 1) continue;
    tokens.forEach((t, i) => {
      if (!usados.has(i) && t.chave === c.partes[0]) {
        nomes.add(c.nome);
        usados.add(i);
        indices.push(i);
      }
    });
  }
  return { nomes: [...nomes], indices };
}

function montarDescricao(tokens: Token[]): string {
  // conectores logo antes de um token removido ("no pix", "com a Rafa", "de 150")
  for (let i = 0; i < tokens.length; i++) {
    if (!tokens[i]!.removido || tokens[i]!.tipo === 'pontuacao') continue;
    let j = i - 1;
    while (j >= 0 && !tokens[j]!.removido && CONECTORES.has(tokens[j]!.chave)) {
      tokens[j]!.removido = true;
      j--;
    }
  }
  const restantes = tokens.filter((t) => !t.removido);
  const ehBorda = (t: Token) => t.tipo === 'pontuacao' || BORDA.has(t.chave);
  while (restantes.length && ehBorda(restantes[0]!)) restantes.shift();
  while (restantes.length && ehBorda(restantes[restantes.length - 1]!)) restantes.pop();
  const texto = restantes
    .map((t) => t.bruto)
    .join(' ')
    .replace(/^[\s\-–—,.;:!?]+|[\s\-–—,.;:!?]+$/g, '')
    .slice(0, 100)
    .trim();
  return texto ? capitalizar(texto) : DESCRICAO_PADRAO;
}

function checarValor(centavos: number): ResultadoParser | null {
  if (centavos <= 0) return { tipo: 'erro', motivo: 'valor_invalido', fonte: 'regras' };
  if (centavos > VALOR_MAXIMO_CENTAVOS)
    return { tipo: 'erro', motivo: 'valor_acima_limite', fonte: 'regras' };
  return null;
}

export function aplicarRegras(mensagem: string, profissionais: string[]): ResultadoRegras {
  const tokens = tokenizar(mensagem.trim());
  const normal = tokens
    .map((t) => t.chave)
    .filter(Boolean)
    .join(' ');
  if (normal === '' || SAUDACOES.has(normal)) {
    return { tipo: 'comando', comando: 'ajuda', fonte: 'regras' };
  }

  const valores = extrairValores(tokens);

  const metodos = new Set<MetodoPagamento>();
  const comandos = new Set<Comando>();
  let sinalVenda = false;
  let despesa = false;
  const prof = encontrarProfissionais(tokens, profissionais);
  for (const i of prof.indices) marcar(tokens[i], 'profissional');

  for (const token of tokens) {
    if (token.tipo !== 'texto') continue;
    const metodo = procurar(token.chave, METODOS, METODOS_COM_ERRO);
    if (metodo) {
      metodos.add(metodo);
      marcar(token, 'metodo');
      continue;
    }
    if (VERBOS_VENDA.has(token.chave)) sinalVenda = true;
    if (VERBOS_DESPESA.has(token.chave)) despesa = true;
    const comando = procurar(token.chave, COMANDOS, COMANDOS_COM_ERRO);
    if (comando) comandos.add(comando);
  }
  if (normal.includes('como funciona') || normal.includes('o que voce faz')) comandos.add('ajuda');

  if (despesa || metodos.size > 1 || prof.nomes.length > 1) return INCERTO;

  if (valores.length === 0) {
    if (comandos.size === 1 && metodos.size === 0) {
      return { tipo: 'comando', comando: [...comandos][0]!, fonte: 'regras' };
    }
    if (comandos.size === 0 && (sinalVenda || metodos.size > 0)) {
      return { tipo: 'erro', motivo: 'valor_ausente', fonte: 'regras' };
    }
    return INCERTO;
  }

  // Com valor: só "hoje" convive com a venda ("corte 45 hoje").
  comandos.delete('hoje');
  if (comandos.size > 0) return INCERTO;

  let escolhido: Valor | undefined;
  if (valores.length === 1) escolhido = valores[0];
  else {
    const comMoeda = valores.filter((v) => v.comMoeda);
    if (comMoeda.length === 1) escolhido = comMoeda[0];
  }
  if (!escolhido || escolhido.centavos === null) return INCERTO;
  if (valores.some((v) => v !== escolhido && v.centavos === null)) return INCERTO;

  const erro = checarValor(escolhido.centavos);
  if (erro) return erro;

  // números que não são o valor ficam na descrição ("2 cortes R$ 90")
  for (const v of valores) {
    if (v === escolhido) continue;
    const token = tokens[v.indice]!;
    token.tipo = 'texto';
    token.removido = false;
  }

  const metodo = [...metodos][0];
  return {
    tipo: 'venda',
    valorCentavos: escolhido.centavos,
    metodo: metodo ?? 'pix',
    metodoAssumido: metodo === undefined,
    descricao: montarDescricao(tokens),
    profissional: prof.nomes[0] ?? null,
    fonte: 'regras',
  };
}

/** Todos os valores (em centavos) que aparecem na mensagem, para conferir o LLM. */
export function valoresCandidatos(mensagem: string): number[] {
  const tokens = tokenizar(mensagem.trim());
  return extrairValores(tokens)
    .map((v) => v.centavos)
    .filter((v): v is number => v !== null);
}

export { checarValor };
