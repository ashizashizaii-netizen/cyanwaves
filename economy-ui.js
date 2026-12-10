(()=>{const coins=document.getElementById("dream-coins"),grid=document.getElementById("economy-items"),status=document.getElementById("economy-status"),login=document.getElementById("economy-login");let state=null,tab="store",category="all",busy=false;
function el(tag,text,cls){const node=document.createElement(tag);if(text!==undefined)node.textContent=text;if(cls)node.className=cls;return node;}
function draw(){
 if(coins&&state)coins.textContent=state.coins.toLocaleString("en-IN")+" Coins"+(grid?"":" · Store");
 if(!grid||!state)return;
 grid.replaceChildren();
 const items=state.catalog.filter(i=>(tab==="store"||state.owned.includes(i.id))&&(category==="all"||i.category===category));
 if(!items.length){grid.append(el("p",tab==="collection"?"No owned items in this category.":"No items in this category yet."));return;}
 for(const item of items){
  const owned=state.owned.includes(item.id),equipped=state.equipped[item.category]===item.id;
  const card=el("article",undefined,"item");card.append(el("div",item.mark,"mark"),el("h2",item.name),el("p",item.category),el("p",owned?(equipped?"Equipped":"Owned"):(item.price===0?"Free":item.price+" Coins"),"price"));
  const action=el("button",!item.available?"Coming soon":equipped?"Unequip":owned||item.price===0?"Equip":"Buy","buy");
  action.type="button";action.disabled=busy||!item.available||(!owned&&state.coins<item.price);
  const update=()=>load({op:equipped?"unequip":owned||item.price===0?"equip":"buy",itemId:item.id});
  action.addEventListener("click",update);
  if(item.preview){const preview=el("button","▶ Preview","preview-btn");preview.type="button";preview.addEventListener("click",()=>{const equippedOutfit=state.catalog.find(entry=>entry.id===state.equipped.outfit);window.dreamEmotePreview.open(item,action.textContent,action.disabled,update,item.model?item:equippedOutfit);});card.append(preview);}
  card.append(action);grid.append(card);
 }
}
async function load(op){
 if(busy)return;busy=true;draw();if(status)status.textContent=op?"Updating…":"Loading wallet…";
 try{
  const res=await fetch("/api/economy",op?{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(op),cache:"no-store"}:{cache:"no-store"});
  if(res.status===401){state=null;if(grid)grid.replaceChildren();if(login)login.hidden=false;if(status)status.textContent="Sign in with Google to access your Coins and Collection.";if(coins)coins.textContent=grid?"Sign in":"Store";return;}
  const data=await res.json();if(!res.ok)throw Error(data.error||"Wallet unavailable");
  state=data;if(login)login.hidden=true;if(status)status.textContent=op?"Updated successfully.":"Equipped outfits appear on your profile and in emote previews.";
 }catch(e){if(status)status.textContent=e.message||"Wallet unavailable. Reload to retry.";}
 finally{busy=false;draw();}
}
if(grid){const filters=document.querySelectorAll("#economy-categories button");for(const button of filters)button.addEventListener("click",()=>{category=button.dataset.category;for(const b of filters)b.setAttribute("aria-pressed",String(b===button));draw();});const store=document.getElementById("show-store"),collection=document.getElementById("show-collection");for(const [button,name] of [[store,"store"],[collection,"collection"]])button.addEventListener("click",()=>{tab=name;store.setAttribute("aria-pressed",String(tab==="store"));collection.setAttribute("aria-pressed",String(tab==="collection"));draw();});}
if(coins)load();
})();