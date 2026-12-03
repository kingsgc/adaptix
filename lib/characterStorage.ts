import AsyncStorage from '@react-native-async-storage/async-storage';
import { supabase } from './supabase';
import {
  compactRemoteCharacterMemory,
  deleteRemoteCharacter,
  getRemoteCharacters,
  migrateLocalCharactersToSupabase,
  upsertRemoteCharacter,
} from './characterRepository';
import { Character } from './types';

const CHARACTER_STORAGE_KEY = '@AdaptixAI/characters';

let memoryCharacters: Character[] = [];

async function withFallback<T>(fn: () => Promise<T>, fallback: T): Promise<T> {
  try {
    return await fn();
  } catch (error) {
    console.warn('Character storage fallback triggered:', error);
    return fallback;
  }
}

export async function getCharacters(): Promise<Character[]> {
  const { data } = await supabase.auth.getUser();
  const userId = data.user?.id;
  if (userId) {
    await migrateLocalCharactersToSupabase(userId);
    return getRemoteCharacters(userId);
  }
  return withFallback(async () => {
    const raw = await AsyncStorage.getItem(CHARACTER_STORAGE_KEY);
    if (!raw) {
      memoryCharacters = [];
      return memoryCharacters;
    }
    const parsed = JSON.parse(raw) as Character[];
    memoryCharacters = parsed;
    return parsed;
  }, memoryCharacters);
}

export async function saveCharacters(characters: Character[]): Promise<void> {
  memoryCharacters = characters;
  await withFallback(async () => {
    await AsyncStorage.setItem(CHARACTER_STORAGE_KEY, JSON.stringify(characters));
  }, undefined as unknown as void);
}

export async function addCharacter(character: Character): Promise<void> {
  const { data } = await supabase.auth.getUser();
  const userId = data.user?.id;
  if (userId) {
    await upsertRemoteCharacter(userId, character);
    return;
  }
  const characters = await getCharacters();
  const existingIndex = characters.findIndex(c => c.id === character.id);

  let next;
  if (existingIndex >= 0) {
    // Update existing
    next = [...characters];
    next[existingIndex] = character;
  } else {
    // Add new
    next = [character, ...characters];
  }

  await saveCharacters(next);
}

export async function deleteCharacter(id: string): Promise<void> {
  const { data } = await supabase.auth.getUser();
  const userId = data.user?.id;
  if (userId) {
    await deleteRemoteCharacter(userId, id);
    return;
  }
  const characters = await getCharacters();
  const next = characters.filter(c => c.id !== id);
  await saveCharacters(next);
}

export async function compactCharacterMemory(characterId: string): Promise<Character | null> {
  const { data } = await supabase.auth.getUser();
  const userId = data.user?.id;
  if (!userId) {
    return null;
  }

  return compactRemoteCharacterMemory(userId, characterId);
}
