import fs from 'node:fs';
import path from 'node:path';

// On Vercel serverless, the bundle directory is read-only; copy SQLite DB to /tmp if no Postgres URL is set
if (process.env.VERCEL && (!process.env.DATABASE_URL || process.env.DATABASE_URL.startsWith('file:'))) {
  const tmpDb = '/tmp/feedbackflow.db';
  if (!fs.existsSync(tmpDb)) {
    const bundledDb = path.resolve(process.cwd(), 'server/prisma/dev.db');
    if (fs.existsSync(bundledDb)) {
      fs.copyFileSync(bundledDb, tmpDb);
    }
  }
  process.env.DATABASE_URL = `file:${tmpDb}`;
}

let appPromise: Promise<any> | null = null;

async function getApp() {
  if (!appPromise) {
    appPromise = (async () => {
      const [{ createApp }, { prisma }, { seedDatabase }] = await Promise.all([
        import('../server/dist/app.js'),
        import('../server/dist/db/client.js'),
        import('../server/dist/db/seed.js'),
      ]);
      const count = await prisma.user.count().catch(() => 0);
      if (count === 0) {
        await seedDatabase().catch((err: any) => console.error('Seed error:', err));
      }
      return createApp();
    })();
  }
  return appPromise;
}

export default async function handler(req: any, res: any) {
  const app = await getApp();
  return app(req, res);
}
