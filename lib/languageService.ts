import AsyncStorage from '@react-native-async-storage/async-storage';

const LANGUAGE_PREFERENCE_KEY = '@AdaptixAI/preferredLanguage';

export type SupportedLanguage = {
  code: string;
  label: string;
  bestEffort?: boolean;
};

export const GEMINI_SUPPORTED_LANGUAGES: SupportedLanguage[] = [
  { code: 'ar', label: 'Arabic' },
  { code: 'bn', label: 'Bengali' },
  { code: 'bg', label: 'Bulgarian' },
  { code: 'zh', label: 'Chinese' },
  { code: 'hr', label: 'Croatian' },
  { code: 'cs', label: 'Czech' },
  { code: 'da', label: 'Danish' },
  { code: 'nl', label: 'Dutch' },
  { code: 'en', label: 'English' },
  { code: 'et', label: 'Estonian' },
  { code: 'fi', label: 'Finnish' },
  { code: 'fr', label: 'French' },
  { code: 'de', label: 'German' },
  { code: 'el', label: 'Greek' },
  { code: 'ha', label: 'Hausa', bestEffort: true },
  { code: 'iw', label: 'Hebrew' },
  { code: 'hi', label: 'Hindi' },
  { code: 'hu', label: 'Hungarian' },
  { code: 'id', label: 'Indonesian' },
  { code: 'it', label: 'Italian' },
  { code: 'ja', label: 'Japanese' },
  { code: 'ko', label: 'Korean' },
  { code: 'lv', label: 'Latvian' },
  { code: 'lt', label: 'Lithuanian' },
  { code: 'no', label: 'Norwegian' },
  { code: 'pl', label: 'Polish' },
  { code: 'pt', label: 'Portuguese' },
  { code: 'ro', label: 'Romanian' },
  { code: 'ru', label: 'Russian' },
  { code: 'sr', label: 'Serbian' },
  { code: 'sk', label: 'Slovak' },
  { code: 'sl', label: 'Slovenian' },
  { code: 'es', label: 'Spanish' },
  { code: 'sw', label: 'Swahili' },
  { code: 'sv', label: 'Swedish' },
  { code: 'th', label: 'Thai' },
  { code: 'tr', label: 'Turkish' },
  { code: 'uk', label: 'Ukrainian' },
  { code: 'vi', label: 'Vietnamese' },
];

export const DEFAULT_LANGUAGE = GEMINI_SUPPORTED_LANGUAGES.find((language) => language.code === 'en')!;
export const GEMINI_LANGUAGE_LABELS = GEMINI_SUPPORTED_LANGUAGES.map((language) => language.label);

export function getLanguageByLabel(label: string) {
  return GEMINI_SUPPORTED_LANGUAGES.find((language) => language.label === label) ?? DEFAULT_LANGUAGE;
}

export function getLanguageByCode(code?: string | null) {
  return GEMINI_SUPPORTED_LANGUAGES.find((language) => language.code === code) ?? DEFAULT_LANGUAGE;
}

export async function getPreferredLanguage() {
  try {
    const stored = await AsyncStorage.getItem(LANGUAGE_PREFERENCE_KEY);
    return getLanguageByCode(stored);
  } catch {
    return DEFAULT_LANGUAGE;
  }
}

export async function setPreferredLanguage(language: SupportedLanguage) {
  await AsyncStorage.setItem(LANGUAGE_PREFERENCE_KEY, language.code);
}
