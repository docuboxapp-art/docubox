import assert from 'node:assert/strict';
import test from 'node:test';
import {
  startWorkspaceListNavigation,
  takeWorkspaceListNavigation,
  WORKSPACE_LIST_ENDPOINT,
} from '../src/lib/documents/workspace-list-request.ts';

test('the navigation hands one authenticated, non-cacheable read to the destination', async (t) => {
  const response = new Response('');
  const fetchMock = t.mock.method(globalThis, 'fetch', async () => response);

  startWorkspaceListNavigation('same-session');
  startWorkspaceListNavigation('same-session');

  assert.equal(fetchMock.mock.calls.length, 1);
  const [url, options] = fetchMock.mock.calls[0].arguments;
  assert.equal(url, `${WORKSPACE_LIST_ENDPOINT}?metadata=1`);
  assert.equal(options.headers.Authorization, 'Bearer same-session');
  assert.equal(options.cache, 'no-store');
  assert.equal(await takeWorkspaceListNavigation('same-session'), response);
  assert.equal(takeWorkspaceListNavigation('same-session'), undefined);
  assert.equal(options.signal.aborted, false);
});

test('a changed session discards the previous request', (t) => {
  const fetchMock = t.mock.method(globalThis, 'fetch', async () => new Response(''));

  startWorkspaceListNavigation('old-session');
  const [, { signal }] = fetchMock.mock.calls[0].arguments;

  assert.equal(takeWorkspaceListNavigation('new-session'), undefined);
  assert.equal(signal.aborted, true);
  assert.equal(takeWorkspaceListNavigation('old-session'), undefined);
});

test('an unclaimed navigation releases its response', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  const fetchMock = t.mock.method(globalThis, 'fetch', async () => new Response(''));

  startWorkspaceListNavigation('abandoned-navigation');
  t.mock.timers.tick(8_001);

  assert.equal(fetchMock.mock.calls[0].arguments[1].signal.aborted, true);
  assert.equal(takeWorkspaceListNavigation('abandoned-navigation'), undefined);
});

test('a transport failure leaves the destination free to perform its normal read', async (t) => {
  t.mock.method(globalThis, 'fetch', async () => {
    throw new TypeError('Network error');
  });

  startWorkspaceListNavigation('retry-session');

  assert.equal(await takeWorkspaceListNavigation('retry-session'), null);
});
