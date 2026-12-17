import crypto from 'node:crypto';
import { prisma } from '../db/client.js';
import { normalizePhoneNumber } from '../utils/phone.js';

export type SmsProviderName = 'TWILIO' | 'VONAGE' | 'PLIVO' | 'SANDBOX';

export interface SendSmsInput {
  contactId: string;
  campaignId?: string;
  toNumber: string;
  body: string;
  idempotencyKey?: string;
}

export interface SendSmsResult {
  success: boolean;
  smsMessageId: string;
  providerMessageId?: string;
  status: 'SENT' | 'DELIVERED' | 'FAILED' | 'SKIPPED';
  error?: string;
}

interface SmsAdapter {
  send(to: string, from: string, body: string): Promise<{ providerMessageId: string; status: 'SENT' | 'DELIVERED' }>;
}

const sandboxAdapter: SmsAdapter = {
  async send(_to, _from, _body) {
    return {
      providerMessageId: `sbx_${crypto.randomUUID()}`,
      status: 'DELIVERED',
    };
  },
};

const twilioAdapter: SmsAdapter = {
  async send(to, from, body) {
    const sid = process.env.TWILIO_ACCOUNT_SID;
    const token = process.env.TWILIO_AUTH_TOKEN;
    if (!sid || !token) throw new Error('Twilio credentials are not configured on server');

    const auth = Buffer.from(`${sid}:${token}`).toString('base64');
    const params = new URLSearchParams({ To: to, From: from, Body: body });
    const res = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${sid}/Messages.json`, {
      method: 'POST',
      headers: {
        Authorization: `Basic ${auth}`,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: params.toString(),
    });
    const data = (await res.json()) as any;
    if (!res.ok) throw new Error(data.message || `Twilio error ${res.status}`);
    return { providerMessageId: data.sid, status: 'SENT' };
  },
};

const vonageAdapter: SmsAdapter = {
  async send(to, from, body) {
    const apiKey = process.env.VONAGE_API_KEY;
    const apiSecret = process.env.VONAGE_API_SECRET;
    if (!apiKey || !apiSecret) throw new Error('Vonage credentials are not configured on server');

    const res = await fetch('https://rest.nexmo.com/sms/json', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        api_key: apiKey,
        api_secret: apiSecret,
        to: to.replace(/^\+/, ''),
        from,
        text: body,
      }),
    });
    const data = (await res.json()) as any;
    const msg = data.messages?.[0];
    if (!msg || msg.status !== '0') {
      throw new Error(msg?.['error-text'] || 'Vonage send failed');
    }
    return { providerMessageId: msg['message-id'], status: 'SENT' };
  },
};

const plivoAdapter: SmsAdapter = {
  async send(to, from, body) {
    const authId = process.env.PLIVO_AUTH_ID;
    const authToken = process.env.PLIVO_AUTH_TOKEN;
    if (!authId || !authToken) throw new Error('Plivo credentials are not configured on server');

    const auth = Buffer.from(`${authId}:${authToken}`).toString('base64');
    const res = await fetch(`https://api.plivo.com/v1/Account/${authId}/Message/`, {
      method: 'POST',
      headers: {
        Authorization: `Basic ${auth}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ src: from, dst: to, text: body }),
    });
    const data = (await res.json()) as any;
    if (!res.ok) throw new Error(data.error || `Plivo error ${res.status}`);
    return { providerMessageId: data.message_uuid?.[0] || crypto.randomUUID(), status: 'SENT' };
  },
};

function getAdapter(provider: SmsProviderName): SmsAdapter {
  switch (provider) {
    case 'TWILIO':
      return twilioAdapter;
    case 'VONAGE':
      return vonageAdapter;
    case 'PLIVO':
      return plivoAdapter;
    default:
      return sandboxAdapter;
  }
}

export async function getActiveSmsConfig(): Promise<{
  provider: SmsProviderName;
  fromNumber: string;
}> {
  const setting = await prisma.appSetting.findUnique({ where: { key: 'activeSmsProvider' } });
  const provider = ((setting?.value || process.env.SMS_PROVIDER || 'SANDBOX').toUpperCase()) as SmsProviderName;
  const integration = await prisma.integration.findUnique({ where: { provider } });
  let fromNumber = process.env.TWILIO_FROM_NUMBER || process.env.VONAGE_FROM_NUMBER || process.env.PLIVO_FROM_NUMBER || '+15550100000';
  if (integration?.configJson) {
    try {
      const cfg = JSON.parse(integration.configJson);
      if (cfg.fromNumber) fromNumber = cfg.fromNumber;
    } catch {
      // ignore invalid json
    }
  }
  return { provider, fromNumber };
}

/**
 * Provider-independent SMS send with consent enforcement, E.164 validation,
 * and idempotency duplicate-send protection.
 */
export async function sendSms(input: SendSmsInput): Promise<SendSmsResult> {
  if (input.idempotencyKey) {
    const existing = await prisma.smsMessage.findUnique({
      where: { idempotencyKey: input.idempotencyKey },
    });
    if (existing) {
      return {
        success: existing.status !== 'FAILED',
        smsMessageId: existing.id,
        providerMessageId: existing.providerMessageId ?? undefined,
        status: 'SKIPPED',
        error: 'Duplicate send prevented by idempotency key',
      };
    }
  }

  const contact = await prisma.contact.findUnique({ where: { id: input.contactId } });
  if (!contact || contact.contactStatus !== 'ACTIVE') {
    throw new Error('Contact is missing or inactive');
  }
  if (contact.smsConsentStatus !== 'OPTED_IN') {
    throw new Error(`Contact has not opted in to SMS (status: ${contact.smsConsentStatus})`);
  }

  const norm = normalizePhoneNumber(input.toNumber);
  if (!norm.valid) {
    throw new Error(norm.error || 'Invalid phone number');
  }

  const { provider, fromNumber } = await getActiveSmsConfig();
  const adapter = getAdapter(provider);

  const smsRecord = await prisma.smsMessage.create({
    data: {
      campaignId: input.campaignId ?? null,
      contactId: input.contactId,
      direction: 'OUTBOUND',
      provider,
      toNumber: norm.e164,
      fromNumber,
      body: input.body,
      status: 'QUEUED',
      idempotencyKey: input.idempotencyKey ?? null,
    },
  });

  try {
    const result = await adapter.send(norm.e164, fromNumber, input.body);
    const now = new Date();
    await prisma.smsMessage.update({
      where: { id: smsRecord.id },
      data: {
        providerMessageId: result.providerMessageId,
        status: result.status,
        sentAt: now,
        deliveredAt: result.status === 'DELIVERED' ? now : null,
      },
    });

    await prisma.contact.update({
      where: { id: input.contactId },
      data: { lastSurveySentAt: now },
    });

    return {
      success: true,
      smsMessageId: smsRecord.id,
      providerMessageId: result.providerMessageId,
      status: result.status,
    };
  } catch (err: any) {
    await prisma.smsMessage.update({
      where: { id: smsRecord.id },
      data: {
        status: 'FAILED',
        errorMessage: err.message,
      },
    });

    await prisma.notification.create({
      data: {
        type: 'SMS_FAILED',
        title: 'SMS Delivery Failed',
        message: `Failed to send SMS to ${norm.e164}: ${err.message}`,
        linkUrl: '/campaigns',
      },
    });

    return {
      success: false,
      smsMessageId: smsRecord.id,
      status: 'FAILED',
      error: err.message,
    };
  }
}
