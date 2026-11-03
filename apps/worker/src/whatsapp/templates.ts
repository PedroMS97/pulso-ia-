/**
 * Templates (categoria utilidade) para mensagens iniciadas pelo Pulso fora da janela de 24 h.
 * Texto aprovado e passo a passo: docs/whatsapp-templates.md. Mantenha os dois em sincronia.
 *
 * Regras da Meta para parâmetros: não podem ser vazios nem ter quebra de linha, tab ou mais
 * de 4 espaços seguidos. Por isso o texto da seção 6 vira "título" ({{1}}) e "resumo" ({{2}}),
 * com as linhas do resumo unidas por " · ".
 */
import type { DataLocal, EntradaMensagem } from '@pulso/shared';
import type { ParametrosTemplate } from './enviador.js';

export const IDIOMA_TEMPLATES = 'pt_BR';

export const TEMPLATES = {
  /** 🌙 {{1}}\n{{2}}\n\nResponda "painel" para ver os detalhes. */
  fechamentoDiario: 'pulso_fechamento_diario',
  /** ⚠️ Aviso do Pulso: {{1}}\n{{2}}\n\nResponda "hoje" para ver o resumo do dia. */
  alerta: 'pulso_alerta',
} as const;

/** Texto dos templates como aprovado na Meta (usado para gravar o que foi enviado). */
export const CORPO_TEMPLATES: Record<(typeof TEMPLATES)[keyof typeof TEMPLATES], string> = {
  pulso_fechamento_diario: '🌙 {{1}}\n{{2}}\n\nResponda "painel" para ver os detalhes.',
  pulso_alerta: '⚠️ Aviso do Pulso: {{1}}\n{{2}}\n\nResponda "hoje" para ver o resumo do dia.',
};

/** Limite prático por parâmetro (o corpo inteiro do template tem 1024 caracteres). */
const MAX_PARAMETRO = 400;

export function limparParametro(texto: string): string {
  const limpo = texto
    .replace(/[\r\n\t]+/g, ' · ')
    .replace(/ {2,}/g, ' ')
    .trim();
  const cortado = limpo.length > MAX_PARAMETRO ? `${limpo.slice(0, MAX_PARAMETRO - 1)}…` : limpo;
  return cortado || '—';
}

/** Tira o emoji/símbolo do início da linha (o template já tem o seu). */
function semEmojiInicial(linha: string): string {
  return linha.replace(/^[^\p{L}\p{N}]+/u, '');
}

function tituloEResumo(texto: string): [string, string] {
  const [primeira = '', ...resto] = texto.split('\n').filter((l) => l.trim());
  return [limparParametro(semEmojiInicial(primeira)), limparParametro(resto.join('\n'))];
}

function dataDiaMes(data: DataLocal): string {
  const [, mes, dia] = data.split('-');
  return `${dia}/${mes}`;
}

/**
 * Template equivalente a uma mensagem proativa (fechamento, sem lançamento, alertas).
 * `texto` é o `formatarMensagem(entrada)` já pronto.
 */
export function templateDe(
  entrada: EntradaMensagem,
  texto: string,
  contexto: { data: DataLocal },
): ParametrosTemplate {
  switch (entrada.tipo) {
    case 'fechamento':
      return {
        nome: TEMPLATES.fechamentoDiario,
        idioma: IDIOMA_TEMPLATES,
        corpo: tituloEResumo(texto),
      };
    case 'sem_lancamento':
      return {
        nome: TEMPLATES.fechamentoDiario,
        idioma: IDIOMA_TEMPLATES,
        corpo: [`Fechamento de ${dataDiaMes(contexto.data)}`, limparParametro(texto)],
      };
    default:
      return { nome: TEMPLATES.alerta, idioma: IDIOMA_TEMPLATES, corpo: tituloEResumo(texto) };
  }
}

/** Texto final do template com os parâmetros aplicados (para gravar em `mensagens.corpo`). */
export function renderizarTemplate(t: ParametrosTemplate): string {
  const corpo = CORPO_TEMPLATES[t.nome as keyof typeof CORPO_TEMPLATES] ?? t.nome;
  return corpo.replace(/\{\{(\d+)\}\}/g, (_, n: string) => t.corpo[Number(n) - 1] ?? '');
}
