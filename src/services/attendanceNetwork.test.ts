import { afterEach, describe, expect, it, vi } from 'vitest';
import { getApprovedOfficeIps, OFFICE_NETWORK_TIMEOUT_MS, verifyOfficeNetwork } from './attendanceNetwork';

const defaultOfficeIp = '124.240.199.154';
const secondOfficeIp = '198.51.100.8';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('attendance office network verification', () => {
  it('defaults to the original office IP and supports an explicit list of approved IPs', () => {
    expect(getApprovedOfficeIps(undefined)).toEqual([defaultOfficeIp]);
    expect(getApprovedOfficeIps(` ${secondOfficeIp}, ${secondOfficeIp} `)).toEqual([secondOfficeIp]);
  });

  it.each(['', `${defaultOfficeIp},`, '124.240.199.999', '124.240.199.154/24'])('blocks malformed configuration (%s) before doing a lookup', async (value) => {
    const lookup = vi.fn();
    vi.stubGlobal('fetch', lookup);

    const result = await verifyOfficeNetwork(getApprovedOfficeIps(value), new AbortController());

    expect(result.status).toBe('misconfigured');
    expect(lookup).not.toHaveBeenCalled();
  });

  it.each([
    [defaultOfficeIp, 'verified'],
    [secondOfficeIp, 'verified'],
    ['203.0.113.9', 'unapproved'],
  ])('returns the address and the matching status for %s', async (ip, status) => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({ ip }))));

    const result = await verifyOfficeNetwork([defaultOfficeIp, secondOfficeIp], new AbortController());

    expect(result).toEqual({ status, detectedIp: ip });
  });

  it('does not accept the old default when the configured list replaces it', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({ ip: defaultOfficeIp }))));

    const result = await verifyOfficeNetwork(getApprovedOfficeIps(secondOfficeIp), new AbortController());

    expect(result.status).toBe('unapproved');
  });

  it('distinguishes a failed or invalid lookup from a detected unapproved address', async () => {
    const lookup = vi.fn()
      .mockRejectedValueOnce(new TypeError('Failed to fetch'))
      .mockResolvedValueOnce(new Response(null, { status: 503 }))
      .mockResolvedValueOnce(new Response('{"ip":"unexpected"}'));
    vi.stubGlobal('fetch', lookup);

    for (const message of ['failed', 'HTTP 503', 'did not return a valid IPv4 address']) {
      const result = await verifyOfficeNetwork([defaultOfficeIp], new AbortController());
      expect(result).toEqual({ status: 'unavailable', message: expect.stringContaining(message) });
    }
  });

  it('aborts a stalled lookup and returns a retryable error after the timeout', async () => {
    vi.useFakeTimers();
    const request = new AbortController();
    vi.stubGlobal('fetch', vi.fn((_url, { signal }: RequestInit) => new Promise((_resolve, reject) => {
      signal?.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')), { once: true });
    })));

    const check = verifyOfficeNetwork([defaultOfficeIp], request);
    await vi.advanceTimersByTimeAsync(OFFICE_NETWORK_TIMEOUT_MS);

    expect(request.signal.aborted).toBe(true);
    await expect(check).resolves.toEqual({ status: 'unavailable', message: expect.stringContaining('timed out') });
  });
});
