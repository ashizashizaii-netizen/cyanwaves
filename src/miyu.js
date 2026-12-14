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
 const controller=new AbortController();const timer=setTimeout(()=>controller.abort(),25000);
 try{
  const response=await fetch("https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent",{method:"POST",headers:{"Content-Type":"application/json","x-goog-api-key":env.GEMINI_API_KEY},body:JSON.stringify({systemInstruction:{parts:[{text:"You are Miyu, a friendly fictional AI companion in Dream Games. Speak naturally in Malayalam by default, following the user's language. Be clear, warm, concise, and honest that you are an AI. Do not pretend to be human."}]},contents,generationConfig:{maxOutputTokens:700}}),signal:controller.signal});
  if(!response.ok){
   let details={};
   try{const body=await response.json();details={status:body?.error?.status,reason:body?.error?.details?.[0]?.reason,message:body?.error?.message}}catch{}
   const safeMessage=typeof details.message==="string"?details.message.replaceAll(env.GEMINI_API_KEY,"[REDACTED]").replace(/AIza[0-9A-Za-z_-]{20,}/g,"[REDACTED]").slice(0,500):"";
   console.error("Miyu Gemini error",{httpStatus:response.status,status:details.status||"unknown",reason:details.reason||"unknown",message:safeMessage});
   return json({error:response.status===429?"AI service rate limit reached":"AI service unavailable",code:response.status},502);
  }
  const result=await response.json();const reply=(result.candidates?.[0]?.content?.parts||[]).map(x=>x.text||"").join("").trim();
  return reply?json({reply}):json({error:"No response generated"},502);
 }catch(e){console.error("Miyu request failed",String(e));return json({error:"AI service timed out or unavailable"},502)}finally{clearTimeout(timer)}
}
