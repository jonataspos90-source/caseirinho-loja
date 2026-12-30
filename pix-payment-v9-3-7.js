(()=>{'use strict';

if(window.__CASEIRINHO_PIX_PAYMENT_937__)return;
window.__CASEIRINHO_PIX_PAYMENT_937__=true;

const CFG=window.CASEIRINHO_CONFIG||{};
const API=String(CFG.apiUrl||'https://john-cloud-api-production.up.railway.app').replace(/\/+$/,'');
const STORE=String(new URLSearchParams(location.search).get('empresa')||new URLSearchParams(location.search).get('loja')||CFG.storeSlug||'caseirinho').trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9-]/g,'-').replace(/-+/g,'-').replace(/^-|-$/g,'')||'caseirinho';
const PREFIX='john_store_'+STORE+'_';
const ORDERS_KEY=PREFIX+'orders_v1';
const HISTORY_KEY=PREFIX+'customer_history_v1';
const OFFICIAL_KEY='69195483000123';
const S=v=>String(v??'');
const N=v=>Number(v)||0;
const A=v=>Array.isArray(v)?v:[];
const norm=v=>S(v).normalize('NFD').replace(/[\u0300-\u036f]/g,'').trim().toUpperCase().replace(/[\s-]+/g,'_');
const esc=v=>S(v).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const money=v=>N(v).toLocaleString('pt-BR',{style:'currency',currency:'BRL'});
const CHECKOUT_NOTE_HTML='<b>💠 Pix pelo CNPJ do Caseirinho</b><br>Depois que a loja aceitar seu pedido, o QR Code do pagamento ficará disponível em <b>Meus pedidos</b>. Após pagar, avise pelo app; a equipe conferirá o extrato antes de confirmar.';

function read(k,f){try{const x=JSON.parse(localStorage.getItem(k)||'null');return x??f}catch(_){return f}}
function orders(){
  const current=read(ORDERS_KEY,[]);
  if(A(current).length)return A(current);
  if(STORE==='caseirinho')return A(read('caseirinho_my_orders_v83',[]));
  return[];
}
function history(){
  const h=read(HISTORY_KEY,{});
  if(S(h?.session).trim())return h;
  if(STORE==='caseirinho')return read('caseirinho_customer_history_v1',{});
  return{};
}
function toast(msg){
  const e=document.getElementById('toast');
  if(e){e.textContent=msg;e.classList.add('show');clearTimeout(toast.t);toast.t=setTimeout(()=>e.classList.remove('show'),2600);return}
  alert(msg);
}
function acceptedPix(o){
  const st=norm(o?.status||o?.payload?.status||'');
  return st==='ACEITO'&&!['PAID','NOT_REQUIRED'].includes(o?.encomendaSazonal?.depositStatus)&&o?.encomendaSazonal?.depositRequired!==false&&o?.pagamentoPix?.status!=='CONFIRMADO_MANUALMENTE'&&/PIX/i.test(S(o?.formaPagamento||o?.payload?.formaPagamento))&&!/MERCADO[ _-]?PAGO/i.test(S(o?.formaPagamento||o?.payload?.formaPagamento));
}
function codeOf(o){return S(o?.codigo||o?.code||o?.id)}
function findOrderFromCard(card){
  const shown=S(card?.querySelector('.order-top b')?.textContent).trim();
  if(shown){
    const x=orders().find(o=>codeOf(o)===shown||S(o?.id)===shown);
    if(x)return x;
  }
  return null;
}
function latestAcceptedPix(){return [...orders()].reverse().find(acceptedPix)||null}
function credentials(o){
  const h=history();
  return {token:S(o?.publicToken||o?.token).trim()||undefined,historySession:S(h?.session).trim()||undefined};
}
async function requestPix(o,amount){
  if(!o?.id)throw new Error('Pedido não localizado. Atualize Meus pedidos.');
  const auth=credentials(o);
  if(!auth.token&&!auth.historySession)throw new Error('Atualize Meus pedidos para liberar o pagamento seguro deste pedido.');
  const r=await fetch(API+'/api/v1/public/store/'+encodeURIComponent(STORE)+'/orders/'+encodeURIComponent(o.id)+'/pix?_pix='+Date.now(),{
    method:'POST',cache:'no-store',headers:{'Content-Type':'application/json','Cache-Control':'no-cache'},body:JSON.stringify({...auth,...(amount===undefined?{}:{amount})})
  });
  let j={};try{j=await r.json()}catch(_){}
  if(!r.ok)throw new Error(j?.error||('Erro HTTP '+r.status));
  // Nunca apresente comprovante com valor/QR incompleto ou código inventado.
  const pix=j.pix;
  if(!pix||!(Number(pix.valor)>0)||!String(pix.copiaECola||'').startsWith('000201')||!String(pix.qrCodeDataUrl||'').startsWith('data:image/png;base64,')||!String(pix.nome||'').trim())
    throw new Error('O servidor não entregou uma cobrança PIX completa. Atualize o pedido e tente novamente.');
  if(amount!==undefined&&Math.round(Number(pix.valor)*100)!==Math.round(amount*100))throw Error('O valor retornado diverge do escolhido. Não pague este código.');
  return pix;
}
async function reportPixPayment(o){
  if(!o?.id)throw new Error('Pedido não localizado. Atualize Meus pedidos.');
  const auth=credentials(o);
  if(!auth.token&&!auth.historySession)throw new Error('Atualize Meus pedidos para avisar a loja.');
  const r=await fetch(API+'/api/v1/public/store/'+encodeURIComponent(STORE)+'/orders/'+encodeURIComponent(o.id)+'/pix/reported?_pix='+Date.now(),{
    method:'POST',cache:'no-store',headers:{'Content-Type':'application/json','Cache-Control':'no-cache'},body:JSON.stringify(auth)
  });
  let j={};try{j=await r.json()}catch(_){}
  if(!r.ok)throw new Error(j?.error||('Erro HTTP '+r.status));
  return j;
}
function ensureCss(){
  if(document.getElementById('caseirinhoPix937Style'))return;
  const st=document.createElement('style');st.id='caseirinhoPix937Style';st.textContent=`
  .pix-card[data-pix-937="1"]{border:1px solid #d8c5a0;background:linear-gradient(145deg,#fffdf8,#f8f3e9);border-radius:16px;padding:14px;margin-top:12px}.pix-card[data-pix-937="1"] .pix-pay-actions{display:grid;gap:8px;margin-top:12px}.pix-card[data-pix-937="1"] .pix-pay-primary{border:0;border-radius:12px;padding:12px 14px;background:#0b6b4f;color:#fff;font-weight:900;cursor:pointer}.pix-card[data-pix-937="1"] .pix-pay-note{font-size:12px;color:#5f6368;line-height:1.45;margin-top:8px}.pix-checkout-note{grid-column:1/-1;border:1px solid #b7decf;background:#f2fbf7;color:#174c3c;border-radius:12px;padding:10px 12px;font-size:12px;line-height:1.45}.pix937-overlay{position:fixed;inset:0;z-index:2147483000;background:rgba(12,20,35,.68);display:flex;align-items:center;justify-content:center;padding:16px}.pix937-card{width:min(460px,96vw);max-height:94vh;overflow:auto;background:#fff;border-radius:22px;box-shadow:0 28px 90px rgba(0,0,0,.32);padding:20px}.pix937-head{display:flex;justify-content:space-between;gap:12px;align-items:flex-start}.pix937-head h2{margin:0;color:#0b6b4f;font-size:24px}.pix937-close{border:0;background:#f1f5f9;border-radius:10px;width:40px;height:40px;font-size:18px;cursor:pointer}.pix937-value{text-align:center;font-size:30px;font-weight:950;color:#172033;margin:10px 0}.pix937-qr{display:block;width:min(320px,80vw);height:auto;margin:8px auto 14px;border:10px solid #fff;border-radius:14px;box-shadow:0 5px 24px rgba(0,0,0,.10)}.pix937-info{border:1px solid #e2e8f0;border-radius:13px;padding:11px 12px;margin:10px 0;font-size:13px;line-height:1.5}.pix937-code{width:100%;min-height:92px;resize:none;border:1px solid #cbd5e1;border-radius:11px;padding:10px;font:11px ui-monospace,SFMono-Regular,Menlo,monospace;word-break:break-all}.pix937-actions{display:grid;gap:9px;margin-top:12px}.pix937-actions button{border:0;border-radius:12px;padding:13px 14px;font-weight:900;cursor:pointer}.pix937-copy{background:#0b6b4f;color:#fff}.pix937-secondary{background:#eef2f7;color:#263238}.pix937-security{font-size:11px;color:#64748b;text-align:center;line-height:1.4;margin-top:10px}`;document.head.appendChild(st);
}
async function copyText(value,msg){
  const field=document.querySelector('#pix937Overlay .pix937-code');
  if(field&&field.value===value){field.focus();field.select();field.setSelectionRange(0,value.length);try{if(document.execCommand('copy')===true){toast(msg);return}}catch(_){}}
  try{await navigator.clipboard.writeText(value);toast(msg);return}catch(_){}
  if(field&&field.value===value){field.focus();field.select();toast('Toque e segure o código e escolha Copiar.');return}
  toast('Não foi possível copiar automaticamente. Copie a chave exibida na tela.');
}
function closeModal(){document.getElementById('pix937Overlay')?.remove()}
function choosePixAmount(o){
  if(!o?.encomendaSazonal)return Promise.resolve(undefined);
  const minimum=Number(o.encomendaSazonal.depositDue),total=Number(o.total);
  if(!(minimum>0&&total>=minimum))return Promise.reject(Error('Atualize o pedido para conferir o valor.'));
  ensureCss();closeModal();
  return new Promise(resolve=>{
    const ov=document.createElement('div');ov.id='pix937Overlay';ov.className='pix937-overlay';
    ov.innerHTML='<div class="pix937-card" role="dialog" aria-modal="true"><h2>Quanto deseja pagar agora?</h2><p>Encomenda '+esc(codeOf(o))+' · Total '+money(total)+'</p><div class="pix937-actions"><button type="button" class="pix937-copy" data-min>50% · '+money(minimum)+'</button><button type="button" class="pix937-secondary" data-full>100% · '+money(total)+'</button></div><label>Ou informe outro valor (R$)<input data-amount type="number" inputmode="decimal" step="0.01" min="'+minimum.toFixed(2)+'" max="'+total.toFixed(2)+'" value="'+minimum.toFixed(2)+'" style="width:100%;font-size:20px;padding:10px"></label><p data-remaining>Saldo previsto: '+money(total-minimum)+'</p><div role="status" data-error></div><div class="pix937-actions"><button type="button" class="pix937-copy" data-generate>Gerar Pix Copia e Cola</button><button type="button" class="pix937-secondary" data-cancel>Voltar</button></div></div>';
    document.body.appendChild(ov);
    const input=ov.querySelector('[data-amount]'),remaining=ov.querySelector('[data-remaining]');
    const refresh=()=>{const v=input.valueAsNumber;remaining.textContent=Number.isFinite(v)&&v>=minimum&&v<=total?'Saldo previsto: '+money(Math.round((total-v)*100)/100):'Informe um valor entre '+money(minimum)+' e '+money(total);};
    const finish=v=>{ov.remove();resolve(v)};
    input.oninput=refresh;
    ov.querySelector('[data-min]').onclick=()=>{input.value=minimum.toFixed(2);refresh()};
    ov.querySelector('[data-full]').onclick=()=>{input.value=total.toFixed(2);refresh()};
    ov.querySelector('[data-cancel]').onclick=()=>finish(null);
    ov.querySelector('[data-generate]').onclick=()=>{const v=input.valueAsNumber;if(!input.checkValidity()||!Number.isFinite(v)){ov.querySelector('[data-error]').textContent='Informe um valor válido entre '+money(minimum)+' e '+money(total);return;}finish(v)};
  });
}
function showPix(o,pix){
  ensureCss();closeModal();
  const ov=document.createElement('div');ov.id='pix937Overlay';ov.className='pix937-overlay';
  const key=S(pix?.chave);const pretty=key.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/,'$1.$2.$3/$4-$5');
  const alreadyReported=S(o?.pagamentoPix?.status)==='INFORMADO_PELO_CLIENTE';
  const alreadyConfirmed=S(o?.pagamentoPix?.status)==='CONFIRMADO_MANUALMENTE';
  const expTime=Date.parse(S(pix?.expiraEm||pix?.expiresAt||''));
  const expiryNote=Number.isFinite(expTime)?'<div class="pix937-expiry" data-pix-expiry>Prazo informado pelo emissor: <b>'+esc(new Date(expTime).toLocaleString('pt-BR'))+'</b></div>':'<div class="pix937-expiry">Esta cobrança não possui prazo automático informado. Pague somente o valor escolhido e confira o saldo com a loja. Não pague duas vezes.</div>';
  ov.innerHTML=`<div class="pix937-card" role="dialog" aria-modal="true"><div class="pix937-head"><div class="pix937-brand-row"><img src="./icons/icon-192.png?v=clean-20261004" width="54" height="54" alt="Caseirinho Massas Artesanais"><div><small>Pedido ${esc(codeOf(o))}</small><h2>Recibo PIX</h2><span>Caseirinho Massas Artesanais</span></div></div><button type="button" class="pix937-close" data-pix-close>✕</button></div><div class="pix937-warning"><strong>⚠️ Atenção à segurança</strong><p>O Caseirinho não solicita pagamentos adicionais por PIX ou taxas extras após o fechamento. Confira sempre o nome do recebedor e o valor exibidos pelo seu banco.</p></div><h3 class="pix937-almost">Falta pouco! Seu pedido está quase concluído.</h3><p class="pix937-instructions">Pague com PIX no aplicativo do seu banco seguindo as orientações abaixo.</p>${expiryNote}<div class="pix937-value">${money(pix?.valor)}</div><img class="pix937-qr" src="${esc(pix?.qrCodeDataUrl)}" alt="QR Code PIX do pedido"><div class="pix937-info"><b>Chave PIX oficial:</b> ${esc(pretty)}<br><b>Recebedor:</b> ${esc(pix?.nome||'Caseirinho')}<br><b>TXID:</b> ${esc(pix?.txid||'-')}</div><label><b>PIX copia e cola</b><textarea class="pix937-code" readonly>${esc(pix?.copiaECola||'')}</textarea></label><ol class="pix937-steps"><li>Copie o código PIX.</li><li>Abra o aplicativo do seu banco.</li><li>Escolha pagar com PIX copia e cola.</li><li>Cole o código e confira o destinatário e o valor.</li><li>Confirme o pagamento.</li></ol><div class="pix937-bank-note"><strong>Importante:</strong> o recebedor mostrado pelo banco deve corresponder aos dados da cobrança: <b>${esc(pix?.nome||'')}</b>. Não pague se houver divergências.</div><div class="pix937-actions"><button type="button" class="pix937-copy" data-copy-code>Copiar PIX copia e cola</button><button type="button" class="pix937-secondary" data-copy-key>Copiar somente a chave</button><button type="button" class="pix937-secondary" data-pix-reported${alreadyReported||alreadyConfirmed?' disabled':''}>${alreadyConfirmed?'✅ Pagamento confirmado pela loja':alreadyReported?'✅ Pagamento informado':'Já paguei — avisar o Caseirinho'}</button><button type="button" class="pix937-secondary" data-pix-close>Fechar</button></div><div class="pix937-security" data-pix-report-status>${alreadyConfirmed?'Pagamento conferido e confirmado pelo Caseirinho.':alreadyReported?'Recebemos seu aviso. O pagamento continua pendente até a equipe conferir o extrato.':'Depois de pagar, avise pelo app. O pedido só será marcado como pago após a conferência do Caseirinho.'}</div></div>`;
  document.body.appendChild(ov);
  ov.querySelector('[data-pix-close]')?.focus();
  ov.onclick=e=>{if(e.target===ov||e.target.closest('[data-pix-close]'))closeModal()};
  ov.querySelector('[data-copy-code]').onclick=()=>copyText(S(pix?.copiaECola),'PIX copia e cola copiado.');
  ov.querySelector('[data-copy-key]').onclick=()=>copyText(key,'Chave PIX copiada.');
  ov.querySelector('[data-pix-reported]').onclick=async event=>{
    const button=event.currentTarget,status=ov.querySelector('[data-pix-report-status]');
    button.disabled=true;button.textContent='Enviando aviso...';
    try{
      const result=await reportPixPayment(o);
      const updated={...o,pagamentoPix:result.pagamentoPix||{status:'INFORMADO_PELO_CLIENTE',informadoEm:new Date().toISOString()}};
      const all=orders().map(x=>S(x?.id)===S(updated.id)?{...x,...updated}:x);
      if(!all.some(x=>S(x?.id)===S(updated.id)))all.push(updated);
      writeJson(ORDERS_KEY,all);
      button.textContent='✅ Pagamento informado';
      status.textContent='Recebemos seu aviso. O pagamento continua pendente até a equipe conferir o extrato.';
    }catch(error){button.disabled=false;button.textContent='Já paguei — avisar o Caseirinho';status.textContent=error.message||'Não foi possível enviar o aviso. Atualize Meus pedidos e tente novamente.';}
  };
}
async function generate(button,o){
  if(button.disabled)return;button.disabled=true;const old=button.textContent;button.textContent='Gerando QR Code...';
  try{const amount=await choosePixAmount(o);if(amount===null)return;const pix=await requestPix(o,amount);showPix(o,pix)}catch(e){toast(e.message||'Não foi possível gerar o PIX.')}finally{button.disabled=false;button.textContent=old}
}
function patchPixCards(){
  ensureCss();
  document.querySelectorAll('.pix-card').forEach(card=>{
    if(card.dataset.pix937==='1')return;
    card.dataset.pix937='1';
    const oldTitle=card.querySelector('.pix-title');if(oldTitle&&oldTitle.textContent!=='💠 PIX disponível para pagamento')oldTitle.textContent='💠 PIX disponível para pagamento';
    const actions=document.createElement('div');actions.className='pix-pay-actions';actions.innerHTML=`<button class="pix-pay-primary" type="button" data-generate-pix-937>Gerar Pix Copia e Cola</button><div class="pix-pay-note">Pague com o CNPJ do Caseirinho por qualquer banco. Depois, toque em “Já paguei” para avisar a equipe; o pedido só será confirmado após a conferência.</div>`;card.appendChild(actions);
    actions.querySelector('[data-generate-pix-937]').onclick=()=>generate(actions.querySelector('[data-generate-pix-937]'),findOrderFromCard(card.closest('.order-card')));
  });
}
function patchCheckout(){
  const payment=document.getElementById('payment');if(!payment)return;
  let note=document.getElementById('pixCheckoutNote937');
  if(!note){
    note=document.createElement('div');note.id='pixCheckoutNote937';note.className='pix-checkout-note';note.style.display='none';
    payment.closest('label')?.insertAdjacentElement('afterend',note);
  }
  const show=/PIX/i.test(S(payment.value))&&!/MERCADO[ _-]?PAGO/i.test(S(payment.value));
  const nextDisplay=show?'block':'none';
  if(note.style.display!==nextDisplay)note.style.display=nextDisplay;
  if(show&&note.dataset.pixContent!=='1'){
    note.innerHTML=CHECKOUT_NOTE_HTML;
    note.dataset.pixContent='1';
  }
  if(!payment.dataset.pix937){payment.dataset.pix937='1';payment.addEventListener('change',patchCheckout,{passive:true})}
}

function init(){patchCheckout();patchPixCards()}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',()=>setTimeout(init,250),{once:true});else setTimeout(init,100);
let scheduled=false;
function schedulePatch(){
  if(scheduled)return;scheduled=true;
  requestAnimationFrame(()=>{scheduled=false;patchCheckout();patchPixCards()});
}
function relevantMutation(records){
  return records.some(r=>[...r.addedNodes].some(n=>n.nodeType===1&&(n.matches?.('#payment,.order-card,.pix-card')||n.querySelector?.('#payment,.order-card,.pix-card'))));
}
const mo=new MutationObserver(records=>{if(relevantMutation(records))schedulePatch()});
try{if(document.body)mo.observe(document.body,{childList:true,subtree:true});else document.addEventListener('DOMContentLoaded',()=>mo.observe(document.body,{childList:true,subtree:true}),{once:true})}catch(_){}
[600,1600,3500,7000].forEach(ms=>setTimeout(init,ms));

window.CaseirinhoPixPayment937={version:'9.3.7',stability:'9.4.1',generateForOrder:async id=>{const o=orders().find(x=>S(x.id)===S(id));const amount=await choosePixAmount(o);if(amount===null)return null;const pix=await requestPix(o,amount);showPix(o,pix);return pix}};
})();
