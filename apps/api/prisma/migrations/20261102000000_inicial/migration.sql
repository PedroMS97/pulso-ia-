-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateEnum
CREATE TYPE "tipo_loja" AS ENUM ('comercio', 'servico');

-- CreateEnum
CREATE TYPE "papel_usuario" AS ENUM ('dono');

-- CreateEnum
CREATE TYPE "metodo_pagamento" AS ENUM ('pix', 'cartao', 'dinheiro');

-- CreateEnum
CREATE TYPE "origem_venda" AS ENUM ('whatsapp', 'painel');

-- CreateEnum
CREATE TYPE "direcao_mensagem" AS ENUM ('entrada', 'saida');

-- CreateEnum
CREATE TYPE "status_mensagem" AS ENUM ('recebida', 'processada', 'ignorada', 'erro', 'enviada', 'entregue', 'lida', 'falhou');

-- CreateEnum
CREATE TYPE "tipo_alerta" AS ENUM ('fechamento_diario', 'alerta_movimento', 'meta_atingida');

-- CreateTable
CREATE TABLE "lojas" (
    "id" UUID NOT NULL,
    "nome" TEXT NOT NULL,
    "tipo" "tipo_loja" NOT NULL,
    "meta_mensal_centavos" INTEGER NOT NULL DEFAULT 0,
    "hora_fechamento" VARCHAR(5) NOT NULL DEFAULT '20:00',
    "dias_fechados" INTEGER[] DEFAULT ARRAY[]::INTEGER[],
    "ativo" BOOLEAN NOT NULL DEFAULT true,
    "criado_em" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "lojas_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "usuarios" (
    "id" UUID NOT NULL,
    "loja_id" UUID NOT NULL,
    "nome" TEXT NOT NULL,
    "telefone" TEXT NOT NULL,
    "papel" "papel_usuario" NOT NULL DEFAULT 'dono',
    "criado_em" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "usuarios_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "profissionais" (
    "id" UUID NOT NULL,
    "loja_id" UUID NOT NULL,
    "nome" TEXT NOT NULL,
    "comissao_pct" INTEGER NOT NULL DEFAULT 0,
    "ativo" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "profissionais_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "vendas" (
    "id" UUID NOT NULL,
    "loja_id" UUID NOT NULL,
    "valor_centavos" INTEGER NOT NULL,
    "metodo" "metodo_pagamento" NOT NULL,
    "descricao" TEXT NOT NULL,
    "profissional_id" UUID,
    "origem" "origem_venda" NOT NULL,
    "mensagem_id" UUID,
    "registrada_em" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "excluida_em" TIMESTAMPTZ(6),

    CONSTRAINT "vendas_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "mensagens" (
    "id" UUID NOT NULL,
    "loja_id" UUID,
    "direcao" "direcao_mensagem" NOT NULL,
    "wa_message_id" TEXT NOT NULL,
    "telefone" TEXT NOT NULL,
    "corpo" TEXT,
    "tipo" TEXT NOT NULL,
    "status" "status_mensagem" NOT NULL,
    "criado_em" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "mensagens_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "tokens_painel" (
    "id" UUID NOT NULL,
    "loja_id" UUID NOT NULL,
    "token_hash" CHAR(64) NOT NULL,
    "expira_em" TIMESTAMPTZ(6) NOT NULL,
    "usado_em" TIMESTAMPTZ(6),

    CONSTRAINT "tokens_painel_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "alertas_enviados" (
    "id" UUID NOT NULL,
    "loja_id" UUID NOT NULL,
    "tipo" "tipo_alerta" NOT NULL,
    "referencia" TEXT NOT NULL,
    "enviado_em" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "alertas_enviados_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "usuarios_telefone_key" ON "usuarios"("telefone");

-- CreateIndex
CREATE INDEX "usuarios_loja_id_idx" ON "usuarios"("loja_id");

-- CreateIndex
CREATE INDEX "profissionais_loja_id_idx" ON "profissionais"("loja_id");

-- CreateIndex
CREATE UNIQUE INDEX "vendas_mensagem_id_key" ON "vendas"("mensagem_id");

-- CreateIndex
CREATE INDEX "vendas_loja_id_registrada_em_idx" ON "vendas"("loja_id", "registrada_em");

-- CreateIndex
CREATE INDEX "vendas_profissional_id_idx" ON "vendas"("profissional_id");

-- CreateIndex
CREATE UNIQUE INDEX "mensagens_wa_message_id_key" ON "mensagens"("wa_message_id");

-- CreateIndex
CREATE INDEX "mensagens_loja_id_criado_em_idx" ON "mensagens"("loja_id", "criado_em");

-- CreateIndex
CREATE INDEX "mensagens_telefone_criado_em_idx" ON "mensagens"("telefone", "criado_em");

-- CreateIndex
CREATE UNIQUE INDEX "tokens_painel_token_hash_key" ON "tokens_painel"("token_hash");

-- CreateIndex
CREATE INDEX "tokens_painel_loja_id_idx" ON "tokens_painel"("loja_id");

-- CreateIndex
CREATE UNIQUE INDEX "alertas_enviados_loja_id_tipo_referencia_key" ON "alertas_enviados"("loja_id", "tipo", "referencia");

-- AddForeignKey
ALTER TABLE "usuarios" ADD CONSTRAINT "usuarios_loja_id_fkey" FOREIGN KEY ("loja_id") REFERENCES "lojas"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "profissionais" ADD CONSTRAINT "profissionais_loja_id_fkey" FOREIGN KEY ("loja_id") REFERENCES "lojas"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "vendas" ADD CONSTRAINT "vendas_loja_id_fkey" FOREIGN KEY ("loja_id") REFERENCES "lojas"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "vendas" ADD CONSTRAINT "vendas_profissional_id_fkey" FOREIGN KEY ("profissional_id") REFERENCES "profissionais"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "vendas" ADD CONSTRAINT "vendas_mensagem_id_fkey" FOREIGN KEY ("mensagem_id") REFERENCES "mensagens"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "mensagens" ADD CONSTRAINT "mensagens_loja_id_fkey" FOREIGN KEY ("loja_id") REFERENCES "lojas"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tokens_painel" ADD CONSTRAINT "tokens_painel_loja_id_fkey" FOREIGN KEY ("loja_id") REFERENCES "lojas"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "alertas_enviados" ADD CONSTRAINT "alertas_enviados_loja_id_fkey" FOREIGN KEY ("loja_id") REFERENCES "lojas"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

