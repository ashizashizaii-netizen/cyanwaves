# Miyu Discord AI bot

## Setup

- Node.js 24.17 or later.
- Enable **Message Content Intent** in the Discord Developer Portal. The bot requires View Channel, Send Messages and Read Message History in its text channel, and View Channel, Connect and Speak in the chosen voice channel.
- Configure `DISCORD_TOKEN`, `DISCORD_CHANNEL_ID` (Miyu Chat), `DISCORD_LOG_CHANNEL_ID` (Miyu Logs), and `GEMINI_API_KEY` in `discord-bot/.env` or the hosting environment. Hosting variables take precedence. Do not commit real keys. The same Gemini API key is used for text and voice.
- Create a separate private Discord text channel for Miyu Logs; deny **View Channel** to @everyone and grant the bot View Channel and Send Messages. Logs include operational events, not conversation text, audio, API keys or raw errors. If the ID or permissions are missing, unsafe, or invalid, bot operation continues with console logging only.
- Optional: `GEMINI_MODEL` for text and `GEMINI_LIVE_MODEL` for voice (default `gemini-live-1`). Do not change your working text model. Voice recognition and fallback use `GEMINI_VOICE_TEXT_MODEL` (otherwise `GEMINI_MODEL` or `gemini-3.5-flash-lite`) and `GEMINI_VOICE_BACKUP_MODEL` (default `gemini-3.1-flash-lite`). Gemini TTS uses `GEMINI_TTS_MODEL` (default `gemini-3.8-flash-lite-tts`) and `GEMINI_TTS_BACKUP_MODEL` (default `gemini-3.8-flash-tts`). No additional API key or service is needed. Each model must have available quota in your Gemini project.
- Bot-hosting startup from the repository root:

  ```sh
  npm install --prefix discord-bot --no-fund --no-audit && exec node discord-bot/index.mjs
  ```

## Text and voice

Ordinary text messages in the configured Miyu channel still receive AI replies as before.

Join a standard voice channel, then use these commands in its built-in text chat or the configured Miyu Chat (slash replies there are private to the requesting user):

- `/join` (or `!join`): invite Miyu to the voice channel and opt in to sending your own microphone audio to Google Gemini.
- `/listen` or `/unmute` (or `!listen` / `!unmute`): explicitly enable your own voice input.
- `/mute` (or `!mute`): revoke your own voice input, discard queued recordings and stop your current reply without disconnecting Miyu.
- `/leave` (or `!leave`): end the call.

After `/join`, the channel where the command was used receives a shared **Miyu Voice Control** panel. Each participant can press **Unmute / Listen** to opt in, **Mute** to revoke their own input, or **Disconnect** to end the call. The panel shows listening/response status, enabled listeners and queued turns, and its buttons are disabled when the session ends. The original slash and text commands still work. Each consenting speaker's audio is buffered separately, including during another speaker's turn or a Miyu reply. Finished turns are sent to Gemini sequentially, with up to 6 captured or queued turns and a 20-second maximum per turn. If the buffer fills, wait and speak again. Headphones are recommended to reduce microphone echo. Responses are audible to everyone in the voice channel. Only opted-in users' audio is subscribed to and forwarded to Google together with their Discord server display name; user IDs are used locally to distinguish speakers. The AI is instructed to address the current speaker by name. Already transmitted audio cannot be recalled. Audio is buffered in memory and not stored by the bot. The voice channel needs Send Messages permission for the participant consent notice and any fallback text response; these are not sent to Miyu Chat or Miyu Logs. Google API data policies and quotas still apply. Leaving the channel revokes your consent. When every participant has muted, Miyu stays connected without collecting audio and the inactivity timer is paused. Sessions still end after 90 seconds of inactivity while anyone is opted in, after 8 minutes total, on connection failure, when all humans leave, or on Disconnect. Rejoin to begin a new session.

The existing host must support outgoing Discord voice UDP, WebSocket connections to Gemini, the selected Live model, and the necessary memory/CPU. The bot uses Opus and DAVE-capable Discord voice dependencies; no separate FFmpeg or speech API is necessary for the raw PCM pipeline. For help, check console messages beginning with "Miyu voice" or "Miyu Gemini Live". Do not share secrets.

## Gemini Live fallback

If Live hits its quota, closes unexpectedly, or times out, Miyu keeps the Discord call open and switches to normal Gemini audio input, text replies and Gemini TTS. Failed models cool down based on the quota or error rather than receiving repeated requests. If a separate configured model is available, it is tried once; if all recognition models are unavailable, the voice channel shows a notice. If TTS alone is unavailable, a text reply is posted in the voice channel. Live is tried again on a later `/join` after its cooldown/reset. No billing upgrade is performed by the bot. Actual free limits are determined by the Google AI Studio project. The existing session length and wake-word behavior are unchanged.

## Local tests

`npm test` checks audio conversion, Opus encode/decode, raw audio resource generation, speaker identity, per-speaker mute cancellation, and text/voice command routing without contacting Discord or Gemini.

