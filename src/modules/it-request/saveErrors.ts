import { ItRequestInputError } from './fields';
import { ItRequestListNotReadyError } from './itRequestService';

const KEPT = 'Your answers are still on this page.';
const CALL_IT = 'If it is urgent, call or visit the IT Unit.';

/**
 * Turns a failed submit into a message staff can act on. Graph errors carry an
 * HTTP statusCode (-1 when the request never got a reply).
 */
export function describeItRequestError(
  err: unknown,
  online: boolean = typeof navigator === 'undefined' ? true : navigator.onLine,
): string {
  if (err instanceof ItRequestInputError) return err.message;
  if (err instanceof ItRequestListNotReadyError) {
    return `IT requests can't be received yet because the request list isn't set up. ${CALL_IT}`;
  }

  const e = (err ?? {}) as { statusCode?: number; name?: string; message?: string; code?: string; errorCode?: string };
  const status = typeof e.statusCode === 'number' ? e.statusCode : undefined;
  const text = `${e.name ?? ''} ${e.code ?? ''} ${e.errorCode ?? ''} ${e.message ?? ''}`;

  if (/InteractionRequired|interaction_required|login_required|consent_required|BrowserAuthError|No MSAL accounts/i.test(text) && status !== 403) {
    return `Your sign-in has expired. Refresh the page, sign in again, then press Submit. ${KEPT}`;
  }
  if (status === 401 || status === 403) {
    return `Your account isn't allowed to send IT requests yet. Please tell the IT Unit. ${KEPT}`;
  }
  if (status === 429 || status === 503 || status === 504) {
    return `SharePoint is busy right now. Please wait a minute and press Submit again. ${KEPT}`;
  }
  if (!online || status === -1 || status === 0 || /Failed to fetch|NetworkError|network|timeout/i.test(text)) {
    return `Your request couldn't reach SharePoint. Check your connection and press Submit again. ${KEPT}`;
  }
  return `SharePoint couldn't save your request${status ? ` (error ${status})` : ''}. Please try again. ${CALL_IT}`;
}
