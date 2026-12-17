import { Router } from 'express';
import { z } from 'zod';
import { parse } from 'csv-parse/sync';
import { prisma } from '../db/client.js';
import { authenticate, requireRole } from '../middleware/auth.js';
import { normalizePhoneNumber } from '../utils/phone.js';
import { recordAuditLog } from '../utils/audit.js';

export const contactsRouter = Router();
contactsRouter.use(authenticate);

// List contacts with search, filters, sorting, pagination
contactsRouter.get('/', async (req, res) => {
  const {
    search = '',
    recipientType = '',
    recipientGroup = '',
    smsConsentStatus = '',
    contactStatus = '',
    page = '1',
    limit = '25',
  } = req.query as Record<string, string>;

  const pageNum = Math.max(1, parseInt(page, 10) || 1);
  const limitNum = Math.min(100, Math.max(1, parseInt(limit, 10) || 25));

  const where: any = {};
  if (search.trim()) {
    const q = search.trim();
    where.OR = [
      { fullName: { contains: q } },
      { phoneNumber: { contains: q } },
      { email: { contains: q } },
      { externalReferenceId: { contains: q } },
    ];
  }
  if (recipientType) where.recipientType = recipientType;
  if (recipientGroup) where.recipientGroup = recipientGroup;
  if (smsConsentStatus) where.smsConsentStatus = smsConsentStatus;
  if (contactStatus) where.contactStatus = contactStatus;

  const [contacts, total, groups] = await Promise.all([
    prisma.contact.findMany({
      where,
      include: { team: { select: { id: true, name: true } } },
      orderBy: { updatedAt: 'desc' },
      skip: (pageNum - 1) * limitNum,
      take: limitNum,
    }),
    prisma.contact.count({ where }),
    prisma.contact.findMany({
      where: { recipientGroup: { not: null } },
      select: { recipientGroup: true },
      distinct: ['recipientGroup'],
    }),
  ]);

  res.json({
    contacts,
    total,
    page: pageNum,
    totalPages: Math.ceil(total / limitNum),
    groups: groups.map((g) => g.recipientGroup).filter(Boolean),
  });
});

// Get single contact with recent messages & responses
contactsRouter.get('/:id', async (req, res) => {
  const contact = await prisma.contact.findUnique({
    where: { id: String(req.params.id) },
    include: {
      team: true,
      smsMessages: { orderBy: { createdAt: 'desc' }, take: 20 },
      surveyResponses: {
        include: { survey: { select: { name: true } } },
        orderBy: { submittedAt: 'desc' },
        take: 10,
      },
    },
  });
  if (!contact) {
    res.status(404).json({ error: 'Contact not found' });
    return;
  }
  res.json({ contact });
});

const contactSchema = z.object({
  fullName: z.string().min(1),
  phoneNumber: z.string().min(4),
  defaultCountry: z.string().optional(),
  email: z.string().email().optional().or(z.literal('')),
  recipientType: z.enum(['CUSTOMER', 'SUPPORT_EMPLOYEE', 'OTHER']).default('CUSTOMER'),
  recipientGroup: z.string().optional(),
  externalReferenceId: z.string().optional(),
  smsConsentStatus: z.enum(['OPTED_IN', 'OPTED_OUT', 'PENDING']).default('OPTED_IN'),
  contactStatus: z.enum(['ACTIVE', 'INACTIVE']).default('ACTIVE'),
});

// Create contact
contactsRouter.post('/', requireRole('ADMIN', 'MANAGER'), async (req, res) => {
  const parsed = contactSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid contact payload' });
    return;
  }

  const normalized = normalizePhoneNumber(parsed.data.phoneNumber, parsed.data.defaultCountry);
  if (!normalized.valid) {
    res.status(400).json({ error: normalized.error });
    return;
  }

  const existing = await prisma.contact.findUnique({
    where: { phoneNumber: normalized.e164 },
  });
  if (existing) {
    res.status(409).json({
      error: `Duplicate phone number: ${normalized.e164} already belongs to ${existing.fullName}`,
      existingContactId: existing.id,
    });
    return;
  }

  const contact = await prisma.contact.create({
    data: {
      fullName: parsed.data.fullName.trim(),
      phoneNumber: normalized.e164,
      countryCode: normalized.countryCode,
      email: parsed.data.email || null,
      recipientType: parsed.data.recipientType,
      recipientGroup: parsed.data.recipientGroup || null,
      externalReferenceId: parsed.data.externalReferenceId || null,
      smsConsentStatus: parsed.data.smsConsentStatus,
      contactStatus: parsed.data.contactStatus,
    },
  });

  await recordAuditLog({
    userId: req.user!.id,
    action: 'CONTACT_CREATED',
    entityType: 'CONTACT',
    entityId: contact.id,
    details: { phoneNumber: contact.phoneNumber },
    ipAddress: req.ip,
  });

  res.status(201).json({ contact });
});

// Update contact
contactsRouter.patch('/:id', requireRole('ADMIN', 'MANAGER'), async (req, res) => {
  const schema = contactSchema.partial();
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid update data' });
    return;
  }

  const data: any = { ...parsed.data };
  delete data.defaultCountry;

  if (parsed.data.phoneNumber) {
    const normalized = normalizePhoneNumber(parsed.data.phoneNumber, parsed.data.defaultCountry);
    if (!normalized.valid) {
      res.status(400).json({ error: normalized.error });
      return;
    }
    const dup = await prisma.contact.findFirst({
      where: { phoneNumber: normalized.e164, NOT: { id: String(req.params.id) } },
    });
    if (dup) {
      res.status(409).json({ error: `Phone number ${normalized.e164} already belongs to ${dup.fullName}` });
      return;
    }
    data.phoneNumber = normalized.e164;
    data.countryCode = normalized.countryCode;
  }

  if (parsed.data.smsConsentStatus === 'OPTED_OUT') {
    data.optOutAt = new Date();
  }

  const contact = await prisma.contact.update({
    where: { id: String(req.params.id) },
    data,
  });

  res.json({ contact });
});

// CSV Import with duplicate detection & E.164 normalization
contactsRouter.post('/import-csv', requireRole('ADMIN', 'MANAGER'), async (req, res) => {
  const schema = z.object({
    csvContent: z.string().min(1),
    defaultCountry: z.string().optional(),
    defaultRecipientType: z.enum(['CUSTOMER', 'SUPPORT_EMPLOYEE', 'OTHER']).default('CUSTOMER'),
    defaultRecipientGroup: z.string().optional(),
    updateDuplicates: z.boolean().default(false),
  });

  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid CSV import request' });
    return;
  }

  let rows: Record<string, string>[];
  try {
    rows = parse(parsed.data.csvContent, {
      columns: true,
      skip_empty_lines: true,
      trim: true,
    });
  } catch (err: any) {
    res.status(400).json({ error: `Failed to parse CSV: ${err.message}` });
    return;
  }

  let created = 0;
  let updated = 0;
  let duplicates = 0;
  let invalid = 0;
  const errors: string[] = [];

  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    const fullName = r.full_name || r.fullName || r.name || r.Name || '';
    const rawPhone = r.phone_number || r.phoneNumber || r.phone || r.Phone || r.mobile || '';
    const email = r.email || r.Email || null;
    const group = r.recipient_group || r.group || r.team || r.Team || parsed.data.defaultRecipientGroup || null;
    const type = (r.recipient_type || r.type || parsed.data.defaultRecipientType).toUpperCase();

    if (!fullName || !rawPhone) {
      invalid++;
      errors.push(`Row ${i + 2}: Missing name or phone`);
      continue;
    }

    const norm = normalizePhoneNumber(rawPhone, parsed.data.defaultCountry);
    if (!norm.valid) {
      invalid++;
      errors.push(`Row ${i + 2}: ${norm.error}`);
      continue;
    }

    const existing = await prisma.contact.findUnique({ where: { phoneNumber: norm.e164 } });
    if (existing) {
      duplicates++;
      if (parsed.data.updateDuplicates) {
        await prisma.contact.update({
          where: { id: existing.id },
          data: {
            fullName,
            email: email || existing.email,
            recipientGroup: group || existing.recipientGroup,
          },
        });
        updated++;
      }
      continue;
    }

    await prisma.contact.create({
      data: {
        fullName,
        phoneNumber: norm.e164,
        countryCode: norm.countryCode,
        email,
        recipientType: ['CUSTOMER', 'SUPPORT_EMPLOYEE', 'OTHER'].includes(type) ? type : 'CUSTOMER',
        recipientGroup: group,
        smsConsentStatus: 'OPTED_IN',
        contactStatus: 'ACTIVE',
      },
    });
    created++;
  }

  await recordAuditLog({
    userId: req.user!.id,
    action: 'CONTACTS_CSV_IMPORTED',
    entityType: 'CONTACT',
    details: { totalRows: rows.length, created, updated, duplicates, invalid },
    ipAddress: req.ip,
  });

  res.json({
    summary: { totalRows: rows.length, created, updated, duplicates, invalid },
    errors: errors.slice(0, 20),
  });
});
