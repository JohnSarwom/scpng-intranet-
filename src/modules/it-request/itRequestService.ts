/**
 * IT Equipment & Access Request: SharePoint backend (IT_Request_Access_List).
 *
 * Staff add one row per request and read back their own rows. The list is
 * created by an admin (TestGround, or ensureItRequestList from the console);
 * staff-facing code never creates it. All staff need Contribute on this list
 * (see docs/guides/sharepoint-staff-write-permissions.md).
 */
import type { Client } from '@microsoft/microsoft-graph-client';
import { IT_REQUEST_COLUMNS, IT_REQUEST_LIST_NAME, IT_REQUEST_SITE_HOSTNAME, IT_REQUEST_SITE_PATH } from './config';
import type { ItRequestFields } from './fields';

export class ItRequestListNotReadyError extends Error {
  constructor(message = 'The IT request list is not set up yet.') {
    super(message);
    this.name = 'ItRequestListNotReadyError';
  }
}

export interface ItRequestSummary {
  id: string;
  submittedAt: string;
  requestType: string;
  priority: string;
  status: string;
  summary: string;
  details: string;
  itNotes: string;
}

const escapeOData = (v: string) => v.replace(/'/g, "''");

let cachedIds: { siteId: string; listId: string } | null = null;

const findList = async (client: Client) => {
  const site = await client.api(`/sites/${IT_REQUEST_SITE_HOSTNAME}:${IT_REQUEST_SITE_PATH}`).select('id').get();
  const found = await client
    .api(`/sites/${site.id}/lists`)
    .filter(`displayName eq '${escapeOData(IT_REQUEST_LIST_NAME)}'`)
    .select('id')
    .get();
  return { siteId: site.id as string, listId: found.value?.[0]?.id as string | undefined };
};

const listIds = async (client: Client) => {
  if (cachedIds) return cachedIds;
  const { siteId, listId } = await findList(client);
  if (!listId) throw new ItRequestListNotReadyError();
  cachedIds = { siteId, listId };
  return cachedIds;
};

const itemsPath = ({ siteId, listId }: { siteId: string; listId: string }) => `/sites/${siteId}/lists/${listId}/items`;

/** Adds the request and returns its SharePoint item id (the reference number staff see). */
export const submitItRequest = async (client: Client, fields: ItRequestFields) => {
  const ids = await listIds(client);
  const created = await client.api(itemsPath(ids)).post({ fields });
  return { id: String(created.id), createdDateTime: created.createdDateTime as string };
};

const summarise = (f: Record<string, string | undefined>) =>
  [f.Equipment, f.AccessNeeded, f.OtherRequestType].filter(Boolean).join('; ');

/** The signed-in person's own requests, newest first. */
export const listMyItRequests = async (client: Client, email: string): Promise<ItRequestSummary[]> => {
  const ids = await listIds(client);
  const res = await client
    .api(itemsPath(ids))
    .header('Prefer', 'HonorNonIndexedQueriesWarningMayFailRandomly')
    .filter(`fields/RequesterEmail eq '${escapeOData(email.trim().toLowerCase())}'`)
    .expand('fields($select=RequestType,Priority,Status,Equipment,AccessNeeded,OtherRequestType,Details,ITNotes)')
    .top(100)
    .get();

  return (res.value ?? [])
    .map((item: { id: string; createdDateTime: string; fields?: Record<string, string | undefined> }) => {
      const f = item.fields ?? {};
      return {
        id: String(item.id),
        submittedAt: item.createdDateTime,
        requestType: f.RequestType ?? '',
        priority: f.Priority ?? '',
        status: f.Status || 'Submitted',
        summary: summarise(f),
        details: f.Details ?? '',
        itNotes: f.ITNotes ?? '',
      };
    })
    .sort((a: ItRequestSummary, b: ItRequestSummary) => b.submittedAt.localeCompare(a.submittedAt));
};

/**
 * Admin setup: creates the list if it is missing and adds any missing columns.
 * Safe to run more than once. Does not change permissions.
 */
export const ensureItRequestList = async (client: Client) => {
  const { siteId, listId } = await findList(client);
  if (!listId) {
    const created = await client.api(`/sites/${siteId}/lists`).post({
      displayName: IT_REQUEST_LIST_NAME,
      description: 'IT Equipment & Access Request form (intranet Forms page). One row per request.',
      columns: IT_REQUEST_COLUMNS,
      list: { template: 'genericList' },
    });
    cachedIds = { siteId, listId: created.id };
    return { created: true, listId: created.id as string, addedColumns: IT_REQUEST_COLUMNS.map(c => c.name) };
  }

  const existing = await client.api(`/sites/${siteId}/lists/${listId}/columns`).select('name').get();
  const have = new Set((existing.value ?? []).map((c: { name: string }) => c.name));
  const addedColumns: string[] = [];
  for (const column of IT_REQUEST_COLUMNS) {
    if (have.has(column.name)) continue;
    await client.api(`/sites/${siteId}/lists/${listId}/columns`).post(column);
    addedColumns.push(column.name);
  }
  cachedIds = { siteId, listId };
  return { created: false, listId, addedColumns };
};
