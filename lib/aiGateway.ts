import Constants from 'expo-constants';
import { getVerifiedSession, supabasePublishableKey } from './supabase';

type GatewayContent = {
  role: 'user' | 'model';
  parts: Array<{ text: string }>;
};

type AiCompletionResult = {
  content: string;
  charged: boolean;
  model?: string;
  modelTier?: string;
  freeModelCount?: number;
};

type StreamCallbacks = {
  onToken: (delta: string) => void;
  onDone: (meta: { charged: boolean; model?: string; modelTier?: string; freeModelCount?: number }) => void;
  onError: (error: string) => void;
};

function getProjectUrl() {
  const configured =
    process.env.EXPO_PUBLIC_SUPABASE_URL ||
    (Constants.expoConfig?.extra?.supabaseUrl as string | undefined);

  if (!configured) {
    throw new Error('Missing EXPO_PUBLIC_SUPABASE_URL');
  }

  return configured.replace(/\/+$/, '');
}

export async function requestAiCompletion(requestBody: {
  characterId: string;
  systemInstruction: string;
  contents: GatewayContent[];
}): Promise<AiCompletionResult> {
  const session = await getVerifiedSession();
  if (!session?.access_token) {
    throw new Error('Not authenticated.');
  }

  const response = await fetch(`${getProjectUrl()}/functions/v1/chat-completion`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${session.access_token}`,
      apikey: supabasePublishableKey || '',
    },
    body: JSON.stringify(requestBody),
  });

  // Handle SSE streaming response
  const contentType = response.headers.get('Content-Type') || '';
  if (contentType.includes('text/event-stream')) {
    // Collect all tokens into a single result for non-streaming callers
    let fullContent = '';
    let meta: { charged?: boolean; model?: string; modelTier?: string; freeModelCount?: number } = {};

    await consumeSSEStream(response, {
      onToken: (delta) => { fullContent += delta; },
      onDone: (m) => { meta = m; },
      onError: (error) => { throw new Error(error); },
    });

    if (!fullContent) {
      throw new Error('AI gateway returned empty streaming response.');
    }

    return {
      content: fullContent,
      charged: meta.charged !== false,
      model: meta.model,
      modelTier: meta.modelTier,
      freeModelCount: meta.freeModelCount,
    };
  }

  // Fallback: non-streaming JSON response
  const rawText = await response.text();
  let responsePayload: { content?: string; charged?: boolean; error?: string; message?: string; model?: string; modelTier?: string; freeModelCount?: number } | null = null;

  try {
    responsePayload = rawText ? JSON.parse(rawText) : null;
  } catch {
    responsePayload = null;
  }

  if (!response.ok) {
    const message =
      responsePayload?.error ||
      responsePayload?.message ||
      rawText ||
      `Edge function failed with status ${response.status}.`;

    throw new Error(message);
  }

  if (!responsePayload?.content) {
    throw new Error(responsePayload?.error || 'AI gateway returned an empty response.');
  }

  return {
    content: responsePayload.content,
    charged: responsePayload.charged !== false,
    model: responsePayload.model,
    modelTier: responsePayload.modelTier,
    freeModelCount: responsePayload.freeModelCount,
  };
}

/**
 * Streaming AI completion. Calls `onToken` for each text delta as it arrives.
 * Returns the full accumulated content when done.
 */
export async function requestAiCompletionStreaming(
  requestBody: {
    characterId: string;
    systemInstruction: string;
    contents: GatewayContent[];
  },
  callbacks: StreamCallbacks,
): Promise<AiCompletionResult> {
  const session = await getVerifiedSession();
  if (!session?.access_token) {
    throw new Error('Not authenticated.');
  }

  const response = await fetch(`${getProjectUrl()}/functions/v1/chat-completion`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${session.access_token}`,
      apikey: supabasePublishableKey || '',
    },
    body: JSON.stringify(requestBody),
  });

  if (!response.ok) {
    // Non-streaming error response
    const rawText = await response.text();
    let payload: { error?: string; message?: string } | null = null;
    try { payload = rawText ? JSON.parse(rawText) : null; } catch { payload = null; }
    const message = payload?.error || payload?.message || rawText || `Edge function failed with status ${response.status}.`;
    throw new Error(message);
  }

  let fullContent = '';
  let meta: { charged?: boolean; model?: string; modelTier?: string; freeModelCount?: number } = {};

  await consumeSSEStream(response, {
    onToken: (delta) => {
      fullContent += delta;
      callbacks.onToken(delta);
    },
    onDone: (m) => {
      meta = m;
      callbacks.onDone(m);
    },
    onError: (error) => {
      callbacks.onError(error);
    },
  });

  if (!fullContent) {
    throw new Error('AI gateway returned empty streaming response.');
  }

  return {
    content: fullContent,
    charged: meta.charged !== false,
    model: meta.model,
    modelTier: meta.modelTier,
    freeModelCount: meta.freeModelCount,
  };
}

async function consumeSSEStream(response: Response, callbacks: StreamCallbacks): Promise<void> {
  if (!response.body) {
    throw new Error('No response body for SSE stream.');
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;

    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split('\n');
    buffer = lines.pop() || '';

    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed || !trimmed.startsWith('data: ')) continue;
      const jsonStr = trimmed.slice(6);
      if (jsonStr === '[DONE]') continue;

      try {
        const event = JSON.parse(jsonStr) as {
          type?: string;
          delta?: string;
          error?: string;
          charged?: boolean;
          model?: string;
          modelTier?: string;
          freeModelCount?: number;
        };

        if (event.type === 'delta' && event.delta) {
          callbacks.onToken(event.delta);
        } else if (event.type === 'done') {
          callbacks.onDone({
            charged: event.charged,
            model: event.model,
            modelTier: event.modelTier,
            freeModelCount: event.freeModelCount,
          });
        } else if (event.type === 'error' && event.error) {
          callbacks.onError(event.error);
        }
      } catch {
        // Skip malformed events
      }
    }
  }
}
