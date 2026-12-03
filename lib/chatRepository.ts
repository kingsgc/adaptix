import AsyncStorage from '@react-native-async-storage/async-storage';
import { supabase } from './supabase';
import { derivePreview, deriveSearchText, deriveTitle } from './chatUtils';
import { getHistory as getLocalHistory } from './chatStorage';
import { Character, StoredChat, StoredMessage } from './types';

const MIGRATION_KEY_PREFIX = '@AdaptixAI/chatHistoryMigrated';

type ChatRow = {
  id: string;
  title: string;
  preview: string | null;
  created_at: string;
  updated_at: string;
  pinned: boolean | null;
  last_opened: string | null;
  search_text: string | null;
  character_snapshot: Character | null;
};

type MessageRow = {
  id: string;
  client_id: string | null;
  chat_id: string;
  role: StoredMessage['role'];
  content: string;
  attachments: StoredMessage['attachments'] | null;
  delivery_status: StoredMessage['deliveryStatus'] | null;
  error_message: string | null;
  sequence_index: number;
  created_at: string;
};

const toIso = (value: number | undefined) => new Date(value ?? Date.now()).toISOString();

const sanitizeMessages = (messages: StoredMessage[]) =>
  messages.map((message) => ({
    ...message,
    attachments: message.attachments?.map((attachment) => ({
      ...attachment,
      base64: undefined,
    })),
  }));

const mapStoredChat = (chat: ChatRow, messages: MessageRow[]): StoredChat => ({
  id: chat.id,
  title: chat.title,
  preview: chat.preview ?? '',
  timestamp: Date.parse(chat.created_at),
  lastOpened: chat.last_opened ? Date.parse(chat.last_opened) : Date.parse(chat.updated_at),
  pinned: chat.pinned ?? false,
  searchText: chat.search_text ?? '',
  character: chat.character_snapshot ?? undefined,
  messages: messages
    .sort((a, b) => a.sequence_index - b.sequence_index)
    .map((message) => ({
      id: message.client_id || message.id,
      role: message.role,
      content: message.content,
      attachments: message.attachments ?? undefined,
      deliveryStatus: message.delivery_status ?? 'sent',
      errorMessage: message.error_message ?? undefined,
      createdAt: Date.parse(message.created_at),
    })),
});

const fetchMessagesByChatIds = async (chatIds: string[]) => {
  if (!chatIds.length) return new Map<string, MessageRow[]>();

  const { data, error } = await supabase
    .from('messages')
    .select('id, client_id, chat_id, role, content, attachments, delivery_status, error_message, sequence_index, created_at')
    .in('chat_id', chatIds)
    .order('sequence_index', { ascending: true });

  if (error) {
    throw error;
  }

  const grouped = new Map<string, MessageRow[]>();
  for (const row of (data ?? []) as MessageRow[]) {
    const current = grouped.get(row.chat_id) ?? [];
    current.push(row);
    grouped.set(row.chat_id, current);
  }
  return grouped;
};

const upsertMessages = async (chatId: string, messages: StoredMessage[], userId: string) => {
  const safeMessages = sanitizeMessages(messages);

  if (!safeMessages.length) {
    // Nothing to write — remove any existing messages safely
    await supabase.from('messages').delete().eq('chat_id', chatId);
    return;
  }

  const rows = safeMessages.map((message, index) => ({
    chat_id: chatId,
    user_id: userId,
    client_id: message.id,
    role: message.role,
    content: message.content,
    attachments: message.attachments ?? null,
    delivery_status: message.deliveryStatus ?? 'sent',
    error_message: message.errorMessage ?? null,
    sequence_index: index,
    created_at: toIso(message.createdAt),
  }));

  // Upsert on (chat_id, sequence_index) so a failed request never leaves the
  // chat in a partially-deleted state. Requires a unique constraint on these
  // two columns in the database (or falls back gracefully on conflict).
  const { error: upsertError } = await supabase
    .from('messages')
    .upsert(rows, { onConflict: 'chat_id,sequence_index' });

  if (upsertError) {
    // Fallback: delete-then-insert only when upsert is unavailable
    const { error: deleteError } = await supabase.from('messages').delete().eq('chat_id', chatId);
    if (deleteError) throw deleteError;
    const { error: insertError } = await supabase.from('messages').insert(rows);
    if (insertError) throw insertError;
  }

  // Remove any stale rows beyond the current message count (e.g. after edits)
  await supabase
    .from('messages')
    .delete()
    .eq('chat_id', chatId)
    .gte('sequence_index', safeMessages.length);
};

export const getRemoteHistory = async (userId: string): Promise<StoredChat[]> => {
  const { data, error } = await supabase
    .from('chats')
    .select('id, title, preview, created_at, updated_at, pinned, last_opened, search_text, character_snapshot')
    .eq('user_id', userId)
    .order('pinned', { ascending: false })
    .order('last_opened', { ascending: false, nullsFirst: false })
    .order('updated_at', { ascending: false });

  if (error) {
    throw error;
  }

  const chats = (data ?? []) as ChatRow[];
  const messageMap = await fetchMessagesByChatIds(chats.map((chat) => chat.id));
  return chats.map((chat) => mapStoredChat(chat, messageMap.get(chat.id) ?? []));
};

export const getRemoteChatById = async (chatId: string): Promise<StoredChat | null> => {
  const { data, error } = await supabase
    .from('chats')
    .select('id, title, preview, created_at, updated_at, pinned, last_opened, search_text, character_snapshot')
    .eq('id', chatId)
    .maybeSingle();

  if (error) {
    throw error;
  }

  if (!data) {
    return null;
  }

  const messageMap = await fetchMessagesByChatIds([chatId]);
  return mapStoredChat(data as ChatRow, messageMap.get(chatId) ?? []);
};

export const saveRemoteChat = async (userId: string, messages: StoredMessage[], character?: Character) => {
  const safeMessages = sanitizeMessages(messages);
  if (!safeMessages.length) return null;

  const payload = {
    user_id: userId,
    title: deriveTitle(safeMessages),
    preview: derivePreview(safeMessages),
    pinned: false,
    last_opened: new Date().toISOString(),
    search_text: deriveSearchText(safeMessages, character),
    character_snapshot: character ?? null,
  };

  const { data, error } = await supabase
    .from('chats')
    .insert(payload)
    .select('id, title, preview, created_at, updated_at, pinned, last_opened, search_text, character_snapshot')
    .single();

  if (error) {
    throw error;
  }

  const chat = data as ChatRow;
  await upsertMessages(chat.id, safeMessages, userId);
  return mapStoredChat(chat, safeMessages.map((message, index) => ({
    id: chat.id,
    client_id: message.id,
    chat_id: chat.id,
    role: message.role,
    content: message.content,
    attachments: message.attachments ?? null,
    delivery_status: message.deliveryStatus ?? 'sent',
    error_message: message.errorMessage ?? null,
    sequence_index: index,
    created_at: toIso(message.createdAt),
  })));
};

export const upsertRemoteChat = async (
  userId: string,
  chat: Partial<StoredChat> & { id: string }
) => {
  const safeMessages = chat.messages ? sanitizeMessages(chat.messages) : undefined;

  const payload = {
    id: chat.id,
    user_id: userId,
    title: chat.title ?? deriveTitle(safeMessages ?? []),
    preview: chat.preview ?? derivePreview(safeMessages ?? []),
    pinned: chat.pinned ?? false,
    last_opened: toIso(chat.lastOpened),
    search_text: chat.searchText ?? deriveSearchText(safeMessages ?? [], chat.character),
    character_snapshot: chat.character ?? null,
  };

  const { data, error } = await supabase
    .from('chats')
    .upsert(payload, { onConflict: 'id' })
    .select('id, title, preview, created_at, updated_at, pinned, last_opened, search_text, character_snapshot')
    .single();

  if (error) {
    throw error;
  }

  if (safeMessages) {
    await upsertMessages(chat.id, safeMessages, userId);
  }

  return data as ChatRow;
};

export const deleteRemoteChat = async (chatId: string) => {
  const { error } = await supabase.from('chats').delete().eq('id', chatId);
  if (error) {
    throw error;
  }
};

/**
 * Lightweight helper that only updates the last_opened timestamp for a chat.
 * Avoids the expensive full message upsert that upsertRemoteChat performs.
 */
export const updateChatLastOpened = async (chatId: string, userId: string) => {
  const { error } = await supabase
    .from('chats')
    .update({ last_opened: new Date().toISOString() })
    .eq('id', chatId)
    .eq('user_id', userId);

  if (error) {
    // Non-fatal — log and continue so it doesn't break chat opening
    console.warn('Failed to update last_opened for chat:', chatId, error);
  }
};

export const migrateLocalHistoryToSupabase = async (userId: string) => {
  const migrationKey = `${MIGRATION_KEY_PREFIX}:${userId}`;

  try {
    const migrated = await AsyncStorage.getItem(migrationKey);
    if (migrated === 'done') {
      return;
    }

    const { count, error: countError } = await supabase
      .from('chats')
      .select('id', { count: 'exact', head: true })
      .eq('user_id', userId);

    if (countError) {
      console.warn('Migration pre-check failed, skipping:', countError.message);
      return;
    }

    if ((count ?? 0) > 0) {
      await AsyncStorage.setItem(migrationKey, 'done');
      return;
    }

    const localHistory = await getLocalHistory();
    if (!localHistory.length) {
      await AsyncStorage.setItem(migrationKey, 'done');
      return;
    }

    for (const localChat of localHistory) {
      const safeMessages = sanitizeMessages(localChat.messages ?? []);
      if (!safeMessages.length) continue;

      const { data, error } = await supabase
        .from('chats')
        .insert({
          user_id: userId,
          title: localChat.title || deriveTitle(safeMessages),
          preview: localChat.preview || derivePreview(safeMessages),
          pinned: localChat.pinned ?? false,
          last_opened: toIso(localChat.lastOpened ?? localChat.timestamp),
          created_at: toIso(localChat.timestamp),
          updated_at: toIso(localChat.lastOpened ?? localChat.timestamp),
          search_text: localChat.searchText || deriveSearchText(safeMessages, localChat.character),
          character_snapshot: localChat.character ?? null,
        })
        .select('id')
        .single();

      if (error) {
        // Log individual chat errors but continue migrating the rest
        console.warn('Failed to migrate chat:', localChat.title, error.message);
        continue;
      }

      await upsertMessages(data.id as string, safeMessages, userId);
    }

    await AsyncStorage.setItem(migrationKey, 'done');
  } catch (error) {
    // Migration errors must never block the history load
    console.warn('Local-to-remote migration failed, will retry on next launch:', error);
  }
};
