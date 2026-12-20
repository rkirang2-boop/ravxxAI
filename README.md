# ravxxAI

ravxxAI is a simple ChatGPT-style AI chatbot web app you can run on your own computer.  
It has a chat screen, chat history (saved in your browser), and a small local server that connects to Google Gemini.

## What it does

- Lets you chat with an AI in a clean chat interface
- Saves your chat history in your browser (localStorage)
- Keeps your Gemini API key on your computer in a `.env` file (not in the browser code)

## What you need

- [Node.js](https://nodejs.org/) installed
- A Gemini API key from Google AI Studio

## How to run it locally (step by step)

### 1. Download this project
Put the project folder somewhere on your computer (for example: `C:\Users\ravik\ai-chatbot-interface`).

### 2. Create your `.env` file
1. In the project folder, find `.env.example`.
2. Make a copy of it and rename the copy to `.env`.
3. Open `.env` in Notepad.
4. Paste your Gemini API key after `GEMINI_API_KEY=`.
5. Save the file.

Example:

```env
GEMINI_API_KEY=YOUR_KEY_HERE
```

### 3. Start the app
Open PowerShell in the project folder and run:

```powershell
node server.js
```

### 4. Open ravxxAI in your browser
Go to:

```text
http://localhost:3000
```

Now you can start chatting.

## Important safety note

- **Do not share your API key.**
- **Do not upload your `.env` file to GitHub.**
- This project includes a `.gitignore` that ignores `.env` files so your key stays private.

## Project files

- `index.html` – the page layout
- `styles.css` – the design/styles
- `app.js` – the chat behavior in the browser
- `server.js` – the local server that talks to Gemini
- `.env.example` – example settings file (safe to share)
