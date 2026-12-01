import { AUTH_SESSION_TIMEOUT_MS } from '../supabase/password-auth-fetch.ts';

export async function withSessionActionDeadline<T>(
  run: (signal: AbortSignal) => PromiseLike<T>
): Promise<T> {
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      const error = new DOMException('El servicio no respondió a tiempo.', 'TimeoutError');
      controller.abort(error);
      reject(error);
    }, AUTH_SESSION_TIMEOUT_MS);
  });

  try {
    return await Promise.race([run(controller.signal), timeout]);
  } finally {
    clearTimeout(timer);
  }
}
