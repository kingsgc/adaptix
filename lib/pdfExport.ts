import * as FileSystem from 'expo-file-system/legacy';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import { Character, StoredMessage } from './types';

function escapeHtml(value: string) {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function renderRichText(value: string) {
  return escapeHtml(value).replace(/\n/g, '<br>');
}

function sanitizeFilename(value: string) {
  return value.replace(/[^a-z0-9-_]+/gi, '-').replace(/-+/g, '-').replace(/(^-|-$)/g, '').toLowerCase();
}

function buildAttachmentSummary(message: StoredMessage) {
  if (!message.attachments?.length) return '';

  const items = message.attachments.map((attachment) => {
    const meta = [
      attachment.fileName ?? 'image',
      attachment.mimeType ?? null,
      'size' in attachment && typeof attachment.size === 'number' ? `${attachment.size} bytes` : null,
    ].filter(Boolean).join(' · ');

    const extracted = attachment.textContent?.trim()
      ? `<div class="attachment-text">${renderRichText(attachment.textContent.trim())}</div>`
      : '';

    return `<div class="attachment-item"><div class="attachment-title">${escapeHtml(meta || 'Attachment')}</div>${extracted}</div>`;
  }).join('');

  return `<div class="attachment-block"><div class="section-label">Attachments</div>${items}</div>`;
}

function buildMessageCard(message: StoredMessage, index: number) {
  const roleLabel = message.role === 'user' ? 'You' : 'Assistant';
  const roleClass = message.role === 'user' ? 'user' : 'assistant';
  return `
    <section class="message-card ${roleClass}">
      <div class="message-meta">
        <span class="role-pill ${roleClass}">${escapeHtml(roleLabel)}</span>
        <span class="message-index">Message ${index + 1}</span>
        <span class="message-time">${new Date(message.createdAt).toLocaleString()}</span>
      </div>
      <div class="message-content">${renderRichText(message.content)}</div>
      ${buildAttachmentSummary(message)}
    </section>
  `;
}

function buildPdfHtml({
  title,
  subtitle,
  accentColor,
  sections,
}: {
  title: string;
  subtitle: string;
  accentColor: string;
  sections: string;
}) {
  return `
    <html>
      <head>
        <meta charset="utf-8" />
        <style>
          body {
            margin: 0;
            font-family: "Helvetica Neue", Helvetica, Arial, sans-serif;
            background: #f4f7fb;
            color: #0f172a;
          }
          .page {
            padding: 28px;
          }
          .hero {
            border-radius: 28px;
            padding: 28px;
            background:
              radial-gradient(circle at top right, ${accentColor}22, transparent 34%),
              linear-gradient(135deg, #ffffff 0%, #edf4ff 100%);
            border: 1px solid #dbe4f0;
            box-shadow: 0 18px 40px rgba(15, 23, 42, 0.08);
          }
          .brand {
            font-size: 11px;
            font-weight: 800;
            letter-spacing: 1.4px;
            text-transform: uppercase;
            color: #64748b;
          }
          .title {
            margin: 10px 0 6px;
            font-size: 28px;
            font-weight: 800;
            color: #0f172a;
          }
          .subtitle {
            margin: 0;
            font-size: 14px;
            line-height: 1.6;
            color: #475569;
          }
          .meta-row {
            display: flex;
            flex-wrap: wrap;
            gap: 8px;
            margin-top: 18px;
          }
          .meta-chip {
            display: inline-block;
            padding: 7px 12px;
            border-radius: 999px;
            border: 1px solid #d7dfeb;
            background: #ffffff;
            font-size: 11px;
            font-weight: 700;
            color: #334155;
          }
          .content {
            margin-top: 22px;
          }
          .message-card {
            margin-top: 14px;
            border-radius: 24px;
            padding: 18px 18px 16px;
            border: 1px solid #dbe4f0;
            background: #ffffff;
          }
          .message-card.user {
            background: linear-gradient(180deg, ${accentColor}, ${accentColor}dd);
            color: #ffffff;
            border-color: transparent;
          }
          .message-meta {
            margin-bottom: 12px;
            font-size: 11px;
            display: flex;
            flex-wrap: wrap;
            gap: 8px;
            align-items: center;
          }
          .role-pill {
            display: inline-block;
            padding: 6px 10px;
            border-radius: 999px;
            font-weight: 800;
            letter-spacing: 0.4px;
            text-transform: uppercase;
          }
          .role-pill.user {
            background: rgba(255,255,255,0.18);
            color: #ffffff;
          }
          .role-pill.assistant {
            background: ${accentColor}14;
            color: ${accentColor};
          }
          .message-index,
          .message-time {
            color: inherit;
            opacity: 0.78;
          }
          .message-content {
            font-size: 15px;
            line-height: 1.7;
            white-space: normal;
            word-break: break-word;
          }
          .attachment-block {
            margin-top: 14px;
            padding-top: 12px;
            border-top: 1px solid rgba(148, 163, 184, 0.22);
          }
          .section-label {
            font-size: 10px;
            font-weight: 800;
            letter-spacing: 1px;
            text-transform: uppercase;
            opacity: 0.72;
            margin-bottom: 8px;
          }
          .attachment-item {
            margin-top: 8px;
            padding: 10px 12px;
            border-radius: 16px;
            background: rgba(148, 163, 184, 0.08);
          }
          .attachment-title {
            font-size: 12px;
            font-weight: 700;
            margin-bottom: 4px;
          }
          .attachment-text {
            font-size: 12px;
            line-height: 1.6;
            opacity: 0.9;
          }
          .footer {
            margin-top: 18px;
            font-size: 11px;
            color: #64748b;
            text-align: center;
          }
        </style>
      </head>
      <body>
        <div class="page">
          <header class="hero">
            <div class="brand">Adaptix AI Export</div>
            <h1 class="title">${escapeHtml(title)}</h1>
            <p class="subtitle">${escapeHtml(subtitle)}</p>
            <div class="meta-row">
              <span class="meta-chip">Generated ${escapeHtml(new Date().toLocaleString())}</span>
            </div>
          </header>
          <main class="content">${sections}</main>
          <footer class="footer">Prepared by Adaptix AI</footer>
        </div>
      </body>
    </html>
  `;
}

async function printAndSharePdf(html: string, filenameBase: string) {
  const { uri } = await Print.printToFileAsync({ html });
  const outputUri = `${FileSystem.cacheDirectory || FileSystem.documentDirectory}${sanitizeFilename(filenameBase)}.pdf`;
  await FileSystem.copyAsync({ from: uri, to: outputUri });
  await Sharing.shareAsync(outputUri, { UTI: '.pdf', mimeType: 'application/pdf' });
}

export async function shareMessagePdf({
  message,
  character,
}: {
  message: StoredMessage;
  character: Character;
}) {
  const html = buildPdfHtml({
    title: `${character.name} response`,
    subtitle: `${character.role} · Styled single-message export`,
    accentColor: character.color,
    sections: buildMessageCard(message, 0),
  });

  await printAndSharePdf(html, `${character.name}-${message.role}-${new Date(message.createdAt).toISOString().slice(0, 10)}`);
}

export async function shareConversationPdf({
  messages,
  character,
}: {
  messages: StoredMessage[];
  character: Character;
}) {
  const filteredMessages = messages.filter((message) => message.role === 'user' || message.role === 'assistant');
  const html = buildPdfHtml({
    title: `${character.name} conversation`,
    subtitle: `${character.role} · Full chat transcript export`,
    accentColor: character.color,
    sections: filteredMessages.map((message, index) => buildMessageCard(message, index)).join(''),
  });

  await printAndSharePdf(html, `${character.name}-conversation-${new Date().toISOString().slice(0, 10)}`);
}
