import { afterEach, describe, expect, it, vi } from 'vitest';
import { InteractionRequiredAuthError } from '@azure/msal-browser';

vi.mock('@/config/aiConnection', () => ({
  AI_GATEWAY_URL: '/api/ai',
  AI_GATEWAY_SCOPE: 'api://client/AI.Access',
  USE_AI_GATEWAY: true,
}));

import { AiSignInError, getAiGatewayToken } from './aiGatewayAuth';

const account = { homeAccountId: 'a', username: 'staff@example.org' };

const useMsal = (overrides: Record<string, unknown>) => {
  (globalThis as unknown as { window: unknown }).window = {
    msalInstance: {
      getActiveAccount: () => account,
      getAllAccounts: () => [account],
      acquireTokenSilent: vi.fn(async () => ({ accessToken: 'silent-token' })),
      acquireTokenPopup: vi.fn(async () => ({ accessToken: 'popup-token' })),
      ...overrides,
    },
  };
  return (globalThis as unknown as { window: { msalInstance: Record<string, ReturnType<typeof vi.fn>> } }).window.msalInstance;
};

afterEach(() => {
  delete (globalThis as unknown as { window?: unknown }).window;
});

describe('getAiGatewayToken', () => {
  it('asks Microsoft silently for the AI.Access scope', async () => {
    const msal = useMsal({});
    await expect(getAiGatewayToken({ interactive: true })).resolves.toBe('silent-token');
    expect(msal.acquireTokenSilent).toHaveBeenCalledWith({ scopes: ['api://client/AI.Access'], account });
    expect(msal.acquireTokenPopup).not.toHaveBeenCalled();
  });

  it('shows a popup only for a request the person started', async () => {
    const needsConsent = async () => {
      throw new InteractionRequiredAuthError('consent_required');
    };
    const background = useMsal({ acquireTokenSilent: vi.fn(needsConsent) });
    const refused = await getAiGatewayToken({ interactive: false }).catch(e => e);
    expect(refused).toBeInstanceOf(AiSignInError);
    expect(refused.needsInteraction).toBe(true);
    expect(background.acquireTokenPopup).not.toHaveBeenCalled();

    useMsal({ acquireTokenSilent: vi.fn(needsConsent) });
    await expect(getAiGatewayToken({ interactive: true })).resolves.toBe('popup-token');
  });

  it('says the Entra set-up is missing when Microsoft does not know the scope', async () => {
    useMsal({
      acquireTokenSilent: vi.fn(async () => {
        throw Object.assign(new Error('AADSTS500011'), { errorCode: 'invalid_resource' });
      }),
    });
    await expect(getAiGatewayToken({ interactive: true })).rejects.toThrow(/not set up in Microsoft Entra/);
  });

  it('asks the person to sign in when there is no account', async () => {
    useMsal({ getActiveAccount: () => null, getAllAccounts: () => [] });
    await expect(getAiGatewayToken({ interactive: true })).rejects.toThrow(/Sign in to the intranet/);
  });
});
