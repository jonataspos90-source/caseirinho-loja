(()=>{'use strict';
if(window.__CASEIRINHO_CUSTOMER_CASHBACK_WALLET_963__)return;
window.__CASEIRINHO_CUSTOMER_CASHBACK_WALLET_963__=true;

const CFG=window.CASEIRINHO_CONFIG||{};
const API=String(CFG.apiUrl||'').replace(/\/+$/,'');
const STORE=String(new URLSearchParams(location.search).get('empresa')||new URLSearchParams(location.search).get('loja')||CFG.storeSlug||'caseirinho').trim().toLowerCase();
const core=()=>window.CaseirinhoCashback960;
const S=v=>String(v??'');
const N=v=>Number(v)||0;
const money=v=>N(v).toLocaleString('pt-BR',{style:'currency',currency:'BRL'});
const phone=v=>{let d=S(v).replace(/\D/g,'');if(d.startsWith('55')&&d.length>11)d=d.slice(2);return d.slice(-11)};
const doc=v=>S(v).replace(/\D/g,'');

function readState(){return core()?.readState?.()||null}
function currentIdentity(){return core()?.customer?.()||{phone:'',cpf:'',name:''}}
function validIdentity(c){return phone(c?.phone).length===11&&phone(c.phone)===currentIdentity().phone}
function maskPhone(v){const d=phone(v);if(d.length<10)return d;const ddd=d.slice(0,2),a=d.slice(2,-4),b=d.slice(-4);return `(${ddd}) ${a}-${b}`}
function formatCpf(v){const d=doc(v).slice(0,11);return d.replace(/(\d{3})(\d)/,'$1.$2').replace(/(\d{3})(\d)/,'$1.$2').replace(/(\d{3})(\d{1,2})$/,'$1-$2')}

function injectStyle(){
  if(document.getElementById('cashbackWallet963Style'))return;
  const style=document.createElement('style');
  style.id='cashbackWallet963Style';
  style.textContent=`
    .bottom-nav.cashback-wallet-enabled{grid-template-columns:repeat(6,minmax(0,1fr))}
    #navCashback{color:#166534}
    #navCashback .cashback-wallet-nav-value{display:none;position:absolute;top:-5px;right:1px;min-width:35px;max-width:64px;padding:3px 5px;border-radius:999px;background:#166534;color:#fff;font-size:8px;font-weight:950;line-height:1.1;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;box-shadow:0 3px 10px #0002}
    #navCashback.has-balance .cashback-wallet-nav-value{display:block}
    .cashback-wallet-overlay{position:fixed;inset:0;z-index:180;background:#15101aa3;backdrop-filter:blur(7px);display:none;place-items:center;padding:16px}
    .cashback-wallet-overlay.open{display:grid}
    .cashback-wallet-card{width:min(470px,100%);max-height:90vh;overflow:auto;background:#fff;border-radius:24px;padding:20px;box-shadow:0 30px 90px #0004}
    .cashback-wallet-head{display:flex;align-items:flex-start;justify-content:space-between;gap:12px;padding-bottom:13px;border-bottom:1px solid #e6e8ef}
    .cashback-wallet-head h2{margin:0;color:#14532d;font-size:22px}.cashback-wallet-head p{margin:4px 0 0;color:#6f7688;font-size:12px;line-height:1.4}
    .cashback-wallet-close{border:1px solid #e6e8ef;background:#f7f7f9;border-radius:12px;padding:8px 11px;font-weight:850;color:#17223b}
    .cashback-wallet-balance{margin:16px 0;padding:18px;border-radius:18px;background:linear-gradient(135deg,#ecfdf5,#f0fdf4);border:1px solid #86efac;text-align:center}
    .cashback-wallet-balance small{display:block;color:#166534;font-weight:800}.cashback-wallet-balance strong{display:block;margin-top:4px;color:#14532d;font-size:34px;line-height:1.05}
    .cashback-wallet-details{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin:10px 0 14px}.cashback-wallet-detail{padding:11px;border-radius:13px;background:#f8fafc;border:1px solid #e6e8ef}.cashback-wallet-detail span{display:block;color:#6f7688;font-size:10px;font-weight:800}.cashback-wallet-detail b{display:block;margin-top:3px;color:#17223b;font-size:13px}
    .cashback-wallet-form{display:grid;gap:10px}.cashback-wallet-form label{display:grid;gap:5px;font-size:11px;font-weight:850;color:#17223b}.cashback-wallet-form input{width:100%;border:1px solid #dfe3ea;border-radius:12px;padding:12px;outline:none}.cashback-wallet-form input:focus{border-color:#22c55e;box-shadow:0 0 0 3px #22c55e18}
    .cashback-wallet-actions{display:flex;gap:8px;margin-top:12px}.cashback-wallet-actions button{flex:1;border:0;border-radius:13px;padding:12px 14px;font-weight:900}.cashback-wallet-consult{background:#166534;color:#fff}.cashback-wallet-refresh{background:#e7f6ec;color:#14532d}
    .cashback-wallet-status{min-height:18px;margin-top:10px;font-size:12px;line-height:1.4;color:#64748b}.cashback-wallet-status.ok{color:#166534}.cashback-wallet-status.err{color:#b4233c}.cashback-wallet-status.loading{color:#475569}
    .cashback-wallet-rule{margin-top:12px;padding:10px 11px;border-radius:12px;background:#fff7ed;border:1px solid #fed7aa;color:#9a3412;font-size:11px;line-height:1.45}
    @media(max-width:420px){.bottom-nav.cashback-wallet-enabled button{font-size:16px;padding-left:1px;padding-right:1px}.bottom-nav.cashback-wallet-enabled button span{font-size:8px}.cashback-wallet-details{grid-template-columns:1fr}.cashback-wallet-balance strong{font-size:30px}}
  `;
  document.head.appendChild(style);
}

function mountNav(){
  const nav=document.querySelector('.bottom-nav');
  const whats=document.getElementById('navWhats');
  if(!nav||!whats||document.getElementById('navCashback'))return;
  nav.classList.add('cashback-wallet-enabled');
  const btn=document.createElement('button');
  btn.id='navCashback';btn.type='button';btn.setAttribute('aria-label','Consultar meu cashback');
  btn.innerHTML='💰<span>Cashback</span><i class="cashback-wallet-nav-value" id="cashbackWallet963NavValue"></i>';
  nav.insertBefore(btn,whats);
  btn.addEventListener('click',openWallet);
  updateNavAmount(readState());
}

function updateNavAmount(st=readState()){
  const btn=document.getElementById('navCashback'),tag=document.getElementById('cashbackWallet963NavValue');if(!btn||!tag)return;
  const available=validIdentity(currentIdentity())&&st?.phone===currentIdentity().phone?Math.max(0,N(st?.available)):0;
  if(st?.enabled!==false&&available>0){btn.classList.add('has-balance');tag.textContent=money(available).replace(/\s/g,' ')}
  else{btn.classList.remove('has-balance');tag.textContent=''}
}

function mountOverlay(){
  if(document.getElementById('cashbackWallet963Overlay'))return;
  const ov=document.createElement('div');ov.id='cashbackWallet963Overlay';ov.className='cashback-wallet-overlay';ov.setAttribute('aria-hidden','true');
  ov.innerHTML=`
    <section class="cashback-wallet-card" role="dialog" aria-modal="true" aria-labelledby="cashbackWallet963Title">
      <div class="cashback-wallet-head">
        <div><h2 id="cashbackWallet963Title">💰 Meu Cashback</h2><p>Consulte quanto você já tem disponível no Caseirinho.</p></div>
        <button type="button" class="cashback-wallet-close" id="cashbackWallet963Close">Fechar</button>
      </div>
      <div class="cashback-wallet-balance" id="cashbackWallet963Balance" hidden><small>Saldo disponível</small><strong id="cashbackWallet963BalanceValue">R$ 0,00</strong></div>
      <div class="cashback-wallet-details" id="cashbackWallet963Details" hidden></div>
      <div class="cashback-wallet-form">
        <label>WhatsApp identificado na entrada<input id="cashbackWallet963Phone" readonly autocomplete="off" placeholder="Confirme seu WhatsApp na entrada"></label>
      </div>
      <div class="cashback-wallet-actions">
        <button type="button" class="cashback-wallet-consult" id="cashbackWallet963Consult">Consultar saldo</button>
        <button type="button" class="cashback-wallet-refresh" id="cashbackWallet963Refresh" hidden>Atualizar</button>
      </div>
      <div class="cashback-wallet-status" id="cashbackWallet963Status">Confirme seu WhatsApp na entrada da loja para consultar.</div>
      <div class="cashback-wallet-rule">O cashback é consultado diretamente no ERP. Quando houver cupom de desconto aplicado, o cashback continua visível aqui, mas não é cumulativo com o cupom no mesmo pedido.</div>
    </section>`;
  document.body.appendChild(ov);
  const close=()=>{ov.classList.remove('open');ov.setAttribute('aria-hidden','true')};
  document.getElementById('cashbackWallet963Close').onclick=close;
  ov.addEventListener('click',e=>{if(e.target===ov)close()});
  document.getElementById('cashbackWallet963Consult').onclick=()=>lookupFromForm();
  document.getElementById('cashbackWallet963Refresh').onclick=()=>lookupFromForm(true);

}

function setStatus(text,type=''){
  const el=document.getElementById('cashbackWallet963Status');if(!el)return;el.className='cashback-wallet-status '+type;el.textContent=text;
}
function renderBalance(data,identity){
  const balance=document.getElementById('cashbackWallet963Balance'),value=document.getElementById('cashbackWallet963BalanceValue'),details=document.getElementById('cashbackWallet963Details'),refresh=document.getElementById('cashbackWallet963Refresh');
  if(!balance||!value||!details)return;
  const available=Math.max(0,N(data.available));
  const total=Math.max(available,N(data.balance));
  const reserved=Math.max(0,N(data.reserved));
  value.textContent=money(available);balance.hidden=false;
  details.innerHTML=`
    <div class="cashback-wallet-detail"><span>Total na carteira</span><b>${money(total)}</b></div>
    <div class="cashback-wallet-detail"><span>Reservado em pedido</span><b>${money(reserved)}</b></div>
    <div class="cashback-wallet-detail"><span>Percentual vigente</span><b>${N(data.percentage).toLocaleString('pt-BR')}%</b></div>
    <div class="cashback-wallet-detail"><span>Identificação</span><b>${identity.phone?maskPhone(identity.phone):'CPF informado'}</b></div>`;
  details.hidden=false;if(refresh)refresh.hidden=false;
  setStatus(available>0?'Saldo atualizado diretamente pelo ERP.':'Você ainda não possui cashback disponível.','ok');
}

function clearBalance(){
  const el=document.getElementById('cashbackWallet963Balance'),value=document.getElementById('cashbackWallet963BalanceValue'),details=document.getElementById('cashbackWallet963Details'),refresh=document.getElementById('cashbackWallet963Refresh');
  if(el)el.hidden=true;if(value)value.textContent='R$ 0,00';if(details){details.hidden=true;details.innerHTML=''}if(refresh)refresh.hidden=true;
}
async function lookupBalance(identity=currentIdentity()){
  if(!validIdentity(identity))throw new Error('Confirme seu WhatsApp na entrada da loja.');
  const data=await core()?.queryBalance?.(true);
  if(!validIdentity(identity))throw new Error('A identificação mudou. Consulte novamente.');
  if(!data)throw new Error('Não foi possível confirmar o saldo de cashback agora.');
  return data;
}
async function lookupFromForm(){
  const identity=currentIdentity();
  clearBalance();setStatus('Consultando seu cashback...','loading');
  try{const data=await lookupBalance(identity);if(validIdentity(identity))renderBalance(data,identity)}
  catch(e){if(validIdentity(identity))setStatus(e.message||'Não foi possível consultar agora.','err')}
}
function refreshView(){
  const identity=currentIdentity(),st=readState(),p=document.getElementById('cashbackWallet963Phone');
  if(p)p.value=maskPhone(identity.phone);
  updateNavAmount(st);
  clearBalance();
  if(st&&validIdentity(identity))renderBalance(st,identity);
  else setStatus(validIdentity(identity)?'Consulte o saldo atualizado do seu WhatsApp.':'Confirme seu WhatsApp na entrada da loja para consultar.');
}
function openWallet(){
  mountOverlay();
  const ov=document.getElementById('cashbackWallet963Overlay');
  ov.classList.add('open');ov.setAttribute('aria-hidden','false');
  refreshView();
  if(validIdentity(currentIdentity()))void lookupFromForm();
}
function syncWithCashbackState(){
  updateNavAmount(readState());
  window.addEventListener('caseirinho:cashback-changed',refreshView);
  for(const event of ['caseirinho:customer-identified'])window.addEventListener(event,()=>Promise.resolve().then(refreshView));
}
function init(){injectStyle();mountNav();mountOverlay();syncWithCashbackState()}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init,{once:true});else init();
window.CaseirinhoCashbackWallet963={open:openWallet,lookupBalance,updateNavAmount};
})();
