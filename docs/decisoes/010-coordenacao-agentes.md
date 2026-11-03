# 010 — Divisão dos workers entre Claude Code e OpenCode

- **Data:** 2026-11-02
- **Quem decidiu:** coordenador, a pedido do Pedro ("divida os agentes com o opencode para gastar menos tokens")

## Decisão

| Tarefa | Worker | Motivo |
|---|---|---|
| 01, 02, 03 | Claude (`--agent claude`) | já concluídas antes do pedido |
| 04, 05 | Claude | já estavam em andamento; trocar no meio desperdiçaria o trabalho feito |
| 06 whatsapp-worker | Claude | integra webhook, fila, parser, cálculos e jobs: é a tarefa de maior risco |
| 07 revisão | OpenCode (`--agent opencode`) | revisão + teste e2e, escopo restrito a `*.test.ts` e `docs/revisao-mvp.md` |
| Retentativas de correção pequenas | OpenCode | ajustes pontuais com o erro já descrito |

O OpenCode não carrega os subagentes de `.claude/agents/`; o brief dele manda ler
`.claude/agents/<agente>.md` como instruções. Ele usa o modelo da configuração local do OpenCode.

**Atualização (2026-11-03):** o OpenCode não iniciou (`Database is not empty and has no session table`,
banco local do OpenCode). A pedido do Pedro, os testes no OpenCode ficaram suspensos; a 07 e as
correções passam a rodar no Claude até o OpenCode voltar.

A verificação do coordenador (install, build, test, merge) não muda.
