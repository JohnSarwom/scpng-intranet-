import { describe, expect, it } from 'vitest';
import { buildItRequestFields, ItRequestInputError, toSharePointDate } from './fields';
import { IT_REQUEST_COLUMNS } from './config';

const requester = { name: 'Test Officer', email: 'Officer@Example.org', jobTitle: 'Analyst', unit: 'Research Unit', division: 'Research Division' };

describe('buildItRequestFields', () => {
  it('maps an access request to readable labels', () => {
    const f = buildItRequestFields(
      { priority: 'high', requestAccessType: 'access', access: ['email_password_reset', 'other'], otherAccess: ' VPN ', details: ' Locked out ' },
      requester,
    );
    expect(f).toMatchObject({
      Title: 'Access Request - Test Officer',
      RequesterEmail: 'officer@example.org',
      Priority: 'High',
      RequestType: 'Access Request',
      AccessNeeded: 'Email Password Reset, Other',
      OtherAccess: 'VPN',
      Details: 'Locked out',
      Equipment: '',
      StartDate: null,
      Status: 'Submitted',
    });
  });

  it('drops answers left over from a different request type', () => {
    const f = buildItRequestFields(
      { priority: 'low', requestAccessType: 'access', access: ['software_installation'], equipment: ['laptop'], otherEquipment: 'x', startDate: '2026-12-09T14:00:00.000Z', details: 'Install Stata' },
      requester,
    );
    expect(f.Equipment).toBe('');
    expect(f.OtherEquipment).toBe('');
    expect(f.StartDate).toBeNull();
  });

  it('keeps equipment dates and duration for equipment requests', () => {
    const f = buildItRequestFields(
      { priority: 'medium', requestAccessType: 'equipment', equipment: ['laptop', 'monitor'], startDate: '2026-12-09T14:00:00.000Z', duration: 'Permanent', details: 'New starter' },
      requester,
    );
    expect(f.Equipment).toBe('Laptop, Monitor');
    expect(f.StartDate).toMatch(/^\d{4}-\d{2}-\d{2}T12:00:00Z$/);
    expect(f.ReturnDate).toBeNull();
    expect(f.Duration).toBe('Permanent');
  });

  it('refuses incomplete answers with a plain message', () => {
    expect(() => buildItRequestFields({ priority: 'low', requestAccessType: 'equipment', equipment: [], details: 'x' }, requester)).toThrow(ItRequestInputError);
    expect(() => buildItRequestFields({ priority: 'low', requestAccessType: 'other', details: 'x' }, { ...requester, email: ' ' })).toThrow(/work email/);
    expect(() => buildItRequestFields({ priority: 'low', requestAccessType: 'other', details: '  ' }, requester)).toThrow(/Details/);
  });

  it('only writes columns the list defines', () => {
    const f = buildItRequestFields({ priority: 'urgent', requestAccessType: 'other', otherRequestType: 'Phone', details: 'Desk phone dead' }, requester);
    const known = new Set<string>(['Title', ...IT_REQUEST_COLUMNS.map(c => c.name)]);
    expect(Object.keys(f).filter(k => !known.has(k))).toEqual([]);
  });
});

describe('toSharePointDate', () => {
  it('ignores empty or invalid values', () => {
    expect(toSharePointDate('')).toBeNull();
    expect(toSharePointDate('not a date')).toBeNull();
    expect(toSharePointDate(undefined)).toBeNull();
  });
});
