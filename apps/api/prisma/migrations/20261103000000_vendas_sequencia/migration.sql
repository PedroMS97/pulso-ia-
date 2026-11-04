-- R-02 / R-16 (decisão 011): ordem de chegada das vendas, para desempatar `registrada_em` igual
-- (o timestamp da Meta tem resolução de segundos).

-- AlterTable
ALTER TABLE "vendas" ADD COLUMN     "sequencia" SERIAL NOT NULL;

-- Vendas já existentes: numera pela melhor ordem conhecida (registrada_em, chegada da mensagem
-- de origem, id), em vez da ordem física da tabela.
UPDATE "vendas" AS v
SET "sequencia" = o.n
FROM (
    SELECT v2."id",
           row_number() OVER (ORDER BY v2."registrada_em", m."criado_em" NULLS FIRST, v2."id") AS n
    FROM "vendas" AS v2
    LEFT JOIN "mensagens" AS m ON m."id" = v2."mensagem_id"
) AS o
WHERE o."id" = v."id";

SELECT setval(
    pg_get_serial_sequence('"vendas"', 'sequencia'),
    COALESCE((SELECT max("sequencia") FROM "vendas"), 0) + 1,
    false
);
