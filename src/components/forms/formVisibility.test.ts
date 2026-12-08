import { describe, expect, it } from 'vitest';
import { getCompletionPercent, getVisibleSections, isConditionMet } from './formVisibility';
import { itRequestTemplate } from '@/config/formTemplates';

const sectionIds = (values: Record<string, unknown>) =>
  getVisibleSections(itRequestTemplate.sections, values).map(s => s.id);

describe('IT request form visibility', () => {
  it('shows only the section for the chosen request type', () => {
    expect(sectionIds({})).toEqual(['request_info', 'request_details']);
    expect(sectionIds({ requestAccessType: 'equipment' })).toEqual(['request_info', 'equipment_request', 'request_details']);
    expect(sectionIds({ requestAccessType: 'access' })).toEqual(['request_info', 'access_request', 'request_details']);
    expect(sectionIds({ requestAccessType: 'other' })).toEqual(['request_info', 'request_details']);
  });

  it('reaches 100% once every visible required question is answered', () => {
    const access = { priority: 'medium', requestAccessType: 'access', access: ['email_password_reset'], details: 'Locked out' };
    expect(getCompletionPercent(itRequestTemplate.sections, access)).toBe(100);
    expect(getCompletionPercent(itRequestTemplate.sections, { ...access, access: [] })).toBe(75);
    expect(getCompletionPercent(itRequestTemplate.sections, { ...access, access: ['other'] })).toBe(80);
  });
});

describe('isConditionMet', () => {
  it('handles each operator', () => {
    expect(isConditionMet(undefined, {})).toBe(true);
    expect(isConditionMet({ field: 'a', operator: 'notEquals', value: 'x' }, { a: 'y' })).toBe(true);
    expect(isConditionMet({ field: 'a', operator: 'contains', value: 'x' }, { a: ['x'] })).toBe(true);
    expect(isConditionMet({ field: 'a', operator: 'isEmpty' }, { a: [] })).toBe(true);
    expect(isConditionMet({ field: 'a', operator: 'isNotEmpty' }, { a: 'z' })).toBe(true);
  });
});
