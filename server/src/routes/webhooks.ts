import { Router } from 'express';
import { prisma } from '../db/client.js';
import { handleInboundSmsReply } from '../services/smsReplyEngine.js';
import {
  handleMondayContactEvent,
  handleResponseSubmittedAutomation,
} from '../services/automationEngine.js';
import { normalizePhoneNumber } from '../utils/phone.js';

export const webhooksRouter = Router();

function verifyWebhookSecret(reqSecret: string | undefined, expected: string | undefined): boolean {
  if (!expected) return true; // allow in local dev if unset
  return reqSecret === expected;
}

/**
 * Inbound SMS Reply Webhook (Twilio, Vonage, Plivo, or Sandbox Simulator)
 * Supports JSON or URL-encoded form payloads (Twilio sends From / Body).
 */
webhooksRouter.post('/sms/inbound', async (req, res) => {
  const fromNumber = req.body.From || req.body.from || req.body.msisdn || req.body.fromNumber;
  const body = req.body.Body || req.body.body || req.body.text;
  const providerMessageId = req.body.MessageSid || req.body.messageId || req.body['message-id'];

  if (!fromNumber || body === undefined) {
    res.status(400).json({ error: 'Missing fromNumber or body' });
    return;
  }

  try {
    const result = await handleInboundSmsReply({
      fromNumber: String(fromNumber),
      body: String(body),
      providerMessageId: providerMessageId ? String(providerMessageId) : undefined,
      onResponseCompleted: handleResponseSubmittedAutomation,
    });
    res.json(result);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

/**
 * SMS Delivery Status Webhook
 */
webhooksRouter.post('/sms/status', async (req, res) => {
  const providerMessageId = req.body.MessageSid || req.body.messageId || req.body.providerMessageId;
  const rawStatus = String(req.body.MessageStatus || req.body.status || '').toUpperCase();

  if (!providerMessageId) {
    res.status(400).json({ error: 'Missing providerMessageId' });
    return;
  }

  const mappedStatus =
    rawStatus === 'DELIVERED'
      ? 'DELIVERED'
      : ['FAILED', 'UNDELIVERED', 'REJECTED'].includes(rawStatus)
        ? 'FAILED'
        : 'SENT';

  const msg = await prisma.smsMessage.findUnique({ where: { providerMessageId: String(providerMessageId) } });
  if (!msg) {
    res.status(404).json({ error: 'Message not found' });
    return;
  }

  await prisma.smsMessage.update({
    where: { id: msg.id },
    data: {
      status: mappedStatus,
      deliveredAt: mappedStatus === 'DELIVERED' ? new Date() : msg.deliveredAt,
      errorMessage: req.body.ErrorMessage || req.body.errorMessage || msg.errorMessage,
    },
  });

  if (msg.campaignId) {
    await prisma.campaignRecipient.updateMany({
      where: { campaignId: msg.campaignId, contactId: msg.contactId, status: { not: 'RESPONDED' } },
      data: { status: mappedStatus === 'FAILED' ? 'FAILED' : 'DELIVERED' },
    });
  }

  res.json({ success: true, status: mappedStatus });
});

/**
 * monday.com Webhook Endpoint
 * Handles monday.com challenge handshake and item creation / column status changes.
 */
webhooksRouter.post('/monday', async (req, res) => {
  // monday.com URL verification challenge
  if (req.body?.challenge) {
    res.json({ challenge: req.body.challenge });
    return;
  }

  const secretHeader = req.headers['x-monday-secret'] as string | undefined;
  if (!verifyWebhookSecret(secretHeader, process.env.MONDAY_WEBHOOK_SECRET)) {
    res.status(401).json({ error: 'Invalid webhook signature' });
    return;
  }

  const event = req.body?.event;
  if (!event) {
    res.status(400).json({ error: 'Missing monday.com event payload' });
    return;
  }

  const pulseId = String(event.pulseId || event.itemId || '');
  const pulseName = String(event.pulseName || event.name || 'monday.com Contact');
  const phoneRaw = String(event.phone || event.value?.phone || '');
  const email = event.email ? String(event.email) : null;
  const group = event.groupName ? String(event.groupName) : null;
  const eventKind =
    event.type === 'create_pulse' ? 'MONDAY_ITEM_CREATED' : 'MONDAY_STATUS_CHANGED';

  let contact = pulseId
    ? await prisma.contact.findUnique({ where: { externalMondayId: pulseId } })
    : null;

  if (!contact && phoneRaw) {
    const norm = normalizePhoneNumber(phoneRaw);
    if (norm.valid) {
      contact = await prisma.contact.upsert({
        where: { phoneNumber: norm.e164 },
        update: {
          fullName: pulseName,
          externalMondayId: pulseId || undefined,
          recipientGroup: group ?? undefined,
        },
        create: {
          fullName: pulseName,
          phoneNumber: norm.e164,
          countryCode: norm.countryCode,
          email,
          externalMondayId: pulseId || null,
          recipientGroup: group,
          smsConsentStatus: 'OPTED_IN',
          contactStatus: 'ACTIVE',
        },
      });
    }
  }

  if (!contact) {
    res.status(200).json({ handled: false, reason: 'No matching contact or valid phone in event' });
    return;
  }

  const result = await handleMondayContactEvent({
    contactId: contact.id,
    eventType: eventKind,
  });

  res.json({ handled: true, contactId: contact.id, ...result });
});
