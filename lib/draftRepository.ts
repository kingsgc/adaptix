import AsyncStorage from '@react-native-async-storage/async-storage';
import { supabase } from './supabase';

const LOCAL_DRAFT_STORAGE_KEY = '@AdaptixAI/chatDrafts';
const MIGRATION_KEY_PREFIX = '@AdaptixAI/draftsMigrated';

type DraftMap = Record<string, string>;

async function loadLocalDrafts(): Promise<DraftMap> {
  try {
    const raw = await AsyncStorage.getItem(LOCAL_DRAFT_STORAGE_KEY);
    return raw ? (JSON.parse(raw) as DraftMap) : {};
  } catch (error) {
    console.warn('Draft storage fallback triggered:', error);
    return {};
  }
}

export async function getRemoteDraft(userId: string, key: string): Promise<string> {
  const { data, error } = await supabase
    .from('chat_drafts')
    .select('content')
    .eq('user_id', userId)
    .eq('character_key', key)
    .maybeSingle();

  if (error) throw error;
  return data?.content ?? '';
}

export async function setRemoteDraft(userId: string, key: string, value: string): Promise<void> {
  const { error } = await supabase
    .from('chat_drafts')
    .upsert({
      user_id: userId,
      character_key: key,
      content: value,
      updated_at: new Date().toISOString(),
    }, { onConflict: 'user_id,character_key' });

  if (error) throw error;
}

export async function clearRemoteDraft(userId: string, key: string): Promise<void> {
  const { error } = await supabase
    .from('chat_drafts')
    .delete()
    .eq('user_id', userId)
    .eq('character_key', key);

  if (error) throw error;
}

export async function migrateLocalDraftsToSupabase(userId: string): Promise<void> {
  const migrationKey = `${MIGRATION_KEY_PREFIX}:${userId}`;
  const migrated = await AsyncStorage.getItem(migrationKey);
  if (migrated === 'done') return;

  const { count, error: countError } = await supabase
    .from('chat_drafts')
    .select('id', { count: 'exact', head: true })
    .eq('user_id', userId);

  if (countError) throw countError;

  if ((count ?? 0) > 0) {
    await AsyncStorage.setItem(migrationKey, 'done');
    return;
  }

  const drafts = await loadLocalDrafts();
  const rows = Object.entries(drafts)
    .filter(([, content]) => content.trim().length > 0)
    .map(([character_key, content]) => ({
      user_id: userId,
      character_key,
      content,
      updated_at: new Date().toISOString(),
    }));

  if (rows.length) {
    const { error } = await supabase.from('chat_drafts').insert(rows);
    if (error) throw error;
  }

  await AsyncStorage.setItem(migrationKey, 'done');
}

