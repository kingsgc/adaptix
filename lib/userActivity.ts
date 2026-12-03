import { Character, StoredChat, StoredMessage } from './types';

export type UserActivitySummary = {
  weeklyChats: number;
  streakDays: number;
  dominantCategory: string;
  topAssistantName: string;
  preferredMode: 'Coach' | 'Reflect';
  totalUserMessages: number;
  lastActiveHoursAgo: number | null;
  currentFocus: string;
  accountabilityLevel: 'low' | 'medium' | 'high';
  bestCheckInWindow: string;
  summaryLine: string;
  coachingSummary: string;
  challengePrompt: string;
  progressPrompt: string;
  suggestedPrompts: string[];
};

const getUserMessages = (history: StoredChat[]) =>
  history.flatMap((chat) => chat.messages.filter((message) => message.role === 'user'));

const getLatestUserMessage = (messages: StoredMessage[]) =>
  [...messages].sort((a, b) => b.createdAt - a.createdAt)[0];

const normalizeText = (value: string) => value.toLowerCase().replace(/[^a-z0-9\s]/g, ' ');

const extractFocusPhrase = (message?: StoredMessage) => {
  if (!message?.content) return 'building steady progress';

  const content = message.content.trim();
  if (content.length <= 72) {
    return content;
  }

  const firstSentence = content.split(/[.!?]/)[0]?.trim();
  if (firstSentence && firstSentence.length >= 16) {
    return firstSentence.slice(0, 90);
  }

  return content.slice(0, 90).trim();
};

const getBestCheckInWindow = (history: StoredChat[]) => {
  const hourCounts = new Map<number, number>();

  history.forEach((chat) => {
    const hour = new Date(chat.lastOpened ?? chat.timestamp).getHours();
    hourCounts.set(hour, (hourCounts.get(hour) ?? 0) + 1);
  });

  const bestHour = [...hourCounts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];
  if (bestHour == null) return 'evening';
  if (bestHour < 12) return 'morning';
  if (bestHour < 17) return 'afternoon';
  return 'evening';
};

export const deriveUserActivitySummary = (history: StoredChat[]): UserActivitySummary => {
  const weeklyChats = history.filter((chat) => Date.now() - (chat.lastOpened ?? chat.timestamp) < 7 * 24 * 60 * 60 * 1000).length;
  const userMessages = getUserMessages(history);
  const latestUserMessage = getLatestUserMessage(userMessages);

  const dates = [...new Set(history.map((chat) => new Date(chat.lastOpened ?? chat.timestamp).toDateString()))]
    .map((value) => new Date(value).getTime())
    .sort((a, b) => b - a);
  let streakDays = 0;
  let cursor = new Date(new Date().toDateString()).getTime();
  for (const date of dates) {
    if (date === cursor) {
      streakDays += 1;
      cursor -= 24 * 60 * 60 * 1000;
      continue;
    }
    if (date < cursor) break;
  }

  const categoryCounts = history.reduce<Record<string, number>>((acc, chat) => {
    const category = chat.character?.category;
    if (!category) return acc;
    acc[category] = (acc[category] ?? 0) + 1;
    return acc;
  }, {});

  const dominantCategory = Object.entries(categoryCounts).sort((a, b) => b[1] - a[1])[0]?.[0] ?? 'General';

  const assistantCounts = history.reduce<Record<string, { name: string; count: number }>>((acc, chat) => {
    if (!chat.character) return acc;
    acc[chat.character.id] = {
      name: chat.character.name,
      count: (acc[chat.character.id]?.count ?? 0) + 1,
    };
    return acc;
  }, {});
  const topAssistantName = Object.values(assistantCounts).sort((a, b) => b.count - a.count)[0]?.name ?? 'your main assistant';

  const coachChats = history.filter((chat) => chat.character?.mode === 'Coach').length;
  const reflectChats = history.filter((chat) => chat.character?.mode === 'Reflect').length;
  const preferredMode: 'Coach' | 'Reflect' = coachChats >= reflectChats ? 'Coach' : 'Reflect';

  const lastActiveTimestamp = history
    .map((chat) => chat.lastOpened ?? chat.timestamp)
    .sort((a, b) => b - a)[0];
  const lastActiveHoursAgo = lastActiveTimestamp ? Math.max(0, Math.round((Date.now() - lastActiveTimestamp) / (1000 * 60 * 60))) : null;

  const currentFocus = extractFocusPhrase(latestUserMessage);
  const accountabilityLevel: 'low' | 'medium' | 'high' =
    streakDays >= 5 || weeklyChats >= 8 ? 'high' : streakDays >= 2 || weeklyChats >= 4 ? 'medium' : 'low';
  const bestCheckInWindow = getBestCheckInWindow(history);

  const summaryLine =
    history.length === 0
      ? 'Fresh start. The app has not learned a pattern yet.'
      : `${dominantCategory} has been your strongest lane, with ${topAssistantName} leading most of the work.`;

  const coachingSummary =
    accountabilityLevel === 'high'
      ? `You respond well to pressure and momentum. Stronger coaching nudges make sense.`
      : accountabilityLevel === 'medium'
        ? `You engage when the task is concrete. Clear next steps and follow-up checks fit best.`
        : `You need lighter, more consistent nudges. Short asks and quick wins will work better than heavy pressure.`;

  const challengePrompt =
    preferredMode === 'Coach'
      ? `What is the one task you can finish before ${bestCheckInWindow} ends?`
      : `What are you avoiding right now that still matters most?`;

  const progressPrompt =
    preferredMode === 'Coach'
      ? `How far did you move on "${currentFocus}" since the last check-in?`
      : `What changed for you after working on "${currentFocus}"?`;

  const suggestedPrompts = [
    `Give me a step-by-step plan for ${currentFocus}`,
    `Challenge me on my progress with ${currentFocus}`,
    `Turn ${currentFocus} into one task I can finish today`,
  ];

  return {
    weeklyChats,
    streakDays,
    dominantCategory,
    topAssistantName,
    preferredMode,
    totalUserMessages: userMessages.length,
    lastActiveHoursAgo,
    currentFocus,
    accountabilityLevel,
    bestCheckInWindow,
    summaryLine,
    coachingSummary,
    challengePrompt,
    progressPrompt,
    suggestedPrompts,
  };
};

export const deriveCharacterWelcomeCopy = (
  character: Character,
  activity: UserActivitySummary
) => {
  const roleText = character.role.toLowerCase();
  const focus = activity.currentFocus === 'building steady progress'
    ? `your ${character.category.toLowerCase()} goals`
    : activity.currentFocus;
  const category = character.category.toLowerCase();
  const buildStartPack = () => {
    if (category === 'knowledge') {
      return {
        title: `Start with a real topic, draft, or problem for ${character.name}.`,
        subtitle: `${character.name} should feel like a proper ${roleText}, not a generic explainer.`,
        lead: 'Bring something concrete to learn, debug, or break down. The more real the material, the more this will feel like a real one-on-one session.',
        primaryPrompt: `Teach me ${focus} like we're in a private session, then test my understanding with one serious question.`,
        prompts: [
          `Break down ${focus} into a clear lesson with examples.`,
          `Review my understanding of ${focus} like a strict mentor.`,
          `Give me a realistic exercise on ${focus} and walk me through it.`,
        ],
      };
    }

    if (category === 'health') {
      return {
        title: `Open with your real situation, not vague wellness talk.`,
        subtitle: `${character.name} is strongest when the starting point is specific: symptoms, habits, sleep, food, stress, or training.`,
        lead: 'Describe what changed, what feels off, and what outcome you want. That makes the first reply feel like it belongs to this character.',
        primaryPrompt: `Help me assess ${focus} and turn it into a practical plan for this week.`,
        prompts: [
          `Audit my routine around ${focus} and find the real issue.`,
          `Build me a daily reset plan for ${focus}.`,
          `Ask me the right questions before giving advice on ${focus}.`,
        ],
      };
    }

    if (category === 'finance') {
      return {
        title: 'Start with the numbers that actually matter.',
        subtitle: `${character.name} should feel more like a money review than a motivational speech.`,
        lead: 'Bring the amount, the target, the debt, the pricing, or the tradeoff. A finance character should work from reality.',
        primaryPrompt: `I need help with ${focus}. Ask for the numbers you need, then give me the clearest next move.`,
        prompts: [
          `Audit my situation around ${focus} and tell me what matters most.`,
          `Help me make a realistic decision about ${focus} using tradeoffs and numbers.`,
          `Build a money-safe plan for ${focus}.`,
        ],
      };
    }

    if (category === 'marketing' || category === 'content & creators') {
      return {
        title: 'Start from the thing you are actually trying to publish or sell.',
        subtitle: `${character.name} should sharpen something real: a draft, an offer, an audience angle, or a campaign idea.`,
        lead: 'Paste the copy, explain the product, or describe the audience problem. That gives this character real material to work with.',
        primaryPrompt: `Help me improve ${focus} so it becomes sharper, clearer, and more persuasive.`,
        prompts: [
          `Rewrite my approach to ${focus} with a stronger hook.`,
          `Challenge the positioning behind ${focus} and show me a better angle.`,
          `Turn ${focus} into a campaign or content plan I can actually run.`,
        ],
      };
    }

    if (category === 'professionals' || category === 'startups' || category === 'productivity') {
      return {
        title: 'Bring the actual decision, bottleneck, or plan into the room.',
        subtitle: `${character.name} should help you choose, prioritize, and execute like a working operator.`,
        lead: 'This works best when you start from the real meeting, roadmap, task pile, or strategic problem you are facing right now.',
        primaryPrompt: `I need help with ${focus}. Treat this like a real working session and give me the strongest path forward.`,
        prompts: [
          `Help me prioritize ${focus} and cut what does not matter.`,
          `Challenge my current plan for ${focus} like a senior ${roleText}.`,
          `Turn ${focus} into a clean execution plan with risks and next steps.`,
        ],
      };
    }

    if (category === 'personal') {
      return {
        title: `${character.name} should meet the real emotional weight first.`,
        subtitle: 'Do not polish it. Start with what happened, what feels heavy, or what you cannot resolve.',
        lead: 'A personal character works best when the opening is honest enough to give them something human to respond to.',
        primaryPrompt: `I want to talk about ${focus}. Respond in your natural style and help me see what matters most first.`,
        prompts: [
          `Help me unpack ${focus} without rushing to a fake solution.`,
          `Ask me the most useful questions about ${focus} before giving advice.`,
          `Talk to me about ${focus} in the way only ${character.name} would.`,
        ],
      };
    }

    return {
      title: `${character.name} is most useful when the problem is real.`,
      subtitle: `Start from the exact thing you are trying to solve, decide, or understand with this ${roleText}.`,
      lead: 'Give this character something specific to work with so the conversation feels authored for their role and tone.',
      primaryPrompt: `I need your help with ${focus}. Approach it like a real ${roleText} session.`,
      prompts: [
        `Help me think through ${focus} in your style.`,
        `Challenge my assumptions about ${focus}.`,
        `Turn ${focus} into a concrete next step.`,
      ],
    };
  };

  const startPack = buildStartPack();

  return {
    title: startPack.title,
    subtitle: startPack.subtitle,
    lead:
      activity.totalUserMessages > 0
        ? `${startPack.lead} You usually work best with ${activity.preferredMode.toLowerCase()} support around ${activity.dominantCategory.toLowerCase()}.`
        : startPack.lead,
    chips: [
      activity.accountabilityLevel === 'high' ? 'High accountability' : activity.accountabilityLevel === 'medium' ? 'Structured follow-up' : 'Quick wins first',
      `${activity.bestCheckInWindow} check-ins`,
      character.mode === 'Coach' ? 'Direct challenge' : 'Reflective support',
    ],
    primaryPrompt: startPack.primaryPrompt,
    prompts:
      activity.totalUserMessages > 0
        ? [startPack.primaryPrompt, ...activity.suggestedPrompts].slice(0, 4)
        : [startPack.primaryPrompt, ...startPack.prompts].slice(0, 4),
  };
};
