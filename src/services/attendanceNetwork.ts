const DEFAULT_OFFICE_IP = '124.240.199.154';
const IP_LOOKUP_URL = 'https://api.ipify.org?format=json';
export const OFFICE_NETWORK_TIMEOUT_MS = 8000;

export type OfficeNetworkResult =
  | { status: 'verified' | 'unapproved'; detectedIp: string }
  | { status: 'unavailable' | 'misconfigured'; message: string };

function isIPv4(value: unknown): value is string {
  if (typeof value !== 'string') return false;

  const octets = value.split('.');
  return octets.length === 4 && octets.every((octet) => /^(0|[1-9]\d{0,2})$/.test(octet) && Number(octet) <= 255);
}

export function getApprovedOfficeIps(configuredIps: string | undefined): string[] | null {
  const addresses = (configuredIps ?? DEFAULT_OFFICE_IP).split(',').map((address) => address.trim());
  return addresses.every(isIPv4) ? [...new Set(addresses)] : null;
}

export async function verifyOfficeNetwork(
  approvedIps: readonly string[] | null,
  request: AbortController,
): Promise<OfficeNetworkResult> {
  if (!approvedIps?.length) {
    return { status: 'misconfigured', message: 'The approved office IP addresses are misconfigured. Contact IT.' };
  }

  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    request.abort();
  }, OFFICE_NETWORK_TIMEOUT_MS);

  try {
    const response = await fetch(IP_LOOKUP_URL, { cache: 'no-store', signal: request.signal });
    if (!response.ok) {
      return { status: 'unavailable', message: `The IP lookup service returned an error (HTTP ${response.status}).` };
    }

    const data: { ip?: unknown } | null = await response.json();
    const detectedIp = data?.ip;
    if (!isIPv4(detectedIp)) {
      return { status: 'unavailable', message: 'The IP lookup service did not return a valid IPv4 address.' };
    }

    return { status: approvedIps.includes(detectedIp) ? 'verified' : 'unapproved', detectedIp };
  } catch {
    return {
      status: 'unavailable',
      message: timedOut ? 'The IP lookup timed out. Try Recheck Network.' : 'The IP lookup failed. Try Recheck Network.',
    };
  } finally {
    clearTimeout(timer);
  }
}
