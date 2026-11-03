import { VALOR_MAXIMO_CENTAVOS, type TipoLoja } from '../tipos.js';
import type { EntradaMensagem, MensagemErro } from './tipos.js';
import {
  contagem,
  dataCurta,
  dataHora,
  mesmoDiaPassado,
  nomeMetodo,
  palavraPlural,
  pct,
  reais,
  variacao,
} from './formato.js';

export * from './tipos.js';
export { reais as formatarReais } from './formato.js';

/** Exemplo de lançamento conforme o tipo da loja. */
export function exemploLancamento(tipoLoja: TipoLoja): string {
  return tipoLoja === 'servico' ? 'corte + barba 70 pix' : 'ração 150 pix';
}

function comparacao(variacaoPct: number | null, anteriorCentavos: number, rotulo: string): string {
  if (variacaoPct === null) return `${rotulo}: sem base para comparar`;
  return `${rotulo}: ${variacao(variacaoPct)} (${reais(anteriorCentavos)})`;
}

function textoErro(e: MensagemErro): string {
  const exemplo = `Exemplo: ${exemploLancamento(e.tipoLoja)}`;
  switch (e.motivo) {
    case 'valor_ausente':
      return `Não encontrei o valor. Mande de novo com o valor.\n${exemplo}`;
    case 'valor_invalido':
      return `O valor precisa ser maior que zero. Mande de novo.\n${exemplo}`;
    case 'valor_acima_limite':
      return `Esse valor passa do limite de ${reais(VALOR_MAXIMO_CENTAVOS)} por lançamento. Confira e mande de novo.\n${exemplo}`;
  }
}

function textoAjuda(tipoLoja: TipoLoja): string {
  const item = tipoLoja === 'servico' ? 'o serviço' : 'o produto';
  return [
    '👋 Sou o Pulso. Para lançar, mande o valor e, se quiser, ' + item + ' e a forma de pagamento:',
    exemploLancamento(tipoLoja),
    '',
    `hoje: ${palavraPlural(tipoLoja)} de hoje`,
    'semana: últimos 7 dias',
    'meta: como está a meta do mês',
    'painel: link para o painel',
    'desfazer: apaga o último lançamento (até 10 min)',
  ].join('\n');
}

/**
 * Monta o texto (pt-BR) enviado pelo WhatsApp. Usa "vendas" para `comercio`
 * e "atendimentos" para `servico` (seção 6 da especificação).
 * No máximo um emoji, no início da primeira linha.
 */
export function formatarMensagem(entrada: EntradaMensagem): string {
  switch (entrada.tipo) {
    case 'lancado': {
      const partes = [reais(entrada.valorCentavos), nomeMetodo(entrada.metodo), entrada.descricao];
      if (entrada.profissional) partes.push(entrada.profissional);
      const linhas = [
        `✅ Lançado! ${partes.join(' · ')}`,
        `Hoje: ${reais(entrada.hoje.totalCentavos)} em ${contagem(entrada.hoje.quantidade, entrada.tipoLoja)}`,
      ];
      if (entrada.metodoAssumido)
        linhas.push(
          'Não veio a forma de pagamento, então lancei como PIX. Se errei, mande "desfazer".',
        );
      return linhas.join('\n');
    }

    case 'hoje': {
      if (entrada.quantidade === 0) {
        return `📊 Hoje ainda não teve lançamento.\n${comparacao(entrada.variacaoPct, entrada.anteriorTotalCentavos, 'Semana passada até esta hora')}`;
      }
      return [
        `📊 Hoje até agora: ${reais(entrada.totalCentavos)}`,
        `${contagem(entrada.quantidade, entrada.tipoLoja)} · ticket médio ${reais(entrada.ticketMedioCentavos)}`,
        comparacao(
          entrada.variacaoPct,
          entrada.anteriorTotalCentavos,
          'vs. semana passada até esta hora',
        ),
      ].join('\n');
    }

    case 'semana': {
      const linhas = [
        `📅 Últimos 7 dias: ${reais(entrada.totalCentavos)}`,
        `${contagem(entrada.quantidade, entrada.tipoLoja)}`,
        comparacao(entrada.variacaoPct, entrada.anteriorTotalCentavos, 'vs. 7 dias anteriores'),
      ];
      if (entrada.melhorDia) {
        linhas.push(
          `Melhor dia: ${dataCurta(entrada.melhorDia.data)} · ${reais(entrada.melhorDia.totalCentavos)}`,
        );
      }
      const top = entrada.topItens.slice(0, 3);
      if (top.length) {
        linhas.push(entrada.tipoLoja === 'servico' ? 'Serviços mais feitos:' : 'Mais vendidos:');
        top.forEach((item, i) =>
          linhas.push(`${i + 1}. ${item.nome} · ${reais(item.totalCentavos)} (${item.quantidade})`),
        );
      }
      return linhas.join('\n');
    }

    case 'meta': {
      if (entrada.metaMensalCentavos <= 0 || entrada.percentual === null) {
        return `🎯 Você ainda não tem meta para o mês.\nRealizado até agora: ${reais(entrada.realizadoCentavos)}`;
      }
      const linhas = [
        `🎯 Meta do mês: ${reais(entrada.realizadoCentavos)} de ${reais(entrada.metaMensalCentavos)} (${pct(entrada.percentual)})`,
      ];
      const falta = entrada.metaMensalCentavos - entrada.realizadoCentavos;
      if (falta <= 0) linhas.push('Meta batida! Tudo que entrar agora é extra.');
      else if (entrada.diasAbertosRestantes <= 0 || entrada.faltaPorDiaCentavos === null) {
        linhas.push(`Faltam ${reais(falta)} e não há mais dias abertos no mês.`);
      } else {
        const dias =
          entrada.diasAbertosRestantes === 1
            ? '1 dia aberto'
            : `${entrada.diasAbertosRestantes} dias abertos`;
        linhas.push(
          `Faltam ${reais(falta)}: ${reais(entrada.faltaPorDiaCentavos)} por dia nos ${dias} que restam.`,
        );
      }
      return linhas.join('\n');
    }

    case 'fechamento': {
      const fat = `Faturamento: ${reais(entrada.totalCentavos)}`;
      const linhas = [
        `🌙 Fechamento de ${dataCurta(entrada.data)}`,
        entrada.variacaoPct === null
          ? fat
          : `${fat} (${variacao(entrada.variacaoPct)} vs. ${mesmoDiaPassado(entrada.data)})`,
        `${contagem(entrada.quantidade, entrada.tipoLoja)} · ticket médio ${reais(entrada.ticketMedioCentavos)}`,
      ];
      if (entrada.metodos.length) {
        linhas.push(
          entrada.metodos.map((m) => `${nomeMetodo(m.metodo)} ${pct(m.percentual)}`).join(' · '),
        );
      }
      if (entrada.maisVendido) {
        linhas.push(
          `${entrada.tipoLoja === 'servico' ? 'Mais feito' : 'Mais vendido'}: ${entrada.maisVendido}`,
        );
      }
      if (entrada.profissionais.length) {
        linhas.push('Por profissional:');
        for (const p of entrada.profissionais) {
          linhas.push(`${p.nome}: ${reais(p.totalCentavos)} (${p.quantidade})`);
        }
      }
      if (entrada.percentualMeta !== null)
        linhas.push(`Meta do mês: ${pct(entrada.percentualMeta)}`);
      return linhas.join('\n');
    }

    case 'sem_lancamento':
      return 'Hoje não teve lançamento. Tudo certo?';

    case 'alerta_movimento': {
      const titulo =
        entrada.tipoLoja === 'servico' ? 'Poucos atendimentos hoje' : 'Vendas fracas hoje';
      return [
        `⚠️ ${titulo}`,
        `Até agora: ${reais(entrada.totalCentavos)}, ${pct(entrada.percentualDaMedia)} do normal para este horário (média ${reais(entrada.mediaCentavos)}).`,
      ].join('\n');
    }

    case 'meta_atingida': {
      const p =
        entrada.metaMensalCentavos > 0
          ? (entrada.realizadoCentavos / entrada.metaMensalCentavos) * 100
          : 100;
      return `🎉 Meta do mês batida!\n${reais(entrada.realizadoCentavos)} de ${reais(entrada.metaMensalCentavos)} (${pct(p)}).`;
    }

    case 'painel':
      return `📱 Seu painel: ${entrada.url}\nO link vale por 24 h (até ${dataHora(entrada.expiraEm)}).`;

    case 'desfeito':
      return `↩️ Desfeito: ${reais(entrada.valorCentavos)} · ${nomeMetodo(entrada.metodo)} · ${entrada.descricao}`;

    case 'nada_para_desfazer':
      return 'Não achei lançamento dos últimos 10 minutos para desfazer.';

    case 'erro':
      return textoErro(entrada);

    case 'ajuda':
      return textoAjuda(entrada.tipoLoja);

    case 'nao_cadastrado':
      return 'Este número não está cadastrado no Pulso. Fale com quem te indicou o Pulso para ativar sua loja.';
  }
}
