import { createApp } from '../server/dist/app.js';
import { prisma } from '../server/dist/db/client.js';
import { seedDatabase } from '../server/dist/db/seed.js';

const app = createApp();
let seeded = false;

export default async function handler(req: any, res: any) {
  if (!seeded) {
    try {
      const count = await prisma.user.count();
      if (count === 0) {
        await seedDatabase();
      }
      seeded = true;
    } catch (err) {
      console.error('Vercel cold-start seed check failed:', err);
    }
  }
  return app(req, res);
}
