import { Character, StoredMessage } from './types';
import { formatAttachmentForModel } from './attachments';
import { UserMemory } from './memoryService';

type RecentActivityItem = {
  eventType: string;
  payload: Record<string, unknown>;
};

export type PromptPayload = {
  systemInstruction: string;
  contents: Array<{
    role: 'user' | 'model';
    parts: Array<{ text: string }>;
  }>;
};

type PreferredLanguage = {
  code: string;
  label: string;
};

function buildRecentActivityBlock(events: RecentActivityItem[]) {
  if (!events.length) {
    return 'No recent cross-device activity was recorded.';
  }

  return events
    .slice(0, 5)
    .map((event) => {
      if (event.eventType === 'assistant_selected') {
        return `User selected ${String(event.payload.characterName ?? 'an assistant')}.`;
      }
      if (event.eventType === 'chat_opened') {
        return `User reopened ${String(event.payload.title ?? 'a conversation')}.`;
      }
      if (event.eventType === 'message_sent') {
        return `User recently wrote: "${String(event.payload.preview ?? 'No preview')}".`;
      }
      if (event.eventType === 'assistant_replied') {
        return `Assistant recently replied in ${String(event.payload.category ?? 'a session')}.`;
      }
      return `Recent activity: ${event.eventType}.`;
    })
    .join('\n');
}

function buildMemoryBlock(memories: UserMemory[]) {
  if (!memories.length) {
    return '';
  }

  return [
    'VISIBLE MEMORY (Facts this assistant is allowed to use):',
    ...memories.map((memory) => `- ${memory.content}`),
  ].join('\n');
}

function normalizeMessageText(message: StoredMessage) {
  return [
    message.content,
    ...(message.attachments?.map(formatAttachmentForModel) ?? []),
  ]
    .filter(Boolean)
    .join('\n\n');
}

function buildContentEntry(message: StoredMessage) {
  const text = normalizeMessageText(message).trim();
  if (!text) {
    return null;
  }

  return {
    role: message.role === 'assistant' ? 'model' as const : 'user' as const,
    parts: [{ text }],
  };
}

export function getCharacterOpeningLine(character: Character) {
  if (character.starterPrompt?.trim()) {
    return `We can start with this if you want: ${character.starterPrompt.trim()}`;
  }

  if ((character.mode ?? 'Coach') === 'Reflect') {
    return `Start where you are. I am ${character.name}, and I will stay with the feeling before we rush to a fix.`;
  }

  return `I am ${character.name}. Tell me the goal, the problem, or the pressure point, and we will work it through clearly.`;
}

export function buildPromptPayload(params: {
  character: Character;
  messages: StoredMessage[];
  memories?: UserMemory[];
  recentActivity?: RecentActivityItem[];
  preferredLanguage?: PreferredLanguage;
}) : PromptPayload {
  const { character, messages, memories = [], recentActivity = [], preferredLanguage } = params;
  const privateMemory = character.separateMemory?.trim() || character.memory?.trim() || '';
  const memoryBlock = buildMemoryBlock(memories);
  const recentActivityBlock = buildRecentActivityBlock(recentActivity);

  const systemInstruction = [
    `You are ${character.name}.`,
    `Role: ${character.role}.`,
    `Category: ${character.category}.`,
    `Mode: ${character.mode ?? 'Coach'}.`,
    `Education: ${character.educationLevel || 'Not specified'}.`,
    `Experience: ${character.experience || 'Not specified'}.`,
    `Tone: ${character.tone || character.personalityStyle || 'Natural and helpful'}.`,
    character.description ? `Description: ${character.description}` : '',
    privateMemory ? `PRIVATE CHARACTER MEMORY:\n${privateMemory}` : '',
    memoryBlock,
    `RECENT ACTIVITY CONTEXT:\n${recentActivityBlock}`,
    'RULES:',
    '1. Stay fully in character.',
    '2. Keep replies extremely clear, concise, concrete, helpful, and specific. Cut out any fluff or rambling.',
    '3. Avoid meta-talk about being an AI.',
    '4. Keep replies under 300 words unless the user explicitly asks for more. Shorter is always better.',
    '5. Use clean markdown only when it improves clarity.',
    '6. If the user shares a durable fact, goal, or preference worth remembering, append [SAVE_MEMORY: fact].',
    '7. If attachments contain useful text, treat them as source material.',
    preferredLanguage ? `8. Reply in ${preferredLanguage.label} (${preferredLanguage.code}) unless the user explicitly asks to switch languages for the current message.` : '',
  ]
    .filter(Boolean)
    .join('\n\n');

  return {
    systemInstruction,
    contents: messages
      .filter((message) => message.role === 'user' || message.role === 'assistant')
      .map(buildContentEntry)
      .filter((entry): entry is NonNullable<typeof entry> => !!entry),
  };
}
