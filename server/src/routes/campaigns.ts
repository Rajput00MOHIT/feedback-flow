import crypto from 'node:crypto';
import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../db/client.js';
import { authenticate, requireRole } from '../middleware/auth.js';
import { startSmsSurveySession } from '../services/smsReplyEngine.js';
import { renderSmsTemplate } from '../services/automationEngine.js';
import { recordAuditLog } from '../utils/audit.js';

export const campaignsRouter = Router();
campaignsRouter.use(authenticate);

// List campaigns with delivery & response counts
campaignsRouter.get('/', async (_req, res) => {
  const campaigns = await prisma.campaign.findMany({
    include: {
      survey: { select: { id: true, name: true, status: true } },
      recipients: { select: { status: true } },
      _count: { select: { surveyResponses: true, smsMessages: true } },
    },
    orderBy: { createdAt: 'desc' },
  });

  const enriched = campaigns.map((c) => {
    const total = c.recipients.length;
    const delivered = c.recipients.filter((r) => ['SENT', 'DELIVERED', 'RESPONDED'].includes(r.status)).length;
    const failed = c.recipients.filter((r) => r.status === 'FAILED').length;
    const responded = c.recipients.filter((r) => r.status === 'RESPONDED').length;
    return {
      ...c,
      stats: {
        totalRecipients: total,
        delivered,
        failed,
        responded,
        responseRate: total > 0 ? Math.round((responded / total) * 100) : 0,
      },
    };
  });

  res.json({ campaigns: enriched });
});

// Get campaign detail
campaignsRouter.get('/:id', async (req, res) => {
  const campaign = await prisma.campaign.findUnique({
    where: { id: String(req.params.id) },
    include: {
      survey: { include: { questions: { orderBy: { orderIndex: 'asc' } } } },
      recipients: {
        include: { contact: true },
        orderBy: { createdAt: 'desc' },
      },
      smsMessages: {
        include: { contact: { select: { fullName: true, phoneNumber: true } } },
        orderBy: { createdAt: 'desc' },
        take: 100,
      },
    },
  });
  if (!campaign) {
    res.status(404).json({ error: 'Campaign not found' });
    return;
  }
  res.json({ campaign });
});

const createCampaignSchema = z.object({
  name: z.string().min(2),
  surveyId: z.string().min(1),
  triggerType: z.enum(['MONDAY_EVENT', 'SCHEDULED', 'MANUAL']).default('MONDAY_EVENT'),
  recipientGroup: z.string().optional(),
  contactIds: z.array(z.string()).default([]),
  smsTemplate: z.string().min(5),
  sendImmediately: z.boolean().default(false),
  scheduledAt: z.string().nullable().optional(),
  timezone: z.string().default('UTC'),
});

// Create campaign
campaignsRouter.post('/', requireRole('ADMIN', 'MANAGER'), async (req, res) => {
  const parsed = createCampaignSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid campaign payload' });
    return;
  }

  const survey = await prisma.survey.findUnique({
    where: { id: parsed.data.surveyId },
    include: { questions: true },
  });
  if (!survey || survey.status !== 'PUBLISHED' || !survey.questions.length) {
    res.status(400).json({ error: 'Selected survey must be PUBLISHED and have at least one question' });
    return;
  }

  // Resolve eligible contacts
  const contacts = parsed.data.contactIds.length
    ? await prisma.contact.findMany({
        where: {
          id: { in: parsed.data.contactIds },
          contactStatus: 'ACTIVE',
          smsConsentStatus: 'OPTED_IN',
        },
      })
    : [];

  const campaign = await prisma.campaign.create({
    data: {
      name: parsed.data.name,
      surveyId: parsed.data.surveyId,
      triggerType: parsed.data.triggerType,
      recipientGroup: parsed.data.recipientGroup || null,
      smsTemplate: parsed.data.smsTemplate,
      status: parsed.data.sendImmediately
        ? 'PROCESSING'
        : parsed.data.scheduledAt
          ? 'SCHEDULED'
          : 'DRAFT',
      scheduledAt: parsed.data.scheduledAt ? new Date(parsed.data.scheduledAt) : null,
      timezone: parsed.data.timezone,
      createdById: req.user!.id,
      recipients: {
        create: contacts.map((c) => ({
          contactId: c.id,
          token: crypto.randomBytes(16).toString('hex'),
          status: 'PENDING',
        })),
      },
    },
    include: { recipients: { include: { contact: true } } },
  });

  if (parsed.data.sendImmediately && campaign.recipients.length > 0) {
    await dispatchCampaignRecipients(campaign.id);
  }

  const updated = await prisma.campaign.findUnique({
    where: { id: campaign.id },
    include: { recipients: { include: { contact: true } } },
  });

  await recordAuditLog({
    userId: req.user!.id,
    action: 'CAMPAIGN_CREATED',
    entityType: 'CAMPAIGN',
    entityId: campaign.id,
    details: { name: campaign.name, recipientCount: contacts.length },
    ipAddress: req.ip,
  });

  res.status(201).json({ campaign: updated });
});

export async function dispatchCampaignRecipients(campaignId: string) {
  const campaign = await prisma.campaign.findUnique({
    where: { id: campaignId },
    include: {
      recipients: { where: { status: 'PENDING' }, include: { contact: true } },
    },
  });
  if (!campaign) return;

  let sentCount = 0;
  let failedCount = 0;

  for (const r of campaign.recipients) {
    if (r.contact.smsConsentStatus !== 'OPTED_IN' || r.contact.contactStatus !== 'ACTIVE') {
      await prisma.campaignRecipient.update({
        where: { id: r.id },
        data: { status: 'SKIPPED', errorReason: 'Opted out or inactive' },
      });
      continue;
    }

    const firstName = r.contact.fullName.split(' ')[0] || r.contact.fullName;
    const intro = renderSmsTemplate(campaign.smsTemplate, {
      firstName,
      campaignName: campaign.name,
    });

    try {
      const { sendRes } = await startSmsSurveySession({
        contactId: r.contactId,
        campaignId: campaign.id,
        surveyId: campaign.surveyId,
        introMessage: intro,
        idempotencyKey: `cmp_${campaign.id}_${r.contactId}`,
      });

      await prisma.campaignRecipient.update({
        where: { id: r.id },
        data: {
          status: sendRes.success ? (sendRes.status === 'DELIVERED' ? 'DELIVERED' : 'SENT') : 'FAILED',
          sentAt: sendRes.success ? new Date() : null,
          errorReason: sendRes.error ?? null,
        },
      });

      if (sendRes.success) sentCount++;
      else failedCount++;
    } catch (err: any) {
      failedCount++;
      await prisma.campaignRecipient.update({
        where: { id: r.id },
        data: { status: 'FAILED', errorReason: err.message },
      });
    }
  }

  const finalStatus =
    failedCount > 0 && sentCount > 0
      ? 'PARTIALLY_DELIVERED'
      : failedCount > 0 && sentCount === 0
        ? 'FAILED'
        : 'SENT';

  await prisma.campaign.update({
    where: { id: campaign.id },
    data: { status: finalStatus, sentAt: new Date() },
  });
}

// Dispatch / send pending recipients
campaignsRouter.post('/:id/dispatch', requireRole('ADMIN', 'MANAGER'), async (req, res) => {
  await dispatchCampaignRecipients(String(req.params.id));
  const campaign = await prisma.campaign.findUnique({ where: { id: String(req.params.id) } });
  res.json({ campaign });
});

// Cancel campaign
campaignsRouter.post('/:id/cancel', requireRole('ADMIN', 'MANAGER'), async (req, res) => {
  const campaign = await prisma.campaign.update({
    where: { id: String(req.params.id) },
    data: { status: 'CANCELLED' },
  });
  res.json({ campaign });
});
