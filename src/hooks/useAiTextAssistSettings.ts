import { useQuery } from '@tanstack/react-query';
import { useMsal } from '@azure/msal-react';
import { useMicrosoftGraph } from '@/hooks/useMicrosoftGraph';
import { DEFAULT_IMPROVE_MODEL } from '@/services/aiTextService';
import { GEMINI_CHAT_MODEL, GEMINI_LITE_MODEL, GEMINI_MODEL_REPLACEMENTS } from '@/config/geminiModels';

/**
 * Org-wide settings for the "Improve with AI" button.
 *
 * Stored in the SharePoint list `InternalAppSettings` on the intranet site,
 * next to the Gemini key: item titled "AITextAssistSettings", column "Value",
 * holding JSON such as
 *
 *   {"text_improver_enabled":true,"text_improver_model":"gemini-3.5-flash-lite"}
 *
 * Admins change it from Admin > API Management. If the item is missing or
 * unreadable, the button uses the defaults (on, Flash-Lite).
 */
export const AI_TEXT_ASSIST_SETTINGS_QUERY_KEY = ['ai-text-assist-settings'] as const;
export const AI_TEXT_ASSIST_SETTING_NAME = 'AITextAssistSettings';

export const AI_TEXT_ASSIST_MODEL_OPTIONS = [
  { value: GEMINI_LITE_MODEL, label: 'Gemini 3.5 Flash-Lite (fastest, cheapest)' },
  { value: GEMINI_CHAT_MODEL, label: 'Gemini 3.8 Flash (same as the chat assistants)' },
] as const;

export interface AiTextAssistSettings {
  enabled: boolean;
  model: string;
}

export const DEFAULT_AI_TEXT_ASSIST_SETTINGS: AiTextAssistSettings = {
  enabled: true,
  model: DEFAULT_IMPROVE_MODEL,
};

/** Normalise a settings object ({ text_improver_enabled, text_improver_model }) into settings. */
export const parseAiTextAssistSettings = (prompts: unknown): AiTextAssistSettings => {
  const p = (prompts && typeof prompts === 'object' ? prompts : {}) as Record<string, unknown>;
  const enabled = typeof p.text_improver_enabled === 'boolean' ? p.text_improver_enabled : DEFAULT_AI_TEXT_ASSIST_SETTINGS.enabled;
  const stored =
    typeof p.text_improver_model === 'string' && p.text_improver_model.trim()
      ? p.text_improver_model.trim()
      : DEFAULT_AI_TEXT_ASSIST_SETTINGS.model;
  const model = GEMINI_MODEL_REPLACEMENTS[stored] ?? stored;
  return { enabled, model };
};

/** Reads the JSON kept in the SharePoint Value column. Anything unreadable gives the defaults. */
export const parseAiTextAssistSettingValue = (raw: string | null | undefined): AiTextAssistSettings => {
  if (!raw || !raw.trim()) return DEFAULT_AI_TEXT_ASSIST_SETTINGS;
  try {
    return parseAiTextAssistSettings(JSON.parse(raw));
  } catch {
    return DEFAULT_AI_TEXT_ASSIST_SETTINGS;
  }
};

/** The JSON written to the SharePoint Value column (a single line of text, under 255 characters). */
export const serializeAiTextAssistSettings = (settings: AiTextAssistSettings): string =>
  JSON.stringify({ text_improver_enabled: settings.enabled, text_improver_model: settings.model.trim() });

export const useAiTextAssistSettings = () => {
  const { inProgress } = useMsal();
  const { getAppSetting } = useMicrosoftGraph();

  const query = useQuery<AiTextAssistSettings>({
    queryKey: AI_TEXT_ASSIST_SETTINGS_QUERY_KEY,
    enabled: inProgress === 'none',
    staleTime: 5 * 60 * 1000,
    gcTime: 60 * 60 * 1000,
    retry: 1,
    queryFn: async () => {
      try {
        return parseAiTextAssistSettingValue(await getAppSetting(AI_TEXT_ASSIST_SETTING_NAME));
      } catch {
        return DEFAULT_AI_TEXT_ASSIST_SETTINGS;
      }
    },
  });

  return {
    settings: query.data ?? DEFAULT_AI_TEXT_ASSIST_SETTINGS,
    isLoading: query.isLoading,
  };
};
