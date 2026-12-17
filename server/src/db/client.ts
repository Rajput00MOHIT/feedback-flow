import fs from 'node:fs';
import path from 'node:path';
import { PrismaClient } from '@prisma/client';

if (
  process.env.VERCEL &&
  !process.env.PRISMA_BUILD &&
  (!process.env.DATABASE_URL || process.env.DATABASE_URL.startsWith('file:'))
) {
  const tmpDb = '/tmp/feedbackflow.db';
  if (!fs.existsSync(tmpDb)) {
    const bundledDb = path.resolve(process.cwd(), 'server/prisma/dev.db');
    if (fs.existsSync(bundledDb)) {
      fs.copyFileSync(bundledDb, tmpDb);
    }
  }
  process.env.DATABASE_URL = `file:${tmpDb}`;
}

export const prisma = new PrismaClient();
