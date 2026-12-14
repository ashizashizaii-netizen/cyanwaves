import { DREAM_GAMES_KNOWLEDGE } from "./game-knowledge.js";
const headers={"Cache-Control":"no-store","X-Content-Type-Options":"nosniff"};
const json=(data,status=200)=>Response.json(data,{status,headers});
export async function miyuChat(request,env){
 if(request.method!=="POST")return json({error:"Method not allowed"},405);
 if(!env.GEMINI_API_KEY)return json({error:"Gemini secret is not configured"},503);
 let data;try{if(Number(request.headers.get("content-length")||0)>16000)return json({error:"Message too large"},413);data=await request.json()}catch{return json({error:"Invalid JSON"},400)}
 const message=typeof data.message==="string"?data.message.trim():"";
 if(!message||message.length>1500)return json({error:"Message must be 1–1500 characters"},400);
 const history=Array.isArray(data.history)?data.history.slice(-12).filter(x=>x&&["user","model"].includes(x.role)&&typeof x.text==="string"&&x.text.length<=1500):[];
 const contents=[...history.map(x=>({role:x.role,parts:[{text:x.text}]})),{role:"user",parts:[{text:message}]}];
 const streaming=new URL(request.url).searchParams.get("stream")==="1";
 const controller=new AbortController();const timer=setTimeout(()=>controller.abort(),25000);
 try{
  const response=await fetch("https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:${streaming?"streamGenerateContent?alt=sse":"generateContent"}",{method:"POST",headers:{"Content-Type":"application/json","x-goog-api-key":env.GEMINI_API_KEY},body:JSON.stringify({systemInstruction:{parts:[{text:"You are Miyu, a friendly fictional AI companion in Dream Games. Speak naturally in Malayalam by default, following the user's language. Be clear, warm, concise, and honest that you are an AI. Do not pretend to be human. When asked about Dream Games website or games, use the supplied knowledge base as factual grounding, synthesize your own natural answer rather than quoting it verbatim. Separate verified implementation from planned features and never fabricate live status or user data. For non-game questions answer normally.\\n\\nDream Games knowledge base:\\n"+DREAM_GAMES_KNOWLEDGE}]},contents,generationConfig:{maxOutputTokens:700}}),signal:controller.signal});
  if(!response.ok){
   let details={};
   try{const body=await response.json();details={status:body?.error?.status,reason:body?.error?.details?.[0]?.reason,message:body?.error?.message}}catch{}
   const safeMessage=typeof details.message==="string"?details.message.replaceAll(env.GEMINI_API_KEY,"[REDACTED]").replace(/AIza[0-9A-Za-z_-]{20,}/g,"[REDACTED]").slice(0,500):"";
   console.error("Miyu Gemini error",{httpStatus:response.status,status:details.status||"unknown",reason:details.reason||"unknown",message:safeMessage});
   return json({error:response.status===429?"AI service rate limit reached":"AI service unavailable",code:response.status},502);
  }
  if(streaming)return new Response(response.body,{headers:{...headers,"Content-Type":"text/event-stream; charset=utf-8","X-Accel-Buffering":"no"}});
  const result=await response.json();const reply=(result.candidates?.[0]?.content?.parts||[]).map(x=>x.text||"").join("").trim();
  return reply?json({reply}):json({error:"No response generated"},502);
 }catch(e){console.error("Miyu request failed",String(e));return json({error:"AI service timed out or unavailable"},502)}finally{clearTimeout(timer)}
}

export async function miyuTts(request,env){
 if(request.method!=="POST")return json({error:"Method not allowed"},405);
 if(!env.SARVAM_API_KEY)return json({error:"Sarvam API key not configured"},503);
 if(Number(request.headers.get("content-length")||0)>5000)return json({error:"Request too large"},413);
 let data;try{data=await request.json()}catch{return json({error:"Invalid JSON"},400)}
 const text=typeof data?.text==="string"?data.text.trim():"";
 if(!text||text.length>700)return json({error:"Text must be 1–700 characters"},400);
 const speaker=typeof data?.speaker==="string"?data.speaker.toLowerCase():"shreya";
  const allowedSpeakers=new Set(["ritu","priya","neha","pooja","simran","kavya","ishita","shreya","roopa","tanya","shruti","suhani","kavitha","rupali"]);
  if(!allowedSpeakers.has(speaker))return json({error:"Unsupported voice"},400);
  const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),20000);
 try{
  const res=await fetch("https://api.sarvam.ai/text-to-speech",{
   method:"POST",headers:{"Content-Type":"application/json","api-subscription-key":env.SARVAM_API_KEY},
   body:JSON.stringify({text,language_code:"ml-IN",model:"bulbul:v3",speaker,output_audio_codec:"wav"}),signal:controller.signal
  });
  if(!res.ok){console.error("Sarvam TTS status",res.status);return json({error:res.status===429?"Sarvam rate limit or credits reached":"Sarvam voice unavailable"},502)}
  const body=await res.json();const audio=body?.audios?.[0];
  if(typeof audio!=="string"||audio.length>10000000)return json({error:"Invalid audio response"},502);
  const bytes=Uint8Array.from(atob(audio),c=>c.charCodeAt(0));
  return new Response(bytes,{headers:{"Content-Type":"audio/wav","Cache-Control":"no-store","X-Content-Type-Options":"nosniff"}});
 }catch(e){console.error("Sarvam TTS request failed",String(e?.name||"error"));return json({error:"Voice service timed out or unavailable"},502)}
 finally{clearTimeout(timer)}
}
