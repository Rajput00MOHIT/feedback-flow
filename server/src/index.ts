import 'dotenv/config';
import { createApp } from './app.js';
import { prisma } from './db/client.js';
import { seedDatabase } from './db/seed.js';
import { hasMondayToken, syncMondayBoard } from './services/mondayAdapter.js';
import { handleMondayContactEvent } from './services/automationEngine.js';

const PORT = Number(process.env.PORT || 4000);
const app = createApp();

// Auto-seed initial admin/settings only on an empty database
async function ensureSeeded() {
  const userCount = await prisma.user.count();
  if (userCount === 0) {
    await seedDatabase();
  }
}

// Background automatic monday.com sync scheduler
setInterval(async () => {
  try {
    if (!hasMondayToken()) return;
    const integration = await prisma.integration.findUnique({ where: { provider: 'MONDAY' } });
    if (!integration || !integration.autoSyncEnabled || integration.status !== 'CONNECTED') return;

    const now = Date.now();
    const last = integration.lastSyncAt ? integration.lastSyncAt.getTime() : 0;
    const intervalMs = integration.syncIntervalMin * 60 * 1000;
    if (now - last < intervalMs) return;

    const cfg = JSON.parse(integration.configJson || '{}');
    if (!cfg.boardId) return;

    await syncMondayBoard({
      boardId: cfg.boardId,
      fieldMapping: cfg.fieldMapping || {},
      triggerType: 'SCHEDULED',
      onContactSynced: async (contactId, item) => {
        await handleMondayContactEvent({ contactId, eventType: 'MONDAY_SYNC', item });
      },
    });
  } catch (err) {
    console.error('Background monday.com sync error:', err);
  }
}, 60_000);

ensureSeeded()
  .then(() => {
    app.listen(PORT, () => {
      console.log(`FeedbackFlow server listening on http://localhost:${PORT}`);
    });
  })
  .catch((err) => {
    console.error('Failed to initialize server:', err);
    process.exit(1);
  });
