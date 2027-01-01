export const MAX_PROMPT_LENGTH = 1000;

export const validatePrompt = (value) => {
    if (typeof value !== 'string' || !value.trim()) {
        return { valid: false, error: 'Please provide a prompt for image generation' };
    }

    const prompt = value.trim();
    if (prompt.length > MAX_PROMPT_LENGTH) {
        return {
            valid: false,
            error: `Prompt must not exceed ${MAX_PROMPT_LENGTH} characters`
        };
    }

    return { valid: true, prompt };
};
