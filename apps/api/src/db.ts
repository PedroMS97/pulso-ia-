import { PrismaClient } from '@prisma/client';

/** Cliente Prisma único do processo. Toda consulta deve filtrar por `lojaId`. */
export const prisma = new PrismaClient();
