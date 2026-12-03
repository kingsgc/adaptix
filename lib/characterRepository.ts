import AsyncStorage from '@react-native-async-storage/async-storage';
import { supabase } from './supabase';
import { Character, CharacterEducationStats } from './types';

const MIGRATION_KEY_PREFIX = '@AdaptixAI/charactersMigrated';
const LOCAL_CHARACTER_STORAGE_KEY = '@AdaptixAI/characters';

type CharacterRow = {
  app_id: string;
  name: string;
  description: string;
  role: string;
  education_level: string | null;
  experience: string | null;
  tone: string | null;
  category: string | null;
  color: string | null;
  icon: string | null;
  mode: Character['mode'] | null;
  favorite: boolean | null;
  starter_prompt: string | null;
  example_prompts: string[] | null;
  use_cases: string[] | null;
  personality_style: string | null;
  memory: string | null;
  separate_memory: string | null;
  voice_id: string | null;
  character_level: number | null;
  experience_points: number | null;
  education_stats: CharacterEducationStats | null;
  memory_version: number | null;
  cached_context_name: string | null;
  cached_context_model: string | null;
  cached_context_expires_at: string | null;
  memory_compacted_at: string | null;
};

const FULL_CHARACTER_SELECT = 'app_id, name, description, role, education_level, experience, tone, category, color, icon, mode, favorite, starter_prompt, example_prompts, use_cases, personality_style, memory, separate_memory, voice_id, character_level, experience_points, education_stats, memory_version, cached_context_name, cached_context_model, cached_context_expires_at, memory_compacted_at';
const LEGACY_CHARACTER_SELECT = 'app_id, name, description, role, education_level, experience, tone, category, color, icon, mode, favorite, starter_prompt, example_prompts, use_cases, personality_style, memory, voice_id';

function isMissingColumnError(error: { code?: string; message?: string } | null | undefined) {
  return error?.code === '42703' || /column .* does not exist/i.test(error?.message ?? '');
}

const mapCharacter = (row: CharacterRow): Character => ({
  id: row.app_id,
  name: row.name,
  description: row.description,
  role: row.role,
  educationLevel: row.education_level ?? '',
  experience: row.experience ?? '',
  tone: row.tone ?? '',
  category: row.category ?? 'Custom',
  color: row.color ?? '#4F46E5',
  icon: (row.icon ?? 'sparkles-outline') as Character['icon'],
  mode: row.mode ?? 'Coach',
  favorite: row.favorite ?? false,
  starterPrompt: row.starter_prompt ?? undefined,
  examplePrompts: row.example_prompts ?? undefined,
  useCases: row.use_cases ?? undefined,
  personalityStyle: row.personality_style ?? undefined,
  memory: row.memory ?? undefined,
  separateMemory: row.separate_memory ?? row.memory ?? undefined,
  voiceId: row.voice_id ?? undefined,
  characterLevel: row.character_level ?? 1,
  experiencePoints: row.experience_points ?? 0,
  educationStats: row.education_stats ?? {
    messageCount: 0,
    sessionCount: 0,
    streakCount: 0,
  },
  memoryVersion: row.memory_version ?? 0,
  cachedContextName: row.cached_context_name ?? undefined,
  cachedContextModel: row.cached_context_model ?? undefined,
  cachedContextExpiresAt: row.cached_context_expires_at ?? undefined,
  memoryCompactedAt: row.memory_compacted_at ?? undefined,
});

const toRow = (userId: string, character: Character) => ({
  user_id: userId,
  app_id: character.id,
  name: character.name,
  description: character.description,
  role: character.role,
  education_level: character.educationLevel,
  experience: character.experience,
  tone: character.tone,
  category: character.category,
  color: character.color,
  icon: character.icon,
  mode: character.mode ?? 'Coach',
  favorite: !!character.favorite,
  starter_prompt: character.starterPrompt ?? null,
  example_prompts: character.examplePrompts ?? [],
  use_cases: character.useCases ?? [],
  personality_style: character.personalityStyle ?? null,
  memory: character.memory ?? null,
  separate_memory: character.separateMemory ?? character.memory ?? null,
  voice_id: character.voiceId?.trim() || null,
  character_level: Math.max(1, character.characterLevel ?? 1),
  experience_points: Math.max(0, character.experiencePoints ?? 0),
  education_stats: character.educationStats ?? {
    messageCount: 0,
    sessionCount: 0,
    streakCount: 0,
  },
  memory_version: Math.max(0, character.memoryVersion ?? 0),
  cached_context_name: character.cachedContextName ?? null,
  cached_context_model: character.cachedContextModel ?? null,
  cached_context_expires_at: character.cachedContextExpiresAt ?? null,
  memory_compacted_at: character.memoryCompactedAt ?? null,
});

async function loadLocalCharacters(): Promise<Character[]> {
  try {
    const raw = await AsyncStorage.getItem(LOCAL_CHARACTER_STORAGE_KEY);
    return raw ? (JSON.parse(raw) as Character[]) : [];
  } catch (error) {
    console.warn('Character storage fallback triggered:', error);
    return [];
  }
}

function normalizeLegacyRow(row: Record<string, unknown>): CharacterRow {
  return {
    app_id: String(row.app_id ?? ''),
    name: String(row.name ?? ''),
    description: String(row.description ?? ''),
    role: String(row.role ?? ''),
    education_level: (row.education_level as string | null | undefined) ?? null,
    experience: (row.experience as string | null | undefined) ?? null,
    tone: (row.tone as string | null | undefined) ?? null,
    category: (row.category as string | null | undefined) ?? null,
    color: (row.color as string | null | undefined) ?? null,
    icon: (row.icon as string | null | undefined) ?? null,
    mode: (row.mode as Character['mode'] | null | undefined) ?? null,
    favorite: (row.favorite as boolean | null | undefined) ?? null,
    starter_prompt: (row.starter_prompt as string | null | undefined) ?? null,
    example_prompts: (row.example_prompts as string[] | null | undefined) ?? null,
    use_cases: (row.use_cases as string[] | null | undefined) ?? null,
    personality_style: (row.personality_style as string | null | undefined) ?? null,
    memory: (row.memory as string | null | undefined) ?? null,
    separate_memory: (row.memory as string | null | undefined) ?? null,
    voice_id: (row.voice_id as string | null | undefined) ?? null,
    character_level: 1,
    experience_points: 0,
    education_stats: null,
    memory_version: 0,
    cached_context_name: null,
    cached_context_model: null,
    cached_context_expires_at: null,
    memory_compacted_at: null,
  };
}

export async function getRemoteCharacters(userId: string): Promise<Character[]> {
  const { data, error } = await supabase
    .from('characters')
    .select(FULL_CHARACTER_SELECT)
    .eq('user_id', userId)
    .not('app_id', 'is', null);

  if (!error) {
    return ((data ?? []) as CharacterRow[]).map(mapCharacter);
  }

  if (!isMissingColumnError(error)) {
    throw error;
  }

  const legacy = await supabase
    .from('characters')
    .select(LEGACY_CHARACTER_SELECT)
    .eq('user_id', userId)
    .not('app_id', 'is', null);

  if (legacy.error) throw legacy.error;
  return ((legacy.data ?? []) as Record<string, unknown>[]).map((row) => mapCharacter(normalizeLegacyRow(row)));
}

export async function getRemoteCharacterById(userId: string, characterId: string): Promise<Character | null> {
  const { data, error } = await supabase
    .from('characters')
    .select(FULL_CHARACTER_SELECT)
    .eq('user_id', userId)
    .eq('app_id', characterId)
    .maybeSingle();

  if (!error) {
    return data ? mapCharacter(data as CharacterRow) : null;
  }

  if (!isMissingColumnError(error)) {
    throw error;
  }

  const legacy = await supabase
    .from('characters')
    .select(LEGACY_CHARACTER_SELECT)
    .eq('user_id', userId)
    .eq('app_id', characterId)
    .maybeSingle();

  if (legacy.error) throw legacy.error;
  return legacy.data ? mapCharacter(normalizeLegacyRow(legacy.data as Record<string, unknown>)) : null;
}

export async function upsertRemoteCharacter(userId: string, character: Character): Promise<void> {
  const { error } = await supabase
    .from('characters')
    .upsert(toRow(userId, character), { onConflict: 'user_id,app_id' });

  if (error) throw error;
}

export async function deleteRemoteCharacter(userId: string, characterId: string): Promise<void> {
  const { error } = await supabase
    .from('characters')
    .delete()
    .eq('user_id', userId)
    .eq('app_id', characterId);

  if (error) throw error;
}

export async function compactRemoteCharacterMemory(userId: string, characterId: string): Promise<Character | null> {
  const { data, error } = await supabase.functions.invoke('compress-character-memory', {
    body: {
      userId,
      characterId,
    },
  });

  if (error) {
    throw error;
  }

  const character = (data as { character?: CharacterRow | null } | null)?.character;
  return character ? mapCharacter(character) : null;
}

export async function migrateLocalCharactersToSupabase(userId: string): Promise<void> {
  const migrationKey = `${MIGRATION_KEY_PREFIX}:${userId}`;
  const migrated = await AsyncStorage.getItem(migrationKey);
  if (migrated === 'done') return;

  const { count, error: countError } = await supabase
    .from('characters')
    .select('id', { count: 'exact', head: true })
    .eq('user_id', userId);

  if (countError) throw countError;

  if ((count ?? 0) > 0) {
    await AsyncStorage.setItem(migrationKey, 'done');
    return;
  }

  const localCharacters = await loadLocalCharacters();
  if (localCharacters.length) {
    const rows = localCharacters.map((character) => toRow(userId, character));
    const { error } = await supabase.from('characters').insert(rows);
    if (error) throw error;
  }

  await AsyncStorage.setItem(migrationKey, 'done');
}
