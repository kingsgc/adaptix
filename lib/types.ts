import { Ionicons } from '@expo/vector-icons';

export type ChatMessage = {
  id: string;
  role: 'user' | 'assistant' | 'character' | 'system';
  content: string;
  createdAt: number;
  characterId?: string;
  attachments?: MessageAttachment[];
  deliveryStatus?: 'pending' | 'sending' | 'sent' | 'failed';
  errorMessage?: string;
};

export type ImageAttachment = {
  type: 'image';
  uri: string;
  mimeType?: string;
  fileName?: string;
  width?: number;
  height?: number;
  base64?: string;
  textContent?: string;
  extractionStatus?: 'ready' | 'processing' | 'unavailable' | 'failed';
};

export type FileAttachment = {
  type: 'file';
  uri: string;
  mimeType?: string;
  fileName: string;
  size?: number;
  textContent?: string;
  extractionStatus?: 'ready' | 'processing' | 'unavailable' | 'failed';
};

export type MessageAttachment = ImageAttachment | FileAttachment;

export type CharacterEducationStats = {
  messageCount: number;
  sessionCount: number;
  streakCount: number;
  lastLeveledAt?: number;
};

export type CharacterProgress = {
  level: number;
  experiencePoints: number;
  educationStats: CharacterEducationStats;
  experienceToNextLevel: number;
  progressRatio: number;
};

export type CharacterProgressUpdate = {
  character: Character | null;
  leveledUp: boolean;
  shouldCompressMemory: boolean;
};

export type Character = {
  id: string;
  name: string;
  description: string;
  role: string;
  educationLevel: string;
  experience: string;
  tone: string;
  category: string;
  color: string;
  icon: keyof typeof Ionicons.glyphMap;
  mode?: 'Coach' | 'Reflect';
  favorite?: boolean;
  starterPrompt?: string;
  examplePrompts?: string[];
  useCases?: string[];
  personalityStyle?: string;
  memory?: string;
  separateMemory?: string;
  voiceId?: string;
  characterLevel?: number;
  experiencePoints?: number;
  educationStats?: CharacterEducationStats;
  memoryVersion?: number;
  cachedContextName?: string;
  cachedContextModel?: string;
  cachedContextExpiresAt?: string;
  memoryCompactedAt?: string;
};

export type StoredMessage = Omit<ChatMessage, 'characterId'>;

export type StoredChat = {
  id: string;
  title: string;
  preview: string;
  timestamp: number;
  messages: StoredMessage[];
  character?: Character;
  pinned?: boolean;
  lastOpened?: number;
  searchText?: string;
};
