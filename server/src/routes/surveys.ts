import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../db/client.js';
import { authenticate, requireRole } from '../middleware/auth.js';
import { recordAuditLog } from '../utils/audit.js';

export const surveysRouter = Router();
surveysRouter.use(authenticate);

const questionSchema = z.object({
  id: z.string().optional(),
  orderIndex: z.number().int().min(0),
  type: z.enum([
    'RATING_1_5',
    'YES_NO',
    'MULTIPLE_CHOICE',
    'SINGLE_CHOICE',
    'SHORT_TEXT',
    'LONG_TEXT',
  ]),
  prompt: z.string().min(1),
  options: z.array(z.string()).optional(),
  isRequired: z.boolean().default(true),
});

const surveySchema = z.object({
  name: z.string().min(2),
  description: z.string().optional(),
  internalRef: z.string().optional(),
  category: z.string().default('Customer Support'),
  introMessage: z.string().optional(),
  thankYouMessage: z.string().default('Thank you for your feedback! Your response has been recorded.'),
  status: z.enum(['DRAFT', 'PUBLISHED', 'ARCHIVED']).default('DRAFT'),
  isActive: z.boolean().default(true),
  allowDuplicateSubmit: z.boolean().default(false),
  expiresAt: z.string().nullable().optional(),
  questions: z.array(questionSchema).min(1),
});

// List surveys
surveysRouter.get('/', async (_req, res) => {
  const surveys = await prisma.survey.findMany({
    include: {
      questions: { orderBy: { orderIndex: 'asc' } },
      _count: { select: { surveyResponses: true, campaigns: true } },
    },
    orderBy: { updatedAt: 'desc' },
  });
  res.json({ surveys });
});

// Get single survey
surveysRouter.get('/:id', async (req, res) => {
  const survey = await prisma.survey.findUnique({
    where: { id: String(req.params.id) },
    include: {
      questions: { orderBy: { orderIndex: 'asc' } },
      _count: { select: { surveyResponses: true, campaigns: true } },
    },
  });
  if (!survey) {
    res.status(404).json({ error: 'Survey not found' });
    return;
  }
  res.json({ survey });
});

// Create survey
surveysRouter.post('/', requireRole('ADMIN', 'MANAGER'), async (req, res) => {
  const parsed = surveySchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid survey payload' });
    return;
  }

  const survey = await prisma.survey.create({
    data: {
      name: parsed.data.name,
      description: parsed.data.description,
      internalRef: parsed.data.internalRef,
      category: parsed.data.category,
      introMessage: parsed.data.introMessage,
      thankYouMessage: parsed.data.thankYouMessage,
      status: parsed.data.status,
      isActive: parsed.data.isActive,
      allowDuplicateSubmit: parsed.data.allowDuplicateSubmit,
      expiresAt: parsed.data.expiresAt ? new Date(parsed.data.expiresAt) : null,
      createdById: req.user!.id,
      questions: {
        create: parsed.data.questions.map((q, idx) => ({
          orderIndex: q.orderIndex ?? idx,
          type: q.type,
          prompt: q.prompt,
          optionsJson: q.options?.length ? JSON.stringify(q.options) : null,
          isRequired: q.isRequired,
        })),
      },
    },
    include: { questions: { orderBy: { orderIndex: 'asc' } } },
  });

  await recordAuditLog({
    userId: req.user!.id,
    action: 'SURVEY_CREATED',
    entityType: 'SURVEY',
    entityId: survey.id,
    details: { name: survey.name, status: survey.status },
    ipAddress: req.ip,
  });

  res.status(201).json({ survey });
});

// Update survey
surveysRouter.put('/:id', requireRole('ADMIN', 'MANAGER'), async (req, res) => {
  const parsed = surveySchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid survey payload' });
    return;
  }

  const surveyId = String(req.params.id);
  await prisma.surveyQuestion.deleteMany({ where: { surveyId } });

  const survey = await prisma.survey.update({
    where: { id: surveyId },
    data: {
      name: parsed.data.name,
      description: parsed.data.description,
      internalRef: parsed.data.internalRef,
      category: parsed.data.category,
      introMessage: parsed.data.introMessage,
      thankYouMessage: parsed.data.thankYouMessage,
      status: parsed.data.status,
      isActive: parsed.data.isActive,
      allowDuplicateSubmit: parsed.data.allowDuplicateSubmit,
      expiresAt: parsed.data.expiresAt ? new Date(parsed.data.expiresAt) : null,
      questions: {
        create: parsed.data.questions.map((q, idx) => ({
          orderIndex: q.orderIndex ?? idx,
          type: q.type,
          prompt: q.prompt,
          optionsJson: q.options?.length ? JSON.stringify(q.options) : null,
          isRequired: q.isRequired,
        })),
      },
    },
    include: { questions: { orderBy: { orderIndex: 'asc' } } },
  });

  res.json({ survey });
});

// Delete survey
surveysRouter.delete('/:id', requireRole('ADMIN', 'MANAGER'), async (req, res) => {
  await prisma.survey.delete({ where: { id: String(req.params.id) } });
  res.json({ success: true });
});
