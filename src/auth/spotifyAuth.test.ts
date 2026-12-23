import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { TokenSet } from "./tokenStore";

const TOKENS_KEY = "odevah_tokens";
let requests: URLSearchParams[];
let reply: () => Response;

function fakeStorage(items: Record<string, string>) {
  const map = new Map(Object.entries(items));
  return {
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => void map.set(key, value),
    removeItem: (key: string) => void map.delete(key),
  };
}

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
const savedTokens = () => JSON.parse(sessionStorage.getItem(TOKENS_KEY)!) as TokenSet;

// The module reads the address as it loads, so each test loads a fresh copy.
async function loadAuth(minutesLeft: number | null, address = "") {
  const tokens = { accessToken: "old", refreshToken: "refresh1", expiresAt: Date.now() + (minutesLeft ?? 0) * 60_000 };
  vi.stubGlobal("localStorage", fakeStorage({ odevah_client_id: "client" }));
  vi.stubGlobal(
    "sessionStorage",
    fakeStorage({
      odevah_pkce_verifier: "verifier",
      odevah_login_purpose: "reconnect",
      ...(minutesLeft === null ? {} : { [TOKENS_KEY]: JSON.stringify(tokens) }),
    }),
  );
  vi.stubGlobal("window", {
    location: { search: address, origin: "http://127.0.0.1:5173" },
    history: { replaceState: vi.fn() },
  });
  vi.resetModules();
  return import("./spotifyAuth");
}

beforeEach(() => {
  requests = [];
  reply = () => json({ access_token: "new", refresh_token: "refresh2", expires_in: 3600 });
  vi.stubGlobal("fetch", async (_url: string, init: RequestInit) => {
    requests.push(new URLSearchParams(init.body as URLSearchParams));
    return reply();
  });
});
afterEach(() => vi.unstubAllGlobals());

describe("getAccessToken", () => {
  it("uses the saved token while it's still good", async () => {
    const auth = await loadAuth(30);
    expect(await auth.getAccessToken()).toBe("old");
    expect(requests).toHaveLength(0);
  });

  it("refreshes a minute before the token runs out", async () => {
    const auth = await loadAuth(0.5);
    expect(await auth.getAccessToken()).toBe("new");
    expect(savedTokens()).toMatchObject({ accessToken: "new", refreshToken: "refresh2" });
  });

  it("sends one refresh when several requests need it at once", async () => {
    const auth = await loadAuth(-5);
    const tokens = await Promise.all([auth.getAccessToken(), auth.getAccessToken(), auth.getAccessToken()]);
    expect(tokens).toEqual(["new", "new", "new"]);
    expect(requests).toHaveLength(1);
  });

  it("keeps the old refresh token when Spotify doesn't send a new one", async () => {
    reply = () => json({ access_token: "new", expires_in: 3600 });
    const auth = await loadAuth(-5);
    await auth.getAccessToken();
    expect(savedTokens().refreshToken).toBe("refresh1");
  });

  it("asks for a new login when Spotify turns the refresh down", async () => {
    reply = () => json({ error: "invalid_grant" }, 400);
    const auth = await loadAuth(-5);
    await expect(auth.getAccessToken()).rejects.toBeInstanceOf(auth.LoginNeededError);
  });

  it("asks for a new login when there's no token at all", async () => {
    const auth = await loadAuth(null);
    await expect(auth.getAccessToken()).rejects.toBeInstanceOf(auth.LoginNeededError);
  });

  it("can refresh again after one failed", async () => {
    reply = () => json({}, 400);
    const auth = await loadAuth(-5);
    await expect(auth.getAccessToken()).rejects.toThrow();
    reply = () => json({ access_token: "second", refresh_token: "r", expires_in: 3600 });
    expect(await auth.getAccessToken()).toBe("second");
  });
});

describe("loginReturn", () => {
  it("swaps the code for tokens and cleans the address", async () => {
    const auth = await loadAuth(null, "?code=abc");
    await auth.loginReturn!.finished;
    expect(auth.loginReturn!.purpose).toBe("reconnect");
    expect(Object.fromEntries(requests[0])).toMatchObject({ code: "abc", code_verifier: "verifier" });
    expect(savedTokens().accessToken).toBe("new");
    expect(window.history.replaceState).toHaveBeenCalledWith({}, "", "/");
  });

  it("fails when the user said no to Spotify", async () => {
    const auth = await loadAuth(null, "?error=access_denied");
    await expect(auth.loginReturn!.finished).rejects.toThrow("access_denied");
    expect(requests).toHaveLength(0);
  });

  it("is empty on a normal visit", async () => {
    expect((await loadAuth(null)).loginReturn).toBeNull();
  });
});
