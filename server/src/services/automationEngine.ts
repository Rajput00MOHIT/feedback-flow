import crypto from 'node:crypto';
import { prisma } from '../db/client.js';
import { startSmsSurveySession } from './smsReplyEngine.js';
import type { MondayItemRecord } from './mondayAdapter.js';

export function renderSmsTemplate(
  template: string,
  vars: { firstName: string; campaignName: string; surveyLink?: string }
): string {
  return template
    .replace(/\{\{first_name\}\}/gi, vars.firstName)
    .replace(/\{\{campaign_name\}\}/gi, vars.campaignName)
    .replace(/\{\{survey_link\}\}/gi, vars.surveyLink || '');
}

/**
 * Automation 2: Automatic Survey Distribution triggered by monday.com events.
 */
export async function handleMondayContactEvent(params: {
  contactId: string;
  eventType: 'MONDAY_ITEM_CREATED' | 'MONDAY_STATUS_CHANGED' | 'MONDAY_SYNC';
  item?: MondayItemRecord;
}) {
  const rules = await prisma.automationRule.findMany({
    where: {
      isEnabled: true,
      triggerType: params.eventType,
      actionType: 'SEND_SURVEY_SMS',
      surveyId: { not: null },
    },
    include: { survey: true },
  });

  if (!rules.length) return { triggered: 0 };

  const contact = await prisma.contact.findUnique({ where: { id: params.contactId } });
  if (!contact || contact.contactStatus !== 'ACTIVE' || contact.smsConsentStatus !== 'OPTED_IN') {
    return { triggered: 0, skippedReason: 'Contact inactive or not opted in' };
  }

  let triggered = 0;

  for (const rule of rules) {
    if (!rule.survey || rule.survey.status !== 'PUBLISHED' || !rule.survey.isActive) {
      continue;
    }

    // Check optional conditionJson (e.g., statusEquals, recipientType, recipientGroup)
    let cond: Record<string, string> = {};
    try {
      cond = JSON.parse(rule.conditionJson || '{}');
    } catch {
      cond = {};
    }

    if (cond.recipientType && contact.recipientType !== cond.recipientType) continue;
    if (cond.recipientGroup && contact.recipientGroup !== cond.recipientGroup) continue;
    if (cond.statusEquals && params.item) {
      const vals = Object.values(params.item.columnValues).map((v) => v.toLowerCase());
      if (!vals.includes(cond.statusEquals.toLowerCase())) continue;
    }

    // Find or create an automated campaign for this rule + survey
    const campaignName = `Auto: ${rule.name}`;
    let campaign = await prisma.campaign.findFirst({
      where: { name: campaignName, surveyId: rule.survey.id },
    });

    if (!campaign) {
      campaign = await prisma.campaign.create({
        data: {
          name: campaignName,
          surveyId: rule.survey.id,
          triggerType: 'MONDAY_EVENT',
          recipientGroup: contact.recipientGroup,
          smsTemplate:
            rule.smsTemplate ||
            'Hi {{first_name}}, we would appreciate your quick feedback on your recent experience.',
          status: 'SENT',
          sentAt: new Date(),
        },
      });
    }

    // Duplicate-send protection: skip if contact already received this campaign
    const existingRecipient = await prisma.campaignRecipient.findUnique({
      where: { campaignId_contactId: { campaignId: campaign.id, contactId: contact.id } },
    });
    if (existingRecipient) {
      continue;
    }

    const token = crypto.randomBytes(16).toString('hex');
    const recipient = await prisma.campaignRecipient.create({
      data: {
        campaignId: campaign.id,
        contactId: contact.id,
        token,
        status: 'PENDING',
      },
    });

    const firstName = contact.fullName.split(' ')[0] || contact.fullName;
    const intro = renderSmsTemplate(campaign.smsTemplate, {
      firstName,
      campaignName: campaign.name,
    });

    try {
      const { sendRes } = await startSmsSurveySession({
        contactId: contact.id,
        campaignId: campaign.id,
        surveyId: rule.survey.id,
        introMessage: intro,
        idempotencyKey: `auto_${rule.id}_${campaign.id}_${contact.id}`,
      });

      await prisma.campaignRecipient.update({
        where: { id: recipient.id },
        data: {
          status: sendRes.success ? (sendRes.status === 'DELIVERED' ? 'DELIVERED' : 'SENT') : 'FAILED',
          sentAt: sendRes.success ? new Date() : null,
          errorReason: sendRes.error ?? null,
        },
      });

      await prisma.automationRule.update({
        where: { id: rule.id },
        data: { lastRunAt: new Date(), runCount: { increment: 1 } },
      });

      if (sendRes.success) triggered++;
    } catch (err: any) {
      await prisma.campaignRecipient.update({
        where: { id: recipient.id },
        data: { status: 'FAILED', errorReason: err.message },
      });
    }
  }

  return { triggered };
}

/**
 * Automation 4: Negative Feedback Alert
 */
export async function handleResponseSubmittedAutomation(responseId: string) {
  const response = await prisma.surveyResponse.findUnique({
    where: { id: responseId },
    include: { contact: true, survey: true, campaign: true },
  });
  if (!response) return;

  if (!response.isNegative) return;

  // Check if negative feedback notification is enabled
  const notifySetting = await prisma.appSetting.findUnique({
    where: { key: 'notifyOnNegativeFeedback' },
  });
  if (notifySetting?.value === 'false') return;

  const managers = await prisma.user.findMany({
    where: { isActive: true, role: { in: ['ADMIN', 'MANAGER'] } },
  });

  for (const mgr of managers) {
    await prisma.notification.create({
      data: {
        userId: mgr.id,
        type: 'NEGATIVE_FEEDBACK',
        title: `Negative Feedback Alert (${response.overallRating ?? 'Low'}/5)`,
        message: `${response.contact.fullName} submitted negative feedback on "${response.survey.name}".`,
        linkUrl: `/feedback`,
      },
    });
  }

  // Create automatic follow-up item assigned to first active manager
  const primaryManager = managers.find((m) => m.role === 'MANAGER') || managers[0];
  await prisma.feedbackFollowup.create({
    data: {
      responseId: response.id,
      assignedToId: primaryManager?.id ?? null,
      note: `Auto-flagged negative feedback (Rating: ${response.overallRating ?? 'N/A'}/5). Needs manager review.`,
      status: 'OPEN',
    },
  });

  await prisma.automationRule.updateMany({
    where: { triggerType: 'NEGATIVE_FEEDBACK', isEnabled: true },
    data: { lastRunAt: new Date(), runCount: { increment: 1 } },
  });
}
