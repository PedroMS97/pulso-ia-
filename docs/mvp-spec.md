# Pulso — especificação do MVP

> Produto da Kernex. Relatórios de vendas e alertas pelo WhatsApp, com painel no celular, para comércio (pet shop, loja de roupa) e serviço (barbearia, salão, clínica, oficina).

## 1. Objetivo do MVP

Um dono de negócio consegue, sem instalar nada:

1. Lançar uma venda mandando uma mensagem para o número do Pulso ("corte + barba 70 pix").
2. Receber todo dia às 20h o fechamento do dia no WhatsApp.
3. Perguntar "hoje", "semana" ou "meta" e receber o resumo na hora.
4. Pedir "painel" e receber um link (válido por 24 h) para o dashboard no celular.
5. Receber alertas: movimento abaixo do normal e meta atingida.

Critério de pronto do MVP: **2 lojas piloto usando por 7 dias seguidos sem intervenção manual da Kernex.**

## 2. Fora do escopo (não construir agora)

- Integração com maquininha (Mercado Pago, Stone, PagBank) e com sistemas de gestão (Bling, Tiny).
- Estoque, contas a pagar, cadastro de produtos.
- Vários usuários por loja, permissões, exportação para Excel.
- App de loja (o painel é web, mobile-first).
- Cobrança da assinatura do Pulso (feita fora do sistema no piloto).

## 3. Arquitetura

```
WhatsApp Cloud API (Meta)
        │ webhook (POST /webhooks/whatsapp)
        ▼
 apps/api  (Fastify + TypeScript)  ──►  PostgreSQL (Prisma)
        │  enfileira                         ▲
        ▼                                    │
 apps/worker (BullMQ + Redis)  ─────────────┘
   - processa mensagens recebidas
   - jobs agendados: fechamento 20h, alertas
   - envia mensagens pela Cloud API
        
 apps/web  (React + Vite + Tailwind)  ──►  apps/api  (GET /painel/*)
 packages/shared (tipos, schemas zod, parser de mensagens, cálculos)
```

- Monorepo com **pnpm workspaces**. Node 20 LTS, TypeScript estrito.
- **Um número de WhatsApp do Pulso** atende todas as lojas. A loja é identificada pelo telefone de quem manda a mensagem (`usuarios.telefone`).
- Fuso horário fixo `America/Sao_Paulo` em todos os cálculos de dia, semana e mês.
- Dinheiro sempre em **centavos (inteiro)**. Nunca `float` para valores.

## 4. Modelo de dados (Prisma / PostgreSQL)

| Tabela | Campos principais |
|---|---|
| `lojas` | id (uuid), nome, tipo (`comercio` \| `servico`), meta_mensal_centavos, hora_fechamento (padrão `20:00`), dias_fechados (int[] 0=dom), ativo, criado_em |
| `usuarios` | id, loja_id, nome, telefone (E.164, único), papel (`dono`), criado_em |
| `profissionais` | id, loja_id, nome, comissao_pct (int, 0–100), ativo |
| `vendas` | id, loja_id, valor_centavos, metodo (`pix` \| `cartao` \| `dinheiro`), descricao, profissional_id (nulo), origem (`whatsapp` \| `painel`), mensagem_id (nulo), registrada_em (timestamptz), excluida_em (nulo) |
| `mensagens` | id, loja_id (nulo), direcao (`entrada` \| `saida`), wa_message_id (único), telefone, corpo, tipo, status, criado_em |
| `tokens_painel` | id, loja_id, token_hash (sha256), expira_em, usado_em |
| `alertas_enviados` | id, loja_id, tipo, referencia (ex.: data), enviado_em — único por (loja_id, tipo, referencia) |

Regras:
- Toda consulta filtra por `loja_id`. Nenhum endpoint do painel aceita `loja_id` vindo do cliente: ele sai do token.
- `vendas` nunca é apagada: exclusão é `excluida_em`.
- `mensagens.wa_message_id` único garante que um webhook repetido não lance a venda duas vezes (idempotência).

## 5. Interpretação das mensagens (packages/shared/parser)

Ordem:
1. **Regras determinísticas** (regex) resolvem a maioria: valor (`70`, `70,50`, `R$ 1.250`), método (`pix`, `cartão`/`débito`/`crédito` → `cartao`, `dinheiro`/`espécie`), comandos (`hoje`, `semana`, `meta`, `painel`, `ajuda`, `desfazer`).
2. Se a regra não tiver certeza, **fallback para LLM** (Claude API) com saída em JSON validada por zod: `{ intencao, valor_centavos, metodo, descricao, profissional }`.
3. Sem método informado: assume `pix` e avisa na resposta.
4. Valor ausente, zero ou acima de R$ 100.000: não lança; pede para repetir com exemplo.
5. `desfazer` marca a última venda da loja (feita nos últimos 10 minutos) como excluída.

Exemplos que DEVEM passar nos testes:

| Mensagem | Resultado |
|---|---|
| `vendi 150 pix ração` | venda 15000, pix, "Ração" |
| `Corte + barba 70 pix` | venda 7000, pix, "Corte + barba" |
| `corte 45 dinheiro rafa` | venda 4500, dinheiro, "Corte", profissional Rafa |
| `recebi R$ 1.250,00 no cartão` | venda 125000, cartao, "Venda avulsa" |
| `80` | venda 8000, pix (assumido) |
| `como está hoje?` | comando hoje |
| `quero ver o painel` | comando painel |
| `oi` | ajuda |
| `vendi pix` | erro: valor ausente |

## 6. Mensagens do Pulso (textos)

- **Lançado:** `✅ Lançado! R$ 70,00 · PIX · Corte + barba` + linha `Hoje: R$ 1.185,00 em 21 atendimentos`. Usar "vendas" para `comercio` e "atendimentos" para `servico`.
- **Hoje:** total até agora, quantidade, ticket médio, comparação com o mesmo dia da semana anterior até a mesma hora.
- **Semana:** últimos 7 dias vs. 7 anteriores, melhor dia, top 3 itens.
- **Meta:** realizado, % da meta, quanto falta por dia aberto restante.
- **Fechamento diário (job):** faturamento, variação vs. mesmo dia da semana passada, quantidade, ticket, % por método, mais vendido, por profissional (se houver), % da meta.
- **Painel:** link `https://<web>/p/<token>` válido por 24 h.

Fora da janela de 24 h de conversa do WhatsApp, mensagens iniciadas pelo Pulso (fechamento, alertas) **precisam de template aprovado na Meta** (categoria utilidade). Criar os templates `pulso_fechamento_diario` e `pulso_alerta` e manter o texto livre só dentro da janela.

## 7. Jobs agendados (apps/worker)

| Job | Quando | Regra |
|---|---|---|
| Fechamento diário | `hora_fechamento` de cada loja, dias abertos | Não envia se a loja teve 0 vendas no dia; envia "Hoje não teve lançamento. Tudo certo?" |
| Alerta de movimento | 15h, dias abertos | Faturamento até 15h < 70% da média das últimas 4 semanas no mesmo dia da semana até 15h. Uma vez por dia. Só com ≥ 4 semanas de histórico. |
| Meta atingida | após cada venda | Quando o mês cruza 100% da meta. Uma vez por mês. |

Todos os envios registram em `alertas_enviados` para não duplicar.

## 8. API

| Método e rota | Uso |
|---|---|
| `GET /webhooks/whatsapp` | verificação do webhook (hub.challenge) |
| `POST /webhooks/whatsapp` | recebe mensagens; valida assinatura `X-Hub-Signature-256`; responde 200 rápido e enfileira |
| `POST /painel/sessao` | troca `token` do link por cookie de sessão httpOnly (24 h) |
| `GET /painel/resumo?periodo=hoje\|7d\|mes` | faturamento, quantidade, ticket, variações, % meta |
| `GET /painel/serie?periodo=` | faturamento por dia (ou por hora em `hoje`) e meta diária |
| `GET /painel/metodos?periodo=` | totais por método |
| `GET /painel/ranking?periodo=&por=item\|profissional` | top itens ou profissionais (com comissão) |
| `GET /painel/vendas?limite=20` | últimos lançamentos |
| `DELETE /painel/vendas/:id` | exclusão lógica |
| `POST /admin/lojas` | (protegido por chave de admin) cria loja, dono e profissionais no onboarding |

Cálculos (soma, ticket, variações, meta diária) ficam em `packages/shared/calculos` e são usados pela API e pelo worker, com testes.

## 9. Painel (apps/web)

Referência visual: protótipo "Pulso" (demonstração). Uma tela mobile-first:
- Filtro Hoje / 7 dias / Mês.
- Cartão principal com faturamento e variação.
- 3 KPIs: quantidade, ticket médio e meta (comércio) ou faltas (serviço; no MVP mostrar "—").
- Gráfico de barras por dia com linha tracejada da meta diária; dia de hoje destacado.
- Formas de pagamento (barra empilhada + valores).
- Ranking por profissional com comissão (só `servico`) e top produtos/serviços.
- Progresso da meta do mês.
- Últimos lançamentos com opção de excluir (confirmação dentro da tela).

Visual: **somente tema claro**, fonte **Inter**, cantos arredondados (16–28 px), sombras suaves, cor principal `#2557E6`, destaque de "hoje" `#FF5A4E`. **Não usar a identidade visual da Kernex no produto.**

## 10. Segurança e LGPD

- Validar assinatura do webhook da Meta; rejeitar sem assinatura.
- Tokens do painel: 32 bytes aleatórios, só o hash no banco, uso único para criar a sessão.
- Segredos só por variável de ambiente (`.env.example` sem valores reais).
- Logs sem telefone completo nem conteúdo de mensagem.
- Política de privacidade e termo de uso simples para as lojas piloto.

## 11. Ambientes

- `docker compose up` sobe Postgres, Redis, api, worker e web localmente.
- Modo **simulador**: variável `WHATSAPP_MODO=simulador` troca o envio real por um log e expõe `POST /dev/mensagem` para testar sem a Meta.
- Produção: uma VM (AWS Lightsail ou GCP) com Docker Compose, HTTPS por Caddy, backup diário do Postgres.
