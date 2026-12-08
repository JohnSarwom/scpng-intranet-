import { describe, expect, it } from 'vitest';
import { describeItRequestError } from './saveErrors';
import { ItRequestListNotReadyError } from './itRequestService';
import { ItRequestInputError } from './fields';

const graph = (statusCode: number, message = 'error') => Object.assign(new Error(message), { statusCode });

describe('describeItRequestError', () => {
  it('says the list is not set up instead of a generic failure', () => {
    expect(describeItRequestError(new ItRequestListNotReadyError(), true)).toMatch(/isn't set up/);
  });

  it('treats 403 as a permission problem, not the connection', () => {
    const msg = describeItRequestError(graph(403, 'Access denied'), true);
    expect(msg).toMatch(/allowed/);
    expect(msg).not.toMatch(/connection/);
  });

  it('blames the connection only when there was no reply', () => {
    expect(describeItRequestError(graph(-1, 'Failed to fetch'), true)).toMatch(/connection/);
    expect(describeItRequestError(graph(500), false)).toMatch(/connection/);
  });

  it('spots an expired sign-in', () => {
    const err = Object.assign(new Error('interaction_required'), { name: 'InteractionRequiredAuthError' });
    expect(describeItRequestError(err, true)).toMatch(/sign-in has expired/);
  });

  it('passes input problems through unchanged', () => {
    expect(describeItRequestError(new ItRequestInputError('Choose a request type.'), true)).toBe('Choose a request type.');
  });

  it('includes the status for anything else', () => {
    expect(describeItRequestError(graph(400, 'Field not recognized'), true)).toMatch(/error 400/);
  });
});
