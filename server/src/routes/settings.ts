import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { prisma } from '../db/client.js';
import { authenticate, requireRole } from '../middleware/auth.js';
import { recordAuditLog } from '../utils/audit.js';

export const settingsRouter = Router();

settingsRouter.use(authenticate);

// Get all app settings
settingsRouter.get('/', async (_req, res) => {
  const rows = await prisma.appSetting.findMany();
  const settings: Record<string, string> = {};
  for (const r of rows) settings[r.key] = r.value;
  res.json({ settings });
});

// Update app settings (Admin only)
settingsRouter.put('/', requireRole('ADMIN'), async (req, res) => {
  const schema = z.record(z.string(), z.string());
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid settings payload' });
    return;
  }

  for (const [key, value] of Object.entries(parsed.data)) {
    await prisma.appSetting.upsert({
      where: { key },
      update: { value },
      create: { key, value },
    });
  }

  await recordAuditLog({
    userId: req.user!.id,
    action: 'SETTINGS_UPDATED',
    entityType: 'SETTINGS',
    details: { keys: Object.keys(parsed.data) },
    ipAddress: req.ip,
  });

  res.json({ success: true });
});

// Team management
settingsRouter.get('/teams', async (_req, res) => {
  const teams = await prisma.team.findMany({
    include: { _count: { select: { users: true, contacts: true } } },
    orderBy: { name: 'asc' },
  });
  res.json({ teams });
});

settingsRouter.post('/teams', requireRole('ADMIN'), async (req, res) => {
  const schema = z.object({ name: z.string().min(2), description: z.string().optional() });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid team data' });
    return;
  }
  const team = await prisma.team.create({ data: parsed.data });
  res.status(201).json({ team });
});

// User management
settingsRouter.get('/users', requireRole('ADMIN', 'MANAGER'), async (_req, res) => {
  const users = await prisma.user.findMany({
    select: {
      id: true,
      email: true,
      name: true,
      role: true,
      isActive: true,
      teamId: true,
      team: { select: { id: true, name: true } },
      createdAt: true,
    },
    orderBy: { createdAt: 'asc' },
  });
  res.json({ users });
});

settingsRouter.post('/users', requireRole('ADMIN'), async (req, res) => {
  const schema = z.object({
    email: z.string().email(),
    name: z.string().min(2),
    password: z.string().min(6),
    role: z.enum(['ADMIN', 'MANAGER', 'SUPPORT_STAFF']),
    teamId: z.string().nullable().optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid user data' });
    return;
  }

  const existing = await prisma.user.findUnique({ where: { email: parsed.data.email.toLowerCase() } });
  if (existing) {
    res.status(409).json({ error: 'Email already exists' });
    return;
  }

  const passwordHash = await bcrypt.hash(parsed.data.password, 10);
  const user = await prisma.user.create({
    data: {
      email: parsed.data.email.toLowerCase(),
      name: parsed.data.name,
      passwordHash,
      role: parsed.data.role,
      teamId: parsed.data.teamId ?? null,
    },
    select: { id: true, email: true, name: true, role: true, isActive: true, teamId: true },
  });

  await recordAuditLog({
    userId: req.user!.id,
    action: 'USER_CREATED',
    entityType: 'USER',
    entityId: user.id,
    details: { email: user.email, role: user.role },
    ipAddress: req.ip,
  });

  res.status(201).json({ user });
});

settingsRouter.patch('/users/:id', requireRole('ADMIN'), async (req, res) => {
  const schema = z.object({
    name: z.string().min(2).optional(),
    role: z.enum(['ADMIN', 'MANAGER', 'SUPPORT_STAFF']).optional(),
    isActive: z.boolean().optional(),
    teamId: z.string().nullable().optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid update payload' });
    return;
  }

  const user = await prisma.user.update({
    where: { id: String(req.params.id) },
    data: parsed.data,
    select: { id: true, email: true, name: true, role: true, isActive: true, teamId: true },
  });
  res.json({ user });
});

// Notifications
settingsRouter.get('/notifications', async (req, res) => {
  const notifications = await prisma.notification.findMany({
    where: {
      OR: [{ userId: req.user!.id }, { userId: null }],
    },
    orderBy: { createdAt: 'desc' },
    take: 30,
  });
  res.json({ notifications });
});

settingsRouter.post('/notifications/:id/read', async (req, res) => {
  await prisma.notification.update({
    where: { id: String(req.params.id) },
    data: { isRead: true },
  });
  res.json({ success: true });
});

// Audit logs
settingsRouter.get('/audit-logs', requireRole('ADMIN'), async (_req, res) => {
  const logs = await prisma.auditLog.findMany({
    include: { user: { select: { name: true, email: true } } },
    orderBy: { createdAt: 'desc' },
    take: 100,
  });
  res.json({ logs });
});
