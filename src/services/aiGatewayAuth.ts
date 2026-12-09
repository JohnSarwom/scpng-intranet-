/**
 * Gets the Microsoft access token the AI gateway checks (scope AI.Access).
 *
 * Silent first. When Entra needs the person to consent or sign in again, a popup is
 * shown only for requests the person started (interactive), never for background
 * status checks, which browsers would block anyway.
 */

import { InteractionRequiredAuthError, type IPublicClientApplication } from '@azure/msal-browser';
import { AI_GATEWAY_SCOPE } from '@/config/aiConnection';

export type AiTokenGetter = (options: { interactive: boolean }) => Promise<string>;

export class AiSignInError extends Error {
  /** True when Entra needs the person to act (consent or sign in) before a token can be issued. */
  readonly needsInteraction: boolean;
  constructor(message: string, needsInteraction = false) {
    super(message);
    this.name = 'AiSignInError';
    this.needsInteraction = needsInteraction;
  }
}

// MsalProvider puts the initialised instance on window, as other services here rely on.
const getMsal = (): IPublicClientApplication | null =>
  typeof window === 'undefined'
    ? null
    : ((window as unknown as { msalInstance?: IPublicClientApplication }).msalInstance ?? null);

export const getAiGatewayToken: AiTokenGetter = async ({ interactive }) => {
  if (!AI_GATEWAY_SCOPE) throw new AiSignInError('The secure AI service is not set up in this build.');
  const msal = getMsal();
  const account = msal?.getActiveAccount() ?? msal?.getAllAccounts()[0];
  if (!msal || !account) throw new AiSignInError('Sign in to the intranet to use AI.');

  const scopes = [AI_GATEWAY_SCOPE];
  try {
    return (await msal.acquireTokenSilent({ scopes, account })).accessToken;
  } catch (error) {
    // Entra does not know the scope (AADSTS500011 / 70011): the app registration has not been set up for the gateway.
    const code = (error as { errorCode?: unknown } | null)?.errorCode;
    if (code === 'invalid_resource' || code === 'invalid_scope') {
      throw new AiSignInError('The secure AI service is not set up in Microsoft Entra yet. Ask the IT Unit.');
    }
    if (!(error instanceof InteractionRequiredAuthError)) {
      throw new AiSignInError('Your sign-in for AI could not be refreshed. Reload the page and try again.');
    }
    if (!interactive) {
      throw new AiSignInError('Microsoft needs you to confirm access to the AI service.', true);
    }
    try {
      return (await msal.acquireTokenPopup({ scopes, account })).accessToken;
    } catch {
      throw new AiSignInError(
        'AI needs you to confirm access in a Microsoft sign-in window. Allow pop-ups for the intranet and try again.',
        true,
      );
    }
  }
};
