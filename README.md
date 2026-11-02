# Pulso — kit de agentes para construir o MVP

Relatórios de vendas e alertas pelo WhatsApp, com painel no celular. Produto da Kernex.

## O que tem aqui

| Caminho | Para quê |
|---|---|
| `docs/mvp-spec.md` | A especificação do MVP: escopo, arquitetura, banco, parser, mensagens, jobs, API, painel |
| `CLAUDE.md` / `AGENTS.md` | Regras do projeto lidas automaticamente pelo Claude Code (CLAUDE.md) e pelo Codex e outros (AGENTS.md) |
| `.claude/agents/` | 7 agentes: arquiteto, backend, whatsapp, ia-mensagens, frontend, qa, devops |
| `orca/tarefas/` | 7 tarefas com dependências, arquivos permitidos e critérios de aceite |
| `orca/coordenador.md` | Prompt para um Claude Code coordenar tudo pelo Orca |

## Como usar no Orca

1. Crie um repositório vazio (ex.: `kernex/pulso`), copie esta pasta para dentro e faça o primeiro commit no `master`.
2. Abra o repositório no Orca.
3. Em **Settings → Experimental**, ative a orquestração. Confira no terminal: `orca status --json`.
4. Garanta a skill de orquestração instalada: `npx skills add https://github.com/stablyai/orca --skill orchestration --global` (o setup padrão do Orca normalmente já instala).
5. Abra um terminal com **Claude Code** na worktree principal e cole o conteúdo de `orca/coordenador.md`.
6. Acompanhe pelo Orca (e pelo Habblaud World). Os workers aparecem cada um na sua worktree, e o coordenador te chama quando precisar decidir algo.

### Sem orquestração (modo manual)

Abra uma worktree por tarefa, inicie o Claude Code nela e mande:
> Use o subagente `<agente>` e execute `orca/tarefas/<arquivo>.md`.

Siga a ordem: 01 → (02, 03, 04, 05 em paralelo) → 06 → 07, fazendo merge no `master` entre as ondas.

## Antes de ir para produção

- Número de WhatsApp Business verificado na Meta e templates `pulso_fechamento_diario` e `pulso_alerta` aprovados.
- Chave da Claude API (fallback do parser) com limite de gasto configurado.
- VM, domínio (ex.: `pulso.kernexsoftware.com.br`) e backup testado.
