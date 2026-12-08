import { describe, expect, it, vi } from 'vitest';

vi.mock('@azure/msal-react', () => ({ useMsal: () => ({ inProgress: 'none' }) }));
vi.mock('@/hooks/useMicrosoftGraph', () => ({ useMicrosoftGraph: () => ({ getAppSetting: vi.fn() }) }));

import {
  DEFAULT_AI_TEXT_ASSIST_SETTINGS,
  parseAiTextAssistSettingValue,
  serializeAiTextAssistSettings,
} from './useAiTextAssistSettings';
import { GEMINI_CHAT_MODEL } from '@/config/geminiModels';

describe('AI text assist settings stored in SharePoint', () => {
  it('uses the defaults when the item is missing, empty or not JSON', () => {
    expect(parseAiTextAssistSettingValue(null)).toEqual(DEFAULT_AI_TEXT_ASSIST_SETTINGS);
    expect(parseAiTextAssistSettingValue('  ')).toEqual(DEFAULT_AI_TEXT_ASSIST_SETTINGS);
    expect(parseAiTextAssistSettingValue('not json')).toEqual(DEFAULT_AI_TEXT_ASSIST_SETTINGS);
  });

  it('reads what the admin screen writes', () => {
    const saved = serializeAiTextAssistSettings({ enabled: false, model: ` ${GEMINI_CHAT_MODEL} ` });
    expect(parseAiTextAssistSettingValue(saved)).toEqual({ enabled: false, model: GEMINI_CHAT_MODEL });
  });

  it('keeps the stored value short enough for a single-line SharePoint column', () => {
    expect(serializeAiTextAssistSettings({ enabled: true, model: GEMINI_CHAT_MODEL }).length).toBeLessThan(255);
  });

  it('falls back to the default for a missing field', () => {
    expect(parseAiTextAssistSettingValue('{"text_improver_enabled":false}')).toEqual({
      enabled: false,
      model: DEFAULT_AI_TEXT_ASSIST_SETTINGS.model,
    });
  });
});
