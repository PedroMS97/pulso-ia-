/**
 * Fila `mensagem-recebida`: identifica a loja pelo telefone, interpreta com o parser de
 * `packages/shared` e executa a intenção. Os números vêm de `packages/shared/calculos`
 * e os textos de `formatarMensagem` (seção 6).
 *
 * Idempotência: mensagem que não está mais `recebida` é ignorada; a venda é única por
 * `mensagem_id` (um retry depois de gravar a venda só reenvia a resposta).
 */
import {
  JANELA_DESFAZER_MS,
  calcularTotais,
  dataLocal,
  intervaloComparacao,
  intervaloDoDia,
  intervaloDoPeriodo,
  jobMensagemRecebidaSchema,
  melhorDia,
  normalizarDescricao,
  parsear,
  progressoMeta,
  ranking,
  somarCentavos,
  variacaoPct,
  type Comando,
  type EntradaMensagem,
  type ResultadoVenda,
} from '@pulso/shared';
import {
  gerarTokenPainel,
  mascararTelefone,
  urlPainel,
  variantesTelefone,
} from '@pulso/shared/servidor';
import type { LojaWorker } from '../dados/tipos.js';
import type { Contexto } from './contexto.js';

interface Conversa {
  ctx: Contexto;
  loja: LojaWorker;
  /** Para onde responder (o número que mandou). */
  telefone: string;
  mensagemId: string;
  recebidaEm: Date;
}

export async function processarMensagemRecebida(ctx: Contexto, dados: unknown): Promise<void> {
  const job = jobMensagemRecebidaSchema.parse(dados);
  const mensagem = await ctx.repo.buscarMensagem(job.mensagemId);
  if (!mensagem) {
    ctx.log.warn({ mensagemId: job.mensagemId }, 'mensagem do job não existe; ignorada');
    return;
  }
  if (mensagem.status !== 'recebida') return; // já processada (job repetido)

  const dono = await ctx.repo.buscarDonoPorTelefones(variantesTelefone(job.telefone));
  if (!dono || !dono.loja.ativo) {
    await ctx.mensageiro.responder(
      { lojaId: null, telefone: job.telefone },
      { tipo: 'nao_cadastrado' },
    );
    await ctx.repo.concluirMensagem(mensagem.id, 'ignorada', dono?.loja.id ?? null);
    ctx.log.info({ telefone: mascararTelefone(job.telefone) }, 'telefone sem loja ativa');
    return;
  }

  const conversa: Conversa = {
    ctx,
    loja: dono.loja,
    telefone: job.telefone,
    mensagemId: mensagem.id,
    recebidaEm: new Date(job.recebidaEm),
  };

  if (job.tipo !== 'text' || !job.corpo?.trim()) {
    // Áudio, imagem etc.: o MVP só entende texto. A ajuda mostra como escrever.
    await responder(conversa, { tipo: 'ajuda', tipoLoja: dono.loja.tipo });
    await ctx.repo.concluirMensagem(mensagem.id, 'ignorada', dono.loja.id);
    return;
  }

  const profissionais = (await ctx.repo.profissionais(dono.loja.id)).filter((p) => p.ativo);
  const resultado = await parsear(job.corpo, {
    profissionais: profissionais.map((p) => p.nome),
    ...(ctx.fallbackLlm ? { fallbackLlm: ctx.fallbackLlm } : {}),
  });
  ctx.log.info(
    {
      lojaId: dono.loja.id,
      mensagemId: mensagem.id,
      intencao: resultado.tipo === 'comando' ? resultado.comando : resultado.tipo,
      fonte: resultado.fonte,
    },
    'mensagem interpretada',
  );

  if (resultado.tipo === 'venda') {
    const profissionalId =
      resultado.profissional === null
        ? null
        : (profissionais.find(
            (p) => normalizarDescricao(p.nome) === normalizarDescricao(resultado.profissional!),
          )?.id ?? null);
    await lancarVenda(conversa, resultado, profissionalId);
  } else if (resultado.tipo === 'erro') {
    await responder(conversa, { tipo: 'erro', tipoLoja: dono.loja.tipo, motivo: resultado.motivo });
  } else {
    await executarComando(conversa, resultado.comando);
  }
  await ctx.repo.concluirMensagem(mensagem.id, 'processada', dono.loja.id);
}

function responder(c: Conversa, entrada: EntradaMensagem): Promise<void> {
  return c.ctx.mensageiro.responder({ lojaId: c.loja.id, telefone: c.telefone }, entrada);
}

async function lancarVenda(
  c: Conversa,
  r: ResultadoVenda,
  profissionalId: string | null,
): Promise<void> {
  const agora = c.ctx.agora();
  // Hora em que o dono mandou (a fila pode atrasar), nunca no futuro.
  const registradaEm = c.recebidaEm.getTime() < agora.getTime() ? c.recebidaEm : agora;
  const { venda } = await c.ctx.repo.registrarVendaDaMensagem({
    lojaId: c.loja.id,
    mensagemId: c.mensagemId,
    valorCentavos: r.valorCentavos,
    metodo: r.metodo,
    descricao: r.descricao,
    profissionalId,
    registradaEm,
  });

  const dia = intervaloDoDia(venda.registradaEm);
  const hoje = calcularTotais(await c.ctx.repo.vendasEntre(c.loja.id, dia.inicio, dia.fim));
  await responder(c, {
    tipo: 'lancado',
    tipoLoja: c.loja.tipo,
    valorCentavos: venda.valorCentavos,
    metodo: venda.metodo,
    metodoAssumido: r.metodoAssumido,
    descricao: venda.descricao,
    profissional: profissionalId ? r.profissional : null,
    hoje: { totalCentavos: hoje.totalCentavos, quantidade: hoje.quantidade },
  });

  await avisarMetaAtingida(c, venda.registradaEm);
}

/** Meta do mês cruzou 100%: avisa uma vez por mês (`alertas_enviados`, referência `AAAA-MM`). */
async function avisarMetaAtingida(c: Conversa, instante: Date): Promise<void> {
  const meta = c.loja.metaMensalCentavos;
  if (meta <= 0) return;
  const mes = intervaloDoPeriodo('mes', instante);
  const realizado = somarCentavos(
    await c.ctx.repo.vendasEntre(c.loja.id, mes.inicio, intervaloDoDia(instante).fim),
  );
  if (realizado < meta) return;
  const referencia = dataLocal(instante).slice(0, 7);
  const agora = c.ctx.agora();
  if (!(await c.ctx.repo.reivindicarAlerta(c.loja.id, 'meta_atingida', referencia, agora))) return;
  try {
    await responder(c, {
      tipo: 'meta_atingida',
      metaMensalCentavos: meta,
      realizadoCentavos: realizado,
    });
  } catch (e) {
    await c.ctx.repo.liberarAlerta(c.loja.id, 'meta_atingida', referencia);
    throw e;
  }
}

async function executarComando(c: Conversa, comando: Comando): Promise<void> {
  const { repo } = c.ctx;
  const agora = c.ctx.agora();
  const lojaId = c.loja.id;
  const tipoLoja = c.loja.tipo;

  switch (comando) {
    case 'hoje':
    case 'semana': {
      const periodo = comando === 'hoje' ? 'hoje' : '7d';
      const atual = intervaloDoPeriodo(periodo, agora);
      const comp = intervaloComparacao(periodo, agora);
      const vendas = await repo.vendasEntre(lojaId, atual.inicio, atual.fim);
      const anteriores = await repo.vendasEntre(lojaId, comp.inicio, comp.fim);
      const t = calcularTotais(vendas);
      const anterior = somarCentavos(anteriores);
      const base = {
        tipoLoja,
        totalCentavos: t.totalCentavos,
        quantidade: t.quantidade,
        anteriorTotalCentavos: anterior,
        variacaoPct: variacaoPct(t.totalCentavos, anterior),
      };
      if (comando === 'hoje') {
        return responder(c, { tipo: 'hoje', ...base, ticketMedioCentavos: t.ticketMedioCentavos });
      }
      return responder(c, {
        tipo: 'semana',
        ...base,
        melhorDia: melhorDia(vendas),
        topItens: ranking(vendas, 'item', 3).map(({ nome, totalCentavos, quantidade }) => ({
          nome,
          totalCentavos,
          quantidade,
        })),
      });
    }

    case 'meta': {
      const mes = intervaloDoPeriodo('mes', agora);
      const realizado = somarCentavos(await repo.vendasEntre(lojaId, mes.inicio, mes.fim));
      const p = progressoMeta(
        { metaMensalCentavos: c.loja.metaMensalCentavos, diasFechados: c.loja.diasFechados },
        realizado,
        agora,
      );
      return responder(c, {
        tipo: 'meta',
        metaMensalCentavos: p.metaMensalCentavos,
        realizadoCentavos: p.realizadoMesCentavos,
        percentual: p.percentual,
        faltaPorDiaCentavos: p.faltaPorDiaCentavos,
        diasAbertosRestantes: p.diasAbertosRestantes,
      });
    }

    case 'painel': {
      const { token, tokenHash, expiraEm } = gerarTokenPainel(agora);
      await repo.criarTokenPainel(lojaId, tokenHash, expiraEm);
      return responder(c, { tipo: 'painel', url: urlPainel(c.ctx.webUrl, token), expiraEm });
    }

    case 'desfazer': {
      const ultima = await repo.ultimaVendaDesde(
        lojaId,
        new Date(agora.getTime() - JANELA_DESFAZER_MS),
      );
      if (!ultima || !(await repo.excluirVenda(lojaId, ultima.id, agora))) {
        return responder(c, { tipo: 'nada_para_desfazer' });
      }
      // Conclui antes de responder: se o envio falhar, o retry não desfaz uma segunda venda.
      await repo.concluirMensagem(c.mensagemId, 'processada', lojaId);
      return responder(c, {
        tipo: 'desfeito',
        valorCentavos: ultima.valorCentavos,
        metodo: ultima.metodo,
        descricao: ultima.descricao,
      });
    }

    case 'ajuda':
      return responder(c, { tipo: 'ajuda', tipoLoja });
  }
}
