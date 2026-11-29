/* Vitrine de encomendas: categorias, grades e kits com escolha dos sabores. */
'use strict';
const B=window.CaseirinhoSeasonalBridge;
const {S,N,A,esc,money,roundMoney,cartCatalogProducts,promoApi,selectedSeasonalCampaign,seasonalCampaign,E,quickAdd,modeChanged,renderSeasonalCheckout,toast}=B;
let seasonStoreCategory='',seasonStoreCampaign='',seasonStoreVariants=new Map(),seasonPackDrafts=new Map();
const seasonCurrent=()=>seasonalCampaign(B.getSelectedCampaignId());
function seasonNavOffset(){
 const header=document.querySelector('.top'),tabs=document.getElementById('caseirinhoHubTabs');
 const height=el=>el&&el.getClientRects().length?el.getBoundingClientRect().height:0;
 const top=Math.ceil(height(header)+height(tabs));
 document.documentElement.style.setProperty('--seasonal-nav-top',top+'px');
 return top;
}
function seasonGoToCategory(){
 const root=E('seasonalProducts'),packs=E('seasonalPacks'),menu=E('seasonalCategoryFilter');
 const target=root&&!root.hidden?root:packs&&!packs.hidden?packs:menu;
 if(!target)return;
 requestAnimationFrame(()=>{
  const offset=seasonNavOffset()+(target===menu?0:menu?.getBoundingClientRect().height||0)+12;
  const top=Math.max(0,window.scrollY+target.getBoundingClientRect().top-offset);
  window.scrollTo({top,behavior:window.matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth'});
 });
}
window.addEventListener('resize',seasonNavOffset,{passive:true});
if(window.ResizeObserver){
 const observer=new ResizeObserver(seasonNavOffset);
 const header=document.querySelector('.top');
 if(header)observer.observe(header);
 // The shop hub inserts its navigation after this script has loaded.
 window.addEventListener('load',()=>{const tabs=document.getElementById('caseirinhoHubTabs');if(tabs)observer.observe(tabs);seasonNavOffset();},{once:true});
}
function seasonalMerchFilterCategory(p,grades){
 return S(p.categoryId||grades.find(g=>g.id===p.gradeId)?.categoryId||'');
}
function seasonalVariantsByPrice(variants){
 return variants.slice().sort((a,b)=>N(a.price)-N(b.price));
}
function seasonalWeightGrams(p){
 const match=String(p.variantLabel||p.name||'').match(/(\d+(?:[.,]\d+)?)\s*(kg|quilo(?:s)?|gr(?:amas?)?|g)\b/i);
 if(!match)return 0;
 const value=Number(match[1].replace(',','.'));
 return Number.isFinite(value)&&value>0?value*(/^(kg|quilo)/i.test(match[2])?1000:1):0;
}
function seasonalSizeDeal(variants){
 if(variants.length<2)return null;
 const base=variants[0],baseWeight=seasonalWeightGrams(base),basePrice=N(base.price);
 if(!(baseWeight>0&&basePrice>0))return null;
 const candidates=variants.slice(1).map(p=>{
  const weight=seasonalWeightGrams(p),price=N(p.price);
  if(!(weight>baseWeight&&price>=basePrice))return null;
  const equivalent=basePrice*weight/baseWeight;
  const savings=Math.round((equivalent-price)*100)/100;
  return savings>0?{id:p.id,savings,unitPrice:price*1000/weight}:null;
 }).filter(Boolean).sort((a,b)=>a.unitPrice-b.unitPrice);
 return candidates[0]||null;
}
function seasonalGradeMarkup(grade,variants,open){
 // Cheapest first, independent of the order returned by the API.
 variants=seasonalVariantsByPrice(variants);
 const deal=seasonalSizeDeal(variants);
 // Only an explicit customer selection overrides the cheapest default.
 const current=variants.find(p=>p.id===seasonStoreVariants.get(grade.id))||variants[0];
 const photo=current.image||grade.image||variants.find(x=>x.id===grade.coverId)?.image||variants.find(x=>x.image)?.image||'';
 return '<article class="seasonal-item seasonal-grade" data-season-grade="'+esc(grade.id)+'">'+
 (photo?'<img class="seasonal-grade-photo" src="'+esc(photo)+'" alt="'+esc(grade.name)+'" loading="lazy">':'')+
 '<div class="seasonal-item-content"><h3>'+esc(grade.name)+'</h3>'+
 '<p class="seasonal-muted"><b>'+esc(grade.choiceTitle||'Escolha o sabor ou tamanho')+'</b>'+(grade.description?' · '+esc(grade.description):'')+'</p>'+
 '<div class="seasonal-variant-options">'+variants.map(p=>
 '<button type="button" class="'+(current.id===p.id?'active':'')+(deal?.id===p.id?' seasonal-size-best':'')+'" data-season-variant="'+esc(p.id)+'" data-grade="'+esc(grade.id)+'" aria-pressed="'+(current.id===p.id)+'">'+
 esc(p.variantLabel||p.name)+'<small>'+money(p.price)+'</small>'+
 (deal?.id===p.id?'<span class="seasonal-size-value"><strong>Melhor custo-benefício</strong><span>Economize '+money(deal.savings)+'</span><span>'+money(Math.round(deal.unitPrice*100)/100)+'/kg</span></span>':'')+
 '</button>').join('')+'</div>'+
 '<p class="seasonal-variant-description">'+esc(current.description||'Preparado sob encomenda')+'</p>'+
 '<span class="seasonal-price">'+money(current.price)+'</span><br>'+
 '<small>Mínimo: '+N(current.minQuantity)+(N(current.maxQuantity)>0?' · Máximo: '+N(current.maxQuantity):'')+'</small>'+
 '<button type="button" data-season-add="'+esc(current.id)+'" '+(!open?'disabled':'')+'>🎁 Adicionar '+esc(current.variantLabel||current.name)+'</button></div></article>';
}
function seasonalPackMarkup(pack,campaign,open){
 const products=A(campaign.products).filter(p=>A(pack.productIds).includes(p.id));
 if(!products.length)return '';
 const photo=pack.image||products.find(x=>x.image)?.image||'';
 return '<article class="seasonal-pack-card" data-season-pack="'+esc(pack.id)+'">'+
 (photo?'<img class="seasonal-pack-photo" src="'+esc(photo)+'" alt="'+esc(pack.name)+'" loading="lazy">':'')+
 '<div class="seasonal-pack-body"><span class="seasonal-pack-flag">🎁 PACK VIRTUAL DE ENCOMENDAS</span><h3>'+esc(pack.name)+'</h3>'+
 '<p class="seasonal-pack-desc">'+esc(pack.description||'Escolha entre os produtos participantes e monte sua combinação com preço único.')+'</p>'+
 '<div class="seasonal-pack-price">'+money(pack.price)+'</div>'+
 '<small>✅ Preço fechado para '+N(pack.quantity)+' unidades, com os sabores participantes à sua escolha. Selecione a quantidade de cada sabor.</small>'+
 '<div class="seasonal-pack-builder">'+products.map(p=>
  '<div><label>'+esc(p.variantLabel||p.name)+'<small>Avulso: '+money(p.price)+'</small></label>'+
  '<input type="number" min="0" max="'+N(pack.quantity)+'" step="1" value="'+N(seasonPackDrafts.get(pack.id)?.[p.id]||0)+'" data-season-pack-qty="'+esc(p.id)+'" '+
  (!open?'disabled':'')+' aria-label="Quantidade '+esc(p.name)+'"></div>').join('')+'</div>'+
 '<p class="seasonal-pack-progress" data-season-pack-progress>0 de '+pack.quantity+' unidades selecionadas</p>'+
 '<p class="seasonal-pack-subtotal" data-season-pack-subtotal aria-live="polite"></p>'+
 '<button type="button" class="seasonal-pack-action" data-season-pack-add="'+esc(pack.id)+'" disabled>Escolha os sabores e quantidades</button></div></article>';
}
function seasonStoreMerchRender(){
 const c=seasonCurrent(),root=E('seasonalProducts');
 if(!c||!root)return;
 if(seasonStoreCampaign!==c.id){seasonStoreCampaign=c.id;seasonStoreCategory='';seasonStoreVariants=new Map();seasonPackDrafts=new Map();}
 const categories=A(c.categories).filter(x=>x.active).slice().sort((a,b)=>N(a.sortOrder)-N(b.sortOrder));
 const grades=A(c.grades).filter(x=>x.active).slice().sort((a,b)=>N(a.sortOrder)-N(b.sortOrder));
 const products=A(c.products),opened=c.status==='ABERTA',activeGradeIds=new Set(grades.map(g=>g.id));
 const packs=A(c.packs).filter(p=>p.active).slice().sort((a,b)=>N(a.sortOrder)-N(b.sortOrder));
 // Um produto participante aparece apenas no seu Pack Virtual, nunca duplicado na vitrine comum.
 const packProductIds=new Set(packs.flatMap(p=>A(p.productIds).map(S)));
 const regularProducts=products.filter(p=>!packProductIds.has(S(p.id)));
 // Keep a compact category menu accessible while browsing; omit empty categories.
 const availableCategories=categories.filter(cat=>products.some(p=>seasonalMerchFilterCategory(p,grades)===cat.id));
 if(seasonStoreCategory&&!availableCategories.some(cat=>cat.id===seasonStoreCategory))seasonStoreCategory='';
 const menu=E('seasonalCategoryFilter');
 const menuKey=JSON.stringify([seasonStoreCategory,availableCategories.map(cat=>[cat.id,cat.name,cat.emoji])]);
 if(menu.dataset.menuKey!==menuKey){
  menu.innerHTML='<label class="seasonal-category-label" for="seasonalCategorySelect">🍽️ Categorias</label>'+
   '<select id="seasonalCategorySelect" aria-label="Escolher categoria de encomendas"><option value="" '+(!seasonStoreCategory?'selected':'')+'>Todos os produtos</option>'+
   availableCategories.map(cat=>'<option value="'+esc(cat.id)+'" '+(seasonStoreCategory===cat.id?'selected':'')+'>'+esc(cat.name)+'</option>').join('')+
   '</select><button type="button" class="seasonal-all-categories" data-season-category="" '+(!seasonStoreCategory?'disabled':'')+'>Todos</button>';
  menu.dataset.menuKey=menuKey;
 }
 seasonNavOffset();
 const visible=p=>!seasonStoreCategory||seasonalMerchFilterCategory(p,grades)===seasonStoreCategory;
 const visiblePacks=packs.filter(pack=>products.some(p=>A(pack.productIds).includes(p.id)&&visible(p)));
 const cards=[];
 for(const grade of grades){
  const variants=regularProducts.filter(p=>p.gradeId===grade.id&&visible(p));
  if(variants.length)cards.push(seasonalGradeMarkup(grade,variants,opened));
 }
 for(const p of regularProducts){
  if(p.gradeId&&activeGradeIds.has(p.gradeId)||!visible(p))continue;
  cards.push('<article class="seasonal-item">'+
   (p.image?'<img alt="'+esc(p.name)+'" src="'+esc(p.image)+'" loading="lazy">':'')+
   '<div class="seasonal-item-content"><h3>'+esc(p.name)+'</h3><span class="seasonal-price">'+money(p.price)+'</span>'+
   '<p class="seasonal-muted">'+esc(p.description||'Produto artesanal para sua ocasião especial')+'</p>'+
   '<small>Pedido mínimo: '+N(p.minQuantity)+(N(p.maxQuantity)>0?' · máximo: '+N(p.maxQuantity):'')+'</small>'+
   '<button type="button" data-season-add="'+esc(p.id)+'" '+(!opened?'disabled':'')+'>🎁 Adicionar à encomenda</button></div></article>');
 }
 root.innerHTML=cards.join('')||(!visiblePacks.length?'<p>Nenhum produto nesta categoria.</p>':'');
 root.hidden=!cards.length&&visiblePacks.length>0;
 const packRoot=E('seasonalPacks');
 packRoot.hidden=!visiblePacks.length;
 // Show the chosen category's products first. Packs remain first in the general view.
 if(seasonStoreCategory){if(root.nextElementSibling!==packRoot)root.after(packRoot);}
 else if(packRoot.nextElementSibling!==root)root.before(packRoot);
 packRoot.innerHTML=visiblePacks.length?'<h3 class="seasonal-pack-title">🎁 Packs Virtuais de Encomendas — Monte o seu!</h3>'+
  '<div class="seasonal-pack-grid">'+visiblePacks.map(p=>seasonalPackMarkup(p,c,opened)).join('')+'</div>':'';
 packRoot.querySelectorAll('[data-season-pack]').forEach(seasonStorePackStatus);
}
window.CaseirinhoSeasonalMerch={render:seasonStoreMerchRender};
B.renderCampaigns();
function seasonStorePackStatus(card){
 const pack=A(seasonCurrent()?.packs).find(p=>p.id===card.dataset.seasonPack);
 if(!pack)return;
 const selected=[...card.querySelectorAll('[data-season-pack-qty]')].map(x=>({id:S(x.dataset.seasonPackQty),qty:Math.max(0,Math.floor(N(x.value)))}));
 const qty=selected.reduce((sum,x)=>sum+x.qty,0);
 const products=A(seasonCurrent()?.products);
 const original=selected.reduce((sum,x)=>sum+x.qty*N(products.find(p=>S(p.id)===x.id)?.price),0);
 const complete=qty===N(pack.quantity);
 const progress=card.querySelector('[data-season-pack-progress]');
 progress.textContent=qty+' de '+N(pack.quantity)+' unidades selecionadas'+(qty>N(pack.quantity)?' · acima do limite':'');
 progress.classList.toggle('ready',complete);
 const total=card.querySelector('[data-season-pack-subtotal]');
 if(total)total.textContent=qty?(complete&&original>N(pack.price)?'🎁 Preço do pack: '+money(pack.price)+' · economia de '+money(original-N(pack.price)):'Preço individual dos itens selecionados: '+money(original)+(complete?' · preço avulso já é mais vantajoso':' · sem promoção')):'Selecione um ou mais sabores para comprar avulso ou completar o pack.';
 const action=card.querySelector('[data-season-pack-add]');
 action.disabled=!qty||qty>N(pack.quantity)||!card.querySelector('[data-season-pack-qty]:not([disabled])');
 action.textContent=complete?'🎁 Adicionar Pack Virtual à encomenda':'🛒 Adicionar '+qty+' unidade(s) pelo preço individual';
}
async function seasonStorePackAdd(card){
 const c=seasonCurrent(),pack=A(c?.packs).find(p=>p.id===card.dataset.seasonPack);
 if(!pack||c.status!=='ABERTA')return toast('Pack indisponível nesta campanha.');
 if(B.getActiveCampaignId()&&B.getActiveCampaignId()!==c.id)return toast('Finalize primeiro a encomenda de outra campanha.');
 const amounts=[...card.querySelectorAll('[data-season-pack-qty]')].map(x=>({id:x.dataset.seasonPackQty,qty:N(x.value)})).filter(x=>x.qty>0);
 const selectedQty=amounts.reduce((sum,x)=>sum+x.qty,0);
 if(amounts.some(x=>!Number.isInteger(x.qty))||selectedQty<1||selectedQty>N(pack.quantity))
  return toast('Selecione de 1 a '+pack.quantity+' unidades inteiras.');
 if(amounts.some(x=>{
  const p=c.products.find(p=>p.id===x.id),existing=B.getCart().find(r=>S(r.produtoId)===x.id);
  return !p||x.qty<N(p.minQuantity)||N(p.maxQuantity)>0&&N(existing?.quantidade)+x.qty>N(p.maxQuantity);
 }))return toast('Confira os limites de quantidade dos sabores selecionados.');
 B.setActiveCampaignId(c.id);
 for(const item of amounts)await quickAdd(item.id,item.qty);
 seasonPackDrafts.delete(pack.id);seasonStoreMerchRender();
 modeChanged();renderSeasonalCheckout();
 toast(selectedQty===N(pack.quantity)?'🎁 Kit '+pack.name+' incluído. Confira o valor no carrinho.':'🛒 Produtos avulsos incluídos. O preço promocional vale quando completar o pack.');
}
document.addEventListener('click',e=>{
 const category=e.target.closest?.('[data-season-category]');
 if(category){seasonStoreCategory=category.dataset.seasonCategory;seasonStoreMerchRender();seasonGoToCategory();return;}
 const variant=e.target.closest?.('[data-season-variant]');
 if(variant){seasonStoreVariants.set(variant.dataset.grade,variant.dataset.seasonVariant);seasonStoreMerchRender();return;}
 const pack=e.target.closest?.('[data-season-pack-add]');
 if(pack)seasonStorePackAdd(pack.closest('[data-season-pack]'));
});
document.addEventListener('change',e=>{
 if(e.target.id==='seasonalCategorySelect'){
  seasonStoreCategory=S(e.target.value);
  seasonStoreMerchRender();
  seasonGoToCategory();
 }
});
document.addEventListener('input',e=>{
 if(e.target.closest?.('[data-season-pack-qty]')){
  const card=e.target.closest('[data-season-pack]'),draft={};
  card.querySelectorAll('[data-season-pack-qty]').forEach(x=>{draft[x.dataset.seasonPackQty]=Math.max(0,Math.floor(N(x.value)))});
  seasonPackDrafts.set(card.dataset.seasonPack,draft);
  seasonStorePackStatus(card);
 }
});
