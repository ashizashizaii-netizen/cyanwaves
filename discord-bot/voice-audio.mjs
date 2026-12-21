// Discord sends signed 16-bit stereo PCM at 48 kHz after Opus decoding.
// Average each set of three stereo frames to produce 16 kHz mono.
export function discordToGemini(pcm) {
  const frames = Math.floor(pcm.length / 12);
  const output = Buffer.allocUnsafe(frames * 2);
  for (let i = 0; i < frames; i++) {
    let sum = 0;
    for (let j = 0; j < 6; j++) sum += pcm.readInt16LE(i * 12 + j * 2);
    output.writeInt16LE(Math.round(sum / 6), i * 2);
  }
  return output;
}

// Gemini returns 24 kHz mono PCM. Interpolate to 48 kHz, duplicate for stereo.
export function geminiToDiscord(pcm) {
  const samples = Math.floor(pcm.length / 2);
  const output = Buffer.allocUnsafe(samples * 8);
  for (let i = 0; i < samples; i++) {
    const sample = pcm.readInt16LE(i * 2);
    const next = i + 1 < samples ? pcm.readInt16LE((i + 1) * 2) : sample;
    const mid = Math.round((sample + next) / 2);
    output.writeInt16LE(sample, i * 8);
    output.writeInt16LE(sample, i * 8 + 2);
    output.writeInt16LE(mid, i * 8 + 4);
    output.writeInt16LE(mid, i * 8 + 6);
  }
  return output;
}
