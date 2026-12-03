import {
  deleteRemoteChat,
  getRemoteChatById,
  getRemoteHistory,
  migrateLocalHistoryToSupabase,
  saveRemoteChat,
  updateChatLastOpened,
  upsertRemoteChat,
} from '@/lib/chatRepository';
import { getCreditEligibility, getCredits, INITIAL_DAILY_COINS, refundCredit } from '@/lib/creditService';
import { getPreferredLanguage } from '@/lib/languageService';
import { getNotificationPreference, scheduleAICheckIn } from '@/lib/notificationService';
import { buildPromptPayload } from '@/lib/promptEngine';
import { Character, MessageAttachment, StoredChat, StoredMessage } from '@/lib/types';
import { deriveUserActivitySummary } from '@/lib/userActivity';
import { getRecentUserActivityEvents, logUserActivityEvent, syncUserActivitySummary } from '@/lib/userActivityRepository';
import React, { createContext, ReactNode, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { Alert } from 'react-native';
import * as Haptics from 'expo-haptics';
import { showRewardedAdForCredits } from '@/lib/adMob';
import { requestAiCompletion } from '@/lib/aiGateway';
import { extractAndSaveMemories, getUserMemories } from '@/lib/memoryService';
import { getActivePlan, getSuggestedUpgradePlan } from '@/lib/planService';
import { useUser } from './AuthContext';
import { useCharacter } from './CharacterContext';

type ChatContextType = {
  messages: StoredMessage[];
  currentModelLabel: string | null;
  currentModelTier: string | null;
  freeModelCount: number | null;
  sendMessage: (content: string, attachments?: MessageAttachment[]) => Promise<void>;
  isLoading: boolean;
  clearMessages: () => void;
  history: StoredChat[];
  refreshHistory: () => Promise<void>;
  startNewChat: (characterOverride?: Character | null) => Promise<void>;
  openChat: (chatId: string) => Promise<void>;
  currentChatId: string | null;
  removeChat: (chatId: string) => Promise<void>;
  pinChat: (chatId: string, pinned: boolean) => Promise<void>;
  updateMessage: (messageId: string, content: string) => Promise<void>;
  retryMessage: (messageId: string) => Promise<void>;
  credits: number;
  refreshCredits: () => Promise<void>;
};

const ChatContext = createContext<ChatContextType | undefined>(undefined);
const MESSAGE_COST = 1;
const LEVEL_UP_COPY = [
  "I feel like we're really on the same page now.",
  "Based on our past talks, I've adjusted my advice style to fit you better.",
];

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

function buildLevelUpMessage(character: Character) {
  const tone = character.tone || character.personalityStyle || 'clear and adaptive';
  const education = character.educationLevel || 'the perspective we have been building together';
  return [
    ...LEVEL_UP_COPY,
    `I'll keep leaning into a ${tone.toLowerCase()} approach and draw more from ${education.toLowerCase()}.`,
  ].join(' ');
}

export const ChatProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  const { user } = useUser();
  const userId = user?.id ?? null;
  const {
    activeCharacter,
    setActiveCharacter,
    compactCharacterMemory,
    recordCharacterMessage,
    recordCharacterSessionStart,
  } = useCharacter();

  const [messages, setMessages] = useState<StoredMessage[]>([]);
  const [currentModelLabel, setCurrentModelLabel] = useState<string | null>(null);
  const [currentModelTier, setCurrentModelTier] = useState<string | null>(null);
  const [freeModelCount, setFreeModelCount] = useState<number | null>(null);
  const [history, setHistory] = useState<StoredChat[]>([]);
  const [currentChatId, setCurrentChatId] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [credits, setCredits] = useState<number>(INITIAL_DAILY_COINS);
  const messagesRef = useRef<StoredMessage[]>([]);
  const isRefreshingHistoryRef = useRef(false);
  const lowBalanceWarningShownRef = useRef<string | null>(null);

  useEffect(() => {
    messagesRef.current = messages;
  }, [messages]);

  const refreshHistory = useCallback(async () => {
    if (!userId) {
      setHistory([]);
      return;
    }

    if (isRefreshingHistoryRef.current) {
      return;
    }

    isRefreshingHistoryRef.current = true;
    try {
      await migrateLocalHistoryToSupabase(userId);
      const stored = await getRemoteHistory(userId);
      setHistory(stored);

      if (stored.length > 0) {
        const notificationsEnabled = await getNotificationPreference();
        if (notificationsEnabled) {
          scheduleAICheckIn(stored);
        }
      }

      const summary = deriveUserActivitySummary(stored);
      void syncUserActivitySummary(userId, summary).catch((error) => {
        console.error('Failed to sync user activity summary:', error);
      });
    } finally {
      isRefreshingHistoryRef.current = false;
    }
  }, [userId]);

  const refreshCredits = useCallback(async () => {
    const current = await getCredits();
    setCredits(current);
  }, []);

  useEffect(() => {
    void refreshHistory();
    void refreshCredits();
  }, [refreshCredits, refreshHistory]);

  useEffect(() => {
    if (userId) {
      return;
    }

    setHistory([]);
    setMessages([]);
    setCurrentChatId(null);
    setCurrentModelLabel(null);
    setCurrentModelTier(null);
    setFreeModelCount(null);
  }, [userId]);

  const clearMessages = useCallback(() => {
    setMessages([]);
    setCurrentChatId(null);
    setCurrentModelLabel(null);
    setCurrentModelTier(null);
    setFreeModelCount(null);
  }, []);

  const startNewChat = useCallback(async (characterOverride?: Character | null) => {
    const resolvedCharacter = characterOverride ?? activeCharacter;
    setCurrentChatId(null);
    setMessages([]);
    setCurrentModelLabel(null);
    setCurrentModelTier(null);
    setFreeModelCount(null);

    if (!resolvedCharacter || !userId) {
      return;
    }

    await recordCharacterSessionStart(resolvedCharacter.id).catch((error) => {
      console.error('Failed to record character session start:', error);
    });

    void logUserActivityEvent({
      userId,
      eventType: 'assistant_selected',
      characterAppId: resolvedCharacter.id,
      payload: {
        characterName: resolvedCharacter.name,
        category: resolvedCharacter.category,
        mode: resolvedCharacter.mode ?? 'Coach',
      },
    }).catch((error) => {
      console.error('Failed to log assistant selection:', error);
    });
  }, [activeCharacter, recordCharacterSessionStart, userId]);

  const persistMessages = useCallback(async (nextMessages: StoredMessage[]) => {
    if (!userId) {
      return null;
    }

    const characterForChat = activeCharacter ?? undefined;
    if (!characterForChat && !currentChatId) {
      return null;
    }

    if (!currentChatId) {
      const saved = await saveRemoteChat(userId, nextMessages, characterForChat);
      if (saved) {
        setCurrentChatId(saved.id);
        await refreshHistory();
        return saved.id;
      }
      return null;
    }

    await upsertRemoteChat(userId, {
      id: currentChatId,
      messages: nextMessages,
      character: characterForChat,
      lastOpened: Date.now(),
    });
    await refreshHistory();
    return currentChatId;
  }, [activeCharacter, currentChatId, refreshHistory, userId]);

  const persistMessagesWithRetry = useCallback(async (nextMessages: StoredMessage[], maxAttempts: number = 3) => {
    let lastError: unknown;
    for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
      try {
        return await persistMessages(nextMessages);
      } catch (error) {
        lastError = error;
        if (attempt < maxAttempts - 1) {
          await sleep((attempt + 1) * 400);
        }
      }
    }
    throw lastError;
  }, [persistMessages]);

  const mergeMessagePatch = useCallback((messageId: string, patch: Partial<StoredMessage>) => {
    const nextMessages = messagesRef.current.map((message) =>
      message.id === messageId ? { ...message, ...patch } : message
    );
    setMessages(nextMessages);
    return nextMessages;
  }, []);

  const revealAssistantMessage = useCallback(async (
    baseMessages: StoredMessage[],
    assistantMessage: StoredMessage,
  ) => {
    const fullContent = assistantMessage.content;
    const minimumChunk = 16;
    const chunkCount = Math.min(14, Math.max(6, Math.ceil(fullContent.length / 90)));
    const chunkSize = Math.max(minimumChunk, Math.ceil(fullContent.length / chunkCount));

    let visible = '';
    for (let index = 0; index < fullContent.length; index += chunkSize) {
      visible = fullContent.slice(0, Math.min(fullContent.length, index + chunkSize));
      setMessages([
        ...baseMessages,
        {
          ...assistantMessage,
          content: visible,
        },
      ]);
      messagesRef.current = [
        ...baseMessages,
        {
          ...assistantMessage,
          content: visible,
        },
      ];

      if (index > 0 && index % (chunkSize * 2) === 0) {
        void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
      }

      await new Promise((resolve) => setTimeout(resolve, 24));
    }

    const finalMessages = [...baseMessages, assistantMessage];
    messagesRef.current = finalMessages;
    setMessages(finalMessages);
    await persistMessagesWithRetry(finalMessages);
    return finalMessages;
  }, [persistMessagesWithRetry]);

  const openChat = useCallback(async (chatId: string) => {
    if (!userId) {
      return;
    }

    const existing = history.find((chat) => chat.id === chatId) ?? await getRemoteChatById(chatId);
    if (!existing) {
      return;
    }

    setCurrentChatId(chatId);
    setMessages(existing.messages ?? []);
    setCurrentModelLabel(null);
    setCurrentModelTier(null);
    if (existing.character) {
      setActiveCharacter(existing.character);
    }

    await updateChatLastOpened(chatId, userId);
    void logUserActivityEvent({
      userId,
      chatId,
      characterAppId: existing.character?.id,
      eventType: 'chat_opened',
      payload: {
        title: existing.title,
        category: existing.character?.category ?? null,
        mode: existing.character?.mode ?? 'Coach',
      },
    }).catch((error) => {
      console.error('Failed to log chat open:', error);
    });

    setHistory((current) =>
      current.map((chat) => (chat.id === chatId ? { ...chat, lastOpened: Date.now() } : chat))
    );
  }, [history, setActiveCharacter, userId]);

  const removeChat = useCallback(async (chatId: string) => {
    await deleteRemoteChat(chatId);
    if (currentChatId === chatId) {
      clearMessages();
    }
    await refreshHistory();
  }, [clearMessages, currentChatId, refreshHistory]);

  const pinChat = useCallback(async (chatId: string, pinned: boolean) => {
    if (!userId) {
      return;
    }
    const target = history.find((chat) => chat.id === chatId);
    if (!target) {
      return;
    }
    await upsertRemoteChat(userId, { ...target, pinned });
    await refreshHistory();
  }, [history, refreshHistory, userId]);

  const updateMessage = useCallback(async (messageId: string, content: string) => {
    const updatedMessages = messagesRef.current.map((message) =>
      message.id === messageId ? { ...message, content } : message
    );
    setMessages(updatedMessages);
    await persistMessages(updatedMessages);
  }, [persistMessages]);

  const generateAIResponseStreaming = useCallback(async (
    historyMessages: StoredMessage[],
    onUpdate: (accumulatedText: string) => void
  ) => {
    if (!userId || !activeCharacter) {
      throw new Error('Sign in is required before sending messages.');
    }

    const [memories, recentActivity, preferredLanguage] = await Promise.all([
      getUserMemories(userId, { characterId: activeCharacter.id, includeAllCharacters: false }),
      getRecentUserActivityEvents(userId),
      getPreferredLanguage(),
    ]);

    const prompt = buildPromptPayload({
      character: activeCharacter,
      messages: historyMessages,
      memories,
      recentActivity,
      preferredLanguage,
    });

    let currentContent = '';
    const { requestAiCompletionStreaming } = require('@/lib/aiGateway');

    const response = await requestAiCompletionStreaming(
      {
        characterId: activeCharacter.id,
        systemInstruction: prompt.systemInstruction,
        contents: prompt.contents,
      },
      {
        onToken: (delta: string) => {
          currentContent += delta;
          onUpdate(currentContent);
        },
        onDone: () => {},
        onError: (err: string) => { console.error('Stream error:', err); }
      }
    );

    const cleanResponse = response.content.replace(/[*#]/g, '');
    void extractAndSaveMemories(userId, cleanResponse, { characterId: activeCharacter.id });

    return {
      ...response,
      content: cleanResponse,
    };
  }, [activeCharacter, userId]);

  const markMessageFailed = useCallback(async (messageId: string, errorMessage: string) => {
    const failedMessages = mergeMessagePatch(messageId, {
      deliveryStatus: 'failed',
      errorMessage,
    });
    try {
      await persistMessagesWithRetry(failedMessages);
    } catch (error) {
      console.error('Failed to persist failed message state:', error);
    }
  }, [mergeMessagePatch, persistMessagesWithRetry]);

  const sendMessage = useCallback(async (
    content: string,
    attachments: MessageAttachment[] = [],
    retryMessageId?: string,
  ) => {
    if (!activeCharacter) {
      return;
    }

    if (!userId) {
      Alert.alert('Sign In Required', 'Please sign in before sending messages.', [{ text: 'OK' }]);
      return;
    }

    const timestamp = Date.now();
    const trimmedContent = content.trim();
    if ((!trimmedContent && attachments.length === 0) || isLoading) {
      return;
    }

    setIsLoading(true);
    const previousMessages = messagesRef.current;
    const isRetry = !!retryMessageId;
    const messageId = retryMessageId ?? `${timestamp}-${Math.random().toString(36).slice(2, 7)}`;
    const existingMessage = retryMessageId
      ? previousMessages.find((message) => message.id === retryMessageId)
      : null;

    const userMessage: StoredMessage = existingMessage
      ? {
          ...existingMessage,
          content: trimmedContent,
          attachments: attachments.length > 0 ? attachments : existingMessage.attachments,
          deliveryStatus: 'sending',
          errorMessage: undefined,
          createdAt: existingMessage.createdAt ?? timestamp,
        }
      : {
          id: messageId,
          content: trimmedContent,
          role: 'user',
          createdAt: timestamp,
          attachments: attachments.length > 0 ? attachments : undefined,
          deliveryStatus: 'sending',
        };

    let creditCharged = false;

    try {
      const nextMessages = isRetry
        ? previousMessages
            .filter((message) => !(message.role === 'assistant' && message.id.startsWith(`reply-${messageId}-`)))
            .map((message) => (message.id === messageId ? userMessage : message))
        : [...previousMessages, userMessage];
      setMessages(nextMessages);

      const eligibility = await getCreditEligibility();
      setCredits(eligibility.balance);
      if ((await getActivePlan().catch(() => null))?.id === 'free' && eligibility.balance > 0 && eligibility.balance <= 3) {
        const warningKey = `${new Date().toDateString()}-${eligibility.balance}`;
        if (lowBalanceWarningShownRef.current !== warningKey) {
          lowBalanceWarningShownRef.current = warningKey;
          Alert.alert(
            'Almost out of free messages',
            "You're almost out of free messages for today. Watch a short ad later to keep chatting, or upgrade for a higher daily ceiling.",
            [{ text: 'OK' }],
          );
        }
      }
      if (!eligibility.hasEnough) {
        await markMessageFailed(messageId, 'No coins left for today.');
        const activePlan = await getActivePlan().catch(() => null);
        const suggestedPlan = getSuggestedUpgradePlan(activePlan?.id ?? 'free');
        const alertActions = [
          { text: 'Cancel', style: 'cancel' as const },
          {
            text: 'Upgrade',
            onPress: async () => {
              Alert.alert(
                'Upgrade',
                `${suggestedPlan.name} gives you ${suggestedPlan.dailyCredits} daily messages and ${suggestedPlan.dailyVoiceReplies} voice replies, and is the recommended tier once you hit your daily ceiling.`,
                [{ text: 'OK' }],
              );
            },
          },
        ];

        if ((activePlan?.id ?? 'free') === 'free') {
          alertActions.push({
            text: 'Watch ad',
            onPress: async () => {
              const result = await showRewardedAdForCredits();
              await refreshCredits();
              Alert.alert(result.success ? 'Credits added' : 'Ad status', result.message);
            },
          });
        }
        Alert.alert(
          'Daily Limit Reached',
          activePlan?.id === 'free'
            ? `You've used your free messages for today. Watch a short ad to continue chatting instantly, or upgrade to ${suggestedPlan.name} for ${suggestedPlan.dailyCredits} daily messages without the limit pressure.`
            : `You have used all of today's ${activePlan?.name ?? 'current'} messages. Upgrade to ${suggestedPlan.name} for ${suggestedPlan.dailyCredits} daily messages, or come back after your refresh.`,
          alertActions,
        );
        return;
      }

      const resolvedChatId = await persistMessagesWithRetry(nextMessages);
      if (!resolvedChatId) {
        throw new Error('Failed to persist your message before generation.');
      }

      const finalUserMessages = nextMessages.map((message) =>
        message.id === messageId
          ? {
              ...message,
              deliveryStatus: 'sent' as const,
              errorMessage: undefined,
            }
          : message
      );

      const assistantMessageId = `reply-${messageId}-${Date.now()}`;
      
      // Initialize empty assistant message
      setMessages([...finalUserMessages, {
        id: assistantMessageId,
        content: '',
        role: 'assistant',
        createdAt: Date.now(),
        deliveryStatus: 'sending',
      }]);

      let lastHaptic = Date.now();
      const response = await generateAIResponseStreaming(nextMessages, (text) => {
        // Update UI in real-time
        setMessages((current) => {
          const updated = [...current];
          const index = updated.findIndex((m) => m.id === assistantMessageId);
          if (index !== -1) {
            updated[index] = { ...updated[index], content: text };
            messagesRef.current = updated;
          }
          return updated;
        });
        
        // Provide gentle haptic feedback periodically during stream
        if (Date.now() - lastHaptic > 300) {
          void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
          lastHaptic = Date.now();
        }
      });

      creditCharged = response.charged;
      setCurrentModelLabel(response.model ?? null);
      setCurrentModelTier(response.modelTier ?? null);
      setFreeModelCount(response.freeModelCount ?? null);

      const finalAssistantMessage: StoredMessage = {
        id: assistantMessageId,
        content: response.content,
        role: 'assistant',
        createdAt: Date.now(),
        deliveryStatus: 'sent',
      };

      const deliveredMessages = [...finalUserMessages, finalAssistantMessage];
      messagesRef.current = deliveredMessages;
      setMessages(deliveredMessages);
      await persistMessagesWithRetry(deliveredMessages);
      await refreshCredits();

      const progression = await recordCharacterMessage(activeCharacter.id, 2).catch((error) => {
        console.error('Failed to update character progression:', error);
        return null;
      });

      if (progression?.leveledUp && progression.character) {
        const levelUpMessage: StoredMessage = {
          id: `level-up-${activeCharacter.id}-${Date.now()}`,
          role: 'assistant',
          content: buildLevelUpMessage(progression.character),
          createdAt: Date.now(),
          deliveryStatus: 'sent',
        };
        await revealAssistantMessage(deliveredMessages, levelUpMessage);
      }

      if (progression?.shouldCompressMemory) {
        void compactCharacterMemory(activeCharacter.id).catch((error) => {
          console.error('Failed to compact character memory:', error);
        });
      }

      void logUserActivityEvent({
        userId,
        chatId: resolvedChatId,
        characterAppId: activeCharacter.id,
        eventType: 'assistant_replied',
        payload: {
          contentLength: response.content.length,
          category: activeCharacter.category,
          mode: activeCharacter.mode ?? 'Coach',
        },
      }).catch((error) => {
        console.error('Failed to log assistant reply:', error);
      });
    } catch (error) {
      console.error('Error in sendMessage flow:', error);
      const message = error instanceof Error
        ? error.message
        : "I apologize, but I'm having trouble thinking right now. Could you try again?";

      const withoutPendingReply = messagesRef.current.filter(
        (entry) => !(entry.role === 'assistant' && entry.id.startsWith(`reply-${messageId}-`))
      );
      messagesRef.current = withoutPendingReply;
      setMessages(withoutPendingReply);

      await refreshCredits();

      if (creditCharged) {
        await refundCredit(MESSAGE_COST, 'message_delivery_failure').catch((refundError) => {
          console.error('Failed to refund credit after delivery failure:', refundError);
        });
      }

      await markMessageFailed(messageId, message);
      if (!message.toLowerCase().includes('no coins')) {
        Alert.alert('Send Failed', message, [{ text: 'OK' }]);
      }
    } finally {
      setIsLoading(false);
    }
  }, [
    activeCharacter,
    generateAIResponseStreaming,
    isLoading,
    compactCharacterMemory,
    markMessageFailed,
    persistMessagesWithRetry,
    recordCharacterMessage,
    refreshCredits,
    revealAssistantMessage,
    userId,
  ]);

  const retryMessage = useCallback(async (messageId: string) => {
    const target = messagesRef.current.find((message) => message.id === messageId);
    if (!target || target.role !== 'user') {
      return;
    }
    await sendMessage(target.content, target.attachments ?? [], messageId);
  }, [sendMessage]);

  return (
    <ChatContext.Provider
      value={{
        messages,
        currentModelLabel,
        currentModelTier,
        freeModelCount,
        sendMessage,
        isLoading,
        clearMessages,
        history,
        refreshHistory,
        startNewChat,
        openChat,
        currentChatId,
        removeChat,
        pinChat,
        updateMessage,
        retryMessage,
        credits,
        refreshCredits,
      }}
    >
      {children}
    </ChatContext.Provider>
  );
};

export const useChat = (): ChatContextType => {
  const context = useContext(ChatContext);
  if (context === undefined) {
    throw new Error('useChat must be used within a ChatProvider');
  }
  return context;
};
