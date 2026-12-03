import { Character } from './types';

export type VoicePreset = {
  id: string;
  label: string;
  description: string;
  voiceId?: string;
};

export const DEFAULT_VOICE_PRESET_ID = 'project_default';
export const CUSTOM_VOICE_PRESET_ID = 'custom';

export const VOICE_PRESETS: VoicePreset[] = [
  {
    id: DEFAULT_VOICE_PRESET_ID,
    label: 'Project Default',
    description: 'Uses the default Gemini voice configured on the server.',
  },
  {
    id: 'warm_friendly',
    label: 'Warm Friendly',
    description: 'Soft and approachable for personal or supportive assistants.',
    voiceId: 'Achird',
  },
  {
    id: 'calm_grounded',
    label: 'Calm Grounded',
    description: 'Measured and steady for wellness, sleep, or reflective chats.',
    voiceId: 'Umbriel',
  },
  {
    id: 'confident_clear',
    label: 'Confident Clear',
    description: 'Balanced and direct for coaching and professional guidance.',
    voiceId: 'Kore',
  },
  {
    id: 'technical_precise',
    label: 'Technical Precise',
    description: 'Crisp delivery for coding, research, and analytical roles.',
    voiceId: 'Iapetus',
  },
  {
    id: 'bright_energetic',
    label: 'Bright Energetic',
    description: 'Livelier pacing for motivational or creator-focused assistants.',
    voiceId: 'Puck',
  },
  {
    id: 'deep_authoritative',
    label: 'Deep Authoritative',
    description: 'Heavier presence for mentorship or strategic guidance.',
    voiceId: 'Orus',
  },
  {
    id: CUSTOM_VOICE_PRESET_ID,
    label: 'Custom Voice Name',
    description: 'Paste a Gemini prebuilt voice name manually.',
  },
];

export const VOICE_PRESET_LABELS = VOICE_PRESETS.map((preset) => preset.label);

export function getVoicePresetById(id?: string | null) {
  return VOICE_PRESETS.find((preset) => preset.id === id);
}

export function getVoicePresetByLabel(label: string) {
  return VOICE_PRESETS.find((preset) => preset.label === label);
}

export function getVoicePresetByVoiceId(voiceId?: string | null) {
  const trimmed = voiceId?.trim();
  if (!trimmed) {
    return getVoicePresetById(DEFAULT_VOICE_PRESET_ID);
  }

  return VOICE_PRESETS.find((preset) => preset.voiceId === trimmed) ?? getVoicePresetById(CUSTOM_VOICE_PRESET_ID);
}

export function getVoicePresetLabelForVoiceId(voiceId?: string | null) {
  return getVoicePresetByVoiceId(voiceId)?.label ?? 'Project Default';
}

export function resolveVoiceIdFromPreset(label: string, customVoiceId?: string | null) {
  const preset = getVoicePresetByLabel(label);
  if (!preset || preset.id === DEFAULT_VOICE_PRESET_ID) {
    return undefined;
  }

  if (preset.id === CUSTOM_VOICE_PRESET_ID) {
    const trimmedCustomVoiceId = customVoiceId?.trim();
    return trimmedCustomVoiceId || undefined;
  }

  return preset.voiceId;
}

export function inferDefaultVoiceId(character: Pick<Character, 'category' | 'mode' | 'tone' | 'personalityStyle' | 'name'>) {
  const category = character.category.toLowerCase();
  const tone = `${character.tone} ${character.personalityStyle} ${character.name}`.toLowerCase();

  if (category === 'personal') {
    if (tone.includes('dad') || tone.includes('protective') || tone.includes('firm')) {
      return getVoicePresetById('deep_authoritative')?.voiceId;
    }
    return getVoicePresetById('warm_friendly')?.voiceId;
  }

  if (category === 'health') {
    return character.mode === 'Reflect'
      ? getVoicePresetById('calm_grounded')?.voiceId
      : getVoicePresetById('bright_energetic')?.voiceId;
  }

  if (category === 'knowledge') {
    return tone.includes('technical') || tone.includes('analytical') || tone.includes('programming')
      ? getVoicePresetById('technical_precise')?.voiceId
      : getVoicePresetById('confident_clear')?.voiceId;
  }

  if (category === 'professionals' || category === 'finance' || category === 'startups') {
    return tone.includes('strategic') || tone.includes('realistic')
      ? getVoicePresetById('deep_authoritative')?.voiceId
      : getVoicePresetById('confident_clear')?.voiceId;
  }

  if (category === 'marketing' || category === 'content & creators' || category === 'side hustle') {
    return getVoicePresetById('bright_energetic')?.voiceId;
  }

  if (category === 'productivity') {
    return tone.includes('calm')
      ? getVoicePresetById('calm_grounded')?.voiceId
      : getVoicePresetById('confident_clear')?.voiceId;
  }

  return undefined;
}
