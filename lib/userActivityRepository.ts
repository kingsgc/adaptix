import { supabase } from './supabase';
import { UserActivitySummary } from './userActivity';

export type ActivityEventType =
  | 'assistant_selected'
  | 'chat_opened'
  | 'message_sent'
  | 'assistant_replied';

export type UserActivityEvent = {
  id: string;
  eventType: ActivityEventType | string;
  chatId?: string;
  characterAppId?: string;
  payload: Record<string, unknown>;
  createdAt: string;
};

type UserActivityEventRow = {
  id: string;
  event_type: string;
  chat_id: string | null;
  character_app_id: string | null;
  payload: Record<string, unknown> | null;
  created_at: string;
};

const mapEvent = (row: UserActivityEventRow): UserActivityEvent => ({
  id: row.id,
  eventType: row.event_type,
  chatId: row.chat_id ?? undefined,
  characterAppId: row.character_app_id ?? undefined,
  payload: row.payload ?? {},
  createdAt: row.created_at,
});

export async function logUserActivityEvent(params: {
  userId: string;
  eventType: ActivityEventType;
  chatId?: string | null;
  characterAppId?: string | null;
  payload?: Record<string, unknown>;
}): Promise<void> {
  const { error } = await supabase.from('user_activity_events').insert({
    user_id: params.userId,
    chat_id: params.chatId ?? null,
    character_app_id: params.characterAppId ?? null,
    event_type: params.eventType,
    payload: params.payload ?? {},
  });

  if (error) throw error;
}

export async function syncUserActivitySummary(userId: string, summary: UserActivitySummary): Promise<void> {
  const { error } = await supabase.from('profiles').upsert({
    user_id: userId,
    current_focus: summary.currentFocus,
    dominant_category: summary.dominantCategory,
    preferred_mode: summary.preferredMode,
    accountability_level: summary.accountabilityLevel,
    weekly_chats: summary.weeklyChats,
    streak_days: summary.streakDays,
    last_active_at: summary.lastActiveHoursAgo == null
      ? null
      : new Date(Date.now() - summary.lastActiveHoursAgo * 60 * 60 * 1000).toISOString(),
    activity_summary: {
      bestCheckInWindow: summary.bestCheckInWindow,
      summaryLine: summary.summaryLine,
      coachingSummary: summary.coachingSummary,
      challengePrompt: summary.challengePrompt,
      progressPrompt: summary.progressPrompt,
      topAssistantName: summary.topAssistantName,
      totalUserMessages: summary.totalUserMessages,
      suggestedPrompts: summary.suggestedPrompts,
    },
    updated_at: new Date().toISOString(),
  }, {
    onConflict: 'user_id',
  });

  if (error) throw error;
}

export async function getRecentUserActivityEvents(userId: string, limit = 12): Promise<UserActivityEvent[]> {
  const { data, error } = await supabase
    .from('user_activity_events')
    .select('id, event_type, chat_id, character_app_id, payload, created_at')
    .eq('user_id', userId)
    .order('created_at', { ascending: false })
    .limit(limit);

  if (error) throw error;
  return ((data ?? []) as UserActivityEventRow[]).map(mapEvent);
}
