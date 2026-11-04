import { describe, expect, it } from 'vitest';
import { hashTokenPainel } from '@pulso/shared/servidor';
import { LOJA_ID, RAFA_ID, TELEFONE, cenario } from '../testes/cenario.js';

// Terça, 03/11/2026, 10:00 em São Paulo (UTC-3).
const TERCA_10H = '2026-11-03T13:00:00Z';

describe('mensagem recebida (simulador, ponta a ponta)', () => {
  it('"corte 45 pix" grava a venda e responde "✅ Lançado!"', async () => {
    const c = cenario({ agora: TERCA_10H });
    const msg = await c.receber('corte 45 pix');

    expect(c.vendasAtivas()).toHaveLength(1);
    expect(c.vendasAtivas()[0]).toMatchObject({
      lojaId: LOJA_ID,
      valorCentavos: 4500,
      metodo: 'pix',
      descricao: 'Corte',
      origem: 'whatsapp',
      mensagemId: msg.id,
    });
    expect(c.ultima()).toBe('✅ Lançado! R$ 45,00 · PIX · Corte\nHoje: R$ 45,00 em 1 atendimento');
    expect(c.simulador.enviados[0]!.telefone).toBe(TELEFONE);

    // A mensagem foi associada à loja e marcada; a resposta ficou registrada como saída.
    expect(msg).toMatchObject({ status: 'processada', lojaId: LOJA_ID });
    const saida = c.repo.estado.mensagens.find((m) => m.direcao === 'saida');
    expect(saida).toMatchObject({ lojaId: LOJA_ID, telefone: TELEFONE, tipo: 'text' });
    expect(saida!.corpo).toContain('✅ Lançado!');
  });

  it('o mesmo webhook (mesmo wa_message_id) processado duas vezes grava uma venda só', async () => {
    const c = cenario({ agora: TERCA_10H });
    await c.receber('corte 45 pix', { waMessageId: 'wamid.REPETIDO' });
    await c.receber('corte 45 pix', { waMessageId: 'wamid.REPETIDO' });
    expect(c.vendasAtivas()).toHaveLength(1);
    expect(c.textos()).toHaveLength(1);
  });

  it('retry depois de gravar a venda (envio falhou) não duplica a venda', async () => {
    let falhar = true;
    const enviados: string[] = [];
    const c = cenario({
      agora: TERCA_10H,
      enviador: {
        async enviar(_tel, conteudo) {
          if (falhar) throw new Error('rede caiu');
          enviados.push(conteudo.tipo === 'text' ? conteudo.texto : '');
          return { waMessageId: `out.${enviados.length}` };
        },
      },
    });
    await expect(c.receber('corte 45 pix', { waMessageId: 'wamid.X' })).rejects.toThrow();
    falhar = false;
    await c.receber('corte 45 pix', { waMessageId: 'wamid.X' });
    expect(c.vendasAtivas()).toHaveLength(1);
    expect(enviados[0]).toMatch(/^✅ Lançado!/);
  });

  it('reconhece o profissional e avisa quando assume PIX', async () => {
    const c = cenario({ agora: TERCA_10H });
    await c.receber('corte 45 dinheiro rafa');
    expect(c.vendasAtivas()[0]).toMatchObject({ metodo: 'dinheiro', profissionalId: RAFA_ID });
    expect(c.ultima()).toContain('R$ 45,00 · Dinheiro · Corte · Rafa');

    await c.receber('80');
    expect(c.ultima()).toContain('lancei como PIX');
    expect(c.ultima()).toContain('Hoje: R$ 125,00 em 2 atendimentos');
  });

  it('valor ausente não lança e pede para repetir com exemplo', async () => {
    const c = cenario({ agora: TERCA_10H });
    await c.receber('vendi pix');
    expect(c.vendasAtivas()).toHaveLength(0);
    expect(c.ultima()).toContain('Não encontrei o valor');
    expect(c.ultima()).toContain('Exemplo: corte + barba 70 pix');
  });

  it('hoje: total, quantidade e comparação com a semana passada até a mesma hora', async () => {
    const c = cenario({ agora: TERCA_10H });
    // Terça passada, 09:00 (antes das 10h) e 11:00 (depois; não entra na comparação).
    c.repo.estado.vendas.push(
      venda(c, '2026-10-27T12:00:00Z', 5000),
      venda(c, '2026-10-27T14:00:00Z', 9900),
    );
    await c.receber('corte 45 pix');
    await c.receber('barba 30 pix');
    c.relogio.atual = new Date(c.relogio.atual.getTime() + 60_000);
    await c.receber('hoje');
    expect(c.ultima()).toBe(
      '📊 Hoje até agora: R$ 75,00\n2 atendimentos · ticket médio R$ 37,50\nvs. semana passada até esta hora: +50% (R$ 50,00)',
    );
  });

  it('semana: últimos 7 dias, melhor dia e top itens', async () => {
    const c = cenario({ agora: TERCA_10H });
    c.repo.estado.vendas.push(
      venda(c, '2026-11-02T15:00:00Z', 7000, 'Corte + barba'),
      venda(c, '2026-11-02T16:00:00Z', 7000, 'corte + barba'),
      venda(c, '2026-10-31T15:00:00Z', 4500, 'Corte'),
    );
    await c.receber('semana');
    const texto = c.ultima();
    expect(texto).toMatch(/^📅 Últimos 7 dias: R\$ 185,00/);
    expect(texto).toContain('3 atendimentos');
    expect(texto).toContain('R$ 140,00');
    expect(texto).toContain('1. corte + barba · R$ 140,00 (2)');
  });

  it('meta: realizado, % e quanto falta por dia aberto', async () => {
    const c = cenario({ agora: TERCA_10H, loja: { metaMensalCentavos: 1_000_000 } });
    c.repo.estado.vendas.push(venda(c, '2026-11-02T15:00:00Z', 250_000));
    await c.receber('meta');
    // Novembro/2026 a partir de terça 03 sem domingos: 24 dias abertos; falta 7.500,00.
    expect(c.ultima()).toBe(
      '🎯 Meta do mês: R$ 2.500,00 de R$ 10.000,00 (25%)\nFaltam R$ 7.500,00: R$ 312,50 por dia nos 24 dias abertos que restam.',
    );
  });

  it('painel: grava só o hash do token e manda link válido por 24 h', async () => {
    const c = cenario({ agora: TERCA_10H });
    await c.receber('quero ver o painel');
    const link = /https:\/\/pulso\.test\/p\/([A-Za-z0-9_-]{43})/.exec(c.ultima());
    expect(link).not.toBeNull();
    const token = link![1]!;
    expect(c.repo.estado.tokens).toHaveLength(1);
    expect(c.repo.estado.tokens[0]).toMatchObject({
      lojaId: LOJA_ID,
      tokenHash: hashTokenPainel(token),
      expiraEm: new Date(new Date(TERCA_10H).getTime() + 24 * 3600 * 1000),
    });
    expect(JSON.stringify(c.repo.estado.tokens)).not.toContain(token);
  });

  it('desfazer: exclui a última venda dos últimos 10 minutos (exclusão lógica)', async () => {
    const c = cenario({ agora: TERCA_10H });
    await c.receber('corte 45 pix');
    c.relogio.atual = new Date(c.relogio.atual.getTime() + 5 * 60 * 1000);
    await c.receber('desfazer');
    expect(c.ultima()).toBe('↩️ Desfeito: R$ 45,00 · PIX · Corte');
    expect(c.vendasAtivas()).toHaveLength(0);
    expect(c.repo.estado.vendas).toHaveLength(1); // nunca apaga

    await c.receber('barba 30 pix');
    c.relogio.atual = new Date(c.relogio.atual.getTime() + 11 * 60 * 1000);
    await c.receber('desfazer');
    expect(c.ultima()).toBe('Não achei lançamento dos últimos 10 minutos para desfazer.');
    expect(c.vendasAtivas()).toHaveLength(1);
  });

  it('ajuda para "oi", para áudio e para mensagem não entendida', async () => {
    const c = cenario({ agora: TERCA_10H });
    await c.receber('oi');
    expect(c.ultima()).toMatch(/^👋 Sou o Pulso/);
    await c.receber(null, { tipo: 'audio' });
    expect(c.ultima()).toMatch(/^👋 Sou o Pulso/);
    expect(c.repo.estado.mensagens.at(-2)?.status).toBe('ignorada');
  });

  it('telefone não cadastrado recebe aviso e nada é gravado', async () => {
    const c = cenario({ agora: TERCA_10H });
    await c.receber('corte 45 pix', { telefone: '+5511999998888' });
    expect(c.vendasAtivas()).toHaveLength(0);
    expect(c.ultima()).toContain('não está cadastrado');
  });

  it('acha a loja mesmo com o wa_id sem o 9º dígito', async () => {
    const c = cenario({ agora: TERCA_10H });
    await c.receber('corte 45 pix', { telefone: '+551187650001' });
    expect(c.vendasAtivas()).toHaveLength(1);
    expect(c.simulador.enviados[0]!.telefone).toBe('+551187650001');
  });

  it('meta atingida: avisa uma vez quando o mês cruza 100%', async () => {
    const c = cenario({ agora: TERCA_10H, loja: { metaMensalCentavos: 10_000 } });
    c.repo.estado.vendas.push(venda(c, '2026-11-02T15:00:00Z', 6_000));
    await c.receber('corte 30 pix');
    expect(c.textos()).toHaveLength(1);
    await c.receber('corte 45 pix');
    expect(c.textos()).toHaveLength(3);
    expect(c.ultima()).toBe('🎉 Meta do mês batida!\nR$ 135,00 de R$ 100,00 (135%).');
    await c.receber('barba 30 pix');
    expect(c.textos()).toHaveLength(4); // só o "Lançado"
    expect(c.repo.estado.alertas).toEqual([
      expect.objectContaining({ tipo: 'meta_atingida', referencia: '2026-11' }),
    ]);
  });
});

function venda(
  c: ReturnType<typeof cenario>,
  iso: string,
  valorCentavos: number,
  descricao = 'Corte',
) {
  return {
    id: `v-${c.repo.estado.vendas.length + 1}-${iso}`,
    lojaId: LOJA_ID,
    valorCentavos,
    metodo: 'pix' as const,
    descricao,
    profissionalId: null,
    origem: 'painel' as const,
    mensagemId: null,
    registradaEm: new Date(iso),
    excluidaEm: null,
  };
}
