# 001 — Stack, estrutura do monorepo e contratos iniciais

**Status:** aceita · **Tarefa:** 01-fundacao · **Data:** 2026-11-02

## Contexto

Seis agentes vão trabalhar em paralelo (api, parser, devops, web, worker, QA). Eles precisam de um monorepo que compile desde o primeiro dia e de contratos fixos entre as partes.

## Decisão

**Ferramentas**

- pnpm workspaces (`apps/*`, `packages/*`), Node ≥ 20, TypeScript 5.9 estrito (`strict`, `noUncheckedIndexedAccess`), ESM em todos os pacotes.
- Lint: ESLint 9 (flat config) + typescript-eslint na raiz (`pnpm lint`). Formatação: Prettier (`pnpm format`), sem formatar `*.md`.
- Testes: Vitest em cada pacote (`pnpm -r test`).
- Nomes dos pacotes: `api`, `worker`, `web` (os comandos do CLAUDE.md usam `pnpm --filter api`) e `@pulso/shared`.
- `@pulso/shared` compila com `tsc` para `dist/` e é importado pela raiz (`import { … } from '@pulso/shared'`). `pnpm -r build` respeita a ordem (shared primeiro).

**Dependências e motivo**

| Pacote | Dependência | Por quê |
|---|---|---|
| shared | `zod` 4 | schemas dos contratos, da fila e da saída do LLM |
| api | `fastify` 5, `@fastify/cookie` | servidor HTTP; cookie httpOnly da sessão do painel (tarefa 02) |
| api | `bullmq` | o webhook enfileira `mensagem-recebida` (tarefa 06); já instalado para a tarefa 06 não precisar mexer no `package.json` |
| api, worker | `@prisma/client` 6, `prisma` 6 | ORM. Fixado na 6.x: a 7+ exige driver adapter e `prisma.config.ts`, desnecessário no MVP |
| worker | `bullmq` | filas e jobs agendados |
| web | `react` 19, `vite`, `tailwindcss` 4 (`@tailwindcss/vite`) | painel |
| dev | `tsx` | `dev` com watch na api e no worker |

**Prisma**

- Schema em `apps/api/prisma/schema.prisma`, tabelas/colunas em snake_case (`@@map`/`@map`), modelos em camelCase. Ids `uuid`, datas `timestamptz`, dinheiro `Int` em centavos.
- O client é gerado por `postinstall` na raiz (`prisma generate --schema apps/api/prisma/schema.prisma`) e compartilhado pela api e pelo worker. Assim os dois builds não geram ao mesmo tempo. Depois de mudar o schema: `pnpm --filter api prisma migrate dev` (gera de novo) ou `pnpm --filter api db:generate`.
- Primeira migração: `prisma/migrations/20261102000000_inicial`.

**Além da seção 4 da especificação**

- Enums no banco: `status_mensagem` (`recebida`, `processada`, `ignorada`, `erro`, `enviada`, `entregue`, `lida`, `falhou`) e `tipo_alerta` (`fechamento_diario`, `alerta_movimento`, `meta_atingida`). `mensagens.tipo` fica texto livre (tipos da Cloud API).
- `vendas.mensagem_id` é **único**: uma mensagem gera no máximo uma venda. É uma segunda trava de idempotência, além de `mensagens.wa_message_id`.
- Índices extras: `mensagens (loja_id, criado_em)`, `mensagens (telefone, criado_em)` (para a janela de 24 h), `loja_id` em `usuarios`, `profissionais`, `tokens_painel`, e `vendas.profissional_id`.
- `tokens_painel.token_hash` é `char(64)` (sha256 em hex) e único.
- Não tem tabela de sessão: a tarefa 02 decide se usa cookie assinado (`SESSAO_SEGREDO`) com `lojaId` e expiração.

**Contratos em `packages/shared`**

- `tipos.ts`: enums de domínio (zod + tipos), constantes (`FUSO_HORARIO`, `VALOR_MAXIMO_CENTAVOS`, `JANELA_DESFAZER_MS`, `VALIDADE_PAINEL_MS`), `NaoImplementado`.
- `contratos.ts`: query/corpo/resposta de todas as rotas `/painel/*` e de `POST /admin/lojas` (header `x-admin-key`), mais `erroRespostaSchema` e o mapa `ROTAS_PAINEL`. Nenhum schema do painel aceita `lojaId`. Datas em ISO 8601 com offset. Percentuais como número (12.5 = 12,5%), variações `null` quando a base é 0. `GET /painel/resumo` inclui `loja { nome, tipo }` para o painel escolher KPIs de comércio ou serviço.
- `fila.ts`: nomes das filas (`mensagem-recebida`, `fechamento-diario`, `alerta-movimento`), schemas dos payloads e `jobId` determinístico (`msg:<wa_message_id>`, `fechamento:<loja>:<data>`, `alerta-movimento:<loja>:<data>`). "Meta atingida" não tem fila: roda dentro do processamento da venda.
- `parser/`: `parsear(mensagem, opcoes): Promise<ResultadoParser>`, com fallback LLM injetável (`FallbackLlm`), `saidaLlmSchema` e timeout padrão de 5 s. Stub.
- `mensagens/`: `formatarMensagem(entrada: EntradaMensagem): string`, com uma variante por texto da seção 6 e dos jobs. Fica em `mensagens/` (e não em `parser/`) porque é a pasta da tarefa 03. Stub.
- `calculos/`: funções puras com `agora` explícito (intervalos de período e de comparação, totais, ticket, variação, métodos, série, ranking, comissão, meta, alerta de movimento). Stubs.

**Esqueletos**

- `apps/api`: `criarApp()` registra um plugin vazio por grupo (`rotas/painel`, `rotas/admin`, `rotas/webhooks`, `rotas/dev`, este só no simulador). Assim cada tarefa só mexe na sua pasta. `GET /saude`.
- `apps/worker`: um `Worker` BullMQ por fila, com processadores stub.
- `apps/web`: Vite + React + Tailwind 4 com tokens `primaria #2557E6`, `hoje #FF5A4E` e a fonte Inter.

## Consequências

- Contratos mudam só com registro aqui em `docs/decisoes/`. API e web validam/consomem os mesmos schemas.
- O `docker-compose.yml` mínimo (db, redis) fica com a tarefa 04, que vai completá-lo.
- Os stubs lançam `NaoImplementado`. `stubs.test.ts` em shared deve ser trocado pelos testes reais nas tarefas 02 e 03.
