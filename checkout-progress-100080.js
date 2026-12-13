(()=>{'use strict';
const E=id=>document.getElementById(id);
function boot(){
 const drawer=E('cartDrawer'),panel=drawer?.querySelector('.drawer-panel'),form=E('checkout');
 if(!panel||!form||E('checkoutProgress100080'))return;
 const bar=document.createElement('section');bar.id='checkoutProgress100080';bar.setAttribute('aria-label','Etapas e resumo do pedido');
 bar.innerHTML='<nav aria-label="Etapas do pedido"><button type="button" data-step="0">1. Carrinho</button><button type="button" data-step="1">2. Dados</button><button type="button" data-step="2">3. Pagamento</button><button type="button" data-step="3">4. Confirmação</button></nav><div class="progress-summary"><span id="checkoutItems100080"></span><strong id="checkoutTotal100080"></strong></div>';
 panel.querySelector('.drawer-head').after(bar);
 const style=document.createElement('style');style.textContent='#checkoutProgress100080{position:sticky;top:0;z-index:12;background:#fff;padding:10px 4px;border-bottom:1px solid #eadce1;box-shadow:0 4px 12px #0001}#checkoutProgress100080 nav{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:4px}#checkoutProgress100080 button{border:1px solid #ddd;background:#faf6f7;border-radius:9px;padding:8px 2px;font-size:11px;white-space:normal;color:#57152d}#checkoutProgress100080 button[aria-current="step"]{background:#7b1438;color:white;border-color:#7b1438}#checkoutProgress100080 .progress-summary{display:flex;justify-content:space-between;align-items:center;gap:8px;padding:8px 4px 0;font-size:12px}#checkoutTotal100080{font-size:16px;color:#7b1438;text-align:right}';document.head.append(style);
 const steps=[E('cartItems'),form.querySelector('h3'),E('payment')?.closest('label'),E('obs')?.closest('label')||form.querySelector('[type=submit]')];
 const buttons=[...bar.querySelectorAll('[data-step]')];
 let current=-1,frame=0,clickedStep=-1;
 function active(i){if(i===current)return;current=i;buttons.forEach((b,j)=>{if(i===j)b.setAttribute('aria-current','step');else b.removeAttribute('aria-current')})}
 function updateStep(){
  frame=0;if(!drawer.classList.contains('open'))return;
  const edge=Math.max(bar.getBoundingClientRect().bottom,panel.getBoundingClientRect().top)+28;
  let step=0;
  for(let i=1;i<steps.length;i++){const el=steps[i];if(el&&el.getClientRects().length&&el.getBoundingClientRect().top<=edge)step=i;}
  // Se o último bloco não puder chegar ao topo por falta de conteúdo abaixo, ainda é a confirmação.
  if(panel.scrollTop>0&&panel.scrollHeight-panel.clientHeight-panel.scrollTop<=3&&steps[3]?.getBoundingClientRect().top<panel.getBoundingClientRect().bottom-70)step=3;
  if(clickedStep!==-1){const el=steps[clickedStep];if(el?.getBoundingClientRect().top<=edge||step===clickedStep)clickedStep=-1;else return;}
  active(step);
 }
 function scheduleStep(){if(!frame)frame=requestAnimationFrame(updateStep)}
 buttons.forEach((b,i)=>b.onclick=()=>{
  const el=steps[i];if(!el)return;
  clickedStep=i;active(i);
  const panelTop=panel.getBoundingClientRect().top,offset=bar.offsetHeight+12;
  panel.scrollTo({top:Math.max(0,panel.scrollTop+el.getBoundingClientRect().top-panelTop-offset),behavior:'auto'});
  clickedStep=-1;scheduleStep();
 });
 function refresh(){
  const count=E('cartCount')?.textContent?.trim()||'0',mode=E('mode')?.value==='ENTREGA'?'Entrega':'Retirada';
  const addon=window.CaseirinhoParmesaoUpsell936?.amount?.()>0?' + 1 adicional':'';
  const a=count+' item(ns)'+addon+' · '+mode,b=E('grandTotal')?.textContent||'R$ 0,00';
  if(E('checkoutItems100080').textContent!==a)E('checkoutItems100080').textContent=a;
  if(E('checkoutTotal100080').textContent!==b)E('checkoutTotal100080').textContent=b;
  scheduleStep();
 }
 const observer=new MutationObserver(refresh);
 for(const id of ['cartCount','grandTotal'])if(E(id))observer.observe(E(id),{childList:true,subtree:true,characterData:true});
 const drawerObserver=new MutationObserver(()=>{clickedStep=-1;refresh()});drawerObserver.observe(drawer,{attributes:true,attributeFilter:['class']});
 panel.addEventListener('scroll',scheduleStep,{passive:true});window.addEventListener('resize',scheduleStep,{passive:true});
 E('mode')?.addEventListener('change',refresh);panel.addEventListener('change',refresh);
 form.addEventListener('focusin',scheduleStep);form.addEventListener('submit',()=>active(3));
 active(0);refresh();
}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',boot,{once:true});else boot();
})();
