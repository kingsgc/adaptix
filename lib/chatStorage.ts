import AsyncStorage from '@react-native-async-storage/async-storage';
import { Character, StoredChat, StoredMessage } from './types';
import { derivePreview, deriveSearchText, deriveTitle } from './chatUtils';

const CHAT_HISTORY_KEY = '@AdaptixAI/chatHistory';

let memoryHistory: StoredChat[] = [];

async function withFallback<T>(fn: () => Promise<T>, fallback: T): Promise<T> {
  try {
    return await fn();
  } catch (error) {
    console.warn('Chat history fallback triggered:', error);
    return fallback;
  }
}

export async function getHistory(): Promise<StoredChat[]> {
  return withFallback(async () => {
    const raw = await AsyncStorage.getItem(CHAT_HISTORY_KEY);
    if (!raw) {
      memoryHistory = [];
      return memoryHistory;
    }
    const parsed = JSON.parse(raw) as StoredChat[];
    memoryHistory = parsed;
    return parsed;
  }, memoryHistory);
}

export async function setHistory(next: StoredChat[]): Promise<void> {
  memoryHistory = next;
  await withFallback(async () => {
    await AsyncStorage.setItem(CHAT_HISTORY_KEY, JSON.stringify(next));
  }, undefined as unknown as void);
}

export async function saveChat(messages: StoredMessage[], character?: Character): Promise<StoredChat | null> {
  if (!messages.length) return null;
  const now = Date.now();
  const safeMessages = messages.map(m => ({ ...m }));
  const chat: StoredChat = {
    id: String(now),
    title: deriveTitle(safeMessages),
    preview: derivePreview(safeMessages),
    timestamp: now,
    messages: safeMessages,
    character,
    pinned: false,
    lastOpened: now,
    searchText: deriveSearchText(safeMessages, character),
  };
  await upsertChat(chat);
  return chat;
}

export async function upsertChat(chat: Partial<StoredChat> & { id: string }): Promise<void> {
  const history = await getHistory();
  const idx = history.findIndex(c => c.id === chat.id);
  const base = idx >= 0 ? history[idx] : undefined;

  const merged: StoredChat = {
    ...base,
    ...chat,
    messages: chat.messages ?? base?.messages ?? [],
    title: chat.title ?? base?.title ?? deriveTitle(chat.messages ?? []),
    preview: chat.preview ?? base?.preview ?? derivePreview(chat.messages ?? []),
    timestamp: base?.timestamp ?? chat.timestamp ?? Date.now(),
    pinned: chat.pinned ?? base?.pinned ?? false,
    lastOpened: chat.lastOpened ?? Date.now(),
    searchText: chat.searchText ?? base?.searchText ?? deriveSearchText(chat.messages ?? base?.messages ?? [], chat.character ?? base?.character),
  };

  const withoutCurrent = idx >= 0 ? [...history.slice(0, idx), ...history.slice(idx + 1)] : history;
  const next = [merged, ...withoutCurrent];
  await setHistory(next);
}

export async function deleteChat(id: string): Promise<void> {
  const history = await getHistory();
  const next = history.filter(c => c.id !== id);
  await setHistory(next);
}

export async function getChatById(id: string): Promise<StoredChat | null> {
  const history = await getHistory();
  return history.find(c => c.id === id) ?? null;
}
