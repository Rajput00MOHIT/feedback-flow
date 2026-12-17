import { prisma } from '../db/client.js';
import { sendSms, getActiveSmsConfig } from './smsGateway.js';
import { normalizePhoneNumber } from '../utils/phone.js';

const OPT_OUT_KEYWORDS = new Set(['STOP', 'UNSUBSCRIBE', 'CANCEL', 'END', 'QUIT']);

export interface ParsedAnswer {
  valid: boolean;
  answerText?: string;
  numericValue?: number | null;
  hint?: string;
}

export function formatQuestionForSms(
  question: {
    orderIndex: number;
    type: string;
    prompt: string;
    optionsJson: string | null;
  },
  totalQuestions: number,
  introPrefix?: string
): string {
  const prefix = introPrefix ? `${introPrefix}\n\n` : '';
  const stepLabel = totalQuestions > 1 ? `(${question.orderIndex + 1}/${totalQuestions}) ` : '';
  let instructions = '';

  switch (question.type) {
    case 'RATING_1_5':
      instructions = 'Reply with a number from 1 (Poor) to 5 (Excellent).';
      break;
    case 'YES_NO':
      instructions = 'Reply YES or NO.';
      break;
    case 'SINGLE_CHOICE':
    case 'MULTIPLE_CHOICE': {
      const opts: string[] = question.optionsJson ? JSON.parse(question.optionsJson) : [];
      const numbered = opts.map((o, idx) => `${idx + 1}. ${o}`).join('\n');
      instructions =
        question.type === 'MULTIPLE_CHOICE'
          ? `${numbered}\nReply with option number(s), e.g. 1,3`
          : `${numbered}\nReply with the option number.`;
      break;
    }
    default:
      instructions = 'Reply with your feedback.';
  }

  return `${prefix}${stepLabel}${question.prompt}\n${instructions}\n(Reply STOP to opt out)`;
}

export function parseSmsReplyForQuestion(
  rawBody: string,
  question: { type: string; optionsJson: string | null }
): ParsedAnswer {
  const text = rawBody.trim();
  if (!text) {
    return { valid: false, hint: 'Please send a non-empty reply.' };
  }

  switch (question.type) {
    case 'RATING_1_5': {
      const match = text.match(/^[1-5]$/);
      if (!match) {
        return { valid: false, hint: 'Please reply with a single number from 1 to 5.' };
      }
      const val = parseInt(match[0], 10);
      return { valid: true, answerText: String(val), numericValue: val };
    }
    case 'YES_NO': {
      const upper = text.toUpperCase();
      if (['YES', 'Y', 'YEAH', '1'].includes(upper)) {
        return { valid: true, answerText: 'Yes', numericValue: 1 };
      }
      if (['NO', 'N', 'NOPE', '0'].includes(upper)) {
        return { valid: true, answerText: 'No', numericValue: 0 };
      }
      return { valid: false, hint: 'Please reply YES or NO.' };
    }
    case 'SINGLE_CHOICE': {
      const opts: string[] = question.optionsJson ? JSON.parse(question.optionsJson) : [];
      const idx = parseInt(text, 10);
      if (!Number.isNaN(idx) && idx >= 1 && idx <= opts.length) {
        return { valid: true, answerText: opts[idx - 1], numericValue: idx };
      }
      const matched = opts.find((o) => o.toLowerCase() === text.toLowerCase());
      if (matched) {
        return { valid: true, answerText: matched, numericValue: opts.indexOf(matched) + 1 };
      }
      return { valid: false, hint: `Please reply with a number between 1 and ${opts.length}.` };
    }
    case 'MULTIPLE_CHOICE': {
      const opts: string[] = question.optionsJson ? JSON.parse(question.optionsJson) : [];
      const parts = text.split(/[,\s]+/).filter(Boolean);
      const selected: string[] = [];
      for (const p of parts) {
        const idx = parseInt(p, 10);
        if (!Number.isNaN(idx) && idx >= 1 && idx <= opts.length) {
          selected.push(opts[idx - 1]);
        }
      }
      if (!selected.length) {
        return { valid: false, hint: `Please reply with option number(s) between 1 and ${opts.length}, e.g. 1,2.` };
      }
      return { valid: true, answerText: selected.join(', '), numericValue: null };
    }
    default:
      return { valid: true, answerText: text, numericValue: null };
  }
}

/**
 * Starts an SMS survey session for a contact & campaign and sends Question 1.
 */
export async function startSmsSurveySession(params: {
  contactId: string;
  campaignId: string;
  surveyId: string;
  introMessage: string;
  idempotencyKey?: string;
}) {
  const contact = await prisma.contact.findUnique({ where: { id: params.contactId } });
  const survey = await prisma.survey.findUnique({
    where: { id: params.surveyId },
    include: { questions: { orderBy: { orderIndex: 'asc' } } },
  });

  if (!contact || !survey || !survey.questions.length) {
    throw new Error('Contact, survey, or survey questions not found');
  }

  // Expire any previous active sessions for this contact so replies map cleanly
  await prisma.smsSurveySession.updateMany({
    where: { contactId: contact.id, status: 'ACTIVE' },
    data: { status: 'EXPIRED' },
  });

  const session = await prisma.smsSurveySession.create({
    data: {
      contactId: contact.id,
      campaignId: params.campaignId,
      surveyId: survey.id,
      currentQuestionIndex: 0,
      answersJson: '[]',
      status: 'ACTIVE',
      expiresAt: survey.expiresAt ?? new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
    },
  });

  const firstQuestion = survey.questions[0];
  const smsBody = formatQuestionForSms(firstQuestion, survey.questions.length, params.introMessage);

  const sendRes = await sendSms({
    contactId: contact.id,
    campaignId: params.campaignId,
    toNumber: contact.phoneNumber,
    body: smsBody,
    idempotencyKey: params.idempotencyKey,
  });

  return { session, sendRes };
}

/**
 * Handles an inbound SMS reply from a recipient.
 */
export async function handleInboundSmsReply(params: {
  fromNumber: string;
  body: string;
  providerMessageId?: string;
  onResponseCompleted?: (responseId: string) => Promise<void>;
}) {
  const norm = normalizePhoneNumber(params.fromNumber);
  const phoneToLookup = norm.valid ? norm.e164 : params.fromNumber.trim();

  const contact = await prisma.contact.findUnique({ where: { phoneNumber: phoneToLookup } });
  if (!contact) {
    return { handled: false, reason: 'Unknown contact phone number' };
  }

  const { provider, fromNumber } = await getActiveSmsConfig();

  // Log inbound SMS
  await prisma.smsMessage.create({
    data: {
      contactId: contact.id,
      direction: 'INBOUND',
      provider,
      providerMessageId: params.providerMessageId ?? null,
      toNumber: fromNumber,
      fromNumber: contact.phoneNumber,
      body: params.body,
      status: 'RECEIVED',
      sentAt: new Date(),
    },
  });

  const trimmedUpper = params.body.trim().toUpperCase();
  if (OPT_OUT_KEYWORDS.has(trimmedUpper)) {
    await prisma.contact.update({
      where: { id: contact.id },
      data: { smsConsentStatus: 'OPTED_OUT', optOutAt: new Date() },
    });
    await prisma.smsSurveySession.updateMany({
      where: { contactId: contact.id, status: 'ACTIVE' },
      data: { status: 'OPTED_OUT' },
    });
    await prisma.campaignRecipient.updateMany({
      where: { contactId: contact.id, status: { in: ['PENDING', 'SENT', 'DELIVERED'] } },
      data: { status: 'OPTED_OUT' },
    });
    return { handled: true, action: 'OPTED_OUT', contactId: contact.id };
  }

  const session = await prisma.smsSurveySession.findFirst({
    where: { contactId: contact.id, status: 'ACTIVE' },
    orderBy: { createdAt: 'desc' },
  });

  if (!session) {
    return { handled: false, reason: 'No active SMS survey session for contact' };
  }

  if (session.expiresAt && session.expiresAt < new Date()) {
    await prisma.smsSurveySession.update({
      where: { id: session.id },
      data: { status: 'EXPIRED' },
    });
    return { handled: false, reason: 'Survey session expired' };
  }

  const survey = await prisma.survey.findUnique({
    where: { id: session.surveyId },
    include: { questions: { orderBy: { orderIndex: 'asc' } } },
  });
  if (!survey || !survey.questions.length) {
    return { handled: false, reason: 'Survey not found' };
  }

  const currentQuestion = survey.questions[session.currentQuestionIndex];
  if (!currentQuestion) {
    return { handled: false, reason: 'Question index out of range' };
  }

  const parsed = parseSmsReplyForQuestion(params.body, currentQuestion);
  if (!parsed.valid) {
    await sendSms({
      contactId: contact.id,
      campaignId: session.campaignId,
      toNumber: contact.phoneNumber,
      body: parsed.hint || 'Invalid reply. Please try again.',
    });
    return { handled: true, action: 'REPROMPTED' };
  }

  const answers: { questionId: string; answerText: string; numericValue: number | null }[] =
    JSON.parse(session.answersJson || '[]');

  answers.push({
    questionId: currentQuestion.id,
    answerText: parsed.answerText || '',
    numericValue: parsed.numericValue ?? null,
  });

  const nextIndex = session.currentQuestionIndex + 1;
  if (nextIndex < survey.questions.length) {
    await prisma.smsSurveySession.update({
      where: { id: session.id },
      data: {
        currentQuestionIndex: nextIndex,
        answersJson: JSON.stringify(answers),
      },
    });

    const nextQ = survey.questions[nextIndex];
    const nextSms = formatQuestionForSms(nextQ, survey.questions.length);
    await sendSms({
      contactId: contact.id,
      campaignId: session.campaignId,
      toNumber: contact.phoneNumber,
      body: nextSms,
    });

    return { handled: true, action: 'NEXT_QUESTION', questionIndex: nextIndex };
  }

  // Final question answered -> save SurveyResponse
  const ratingValues = answers
    .filter((a) => {
      const q = survey.questions.find((sq) => sq.id === a.questionId);
      return q?.type === 'RATING_1_5' && typeof a.numericValue === 'number';
    })
    .map((a) => a.numericValue as number);

  const overallRating = ratingValues.length
    ? Number((ratingValues.reduce((sum, v) => sum + v, 0) / ratingValues.length).toFixed(2))
    : null;

  const thresholdSetting = await prisma.appSetting.findUnique({
    where: { key: 'negativeRatingThreshold' },
  });
  const threshold = Number(thresholdSetting?.value || '2');
  const isNegative = overallRating !== null && overallRating <= threshold;

  const surveyResponse = await prisma.surveyResponse.create({
    data: {
      surveyId: survey.id,
      campaignId: session.campaignId,
      contactId: contact.id,
      channel: 'SMS_REPLY',
      overallRating,
      isNegative,
      feedbackStatus: 'NEW',
      answers: {
        create: answers.map((a) => ({
          questionId: a.questionId,
          answerText: a.answerText,
          numericValue: a.numericValue,
        })),
      },
    },
  });

  await prisma.smsSurveySession.update({
    where: { id: session.id },
    data: {
      answersJson: JSON.stringify(answers),
      status: 'COMPLETED',
    },
  });

  await prisma.campaignRecipient.updateMany({
    where: { campaignId: session.campaignId, contactId: contact.id },
    data: { status: 'RESPONDED', respondedAt: new Date() },
  });

  await prisma.contact.update({
    where: { id: contact.id },
    data: { lastResponseAt: new Date() },
  });

  // Send thank-you SMS
  await sendSms({
    contactId: contact.id,
    campaignId: session.campaignId,
    toNumber: contact.phoneNumber,
    body: survey.thankYouMessage,
  });

  if (params.onResponseCompleted) {
    await params.onResponseCompleted(surveyResponse.id);
  }

  return {
    handled: true,
    action: 'COMPLETED',
    responseId: surveyResponse.id,
    overallRating,
    isNegative,
  };
}
