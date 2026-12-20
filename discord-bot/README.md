# Miyu Discord text bot

1. Use Node.js 22.12 or later. From this directory, run `npm install`.
2. In the Discord Developer Portal, create a bot and enable **Message Content Intent** in its Bot settings.
3. Invite the bot to your server with View Channel, Send Messages, and Read Message History permissions in the Miyu text channel.
4. Copy `.env.example` to `.env`. Set `DISCORD_TOKEN` locally and set `DISCORD_CHANNEL_ID` to the ID of your Miyu text channel (Discord Developer Mode → Copy Channel ID).
5. Run `npm start`. Send a message in the configured channel and check for a reply.

The bot uses the deployed Cyan Waves Miyu API by default. Set `MIYU_CHAT_URL` to point to a different deployment if needed. Set any AI credentials on the website backend. The bot sends message text and recent per-user conversation history to the backend. Replies are visible to channel members. History is in memory and clears on restart. Keep the bot token out of Git.
