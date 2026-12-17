import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../db/client.js';
import { authenticate, requireRole } from '../middleware/auth.js';
import {
  fetchMondayBoards,
  hasMondayToken,
  setMondayToken,
  syncMondayBoard,
} from '../services/mondayAdapter.js';
import { handleMondayContactEvent } from '../services/automationEngine.js';
import { recordAuditLog } from '../utils/audit.js';

export const integrationsRouter = Router();
integrationsRouter.use(authenticate);

// List all integrations & recent sync logs
integrationsRouter.get('/', async (_req, res) => {
  const integrations = await prisma.integration.findMany({
    include: {
      syncLogs: { orderBy: { startedAt: 'desc' }, take: 15 },
    },
    orderBy: { provider: 'asc' },
  });
  res.json({ integrations, mondayTokenConfigured: hasMondayToken() });
});

// Connect monday.com (API token stored server-side only)
integrationsRouter.post('/monday/connect', requireRole('ADMIN'), async (req, res) => {
  const schema = z.object({ apiToken: z.string().min(3) });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Valid monday.com API token is required (or "sandbox" for test mode)' });
    return;
  }

  setMondayToken(parsed.data.apiToken.trim());

  try {
    const boards = await fetchMondayBoards();
    const hint =
      parsed.data.apiToken.trim() === 'sandbox'
        ? 'sandbox'
        : `...${parsed.data.apiToken.trim().slice(-4)}`;

    const integration = await prisma.integration.update({
      where: { provider: 'MONDAY' },
      data: {
        status: 'CONNECTED',
        credentialsHint: hint,
      },
    });

    await recordAuditLog({
      userId: req.user!.id,
      action: 'MONDAY_CONNECTED',
      entityType: 'INTEGRATION',
      entityId: integration.id,
      ipAddress: req.ip,
    });

    res.json({ integration, boards });
  } catch (err: any) {
    setMondayToken('');
    res.status(400).json({ error: `Failed to connect monday.com: ${err.message}` });
  }
});

// Fetch monday.com boards & columns dynamically
integrationsRouter.get('/monday/boards', requireRole('ADMIN', 'MANAGER'), async (_req, res) => {
  try {
    const boards = await fetchMondayBoards();
    res.json({ boards });
  } catch (err: any) {
    res.status(400).json({ error: err.message });
  }
});

// Save monday.com board & column field mapping
integrationsRouter.put('/monday/config', requireRole('ADMIN'), async (req, res) => {
  const schema = z.object({
    boardId: z.string().min(1),
    boardName: z.string().optional(),
    fieldMapping: z.record(z.string(), z.string()),
    autoSyncEnabled: z.boolean().default(true),
    syncIntervalMin: z.number().int().min(5).max(1440).default(30),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid monday.com configuration' });
    return;
  }

  const integration = await prisma.integration.update({
    where: { provider: 'MONDAY' },
    data: {
      configJson: JSON.stringify({
        boardId: parsed.data.boardId,
        boardName: parsed.data.boardName || '',
        fieldMapping: parsed.data.fieldMapping,
      }),
      autoSyncEnabled: parsed.data.autoSyncEnabled,
      syncIntervalMin: parsed.data.syncIntervalMin,
    },
  });

  res.json({ integration });
});

// Trigger manual monday.com sync
integrationsRouter.post('/monday/sync', requireRole('ADMIN', 'MANAGER'), async (req, res) => {
  const integration = await prisma.integration.findUnique({ where: { provider: 'MONDAY' } });
  if (!integration) {
    res.status(404).json({ error: 'monday.com integration not found' });
    return;
  }

  const cfg = JSON.parse(integration.configJson || '{}');
  if (!cfg.boardId) {
    res.status(400).json({ error: 'Please select a monday.com board and save mapping first' });
    return;
  }

  try {
    const result = await syncMondayBoard({
      boardId: cfg.boardId,
      fieldMapping: cfg.fieldMapping || {},
      triggerType: 'MANUAL',
      onContactSynced: async (contactId, item) => {
        await handleMondayContactEvent({
          contactId,
          eventType: 'MONDAY_SYNC',
          item,
        });
      },
    });
    res.json({ result });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// Configure SMS provider (Twilio / Vonage / Plivo / Sandbox)
integrationsRouter.put('/sms/config', requireRole('ADMIN'), async (req, res) => {
  const schema = z.object({
    provider: z.enum(['SANDBOX', 'TWILIO', 'VONAGE', 'PLIVO']),
    fromNumber: z.string().min(4),
    supportedRegions: z.array(z.string()).default(['US', 'CA', 'GB', 'AU']),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid SMS provider configuration' });
    return;
  }

  await prisma.appSetting.upsert({
    where: { key: 'activeSmsProvider' },
    update: { value: parsed.data.provider },
    create: { key: 'activeSmsProvider', value: parsed.data.provider },
  });

  const integration = await prisma.integration.upsert({
    where: { provider: parsed.data.provider },
    update: {
      status: 'CONNECTED',
      configJson: JSON.stringify({
        fromNumber: parsed.data.fromNumber,
        supportedRegions: parsed.data.supportedRegions,
      }),
    },
    create: {
      provider: parsed.data.provider,
      name: `${parsed.data.provider} SMS Gateway`,
      status: 'CONNECTED',
      configJson: JSON.stringify({
        fromNumber: parsed.data.fromNumber,
        supportedRegions: parsed.data.supportedRegions,
      }),
      credentialsHint: 'env-configured',
    },
  });

  await recordAuditLog({
    userId: req.user!.id,
    action: 'SMS_PROVIDER_UPDATED',
    entityType: 'INTEGRATION',
    entityId: integration.id,
    details: { provider: parsed.data.provider },
    ipAddress: req.ip,
  });

  res.json({ integration });
});
