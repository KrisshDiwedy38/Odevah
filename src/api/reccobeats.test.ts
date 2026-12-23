import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { lookUpFeatures, type AudioFeatures } from "./reccobeats";

const ids = (count: number) => Array.from({ length: count }, (_, i) => `song${i}`);

// Each song gets its own tempo, so a mixed-up match shows as a wrong number.
const tempoOf = (id: string) => 60 + Number(id.replace("song", ""));

function entry(id: string, values: object = {}) {
  return {
    id: "reccobeats-own-id",
    href: `https://open.spotify.com/track/${id}`,
    tempo: tempoOf(id),
    energy: 0.7,
    danceability: 0.6,
    valence: 0.5,
    speechiness: 0.04,
    instrumentalness: 0,
    ...values,
  };
}

let requests: string[][];

function serverAnswers(answer: (ids: string[]) => Response | Promise<Response>) {
  vi.stubGlobal("fetch", async (url: string) => {
    const asked = new URL(url).searchParams.get("ids")!.split(",");
    requests.push(asked);
    return answer(asked);
  });
}

async function lookUp(spotifyIds: string[]) {
  const found = new Map<string, AudioFeatures>();
  const notFound: string[] = [];
  const failed: string[] = [];
  const promise = lookUpFeatures(
    spotifyIds,
    async (result) => {
      result.found.forEach((features, id) => found.set(id, features));
      notFound.push(...result.notFound);
      failed.push(...result.failed);
    },
    new AbortController().signal,
  );
  await vi.runAllTimersAsync();
  await promise;
  return { found, notFound: notFound.sort(), failed: failed.sort() };
}

beforeEach(() => {
  requests = [];
  vi.useFakeTimers();
  vi.spyOn(console, "warn").mockImplementation(() => undefined);
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("lookUpFeatures", () => {
  it("matches by Spotify ID when results are reordered and some are missing", async () => {
    serverAnswers(() => Response.json({ content: [entry("song3"), entry("song0")] }));
    const { found, notFound, failed } = await lookUp(ids(4));
    expect(found.get("song0")?.tempo).toBe(60);
    expect(found.get("song3")?.tempo).toBe(63);
    expect(found.size).toBe(2);
    expect(notFound).toEqual(["song1", "song2"]);
    expect(failed).toEqual([]);
  });

  it("asks for every song once, at most 40 per request and 2 or 3 requests at a time", async () => {
    let active = 0;
    let mostAtOnce = 0;
    serverAnswers(async (asked) => {
      mostAtOnce = Math.max(mostAtOnce, ++active);
      await new Promise((resolve) => setTimeout(resolve, 100));
      active--;
      return Response.json({ content: asked.map((id) => entry(id)) });
    });
    const { found } = await lookUp(ids(205));
    expect(requests.flat().sort()).toEqual(ids(205).sort());
    expect(Math.max(...requests.map((r) => r.length))).toBe(40);
    expect(mostAtOnce).toBeGreaterThanOrEqual(2);
    expect(mostAtOnce).toBeLessThanOrEqual(3);
    expect(found.size).toBe(205);
  });

  it("marks only a rate-limited batch as failed, never as not found", async () => {
    serverAnswers((asked) =>
      asked.includes("song50")
        ? new Response("{}", { status: 429 })
        : Response.json({ content: asked.filter((id) => id !== "song5").map((id) => entry(id)) }),
    );
    const { found, notFound, failed } = await lookUp(ids(120));
    expect(failed).toEqual(ids(80).slice(40).sort());
    expect(notFound).toEqual(["song5"]);
    expect(found.size).toBe(79);
    expect(requests.filter((r) => r.includes("song50"))).toHaveLength(5); // 1 try + 4 retries
  });

  it("recovers a batch that works on a retry", async () => {
    let tries = 0;
    serverAnswers((asked) =>
      ++tries < 3 ? new Response("{}", { status: 429 }) : Response.json({ content: asked.map((id) => entry(id)) }),
    );
    const { found, failed } = await lookUp(ids(3));
    expect(found.size).toBe(3);
    expect(failed).toEqual([]);
  });

  it("marks songs as failed, not missing, when a 200 response is unreadable", async () => {
    serverAnswers(() => new Response("<html>oops</html>"));
    const { notFound, failed } = await lookUp(ids(2));
    expect(failed).toEqual(["song0", "song1"]);
    expect(notFound).toEqual([]);
  });

  it("keeps a song with missing values, and doesn't confuse 0 with missing", async () => {
    serverAnswers(() =>
      Response.json({ content: [entry("song0", { tempo: undefined, valence: null, instrumentalness: 0 })] }),
    );
    const { found, notFound } = await lookUp(ids(1));
    expect(found.get("song0")).toEqual({
      tempo: null,
      energy: 0.7,
      danceability: 0.6,
      valence: null,
      speechiness: 0.04,
      instrumentalness: 0,
    });
    expect(notFound).toEqual([]);
  });
});
