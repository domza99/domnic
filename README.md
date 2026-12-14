# Word Chain Reaction — 4-player online game

A mobile-friendly real-time multiplayer word-chain game. One player hosts a room; three others join by code or a shareable URL. The first chain word is APPLE. Each turn has a 30-second deadline. Words are checked against the Free Dictionary API and must have a dictionary definition.

## Run locally (Windows / macOS / Linux)

1. Install Node.js 18 or newer from https://nodejs.org/.
2. Extract this ZIP.
3. Open a terminal in the `word-chain-reaction` folder.
4. Run `npm install`.
5. Run `npm start`.
6. Open http://localhost:3000.

For testing on one Wi-Fi network, other devices can open the host computer's local IP address followed by `:3000`. For friends on different networks, deploy the app online as described below.

## Deploy free on Render

1. Create a GitHub account if you do not already have one.
2. Create a new GitHub repository and upload all files/folders in this project.
3. Sign in to https://render.com/ and choose **New → Web Service**.
4. Connect the GitHub repository.
5. Set **Runtime** to Node, **Build Command** to `npm install`, and **Start Command** to `npm start`.
6. Choose the free instance if available, then deploy.
7. Render will provide an HTTPS address such as `https://your-service.onrender.com`. Open it and share it in WhatsApp.

Render free services may sleep when idle, so the first visit after inactivity can take a little time. The game server stores active rooms in memory; rooms and games are lost if the server restarts or sleeps. Keep all four players on the same deployed server URL.

## Game rules and implementation notes

- Exactly four players are required to start.
- The host starts the game once all four players have joined.
- Starting word: APPLE; first accepted word must begin with E.
- A submitted word must be 2–24 letters, be in the English dictionary, start with the previous word's last letter, and not have been used already.
- Each player gets 30 seconds. A timeout eliminates that player automatically.
- A disconnected player is treated as eliminated during a live game.
- The last active connected player wins.
- Word definitions are checked online using dictionaryapi.dev, so dictionary validation requires internet access.

## Project files

- `server.js` — Express + Socket.IO server and game rules.
- `public/index.html` — game screens.
- `public/style.css` — responsive dark interface.
- `public/app.js` — browser UI and real-time client.
- `package.json` — dependencies and start script.

## Important

This is a deployable project package, not a live public website yet. A public URL is created by completing the hosting steps above. No hosting account or deployment permission was supplied in this chat, so the app has not been published on your behalf.
