import { Router } from 'express';
import { prisma } from '../db/client.js';
import { authenticate } from '../middleware/auth.js';

export const dashboardRouter = Router();
dashboardRouter.use(authenticate);

dashboardRouter.get('/', async (req, res) => {
  const { from, to, campaignId } = req.query as Record<string, string>;

  const dateFilter: any = {};
  if (from) dateFilter.gte = new Date(from);
  if (to) {
    const end = new Date(to);
    end.setHours(23, 59, 59, 999);
    dateFilter.lte = end;
  }

  const recipientWhere: any = {};
  if (campaignId) recipientWhere.campaignId = campaignId;
  if (from || to) recipientWhere.createdAt = dateFilter;

  const responseWhere: any = {};
  if (campaignId) responseWhere.campaignId = campaignId;
  if (from || to) responseWhere.submittedAt = dateFilter;

  const smsWhere: any = { direction: 'OUTBOUND' };
  if (campaignId) smsWhere.campaignId = campaignId;
  if (from || to) smsWhere.createdAt = dateFilter;

  const [
    totalSent,
    pendingResponses,
    responses,
    recentOutboundSms,
    failedSms,
    campaigns,
  ] = await Promise.all([
    prisma.campaignRecipient.count({
      where: { ...recipientWhere, status: { in: ['SENT', 'DELIVERED', 'RESPONDED'] } },
    }),
    prisma.campaignRecipient.count({
      where: { ...recipientWhere, status: { in: ['SENT', 'DELIVERED', 'PENDING'] } },
    }),
    prisma.surveyResponse.findMany({
      where: responseWhere,
      include: {
        contact: { select: { fullName: true, phoneNumber: true, recipientGroup: true } },
        survey: { select: { name: true } },
        campaign: { select: { name: true } },
      },
      orderBy: { submittedAt: 'desc' },
    }),
    prisma.smsMessage.findMany({
      where: smsWhere,
      include: {
        contact: { select: { fullName: true, phoneNumber: true } },
        campaign: { select: { name: true } },
      },
      orderBy: { createdAt: 'desc' },
      take: 8,
    }),
    prisma.smsMessage.findMany({
      where: { ...smsWhere, status: 'FAILED' },
      include: {
        contact: { select: { fullName: true, phoneNumber: true } },
        campaign: { select: { name: true } },
      },
      orderBy: { createdAt: 'desc' },
      take: 8,
    }),
    prisma.campaign.findMany({
      include: { recipients: { select: { status: true } }, surveyResponses: { select: { overallRating: true } } },
      orderBy: { createdAt: 'desc' },
      take: 10,
    }),
  ]);

  const totalResponses = responses.length;
  const responseRate = totalSent > 0 ? Number(((totalResponses / totalSent) * 100).toFixed(1)) : 0;

  const rated = responses.filter((r) => typeof r.overallRating === 'number');
  const averageRating = rated.length
    ? Number((rated.reduce((s, r) => s + (r.overallRating || 0), 0) / rated.length).toFixed(2))
    : 0;

  const negativeCount = responses.filter((r) => r.isNegative).length;
  const positiveCount = responses.filter((r) => !r.isNegative).length;

  // Rating distribution (1-5)
  const ratingDistribution = [1, 2, 3, 4, 5].map((star) => ({
    rating: `${star} Star`,
    count: rated.filter((r) => Math.round(r.overallRating || 0) === star).length,
  }));

  // Daily volume trend
  const trendMap = new Map<string, { date: string; responses: number; negative: number }>();
  for (const r of responses) {
    const day = r.submittedAt.toISOString().slice(0, 10);
    const entry = trendMap.get(day) || { date: day, responses: 0, negative: 0 };
    entry.responses += 1;
    if (r.isNegative) entry.negative += 1;
    trendMap.set(day, entry);
  }
  const trends = Array.from(trendMap.values()).sort((a, b) => a.date.localeCompare(b.date));

  // Campaign performance comparison
  const campaignComparison = campaigns.map((c) => {
    const sent = c.recipients.filter((r) => ['SENT', 'DELIVERED', 'RESPONDED'].includes(r.status)).length;
    const resp = c.recipients.filter((r) => r.status === 'RESPONDED').length;
    return {
      id: c.id,
      name: c.name,
      sent,
      responses: resp,
      responseRate: sent > 0 ? Math.round((resp / sent) * 100) : 0,
    };
  });

  res.json({
    summary: {
      totalSurveysSent: totalSent,
      totalResponses,
      responseRate,
      averageRating,
      pendingResponses,
      negativeFeedback: negativeCount,
    },
    analytics: {
      trends,
      ratingDistribution,
      sentimentSplit: [
        { name: 'Positive / Neutral', value: positiveCount },
        { name: 'Negative', value: negativeCount },
      ],
      campaignComparison,
    },
    recentActivity: {
      recentSent: recentOutboundSms,
      latestResponses: responses.slice(0, 8),
      failedDeliveries: failedSms,
      newNegativeFeedback: responses.filter((r) => r.isNegative).slice(0, 8),
    },
  });
});
