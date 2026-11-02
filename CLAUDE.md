# Pulso (Kernex)

Relatórios de vendas e alertas pelo WhatsApp, com painel mobile. A especificação completa está em `docs/mvp-spec.md` — leia antes de qualquer tarefa e não construa nada que esteja em "Fora do escopo".

## Estrutura

```
apps/api       Fastify + TypeScript + Prisma (PostgreSQL)
apps/worker    BullMQ + Redis: mensagens recebidas, jobs agendados, envio pela WhatsApp Cloud API
apps/web       React + Vite + Tailwind (painel)
packages/shared  tipos, schemas zod, parser de mensagens, cálculos
docs/          especificação e decisões (docs/decisoes/NNN-titulo.md)
orca/          tarefas e prompt do coordenador para rodar no Orca
```

## Regras do projeto

- Idioma: código e nomes em português quando forem do domínio (`vendas`, `loja`, `valorCentavos`); termos técnicos em inglês são ok. Textos ao usuário em português do Brasil.
- Dinheiro em **centavos (inteiro)**. Datas em `timestamptz`, cálculos de dia/semana/mês sempre em `America/Sao_Paulo`.
- Toda consulta ao banco filtra por `lojaId`. O painel nunca recebe `lojaId` do cliente.
- Webhook do WhatsApp é idempotente por `wa_message_id`.
- Cálculos e parser só em `packages/shared`, com testes (Vitest). API e worker importam de lá.
- Não usar a identidade visual da Kernex no produto. Painel: tema claro, Inter, cantos arredondados, cor principal `#2557E6`.
- Segredos só em variáveis de ambiente. Mantenha `.env.example` atualizado, sem valores reais.
- Nada de API não oficial do WhatsApp.

## Comandos

```
pnpm install
docker compose up -d db redis
pnpm -r build
pnpm -r test
pnpm --filter api dev | pnpm --filter worker dev | pnpm --filter web dev
pnpm --filter api prisma migrate dev
```

## Como trabalhar

- Cada tarefa vem de `orca/tarefas/`. Respeite a seção "Arquivos que você pode mexer"; fora dela, só com motivo escrito no resumo final.
- Antes de terminar: `pnpm -r build` e `pnpm -r test` passando, e os critérios de aceite da tarefa conferidos um por um.
- Mudou um contrato (schema do banco, rota, tipo em `shared`)? Registre em `docs/decisoes/` e avise no resumo.
- Dúvida que bloqueia: pergunte ao coordenador (no Orca, `orca orchestration ask`) em vez de adivinhar.

## Agentes disponíveis (.claude/agents)

arquiteto · backend · whatsapp · ia-mensagens · frontend · qa · devops
