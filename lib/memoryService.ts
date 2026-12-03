import { supabase } from './supabase';

export interface UserMemory {
  id: string;
  user_id: string;
  character_app_id: string | null;
  content: string;
  category: string;
  intensity: number;
  created_at: string;
}

type MemoryScope = {
  characterId?: string | null;
  includeAllCharacters?: boolean;
};

export async function getUserMemories(userId: string, scope: MemoryScope = {}): Promise<UserMemory[]> {
  let query = supabase
    .from('user_memories')
    .select('*')
    .eq('user_id', userId)
    .order('created_at', { ascending: false });

  if (!scope.includeAllCharacters) {
    query = query.eq('character_app_id', scope.characterId ?? null);
  }

  const { data, error } = await query;

  if (error) {
    if (error.code === 'PGRST205') {
      console.warn('[MemoryService] user_memories table not found. Memory feature is inactive.');
    } else if (error.message?.includes('character_app_id')) {
      console.warn('[MemoryService] character_app_id column not found. Falling back to legacy global memories.');
      const { data: legacyData, error: legacyError } = await supabase
        .from('user_memories')
        .select('*')
        .eq('user_id', userId)
        .order('created_at', { ascending: false });

      if (legacyError) {
        console.error('Error fetching legacy user memories:', legacyError);
        return [];
      }

      return legacyData || [];
    } else {
      console.error('Error fetching user memories:', error);
    }
    return [];
  }

  return data || [];
}

export async function saveUserMemory(
  userId: string,
  fact: { content: string; category?: string; intensity?: number; characterId?: string | null }
) {
  const { data, error } = await supabase
    .from('user_memories')
    .insert([
      {
        user_id: userId,
        character_app_id: fact.characterId ?? null,
        content: fact.content,
        category: fact.category || 'General',
        intensity: fact.intensity || 5,
      },
    ])
    .select()
    .single();

  if (error) {
    if (error.code === 'PGRST205') {
      console.warn('[MemoryService] user_memories table not found. Cannot save memory.');
      return null;
    }
    if (error.message?.includes('character_app_id')) {
      console.warn('[MemoryService] character_app_id column not found. Saving memory without character scope.');
      const { data: legacyData, error: legacyError } = await supabase
        .from('user_memories')
        .insert([
          {
            user_id: userId,
            content: fact.content,
            category: fact.category || 'General',
            intensity: fact.intensity || 5,
          },
        ])
        .select()
        .single();

      if (legacyError) {
        console.error('Error saving legacy user memory:', legacyError);
        throw legacyError;
      }

      return legacyData;
    }
    console.error('Error saving user memory:', error);
    throw error;
  }

  return data;
}

export async function deleteUserMemory(memoryId: string) {
  const { error } = await supabase.from('user_memories').delete().eq('id', memoryId);
  if (error) {
    if (error.code === 'PGRST205') return;
    console.error('Error deleting user memory:', error);
    throw error;
  }
}

/**
 * Parses assistant responses for [SAVE_MEMORY: content] tags and saves them.
 */
export async function extractAndSaveMemories(
  userId: string,
  text: string,
  scope: { characterId?: string | null } = {},
) {
  const memoryRegex = /\[SAVE_MEMORY:\s*([^\]]+)\]/g;
  let match;
  const memoriesToSave = [];

  while ((match = memoryRegex.exec(text)) !== null) {
    const content = match[1].trim();
    if (content) {
      memoriesToSave.push(content);
    }
  }

  for (const content of memoriesToSave) {
    try {
      await saveUserMemory(userId, {
        content,
        characterId: scope.characterId ?? null,
      });
      console.log(`[MemoryService] Saved new fact: ${content}`);
    } catch (e) {
      console.error('Failed to save individual memory:', e);
    }
  }

  return memoriesToSave.length;
}
