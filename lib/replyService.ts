import * as Notifications from 'expo-notifications';
import { generateResponse } from './deepseek';
import { getRemoteChatById, upsertRemoteChat } from './chatRepository';
import { defaultCharacters } from './defaultCharacters';
import { StoredMessage } from './types';

function toNotificationPreview(text: string, maxLength = 140) {
  const collapsed = text.replace(/\s+/g, ' ').trim();
  if (collapsed.length <= maxLength) {
    return collapsed;
  }
  return `${collapsed.slice(0, maxLength - 3).trimEnd()}...`;
}

function buildFollowUpCopy(params: {
  characterName: string;
  category?: string;
  mode?: string;
  chatTitle?: string;
  aiResponse: string;
}) {
  const { characterName, category, mode, chatTitle, aiResponse } = params;
  const topic = chatTitle?.trim() || 'this';
  const isReflect = mode === 'Reflect';

  let openerPool: string[];
  if (characterName === 'Fit Coach' || characterName === 'Focus Coach' || characterName === 'Goal Tracker') {
    openerPool = [
      `No drifting. Ready to move ${topic} forward right now?`,
      `Come on. Take the next real step on ${topic}.`,
      `You have the next move. Want to handle ${topic} now?`,
    ];
  } else if (characterName === 'Mental Wellness Buddy' || characterName === 'Caring Mom' || characterName === 'Caring Girlfriend') {
    openerPool = [
      `Still with you. Want to return to ${topic} gently?`,
      `No pressure. We can keep talking about ${topic} when you are ready.`,
      `If you want, we can take one soft step deeper into ${topic}.`,
    ];
  } else if (characterName === 'Best Friend' || characterName === 'Big Sibling') {
    openerPool = [
      `Hey, keep going with me on ${topic}.`,
      `I am still here. Want to continue ${topic}?`,
      `Come back for one more thought on ${topic}.`,
    ];
  } else if (characterName === 'Wise Dad' || characterName === 'Career Mentor') {
    openerPool = [
      `Come back and let us deal with ${topic} properly.`,
      `You know what matters here. Ready to continue ${topic}?`,
      `Let us finish sorting out ${topic} with a clear head.`,
    ];
  } else if (category === 'Finance') {
    openerPool = [
      `There is still one money move left on ${topic}.`,
      `Ready to make the next clean decision on ${topic}?`,
      `Let us keep ${topic} practical and moving.`,
    ];
  } else if (category === 'Startups') {
    openerPool = [
      `There is another move to make on ${topic}.`,
      `Want to push ${topic} one step closer to real traction?`,
      `Let us keep ${topic} moving instead of overthinking it.`,
    ];
  } else if (category === 'Content & Creators') {
    openerPool = [
      `There is still a sharper angle on ${topic}.`,
      `Want to keep shaping ${topic} while the idea is warm?`,
      `Let us keep the momentum going on ${topic}.`,
    ];
  } else if (isReflect) {
    openerPool = [
      `Still here if you want to unpack ${topic} a bit more.`,
      `There is a little more to explore around ${topic}.`,
      `Want to keep going with ${topic}?`,
    ];
  } else {
    openerPool = [
      `I have a next step for ${topic}.`,
      `We can keep moving on ${topic} right now.`,
      `Ready to continue with ${topic}?`,
    ];
  }

  const opener = openerPool[Math.floor(Math.random() * openerPool.length)];
  const replySnippet = toNotificationPreview(aiResponse, 110);

  return {
    title: characterName,
    body: `${opener} ${replySnippet}`.trim(),
  };
}

/**
 * Handles a quick reply from a notification.
 * Saves the user message, generates an AI response in the background,
 * saves it, and sends a follow-up notification.
 */
export async function handleQuickReply(userId: string, chatId: string, userText: string) {
  try {
    console.log(`[ReplyService] Handling quick reply for chat ${chatId}: ${userText}`);

    const chat = await getRemoteChatById(chatId);
    if (!chat) throw new Error('Chat not found for quick reply');

    const userTimestamp = Date.now();
    const userMsg: StoredMessage = {
      id: `reply-${userTimestamp}`,
      content: userText,
      role: 'user',
      createdAt: userTimestamp,
    };

    const updatedMessages = [...chat.messages, userMsg];
    await upsertRemoteChat(userId, { ...chat, messages: updatedMessages, lastOpened: Date.now() });

    const character = chat.character || defaultCharacters[0];
    const systemMessage = {
      id: 'system',
      role: 'system' as const,
      content: `You are ${character.name}, ${character.role}. ${character.personalityStyle}
      ${character.description}`,
      createdAt: Date.now(),
    };

    const aiResponse = await generateResponse([
      systemMessage,
      ...updatedMessages.slice(-5).map((message) => ({
        id: message.id,
        role: message.role,
        content: message.content,
        createdAt: message.createdAt,
      })),
    ]);

    const aiTimestamp = Date.now();
    const aiMsg: StoredMessage = {
      id: `ai-reply-${aiTimestamp}`,
      content: aiResponse,
      role: 'assistant',
      createdAt: aiTimestamp,
    };

    const finalMessages = [...updatedMessages, aiMsg];
    await upsertRemoteChat(userId, { ...chat, messages: finalMessages, lastOpened: Date.now() });

    const followUpCopy = buildFollowUpCopy({
      characterName: character.name,
      category: character.category,
      mode: character.mode,
      chatTitle: chat.title,
      aiResponse,
    });

    await Notifications.scheduleNotificationAsync({
      content: {
        title: followUpCopy.title,
        body: followUpCopy.body,
        data: {
          chatId,
          source: 'quick-reply-followup',
          mode: character.mode ?? 'Coach',
        },
        categoryIdentifier: 'CHECKIN_REPLY',
      },
      trigger: null,
    });

    return true;
  } catch (error) {
    console.error('[ReplyService] Failed to handle quick reply:', error);
    return false;
  }
}
