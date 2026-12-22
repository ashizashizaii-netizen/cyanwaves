import { test } from "node:test";
import assert from "node:assert/strict";
import { createOpusPacketReader } from "./voice-packets.mjs";

const bad = Symbol("invalid");
const valid = Buffer.alloc(3840, 5);
const decoder = {
  decode(packet) {
    if (packet === bad) throw new Error("Decode error: Invalid packet");
    if (packet === null) throw new Error("Decode error: Invalid state");
    return valid;
  },
};

test("one bad packet preserves previous and subsequent valid audio", () => {
  let warnings = 0;
  const reader = createOpusPacketReader(decoder, () => warnings++);
  assert.equal(reader.decode(valid), valid);
  assert.deepEqual(reader.decode(bad), Buffer.alloc(3840));
  assert.equal(reader.decode(valid), valid);
  assert.equal(warnings, 1);
  assert.equal(reader.usable, true);
});

test("discard a severely damaged turn rather than guessing a transcript", () => {
  const reader = createOpusPacketReader(decoder);
  for (let i = 0; i < 5; i++) { reader.decode(valid); reader.decode(bad); }
  assert.equal(reader.usable, false);
  const gap = createOpusPacketReader(decoder);
  for (let i = 0; i < 50; i++) gap.decode(valid);
  for (let i = 0; i < 5; i++) gap.decode(bad);
  gap.decode(valid);
  assert.equal(gap.usable, false);
});

test("empty and entirely invalid turns are unusable; other decoder errors are fatal", () => {
  const reader = createOpusPacketReader(decoder);
  assert.equal(reader.usable, false);
  reader.decode(bad);
  assert.equal(reader.usable, false);
  assert.throws(() => reader.decode(null), /Invalid state/);
});
