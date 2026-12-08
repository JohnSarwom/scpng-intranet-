import type { Client } from '@microsoft/microsoft-graph-client';
import { IT_REQUEST_LIST_NAME, IT_REQUEST_SITE_HOSTNAME, IT_REQUEST_SITE_PATH } from './config';
import type { ItRequestFields } from './fields';

/**
 * Emails the IT Unit when a request is saved. The email goes from the
 * requester's own mailbox (Graph /me/sendMail), so a reply reaches them
 * directly. The address comes from VITE_IT_REQUEST_NOTIFY_EMAIL; when it is
 * empty no email is sent and the IT Unit works from the SharePoint list.
 */

const EMAIL_PATTERN = /^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/;

/** Reads one or more addresses, separated by commas or semicolons. */
export const parseNotifyRecipients = (raw: unknown): string[] => {
  if (typeof raw !== 'string') return [];
  const seen = new Set<string>();
  for (const part of raw.split(/[,;]/)) {
    const address = part.trim().toLowerCase();
    if (EMAIL_PATTERN.test(address)) seen.add(address);
  }
  return [...seen];
};

export const getNotifyRecipients = (): string[] =>
  parseNotifyRecipients(import.meta.env.VITE_IT_REQUEST_NOTIFY_EMAIL);

export const itRequestItemUrl = (id: string) =>
  `https://${IT_REQUEST_SITE_HOSTNAME}${IT_REQUEST_SITE_PATH}/Lists/${IT_REQUEST_LIST_NAME}/DispForm.aspx?ID=${encodeURIComponent(id)}`;

const escapeHtml = (value: unknown) =>
  String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

const formatDate = (value: string | null) => {
  if (!value) return '';
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? ''
    : date.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
};

export interface ItRequestEmail {
  subject: string;
  html: string;
}

export const buildItRequestEmail = (fields: ItRequestFields, id: string): ItRequestEmail => {
  const withOther = (main: string, other: string) => [main, other && `Other: ${other}`].filter(Boolean).join('; ');

  const rows: [string, string][] = [
    ['Reference', `#${id}`],
    ['Requested by', fields.RequesterName],
    ['Email', fields.RequesterEmail],
    ['Job title', fields.JobTitle],
    ['Unit', fields.Unit],
    ['Division', fields.Division],
    ['Request type', withOther(fields.RequestType, fields.OtherRequestType)],
    ['Priority', fields.Priority],
    ['Equipment', withOther(fields.Equipment, fields.OtherEquipment)],
    ['Access needed', withOther(fields.AccessNeeded, fields.OtherAccess)],
    ['Needed from', formatDate(fields.StartDate)],
    ['Return by', formatDate(fields.ReturnDate)],
    ['Duration', fields.Duration],
  ];

  const tableRows = rows
    .filter(([, value]) => value)
    .map(
      ([label, value]) =>
        `<tr><td style="padding:6px 12px;color:#666;vertical-align:top;white-space:nowrap">${escapeHtml(label)}</td>` +
        `<td style="padding:6px 12px;color:#111;font-weight:bold">${escapeHtml(value)}</td></tr>`,
    )
    .join('');

  const details = escapeHtml(fields.Details).replace(/\r?\n/g, '<br>');
  const link = itRequestItemUrl(id);

  const html =
    `<div style="font-family:Arial,sans-serif;font-size:14px;color:#111">` +
    `<p>A new IT request was sent from the intranet.</p>` +
    `<table style="border-collapse:collapse;font-size:13px">${tableRows}</table>` +
    `<p style="margin-top:16px"><strong>Details</strong><br>${details}</p>` +
    `<p><a href="${escapeHtml(link)}">Open request #${escapeHtml(id)} in SharePoint</a> to update its status or add IT notes.</p>` +
    `<p style="color:#666;font-size:12px">Replying to this email reaches the requester.</p>` +
    `</div>`;

  const subject = `IT request #${id}: ${fields.RequestType} (${fields.Priority}) - ${fields.RequesterName}`;
  return { subject: subject.slice(0, 255), html };
};

export const sendItRequestNotification = async (
  client: Client,
  recipients: string[],
  fields: ItRequestFields,
  id: string,
): Promise<boolean> => {
  if (recipients.length === 0) return false;
  const { subject, html } = buildItRequestEmail(fields, id);
  await client.api('/me/sendMail').post({
    message: {
      subject,
      body: { contentType: 'HTML', content: html },
      toRecipients: recipients.map(address => ({ emailAddress: { address } })),
      importance: fields.Priority === 'Urgent' || fields.Priority === 'High' ? 'high' : 'normal',
    },
    saveToSentItems: true,
  });
  return true;
};
