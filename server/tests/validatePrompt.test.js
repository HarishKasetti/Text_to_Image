import test from 'node:test';
import assert from 'node:assert/strict';
import { validatePrompt, MAX_PROMPT_LENGTH } from '../utils/validatePrompt.js';

test('rejects missing, non-string and whitespace-only prompts', () => {
    for (const value of [undefined, null, 42, '', '   ']) {
        assert.equal(validatePrompt(value).valid, false);
    }
});

test('trims a valid prompt', () => {
    assert.deepEqual(validatePrompt('  a red kite  '), {
        valid: true,
        prompt: 'a red kite'
    });
});

test('accepts the maximum prompt length', () => {
    assert.equal(validatePrompt('a'.repeat(MAX_PROMPT_LENGTH)).valid, true);
});

test('rejects prompts longer than the maximum', () => {
    assert.equal(validatePrompt('a'.repeat(MAX_PROMPT_LENGTH + 1)).valid, false);
});
