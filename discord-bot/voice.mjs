import { Readable } from "node:stream";
import { ChannelType, Events, PermissionsBitField } from "discord.js";
import {
  AudioPlayerStatus, EndBehaviorType, NoSubscriberBehavior, StreamType,
  VoiceConnectionStatus, createAudioPlayer, createAudioResource, entersState,
  joinVoiceChannel,
} from "@discordjs/voice";
import prism from "prism-media";
import { discordToGemini, geminiToDiscord } from "./voice-audio.mjs";

const commands = {
  join: "Join your voice channel and opt in to sending your voice to Gemini.",
  listen: "Allow Miyu to send your voice to Gemini in this call.",
  mute: "Stop Miyu from listening to your voice.",
  leave: "Disconnect Miyu and end this AI voice conversation.",
};
const IDLE_MS = 90_000;
const SESSION_MS = 8 * 60_000;
const MAX_INPUT_BYTES = 20 * 16000 * 2;
const MAX_OUTPUT_BYTES = 40 * 24000 * 2;

export function installVoice(client, { apiKey, textChannelId, liveModel = "gemini-live-1" }) {
  // One call across the bot keeps CPU, RAM, and API usage bounded on small hosts.
  let active;
  const safeLog = (label, error) => {
    const raw = String(error?.message ?? error ?? "");
    console.warn(label, raw.split(apiKey).join("[redacted]").slice(0, 250));
  };
  const notice = (state, text) => state.textChannel.send(text).catch(() => {});
  function resetIdle(state) {
    clearTimeout(state.idleTimer);
    state.idleTimer = setTimeout(() => end(state, "90 seconds of inactivity. Use /join to talk again."), IDLE_MS);
  }
  function end(state, reason = "", announce = true) {
    if (!state || state.closed) return;
    state.closed = true;
    if (active === state) active = undefined;
    clearTimeout(state.idleTimer);
    clearTimeout(state.sessionTimer);
    clearTimeout(state.responseTimer);
    state.capture?.cancel();
    state.capture = undefined;
    state.reply = [];
    state.replyBytes = 0;
    state.consented.clear();
    try { state.player?.stop(true); } catch {}
    try { state.live?.close(); } catch {}
    try {
      if (state.connection?.state.status !== VoiceConnectionStatus.Destroyed) state.connection?.destroy();
    } catch {}
    if (reason && announce) void notice(state, "Miyu voice disconnected: " + reason);
  }
  function playback(state) {
    clearTimeout(state.responseTimer);
    if (state.closed || state.phase !== "waiting") return;
    const pcm = Buffer.concat(state.reply, state.replyBytes);
    state.reply = [];
    state.replyBytes = 0;
    if (!pcm.length) {
      state.phase = "ready";
      resetIdle(state);
      void notice(state, "Miyu did not receive an audio reply. Please try speaking again.");
      return;
    }
    try {
      state.phase = "playing";
      state.player.play(createAudioResource(Readable.from([geminiToDiscord(pcm)]), {
        inputType: StreamType.Raw,
      }));
    } catch (error) {
      safeLog("Miyu voice playback failed:", error);
      end(state, "Could not play audio. Check the voice dependencies.");
    }
  }
  function receiveModel(state, message) {
    if (state.closed) return;
    if (message.goAway) {
      state.reconnectSoon = true;
      if (state.phase === "ready") end(state, "Gemini session is ending. Use /join again.");
      return;
    }
    const content = message.serverContent;
    if (!content || state.phase !== "waiting") return;
    if (content.interrupted) {
      state.reply = [];
      state.replyBytes = 0;
    }
    for (const part of content.modelTurn?.parts ?? []) {
      const audio = part.inlineData;
      if (part.thought || !audio?.data || !audio.mimeType?.startsWith("audio/pcm")) continue;
      const rate = Number(audio.mimeType.match(/rate=(\d+)/)?.[1] || 24000);
      if (rate !== 24000) {
        end(state, "Unexpected Gemini audio format.");
        return;
      }
      const chunk = Buffer.from(audio.data, "base64");
      // Limit audio memory, and keep PCM frame boundaries intact.
      if (state.replyBytes + chunk.length > MAX_OUTPUT_BYTES) {
        end(state, "The AI response was too long. Please ask for a shorter answer.");
        return;
      }
      state.reply.push(chunk);
      state.replyBytes += chunk.length;
    }
    if (content.turnComplete) playback(state);
  }
  function capture(state, userId) {
    if (state.closed || state.phase !== "ready" || !state.consented.has(userId)) return;
    if (state.voiceChannel.guild.voiceStates.cache.get(userId)?.channelId !== state.voiceChannel.id) return;
    state.phase = "capturing";
    resetIdle(state);
    let source, decoder;
    const parts = [];
    let length = 0;
    let finished = false;
    let timer;
    const cleanup = () => {
      clearTimeout(timer);
      source?.unpipe(decoder);
      source?.destroy();
      decoder?.destroy();
      state.capture = undefined;
    };
    function finish(send) {
      if (finished) return;
      finished = true;
      cleanup();
      if (state.closed) return;
      if (!send || length < 8000 || !state.consented.has(userId)) {
        state.phase = "ready";
        resetIdle(state);
        return;
      }
      try {
        // No voice from non-consenting users is subscribed to or sent.
        const pcm = Buffer.concat(parts, length);
        state.phase = "waiting";
        state.reply = [];
        state.replyBytes = 0;
        state.live.sendRealtimeInput({ activityStart: {} });
        for (let offset = 0; offset < pcm.length; offset += 3200) {
          state.live.sendRealtimeInput({
            audio: { data: pcm.subarray(offset, offset + 3200).toString("base64"), mimeType: "audio/pcm;rate=16000" },
          });
        }
        state.live.sendRealtimeInput({ activityEnd: {} });
        state.responseTimer = setTimeout(() => end(state, "Gemini audio reply timed out. Use /join to retry."), 45_000);
      } catch (error) {
        safeLog("Miyu voice request failed:", error);
        end(state, "Gemini voice request failed. Check the console.");
      }
    }
    try {
      source = state.connection.receiver.subscribe(userId, {
        end: { behavior: EndBehaviorType.AfterSilence, duration: 850 },
      });
      decoder = new prism.opus.Decoder({ rate: 48000, channels: 2, frameSize: 960 });
      state.capture = { userId, cancel: () => finish(false) };
      source.on("error", error => { safeLog("Miyu voice receive failed:", error); finish(false); });
      decoder.on("error", error => { safeLog("Miyu Opus decode failed:", error); finish(false); });
      decoder.on("data", chunk => {
        if (finished) return;
        const pcm = discordToGemini(chunk);
        const remaining = MAX_INPUT_BYTES - length;
        const part = pcm.subarray(0, remaining);
        parts.push(part);
        length += part.length;
        if (length >= MAX_INPUT_BYTES) finish(true);
      });
      decoder.once("end", () => finish(true));
      // Also bound duration in case Discord never emits the expected end event.
      timer = setTimeout(() => finish(true), 20_000);
      source.pipe(decoder);
    } catch (error) {
      safeLog("Miyu voice capture failed:", error);
      finish(false);
    }
  }

  async function join(member, textChannel, respond) {
    const channel = member?.voice?.channel;
    if (!channel || channel.type !== ChannelType.GuildVoice) {
      return respond("ആദ്യം ഒരു Discord Voice Channel-ൽ കയറുക.");
    }
    if (active) {
      if (active.voiceChannel.id !== channel.id) return respond("Miyu ഇതിനകം മറ്റൊരു voice channel-ലാണ്.");
      return respond("Miyu ഇതിനകം ഈ call-ലുണ്ട്. /listen ഉപയോഗിച്ച് നിങ്ങളുടെ ശബ്ദം അനുവദിക്കുക.");
    }
    const permissions = channel.permissionsFor(client.user);
    if (!permissions?.has([PermissionsBitField.Flags.ViewChannel, PermissionsBitField.Flags.Connect, PermissionsBitField.Flags.Speak])) {
      return respond("Miyu-ന് Voice Channel-ൽ View Channel, Connect, Speak permissions നൽകുക.");
    }
    const state = { voiceChannel: channel, textChannel, consented: new Set([member.id]), phase: "connecting", reply: [], replyBytes: 0, closed: false };
    active = state;
    try {
      // Public disclosure before receiving audio. Joining opts in only the command user.
      await textChannel.send("Miyu AI voice is joining " + channel.name + ". /join or /listen opts in to sending your own microphone audio to Google Gemini. Other users are not listened to. Replies are audible in the call. /mute stops your input; /leave ends the call. No audio is saved by this bot.");
      if (state.closed) return;
      const { GoogleGenAI, Modality } = await import("@google/genai");
      if (state.closed) return;
      const ai = new GoogleGenAI({ apiKey, vertexai: false, httpOptions: { apiVersion: "v1beta" } });
      const modelName = liveModel.replace(/^models\//, "");
      console.log("Miyu connecting to Gemini Live:", modelName);
      const connecting = ai.live.connect({
        model: modelName,
        config: {
          responseModalities: [Modality.AUDIO],
          systemInstruction: "You are Miyu, a helpful AI in a shared Discord voice call. Speak naturally and briefly (prefer under 20 seconds per answer). Reply in the speaker's language, including Malayalam. Never claim to be human. Only respond to the latest spoken request.",
          realtimeInputConfig: { automaticActivityDetection: { disabled: true } },
          speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: "Kore" } } },
        },
        callbacks: {
          onmessage: msg => { try { receiveModel(state, msg); } catch (error) { safeLog("Miyu voice response failed:", error); end(state, "Invalid Gemini voice response."); } },
          onerror: error => { if (!state.closed) { safeLog("Miyu Gemini Live error:", error); end(state, "Gemini Live connection error. Check API access and console."); } },
          onclose: event => { if (!state.closed) { safeLog("Miyu Gemini Live closed:", String(event?.code ?? "") + " " + String(event?.reason ?? "")); end(state, "Gemini Live session closed. Use /join to retry."); } },
        },
      });
      let timer;
      try {
        // Close a connection that completes after a timeout/cancel.
        void connecting.then(session => { if (state.closed) session.close(); }).catch(() => {});
        state.live = await Promise.race([connecting, new Promise((_, reject) => {
          timer = setTimeout(() => reject(new Error("Gemini Live connection timed out")), 20_000);
        })]);
      } finally { clearTimeout(timer); }
      if (state.closed) { state.live.close(); return; }
      state.connection = joinVoiceChannel({
        channelId: channel.id, guildId: channel.guild.id,
        adapterCreator: channel.guild.voiceAdapterCreator, selfDeaf: false, selfMute: false,
      });
      state.connection.on("error", error => { safeLog("Miyu Discord voice failed:", error); end(state, "Discord voice connection failed."); });
      state.connection.on(VoiceConnectionStatus.Disconnected, () => end(state, "Voice connection lost."));
      state.connection.on(VoiceConnectionStatus.Destroyed, () => end(state, "Voice connection closed."));
      await entersState(state.connection, VoiceConnectionStatus.Ready, 20_000);
      if (state.closed) return;
      if (member.voice.channelId !== channel.id) { end(state, "The initiating user left the voice channel."); return; }
      state.player = createAudioPlayer({ behaviors: { noSubscriber: NoSubscriberBehavior.Stop } });
      state.player.on("error", error => { safeLog("Miyu audio player failed:", error); end(state, "Audio playback failed."); });
      state.player.on(AudioPlayerStatus.Idle, () => {
        if (state.closed || state.phase !== "playing") return;
        if (state.reconnectSoon) return end(state, "Gemini session is ending. Use /join again.");
        state.phase = "ready";
        resetIdle(state);
      });
      state.connection.subscribe(state.player);
      await respond("Miyu is listening to you now. മലയാളത്തിൽ സംസാരിക്കാം. മറ്റുള്ളവർ /listen ഉപയോഗിക്കുക. /mute, /leave to stop.");
      if (state.closed) return;
      state.phase = "ready";
      state.connection.receiver.speaking.on("start", userId => capture(state, userId));
      resetIdle(state);
      state.sessionTimer = setTimeout(() => end(state, "8 minute session limit reached. Use /join for a new session."), SESSION_MS);
      console.log("Miyu voice ready");
    } catch (error) {
      safeLog("Miyu voice join failed:", error);
      end(state, "", false);
      await respond("Miyu voice connect ചെയ്യാൻ കഴിഞ്ഞില്ല. Console-ൽ Gemini Live/Discord voice error പരിശോധിക്കുക.").catch(() => {});
    }
  }

  async function handle(name, member, textChannel, respond) {
    if (name === "join") return join(member, textChannel, respond);
    const state = active;
    if (!state || member?.voice?.channelId !== state.voiceChannel.id) return respond("Miyu ഉള്ള Voice Channel-ൽ ആദ്യം കയറുക.");
    if (name === "leave") {
      end(state, "", false);
      return respond("Miyu disconnected. Voice listening stopped.");
    }
    if (name === "mute") {
      state.consented.delete(member.id);
      if (state.capture?.userId === member.id) state.capture.cancel();
      if (!state.consented.size) end(state, "Everyone stopped voice input.");
      return respond("Miyu ഇനി നിങ്ങളുടെ microphone audio സ്വീകരിക്കില്ല.");
    }
    if (name === "listen") {
      if (state.phase === "connecting") return respond("Miyu is connecting. Please try /listen again once ready.");
      state.consented.add(member.id);
      resetIdle(state);
      return respond("നിങ്ങളുടെ ശബ്ദം Google Gemini-യിലേക്ക് അയയ്ക്കാൻ നിങ്ങൾ അനുവദിച്ചു. /mute ഉപയോഗിച്ച് നിർത്താം.");
    }
  }

  // A user leaving the voice channel automatically loses consent.
  client.on(Events.VoiceStateUpdate, (oldState, newState) => {
    const state = active;
    if (!state || oldState.channelId !== state.voiceChannel.id || newState.channelId === oldState.channelId) return;
    if (oldState.id === client.user.id) return end(state, "Bot moved or disconnected.");
    state.consented.delete(oldState.id);
    if (state.capture?.userId === oldState.id) state.capture.cancel();
    if (!state.consented.size) end(state, "No opted-in speaker remains.");
  });

  // Allow commands only from the existing Miyu text channel, not other servers.
  client.on(Events.InteractionCreate, async interaction => {
    if (!interaction.isChatInputCommand() || !Object.hasOwn(commands, interaction.commandName)) return;
    if (interaction.channelId !== textChannelId) {
      await interaction.reply({ content: "Use this command in the configured Miyu text channel.", flags: 64 }).catch(() => {});
      return;
    }
    try {
      await interaction.deferReply();
      const member = await interaction.guild.members.fetch(interaction.user.id);
      await handle(interaction.commandName, member, interaction.channel, text => interaction.editReply(text));
    } catch (error) {
      safeLog("Miyu voice command failed:", error);
      if (interaction.deferred) await interaction.editReply("Voice command failed. Check the console.").catch(() => {});
    }
  });
  async function register() {
    try {
      const channel = await client.channels.fetch(textChannelId);
      const guildId = channel?.guildId;
      if (!guildId) throw new Error("Configured text channel is not in a guild");
      // Register individually; do not replace unrelated commands.
      for (const [name, description] of Object.entries(commands)) {
        await client.application.commands.create({ name, description }, guildId);
      }
      console.log("Miyu voice commands registered");
    } catch (error) {
      safeLog("Miyu voice slash registration failed (use !join, !listen, !mute, !leave):", error);
    }
  }
  if (client.isReady()) void register();
  else client.once(Events.ClientReady, register);

  return {
    async onMessage(message) {
      const match = /^!(join|listen|mute|leave)$/i.exec(message.content.trim());
      if (!match) return false;
      try {
        await handle(match[1].toLowerCase(), message.member, message.channel, text => message.reply(text));
      } catch (error) {
        safeLog("Miyu voice command failed:", error);
        await message.reply("Voice command failed. Check the console.").catch(() => {});
      }
      return true;
    },
  };
}
