# 002 — Cálculos, sessão do painel e rotas /painel e /admin

**Status:** aceita · **Tarefa:** 02-api-painel · **Data:** 2026-11-02

## Decisão

**Sessão do painel (sem tabela)**

- Token do link: 32 bytes aleatórios em base64url (`gerarTokenPainel` em `apps/api/src/sessao`). No banco só vai `sha256(token)` em hex (`tokens_painel.token_hash`), com `expira_em` = emissão + 24 h (`VALIDADE_PAINEL_MS`).
- `POST /painel/sessao` marca `usado_em` num `UPDATE … WHERE usado_em IS NULL AND expira_em > agora` (atômico, uso único). Erros 401: `token_invalido`, `token_expirado`, `token_usado`; 403 `loja_inativa`.
- Cookie `pulso_sessao` = `<lojaId>.<expiraEmMs>.<hmac-sha256 base64url>` com `SESSAO_SEGREDO`. `httpOnly`, `SameSite=Lax`, `Path=/`, `Secure` em produção, vale 24 h a partir da troca. Em produção `SESSAO_SEGREDO` é obrigatório (32+ caracteres). Fora de produção, sem segredo, a API usa um aleatório do processo.
- Sessão inválida ou ausente → 401 `nao_autenticado`; vencida → 401 `sessao_expirada`. Loja desativada derruba a sessão.
- Sem revogação antes de 24 h (não tem tabela de sessão). Fica aceito para o MVP.

**Para a tarefa 06 (comando `painel`)**: gerar o token como `gerarTokenPainel` (32 bytes, base64url), gravar `tokenHash` e `expiraEm` em `tokens_painel` e mandar `https://<WEB_URL>/p/<token>`. Se o worker precisar da função, ela pode ir para `packages/shared` (usa `node:crypto`).

**Rotas**

- Todas as consultas recebem `lojaId` da sessão. Query string/corpo com `lojaId` é ignorado (tem teste).
- Respostas validadas com os schemas de `contratos.ts` antes de enviar. Erros sempre `{ erro, mensagem }`, sem stack trace; zod → 400 `requisicao_invalida`.
- `DELETE /painel/vendas/:id`: 404 se a venda não é da loja; repetir a exclusão devolve o `excluidaEm` original (idempotente).
- `POST /admin/lojas`: `x-admin-key` comparado em tempo constante; `ADMIN_CHAVE` vazia → 503 `admin_desativado`; telefone repetido → 409 `telefone_em_uso`; resposta 201.
- `ranking por=profissional` só conta vendas com profissional; profissional não encontrado aparece como "Profissional removido".

**Cálculos (`packages/shared/calculos`)**

- Comparação de `7d`: os 7 dias anteriores até a mesma hora (janela de mesmo tamanho). `mes`: mês anterior até o mesmo dia/hora; se o dia não existe no mês anterior (31/03), usa o mês anterior inteiro.
- Série: `hoje` = uma barra por hora de 0h até a hora atual; `7d`/`mes` = um ponto por dia do início do período até hoje (o painel completa o resto do mês se quiser).
- Percentuais com 1 casa decimal. Ticket, comissão e meta diária com `Math.round`; "falta por dia" com `Math.ceil`.
- Ranking por item agrupa pela descrição normalizada (minúsculas, sem acento, espaços simples) e exibe a descrição da venda mais recente do grupo.

## Contratos alterados

- `ItemRankingCalculado` ganhou `nome` (aditivo).
- `calculos` passou a exportar também `partesLocais`, `instanteLocal`, `normalizarDescricao` e `arredondarPct`.
- `criarApp(opcoes)` aceita `producao`, `sessaoSegredo`, `adminChave`, `dados` (injeção do acesso a dados) e `agora` (relógio). `index.ts` passa os valores do env.

## Testes

- `packages/shared/src/calculos/calculos.test.ts`: período vazio, virada de mês e de ano, fuso (23h30), dia fechado, venda excluída, meta e alerta.
- `apps/api/src/rotas/painel/painel.test.ts`: a mesma suíte roda com dados em memória (sempre) e com Postgres real quando `DATABASE_URL_TESTE` está definido (aplica `prisma migrate deploy`, limpa as tabelas entre os testes).
