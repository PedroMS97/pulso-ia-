# Status do MVP do Pulso

**Data:** 2026-11-03 · **Branch:** `master` · Tarefas 01 a 07 integradas.

`pnpm lint`, `pnpm -r build` e `pnpm -r test` passam: shared 134, api 40, worker 35 (+1 `it.fails`
que prova o R-02), web 22. O teste de ponta a ponta (`apps/api/src/e2e.test.ts`) e uma execução
manual com `docker compose up` confirmaram que **os números do painel batem com os das mensagens**.

## O que está pronto

| Área | Entregue | Tarefa |
|---|---|---|
| Base | Monorepo pnpm, TypeScript estrito, schema Prisma com as 7 tabelas, contratos zod em `packages/shared` | 01 |
| Cálculos e API | `shared/calculos` (fuso São Paulo, centavos), `POST /painel/sessao`, `GET /painel/*`, `DELETE /painel/vendas/:id`, `POST /admin/lojas` | 02 |
| Parser e textos | Regras determinísticas + fallback LLM (JSON validado, timeout 5 s); textos de lançado, hoje, semana, meta, fechamento, ajuda | 03 |
| Ambiente | `docker compose up` (db, redis, api, worker, web, proxy em `:8080`), CI, produção com Caddy/HTTPS, backup diário com 7 dias de retenção | 04 |
| Painel | `/p/:token`, todos os blocos da seção 9, exclusão com confirmação, Lighthouse mobile 93–94 / 100 | 05 |
| WhatsApp | Webhook com `X-Hub-Signature-256` e idempotência, worker com todos os comandos, fechamento 20h, alerta 15h, meta atingida, simulador | 06 |
| Revisão | Relatório `docs/revisao-mvp.md` e e2e automatizado | 07 |

Decisões registradas: `docs/decisoes/001-stack.md`, `002-api-painel-sessao.md`,
`006-whatsapp-worker.md`, `010-coordenacao-agentes.md`.

## Como testar no simulador (5 passos)

1. **Configurar:** `cp .env.example .env` e preencher `ADMIN_CHAVE` (qualquer valor local) e
   `SESSAO_SEGREDO`. Deixe `WHATSAPP_MODO=simulador`.
2. **Subir:** `docker compose up`. Tudo fica em `http://localhost:8080` (painel e API na mesma origem).
3. **Cadastrar a loja:**
   ```sh
   curl -X POST http://localhost:8080/admin/lojas -H "content-type: application/json" \
     -H "x-admin-key: <ADMIN_CHAVE>" -d '{"nome":"Barbearia Teste","tipo":"servico",
     "metaMensalCentavos":1000000,"diasFechados":[0],
     "dono":{"nome":"Dono","telefone":"+5511987650001"},
     "profissionais":[{"nome":"Rafa","comissaoPct":40}]}'
   ```
4. **Conversar:** mande mensagens como se fosse o dono e veja as respostas:
   ```sh
   curl -X POST http://localhost:8080/dev/mensagem -H "content-type: application/json" \
     -d '{"telefone":"+5511987650001","texto":"corte 45 pix"}'
   curl "http://localhost:8080/dev/conversa?telefone=%2B5511987650001"
   ```
   Teste também `hoje`, `semana`, `meta`, `desfazer` e `oi`.
5. **Abrir o painel:** mande `painel`, copie o link `http://localhost:8080/p/<token>` da conversa e
   abra no navegador (de preferência no modo celular do DevTools). Confira os números com as
   mensagens.

Sem banco, só o painel com dados falsos: `VITE_MOCK=1 pnpm --filter web dev` e abra `/p/demo`.

## Pendências da revisão (tarefa 07)

Detalhes, arquivos e linhas em `docs/revisao-mvp.md`.

**Bloqueia o piloto**
- **R-01** Templates `pulso_fechamento_diario` e `pulso_alerta` não estão cadastrados na Meta. Sem
  eles o fechamento não chega fora da janela de 24 h.

**Deveria corrigir antes do piloto**
- **R-02** `desfazer` pode apagar a venda errada quando duas vendas caem no mesmo segundo.
- **R-03** Abrir de novo o mesmo link do painel mostra "Este link expirou" mesmo com a sessão válida.
- **R-04** Produção sobe em modo simulador se `WHATSAPP_MODO` não for definido.
- **R-05** CI não roda a suíte contra Postgres (`DATABASE_URL_TESTE`) e usa `TZ` de São Paulo.
- **R-06** Fechamento de um dia inteiro perdido não é recuperado nem gera alerta.
- **R-07** Telefone de exemplo (DDD 24) nos testes e docs podia ser real: trocado por `+55 11 98765-0001` na tarefa 08.
- **R-08** Sessão do painel não pode ser revogada antes de 24 h (aceito para o piloto).

**Sugestões:** R-09 token do painel no log do Caddy, R-10 "Venda avulsa" no topo do ranking,
R-11 percentuais somando 100,1 %, R-12 casas decimais diferentes entre WhatsApp e painel,
R-13 fechamento no dia do cadastro, R-14 rate limit em `/admin/*`, R-15 `.gitattributes` com
`eol=lf`, R-16 ordem dos últimos lançamentos no mesmo segundo.

## O que falta para a primeira loja piloto

Depende de você (conta, aprovação ou gasto):

1. **Número na Meta:** conta Meta Business verificada, app com WhatsApp Cloud API, número dedicado
   ao Pulso. Gerar token permanente (usuário do sistema) e anotar `WHATSAPP_PHONE_NUMBER_ID`,
   `WHATSAPP_TOKEN` e `WHATSAPP_APP_SECRET`; escolher um `WHATSAPP_VERIFY_TOKEN`.
2. **Templates aprovados:** cadastrar `pulso_fechamento_diario` e `pulso_alerta` (categoria
   utilidade) com o texto de `docs/whatsapp-templates.md` e esperar a aprovação.
3. **VM:** AWS Lightsail ou GCP (2 GB de RAM bastam para o piloto), com Docker. É custo mensal.
4. **Domínio:** apontar o DNS para a VM; o Caddy emite o HTTPS. Preencher `DOMINIO` e `ACME_EMAIL`.
5. **Subir produção:** seguir `docs/deploy.md` (`docker-compose.prod.yml`, `WHATSAPP_MODO=real`,
   segredos novos) e configurar o webhook na Meta para `https://<DOMINIO>/webhooks/whatsapp`.
6. **Chave da Claude API** (`ANTHROPIC_API_KEY`) para o fallback do parser. É opcional: sem ela,
   mensagens que as regras não entendem recebem a ajuda.
7. **Política de privacidade e termo de uso** simples para as lojas (seção 10 da spec), ainda não
   escritos.
8. **Corrigir R-02 a R-07** (trabalho de código, sem custo).
9. **Cadastrar as 2 lojas** com `POST /admin/lojas` e acompanhar 7 dias seguidos.
