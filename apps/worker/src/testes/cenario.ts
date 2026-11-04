/**
 * Cenário de teste: repositório em memória, envio simulado e relógio falso.
 * `receber()` faz o papel da API (grava a entrada idempotente e enfileira) e já roda o job.
 */
import { randomUUID } from 'node:crypto';
import { FILAS } from '@pulso/shared';
import { criarRepositorioMemoria, type EstadoMemoria } from '../dados/memoria.js';
import type { LojaWorker } from '../dados/tipos.js';
import { logMudo } from '../log.js';
import { criarProcessadores } from '../processadores/index.js';
import { criarEnviadorSimulador, type ConteudoEnvio, type Enviador } from '../whatsapp/enviador.js';
import { criarMensageiro } from '../whatsapp/mensageiro.js';

export const LOJA_ID = '11111111-1111-4111-8111-111111111111';
export const RAFA_ID = '22222222-2222-4222-8222-222222222222';
export const TELEFONE = '+5511987650001';

export function lojaPadrao(extra: Partial<LojaWorker> = {}): LojaWorker {
  return {
    id: LOJA_ID,
    nome: 'Barbearia do Zé',
    tipo: 'servico',
    metaMensalCentavos: 0,
    horaFechamento: '20:00',
    diasFechados: [0],
    ativo: true,
    ...extra,
  };
}

export function cenario(opcoes: {
  loja?: Partial<LojaWorker>;
  agora: string;
  enviador?: Enviador;
}) {
  const relogio = { atual: new Date(opcoes.agora) };
  const agora = () => new Date(relogio.atual);
  const estado: Partial<EstadoMemoria> = {
    lojas: [lojaPadrao(opcoes.loja)],
    usuarios: [{ lojaId: LOJA_ID, telefone: TELEFONE }],
    profissionais: [{ id: RAFA_ID, lojaId: LOJA_ID, nome: 'Rafa', ativo: true }],
  };
  const repo = criarRepositorioMemoria(estado);
  const simulador = criarEnviadorSimulador(logMudo);
  const enviador = opcoes.enviador ?? simulador;
  const processadores = criarProcessadores({
    repo,
    mensageiro: criarMensageiro({ repo, enviador, agora, log: logMudo }),
    agora,
    webUrl: 'https://pulso.test',
    log: logMudo,
  });

  async function receber(
    texto: string | null,
    opcoesMsg: { waMessageId?: string; telefone?: string; tipo?: string } = {},
  ) {
    const waMessageId = opcoesMsg.waMessageId ?? `wamid.${randomUUID()}`;
    const telefone = opcoesMsg.telefone ?? TELEFONE;
    let linha = repo.estado.mensagens.find((m) => m.waMessageId === waMessageId);
    if (!linha) {
      linha = {
        id: randomUUID(),
        lojaId: null,
        direcao: 'entrada',
        waMessageId,
        telefone,
        corpo: texto,
        tipo: opcoesMsg.tipo ?? 'text',
        status: 'recebida',
        criadoEm: agora(),
      };
      repo.estado.mensagens.push(linha);
    }
    await processadores[FILAS.mensagemRecebida]({
      data: {
        mensagemId: linha.id,
        waMessageId,
        telefone,
        tipo: linha.tipo,
        corpo: texto,
        recebidaEm: agora().toISOString(),
      },
    });
    return linha;
  }

  const textos = () =>
    simulador.enviados.map((e: { conteudo: ConteudoEnvio }) =>
      e.conteudo.tipo === 'text' ? e.conteudo.texto : `[template ${e.conteudo.template.nome}]`,
    );

  return {
    relogio,
    agora,
    repo,
    simulador,
    processadores,
    receber,
    textos,
    ultima: () => textos().at(-1) ?? '',
    vendasAtivas: () => repo.estado.vendas.filter((v) => v.excluidaEm === null),
  };
}
