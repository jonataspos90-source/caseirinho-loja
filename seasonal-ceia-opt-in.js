
(()=>{
'use strict';
const isCaseirinho=()=>String(window.CASEIRINHO_STORE_SCOPE||'john_store_caseirinho_')==='john_store_caseirinho_'&&window.CaseirinhoSeasonalBridge?.visibleCampaign?.()?.ceiaAssistantEnabled===true;
const init=()=>{
if(document.getElementById('ceiaDialog'))return true;
if(!window.CaseirinhoSeasonalBridge)return false;
if(!isCaseirinho()){document.getElementById('ceiaLauncher').hidden=true;document.querySelectorAll('[data-ceia-open]').forEach(e=>e.hidden=true);return false;}
const B=window.CaseirinhoSeasonalBridge,$=id=>document.getElementById(id);
const el=(tag,cls,txt)=>{const node=document.createElement(tag);if(cls)node.className=cls;if(txt!==undefined)node.textContent=txt;return node};
const launch=$('ceiaLauncher');
const dialog=el('dialog');dialog.id='ceiaDialog';dialog.setAttribute('aria-labelledby','ceiaTitle');
dialog.innerHTML='<div class="ceia-head"><img src="./icons/icon-192.png" alt=""><div><strong id="ceiaTitle">Chef Caseirinho</strong><small>Seu assistente de encomendas</small></div><button type="button" class="ceia-close" aria-label="Fechar assistente">✕</button></div><div class="ceia-scroll"><div id="ceiaContent"></div><p class="ceia-status" id="ceiaStatus" role="status"></p><p class="ceia-note">Sugestões de porções são estimativas. Valores, disponibilidade, descontos, datas e pagamento são confirmados no carrinho da loja.</p></div>';
document.body.append(dialog);
const root=$('ceiaContent'),status=$('ceiaStatus');
let campaignId='',people=4,style='balanced',draft=new Map(),busy=false;
const campaigns=()=>Array.from($('seasonalCampaignTabs')?.querySelectorAll('[data-season-tab]')||[]).map(n=>B.seasonalCampaign(n.dataset.seasonTab)).filter(Boolean);
const openCampaigns=()=>campaigns().filter(c=>c.status==='ABERTA'&&Array.isArray(c.products)&&c.products.length);
const current=()=>B.seasonalCampaign(campaignId);
const valid=()=>{const c=current();return c&&c.status==='ABERTA'&&c.products?.length&&!B.campaignSummary().fallback};
const money=v=>B.money(v);
const norm=x=>String(x||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
const category=p=>{const t=norm(p.name);if(/rabanada|churros|sobremesa|doce/.test(t))return 'dessert';if(/maionese|salpicao|farofa|batata|conserva/.test(t))return 'side';if(/empad|coxinha|risole|salgado|catupiry explodido|bolinha/.test(t))return 'starter';if(/nhoque|talharim|lasanha|panqueca|kibe|quibe|torta|massa/.test(t)&&!/molho\s*(sugo|branco|bolonhesa)/.test(t.replace(/^.*?(?=molho)/,'')))return 'main';if(/nhoque|talharim|lasanha|panqueca|kibe|quibe|torta/.test(t))return 'main';return 'other'};
const weight=p=>{const m=String((p.variantLabel||'')+' '+(p.name||'')).match(/(\d+(?:[.,]\d+)?)\s*(kg|quilo(?:s)?|gr(?:amas?)?|g)\b/i);return m?Number(m[1].replace(',','.'))*(/^(kg|quilo)/i.test(m[2])?1000:1):0};
const minimum=p=>Math.max(1,Math.ceil(Number(p.minQuantity)||1));
const max=p=>Number(p.maxQuantity)>0?Math.floor(Number(p.maxQuantity)):999;
const eligible=p=>Number(p.price)>0&&max(p)>=minimum(p)&&p.id!==undefined;
const bubble=t=>root.append(el('p','ceia-bubble',t));
const actions=()=>{const a=el('div','ceia-actions');root.append(a);return a};
const btn=(parent,t,fn,primary=false)=>{const b=el('button',primary?'ceia-primary':'',t);b.type='button';b.addEventListener('click',fn);parent.append(b);return b};
const reset=()=>{root.replaceChildren();status.textContent='';dialog.querySelector('.ceia-scroll').scrollTop=0};
const close=()=>{if(!busy&&dialog.open)dialog.close()};
dialog.querySelector('.ceia-close').onclick=close;
dialog.addEventListener('cancel',e=>{if(busy)e.preventDefault()});
dialog.addEventListener('close',()=>launch.focus());
function start(){
 reset();campaignId='';bubble('Olá! 👋 Sou o Chef Caseirinho. Vamos montar uma ceia deliciosa? Escolha a ocasião.');
 const a=actions(),available=openCampaigns();
 for(const c of available)btn(a,(/natal/i.test(c.title)?'🎄 ':/ano novo|reveillon/i.test(norm(c.title))?'🥂 ':'🎁 ')+c.title,()=>{campaignId=c.id;choosePeople()},true);
 if(!available.length){bubble('Não há campanhas abertas disponíveis neste momento. Você pode atualizar o cardápio ou voltar à loja.');btn(a,'Atualizar campanhas',async()=>{status.textContent='Consultando cardápio...';try{await B.refreshCampaigns()}catch(_){}start()});}
 btn(a,'Ver cardápio de encomendas',()=>{close();document.querySelector('[data-hub-target="encomendas"]')?.click()});
}
function choosePeople(){
 reset();bubble('Vamos preparar sua encomenda de '+(current()?.title||'uma data especial')+'! Para quantas pessoas?');
 const a=actions();for(const n of [2,4,6,8,10,12])btn(a,n+' pessoas',()=>{people=n;chooseStyle()},n===4);
 const label=el('label','','Outra quantidade (1 a 100 pessoas)');const input=el('input');input.type='number';input.min='1';input.max='100';input.step='1';input.value=String(people);label.append(input);root.append(label);
 const b=actions();btn(b,'Continuar',()=>{const n=Number(input.value);if(!Number.isInteger(n)||n<1||n>100){status.textContent='Informe uma quantidade inteira entre 1 e 100.';return}people=n;chooseStyle()},true);btn(b,'Voltar',start);
}
function chooseStyle(){
 reset();bubble('Ótimo! Ceia para '+people+' '+(people===1?'pessoa':'pessoas')+'. Qual estilo você prefere?');
 const a=actions();for(const [k,t] of [['economy','💰 Econômica'],['balanced','🍝 Completa'],['premium','✨ Caprichada']])btn(a,t,()=>{style=k;recommend()},k==='balanced');btn(a,'Voltar',choosePeople);
}
function recommend(){
 if(!valid()){start();status.textContent='A campanha não está disponível. Atualize o cardápio.';return}
 draft=new Map();
 const pool=current().products.filter(eligible);
 const groups=style==='economy'?[['main',250],['side',100]]:style==='premium'?[['main',300],['main',150],['side',130],['starter',100],['dessert',100]]:[['main',250],['side',120],['starter',70],['dessert',80]];
 for(const [kind,portion] of groups){
  const target=people*portion;
  const choices=pool.filter(p=>category(p)===kind&&!draft.has(String(p.id))).map(p=>{
   const grams=weight(p);
   // Sem gramagem explícita, sugerir uma embalagem mínima, não inventar rendimento.
   const q=Math.min(max(p),Math.max(minimum(p),grams?Math.ceil(target/grams):minimum(p)));
   return {p,q,score:q*Number(p.price)+(grams?Math.max(0,target-grams*q)*0.2+Math.max(0,grams*q-target)*0.002:1000)};
  }).sort((a,b)=>a.score-b.score);
  if(choices.length){const {p,q}=choices[0];draft.set(String(p.id),q)}
 }
 if(!draft.size&&pool.length)draft.set(String(pool[0].id),minimum(pool[0]));
 review();
}
function review(){
 reset();
 if(!valid()){start();status.textContent='Campanha indisponível; nenhuma encomenda foi criada.';return}
 const c=current(),pool=c.products.filter(eligible);
 bubble('Aqui está uma sugestão para '+people+' '+(people===1?'pessoa':'pessoas')+'! Ajuste os itens e quantidades como quiser. Use 0 para remover.');
 const items=el('div');root.append(items);
 const addLabel=el('label','','Adicionar outro produto da campanha');const select=el('select');const placeholder=el('option','','Selecione um produto');placeholder.value='';select.append(placeholder);
 for(const p of pool){const o=el('option','',p.name+' · '+money(p.price));o.value=String(p.id);select.append(o)}
 addLabel.append(select);root.append(addLabel);const a=actions();
 const total=el('div','ceia-total');const totalText=el('strong');const deposit=el('small','ceia-note');total.append(totalText,el('br'),deposit);
 const sum=()=>{let value=0;for(const [id,q] of draft){const p=pool.find(x=>String(x.id)===id);if(p)value+=q*Number(p.price)}return Math.round(value*100)/100};
 function updateTotal(){const value=sum();totalText.textContent='Subtotal estimado: '+money(value);deposit.textContent='Sinal estimado (50%, antes de frete e descontos): '+money(Math.ceil(value*100/2)/100);submit.disabled=busy||!(value>0)}
 function renderItems(){
  items.replaceChildren();for(const [id,q] of draft){const p=pool.find(x=>String(x.id)===id);if(!p)continue;
   const row=el('div','ceia-item');const pic=el('div','','🍽️');if(p.image){try{const u=new URL(p.image,location.href);if(['https:','http:'].includes(u.protocol)){const img=el('img');img.src=u.href;img.alt='';img.loading='lazy';pic.replaceChildren(img)}}catch(_){}}
   const copy=el('div');copy.append(el('strong','',p.name),el('small','',money(p.price)+' / embalagem'),el('small','',weight(p)?weight(p)+' g por embalagem':'Rendimento não informado'));
   const qty=el('input');qty.type='number';qty.min='0';qty.max=String(max(p));qty.step='1';qty.value=String(q);qty.setAttribute('aria-label','Quantidade de '+p.name);
   qty.onchange=()=>{let n=Number(qty.value);if(!Number.isFinite(n))n=q;n=Math.round(n);if(n<=0)draft.delete(id);else draft.set(id,Math.max(minimum(p),Math.min(max(p),n)));renderItems();updateTotal()};row.append(pic,copy,qty);items.append(row);
  }
  if(!draft.size)items.append(el('p','ceia-note','Escolha produtos para montar sua ceia.'));
 }
 btn(a,'＋ Incluir produto',()=>{const p=pool.find(x=>String(x.id)===select.value);if(!p)return;if(draft.has(String(p.id))){status.textContent='Produto já está na lista. Ajuste a quantidade acima.';return}draft.set(String(p.id),minimum(p));renderItems();updateTotal();status.textContent=''});
 root.append(total);
 const foot=actions();const submit=btn(foot,'🛒 Adicionar seleção ao carrinho',()=>addAll(submit),true);
 btn(foot,'Refazer sugestão',chooseStyle);btn(foot,'Outra ocasião',start);
 renderItems();updateTotal();
}
async function addAll(button){
 if(busy||!draft.size)return;
 busy=true;button.disabled=true;status.textContent='Verificando campanha e carrinho...';
 const active=B.getActiveCampaignId();
 const failed=[];let added=0;
 try{
  if(active&&String(active)!==String(campaignId)){status.textContent='Seu carrinho contém outra campanha. Finalize ou remova aqueles itens primeiro.';return}
  await B.refreshCampaigns();
  if(!valid()||B.campaignSummary().loading){status.textContent='Não foi possível confirmar a campanha agora. Tente novamente.';return}
  const c=current();
  if(B.getActiveCampaignId()&&String(B.getActiveCampaignId())!==String(campaignId)){status.textContent='Já existe outra campanha no carrinho.';return}
  for(const [id,q] of [...draft]){
   const p=c.products.find(x=>String(x.id)===id);
   const old=()=>Number(B.getCart().find(x=>String(x.produtoId)===id)?.quantidade)||0;
   const before=old();
   if(!p||!eligible(p)||q<minimum(p)||before+q>max(p)){failed.push(p?.name||id);continue}
   B.setActiveCampaignId(c.id);
   await B.quickAdd(p.id,q);
   const diff=old()-before;
   if(diff>0){added++;draft.delete(id);if(diff!==q)failed.push(p.name+' (quantidade ajustada pelo carrinho)')}
   else failed.push(p.name);
  }
  B.modeChanged();B.renderSeasonalCheckout();
  if(added){if(failed.length){busy=false;review();status.textContent=added+' item(ns) adicionados. Confira os itens não incluídos integralmente: '+failed.join(', ')+'. Você pode fechar e abrir o carrinho.';return}
   busy=false;close();$('navCart')?.click();return}
  status.textContent='Nenhum item foi adicionado. Confira os limites e a disponibilidade: '+failed.join(', ');
 }catch(err){status.textContent='Não foi possível concluir. '+(added?added+' item(ns) já foram adicionados; ':'')+'Confira o carrinho antes de tentar novamente.'}
 finally{busy=false;button.disabled=false}
}
function sync(){
 launch.hidden=!isCaseirinho();
}
const open=()=>{if(!isCaseirinho()||dialog.open)return;start();dialog.showModal();if(B.campaignSummary().loading){status.textContent='Carregando as campanhas da loja...';}};
window.addEventListener('caseirinho:seasonal-updated',()=>{sync();if(dialog.open&&!campaignId&&!busy)start()});sync();
launch.openCeia=open;return true;
};
function addHomeEntry(){
 if(!isCaseirinho()||document.getElementById('ceiaHomeEntry'))return;
 const hero=document.querySelector('#caseirinhoShopHub .hub-hero');
 if(!hero)return;
 const wrap=document.createElement('div');wrap.id='ceiaHomeEntry';
 const b=document.createElement('button');b.type='button';b.className='ceia-entry-button';b.setAttribute('data-ceia-open','');b.setAttribute('aria-haspopup','dialog');b.textContent='👨‍🍳 Monte sua ceia com o Chef Caseirinho';
 const note=document.createElement('small');note.textContent='Escolha quantas pessoas e receba uma sugestão de cardápio.';
 wrap.append(b,note);hero.append(wrap);
}
document.addEventListener('click',e=>{
 const b=e.target.closest?.('[data-ceia-open]');if(!b)return;
 if(!isCaseirinho())return;
 if(init()){document.getElementById('ceiaLauncher').openCeia?.();return}
 const original=b.textContent;b.textContent='Carregando assistente...';b.disabled=true;
 let attempts=0;const timer=setInterval(()=>{
  if(init()){clearInterval(timer);b.disabled=false;b.textContent=original;document.getElementById('ceiaLauncher').openCeia?.()}
  else if(++attempts>=20){clearInterval(timer);b.disabled=false;b.textContent='Tentar abrir assistente novamente'}
 },250);
});
function boot(){init();addHomeEntry();const main=document.querySelector('main');if(main&&!document.getElementById('ceiaHomeEntry')){const observer=new MutationObserver(()=>{addHomeEntry();if(document.getElementById('ceiaHomeEntry'))observer.disconnect()});observer.observe(main,{childList:true,subtree:true});setTimeout(()=>observer.disconnect(),15000)}}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',boot,{once:true});else boot();
window.addEventListener('load',()=>{init();addHomeEntry()},{once:true});
function applyExperience(){const enabled=isCaseirinho();const launch=document.getElementById('ceiaLauncher');if(launch)launch.hidden=!enabled;if(!enabled){document.getElementById('ceiaHomeEntry')?.remove();const d=document.getElementById('ceiaDialog');if(d?.open)d.close();return;}init();addHomeEntry();}
window.addEventListener('caseirinho:seasonal-experience',applyExperience);window.addEventListener('caseirinho:seasonal-updated',applyExperience);applyExperience();
})();
