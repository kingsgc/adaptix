import { ImageAttachment } from './types';

const OPENROUTER_API_KEY = process.env.EXPO_PUBLIC_DEEPSEEK_API_KEY;
const OPENROUTER_URL = 'https://openrouter.ai/api/v1/chat/completions';
const TEXT_MODEL = 'deepseek/deepseek-chat';
const VISION_MODEL = 'google/gemini-2.5-flash';

type TextMessage = { role: string; content: string };
type VisionMessage = {
  role: string;
  content: Array<
    | { type: 'text'; text: string }
    | { type: 'image_url'; image_url: { url: string } }
  >;
};

async function runOpenRouterRequest(body: Record<string, unknown>, onChunk?: (chunk: string) => void) {
  if (!OPENROUTER_API_KEY) {
    throw new Error('Client-side model access is disabled. Use the server AI gateway instead.');
  }

  const response = await fetch(OPENROUTER_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${OPENROUTER_API_KEY}`,
      'HTTP-Referer': 'https://adaptix-ai.app',
      'X-Title': 'AdaptixAI',
    },
    body: JSON.stringify(body),
  });

  console.log(`[DeepSeek] Request started: ${body.model}. Stream: ${body.stream}`);
  console.log(`[DeepSeek] Response status: ${response.status}`);
  const contentType = response.headers.get('Content-Type') || '';
  console.log(`[DeepSeek] Content-Type: ${contentType}`);

  if (!response.ok) {
    let errorMessage = 'Failed to generate response';
    try {
      const text = await response.text();
      
      // Detect Cloudflare/OpenRouter 500/HTML outages
      if (response.status >= 500 || text.includes('<html>') || text.includes('<!DOCTYPE')) {
        errorMessage = 'THE AI SERVICE IS CURRENTLY OVERLOADED. Please try re-sending your message in a few moments.';
      } else {
        try {
          const errorData = JSON.parse(text) as { error?: { message?: string } };
          errorMessage = errorData.error?.message || errorMessage;
        } catch {
          errorMessage = text || errorMessage;
        }
      }
    } catch {
      // fallback
    }
    console.error('API Error:', errorMessage);
    throw new Error(errorMessage);
  }

  const isStreamResponse = contentType.includes('text/event-stream');
  console.log(`[DeepSeek] isStreamResponse: ${isStreamResponse}. Body present: ${!!response.body}`);

  if (body.stream && onChunk && response.body) {
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let fullText = '';
    let buffer = '';
    
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      
      const chunk = decoder.decode(value, { stream: true });
      buffer += chunk;
      
      const lines = buffer.split('\n');
      buffer = lines.pop() || '';
      
      for (const line of lines) {
        const trimmed = line.trim();
        // Skip SSE comments/keep-alive lines and empty lines
        if (!trimmed || trimmed.startsWith(':')) continue;
        
        if (trimmed.startsWith('data: ')) {
          const dataStr = trimmed.slice(6).trim();
          if (dataStr === '[DONE]') continue;
          
          try {
            const data = JSON.parse(dataStr);
            const content = data.choices?.[0]?.delta?.content || '';
            if (content) {
              if (fullText === '') console.log('[DeepSeek] First chunk received');
              fullText += content;
              onChunk(content);
            }
          } catch (e) {
            // Ignore parse errors for truly incomplete/garbage data
          }
        }
      }
    }
    console.log(`[DeepSeek] Stream complete. Total length: ${fullText.length} chars.`);
    return fullText.trim();
  }

  // If we are here and it's a stream response, it means we don't have a stream body 
  // or onChunk wasn't provided, so we read the whole thing as text.
  if (isStreamResponse) {
    const text = await response.text();
    const lines = text.split('\n');
    let collectedText = '';
    for (const line of lines) {
      const trimmed = line.trim();
      if (trimmed.startsWith('data: ')) {
        const dataStr = trimmed.slice(6).trim();
        if (dataStr === '[DONE]') continue;
        try {
          const data = JSON.parse(dataStr);
          collectedText += data.choices?.[0]?.message?.content || data.choices?.[0]?.delta?.content || '';
        } catch (e) { /* ignore */ }
      }
    }
    return collectedText.trim();
  }

  try {
    const data = await response.json() as { choices?: Array<{ message?: { content?: string } }> };
    return data.choices?.[0]?.message?.content?.trim() || "I'm not sure how to respond to that.";
  } catch (e) {
    console.error('Failed to parse final JSON response:', e);
    throw new Error('Received unexpected non-JSON response from AI service.');
  }
}

/**
 * Generates a response using OpenRouter API with conversation history
 */
export async function generateResponse(
  messages: TextMessage[],
  retryCount = 0
): Promise<string> {
  if (!OPENROUTER_API_KEY) {
    throw new Error('Client-side model access is disabled. Use the server AI gateway instead.');
  }

  try {
    return await runOpenRouterRequest({
      model: TEXT_MODEL,
      messages,
      temperature: 0.45,
      max_tokens: 700,
      top_p: 1,
      frequency_penalty: 0,
      presence_penalty: 0,
    });
  } catch (error) {
    console.error('API request failed:', error);

    if (retryCount < 3) {
      const delay = Math.pow(2, retryCount) * 1000;
      console.log(`Retrying in ${delay}ms... (${retryCount + 1}/3)`);
      await new Promise(resolve => setTimeout(resolve, delay));
      return generateResponse(messages, retryCount + 1);
    }

    throw error;
  }
}

/**
 * Generates a streaming response using OpenRouter API
 */
export async function generateResponseStream(
  messages: TextMessage[],
  onChunk: (chunk: string) => void,
  retryCount = 0
): Promise<string> {
  if (!OPENROUTER_API_KEY) {
    throw new Error('Client-side model access is disabled. Use the server AI gateway instead.');
  }

  try {
    return await runOpenRouterRequest({
      model: TEXT_MODEL,
      messages,
      stream: true,
      temperature: 0.45,
      max_tokens: 700,
    }, onChunk);
  } catch (error) {
    if (retryCount < 3) {
      await new Promise(resolve => setTimeout(resolve, 1000));
      return generateResponseStream(messages, onChunk, retryCount + 1);
    }
    throw error;
  }
}

export async function generateVisionResponse(
  messages: TextMessage[],
  image: ImageAttachment,
  retryCount = 0
): Promise<string> {
  if (!OPENROUTER_API_KEY) {
    throw new Error('Client-side model access is disabled. Use the server AI gateway instead.');
  }

  if (!image.base64) {
    throw new Error('Image data is missing.');
  }

  const priorMessages = messages.slice(0, -1).map<VisionMessage>((message) => ({
    role: message.role,
    content: [{ type: 'text', text: message.content || '[User shared an image]' }],
  }));

  const latestMessage = messages[messages.length - 1];
  const dataUrl = `data:${image.mimeType || 'image/jpeg'};base64,${image.base64}`;

  const visionMessages: VisionMessage[] = [
    ...priorMessages,
    {
      role: latestMessage.role,
      content: [
        { type: 'text', text: latestMessage.content || 'Please analyze this image carefully and reply in text only.' },
        { type: 'image_url', image_url: { url: dataUrl } },
      ],
    },
  ];

  try {
    return await runOpenRouterRequest({
      model: VISION_MODEL,
      messages: visionMessages,
      temperature: 0.35,
      max_tokens: 900,
      top_p: 1,
      frequency_penalty: 0,
      presence_penalty: 0,
    });
  } catch (error) {
    console.error('Vision API request failed:', error);

    if (retryCount < 2) {
      const delay = Math.pow(2, retryCount) * 1000;
      console.log(`Retrying vision request in ${delay}ms... (${retryCount + 1}/2)`);
      await new Promise(resolve => setTimeout(resolve, delay));
      return generateVisionResponse(messages, image, retryCount + 1);
    }

    throw error;
  }
}
