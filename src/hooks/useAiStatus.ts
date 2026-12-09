import { useCallback } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useMsal } from '@azure/msal-react';
import { USE_AI_GATEWAY } from '@/config/aiConnection';
import { useGeminiApiKey } from '@/hooks/useGeminiApiKey';
import { fetchAiGatewayStatus, type AiGatewayStatus } from '@/services/aiGatewayClient';
import { getAiGatewayToken } from '@/services/aiGatewayAuth';
import { AI_NOT_SET_UP_MESSAGE } from '@/services/aiClient';

/**
 * Whether AI can be used, for every AI feature.
 *
 * - Gateway on: asks /api/ai whether it is set up. No key is read in the browser.
 * - Gateway off: reads the Gemini key from SharePoint, as before (useGeminiApiKey).
 *
 * Features pass `apiKey` straight to requestAiContent and never look inside it.
 */
export interface AiStatus {
  mode: 'gateway' | 'direct';
  /** Gateway off only: the key requestAiContent needs. Always null when the gateway is on. */
  apiKey: string | null;
  /** True once the check has finished, successfully or not. */
  isReady: boolean;
  /** True when AI requests can be sent. */
  isConfigured: boolean;
  /** Plain-language reason to show when isConfigured is false. */
  notReadyMessage: string;
  /** Check again, e.g. after a request was refused. */
  refresh: () => Promise<void>;
}

export const AI_GATEWAY_STATUS_QUERY_KEY = ['ai-gateway-status'] as const;

export const useAiStatus = (): AiStatus => {
  const { inProgress } = useMsal();
  const queryClient = useQueryClient();
  const direct = useGeminiApiKey({ enabled: !USE_AI_GATEWAY });

  const gateway = useQuery<AiGatewayStatus>({
    queryKey: AI_GATEWAY_STATUS_QUERY_KEY,
    enabled: USE_AI_GATEWAY && inProgress === 'none',
    staleTime: 5 * 60 * 1000,
    gcTime: 60 * 60 * 1000,
    retry: 1,
    meta: { persist: false },
    queryFn: ({ signal }) => fetchAiGatewayStatus({ getToken: getAiGatewayToken }, signal),
  });

  const refreshGateway = useCallback(async () => {
    await queryClient.invalidateQueries({ queryKey: AI_GATEWAY_STATUS_QUERY_KEY });
  }, [queryClient]);

  if (!USE_AI_GATEWAY) {
    return {
      mode: 'direct',
      apiKey: direct.apiKey,
      isReady: direct.isReady,
      isConfigured: direct.isConfigured,
      notReadyMessage: AI_NOT_SET_UP_MESSAGE,
      refresh: direct.refresh,
    };
  }

  const state = gateway.data?.state;
  return {
    mode: 'gateway',
    apiKey: null,
    isReady: gateway.isFetched || gateway.isError,
    // When Microsoft wants the person to confirm access, the first request shows the popup.
    isConfigured: state === 'ready' || state === 'needs-consent',
    notReadyMessage:
      gateway.data?.message ||
      (gateway.isError ? 'The secure AI service could not be checked. Reload the page and try again.' : AI_NOT_SET_UP_MESSAGE),
    refresh: refreshGateway,
  };
};
