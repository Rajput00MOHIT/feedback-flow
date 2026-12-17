import { prisma } from '../db/client.js';
import { normalizePhoneNumber } from '../utils/phone.js';

export interface MondayBoard {
  id: string;
  name: string;
  columns: { id: string; title: string; type: string }[];
}

export interface MondayItemRecord {
  id: string;
  name: string;
  columnValues: Record<string, string>;
}

export interface FieldMapping {
  name?: string; // monday column id or 'item.name'
  phone?: string;
  email?: string;
  external_id?: string;
  status?: string;
  team?: string;
  recipient_type?: string;
}

// Runtime token store (server-side only; never exposed to frontend)
let runtimeMondayToken = process.env.MONDAY_API_TOKEN || '';

export function setMondayToken(token: string) {
  runtimeMondayToken = token;
}

export function hasMondayToken(): boolean {
  return Boolean(runtimeMondayToken);
}

/**
 * Queries monday.com GraphQL API, or returns sandbox brokerage boards when token === 'sandbox'.
 */
export async function fetchMondayBoards(): Promise<MondayBoard[]> {
  if (!runtimeMondayToken) {
    throw new Error('monday.com API token is not configured');
  }

  if (runtimeMondayToken === 'sandbox') {
    return [
      {
        id: 'board_brokerage_tickets',
        name: 'Brokerage Support Tickets',
        columns: [
          { id: 'item.name', title: 'Item Name (Client / Employee)', type: 'name' },
          { id: 'phone_col', title: 'Mobile Phone', type: 'phone' },
          { id: 'email_col', title: 'Email', type: 'email' },
          { id: 'ref_col', title: 'Ticket / Ref ID', type: 'text' },
          { id: 'status_col', title: 'Ticket Status', type: 'status' },
          { id: 'team_col', title: 'Support Team', type: 'dropdown' },
          { id: 'type_col', title: 'Audience Type', type: 'dropdown' },
        ],
      },
      {
        id: 'board_staff_onboarding',
        name: 'Support Staff Directory',
        columns: [
          { id: 'item.name', title: 'Employee Name', type: 'name' },
          { id: 'emp_phone', title: 'Work Mobile', type: 'phone' },
          { id: 'emp_email', title: 'Work Email', type: 'email' },
          { id: 'emp_id', title: 'Employee ID', type: 'text' },
          { id: 'emp_status', title: 'Employment Status', type: 'status' },
          { id: 'emp_group', title: 'Department', type: 'dropdown' },
        ],
      },
    ];
  }

  const query = `
    query {
      boards(limit: 25) {
        id
        name
        columns {
          id
          title
          type
        }
      }
    }
  `;

  const response = await fetch('https://api.monday.com/v2', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: runtimeMondayToken,
    },
    body: JSON.stringify({ query }),
  });

  if (!response.ok) {
    throw new Error(`monday.com API HTTP ${response.status}`);
  }

  const json = (await response.json()) as any;
  if (json.errors?.length) {
    throw new Error(json.errors[0].message || 'monday.com GraphQL error');
  }

  return (json.data?.boards || []).map((b: any) => ({
    id: String(b.id),
    name: b.name,
    columns: [
      { id: 'item.name', title: 'Item Name', type: 'name' },
      ...(b.columns || []).map((c: any) => ({ id: c.id, title: c.title, type: c.type })),
    ],
  }));
}

export async function fetchMondayBoardItems(boardId: string): Promise<MondayItemRecord[]> {
  if (runtimeMondayToken === 'sandbox') {
    if (boardId === 'board_staff_onboarding') {
      return [
        {
          id: 'mon_emp_101',
          name: 'Elena Rostova',
          columnValues: {
            emp_phone: '+14158550142',
            emp_email: 'elena@brokerage.com',
            emp_id: 'EMP-101',
            emp_status: 'Active',
            emp_group: 'Support Tier 1',
          },
        },
        {
          id: 'mon_emp_102',
          name: 'Marcus Vance',
          columnValues: {
            emp_phone: '+447911123456',
            emp_email: 'marcus@brokerage.com',
            emp_id: 'EMP-102',
            emp_status: 'Active',
            emp_group: 'UK Desk',
          },
        },
      ];
    }

    return [
      {
        id: 'mon_item_201',
        name: 'Clara Henderson',
        columnValues: {
          phone_col: '+14158550188',
          email_col: 'clara.h@example.com',
          ref_col: 'TKT-8821',
          status_col: 'Closed',
          team_col: 'Residential Desk',
          type_col: 'CUSTOMER',
        },
      },
      {
        id: 'mon_item_202',
        name: 'Liam OConnor',
        columnValues: {
          phone_col: '+447700900412',
          email_col: 'liam.oc@example.co.uk',
          ref_col: 'TKT-8822',
          status_col: 'Closed',
          team_col: 'UK Desk',
          type_col: 'CUSTOMER',
        },
      },
      {
        id: 'mon_item_203',
        name: 'Priya Nair',
        columnValues: {
          phone_col: '+61491570156',
          email_col: 'priya.n@example.com.au',
          ref_col: 'TKT-8823',
          status_col: 'Open',
          team_col: 'APAC Desk',
          type_col: 'CUSTOMER',
        },
      },
    ];
  }

  const query = `
    query ($boardId: [ID!]) {
      boards(ids: $boardId) {
        items_page(limit: 100) {
          items {
            id
            name
            column_values {
              id
              text
            }
          }
        }
      }
    }
  `;

  const response = await fetch('https://api.monday.com/v2', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: runtimeMondayToken,
    },
    body: JSON.stringify({ query, variables: { boardId: [boardId] } }),
  });

  if (!response.ok) {
    throw new Error(`monday.com API HTTP ${response.status}`);
  }

  const json = (await response.json()) as any;
  if (json.errors?.length) {
    throw new Error(json.errors[0].message || 'monday.com GraphQL error');
  }

  const items = json.data?.boards?.[0]?.items_page?.items || [];
  return items.map((item: any) => {
    const columnValues: Record<string, string> = {};
    for (const cv of item.column_values || []) {
      columnValues[cv.id] = cv.text || '';
    }
    return {
      id: String(item.id),
      name: item.name,
      columnValues,
    };
  });
}

function resolveMappedValue(item: MondayItemRecord, columnId?: string): string {
  if (!columnId) return '';
  if (columnId === 'item.name') return item.name;
  return item.columnValues[columnId] || '';
}

export async function syncMondayBoard(params: {
  boardId: string;
  fieldMapping: FieldMapping;
  triggerType: 'MANUAL' | 'SCHEDULED' | 'WEBHOOK';
  onContactSynced?: (contactId: string, item: MondayItemRecord) => Promise<void>;
}) {
  const integration = await prisma.integration.findUnique({ where: { provider: 'MONDAY' } });
  if (!integration) throw new Error('monday.com integration record not found');

  const log = await prisma.integrationSyncLog.create({
    data: {
      integrationId: integration.id,
      triggerType: params.triggerType,
      status: 'SUCCESS',
    },
  });

  let created = 0;
  let updated = 0;
  let failed = 0;
  const errors: string[] = [];

  try {
    const items = await fetchMondayBoardItems(params.boardId);

    for (const item of items) {
      const fullName = resolveMappedValue(item, params.fieldMapping.name || 'item.name') || item.name;
      const rawPhone = resolveMappedValue(item, params.fieldMapping.phone);
      const email = resolveMappedValue(item, params.fieldMapping.email) || null;
      const externalRef = resolveMappedValue(item, params.fieldMapping.external_id) || item.id;
      const rawStatus = resolveMappedValue(item, params.fieldMapping.status);
      const teamGroup = resolveMappedValue(item, params.fieldMapping.team) || null;
      const rawType = resolveMappedValue(item, params.fieldMapping.recipient_type).toUpperCase();

      const norm = normalizePhoneNumber(rawPhone);
      if (!norm.valid) {
        failed++;
        errors.push(`Item ${item.id} (${fullName}): ${norm.error}`);
        continue;
      }

      const recipientType = ['CUSTOMER', 'SUPPORT_EMPLOYEE', 'OTHER'].includes(rawType)
        ? rawType
        : 'CUSTOMER';
      const contactStatus = rawStatus.toLowerCase() === 'inactive' ? 'INACTIVE' : 'ACTIVE';

      const existing = await prisma.contact.findFirst({
        where: {
          OR: [{ externalMondayId: item.id }, { phoneNumber: norm.e164 }],
        },
      });

      let contactId: string;
      if (existing) {
        const upd = await prisma.contact.update({
          where: { id: existing.id },
          data: {
            fullName,
            phoneNumber: norm.e164,
            countryCode: norm.countryCode,
            email: email ?? existing.email,
            externalMondayId: item.id,
            externalReferenceId: externalRef,
            mondayBoardId: params.boardId,
            recipientGroup: teamGroup ?? existing.recipientGroup,
            recipientType,
            contactStatus,
            metadataJson: JSON.stringify(item.columnValues),
          },
        });
        contactId = upd.id;
        updated++;
      } else {
        const cr = await prisma.contact.create({
          data: {
            fullName,
            phoneNumber: norm.e164,
            countryCode: norm.countryCode,
            email,
            externalMondayId: item.id,
            externalReferenceId: externalRef,
            mondayBoardId: params.boardId,
            recipientGroup: teamGroup,
            recipientType,
            smsConsentStatus: 'OPTED_IN',
            contactStatus,
            metadataJson: JSON.stringify(item.columnValues),
          },
        });
        contactId = cr.id;
        created++;
      }

      if (params.onContactSynced) {
        await params.onContactSynced(contactId, item);
      }
    }

    const status = failed > 0 && created + updated > 0 ? 'PARTIAL' : failed > 0 ? 'FAILED' : 'SUCCESS';
    await prisma.integrationSyncLog.update({
      where: { id: log.id },
      data: {
        status,
        recordsFetched: items.length,
        recordsCreated: created,
        recordsUpdated: updated,
        recordsFailed: failed,
        errorMessage: errors.length ? errors.slice(0, 5).join('; ') : null,
        detailsJson: JSON.stringify({ errors }),
        completedAt: new Date(),
      },
    });

    await prisma.integration.update({
      where: { id: integration.id },
      data: {
        status: 'CONNECTED',
        lastSyncAt: new Date(),
      },
    });

    return {
      logId: log.id,
      status,
      recordsFetched: items.length,
      recordsCreated: created,
      recordsUpdated: updated,
      recordsFailed: failed,
      errors,
    };
  } catch (err: any) {
    await prisma.integrationSyncLog.update({
      where: { id: log.id },
      data: {
        status: 'FAILED',
        errorMessage: err.message,
        completedAt: new Date(),
      },
    });

    await prisma.integration.update({
      where: { id: integration.id },
      data: { status: 'ERROR' },
    });

    await prisma.notification.create({
      data: {
        type: 'SYNC_ERROR',
        title: 'monday.com Sync Failed',
        message: err.message,
        linkUrl: '/integrations',
      },
    });

    throw err;
  }
}
