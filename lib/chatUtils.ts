import { Character, StoredMessage } from './types';

const truncate = (value: string, limit: number) => {
  if (value.length <= limit) return value;
  return value.slice(0, limit).trimEnd() + '...';
};

const STOP_WORDS = new Set<string>([
  'the', 'and', 'for', 'with', 'that', 'this', 'from', 'have', 'what', 'when', 'your', 'about',
  'just', 'into', 'want', 'need', 'would', 'could', 'should', 'please', 'help', 'make', 'like',
  'there', 'their', 'them', 'then', 'than', 'been', 'were', 'will', 'also', 'more', 'some',
]);

const sentenceCase = (value: string) => value.charAt(0).toUpperCase() + value.slice(1);

const extractKeywords = (messages: StoredMessage[]) => {
  const source = messages
    .filter((message) => message.role === 'user')
    .map((message) => message.content.toLowerCase())
    .join(' ');

  const matches: string[] = source.match(/[a-z]{4,}/g) ?? [];
  const unique = matches.filter((word, index) => !STOP_WORDS.has(word) && matches.indexOf(word) === index);
  return unique.slice(0, 3);
};

export const deriveTitle = (messages: StoredMessage[]) => {
  const primary = messages.find((message) => message.role === 'user') ?? messages[0];
  if (!primary) return 'New chat';

  const cleaned = primary.content.replace(/\s+/g, ' ').trim();
  if (!cleaned && primary.attachments?.length) {
    return primary.attachments.some((attachment) => attachment.type === 'file')
      ? 'File discussion'
      : 'Image analysis';
  }

  const keywords = extractKeywords(messages);

  if (keywords.length >= 2) {
    return truncate(sentenceCase(`${keywords[0]} and ${keywords[1]}`), 38);
  }

  if (keywords.length === 1) {
    return truncate(sentenceCase(`${keywords[0]} discussion`), 38);
  }

  return truncate(cleaned || 'New chat', 40);
};

export const derivePreview = (messages: StoredMessage[]) => {
  const last = [...messages].reverse().find(Boolean);
  if (!last) return '';
  if (!last.content.trim() && last.attachments?.length) {
    return last.attachments.some((attachment) => attachment.type === 'file')
      ? 'Shared a file'
      : 'Shared an image';
  }
  return truncate(last.content.trim(), 90);
};

export const deriveSearchText = (messages: StoredMessage[], character?: Character) => {
  const body = messages
    .map((message) => {
      const attachmentText = message.attachments?.length
        ? message.attachments.map((attachment) => attachment.type === 'file' ? ' file attachment ' : ' image attachment ').join(' ')
        : '';
      return `${message.content}${attachmentText}`;
    })
    .join(' ');

  const characterText = character
    ? [character.name, character.role, character.description, ...(character.useCases ?? [])].join(' ')
    : '';

  return `${characterText} ${body}`.trim().toLowerCase();
};
