(()=>{'use strict';
if(window.__CASEIRINHO_CASHBACK_AUTO_REFRESH_967__)return;
window.__CASEIRINHO_CASHBACK_AUTO_REFRESH_967__=true;

const core=()=>window.CaseirinhoCashback960;
let lastRefresh=0,lastPhone='';
function identity(){return core()?.customer?.()||{phone:'',cpf:'',name:''}}
function valid(i){return /^\d{11}$/.test(i?.phone||'')}
async function refresh({force=false,render=false}={}){
  const i=identity(),api=core();if(!valid(i)||!api?.queryBalance)return false;
  if(!force&&lastPhone===i.phone&&Date.now()-lastRefresh<30000)return false;
  const data=await api.queryBalance(true);
  if(!data||identity().phone!==i.phone)return false;
  lastPhone=i.phone;lastRefresh=Date.now();return true;
}
function improveCopy(){
  const btn=document.getElementById('navCashback');if(btn)btn.setAttribute('aria-label','Meu cashback');
  const consult=document.getElementById('cashbackWallet963Consult');if(consult)consult.textContent='Atualizar agora';
  const status=document.getElementById('cashbackWallet963Status');if(status&&!valid(identity()))status.textContent='Confirme seu WhatsApp na entrada. Depois o saldo será atualizado automaticamente.';
  const rule=document.querySelector('.cashback-wallet-rule');if(rule)rule.textContent='Quando o pedido é marcado como entregue ou retirado, o cashback elegível é lançado automaticamente no ERP. Esta tela apenas mostra o saldo; você não precisa consultar para liberar o crédito.';
}

function bind(){
  improveCopy();
  document.addEventListener('click',e=>{
    if(e.target?.closest?.('#navCashback'))setTimeout(()=>{improveCopy();refresh({force:true,render:true})},80);
    if(e.target?.closest?.('#navOrders'))setTimeout(()=>refresh({force:false}),250);
  });
  for(const id of ['cPhone','cCpf'])document.getElementById(id)?.addEventListener('blur',()=>setTimeout(()=>refresh({force:true}),80));
  window.addEventListener('caseirinho:customer-identified',()=>{lastRefresh=0;lastPhone='';Promise.resolve().then(()=>refresh({force:true}))});
  window.addEventListener('focus',()=>setTimeout(()=>refresh({force:false}),120));
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)setTimeout(()=>refresh({force:false}),120)});
  setTimeout(()=>refresh({force:false}),700);
  setInterval(()=>{if(!document.hidden)refresh({force:false})},60000);
}

if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',bind,{once:true});else bind();
window.CaseirinhoCashbackAuto967={refresh,identity};
})();
