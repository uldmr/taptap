// The history page's two pure helpers, and the shape it reads from storage.

import assert from 'node:assert/strict';
import test from 'node:test';
import { requestsOf, whenOf } from '../src/history.js';

const PROMPT = `# Page annotations — Checkout

- page: \`https://example.com/checkout\`
- annotations: 2

## 1. input

- selector: \`#q\`

**Request:** Make the placeholder shorter.

## 2. button

- selector: \`[data-testid="submit"]\`

**Request:** Say "Find stays" and use the brand colour.
`;

test('requestsOf lists the requests in order', () => {
  assert.deepEqual(requestsOf(PROMPT), ['Make the placeholder shorter.', 'Say "Find stays" and use the brand colour.']);
});

test('requestsOf survives a prompt with no requests and junk input', () => {
  assert.deepEqual(requestsOf(''), []);
  assert.deepEqual(requestsOf(null), []);
  assert.deepEqual(requestsOf('# Page annotations\n\n- page: `x`'), []);
});

test('whenOf says today, yesterday, then the date', () => {
  const now = new Date('2026-03-05T15:00:00').getTime();
  const at = (iso) => new Date(iso).getTime();

  assert.match(whenOf(at('2026-03-05T14:03:00'), now), /^Today /);
  assert.match(whenOf(at('2026-03-04T09:12:00'), now), /^Yesterday /);
  assert.match(whenOf(at('2026-02-27T11:40:00'), now), /^27 Feb /);
});
