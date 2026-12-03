import AsyncStorage from '@react-native-async-storage/async-storage';
import { supabase } from './supabase';
import { clearRemoteDraft, getRemoteDraft, migrateLocalDraftsToSupabase, setRemoteDraft } from './draftRepository';

const DRAFT_STORAGE_KEY = '@AdaptixAI/chatDrafts';

type DraftMap = Record<string, string>;

let memoryDrafts: DraftMap = {};

async function loadDrafts(): Promise<DraftMap> {
  try {
    const raw = await AsyncStorage.getItem(DRAFT_STORAGE_KEY);
    memoryDrafts = raw ? (JSON.parse(raw) as DraftMap) : {};
    return memoryDrafts;
  } catch (error) {
    console.warn('Draft storage fallback triggered:', error);
    return memoryDrafts;
  }
}

async function saveDrafts(next: DraftMap): Promise<void> {
  memoryDrafts = next;
  try {
    await AsyncStorage.setItem(DRAFT_STORAGE_KEY, JSON.stringify(next));
  } catch (error) {
    console.warn('Failed to persist drafts:', error);
  }
}

export async function getDraft(key: string): Promise<string> {
  const { data } = await supabase.auth.getUser();
  const userId = data.user?.id;
  if (userId) {
    await migrateLocalDraftsToSupabase(userId);
    return getRemoteDraft(userId, key);
  }
  const drafts = await loadDrafts();
  return drafts[key] ?? '';
}

export async function setDraft(key: string, value: string): Promise<void> {
  const { data } = await supabase.auth.getUser();
  const userId = data.user?.id;
  if (userId) {
    await setRemoteDraft(userId, key, value);
    return;
  }
  const drafts = await loadDrafts();
  await saveDrafts({
    ...drafts,
    [key]: value,
  });
}

export async function clearDraft(key: string): Promise<void> {
  const { data } = await supabase.auth.getUser();
  const userId = data.user?.id;
  if (userId) {
    await clearRemoteDraft(userId, key);
    return;
  }
  const drafts = await loadDrafts();
  const next = { ...drafts };
  delete next[key];
  await saveDrafts(next);
}
