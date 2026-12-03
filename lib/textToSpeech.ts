import Constants from 'expo-constants';
import { getVerifiedSession, supabasePublishableKey } from './supabase';

function getProjectUrl() {
  const configured =
    process.env.EXPO_PUBLIC_SUPABASE_URL ||
    (Constants.expoConfig?.extra?.supabaseUrl as string | undefined);

  if (!configured) {
    throw new Error('Missing EXPO_PUBLIC_SUPABASE_URL');
  }

  return configured.replace(/\/+$/, '');
}

function arrayBufferToBase64(buffer: ArrayBuffer) {
  const bytes = new Uint8Array(buffer);
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  let output = '';

  for (let index = 0; index < bytes.length; index += 3) {
    const a = bytes[index] ?? 0;
    const b = bytes[index + 1] ?? 0;
    const c = bytes[index + 2] ?? 0;
    const triplet = (a << 16) | (b << 8) | c;

    output += chars[(triplet >> 18) & 0x3f];
    output += chars[(triplet >> 12) & 0x3f];
    output += index + 1 < bytes.length ? chars[(triplet >> 6) & 0x3f] : '=';
    output += index + 2 < bytes.length ? chars[triplet & 0x3f] : '=';
  }

  return output;
}

export async function synthesizeSpeech(text: string, options?: { voiceId?: string; voiceName?: string }) {
  const session = await getVerifiedSession();
  if (!session?.access_token) {
    throw new Error('Not authenticated.');
  }

  const response = await fetch(`${getProjectUrl()}/functions/v1/text-to-speech`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${session.access_token}`,
      apikey: supabasePublishableKey || '',
    },
    body: JSON.stringify({
      text,
      voiceId: options?.voiceId?.trim() || undefined,
      voiceName: options?.voiceName?.trim() || undefined,
    }),
  });

  if (!response.ok) {
    const rawText = await response.text();
    let errorMessage = rawText || `TTS request failed with status ${response.status}.`;

    try {
      const payload = rawText ? JSON.parse(rawText) as { error?: string; message?: string } : null;
      errorMessage = payload?.error || payload?.message || errorMessage;
    } catch {
      // Keep raw text fallback.
    }

    throw new Error(errorMessage);
  }

  const audioBuffer = await response.arrayBuffer();
  const audioBase64 = arrayBufferToBase64(audioBuffer);

  return {
    uri: `data:audio/wav;base64,${audioBase64}`,
    truncated: response.headers.get('X-TTS-Text-Truncated') === 'true',
    remainingCharacters: Number(response.headers.get('X-TTS-Characters-Remaining') ?? '0'),
  };
}
