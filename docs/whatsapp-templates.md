# Templates do WhatsApp (fora da janela de 24 h)

A Cloud API só aceita **texto livre** até 24 h depois da última mensagem do cliente
(janela de atendimento). Mensagens que o Pulso inicia — fechamento diário e alertas —
saem como **template aprovado** quando o dono não falou com o Pulso nas últimas 24 h.

Como o worker decide (`apps/worker/src/whatsapp/mensageiro.ts`):

| Situação | Envio |
|---|---|
| Resposta a uma mensagem do dono (lançado, hoje, semana, meta, painel, desfazer, ajuda, meta atingida) | texto livre (a mensagem dele acabou de abrir a janela) |
| Job (fechamento, alerta de movimento) e o dono falou há menos de 23 h 50 min | texto livre, igual à seção 6 da especificação |
| Job e o dono não falou nas últimas 24 h (ou nunca falou) | template |
| Texto livre recusado pela Meta com o erro `131047` (janela fechada) | reenvia como template |

A janela é medida pela última mensagem **recebida** da loja (`mensagens.direcao = entrada`),
com 10 min de folga.

## Templates para cadastrar

Cadastre no WhatsApp Manager (Gerenciador do WhatsApp → Modelos de mensagem → Criar modelo).
Os nomes e o texto têm de ser **exatamente** estes; o worker usa as constantes de
`apps/worker/src/whatsapp/templates.ts`.

### `pulso_fechamento_diario`

- **Categoria:** Utilidade
- **Idioma:** Português (BR) — `pt_BR`
- **Cabeçalho, rodapé e botões:** nenhum
- **Corpo:**

  ```
  🌙 {{1}}
  {{2}}

  Responda "painel" para ver os detalhes.
  ```

- **Exemplos para a revisão da Meta:**
  - `{{1}}`: `Fechamento de ter, 03/11`
  - `{{2}}`: `Faturamento: R$ 1.185,00 (+12% vs. terça passada) · 21 atendimentos · ticket médio R$ 56,43 · PIX 60% · Cartão 30% · Dinheiro 10% · Mais feito: Corte + barba · Meta do mês: 48%`

Usado em:
- Fechamento com vendas: `{{1}}` = primeira linha do texto da seção 6 sem o emoji; `{{2}}` = as demais linhas unidas por ` · `.
- Dia sem vendas: `{{1}}` = `Fechamento de DD/MM`; `{{2}}` = `Hoje não teve lançamento. Tudo certo?`

### `pulso_alerta`

- **Categoria:** Utilidade
- **Idioma:** Português (BR) — `pt_BR`
- **Cabeçalho, rodapé e botões:** nenhum
- **Corpo:**

  ```
  ⚠️ Aviso do Pulso: {{1}}
  {{2}}

  Responda "hoje" para ver o resumo do dia.
  ```

- **Exemplos para a revisão da Meta:**
  - `{{1}}`: `Poucos atendimentos hoje`
  - `{{2}}`: `Até agora: R$ 210,00, 45% do normal para este horário (média R$ 466,00).`

Usado no alerta de movimento das 15h (título `Vendas fracas hoje` para comércio e
`Poucos atendimentos hoje` para serviço). A meta atingida sempre sai como resposta a uma
venda, então vai em texto livre; se um dia virar job, use este template.

## Regras da Meta que o código respeita

- Parâmetros não podem ser vazios nem ter quebra de linha, tab ou mais de 4 espaços
  seguidos: `limparParametro` troca quebras por ` · `, junta espaços e usa `—` se ficar vazio.
- O corpo não pode começar nem terminar com variável: por isso o emoji no início e a frase
  fixa no fim.
- Corpo total até 1024 caracteres: cada parâmetro é cortado em 400.
- Categoria **Utilidade** (não Marketing): mensagens sobre a conta do próprio dono, sem
  promoção. Se a Meta reclassificar como Marketing, revise o texto em vez de aceitar.

## Depois de aprovados

1. Confira o status "Ativo" dos dois modelos no WhatsApp Manager.
2. Em produção, `WHATSAPP_MODO=real` com `WHATSAPP_TOKEN` e `WHATSAPP_PHONE_NUMBER_ID`.
3. Mudou o texto na Meta? Atualize `CORPO_TEMPLATES` em `templates.ts` (é o que fica gravado
   em `mensagens.corpo`) e este documento.
4. Template rejeitado ou pausado: o envio falha com erro permanente da Meta, o job vai para
   "failed" no BullMQ (sem novas tentativas) e aparece no log `job falhou`.
