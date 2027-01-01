import test from 'node:test';
import assert from 'node:assert/strict';
import { MAX_PROMPT_LENGTH, validatePrompt } from './utils/validatePrompt.js';

test('rejects missing and non-string prompts', () => {
  assert.equal(validatePrompt(undefined).valid, false);
  assert.equal(validatePrompt(null).valid, false);
  assert.equal(validatePrompt('').valid, false);
  assert.equal(validatePrompt('   ').valid, false);
});

test('trims and returns a valid prompt', () => {
  assert.deepEqual(validatePrompt('  a sunset  '), { valid: true, prompt: 'a sunset' });
});

test('accepts prompts at the maximum length', () => {
  const prompt = 'a'.repeat(MAX_PROMPT_LENGTH);
  assert.deepEqual(validatePrompt(prompt), { valid: true, prompt });
});

test('rejects prompts exceeding the maximum length', () => {
  const result = validatePrompt('a'.repeat(MAX_PROMPT_LENGTH + 1));
  assert.equal(result.valid, false);
  assert.match(result.error, /1000 characters/);
});
