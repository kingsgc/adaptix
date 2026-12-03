import Constants from 'expo-constants';
import { File } from 'expo-file-system';
import * as LegacyFileSystem from 'expo-file-system/legacy';
import type { DocumentPickerAsset } from 'expo-document-picker';
import { MessageAttachment } from './types';
import { getVerifiedSession, supabasePublishableKey } from './supabase';

const TEXT_MIME_PREFIXES = ['text/'];
const TEXT_MIME_INCLUDES = ['json', 'xml', 'javascript', 'typescript', 'csv'];
const TEXT_EXTENSIONS = new Set([
  'txt',
  'md',
  'csv',
  'json',
  'js',
  'ts',
  'tsx',
  'jsx',
  'html',
  'css',
  'xml',
  'yml',
  'yaml',
  'log',
]);
const IMAGE_MIME_PREFIX = 'image/';
const VIDEO_MIME_PREFIX = 'video/';
const MAX_EMBEDDED_FILE_CHARS = 5000;
const MAX_TEXT_FILE_BYTES = 750_000;
const MAX_REMOTE_EXTRACTION_BYTES = 7_500_000;

function normalizeWhitespace(value: string) {
  return value.replace(/\r\n/g, '\n').replace(/\u0000/g, '').trim();
}

function truncate(value: string, limit: number) {
  if (value.length <= limit) return value;
  return `${value.slice(0, limit).trimEnd()}\n...[truncated]`;
}

function getProjectUrl() {
  const configured =
    process.env.EXPO_PUBLIC_SUPABASE_URL ||
    (Constants.expoConfig?.extra?.supabaseUrl as string | undefined);

  if (!configured) {
    throw new Error('Missing EXPO_PUBLIC_SUPABASE_URL');
  }

  return configured.replace(/\/+$/, '');
}

function isReadableTextAsset(asset: DocumentPickerAsset) {
  const mimeType = asset.mimeType?.toLowerCase() ?? '';
  const extension = asset.name.split('.').pop()?.toLowerCase() ?? '';

  if (TEXT_MIME_PREFIXES.some((prefix) => mimeType.startsWith(prefix))) {
    return true;
  }

  if (TEXT_MIME_INCLUDES.some((part) => mimeType.includes(part))) {
    return true;
  }

  return TEXT_EXTENSIONS.has(extension);
}

function isImageAsset(asset: DocumentPickerAsset) {
  return (asset.mimeType?.toLowerCase() ?? '').startsWith(IMAGE_MIME_PREFIX);
}

function isVideoAsset(asset: DocumentPickerAsset) {
  return (asset.mimeType?.toLowerCase() ?? '').startsWith(VIDEO_MIME_PREFIX);
}

function requiresRemoteExtraction(asset: DocumentPickerAsset) {
  const mimeType = asset.mimeType?.toLowerCase() ?? '';
  const extension = asset.name.split('.').pop()?.toLowerCase() ?? '';

  return isImageAsset(asset) || mimeType === 'application/pdf' || extension === 'pdf';
}

async function extractTextLocally(asset: DocumentPickerAsset) {
  if (!isReadableTextAsset(asset) || (asset.size && asset.size > MAX_TEXT_FILE_BYTES)) {
    return null;
  }

  const file = new File(asset.uri);
  const text = normalizeWhitespace(await file.text());
  if (!text) {
    return null;
  }

  return truncate(text, MAX_EMBEDDED_FILE_CHARS);
}

async function requestRemoteAttachmentExtraction(asset: DocumentPickerAsset) {
  if ((asset.size ?? 0) > MAX_REMOTE_EXTRACTION_BYTES) {
    return null;
  }

  const session = await getVerifiedSession();

  if (!session?.access_token) {
    return null;
  }

  const base64 = await LegacyFileSystem.readAsStringAsync(asset.uri, {
    encoding: LegacyFileSystem.EncodingType.Base64,
  });

  const response = await fetch(`${getProjectUrl()}/functions/v1/extract-attachment-text`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${session.access_token}`,
      apikey: supabasePublishableKey || '',
    },
    body: JSON.stringify({
      fileName: asset.name,
      mimeType: asset.mimeType,
      base64,
    }),
  });

  if (!response.ok) {
    return null;
  }

  const payload = await response.json() as { text?: string };
  const text = normalizeWhitespace(payload.text ?? '');
  return text ? truncate(text, MAX_EMBEDDED_FILE_CHARS) : null;
}

function buildFileAttachment(asset: DocumentPickerAsset): MessageAttachment {
  return {
    type: 'file',
    uri: asset.uri,
    mimeType: asset.mimeType,
    fileName: asset.name,
    size: asset.size,
    extractionStatus: 'unavailable',
  };
}

function buildImageAttachment(asset: DocumentPickerAsset): MessageAttachment {
  return {
    type: 'image',
    uri: asset.uri,
    mimeType: asset.mimeType,
    fileName: asset.name,
    extractionStatus: 'unavailable',
  };
}

export function formatAttachmentForModel(attachment: MessageAttachment) {
  const details = [
    attachment.fileName || 'image',
    attachment.mimeType ? `type=${attachment.mimeType}` : null,
    'size' in attachment && typeof attachment.size === 'number' ? `size=${attachment.size} bytes` : null,
  ].filter(Boolean).join(', ');

  if (attachment.type === 'image') {
    if (attachment.textContent?.trim()) {
      return [
        `[Attached image: ${details}]`,
        `Extracted text:\n${attachment.textContent.trim()}`,
      ].join('\n');
    }

    return `[Attached image: ${details}. Text extraction unavailable.]`;
  }

  if (attachment.textContent?.trim()) {
    return [
      `[Attached file: ${details}]`,
      attachment.textContent.trim(),
    ].join('\n');
  }

  return `[Attached file: ${details}. Text extraction unavailable.]`;
}

export async function createAttachmentFromAsset(asset: DocumentPickerAsset): Promise<MessageAttachment> {
  if (isVideoAsset(asset)) {
    throw new Error('Video uploads are not supported yet.');
  }

  const baseAttachment = isImageAsset(asset) ? buildImageAttachment(asset) : buildFileAttachment(asset);

  try {
    const localText = await extractTextLocally(asset);
    if (localText) {
      return {
        ...baseAttachment,
        textContent: localText,
        extractionStatus: 'ready',
      };
    }

    if (!requiresRemoteExtraction(asset)) {
      return baseAttachment;
    }

    const remoteText = await requestRemoteAttachmentExtraction(asset);
    if (!remoteText) {
      return {
        ...baseAttachment,
        extractionStatus: 'unavailable',
      };
    }

    return {
      ...baseAttachment,
      textContent: remoteText,
      extractionStatus: 'ready',
    };
  } catch (error) {
    console.warn('Failed to extract text from selected file:', error);
    return {
      ...baseAttachment,
      extractionStatus: 'failed',
    };
  }
}
