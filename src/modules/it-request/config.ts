/**
 * IT Equipment & Access Request: SharePoint list definition and answer labels.
 *
 * The form's answers are stored as readable labels ("Access Request", "Email
 * Password Reset") so the IT Unit can work straight from the SharePoint list.
 */

export const IT_REQUEST_LIST_NAME = 'IT_Request_Access_List';
export const IT_REQUEST_SITE_HOSTNAME = 'scpng1.sharepoint.com';
export const IT_REQUEST_SITE_PATH = '/sites/scpngintranet';

export const PRIORITY_LABELS: Record<string, string> = {
  low: 'Low',
  medium: 'Medium',
  high: 'High',
  urgent: 'Urgent',
};

export const REQUEST_TYPE_LABELS: Record<string, string> = {
  equipment: 'Equipment Request',
  access: 'Access Request',
  other: 'Other',
};

export const EQUIPMENT_LABELS: Record<string, string> = {
  laptop: 'Laptop',
  desktop: 'Desktop',
  monitor: 'Monitor',
  projector: 'Projector',
  camera: 'Camera',
  ups: 'UPS',
  other: 'Other',
};

export const ACCESS_LABELS: Record<string, string> = {
  email_password_reset: 'Email Password Reset',
  wifi_password_access: 'Wi-Fi Password Access',
  desktop_user_password_reset: 'Desktop User Password Reset',
  software_installation: 'Software Installation',
  printer_password_reset: 'Printer Password Reset',
  other: 'Other',
};

/** Workflow states the IT Unit sets on each request. New requests start as Submitted. */
export const IT_REQUEST_STATUSES = ['Submitted', 'In Progress', 'Completed', 'Declined'] as const;
export type ItRequestStatus = (typeof IT_REQUEST_STATUSES)[number];

/** Columns created on the list (Graph columnDefinition shape). Title is the list's own column. */
export const IT_REQUEST_COLUMNS = [
  { name: 'RequesterName', text: {} },
  { name: 'RequesterEmail', text: {}, indexed: true },
  { name: 'JobTitle', text: {} },
  { name: 'Unit', text: {} },
  { name: 'Division', text: {} },
  { name: 'Priority', choice: { choices: Object.values(PRIORITY_LABELS), allowTextEntry: false } },
  { name: 'RequestType', choice: { choices: Object.values(REQUEST_TYPE_LABELS), allowTextEntry: false } },
  { name: 'OtherRequestType', text: {} },
  { name: 'Equipment', text: { allowMultipleLines: true } },
  { name: 'OtherEquipment', text: {} },
  { name: 'AccessNeeded', text: { allowMultipleLines: true } },
  { name: 'OtherAccess', text: {} },
  { name: 'Details', text: { allowMultipleLines: true } },
  { name: 'StartDate', dateTime: { format: 'dateOnly' } },
  { name: 'ReturnDate', dateTime: { format: 'dateOnly' } },
  { name: 'Duration', text: {} },
  {
    name: 'Status',
    choice: { choices: [...IT_REQUEST_STATUSES], allowTextEntry: false },
    defaultValue: { value: 'Submitted' },
  },
  { name: 'ITNotes', text: { allowMultipleLines: true } },
] as const;
