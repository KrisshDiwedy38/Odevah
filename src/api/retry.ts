import { LONGEST_RETRY_AFTER_MS, RETRY_JITTER, RETRY_WAITS_MS } from "../config";

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

// Only ever adds time. Retrying sooner than Retry-After asks would just fail again.
function withJitter(ms: number): number {
  return ms * (1 + Math.random() * RETRY_JITTER);
}

// Null when the header is missing, or when the browser isn't allowed to read
// it (cross-origin responses hide it unless the server opts in).
function readRetryAfterMs(res: Response): number | null {
  const header = res.headers.get("Retry-After");
  if (!header) return null;
  const seconds = Number(header);
  return Number.isFinite(seconds) && seconds >= 0 ? seconds * 1000 : null;
}

// Spotify uses 429 both for "slow down" and for "your quota is used up". Its
// docs say not to retry the second kind.
async function isQuotaExceeded(res: Response): Promise<boolean> {
  const body = await res.clone().text();
  return body.includes("QUOTA_EXCEEDED");
}

// fetch() that waits and tries again on rate limits, server errors and network
// failures. Once the waits run out it returns the last bad response (or throws
// the last network error), so callers still check `res.ok`.
export async function fetchWithRetry(url: string, init: RequestInit = {}): Promise<Response> {
  for (let attempt = 0; ; attempt++) {
    const isLastAttempt = attempt === RETRY_WAITS_MS.length;
    let waitMs = RETRY_WAITS_MS[attempt];

    try {
      const res = await fetch(url, init);
      const canRetry = res.status === 429 || res.status >= 500;
      if (!canRetry || isLastAttempt) return res;

      if (res.status === 429) {
        if (await isQuotaExceeded(res)) return res;
        waitMs = readRetryAfterMs(res) ?? waitMs;
        if (waitMs > LONGEST_RETRY_AFTER_MS) return res;
      }
    } catch (err) {
      // An aborted request means nobody wants the result any more.
      if (init.signal?.aborted || isLastAttempt) throw err;
    }

    await sleep(withJitter(waitMs));
  }
}
