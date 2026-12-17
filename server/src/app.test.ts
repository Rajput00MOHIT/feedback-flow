import { describe, it, expect, beforeAll } from 'vitest';
import request from 'supertest';
import { createApp } from './app.js';
import { prisma } from './db/client.js';
import { seedDatabase } from './db/seed.js';

const app = createApp();
let adminToken = '';
let staffToken = '';
let surveyId = '';
let contactId = '';

beforeAll(async () => {
  // Clean transactional tables for deterministic test run
  await prisma.feedbackFollowup.deleteMany();
  await prisma.responseAnswer.deleteMany();
  await prisma.surveyResponse.deleteMany();
  await prisma.smsSurveySession.deleteMany();
  await prisma.smsMessage.deleteMany();
  await prisma.campaignRecipient.deleteMany();
  await prisma.campaign.deleteMany();
  await prisma.automationRule.deleteMany();
  await prisma.surveyQuestion.deleteMany();
  await prisma.survey.deleteMany();
  await prisma.integrationSyncLog.deleteMany();
  await prisma.contact.deleteMany();
  await prisma.notification.deleteMany();
  await seedDatabase();
});

describe('FeedbackFlow End-to-End MVP', () => {
  it('authenticates Admin and enforces RBAC for Support Staff', async () => {
    const adminRes = await request(app)
      .post('/api/auth/login')
      .send({ email: 'admin@brokerage.com', password: 'FeedbackFlow123!' });
    expect(adminRes.status).toBe(200);
    adminToken = adminRes.body.token;

    const staffRes = await request(app)
      .post('/api/auth/login')
      .send({ email: 'support@brokerage.com', password: 'FeedbackFlow123!' });
    expect(staffRes.status).toBe(200);
    staffToken = staffRes.body.token;

    // Support staff cannot create contacts
    const forbidden = await request(app)
      .post('/api/contacts')
      .set('Authorization', `Bearer ${staffToken}`)
      .send({ fullName: 'Blocked', phoneNumber: '+14155550100' });
    expect(forbidden.status).toBe(403);
  });

  it('validates international E.164 phone numbers and rejects duplicates', async () => {
    const createUk = await request(app)
      .post('/api/contacts')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        fullName: 'Arthur Dent',
        phoneNumber: '+61491570157',
        recipientType: 'CUSTOMER',
        recipientGroup: 'APAC Desk',
      });
    expect(createUk.status).toBe(201);
    expect(createUk.body.contact.countryCode).toBe('AU');
    contactId = createUk.body.contact.id;

    const dupRes = await request(app)
      .post('/api/contacts')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ fullName: 'Duplicate', phoneNumber: '+61491570157' });
    expect(dupRes.status).toBe(409);
  });

  it('connects monday.com sandbox, maps fields, and syncs contacts', async () => {
    const conn = await request(app)
      .post('/api/integrations/monday/connect')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ apiToken: 'sandbox' });
    expect(conn.status).toBe(200);
    expect(conn.body.boards.length).toBeGreaterThan(0);

    const cfg = await request(app)
      .put('/api/integrations/monday/config')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        boardId: 'board_brokerage_tickets',
        boardName: 'Brokerage Support Tickets',
        fieldMapping: {
          name: 'item.name',
          phone: 'phone_col',
          email: 'email_col',
          external_id: 'ref_col',
          status: 'status_col',
          team: 'team_col',
          recipient_type: 'type_col',
        },
      });
    expect(cfg.status).toBe(200);

    const sync = await request(app)
      .post('/api/integrations/monday/sync')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(sync.status).toBe(200);
    expect(sync.body.result.recordsCreated).toBe(3);
  });

  it('creates a published survey, triggers automation via monday.com event, and completes via Direct SMS Replies', async () => {
    const srv = await request(app)
      .post('/api/surveys')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        name: 'Post-Ticket CSAT',
        status: 'PUBLISHED',
        questions: [
          { orderIndex: 0, type: 'RATING_1_5', prompt: 'Rate our support (1-5)', isRequired: true },
          { orderIndex: 1, type: 'SHORT_TEXT', prompt: 'Any comments?', isRequired: false },
        ],
      });
    expect(srv.status).toBe(201);
    surveyId = srv.body.survey.id;

    // Create monday.com event-triggered automation rule
    const rule = await request(app)
      .post('/api/automations')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        name: 'Ticket Closed CSAT',
        triggerType: 'MONDAY_STATUS_CHANGED',
        actionType: 'SEND_SURVEY_SMS',
        surveyId,
        smsTemplate: 'Hi {{first_name}}, please rate our support:',
        conditionJson: '{}',
      });
    expect(rule.status).toBe(201);

    // Fire monday.com webhook event for Arthur Dent (+447911123456)
    const hook = await request(app)
      .post('/api/webhooks/monday')
      .set('x-monday-secret', process.env.MONDAY_WEBHOOK_SECRET || 'feedbackflow-monday-secret')
      .send({
        event: {
          type: 'update_column_value',
          pulseName: 'Arthur Dent',
          phone: '+61491570157',
        },
      });
    expect(hook.status).toBe(200);
    expect(hook.body.triggered).toBe(1);

    // Invalid reply reprompts
    const badReply = await request(app)
      .post('/api/webhooks/sms/inbound')
      .send({ From: '+61491570157', Body: 'invalid' });
    expect(badReply.status).toBe(200);
    expect(badReply.body.action).toBe('REPROMPTED');

    // Question 1: Negative rating "2"
    const q1Reply = await request(app)
      .post('/api/webhooks/sms/inbound')
      .send({ From: '+61491570157', Body: '2' });
    expect(q1Reply.status).toBe(200);
    expect(q1Reply.body.action).toBe('NEXT_QUESTION');

    // Question 2: Text comment -> completes survey & triggers Negative Feedback Alert
    const q2Reply = await request(app)
      .post('/api/webhooks/sms/inbound')
      .send({ From: '+61491570157', Body: 'Response took too long.' });
    expect(q2Reply.status).toBe(200);
    expect(q2Reply.body.action).toBe('COMPLETED');
    expect(q2Reply.body.isNegative).toBe(true);
    expect(q2Reply.body.overallRating).toBe(2);
  });

  it('computes real dashboard metrics, feedback followups, and exports CSV/XLSX', async () => {
    const dash = await request(app)
      .get('/api/dashboard')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(dash.status).toBe(200);
    expect(dash.body.summary.totalResponses).toBe(1);
    expect(dash.body.summary.negativeFeedback).toBe(1);
    expect(dash.body.summary.averageRating).toBe(2);

    const fb = await request(app)
      .get('/api/feedback?isNegative=true')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(fb.status).toBe(200);
    expect(fb.body.responses.length).toBe(1);
    expect(fb.body.responses[0].followups.length).toBe(1);

    const csv = await request(app)
      .get('/api/reports/export?format=csv')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(csv.status).toBe(200);
    expect(csv.text).toContain('Arthur Dent');

    const xlsx = await request(app)
      .get('/api/reports/export?format=xlsx')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(xlsx.status).toBe(200);
  });

  it('respects STOP opt-out keyword via inbound SMS', async () => {
    const stopRes = await request(app)
      .post('/api/webhooks/sms/inbound')
      .send({ From: '+61491570157', Body: 'STOP' });
    expect(stopRes.status).toBe(200);
    expect(stopRes.body.action).toBe('OPTED_OUT');

    const contact = await prisma.contact.findUnique({ where: { id: contactId } });
    expect(contact?.smsConsentStatus).toBe('OPTED_OUT');
  });
});
