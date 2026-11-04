# 011 — Correções de backend da revisão (R-02, R-04, R-06, R-07, R-16)

**Status:** aceita · **Tarefa:** 08-correcao-backend · **Data:** 2026-11-03

Itens de `docs/revisao-mvp.md`.

## Contratos que mudaram

- **Schema do banco: `vendas.sequencia`** (`SERIAL NOT NULL`, Prisma
  `sequencia Int @default(autoincrement())`). Migração nova
  `apps/api/prisma/migrations/20261103000000_vendas_sequencia` (a inicial não foi editada).
  Vendas já existentes são numeradas por `registrada_em`, `mensagens.criado_em` da mensagem de
  origem e `id`; o contador da sequência continua depois do maior número. A coluna não sai em
  nenhuma resposta da API.
- **Worker, `Repositorio`:** novo `alertaRegistrado(lojaId, tipo, referencia)`;
  `LojaWorker.criadoEm?: Date` (o Prisma sempre preenche; opcional só para os testes em memória).
- **Worker, `agendador.ts`:** nova `verificarFechamentosPerdidos`, chamada por
  `iniciarAgendador` a cada rodada.
- **Env (api e worker):** com `NODE_ENV=production`, `WHATSAPP_MODO` precisa estar definido e
  ser `real`. Sem ele, ou com `simulador`, `carregarEnv` lança erro e o processo não sobe.
  Desenvolvimento e teste continuam com `simulador` como padrão.

## Decisões

### R-02 / R-16: desempate pela ordem de chegada

O `registrada_em` vem do timestamp da Meta, que tem resolução de segundos. Antes o desempate era
o `id` (uuid aleatório), então o `desfazer` e "Últimos lançamentos" podiam escolher a venda
errada. Agora os dois ordenam por `registrada_em desc, sequencia desc`.

- Escolhi uma sequência do banco em vez de `criada_em default now()`: `now()` pode repetir
  (mesma transação, relógio com pouca resolução) e uma sequência é estritamente crescente.
  O `mensagens.criado_em` da mensagem de origem não serviria para vendas sem mensagem
  (origem `painel`) e exigiria um join.
- `Int` (e não `BigInt`) basta para o MVP e evita `bigint` no cliente Prisma.
- Nas implementações em memória (worker e API) a ordem de chegada é a posição no array, que
  equivale à `sequencia`.
- Testes: `apps/worker/src/processadores/revisao.test.ts` virou `it` e ganhou a versão Postgres
  (banco `<DATABASE_URL_TESTE>_worker`, quatro vendas no mesmo segundo e três `desfazer`);
  `painel.test.ts` ganhou o caso de seis vendas no mesmo segundo (memória e Postgres).

### R-04: produção não sobe em modo simulador

A verificação roda antes do parse do zod, sobre as variáveis cruas, para que
`WHATSAPP_MODO` ausente ou vazio em produção dê erro em vez de cair no padrão. Os Dockerfiles e o
`docker-compose.prod.yml` já definem `NODE_ENV=production`; o `.env` de produção precisa ter
`WHATSAPP_MODO=real` (já está em `docs/deploy.md`). O `.env.example` continua com `simulador`,
que é o certo para desenvolvimento. Testes em `apps/{api,worker}/src/env.test.ts`, inclusive
subindo o `src/index.ts` de verdade e conferindo que o processo sai com o erro.

### R-06: fechamento perdido vira log `error`

A cada rodada, o agendador olha o dia anterior (local, `America/Sao_Paulo`) de cada loja ativa.
Se o dia estava aberto, a loja já existia no `hora_fechamento` daquele dia e não há linha
`fechamento_diario` em `alertas_enviados`, sai um log `error` com `lojaId`, `data` e `tipo`
(sem telefone). O fechamento atrasado **não** é reenviado.

- "Uma vez por loja/dia" é garantido por processo: um `Set` em memória guarda o que já foi
  verificado no dia anterior e é limpo quando o dia muda. Se o worker reiniciar, ou se houver
  mais de um worker, o aviso pode sair de novo (uma vez por processo). Evitei persistir o aviso
  porque exigiria um novo valor em `tipo_alerta` (tipo em `packages/shared`, fora desta tarefa);
  para um log de operação, repetir após um restart é aceitável.
- Testes com relógio falso em `apps/worker/src/agendador.test.ts`.

### R-07: telefone de exemplo

O número com DDD 24 foi trocado por `+55 11 98765-0001` (o mesmo do e2e) em testes, código de
exemplo e docs, e as variantes também: sem o 9º dígito `+55 11 8765-0001`, máscara
`+55 11 9****-0001`. Ficou de fora `.claude/agents/whatsapp.md`, que mostra só a máscara
(`9****-2947`, sem o número completo) e não está entre os arquivos desta tarefa.
