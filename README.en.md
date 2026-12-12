<h1 align="center"><img src="public/mark.svg" width="32" alt=""> dupro</h1>
<p align="center"><strong>A real-time collaborative Python editor for pair programming and tutoring</strong><br>
Share a link, write Python together and see the same output in both browsers.</p>

<p align="center">
  <a href="https://dupro-production.up.railway.app/"><strong>Start a session ↗</strong></a> ·
  <a href="public/tasks.json">Python exercises</a> ·
  <a href="README.md">Русский</a>
</p>

[![A student selects the addition expression in dupro. The shared console shows 12 and a passing test.](docs/dupro.png)](https://dupro-production.up.railway.app/)

## Try a lesson

The interface and built-in exercises are in Russian. Both participants can edit and run code without an account or a local Python installation.

1. [Open a room](https://dupro-production.up.railway.app/) and click **Пригласить** (Invite). Send the copied link to your partner. Click your avatar to rename your cursor.
2. Press <kbd>Ctrl</kbd> + <kbd>Enter</kbd> or <kbd>⌘</kbd> + <kbd>Enter</kbd>. The example reads 7 and 5. Both participants see `12` and **✓ OK**.
3. Ask your partner to replace `a + b` with `a * b`. Watch their selection and live cursor, then run the code to compare the actual result (`35`) with the expected one (`12`).
4. Click the pencil to change the exercise to multiplication and set the expected output to `35`. Run the same code again.

> [!IMPORTANT]
> Anyone with the full room link can edit the code and exercise. Share it privately, review code before running it and copy your work before leaving. Rooms can disappear when the server restarts or sleeps.

## Exercises and feedback

**Шаблоны** (Templates) offers addition, parity, maximum of three numbers, countdown and palindrome detection. The first exercise includes a working solution. The others include starter code.

Choose **Создать задачу** (Create exercise) to set instructions, standard input, expected output and optional starter code. The editor asks before replacing an existing solution.

Each exercise has one visible test. Read input with `input()` or `sys.stdin`. The checker ignores trailing whitespace at the end of the entire output. Both participants see a pass, an output comparison or an error. Each run has a 5-second execution limit and a 16,000-character output limit.

## Run locally

Use Node.js 24+ and npm.

```sh
git clone https://github.com/MeT3ger/dupro.git
cd dupro
npm ci
npm start
```

Open [127.0.0.1:3000](http://127.0.0.1:3000) and paste the invitation link into a second window on the same machine. Run `npm test` with Google Chrome installed to test two sessions with Playwright. [View CI results](https://github.com/MeT3ger/dupro/actions/workflows/check.yml).

To add a template, append an object with `title`, `description`, `input`, `expected` and `code` to [public/tasks.json](public/tasks.json). Restart the server. New rooms open with the first exercise.

## Self-hosting

```sh
docker build -t dupro .
docker run --rm -p 127.0.0.1:3000:3000 dupro
```

Run a single instance behind an HTTPS reverse proxy with WebSocket support. Preserve the original `Host` header and `/room/` path. Configure the listener with `HOST` and `PORT`. Rate-limit connections at the proxy before exposing the service publicly.

The demo runs on Railway. The optional [Render blueprint](render.yaml) selects Free with manual deploys. Render may still require a payment card.

## Architecture

- **[Editor](app.js)** — CodeMirror and Yjs synchronize code, cursors and selections over WebSockets.
- **[Python runtime](public/runner.js)** — Pyodide runs in a Web Worker in the browser that starts the run. The room receives the result. A worker does not fully isolate untrusted code.
- **[Server](server.js)** — Node.js keeps rooms in memory without a database. Rooms expire 24 hours after the last participant leaves or when the process stops. User code and exercises are never committed to GitHub.
