import test from 'node:test';
import assert from 'node:assert/strict';
import { childInput } from './native-child/pi.mjs';

test('parent messages and catalog descriptions cannot prove child instruction loading', () => {
  const parent = {
    messages: [{ role: 'user', content: 'challenge secret' }],
    tools: [{ description: 'secret' }],
  };
  assert.equal(childInput(parent, 'challenge', 'secret'), false);
  assert.equal(
    childInput(
      {
        messages: [
          { role: 'system', content: 'secret' },
          { role: 'user', content: 'challenge' },
        ],
      },
      'challenge',
      'secret',
    ),
    true,
  );
});

test('skill evidence binds the private file marker to a child tool result', async () => {
  const { childRead } = await import('./native-child/pi.mjs');
  const input = {
    messages: [
      { role: 'system', content: 'private' },
      { role: 'user', content: 'work' },
      { role: 'tool', content: 'read-marker' },
    ],
  };
  assert.equal(childRead(input, 'work', 'private', 'read-marker'), true);
  assert.equal(childRead(input, 'wrong', 'private', 'read-marker'), false);
  assert.equal(childRead(input, 'work', 'private', 'other-marker'), false);
  assert.equal(
    childRead(
      {
        ...input,
        messages: [
          ...input.messages.slice(0, 2),
          { role: 'assistant', content: 'read-marker' },
        ],
      },
      'work',
      'private',
      'read-marker',
    ),
    false,
  );
});
