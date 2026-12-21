# Miyu Discord text bot

1. Use Node.js 22.12 or later. In `discord-bot`, run `npm install`.
2. Enable **Message Content Intent** in the Discord Developer Portal and invite the bot with View Channel, Send Messages, and Read Message History permissions.
3. Copy `.env.example` to `.env` in the `discord-bot` working directory. Fill `DISCORD_TOKEN`, `DISCORD_CHANNEL_ID`, and `GEMINI_API_KEY` with real values. Never commit `.env` to Git.
4. Run `npm start`. The bot reads `.env` via `dotenv/config`, and also supports hosting environment variables. Hosting variables take precedence over `.env`.
5. Send a message in the configured Discord channel to test Gemini replies. If using bot-hosting.net, ensure its startup working directory is `discord-bot`, or place `.env` in the process working directory.

The bot calls Gemini directly. Messages and recent per-user history are sent to Gemini. Replies are visible to channel members. In-memory history clears on restart.
