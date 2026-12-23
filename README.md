# Odevah

Music that fits your work. Odevah turns your own Spotify songs into a playlist for each work session, so you don't have to pick music before you start.

It doesn't recommend new music. It uses your Liked Songs and the playlists you own, and gets better at picking from them as you use it.

![Setting up a session](.github/images/new-session.png)

## How it works

1. **Pick your work and length.** Coding, Study, Creative or Background, from 5 minutes to 4 hours.
2. **Pick a focus.** Deep is calmer with fewer vocals. Light is livelier.
3. **Check the playlist.** Every song says why it was picked. Don't like it? Regenerate the whole thing.
4. **Work.** The music follows an energy curve made for that kind of work. Near the end you can add 30 more minutes.

![A finished playlist](.github/images/review.png)

![A running session](.github/images/active-session.png)

*The songs in these pictures are made up.*

### What it learns

Skips, finished songs and replays all change what gets picked next. After a skip you can say why: too loud, lyrics, bored of it, or not now. Skip three in a row and it offers to switch to something livelier or calmer.

It's all plain rules, with no machine learning. The **What it learned** page lists everything it has picked up in plain words, and you can undo any of it or reset it all.

### Your data

There's no server. Your login, songs and history stay in your browser. The only things it talks to are Spotify, [ReccoBeats](https://reccobeats.com) (which gets song IDs and returns values like tempo and energy) and Google Fonts. **Settings > Disconnect** deletes your login, saved songs and everything it learned.

## Setup

You need **Spotify Premium**, a desktop browser and [Node.js](https://nodejs.org) 22.12 or newer.

Spotify limits shared apps to five people, so you make your own. It takes about five minutes, and you only do it once.

1. Start Odevah:

   ```bash
   npm install
   npm run dev
   ```

2. Open `http://127.0.0.1:5173`. Use that address and not `localhost`, because Spotify doesn't accept `localhost`.
3. Follow the steps on screen. They ask you to create an app in the [Spotify Developer Dashboard](https://developer.spotify.com/dashboard) with:
   - **Redirect URI:** `http://127.0.0.1:5173/callback`
   - **APIs:** Web API and Web Playback SDK
4. Paste in your app's **Client ID** and connect. No client secret is needed.

## Good to know

- Music plays in the Odevah tab, so closing the tab stops it. Open it again within 12 hours and the session carries on where it was.
- Spotify only shares the songs of playlists you own, so playlists you follow can't be used.
- Songs without data in ReccoBeats are left out. The Songs page shows how many.
- You log in to Spotify again after closing the browser tab.

## Development

React, TypeScript and Vite, with no backend.

| Command | What it does |
|---|---|
| `npm run dev` | Start the dev server |
| `npm run build` | Check types and build |
| `npm test` | Run the tests |
| `npm run lint` | Lint with oxlint |

| Folder | What's in it |
|---|---|
| `src/auth/` | Spotify login |
| `src/api/` | Requests to Spotify and ReccoBeats |
| `src/library/` | Builds the song pool from your library |
| `src/scoring/` | Scores songs and builds playlists |
| `src/learning/` | Learns from skips, finishes and replays |
| `src/session/` | Runs a session: player, clock, prompts |
| `src/storage/` | Saves settings and history in the browser |
| `src/app/`, `src/ui/` | Screens and what connects them |

Every number you might want to tune, like the energy curves and how fast it learns, is in `src/config.ts`.

## License

[MIT](LICENSE)
