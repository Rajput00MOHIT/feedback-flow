import 'dotenv/config';
import bcrypt from 'bcryptjs';
import { prisma } from './client.js';

export async function seedDatabase() {
  // Teams
  const supportTeam = await prisma.team.upsert({
    where: { name: 'Brokerage Support' },
    update: {},
    create: {
      name: 'Brokerage Support',
      description: 'Frontline client and broker support team (~20 staff)',
    },
  });

  const opsTeam = await prisma.team.upsert({
    where: { name: 'Operations & Compliance' },
    update: {},
    create: {
      name: 'Operations & Compliance',
      description: 'Account onboarding and compliance team',
    },
  });

  // Users (Admin, Manager, Support Staff)
  const passwordHash = await bcrypt.hash('FeedbackFlow123!', 10);

  await prisma.user.upsert({
    where: { email: 'admin@brokerage.com' },
    update: {},
    create: {
      email: 'admin@brokerage.com',
      name: 'Alex Morgan',
      passwordHash,
      role: 'ADMIN',
      teamId: opsTeam.id,
    },
  });

  await prisma.user.upsert({
    where: { email: 'manager@brokerage.com' },
    update: {},
    create: {
      email: 'manager@brokerage.com',
      name: 'Jordan Lee',
      passwordHash,
      role: 'MANAGER',
      teamId: supportTeam.id,
    },
  });

  await prisma.user.upsert({
    where: { email: 'support@brokerage.com' },
    update: {},
    create: {
      email: 'support@brokerage.com',
      name: 'Sam Rivera',
      passwordHash,
      role: 'SUPPORT_STAFF',
      teamId: supportTeam.id,
    },
  });

  // Default integrations
  await prisma.integration.upsert({
    where: { provider: 'MONDAY' },
    update: {},
    create: {
      provider: 'MONDAY',
      name: 'monday.com Workspace',
      status: 'DISCONNECTED',
      configJson: JSON.stringify({
        boardId: '',
        boardName: '',
        fieldMapping: {
          name: 'fullName',
          phone: 'phoneNumber',
          email: 'email',
          external_id: 'externalReferenceId',
          status: 'contactStatus',
          team: 'recipientGroup',
          recipient_type: 'recipientType',
        },
        triggerOnStatus: 'Closed',
      }),
      autoSyncEnabled: true,
      syncIntervalMin: 30,
    },
  });

  await prisma.integration.upsert({
    where: { provider: 'SANDBOX' },
    update: {},
    create: {
      provider: 'SANDBOX',
      name: 'SMS Sandbox Gateway',
      status: 'CONNECTED',
      configJson: JSON.stringify({
        fromNumber: '+15550100000',
        supportedRegions: ['US', 'CA', 'GB', 'AU', 'DE', 'FR', 'IN', 'SG'],
        rateLimitPerSec: 10,
      }),
      credentialsHint: 'local-sandbox',
    },
  });

  // Default app settings
  const defaultSettings: Record<string, string> = {
    companyName: 'Apex Brokerage Support',
    defaultTimezone: 'America/New_York',
    activeSmsProvider: 'SANDBOX',
    supportedCountries: JSON.stringify(['US', 'CA', 'GB', 'AU', 'DE', 'FR', 'IN', 'SG']),
    negativeRatingThreshold: '2',
    notifyOnNegativeFeedback: 'true',
    notifyChannel: 'IN_APP',
    dataRetentionDays: '365',
    defaultSurveyMode: 'SMS_REPLY',
  };

  for (const [key, value] of Object.entries(defaultSettings)) {
    await prisma.appSetting.upsert({
      where: { key },
      update: {},
      create: { key, value },
    });
  }

  console.log('Database seeded successfully.');
}

// Execute when run directly via tsx src/db/seed.ts
if (import.meta.url === `file://${process.argv[1]}`) {
  seedDatabase()
    .then(() => prisma.$disconnect())
    .catch((err) => {
      console.error(err);
      prisma.$disconnect();
      process.exit(1);
    });
}
