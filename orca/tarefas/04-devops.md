# Tarefa 04 — Ambiente local, CI e produção

- **Agente:** `devops` (use `.claude/agents/devops.md`)
- **Depende de:** 01
- **Worktree:** nova, a partir do `master` atualizado

## Objetivo

Deixar `docker compose up` subindo tudo e o CI rodando em cada PR.

Leia antes: `CLAUDE.md` e `docs/mvp-spec.md`.

## Arquivos que você pode mexer

- `docker-compose*.yml`, `**/Dockerfile`, `Caddyfile`, `.github/workflows/**`, `.env.example`, `scripts/backup*`, `docs/deploy.md`

## Critérios de aceite

- [ ] `docker compose up` sobe db, redis, api, worker e web do zero
- [ ] CI com lint, build e testes, Postgres e Redis como serviços
- [ ] `docker-compose.prod.yml` + Caddy com HTTPS
- [ ] Backup diário com retenção de 7 dias e restauração documentada
- [ ] `pnpm -r build` e `pnpm -r test` passando

## Ao terminar

Faça commit na sua branch com mensagem clara e envie o `worker_done` com um resumo de três partes: o que foi feito, o que ficou de fora e qualquer contrato que mudou.
