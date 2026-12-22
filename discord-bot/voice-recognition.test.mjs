import {test} from "node:test";
import assert from "node:assert/strict";
import {parseAddressDecision, buildAddressPrompt, followupAllowed, nextQuestionWindow, extendQuestionWindow, chooseWakeChecks, FALLBACK_SILENCE_MS} from "./voice-recognition.mjs";

test("ordinary conversation and invented wake decisions do not trigger a reply",()=>{
  assert.deepEqual(parseAddressDecision("NO_WAKE"), {kind:"ignore"});
  assert.equal(parseAddressDecision("WAKE: MIYU\nHEARD: ആശി എന്തൊക്കെയുണ്ട് വിശേഷം?\nREPLY: ഹലോ"),undefined);
  assert.equal(parseAddressDecision("WAKE: MIYU\nREPLY: ഹലോ"),undefined);
  assert.equal(parseAddressDecision("FOLLOWUP: MIYU\nHEARD: സമയം എത്രയായി?\nREPLY: അറിയില്ല"),undefined);
});
test("a bare name or greeting never produces a repetitive reply",()=>{
  assert.deepEqual(parseAddressDecision("WAIT: MIYU\nHEARD: മിയു"),{kind:"wait"});
  assert.deepEqual(parseAddressDecision("WAKE: MIYU\nHEARD: ഹലോ മിയു!\nREPLY: ആശി എന്തൊക്കെയുണ്ട് വിശേഷം?"),{kind:"wait"});
  assert.deepEqual(parseAddressDecision("WAKE: MIYU\nHEARD: മീയൂ, മിയു\nREPLY: പറഞ്ഞോളൂ"),{kind:"wait"});
});
test("explicit Malayalam and English wake-word questions and grounded replies pass",()=>{
  assert.deepEqual(parseAddressDecision("WAKE: MIYU\nHEARD: മിയു, കേരളത്തിന്റെ തലസ്ഥാനം ഏതാണ്?\nREPLY: തിരുവനന്തപുരം."),{kind:"answer",reply:"തിരുവനന്തപുരം."});
  assert.deepEqual(parseAddressDecision("WAKE: MIYU\nHEARD: Hey Miyu, what is 2 plus 2?\nREPLY: 4."),{kind:"answer",reply:"4."});
  assert.deepEqual(parseAddressDecision("WAKE: MIYU\nHEARD: മിയു, എങ്ങനെയുണ്ട്?",{wantReply:false}),{kind:"answer"});
});
test("the next question window is bounded and cannot open without a recognized name",()=>{
  const window = nextQuestionWindow({finishedAt:1000});
  assert.equal(followupAllowed(window,{startedAt:1200}),true);
  assert.equal(followupAllowed(window,{startedAt:8001}),false);
  assert.equal(followupAllowed(window,{startedAt:999}),false);
  assert.equal(followupAllowed(undefined,{startedAt:1200}),false);
  const raw="FOLLOWUP: MIYU\nHEARD: കേരളത്തിന്റെ തലസ്ഥാനം ഏതാണ്?\nREPLY: തിരുവനന്തപുരം.";
  assert.deepEqual(parseAddressDecision(raw,{allowFollowup:true}),{kind:"answer",reply:"തിരുവനന്തപുരം."});
  assert.equal(parseAddressDecision(raw,{allowFollowup:false}),undefined);
});
test("recognition runs in order for one speaker while other speakers can still be processed",()=>{
  const a={active:true,turn:{userId:"a"}};
  const b={active:false,turn:{userId:"a"}};
  const c={active:false,turn:{userId:"b"}};
  assert.deepEqual(chooseWakeChecks(new Set([a,b,c]),2,()=>true),[c]);
  assert.deepEqual(chooseWakeChecks(new Set([b,c]),2,()=>true),[b,c]);
});
test("prompt explicitly requires the actual heard question and an invocation",()=>{
  const prompt=buildAddressPrompt({displayName:"Ashi",wantReply:true});
  assert.match(prompt,/Without a clear call to Miyu/);
  assert.match(prompt,/Do not guess missing words/);
  assert.match(prompt,/No generic greetings/);
  assert.ok(FALLBACK_SILENCE_MS>700);
});

test("the same speaker has 7 seconds after the acknowledgement ends, without reopening a consumed window", () => {
  const turn = {startedAt:1000, finishedAt:1500, ackOnly:true};
  const waiting = nextQuestionWindow(turn, 2000);
  assert.equal(waiting.until,9000);
  const extended = extendQuestionWindow(waiting,turn,10000);
  assert.equal(extended.until,17000);
  assert.equal(extendQuestionWindow(undefined,turn,10000),undefined);
  assert.deepEqual(extendQuestionWindow(waiting,{...turn,cancelled:true},10000),waiting);
  assert.deepEqual(extendQuestionWindow(waiting,{...turn,startedAt:999},10000),waiting);
});
