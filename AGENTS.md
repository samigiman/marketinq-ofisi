# Installing this office for someone (guide for AI assistants)

You are an AI assistant (Codex, Claude Code, Gemini CLI or similar). Someone gave you this repository and asked you to set it up, usually with words like "install this" or "set up the office". The person is often not technical. Talk to them in their language (the project is Azerbaijani-first, English is also supported) and keep each step short.

This file is only an install guide. Do not change the project's code unless they ask you to.

## What it is

A 3D office in the browser. Each staff member is an AI agent that runs on the person's own Claude, ChatGPT or Gemini subscription. The office runs locally on their computer: a small Node server plus a web page. It needs no cloud account and no API key.

## Steps

1. **Node.js 20 or newer.** Run `node -v`.
   - If it is missing or older, install the LTS version. On macOS with Homebrew: `brew install node`. Otherwise, from https://nodejs.org.
   - Ask before installing anything system-wide.
2. **Dependencies.** In the repo folder, run `npm ci`. This takes about a minute.
   - The memory engine (Ruflo) downloads a small embedding model (~118 MB) the first time it is used. That is expected.
3. **Start.** Run `npm run app`. It starts the server on http://localhost:5180 and opens the browser.
   - On the first run it opens the setup wizard (`/setup.html`). Keep this process running: closing it closes the office.
   - Prefer a terminal tab the person can see, or a background process they can stop.
4. **The wizard does the rest.** Tell the person to follow its four steps: company, subscriptions, look, team.
   - On the subscriptions step each service has one button: Install, then Sign in. The sign-in opens the service's own page in the browser.
   - **Never ask for, type or store their passwords, tokens or API keys.** They sign in themselves.
5. **Make it start without a terminal.** Run `npm run install-app` (after the wizard, so the icon gets the company's name). It creates an app icon that starts the office in the background and opens it; tell the person where the icon is. On macOS it compiles a small native app (`mac/OfisApp.swift`, needs Apple's Command Line Tools) with its own window and Dock icon; tell them they can right-click the Dock icon → Options → Keep in Dock. If the installer says the Command Line Tools are missing, it fell back to a Chrome window: tell the person they can run `xcode-select --install` themselves (it opens Apple's installer, do not run it for them), then run `npm run install-app` again. Add `-- --login` only if they want it to start with the computer. After this they never need the terminal: stop the `npm run app` process you started and open the office once with the new icon to check it works.
6. **Install as a browser app (optional).** In Chrome or Edge: menu → "Install app" (or the install icon in the address bar). In Safari on macOS: File → Add to Dock. After that it opens in its own window with the company's name.
7. **Phone (optional).** Recommend Tailscale for a stable address (README: "Telefonda proqram kimi"). The person installs Tailscale and signs in themselves on the computer and the phone; then they use "Telefondan giriş" in the office. Do not install Tailscale without asking, and never sign in for them. Remote access is off by default and needs a password the person creates.

## Updating later

When the person asks to update: the office shows "Yeniləmə var" at the top left and its "Yenilə" button does everything. By hand: `git pull`, then `npm ci`, then restart with `npm start`. Their settings, staff and memory live in `outputs/` and `yaddas/`, which git does not touch. Never delete those folders and never run `git reset --hard` or `git clean` to "fix" an update; if `git pull` refuses, tell the person what it says.

If something fails, read `docs/TROUBLESHOOTING.md` first.

## Rules for you while installing

- **Use only `npm ci` / `npm start` / `npm run app` / `npm run install-app` / `npm run stop`.** Do not run the server with `sudo` and do not change file permissions outside the repo.
- **Do not add `CLAUDE.md` or `GEMINI.md` files to this repository.** Staff agents run in a folder inside the repo. Claude and Gemini would load those files into every staff member's prompt and break their characters. Put notes in this file or under `docs/` instead.
- **Do not publish or tunnel the office to the internet unless the person asks for it.** If they ask, follow the "Telefondan idarə" section of README.md, which requires a password.
- **Port 5180 is the default.** If it is busy, start with `PORT=5181 npm run app`.
- **To check that it works:** run `curl -s localhost:5180/api/health`. It should return JSON with a `mode` field (`live`, `mock` or `sim`). The tests are `npm test`.
