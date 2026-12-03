import { generateResponse } from './deepseek';

/**
 * Humanizes the given text to make it sound more natural and less like AI.
 * Focuses on increasing burstiness and perplexity.
 * @param text The AI-generated text to humanize
 * @returns The humanized text
 */
export async function humanizeText(text: string): Promise<string> {
    try {
        const systemPrompt = `You are a text humanizer. Your ONLY job is to rewrite the input text to make it undetectable as AI-generated content.
    
    Follow these strict rules:
    1. INCREASE BURSTINESS: Mix short, punchy sentences with longer, complex ones. Avoid uniform sentence length.
    2. INCREASE PERPLEXITY: Use unexpected vocabulary choices and varied sentence structures.
    3. REMOVE AI PATTERNS: 
       - Delete transition words like "Furthermore," "In conclusion," "Additionally," "It is important to note."
       - Remove bullet points unless absolutely necessary (convert to paragraph form).
       - Avoid perfect grammar if it sounds robotic; use casual phrasing where appropriate.
    4. KEEP THE MEANING: Do not change the core information or facts.
    5. TONE: Match the tone of the original text but make it sound like a real person wrote it.
    
    Output ONLY the rewritten text. Do not add any conversational filler like "Here is the rewritten text:".`;

        const messages = [
            { role: 'system' as const, content: systemPrompt },
            { role: 'user' as const, content: text }
        ];

        // We use the same generateResponse function but with a specialized prompt
        const humanizedResponse = await generateResponse(messages);
        return humanizedResponse;
    } catch (error) {
        console.error('Error humanizing text:', error);
        // Fallback to original text if humanization fails
        return text;
    }
}
