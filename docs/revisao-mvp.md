# Revisão do MVP (tarefa 07)

**Data:** 2026-11-03 · **Base:** `master` em `5a9bfb4` (tarefas 01–06 integradas) · **Revisor:** agente `qa`

## Resumo

O fluxo do MVP funciona de ponta a ponta e **os números do painel batem com os das mensagens**
(hoje, semana, meta e também o fechamento diário). Build e testes passam do zero. Não achei
falha de isolamento entre lojas, valor em `float`, cálculo no fuso do servidor nem webhook sem
assinatura. O único item que **bloqueia** o piloto é operacional (templates da Meta). Em código,
o mais importante para corrigir é o `desfazer` que pode apagar a venda errada (R-02) e o link do
painel que diz "expirou" quando é aberto de novo (R-03).

| Classe | Itens |
|---|---|
| **Bloqueia** | R-01 |
| **Deveria corrigir** | R-02 a R-08 |
| **Sugestão** | R-09 a R-16 |

## Itens

### Bloqueia

**R-01 — Templates `pulso_fechamento_diario` e `pulso_alerta` ainda não estão cadastrados na Meta.**
`apps/worker/src/whatsapp/mensageiro.ts:72` — fora da janela de 24 h o fechamento e os alertas
saem por template. Sem template aprovado, a Meta recusa, o envio vira erro permanente e o dono
não recebe o fechamento. Como o dono normalmente não manda nada entre um fechamento e outro, isso
acontece quase todo dia, o que impede o critério do piloto (7 dias sem intervenção).
*Como reproduzir:* `WHATSAPP_MODO=real`, loja sem mensagem nas últimas 24 h, esperar a
`hora_fechamento`. *O que fazer:* cadastrar e aprovar os dois templates (texto em
`docs/whatsapp-templates.md`) antes de ligar as lojas piloto.

### Deveria corrigir

**R-02 — `desfazer` pode excluir a venda anterior quando duas vendas têm o mesmo `registrada_em`.**
`apps/worker/src/dados/prisma.ts:107` (`orderBy: [{ registradaEm: 'desc' }, { id: 'desc' }]`) e
`apps/worker/src/dados/memoria.ts:123`. A hora da venda vem do timestamp da Meta, que tem
resolução de **segundos**. Se o dono manda duas vendas no mesmo segundo (ou o WhatsApp entrega
duas mensagens com o mesmo timestamp), o desempate é o `id` (uuid aleatório): metade das vezes o
`desfazer` apaga a venda errada e responde "Desfeito" com o valor dela.
*Prova:* `apps/worker/src/processadores/revisao.test.ts` (`it.fails`; passa enquanto o defeito
existir). Apareceu primeiro no teste de ponta a ponta: "999 pix" + "desfazer" apagou o
"R$ 1.250,00" lançado no mesmo instante.
*O que fazer:* desempatar pela ordem de chegada (ex.: `mensagens.criado_em` da mensagem de
origem, ou uma coluna `criada_em`/sequência em `vendas`). Corrigido, troque `it.fails` por `it`.

**R-03 — Abrir de novo o mesmo link do painel mostra "Este link expirou", mesmo com a sessão válida.**
`apps/web/src/App.tsx:48-58` e `apps/web/src/api.ts:36-43`. O token é de uso único (certo), mas o
`token_usado` (401) cai em `linkExpirado` e a tela não tenta a sessão que já está no cookie. A
mensagem do WhatsApp diz "O link vale por 24 h", e o dono vai tocar no mesmo link várias vezes no
dia. *Como reproduzir:* mandar "painel", abrir o link, fechar a aba, tocar no mesmo link de novo
no WhatsApp → "Este link expirou." *O que fazer:* em `token_usado`, tentar `GET /painel/resumo`
com o cookie atual e só mostrar a tela de link expirado se der 401. (No navegador interno do
WhatsApp, que não guarda o cookie, continua pedindo novo link: aí o texto deveria dizer "já foi
usado", não "expirou".)

**R-04 — Produção sobe em modo simulador se `WHATSAPP_MODO` não for definido.**
`apps/api/src/env.ts:11` e `apps/worker/src/env.ts:8` (padrão `simulador`); `.env.example`
também traz `simulador`. Com `NODE_ENV=production` nada impede: o worker "envia" só para o log e
ninguém percebe, e a API registra `/dev/*` (o Caddy de produção não expõe, mas fica aberta na
rede interna, e `GET /dev/conversa` devolve o link do painel com o token).
*O que fazer:* recusar `NODE_ENV=production` com `WHATSAPP_MODO=simulador` (ou exigir uma flag
explícita) na API e no worker.

**R-05 — O CI não roda os testes contra o Postgres e roda com o fuso de São Paulo.**
`.github/workflows/ci.yml:41-46`. O CI tem serviço Postgres mas não define `DATABASE_URL_TESTE`,
então a suíte Postgres de `painel.test.ts` e a de `e2e.test.ts` nunca rodam lá. E `TZ:
America/Sao_Paulo` esconde qualquer cálculo feito no fuso do servidor (hoje não há: rodei tudo com
`TZ=UTC` e `TZ=Asia/Tokyo` e passou). *O que fazer:* no CI, criar `pulso_test` e definir
`DATABASE_URL_TESTE=postgresql://pulso:pulso@localhost:5432/pulso_test` (o e2e usa
`pulso_test_e2e`, criado pelo `migrate deploy`) e trocar para `TZ: UTC`.

**R-06 — Fechamento de um dia inteiro perdido não é recuperado (conhecido, decisão 006).**
`apps/worker/src/agendador.ts:42`. Se o worker fica fora de `hora_fechamento` até 23:59, o
fechamento daquele dia não sai. Para 7 dias sem intervenção, vale um alerta (log `error` ou
health check) quando um dia aberto termina sem linha `fechamento_diario` em `alertas_enviados`.

**R-07 — Telefone usado nos testes e na documentação pode ser real.**
O telefone de exemplo anterior (DDD 24, já substituído na tarefa 08) aparecia em `apps/worker/src/testes/cenario.ts:16`, `packages/shared/src/servidor/telefone.ts:17`,
`docs/decisoes/006-whatsapp-worker.md` e vários testes. Se for de alguém, é dado pessoal no
repositório (seção 10). *O que fazer:* confirmar que é fictício ou trocar por um número claramente
fictício (o e2e novo usa `+55 11 98765-0001`).

**R-08 — Sessão do painel não pode ser revogada antes de 24 h (conhecido, decisão 002).**
Se o dono encaminhar o link ou perder o celular, não há como derrubar a sessão além de desativar a
loja. Aceito para o piloto; registrar como pendência antes de abrir para mais lojas.

### Sugestão

**R-09 — Token do painel aparece em log de acesso.** O `Caddyfile` de produção loga todas as
requisições em stdout (`log { output stdout }`), incluindo `GET /p/<token>`. Quem lê o log antes do
dono abrir o link consegue a sessão. Filtrar `/p/*` do log (ou levar o token no fragmento `#`,
que não vai ao servidor).

**R-10 — "Venda avulsa" lidera o ranking.** No fluxo testado, "semana" respondeu
`1. Venda avulsa · R$ 1.330,00 (2)` e o fechamento `Mais feito: Venda avulsa`. É a descrição
padrão de quando não veio item; não diz nada ao dono. Tirar do top itens / "mais vendido" (ou
mostrar por último).

**R-11 — Percentuais por método somam mais de 100 %.** `GET /painel/metodos` devolveu 10,2 + 86,8 +
3,1 = 100,1 % (arredondamento independente). Na barra empilhada passa um pouco da largura. Usar o
método do maior resto para fechar em 100.

**R-12 — Variação com casas diferentes no WhatsApp e no painel.** A mensagem arredonda para inteiro
(`+12%`) e o painel mostra uma casa (`+12,3%`). Não é erro, mas o dono pode achar que os números não
batem. Padronizar.

**R-13 — Loja cadastrada depois da `hora_fechamento` recebe o fechamento no mesmo minuto.** No teste
real (cadastro às 20:40), o fechamento saiu às 20:41. Se a loja ainda não lançou nada, o primeiro
contato do Pulso vira "Hoje não teve lançamento. Tudo certo?". Pular o fechamento no dia do cadastro
quando ele acontece depois da hora.

**R-14 — Sem limite de requisições em `/admin/*` e nas respostas a números não cadastrados**
(o último é conhecido, decisão 006). Um `@fastify/rate-limit` simples nas duas pontas evita custo de
envio e tentativa de chave.

**R-15 — `prettier --check` acusa CRLF no Windows** (conhecido). Falta `.gitattributes` com
`* text=auto eol=lf`.

**R-16 — Ordem de "Últimos lançamentos" com vendas no mesmo segundo** é decidida pelo `id`
(`apps/api/src/rotas/painel/dados.ts`, mesma causa do R-02). Só visual; resolve junto com o R-02.

## Teste de ponta a ponta

`apps/api/src/e2e.test.ts` — API e worker no mesmo processo, modo simulador, mesmo caminho de
produção: `POST /admin/lojas` → `POST /dev/mensagem` → `receberMensagem` (gravação idempotente) →
fila → processador do worker (parser, cálculos, mensageiro, enviador simulador) → banco → rotas do
painel. Só a fila BullMQ é trocada por chamada direta ao processador.

1. Cadastra a loja (serviço, meta R$ 10.000,00, fecha domingo, profissional Rafa 40 %).
2. Lança 5 vendas: segunda 18:00 `Corte + barba 70 pix`; terça `corte 45 dinheiro rafa`,
   `barba 30 cartão`, `80`, `recebi R$ 1.250,00 no cartão`. Confere cada "✅ Lançado!".
3. Reenvia o mesmo `wa_message_id` duas vezes: uma venda só.
4. Pede `hoje`, `semana`, `meta` e `quero ver o painel`.
5. Troca o token do link por cookie (`POST /painel/sessao`); o segundo uso dá `token_usado`.
6. Confere o painel contra o texto das mensagens: hoje (total, quantidade, ticket, "Hoje:" do
   último lançamento), 7 dias (total, quantidade), meta (realizado, meta, % arredondado, falta por
   dia, dias abertos) — e os valores exatos (R$ 1.405,00 / 4 / R$ 351,25; R$ 1.475,00 / 5;
   14,8 % / R$ 355,21 / 24 dias).
7. Série, métodos, ranking por profissional (comissão R$ 18,00) e últimos lançamentos fecham com
   os mesmos totais.
8. Exclui uma venda no painel e o `hoje` do WhatsApp passa a refletir a exclusão.
9. `lojaId` na query é ignorado; sem cookie → 401.

Roda sempre em memória (API e worker sobre os mesmos arrays) e, com `DATABASE_URL_TESTE`, também
no Postgres (banco próprio `<nome>_e2e`, para não colidir com o `painel.test.ts` que limpa o dele
em paralelo).

### Execução manual no ambiente completo

`docker compose up` (db, redis, api, worker de verdade com BullMQ, web e proxy em
`http://localhost:8080`), relógio real (terça 03/11/2026, 20:40), loja nova, as mesmas 5 vendas
pelo `POST /dev/mensagem`:

| | Mensagem | Painel |
|---|---|---|
| Hoje | R$ 1.475,00 · 5 atendimentos · ticket R$ 295,00 | `147500` · `5` · `29500` |
| Semana | R$ 1.475,00 · 5 atendimentos | `147500` · `5` |
| Meta | R$ 1.475,00 de R$ 10.000,00 (15%) · R$ 355,21/dia · 24 dias | `147500` · `14.8` · `35521` · `24` |
| Fechamento (20:41) | R$ 1.475,00 · 5 · ticket R$ 295,00 · PIX 10% · Cartão 87% · Dinheiro 3% · Rafa R$ 45,00 · meta 15% | idem |

`GET /p/<token>` serviu o SPA (200), `POST /painel/sessao` devolveu `pulso_sessao` `HttpOnly;
SameSite=Lax` de 24 h. Nos logs do worker o telefone sai mascarado (`+55 11 9****-0001`).

## O que foi verificado

| # | Item da checklist | Resultado | Evidência |
|---|---|---|---|
| 1 | `pnpm install`, `pnpm -r build`, `pnpm -r test` do zero | ok | shared 134, worker 35 + 1 `it.fails`, api 40, web 22 |
| 1b | Suíte com Postgres (`DATABASE_URL_TESTE`) | ok | api 67 testes, 2 execuções seguidas |
| 2 | Critérios da tarefa 07 | ok | este documento; e2e automatizado; números batem; build/test |
| 3 | Isolamento por loja | ok | toda consulta de `dados/*.ts` filtra `lojaId` (exceções documentadas: identificação por telefone e agendador); painel ignora `lojaId` do cliente (testado no e2e) |
| 4 | Dinheiro | ok | sem `parseFloat`/`toFixed`; parser lê em centavos inteiros; `/ 100` só para exibir no painel; comissão e meta com `Math.round`/`Math.ceil` em `shared` |
| 5 | Fuso | ok | cálculos via `Intl` com `America/Sao_Paulo`; todos os testes passam com `TZ=UTC` e `TZ=Asia/Tokyo` |
| 6 | Webhook | ok | HMAC-SHA256 em tempo constante sobre o corpo cru, 401 sem segredo/assinatura; idempotente por `wa_message_id` (único no banco + `jobId` + venda única por `mensagem_id`; testado no e2e) |
| 7 | Segredos e telefones | ver R-07, R-09 | segredos só por env, `.env.example` sem valores; logs com telefone mascarado e sem conteúdo (exceto o envio simulado, por decisão) |
| 8 | Escopo | ok | nada de maquininha, ERP, estoque, multiusuário, exportação ou cobrança ("maquininha" só como sinônimo de cartão no parser) |

## Arquivos desta revisão

- `apps/api/src/e2e.test.ts` (novo) — teste de ponta a ponta.
- `apps/worker/src/processadores/revisao.test.ts` (novo) — prova do R-02.
- `docs/revisao-mvp.md` (este).

Nenhum código de produção nem contrato foi alterado.
