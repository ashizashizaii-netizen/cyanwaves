# Miyu Discord AI bot

## Setup

- Node.js 24.17 or later.
- Enable **Message Content Intent** in the Discord Developer Portal. The bot requires View Channel, Send Messages and Read Message History in its text channel, and View Channel, Connect and Speak in the chosen voice channel.
- Configure `DISCORD_TOKEN`, `DISCORD_CHANNEL_ID` and `GEMINI_API_KEY` in `discord-bot/.env` or the hosting environment. Hosting variables take precedence. Do not commit real keys. The same Gemini API key is used for text and voice.
- Optional: `GEMINI_MODEL` for text and `GEMINI_LIVE_MODEL` for voice (default `gemini-live-1`). Do not change your working text model.
- Bot-hosting startup from the repository root:

  ```sh
  npm install --prefix discord-bot --no-fund --no-audit && exec node discord-bot/index.mjs
  ```

## Text and voice

Ordinary text messages in the configured Miyu channel still receive AI replies as before.

Join a standard voice channel, then use these commands in the configured Miyu text channel:

- `/join` (or `!join`): invite Miyu to the voice channel and opt in to sending your own microphone audio to Google Gemini.
- `/listen` (or `!listen`): another participant in the same call explicitly opts in.
- `/mute` (or `!mute`): revoke your voice input.
- `/leave` (or `!leave`): end the call.

Wait for Miyu to say it is listening, speak, pause, then listen to the response. Voice is turn-based and one speaker at a time; while Miyu responds, incoming speech is ignored. Responses are audible to everyone in the voice channel. Only opted-in users' audio is subscribed to and forwarded to Google. Audio is buffered in memory and not stored by the bot. Google API data policies and quotas still apply. Leaving the channel revokes your consent. Each voice session ends after 90 seconds of inactivity or 8 minutes total; rejoin to begin a new session.

The existing host must support outgoing Discord voice UDP, WebSocket connections to Gemini, the selected Live model, and the necessary memory/CPU. The bot uses Opus and DAVE-capable Discord voice dependencies; no separate FFmpeg or speech API is necessary for the raw PCM pipeline. For help, check console messages beginning with "Miyu voice" or "Miyu Gemini Live". Do not share secrets.

## Local tests

`npm test` checks audio conversion, Opus encode/decode, raw audio resource generation, and text/voice command routing without contacting Discord or Gemini.
