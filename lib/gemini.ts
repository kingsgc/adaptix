import { GoogleGenerativeAI } from '@google/generative-ai';

// Get the API key from environment variables
const GEMINI_API_KEY = process.env.EXPO_PUBLIC_GEMINI_API_KEY;

if (!GEMINI_API_KEY) {
  throw new Error('Missing EXPO_PUBLIC_GEMINI_API_KEY in environment variables');
}

// Initialize the Gemini API with the API key
const genAI = new GoogleGenerativeAI(GEMINI_API_KEY);

// Initialize the model with the free tier model
const model = genAI.getGenerativeModel({ 
  model: 'gemini-1.0-pro',
  generationConfig: {
    temperature: 0.7,
    topP: 0.8,
    topK: 32,
    maxOutputTokens: 1024,
  }
});

/**
 * Generates a response from the Gemini API
 * @param prompt The user's input prompt
 * @returns A promise that resolves to the generated response
 */
export async function generateResponse(prompt: string): Promise<string> {
  try {
    if (!prompt.trim()) {
      throw new Error('Prompt cannot be empty');
    }

    const result = await model.generateContent({
      contents: [{
        role: 'user',
        parts: [{ text: prompt }]
      }]
    });
    
    const response = await result.response;
    return response.text();
  } catch (error) {
    console.error('Error generating response:', error);
    return 'Sorry, I encountered an error. Please try again later.';
  }
}
