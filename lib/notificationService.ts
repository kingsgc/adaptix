import AsyncStorage from '@react-native-async-storage/async-storage';
import Constants, { ExecutionEnvironment } from 'expo-constants';
import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';
import { StoredChat } from './types';
import { deriveUserActivitySummary } from './userActivity';

const NOTIFICATION_PREFERENCE_KEY = '@AdaptixAI/notificationEnabled';
const NOTIFICATION_PROMPTED_KEY = '@AdaptixAI/notificationPermissionPrompted';
const isExpoGo = Constants.executionEnvironment === ExecutionEnvironment.StoreClient;

// Set a notification handler for all production builds.
// Expo Go on Android SDK 53+ does not support push notifications,
// but we still set the handler so local scheduled notifications work correctly.
const isAndroidExpoGo = isExpoGo && Platform.OS === 'android';
if (!isAndroidExpoGo) {
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowAlert: false,
      shouldPlaySound: true,
      shouldSetBadge: false,
      shouldShowBanner: false,
      shouldShowList: false,
    }),
  });
}

export async function getNotificationPreference(): Promise<boolean> {
  try {
    const value = await AsyncStorage.getItem(NOTIFICATION_PREFERENCE_KEY);
    if (value == null) {
      return true;
    }
    return value === 'true';
  } catch {
    return true;
  }
}

export async function setNotificationPreference(enabled: boolean): Promise<void> {
  try {
    await AsyncStorage.setItem(NOTIFICATION_PREFERENCE_KEY, enabled.toString());
    if (!enabled) {
      await Notifications.cancelAllScheduledNotificationsAsync();
    }
  } catch (error) {
    console.error('Failed to save notification preference:', error);
  }
}

export async function registerForPushNotificationsAsync(): Promise<boolean> {
  if (Platform.OS === 'web') return false;

  if (isExpoGo && Platform.OS === 'android') {
    console.warn('Push notifications are not supported in Expo Go on Android. Use a Development Build instead.');
    return false;
  }

  try {
    const { status: existingStatus } = await Notifications.getPermissionsAsync();
    let finalStatus = existingStatus;

    if (existingStatus !== 'granted') {
      const { status } = await Notifications.requestPermissionsAsync();
      finalStatus = status;
    }

    if (finalStatus !== 'granted') {
      console.warn('Notification permissions not granted');
      return false;
    }

    if (Platform.OS === 'android') {
      await Notifications.setNotificationChannelAsync('default', {
        name: 'default',
        importance: Notifications.AndroidImportance.MAX,
        vibrationPattern: [0, 250, 250, 250],
        lightColor: '#FF231F7C',
      });
    }

    // Register categories for interactive notifications
    await Notifications.setNotificationCategoryAsync('CHECKIN_REPLY', [
      {
        identifier: 'reply',
        buttonTitle: 'Quick Reply',
        options: {
          opensAppToForeground: false,
        },
        textInput: {
          placeholder: 'Type your response...',
          submitButtonTitle: 'Send',
        },
      },
      {
        identifier: 'open',
        buttonTitle: 'Open Chat',
        options: {
          opensAppToForeground: true,
        },
      },
    ]);

    return true;
  } catch (error) {
    console.error('Error setting up notifications:', error);
    return false;
  }
}

export async function ensureNotificationPermissionPrompted(): Promise<boolean> {
  if (Platform.OS === 'web') return false;

  const isEnabled = await getNotificationPreference();
  if (!isEnabled) {
    return false;
  }

  if (isExpoGo && Platform.OS === 'android') {
    console.warn('Push notifications are not supported in Expo Go on Android. Use a Development Build instead.');
    return false;
  }

  try {
    const existingStatus = await AsyncStorage.getItem(NOTIFICATION_PROMPTED_KEY);
    const { status } = await Notifications.getPermissionsAsync();

    if (status === 'granted') {
      await registerForPushNotificationsAsync();
      await AsyncStorage.setItem(NOTIFICATION_PROMPTED_KEY, 'true');
      return true;
    }

    if (existingStatus === 'true') {
      return false;
    }

    await AsyncStorage.setItem(NOTIFICATION_PROMPTED_KEY, 'true');
    const granted = await registerForPushNotificationsAsync();

    if (!granted) {
      await setNotificationPreference(false);
    }

    return granted;
  } catch (error) {
    console.error('Failed to prompt for notification permission:', error);
    return false;
  }
}

function calculateChatPriority(chat: StoredChat): number {
  let score = 0;

  if (chat.pinned) score += 5;

  const msgCount = chat.messages.length;
  if (msgCount > 20) score += 5;
  else if (msgCount > 10) score += 3;
  else if (msgCount > 3) score += 1;

  if (chat.character?.mode === 'Coach') score += 2;

  if (chat.lastOpened) {
    const hoursSinceLastOpen = (Date.now() - chat.lastOpened) / (1000 * 60 * 60);
    if (hoursSinceLastOpen < 1) score += 5;
    else if (hoursSinceLastOpen < 24) score += 3;
  }

  return score;
}

function getAssistantVoiceTag(chat: StoredChat) {
  const name = chat.character?.name ?? '';
  const category = chat.character?.category ?? 'General';
  const mode = chat.character?.mode ?? 'Coach';

  if (name === 'Fit Coach' || name === 'Focus Coach' || name === 'Goal Tracker') return 'hard-coach';
  if (name === 'Mental Wellness Buddy' || name === 'Caring Mom' || name === 'Caring Girlfriend') return 'gentle-support';
  if (name === 'Best Friend' || name === 'Big Sibling') return 'close-friend';
  if (name === 'Wise Dad' || name === 'Career Mentor') return 'firm-guide';
  if (category === 'Finance') return 'finance';
  if (category === 'Startups') return 'startup';
  if (category === 'Content & Creators') return 'creator';
  if (mode === 'Reflect') return 'reflective';
  return 'default';
}

function getPreferredActiveHour(history: StoredChat[]) {
  const hourCounts = new Map<number, number>();

  history.forEach((chat) => {
    const hour = new Date(chat.lastOpened ?? chat.timestamp).getHours();
    hourCounts.set(hour, (hourCounts.get(hour) ?? 0) + 1);
  });

  return [...hourCounts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 19;
}

function getWindowHourRange(bestCheckInWindow: string): [number, number] {
  switch (bestCheckInWindow) {
    case 'morning':
      return [8, 11];
    case 'afternoon':
      return [13, 16];
    default:
      return [18, 21];
  }
}

function clampHourToWindow(hour: number, range: [number, number]) {
  return Math.max(range[0], Math.min(range[1], hour));
}

function pickRandomMinute() {
  return 6 + Math.floor(Math.random() * 48);
}

function truncateNotificationLine(value: string, max = 72) {
  const trimmed = value.trim();
  if (trimmed.length <= max) {
    return trimmed;
  }
  return `${trimmed.slice(0, max - 1).trimEnd()}…`;
}

function chooseNotificationDate(params: {
  history: StoredChat[];
  score: number;
  bestCheckInWindow: string;
  lastActiveHoursAgo: number | null;
}) {
  const now = new Date();
  const range = getWindowHourRange(params.bestCheckInWindow);
  const preferredHour = clampHourToWindow(getPreferredActiveHour(params.history), range);
  const fallbackHour = range[0] + Math.floor(Math.random() * (range[1] - range[0] + 1));
  const targetHour = Math.random() > 0.4 ? preferredHour : fallbackHour;
  const targetMinute = pickRandomMinute();

  if (params.score >= 12 && (params.lastActiveHoursAgo ?? 99) <= 8) {
    const nearTerm = new Date(now.getTime() + (75 + Math.floor(Math.random() * 120)) * 60 * 1000);
    if (nearTerm.getHours() <= 22) {
      return nearTerm;
    }
  }

  let dayOffset = params.score >= 10
    ? Math.floor(Math.random() * 2)
    : params.score >= 6
      ? 1 + Math.floor(Math.random() * 2)
      : 2 + Math.floor(Math.random() * 3);

  const targetDate = new Date(now);
  targetDate.setDate(now.getDate() + dayOffset);
  targetDate.setHours(targetHour, targetMinute, 0, 0);

  if (dayOffset === 0 && targetDate.getTime() <= now.getTime() + 45 * 60 * 1000) {
    targetDate.setDate(targetDate.getDate() + 1);
  }

  return targetDate;
}

function buildNotificationPool(params: {
  voice: string;
  characterName: string;
  chatTitle: string;
  focus: string;
  bestCheckInWindow: string;
  isCoachMode: boolean;
  score: number;
}) {
  const { voice, characterName, chatTitle, focus, bestCheckInWindow, isCoachMode, score } = params;

  if (isCoachMode && score >= 10) {
    switch (voice) {
      case 'hard-coach':
        return {
          triggerSeconds: (Math.floor(Math.random() * 3) + 2) * 60 * 60,
          messagePool: [
            `Reminder: Time to check in on "${focus}" before the ${bestCheckInWindow} ends.`,
            `Ready to make some progress on "${focus}"?`,
            `Let's take the next step on "${focus}" today.`,
          ],
        };
      case 'startup':
        return {
          triggerSeconds: (Math.floor(Math.random() * 3) + 2) * 60 * 60,
          messagePool: [
            `Time for a quick check-in on "${focus}".`,
            `Ready to review your progress on "${focus}"?`,
            `Let's catch up on what's new with "${focus}".`,
          ],
        };
      case 'finance':
        return {
          triggerSeconds: (Math.floor(Math.random() * 3) + 2) * 60 * 60,
          messagePool: [
            `Time for your check-in regarding "${focus}".`,
            `Let's review your recent activity on "${focus}".`,
            `Ready to update your progress on "${focus}"?`,
          ],
        };
      case 'creator':
        return {
          triggerSeconds: (Math.floor(Math.random() * 3) + 2) * 60 * 60,
          messagePool: [
            `Ready to brainstorm the next piece for "${focus}"?`,
            `Let's catch up on your work for "${focus}".`,
            `Time to explore new ideas for "${focus}".`,
          ],
        };
      default:
        return {
          triggerSeconds: (Math.floor(Math.random() * 3) + 2) * 60 * 60,
          messagePool: [
            `Time for a check-in on "${focus}".`,
            `Let's review your progress on "${focus}".`,
            `Ready to take the next step on "${focus}"?`,
          ],
        };
    }
  }

  switch (voice) {
    case 'gentle-support':
      if (score >= 6) {
        return {
          triggerSeconds: (Math.floor(Math.random() * 12) + 12) * 60 * 60,
          messagePool: [
            `Just checking in. How are things going with "${focus}"?`,
            `We can return to "${chatTitle}" whenever you have a moment.`,
            `I'm here when you're ready to talk about "${focus}".`,
          ],
        };
      }
      return {
        triggerSeconds: (Math.floor(Math.random() * 24) + 48) * 60 * 60,
        messagePool: [
          `I am here whenever you want to return to "${chatTitle}".`,
          `No pressure. We can pick up "${focus}" when you are ready.`,
          `If you need a moment to reflect on "${focus}", I'm here.`,
        ],
      };
    case 'close-friend':
      return {
        triggerSeconds: score >= 6 ? (Math.floor(Math.random() * 12) + 12) * 60 * 60 : (Math.floor(Math.random() * 24) + 48) * 60 * 60,
        messagePool: [
          `Hey, just checking in on "${focus}".`,
          `Let's catch up on "${chatTitle}" when you're free.`,
          `Whenever you want to talk about "${focus}", I'm ready.`,
        ],
      };
    case 'firm-guide':
      return {
        triggerSeconds: score >= 6 ? (Math.floor(Math.random() * 10) + 10) * 60 * 60 : (Math.floor(Math.random() * 24) + 36) * 60 * 60,
        messagePool: [
          `Time to review your progress on "${focus}".`,
          `Let's revisit "${chatTitle}" and plan the next step.`,
          `Whenever you're ready, let's discuss "${focus}".`,
        ],
      };
    case 'reflective':
      return {
        triggerSeconds: score >= 6 ? (Math.floor(Math.random() * 12) + 12) * 60 * 60 : (Math.floor(Math.random() * 24) + 48) * 60 * 60,
        messagePool: [
          `Any new thoughts on "${focus}"?`,
          `I am still thinking about "${chatTitle}". Let's discuss when you're ready.`,
          `Whenever you have time, we can unpack "${focus}" a bit more.`,
        ],
      };
    default:
      if (score >= 12) {
        return {
          triggerSeconds: (Math.floor(Math.random() * 4) + 2) * 60 * 60,
          messagePool: [
            `I have been thinking about "${chatTitle}". Let's review it together.`,
            `Time for a quick check-in on "${chatTitle}".`,
            `Let's continue our conversation about "${chatTitle}".`,
          ],
        };
      }
      if (score >= 6) {
        return {
          triggerSeconds: (Math.floor(Math.random() * 12) + 12) * 60 * 60,
          messagePool: [
            `I am still thinking about "${chatTitle}". Ready to pick it back up?`,
            `I have some new thoughts on "${chatTitle}" when you are ready.`,
            `Let us check your progress on "${focus}".`,
          ],
        };
      }
      return {
        triggerSeconds: (Math.floor(Math.random() * 24) + 48) * 60 * 60,
        messagePool: [
          `"${chatTitle}" is still here whenever you want to continue.`,
          `Need to discuss "${focus}"? I can help you whenever you're ready.`,
          `When you are ready, let us take the next step on "${chatTitle}".`,
        ],
      };
  }
}

export async function scheduleAICheckIn(history: StoredChat[]) {
  if (Platform.OS === 'web' || history.length === 0) return;

  const isEnabled = await getNotificationPreference();
  if (!isEnabled) return;

  try {
    await Notifications.cancelAllScheduledNotificationsAsync();

    const sortedChats = [...history].sort((a, b) => calculateChatPriority(b) - calculateChatPriority(a));
    const topChat = sortedChats[0];
    const score = calculateChatPriority(topChat);
    const activity = deriveUserActivitySummary(history);

    const characterName = topChat.character?.name || 'Your AI Companion';
    const chatTitle = topChat.title || 'your last conversation';
    const focus = activity.currentFocus === 'building steady progress' ? chatTitle : activity.currentFocus;
    const isCoachMode = topChat.character?.mode === 'Coach';
    const voice = getAssistantVoiceTag(topChat);
    const { triggerSeconds, messagePool } = buildNotificationPool({
      voice,
      characterName,
      chatTitle,
      focus,
      bestCheckInWindow: activity.bestCheckInWindow,
      isCoachMode,
      score,
    });

    const randomMessage = messagePool[Math.floor(Math.random() * messagePool.length)];
    const triggerDate = chooseNotificationDate({
      history,
      score,
      bestCheckInWindow: activity.bestCheckInWindow,
      lastActiveHoursAgo: activity.lastActiveHoursAgo,
    });
    const notificationPreview = truncateNotificationLine(focus === chatTitle ? chatTitle : focus, 54);
    const roleLine = topChat.character?.role ? truncateNotificationLine(topChat.character.role, 34) : 'AI check-in';

    await Notifications.scheduleNotificationAsync({
      content: {
        title: `${characterName} · Adaptix AI`,
        subtitle: `${roleLine} · ${activity.bestCheckInWindow}`,
        body: randomMessage,
        data: {
          chatId: topChat.id,
          focus,
          mode: topChat.character?.mode ?? 'Coach',
          voice,
          characterName,
          characterColor: topChat.character?.color ?? '#2563EB',
          characterIcon: topChat.character?.icon ?? 'sparkles',
          preview: notificationPreview,
          roleLine,
        },
        categoryIdentifier: 'CHECKIN_REPLY',
        priority: score >= 10 ? Notifications.AndroidNotificationPriority.HIGH : Notifications.AndroidNotificationPriority.DEFAULT,
        color: topChat.character?.color ?? '#2563EB',
      },
      trigger: {
        type: Notifications.SchedulableTriggerInputTypes.DATE,
        date: triggerDate,
      },
    });

    console.log(`[Notification] Priority ${score} | Scheduled for ${triggerDate.toISOString()} | Legacy interval ${triggerSeconds}s | Chat: ${chatTitle}`);
  } catch (error) {
    console.error('Error scheduling notification:', error);
  }
}
