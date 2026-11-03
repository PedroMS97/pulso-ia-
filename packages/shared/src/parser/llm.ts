/**
 * Fallback com LLM: prompt, chamada com timeout e validação da saída.
 * A chamada real (Claude API) é injetada pelo worker como `FallbackLlm`.
 */
import {
  saidaLlmSchema,
  type EntradaFallbackLlm,
  type FallbackLlm,
  type ResultadoParser,
} from './tipos.js';
import { capitalizar, normalizar } from './texto.js';
import {
  DESCRICAO_PADRAO,
  checarValor,
  encontrarProfissionais,
  valoresCandidatos,
} from './regras.js';

/** Instruções fixas (mantenha estável para aproveitar cache de prompt). */
export const PROMPT_SISTEMA_LLM = `Você interpreta mensagens de WhatsApp de donos de pequenos negócios no Brasil que lançam vendas ou pedem relatórios ao Pulso.
Responda SOMENTE com um objeto JSON, sem texto em volta, no formato:
{"intencao": "venda" | "hoje" | "semana" | "meta" | "painel" | "ajuda" | "desfazer", "valor_centavos": inteiro ou null, "metodo": "pix" | "cartao" | "dinheiro" | null, "descricao": texto curto ou null, "profissional": nome ou null}
Regras:
- "venda": a pessoa está registrando um valor recebido. valor_centavos é o valor em centavos (R$ 70,50 = 7050). Use somente um valor escrito na mensagem; nunca some, estime ou invente. Sem valor claro, valor_centavos = null.
- metodo: pix; cartão/débito/crédito = "cartao"; dinheiro/espécie = "dinheiro". Se não estiver escrito, null.
- descricao: o que foi vendido ou o serviço feito, sem valor, método ou profissional. Se não houver, null.
- profissional: só um nome da lista de profissionais informada; senão null.
- Pagamentos de despesas (paguei a conta, comprei material) não são venda: use "ajuda".
- Pedidos de resumo do dia = "hoje"; da semana = "semana"; da meta do mês = "meta"; do link do painel = "painel"; apagar o último lançamento = "desfazer"; cumprimentos, dúvidas e o resto = "ajuda".`;

/** Conteúdo da mensagem do usuário enviada ao LLM. */
export function montarEntradaLlm(entrada: EntradaFallbackLlm): string {
  const lista = entrada.profissionais.length ? entrada.profissionais.join(', ') : '(nenhum)';
  return `Profissionais da loja: ${lista}\nMensagem: ${entrada.mensagem}`;
}

class TempoEsgotado extends Error {}

async function chamarComTimeout(
  fallback: FallbackLlm,
  entrada: EntradaFallbackLlm,
  timeoutMs: number,
): Promise<unknown> {
  const controle = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const limite = new Promise<never>((_, rejeitar) => {
    timer = setTimeout(() => {
      controle.abort();
      rejeitar(new TempoEsgotado('fallback LLM excedeu o tempo'));
    }, timeoutMs);
  });
  try {
    return await Promise.race([fallback(entrada, { signal: controle.signal }), limite]);
  } finally {
    clearTimeout(timer);
  }
}

function lerJson(bruto: unknown): unknown {
  if (typeof bruto !== 'string') return bruto;
  const inicio = bruto.indexOf('{');
  const fim = bruto.lastIndexOf('}');
  if (inicio < 0 || fim < inicio) return undefined;
  try {
    return JSON.parse(bruto.slice(inicio, fim + 1));
  } catch {
    return undefined;
  }
}

/**
 * Consulta o LLM. Devolve `null` se ele falhar, estourar o tempo ou devolver JSON inválido
 * (o parser então responde com a ajuda, que traz exemplos de como escrever).
 */
export async function interpretarComLlm(
  mensagem: string,
  profissionais: string[],
  fallback: FallbackLlm,
  timeoutMs: number,
): Promise<ResultadoParser | null> {
  let bruto: unknown;
  try {
    bruto = await chamarComTimeout(fallback, { mensagem, profissionais }, timeoutMs);
  } catch {
    return null;
  }
  const saida = saidaLlmSchema.safeParse(lerJson(bruto));
  if (!saida.success) return null;
  const { intencao, valor_centavos, metodo, descricao, profissional } = saida.data;

  if (intencao !== 'venda') return { tipo: 'comando', comando: intencao, fonte: 'llm' };

  // Nunca aceitar valor que não esteja escrito na mensagem.
  if (valor_centavos === null || !valoresCandidatos(mensagem).includes(valor_centavos)) {
    if (valor_centavos !== null && valor_centavos <= 0) {
      return { tipo: 'erro', motivo: 'valor_invalido', fonte: 'llm' };
    }
    return { tipo: 'erro', motivo: 'valor_ausente', fonte: 'llm' };
  }
  const erro = checarValor(valor_centavos);
  if (erro) return { ...erro, fonte: 'llm' };

  let nomeProfissional: string | null = null;
  if (profissional) {
    const tokens = normalizar(profissional)
      .split(/\s+/)
      .map((chave) => ({ chave }));
    nomeProfissional = encontrarProfissionais(tokens, profissionais).nomes[0] ?? null;
  }
  const texto = descricao?.trim().slice(0, 100) ?? '';

  return {
    tipo: 'venda',
    valorCentavos: valor_centavos,
    metodo: metodo ?? 'pix',
    metodoAssumido: metodo === null,
    descricao: texto ? capitalizar(texto) : DESCRICAO_PADRAO,
    profissional: nomeProfissional,
    fonte: 'llm',
  };
}
