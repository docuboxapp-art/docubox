export const WORKSPACE_LIST_ENDPOINT = '/api/documentos/read-bootstrap';

const NAVIGATION_HANDOFF_MS = 8_000;

type PendingWorkspaceList = {
  token: string;
  response: Promise<Response | null>;
  controller: AbortController;
  expiresAt: number;
  timer: ReturnType<typeof setTimeout>;
};

let pending: PendingWorkspaceList | undefined;

/** Start the destination's authenticated read when the user chooses Mi Espacio. */
export function startWorkspaceListNavigation(token: string) {
  const now = Date.now();
  if (pending?.token === token && now < pending.expiresAt) return;

  if (pending) {
    clearTimeout(pending.timer);
    pending.controller.abort();
  }

  const controller = new AbortController();
  const response = fetch(`${WORKSPACE_LIST_ENDPOINT}?metadata=1`, {
    headers: { Authorization: `Bearer ${token}` },
    cache: 'no-store',
    signal: controller.signal,
  }).catch(() => null);
  const timer = setTimeout(() => {
    if (pending?.controller !== controller) return;
    pending = undefined;
    controller.abort();
  }, NAVIGATION_HANDOFF_MS);
  pending = { token, response, controller, expiresAt: now + NAVIGATION_HANDOFF_MS, timer };
}

/** Transfer the response once, only to a page using the exact same token. */
export function takeWorkspaceListNavigation(token: string) {
  const request = pending;
  if (!request) return;

  pending = undefined;
  clearTimeout(request.timer);
  if (request.token !== token || Date.now() >= request.expiresAt) {
    request.controller.abort();
    return;
  }

  return request.response;
}
