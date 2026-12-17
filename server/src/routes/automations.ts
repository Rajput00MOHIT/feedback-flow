import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../db/client.js';
import { authenticate, requireRole } from '../middleware/auth.js';
import { handleMondayContactEvent } from '../services/automationEngine.js';

export const automationsRouter = Router();
automationsRouter.use(authenticate);

automationsRouter.get('/', async (_req, res) => {
  const rules = await prisma.automationRule.findMany({
    include: { survey: { select: { id: true, name: true, status: true } } },
    orderBy: { createdAt: 'desc' },
  });
  res.json({ rules });
});

const ruleSchema = z.object({
  name: z.string().min(2),
  description: z.string().optional(),
  triggerType: z.enum([
    'MONDAY_ITEM_CREATED',
    'MONDAY_STATUS_CHANGED',
    'MONDAY_SYNC',
    'NEGATIVE_FEEDBACK',
  ]),
  conditionJson: z.string().default('{}'),
  actionType: z.enum(['SEND_SURVEY_SMS', 'NOTIFY_MANAGER', 'SYNC_MONDAY']),
  surveyId: z.string().nullable().optional(),
  smsTemplate: z.string().optional(),
  isEnabled: z.boolean().default(true),
});

automationsRouter.post('/', requireRole('ADMIN', 'MANAGER'), async (req, res) => {
  const parsed = ruleSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid automation rule' });
    return;
  }

  const rule = await prisma.automationRule.create({
    data: {
      name: parsed.data.name,
      description: parsed.data.description,
      triggerType: parsed.data.triggerType,
      conditionJson: parsed.data.conditionJson,
      actionType: parsed.data.actionType,
      surveyId: parsed.data.surveyId || null,
      smsTemplate: parsed.data.smsTemplate,
      isEnabled: parsed.data.isEnabled,
    },
    include: { survey: { select: { id: true, name: true, status: true } } },
  });

  res.status(201).json({ rule });
});

automationsRouter.patch('/:id', requireRole('ADMIN', 'MANAGER'), async (req, res) => {
  const parsed = ruleSchema.partial().safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid update payload' });
    return;
  }

  const rule = await prisma.automationRule.update({
    where: { id: String(req.params.id) },
    data: parsed.data,
    include: { survey: { select: { id: true, name: true, status: true } } },
  });
  res.json({ rule });
});

automationsRouter.delete('/:id', requireRole('ADMIN', 'MANAGER'), async (req, res) => {
  await prisma.automationRule.delete({ where: { id: String(req.params.id) } });
  res.json({ success: true });
});

// Test-fire a monday.com event automation for a specific contact
automationsRouter.post('/test-trigger', requireRole('ADMIN', 'MANAGER'), async (req, res) => {
  const schema = z.object({
    contactId: z.string().min(1),
    eventType: z.enum(['MONDAY_ITEM_CREATED', 'MONDAY_STATUS_CHANGED', 'MONDAY_SYNC']),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid test trigger payload' });
    return;
  }

  const result = await handleMondayContactEvent({
    contactId: parsed.data.contactId,
    eventType: parsed.data.eventType,
  });

  res.json(result);
});
