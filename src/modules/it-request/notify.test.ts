import { describe, expect, it, vi } from 'vitest';
import { buildItRequestEmail, itRequestItemUrl, parseNotifyRecipients, sendItRequestNotification } from './notify';
import type { ItRequestFields } from './fields';

const fields: ItRequestFields = {
  Title: 'Access Request - Test Officer',
  RequesterName: 'Test Officer',
  RequesterEmail: 'officer@example.org',
  JobTitle: 'Analyst',
  Unit: 'Research',
  Division: 'Markets',
  Priority: 'High',
  RequestType: 'Access Request',
  OtherRequestType: '',
  Equipment: '',
  OtherEquipment: '',
  AccessNeeded: 'Email Password Reset',
  OtherAccess: '',
  Details: 'Locked out <again>\nsince Monday',
  StartDate: null,
  ReturnDate: null,
  Duration: '',
  Status: 'Submitted',
};

describe('parseNotifyRecipients', () => {
  it('returns nothing when the setting is empty or missing', () => {
    expect(parseNotifyRecipients(undefined)).toEqual([]);
    expect(parseNotifyRecipients('')).toEqual([]);
  });

  it('reads several addresses, drops invalid ones and duplicates', () => {
    expect(parseNotifyRecipients(' IT@example.org; it@example.org, helpdesk@example.org ,not-an-email')).toEqual([
      'it@example.org',
      'helpdesk@example.org',
    ]);
  });
});

describe('buildItRequestEmail', () => {
  it('names the reference, type, priority and requester in the subject', () => {
    expect(buildItRequestEmail(fields, '12').subject).toBe('IT request #12: Access Request (High) - Test Officer');
  });

  it('escapes what the requester typed and links to the list item', () => {
    const { html } = buildItRequestEmail(fields, '12');
    expect(html).toContain('Locked out &lt;again&gt;<br>since Monday');
    expect(html).not.toContain('<again>');
    expect(html).toContain(itRequestItemUrl('12'));
    expect(html).not.toContain('Equipment</td>');
  });
});

describe('sendItRequestNotification', () => {
  it('sends nothing when no address is set', async () => {
    const api = vi.fn();
    expect(await sendItRequestNotification({ api } as never, [], fields, '12')).toBe(false);
    expect(api).not.toHaveBeenCalled();
  });

  it('sends one email to every address, marked important for high priority', async () => {
    const post = vi.fn().mockResolvedValue(undefined);
    const api = vi.fn(() => ({ post }));
    expect(await sendItRequestNotification({ api } as never, ['a@example.org', 'b@example.org'], fields, '12')).toBe(true);
    expect(api).toHaveBeenCalledWith('/me/sendMail');
    const message = post.mock.calls[0][0].message;
    expect(message.toRecipients).toEqual([
      { emailAddress: { address: 'a@example.org' } },
      { emailAddress: { address: 'b@example.org' } },
    ]);
    expect(message.importance).toBe('high');
  });
});
