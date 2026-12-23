import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fetchWithRetry } from "./retry";

let requestTimes: number[];

// Answers with each reply in turn, then keeps repeating the last one.
function serverReplies(...replies: (() => Response)[]) {
  vi.stubGlobal("fetch", async () => {
    const reply = replies[Math.min(requestTimes.length, replies.length - 1)];
    requestTimes.push(Date.now());
    return reply();
  });
}

const ok = () => new Response("fine");
const rateLimited = (headers = {}) => () => new Response("{}", { status: 429, headers });
const networkDown = () => {
  throw new TypeError("Failed to fetch");
};

// How long it waited before each retry.
function waits(): number[] {
  return requestTimes.slice(1).map((time, i) => time - requestTimes[i]);
}

async function run(): Promise<Response> {
  const promise = fetchWithRetry("https://example.test");
  promise.catch(() => undefined); // the caller checks errors after the timers have run
  await vi.runAllTimersAsync();
  return promise;
}

beforeEach(() => {
  requestTimes = [];
  vi.useFakeTimers();
  vi.spyOn(Math, "random").mockReturnValue(0); // no random extra unless a test asks for it
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("fetchWithRetry", () => {
  it("waits 1, 2, 4 then 8 seconds, then hands back the failure", async () => {
    serverReplies(rateLimited());
    const res = await run();
    expect(waits()).toEqual([1000, 2000, 4000, 8000]);
    expect(res.status).toBe(429);
  });

  it("stops as soon as a retry works", async () => {
    serverReplies(rateLimited(), ok);
    const res = await run();
    expect(res.status).toBe(200);
    expect(requestTimes).toHaveLength(2);
  });

  it("spreads retries out by adding random time, never removing it", async () => {
    vi.mocked(Math.random).mockReturnValueOnce(0.5).mockReturnValue(0.99);
    serverReplies(rateLimited());
    await run();
    const [first, ...rest] = waits();
    expect(first).toBeGreaterThan(1000);
    expect(first).toBeLessThan(1500);
    [2000, 4000, 8000].forEach((base, i) => {
      expect(rest[i]).toBeGreaterThan(base);
      expect(rest[i]).toBeLessThanOrEqual(base * 1.5);
    });
  });

  it("follows Retry-After instead of its own wait", async () => {
    serverReplies(rateLimited({ "Retry-After": "7" }), ok);
    await run();
    expect(waits()).toEqual([7000]);
  });

  it("falls back to its own wait when Retry-After isn't a number", async () => {
    serverReplies(rateLimited({ "Retry-After": "soon" }), ok);
    await run();
    expect(waits()).toEqual([1000]);
  });

  it("gives up when asked to wait more than a minute", async () => {
    serverReplies(rateLimited({ "Retry-After": "3600" }), ok);
    const res = await run();
    expect(res.status).toBe(429);
    expect(requestTimes).toHaveLength(1);
  });

  it("doesn't retry once the quota is used up, and leaves the body readable", async () => {
    serverReplies(() => Response.json({ error: { reason: "QUOTA_EXCEEDED" } }, { status: 429 }), ok);
    const res = await run();
    expect(requestTimes).toHaveLength(1);
    expect(await res.json()).toEqual({ error: { reason: "QUOTA_EXCEEDED" } });
  });

  it("retries server errors and dropped connections", async () => {
    serverReplies(() => new Response("", { status: 503 }), networkDown, ok);
    const res = await run();
    expect(res.status).toBe(200);
    expect(waits()).toEqual([1000, 2000]);
  });

  it("throws the network error if the connection never comes back", async () => {
    serverReplies(networkDown);
    await expect(run()).rejects.toThrow("Failed to fetch");
    expect(requestTimes).toHaveLength(5);
  });

  it("doesn't retry errors that waiting can't fix", async () => {
    serverReplies(() => new Response("", { status: 401 }), ok);
    const res = await run();
    expect(res.status).toBe(401);
    expect(requestTimes).toHaveLength(1);
  });
});
