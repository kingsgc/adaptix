import { getRemoteHistory } from '@/lib/chatRepository';
import {
  addCharacter as addStoredCharacter,
  compactCharacterMemory as compactStoredCharacterMemory,
  deleteCharacter as deleteStoredCharacter,
  getCharacters as getStoredCharacters,
} from '@/lib/characterStorage';
import { defaultCharacters } from '@/lib/defaultCharacters';
import { Character, CharacterEducationStats, CharacterProgress, CharacterProgressUpdate } from '@/lib/types';
import { createContext, ReactElement, ReactNode, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { useUser } from './AuthContext';

type CharacterContextType = {
  activeCharacter: Character | null;
  currentAssistant: Character | null;
  setActiveCharacter: (character: Character | null) => void;
  setCurrentAssistant: (character: Character | null) => void;
  availableAssistants: Character[];
  characters: Character[];
  recentAssistants: Character[];
  recentCharacters: Character[];
  characterLevel: Record<string, number>;
  experiencePoints: Record<string, number>;
  educationStats: Record<string, CharacterEducationStats>;
  refreshAssistants: () => Promise<void>;
  addCharacter: (character: Character) => Promise<void>;
  deleteCharacter: (id: string) => Promise<void>;
  toggleFavoriteCharacter: (id: string) => Promise<void>;
  recordCharacterSessionStart: (characterId: string) => Promise<void>;
  recordCharacterMessage: (characterId: string, messageDelta?: number) => Promise<CharacterProgressUpdate>;
  compactCharacterMemory: (characterId: string) => Promise<Character | null>;
  getCharacterProgress: (characterId: string) => CharacterProgress;
};

const CharacterContext = createContext<CharacterContextType | undefined>(undefined);

const XP_PER_MESSAGE = 8;
const BASE_LEVEL_THRESHOLD = 40;

function getDefaultStats(): CharacterEducationStats {
  return {
    messageCount: 0,
    sessionCount: 0,
    streakCount: 0,
  };
}

function mergeCharacters(remoteCharacters: Character[]) {
  const merged = [...defaultCharacters];
  remoteCharacters.forEach((character) => {
    const index = merged.findIndex((candidate) => candidate.id === character.id);
    if (index >= 0) {
      merged[index] = {
        ...merged[index],
        ...character,
      };
      return;
    }
    merged.push(character);
  });
  return merged;
}

function evolveCharacter(
  character: Character,
  updates: { sessionDelta?: number; messageDelta?: number },
): { character: Character; leveledUp: boolean; shouldCompressMemory: boolean } {
  const messageDelta = updates.messageDelta ?? 0;
  const sessionDelta = updates.sessionDelta ?? 0;
  const currentStats = character.educationStats ?? getDefaultStats();
  const nextStats: CharacterEducationStats = {
    ...currentStats,
    messageCount: currentStats.messageCount + messageDelta,
    sessionCount: currentStats.sessionCount + sessionDelta,
    streakCount: currentStats.streakCount + (sessionDelta > 0 ? 1 : 0),
  };

  let level = Math.max(1, character.characterLevel ?? 1);
  let experiencePoints = Math.max(0, character.experiencePoints ?? 0) + (messageDelta * XP_PER_MESSAGE);
  let leveledUp = false;

  while (experiencePoints >= level * BASE_LEVEL_THRESHOLD) {
    experiencePoints -= level * BASE_LEVEL_THRESHOLD;
    level += 1;
    leveledUp = true;
  }

  const shouldCompressMemory = messageDelta > 0 && nextStats.messageCount > 0 && nextStats.messageCount % 100 === 0;

  return {
    character: {
      ...character,
      characterLevel: level,
      experiencePoints,
      educationStats: {
        ...nextStats,
        lastLeveledAt: leveledUp ? Date.now() : nextStats.lastLeveledAt,
      },
    },
    leveledUp,
    shouldCompressMemory,
  };
}

function buildProgress(character: Character): CharacterProgress {
  const level = Math.max(1, character.characterLevel ?? 1);
  const xp = Math.max(0, character.experiencePoints ?? 0);
  const experienceToNextLevel = level * BASE_LEVEL_THRESHOLD;

  return {
    level,
    experiencePoints: xp,
    educationStats: character.educationStats ?? getDefaultStats(),
    experienceToNextLevel,
    progressRatio: Math.max(0, Math.min(1, xp / experienceToNextLevel)),
  };
}

function updateCharacterCollection(characters: Character[], nextCharacter: Character) {
  return characters.map((character) => (character.id === nextCharacter.id ? nextCharacter : character));
}

function upsertCharacterCollection(characters: Character[], nextCharacter: Character) {
  const exists = characters.some((character) => character.id === nextCharacter.id);
  return exists
    ? updateCharacterCollection(characters, nextCharacter)
    : [nextCharacter, ...characters];
}

export const CharacterProvider = ({ children }: { children: ReactNode }): ReactElement => {
  const { user } = useUser();
  const userId = user?.id ?? null;
  const [activeCharacter, setActiveCharacterState] = useState<Character | null>(null);
  const [characters, setCharacters] = useState<Character[]>(defaultCharacters);
  const [recentCharacters, setRecentCharacters] = useState<Character[]>([]);
  const isRefreshingRef = useRef(false);

  const refreshAssistants = useCallback(async () => {
    if (isRefreshingRef.current) {
      return;
    }

    isRefreshingRef.current = true;
    try {
      const storedCharacters = await getStoredCharacters();
      const mergedCharacters = mergeCharacters(storedCharacters);
      setCharacters(mergedCharacters);

      if (!userId) {
        setRecentCharacters([]);
        return;
      }

      const history = await getRemoteHistory(userId);
      const seen = new Set<string>();
      const recents = history
        .map((chat) => chat.character)
        .filter((character): character is Character => !!character)
        .filter((character) => {
          if (seen.has(character.id)) {
            return false;
          }
          seen.add(character.id);
          return true;
        })
        .slice(0, 5)
        .map((character) => mergedCharacters.find((candidate) => candidate.id === character.id) ?? character);

      setRecentCharacters(recents);
    } finally {
      isRefreshingRef.current = false;
    }
  }, [userId]);

  useEffect(() => {
    void refreshAssistants();
  }, [refreshAssistants]);

  useEffect(() => {
    if (userId) {
      return;
    }
    setRecentCharacters([]);
  }, [userId]);

  const setActiveCharacter = useCallback((character: Character | null) => {
    setActiveCharacterState(character);
    if (!character) {
      return;
    }

    setRecentCharacters((current) => {
      const deduped = [character, ...current.filter((candidate) => candidate.id !== character.id)];
      return deduped.slice(0, 5);
    });
  }, []);

  const addCharacter = useCallback(async (character: Character) => {
    await addStoredCharacter(character);
    await refreshAssistants();
    setActiveCharacterState((current) => (current?.id === character.id ? { ...current, ...character } : current));
  }, [refreshAssistants]);

  const deleteCharacter = useCallback(async (id: string) => {
    await deleteStoredCharacter(id);
    await refreshAssistants();
    setActiveCharacterState((current) => (current?.id === id ? null : current));
  }, [refreshAssistants]);

  const toggleFavoriteCharacter = useCallback(async (id: string) => {
    const target = characters.find((character) => character.id === id);
    if (!target) {
      return;
    }

    await addStoredCharacter({
      ...target,
      favorite: !target.favorite,
    });
    await refreshAssistants();
  }, [characters, refreshAssistants]);

  const persistProgressUpdate = useCallback(async (
    characterId: string,
    updates: { messageDelta?: number; sessionDelta?: number },
  ): Promise<CharacterProgressUpdate> => {
    const target = characters.find((character) => character.id === characterId);
    if (!target) {
      return {
        character: null,
        leveledUp: false,
        shouldCompressMemory: false,
      };
    }

    const progression = evolveCharacter(target, updates);
    const updatedCharacter = progression.character;
    await addStoredCharacter(updatedCharacter);

    setCharacters((current) => updateCharacterCollection(current, updatedCharacter));
    setRecentCharacters((current) => updateCharacterCollection(current, updatedCharacter));
    setActiveCharacterState((current) => (current?.id === characterId ? updatedCharacter : current));
    return progression;
  }, [characters]);

  const recordCharacterSessionStart = useCallback(async (characterId: string) => {
    await persistProgressUpdate(characterId, { sessionDelta: 1 });
  }, [persistProgressUpdate]);

  const recordCharacterMessage = useCallback(async (characterId: string, messageDelta: number = 1) => {
    return persistProgressUpdate(characterId, { messageDelta });
  }, [persistProgressUpdate]);

  const compactCharacterMemory = useCallback(async (characterId: string) => {
    const compactedCharacter = await compactStoredCharacterMemory(characterId);
    if (!compactedCharacter) {
      return null;
    }

    setCharacters((current) => upsertCharacterCollection(current, compactedCharacter));
    setRecentCharacters((current) => upsertCharacterCollection(current, compactedCharacter));
    setActiveCharacterState((current) => (current?.id === characterId ? compactedCharacter : current));
    return compactedCharacter;
  }, []);

  const characterLevel = useMemo(
    () => Object.fromEntries(characters.map((character) => [character.id, character.characterLevel ?? 1])),
    [characters],
  );
  const experiencePoints = useMemo(
    () => Object.fromEntries(characters.map((character) => [character.id, character.experiencePoints ?? 0])),
    [characters],
  );
  const educationStats = useMemo(
    () => Object.fromEntries(characters.map((character) => [character.id, character.educationStats ?? getDefaultStats()])),
    [characters],
  );

  const getCharacterProgress = useCallback((characterId: string): CharacterProgress => {
    const target = characters.find((character) => character.id === characterId);
    if (target) {
      return buildProgress(target);
    }

    const level = characterLevel[characterId] ?? 1;
    const xp = experiencePoints[characterId] ?? 0;
    const experienceToNextLevel = level * BASE_LEVEL_THRESHOLD;
    return {
      level,
      experiencePoints: xp,
      educationStats: educationStats[characterId] ?? getDefaultStats(),
      experienceToNextLevel,
      progressRatio: Math.max(0, Math.min(1, xp / experienceToNextLevel)),
    };
  }, [characterLevel, characters, educationStats, experiencePoints]);

  const value: CharacterContextType = {
    activeCharacter,
    currentAssistant: activeCharacter,
    setActiveCharacter,
    setCurrentAssistant: setActiveCharacter,
    availableAssistants: characters,
    characters,
    recentAssistants: recentCharacters,
    recentCharacters,
    characterLevel,
    experiencePoints,
    educationStats,
    refreshAssistants,
    addCharacter,
    deleteCharacter,
    toggleFavoriteCharacter,
    recordCharacterSessionStart,
    recordCharacterMessage,
    compactCharacterMemory,
    getCharacterProgress,
  };

  return (
    <CharacterContext.Provider value={value}>
      {children}
    </CharacterContext.Provider>
  );
};

export const useCharacter = (): CharacterContextType => {
  const context = useContext(CharacterContext);
  if (context === undefined) {
    throw new Error('useCharacter must be used within a CharacterProvider');
  }
  return context;
};
