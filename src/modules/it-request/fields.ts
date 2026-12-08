import { ACCESS_LABELS, EQUIPMENT_LABELS, PRIORITY_LABELS, REQUEST_TYPE_LABELS } from './config';

/** Who is asking, taken from their Microsoft account and the staff roster. */
export interface ItRequester {
  name: string;
  email: string;
  jobTitle?: string;
  unit?: string;
  division?: string;
}

/** The row written to IT_Request_Access_List. */
export interface ItRequestFields {
  Title: string;
  RequesterName: string;
  RequesterEmail: string;
  JobTitle: string;
  Unit: string;
  Division: string;
  Priority: string;
  RequestType: string;
  OtherRequestType: string;
  Equipment: string;
  OtherEquipment: string;
  AccessNeeded: string;
  OtherAccess: string;
  Details: string;
  StartDate: string | null;
  ReturnDate: string | null;
  Duration: string;
  Status: 'Submitted';
}

const text = (value: unknown) => (typeof value === 'string' ? value.trim() : '');

const list = (value: unknown): string[] =>
  Array.isArray(value) ? value.filter((v): v is string => typeof v === 'string' && v !== '') : [];

const labelsFor = (values: string[], labels: Record<string, string>) =>
  values.map(v => labels[v] ?? v).join(', ');

const pad = (n: number) => String(n).padStart(2, '0');

/**
 * The form stores a picked date as the ISO time of local midnight. SharePoint
 * gets the same calendar day at midday UTC, so it shows as that day everywhere.
 */
export const toSharePointDate = (value: unknown): string | null => {
  if (typeof value !== 'string' || !value) return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T12:00:00Z`;
};

export class ItRequestInputError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ItRequestInputError';
  }
}

/**
 * Turns the form's answers into the SharePoint row. Only the answers that
 * belong to the chosen request type are sent, so switching from Equipment to
 * Access never leaves stale equipment ticks on an access request.
 */
export const buildItRequestFields = (values: Record<string, unknown>, requester: ItRequester): ItRequestFields => {
  const email = requester.email.trim().toLowerCase();
  if (!email) throw new ItRequestInputError('We could not read your work email from your Microsoft sign-in.');

  const type = text(values.requestAccessType);
  const typeLabel = REQUEST_TYPE_LABELS[type];
  if (!typeLabel) throw new ItRequestInputError('Choose a request type.');

  const priority = PRIORITY_LABELS[text(values.priority)];
  if (!priority) throw new ItRequestInputError('Choose a priority level.');

  const details = text(values.details);
  if (!details) throw new ItRequestInputError('Describe what you need in Details.');

  const isEquipment = type === 'equipment';
  const isAccess = type === 'access';
  const equipment = isEquipment ? list(values.equipment) : [];
  const access = isAccess ? list(values.access) : [];
  if (isEquipment && equipment.length === 0) throw new ItRequestInputError('Tick at least one item of equipment.');
  if (isAccess && access.length === 0) throw new ItRequestInputError('Tick at least one kind of access.');

  const name = requester.name.trim() || email;

  return {
    Title: `${typeLabel} - ${name}`.slice(0, 255),
    RequesterName: name,
    RequesterEmail: email,
    JobTitle: text(requester.jobTitle),
    Unit: text(requester.unit),
    Division: text(requester.division),
    Priority: priority,
    RequestType: typeLabel,
    OtherRequestType: type === 'other' ? text(values.otherRequestType) : '',
    Equipment: labelsFor(equipment, EQUIPMENT_LABELS),
    OtherEquipment: equipment.includes('other') ? text(values.otherEquipment) : '',
    AccessNeeded: labelsFor(access, ACCESS_LABELS),
    OtherAccess: access.includes('other') ? text(values.otherAccess) : '',
    Details: details,
    StartDate: isEquipment ? toSharePointDate(values.startDate) : null,
    ReturnDate: isEquipment ? toSharePointDate(values.returnDate) : null,
    Duration: isEquipment ? text(values.duration) : '',
    Status: 'Submitted',
  };
};
