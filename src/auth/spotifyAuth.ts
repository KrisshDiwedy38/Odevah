import { buildAuthorizeUrl, getRedirectUri } from "./pkce";
import { fetchWithRetry } from "../api/retry";
import { saveTokens, loadTokens, clearTokens, isExpired, type TokenSet } from "./tokenStore";

const CLIENT_ID_KEY = "odevah_client_id";

export function getClientId(): string | null {
  return localStorage.getItem(CLIENT_ID_KEY);
}

export function setClientId(clientId: string): void {
  localStorage.setItem(CLIENT_ID_KEY, clientId.trim());
}

// The login has to be done again by the user. Anything else that goes wrong
// (no internet, Spotify being down) might fix itself.
export class LoginNeededError extends Error {}

// Why the user is being sent to Spotify, so the app knows what to say when they're back.
export type LoginPurpose = "connect" | "reconnect";
const PURPOSE_KEY = "odevah_login_purpose";

export async function login(purpose: LoginPurpose, chooseAccount = false): Promise<void> {
  sessionStorage.setItem(PURPOSE_KEY, purpose);
  const clientId = getClientId();
  if (!clientId) throw new Error("No Spotify Client ID set");
  window.location.assign(await buildAuthorizeUrl(clientId, chooseAccount));
}

export function logout(): void {
  clearTokens();
}

async function requestToken(body: URLSearchParams): Promise<TokenSet> {
  const res = await fetchWithRetry("https://accounts.spotify.com/api/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body,
  });
  // 400 and 401 mean Spotify turned the login down, so trying again won't help.
  if (res.status === 400 || res.status === 401) throw new LoginNeededError("Spotify needs you to log in again");
  if (!res.ok) throw new Error(`Spotify token request failed: ${res.status}`);
  const data = await res.json();
  return {
    accessToken: data.access_token,
    refreshToken: data.refresh_token,
    expiresAt: Date.now() + data.expires_in * 1000,
  };
}

async function finishLogin(code: string): Promise<void> {
  const verifier = sessionStorage.getItem("odevah_pkce_verifier");
  const clientId = getClientId();
  if (!verifier || !clientId) throw new Error("This login wasn't started here");

  const tokens = await requestToken(
    new URLSearchParams({
      grant_type: "authorization_code",
      code,
      redirect_uri: getRedirectUri(),
      client_id: clientId,
      code_verifier: verifier,
    }),
  );
  saveTokens(tokens);
  sessionStorage.removeItem("odevah_pkce_verifier");
}

// Present when Spotify has just sent the user back here.
export interface LoginReturn {
  purpose: LoginPurpose;
  finished: Promise<void>; // rejects if the login didn't work
}

// Spotify returns to /callback with ?code=... or, if the user said no, ?error=...
function readLoginReturn(): LoginReturn | null {
  const params = new URLSearchParams(window.location.search);
  const code = params.get("code");
  const error = params.get("error");
  if (!code && !error) return null;

  const purpose = sessionStorage.getItem(PURPOSE_KEY) === "reconnect" ? "reconnect" : "connect";
  window.history.replaceState({}, "", "/");
  const finished = code ? finishLogin(code) : Promise.reject(new Error(`Spotify login failed: ${error}`));
  finished.catch(() => undefined); // whoever awaits it handles the error
  return { purpose, finished };
}

// Read once, when the page loads. A code only works one time, and React runs
// effects twice in development, which would use it up and then fail.
export const loginReturn = readLoginReturn();

async function refresh(tokens: TokenSet): Promise<TokenSet> {
  const clientId = getClientId();
  if (!clientId) throw new Error("No Spotify Client ID set");
  const refreshed = await requestToken(
    new URLSearchParams({
      grant_type: "refresh_token",
      refresh_token: tokens.refreshToken,
      client_id: clientId,
    }),
  );
  // Spotify may omit refresh_token on refresh responses; keep the old one if so.
  const merged = { ...refreshed, refreshToken: refreshed.refreshToken || tokens.refreshToken };
  saveTokens(merged);
  return merged;
}

let refreshing: Promise<TokenSet> | null = null;

// Call this right before every Spotify request. Refreshes first if needed.
export async function getAccessToken(): Promise<string> {
  const tokens = loadTokens();
  if (!tokens) throw new LoginNeededError("Not logged in to Spotify");
  if (!isExpired(tokens)) return tokens.accessToken;

  // Callers that arrive during a refresh wait for the same one. Spotify can
  // replace the refresh token each time, so two at once could log the user out.
  refreshing ??= refresh(tokens).finally(() => (refreshing = null));
  return (await refreshing).accessToken;
}

export function hasLogin(): boolean {
  return loadTokens() !== null;
}
