import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../db/client.js';
import { authenticate, requireRole } from '../middleware/auth.js';

export const feedbackRouter = Router();
feedbackRouter.use(authenticate);

// List feedback responses with filters
feedbackRouter.get('/', async (req, res) => {
  const {
    search = '',
    campaignId = '',
    surveyId = '',
    feedbackStatus = '',
    isNegative = '',
    minRating = '',
    from = '',
    to = '',
  } = req.query as Record<string, string>;

  const where: any = {};
  if (campaignId) where.campaignId = campaignId;
  if (surveyId) where.surveyId = surveyId;
  if (feedbackStatus) where.feedbackStatus = feedbackStatus;
  if (isNegative === 'true') where.isNegative = true;
  if (isNegative === 'false') where.isNegative = false;
  if (minRating) where.overallRating = { gte: Number(minRating) };

  if (from || to) {
    where.submittedAt = {};
    if (from) where.submittedAt.gte = new Date(from);
    if (to) {
      const end = new Date(to);
      end.setHours(23, 59, 59, 999);
      where.submittedAt.lte = end;
    }
  }

  if (search.trim()) {
    const q = search.trim();
    where.OR = [
      { contact: { fullName: { contains: q } } },
      { contact: { phoneNumber: { contains: q } } },
      { answers: { some: { answerText: { contains: q } } } },
    ];
  }

  const responses = await prisma.surveyResponse.findMany({
    where,
    include: {
      contact: true,
      survey: { select: { id: true, name: true } },
      campaign: { select: { id: true, name: true } },
      answers: {
        include: { question: { select: { prompt: true, type: true, orderIndex: true } } },
        orderBy: { question: { orderIndex: 'asc' } },
      },
      followups: {
        include: {
          assignedTo: { select: { id: true, name: true } },
          author: { select: { id: true, name: true } },
        },
        orderBy: { createdAt: 'desc' },
      },
    },
    orderBy: { submittedAt: 'desc' },
  });

  res.json({ responses });
});

// Update feedback status
feedbackRouter.patch('/:id/status', async (req, res) => {
  const schema = z.object({
    feedbackStatus: z.enum(['NEW', 'UNDER_REVIEW', 'IN_PROGRESS', 'RESOLVED', 'ARCHIVED']),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid feedback status' });
    return;
  }

  const updated = await prisma.surveyResponse.update({
    where: { id: String(req.params.id) },
    data: { feedbackStatus: parsed.data.feedbackStatus },
  });
  res.json({ response: updated });
});

// Add internal follow-up note / assign ownership
feedbackRouter.post('/:id/followups', requireRole('ADMIN', 'MANAGER', 'SUPPORT_STAFF'), async (req, res) => {
  const schema = z.object({
    note: z.string().min(1),
    assignedToId: z.string().nullable().optional(),
    status: z.enum(['OPEN', 'IN_PROGRESS', 'RESOLVED']).default('OPEN'),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Note is required' });
    return;
  }

  const followup = await prisma.feedbackFollowup.create({
    data: {
      responseId: String(req.params.id),
      authorId: req.user!.id,
      assignedToId: parsed.data.assignedToId ?? null,
      note: parsed.data.note,
      status: parsed.data.status,
    },
    include: {
      assignedTo: { select: { id: true, name: true } },
      author: { select: { id: true, name: true } },
    },
  });

  res.status(201).json({ followup });
});
