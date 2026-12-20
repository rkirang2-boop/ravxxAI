# ravxxAI

ravxxAI — an all-in-one AI assistant built by Ravikiran.

## Live Demo

[https://ravxxai.onrender.com](https://ravxxai.onrender.com)

The demo runs on Render's Free tier in Singapore. After a period of inactivity, the first request can take 50 seconds or more while the service wakes up.

## Key Features

- Optional `APP_PASSWORD` access protection, with the entered password kept only in the current browser tab session.
- Gemini API integration through a small local server, with the API key kept in a local `.env` file rather than browser code.
- Default Gemini model: `gemini-3.5-flash-lite`.
- Automatic ordered model fallback on temporary errors, timeouts, and network errors. Default backup models: `gemini-3.6-flash`, `gemini-3.1-flash-lite`, and `gemini-3.8-flash`.
- Subtle UI notice when a backup model answers.
- Browser-local chat history using `localStorage`, with multiple chats that can be renamed, deleted, or cleared.
- Customizable ravxxAI system prompt, model, and temperature in Settings.
- Lightweight Markdown rendering with fenced code blocks and one-click code copy.
- Dark/light theme toggle, responsive mobile sidebar, suggestion chips, toast notifications, and stop-generation support.
- Health/status indicators for server connectivity, API key presence, and access-password requirement.

## Tech Stack

- **Runtime:** Node.js (`npm start` runs `node server.js`)
- **Backend:** Node built-in modules only — `http`, `fs`, `path`, and `https`
- **Frontend:** Vanilla HTML, CSS, and JavaScript (`index.html`, `styles.css`, `app.js`)
- **AI API:** Google Gemini `generateContent` REST endpoint over HTTPS
- **Browser storage:** `localStorage` for chats/settings/theme, `sessionStorage` for the per-tab access password
- **Dependencies:** No third-party npm dependencies declared in `package.json`

## Environment Variables

Create a local `.env` file in the project root. Replace placeholders with your own values; never commit the real file.

| Variable | Required | Placeholder | Purpose |
| --- | --- | --- | --- |
| `GEMINI_API_KEY` | Yes | `YOUR_GEMINI_API_KEY` | Gemini API key used by `server.js` |
| `GEMINI_MODEL` | No | `gemini-3.5-flash-lite` | Primary Gemini model |
| `GEMINI_FALLBACK_MODELS` | No | `gemini-3.6-flash,gemini-3.1-flash-lite,gemini-3.8-flash` | Ordered backup models |
| `APP_PASSWORD` | No | `CHANGE_ME` | Enables server-side access protection when set |
| `PORT` | No | `3000` | Port for the local server |

`.gitignore` keeps `.env` and `.env.*` out of Git, with `.env.example` explicitly allowed as a safe example file.

## Local Setup

1. Clone the repository:

   ```bash
   git clone https://github.com/rkirang2-boop/ravxxAI.git
   cd ravxxAI
   ```

2. Install dependencies:

   ```bash
   npm install
   ```

3. Create a `.env` file locally using the variables above, for example:

   ```env
   GEMINI_API_KEY=YOUR_GEMINI_API_KEY
   GEMINI_MODEL=gemini-3.5-flash-lite
   GEMINI_FALLBACK_MODELS=gemini-3.6-flash,gemini-3.1-flash-lite,gemini-3.8-flash
   APP_PASSWORD=CHANGE_ME
   PORT=3000
   ```

4. Start the app:

   ```bash
   npm start
   ```

5. Open the local app at:

   [http://localhost:3000](http://localhost:3000)

   `server.js` binds to `0.0.0.0` and uses port `3000` unless `PORT` is set.

## Deployment

Deploy as a **Render Web Service**:

- **Build command:** `npm install`
- **Start command:** `npm start`
- **Environment variables:** configure the same `.env` values in the Render dashboard
- **Auto-deploy:** enabled on pushes to `main`

## Browser-Local Storage

Chat history, active chat state, settings, and theme are stored in the user's browser with `localStorage`. There is no backend database. The Gemini API key stays server-side in `.env`, and the optional access password is kept in `sessionStorage` for the current browser tab.
