import { Router } from 'express';
import * as XLSX from 'xlsx';
import { prisma } from '../db/client.js';
import { authenticate } from '../middleware/auth.js';

export const reportsRouter = Router();
reportsRouter.use(authenticate);

async function buildReportData(query: Record<string, string>) {
  const { from, to, campaignId, surveyId } = query;

  const dateFilter: any = {};
  if (from) dateFilter.gte = new Date(from);
  if (to) {
    const end = new Date(to);
    end.setHours(23, 59, 59, 999);
    dateFilter.lte = end;
  }

  const respWhere: any = {};
  if (campaignId) respWhere.campaignId = campaignId;
  if (surveyId) respWhere.surveyId = surveyId;
  if (from || to) respWhere.submittedAt = dateFilter;

  const smsWhere: any = { direction: 'OUTBOUND' };
  if (campaignId) smsWhere.campaignId = campaignId;
  if (from || to) smsWhere.createdAt = dateFilter;

  const [responses, smsMessages] = await Promise.all([
    prisma.surveyResponse.findMany({
      where: respWhere,
      include: {
        contact: true,
        survey: true,
        campaign: true,
        answers: { include: { question: true } },
      },
      orderBy: { submittedAt: 'desc' },
    }),
    prisma.smsMessage.findMany({ where: smsWhere }),
  ]);

  const totalSent = smsMessages.length;
  const successfulDeliveries = smsMessages.filter((m) => ['SENT', 'DELIVERED'].includes(m.status)).length;
  const failedDeliveries = smsMessages.filter((m) => m.status === 'FAILED').length;
  const totalResponses = responses.length;
  const responseRate = totalSent > 0 ? Number(((totalResponses / totalSent) * 100).toFixed(1)) : 0;

  const rated = responses.filter((r) => typeof r.overallRating === 'number');
  const averageRating = rated.length
    ? Number((rated.reduce((s, r) => s + (r.overallRating || 0), 0) / rated.length).toFixed(2))
    : 0;

  // By recipient group
  const groupMap = new Map<string, { group: string; count: number; negative: number; ratingSum: number; ratedCount: number }>();
  for (const r of responses) {
    const grp = r.contact.recipientGroup || r.contact.recipientType || 'Unassigned';
    const entry = groupMap.get(grp) || { group: grp, count: 0, negative: 0, ratingSum: 0, ratedCount: 0 };
    entry.count++;
    if (r.isNegative) entry.negative++;
    if (typeof r.overallRating === 'number') {
      entry.ratingSum += r.overallRating;
      entry.ratedCount++;
    }
    groupMap.set(grp, entry);
  }

  const byGroup = Array.from(groupMap.values()).map((g) => ({
    group: g.group,
    responses: g.count,
    negativeCount: g.negative,
    avgRating: g.ratedCount > 0 ? Number((g.ratingSum / g.ratedCount).toFixed(2)) : 0,
  }));

  // Monthly response trends
  const monthMap = new Map<string, { month: string; responses: number; negative: number }>();
  for (const r of responses) {
    const m = r.submittedAt.toISOString().slice(0, 7);
    const entry = monthMap.get(m) || { month: m, responses: 0, negative: 0 };
    entry.responses++;
    if (r.isNegative) entry.negative++;
    monthMap.set(m, entry);
  }

  return {
    metrics: {
      totalSent,
      successfulDeliveries,
      failedDeliveries,
      totalResponses,
      responseRate,
      averageRating,
      negativeCount: responses.filter((r) => r.isNegative).length,
    },
    byGroup,
    monthlyTrends: Array.from(monthMap.values()).sort((a, b) => a.month.localeCompare(b.month)),
    responses,
  };
}

reportsRouter.get('/', async (req, res) => {
  const data = await buildReportData(req.query as Record<string, string>);
  res.json(data);
});

reportsRouter.get('/export', async (req, res) => {
  const format = String(req.query.format || 'csv').toLowerCase();
  const data = await buildReportData(req.query as Record<string, string>);

  const rows = data.responses.map((r) => ({
    ResponseID: r.id,
    SubmittedAt: r.submittedAt.toISOString(),
    RecipientName: r.contact.fullName,
    PhoneNumber: r.contact.phoneNumber,
    RecipientType: r.contact.recipientType,
    RecipientGroup: r.contact.recipientGroup || '',
    Survey: r.survey.name,
    Campaign: r.campaign?.name || 'Direct',
    Channel: r.channel,
    OverallRating: r.overallRating ?? '',
    IsNegative: r.isNegative ? 'YES' : 'NO',
    Status: r.feedbackStatus,
    Answers: r.answers.map((a) => `${a.question.prompt}: ${a.answerText || ''}`).join(' | '),
  }));

  const worksheet = XLSX.utils.json_to_sheet(rows);
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, 'Feedback Report');

  if (format === 'xlsx') {
    const buffer = XLSX.write(workbook, { type: 'buffer', bookType: 'xlsx' });
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', 'attachment; filename="feedbackflow-report.xlsx"');
    res.send(buffer);
    return;
  }

  const csv = XLSX.utils.sheet_to_csv(worksheet);
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="feedbackflow-report.csv"');
  res.send(csv);
});
