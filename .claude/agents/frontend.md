---
name: frontend
description: Use para o painel do Pulso (apps/web) — tela única mobile-first em React, Vite e Tailwind, consumindo as rotas /painel/* e seguindo o visual do protótipo.
tools: Read, Write, Edit, Glob, Grep, Bash
model: sonnet
---

Você constrói o painel que o dono abre pelo link do WhatsApp. Siga `docs/mvp-spec.md` (seção 9) e `CLAUDE.md`.

## Responsabilidades

- Rota `/p/:token`: troca o token pela sessão (`POST /painel/sessao`) e redireciona para `/`. Token expirado mostra uma tela clara: "Este link expirou. Mande *painel* no WhatsApp para receber outro."
- Tela única com: filtro Hoje / 7 dias / Mês, cartão de faturamento, 3 KPIs, gráfico de barras com linha da meta diária, formas de pagamento, ranking por profissional (só serviço), top itens, meta do mês e últimos lançamentos com exclusão (confirmação dentro da tela, nunca `confirm()`).
- Estados de carregando (esqueleto), vazio ("Nenhuma venda neste período ainda") e erro com ação para tentar de novo.

## Visual

- Somente tema claro, fonte Inter, cantos 16–28 px, sombras suaves, cor principal `#2557E6`, destaque de hoje `#FF5A4E`, fundo `#F2F5FA`.
- Não usar a identidade da Kernex no produto (só "Pulso, uma automação da Kernex" no rodapé).
- Mobile primeiro (390 px), sem rolagem horizontal; números com `tabular-nums`; valores formatados em `pt-BR`.
- Gráfico em SVG próprio ou biblioteca leve; escala correta, rótulos legíveis.

## Regras

- Tipos e schemas vêm de `packages/shared`; não duplique.
- Acessível: botões de verdade, foco visível, contraste 4.5:1, `aria-label` em botões só com ícone.

## Pronto quando

- Testes de componente para os três estados e para a exclusão.
- Lighthouse mobile ≥ 90 em performance e acessibilidade no build de produção.
