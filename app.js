(()=>{'use strict';

const CFG=window.CASEIRINHO_CONFIG||{};
const API=String(CFG.apiUrl||'').replace(/\/+$/,'');
const STORE=String(
  new URLSearchParams(location.search).get('empresa')||
  new URLSearchParams(location.search).get('loja')||
  CFG.storeSlug||
  'caseirinho'
).trim().toLowerCase()
 .normalize('NFD').replace(/[\u0300-\u036f]/g,'')
 .replace(/[^a-z0-9-]/g,'-').replace(/-+/g,'-').replace(/^-|-$/g,'')||'caseirinho';

const STORE_SCOPE='john_store_'+STORE+'_';
window.CASEIRINHO_STORE_SCOPE=STORE_SCOPE;
const CATALOG_KEY=STORE_SCOPE+'catalog_v1';
const CATALOG_PATH='/api/v1/public/store/'+encodeURIComponent(STORE)+'/catalog';
const CATALOG_BACKUP_CACHE='john-storefront-catalog-backup-v1';
const CART_KEY=STORE_SCOPE+'cart_v1';
const ORDERS_KEY=STORE_SCOPE+'orders_v1';
const SEASON_KEY=STORE_SCOPE+'seasonal_cart_v1';
const MIXED_PENDING_KEY=STORE_SCOPE+'mixed_checkout_pending_v1';
const PENDING_ORDER_KEY=STORE_SCOPE+'pending_order_v1';
const CUSTOMER_NOTICE_KEY=STORE_SCOPE+'customer_notice_v1';
const CUSTOMER_PROFILE_KEY=STORE_SCOPE+'customer_profile_v1';
const CUSTOMER_HISTORY_KEY=STORE_SCOPE+'customer_history_v1';
const E=id=>document.getElementById(id);
const S=v=>String(v??'');
const N=v=>Number(v)||0;
const A=v=>Array.isArray(v)?v:[];
const esc=v=>S(v).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const norm=v=>S(v).normalize('NFD').replace(/[\u0300-\u036f]/g,'').trim().toUpperCase().replace(/[\s-]+/g,'_');
const money=v=>N(v).toLocaleString('pt-BR',{style:'currency',currency:'BRL'});

let catalog={loja:{},produtos:[]};
// Leitura única e atualizada para os componentes de seleção de peso, descrição e galeria.
window.CaseirinhoCurrentPublicCatalog=()=>({...catalog,produtos:A(catalog.produtos).filter(isRegularMenuProduct)});
let seasonalCampaigns=[],seasonalSelected='',seasonalCampaignId='';
let mixedOrderMode='SEPARADOS',mixedRegularDatePref='',mixedRegularMethodPref='';
let lastCatalogLoadedAt=0,lastOrderPollAt=0,orderPollRequested=false;
let cart=readJson(CART_KEY,[]);
let activeCategory='';
let selectedProduct=null;
let selectedGradeId='';
let currentImages=[];
let cepResolved=false;
let catalogBusy=false;
let catalogConnected=false;
let catalogRecoveryTimer=null;
let catalogRecoveryCount=0;
let profileHydrated=false;
let confirmedCustomer=null; // identidade confirmada na entrada desta aba, nunca o preenchimento automático do checkout
let pollBusy=false;
let historySyncBusy=null;
let activeQuoteNotice='';
let mercadoPagoOnline=false;
const MP_CREDIT_LABEL='Cartão de crédito online (Mercado Pago)';
 const MP_DEBIT_LABEL='Cartão de débito online (Mercado Pago)';
 const MP_PIX_LABEL='Pix online (Mercado Pago)';
 const PIX_CNPJ_LABEL='Pix pelo QR Code do CNPJ (conferência manual)';
 const MP_PAYMENT_OPTIONS=[MP_CREDIT_LABEL,MP_DEBIT_LABEL];
 const BONUS_METHOD='BONIFICACAO_CONSUMO_PROPRIO';
 const ownBonus=()=>STORE==='caseirinho'&&confirmedCustomer?.phone==='11989310929';
 // Visualização somente da interface: nunca cria pedidos ou cobranças.
 const PAYMENT_UI_PREVIEW=new URLSearchParams(location.search).get('preview_cartoes')==='1';
// Preserve the gateway method as the option value sent to the API.
 // Only its customer-facing name is neutral (no change to financial processing).
 const SEASONAL_PAY_LATER='PAGAMENTO_NO_RECEBIMENTO';
 const seasonalNeedsDeposit=c=>c?.depositRequired!==false&&c?.depositStatus!=='NOT_REQUIRED'&&c?.depositPercentage!==0;
 const seasonalPayment=c=>seasonalNeedsDeposit(c)?'PIX_SINAL_50_MANUAL':SEASONAL_PAY_LATER;
 const paymentPublicLabel=x=>x===SEASONAL_PAY_LATER?'Pagamento na entrega/retirada':x===BONUS_METHOD?'Bonificação – consumo próprio (sem cobrança)':x==='PIX_SINAL_50_MANUAL'?'Pix Ton · Sinal de 50% (conferência manual)':x===MP_CREDIT_LABEL?'Cartão de crédito':x===MP_DEBIT_LABEL?'Cartão de débito':x===MP_PIX_LABEL?'Pix Copia e Cola (confirmação automática)':x===PIX_CNPJ_LABEL?'Pix Ton · Copia e Cola ou CNPJ (conferência manual)':x;
 const mpSelected=x=>norm(x).includes('MERCADO_PAGO');
 function paymentGroup(method){
   const key=norm(method);
   if(key.includes('PIX'))return'PIX';
   if(key.includes('CREDITO')||key.includes('CREDIT'))return'CREDITO';
   if(key.includes('DEBITO')||key.includes('DEBIT'))return'DEBITO';
   if(key.includes('DINHEIRO')||key.includes('ESPECIE'))return'DINHEIRO';
   return key||'OUTRO';
 }
 function paymentOptionsFor(mode){
   if(ownBonus()&&catalogConnected)return [BONUS_METHOD];
   if(seasonalCampaignId)return catalogConnected?[seasonalPayment(selectedSeasonalCampaign())]:[];
   const onsite=A(catalog.loja?.formasPagamento).filter(x=>S(x).trim()&&!mpSelected(x)&&!['A_DEFINIR','NAO_DEFINIDO'].includes(norm(x)));
   const online=(mercadoPagoOnline||PAYMENT_UI_PREVIEW)&&catalogConnected?MP_PAYMENT_OPTIONS:[];
   const source=catalogConnected?[...online,PIX_CNPJ_LABEL,...onsite]:[];
   const seen=new Set();
   return source.filter(x=>{const k=x===MP_PIX_LABEL?'PIX_DINAMICO':paymentGroup(x);if(seen.has(k))return false;seen.add(k);return true});
 }
 function renderBankPixField(){E('bankPixRow')?.remove()}

function readJson(k,fallback){try{const x=JSON.parse(localStorage.getItem(k)||'null');return x??fallback}catch(_){return fallback}}
function writeJson(k,v){try{localStorage.setItem(k,JSON.stringify(v))}catch(_){}}
function removeLocal(k){try{localStorage.removeItem(k)}catch(_){}}

async function loadMercadoPagoConfig(){
  if(!API||STORE!=='caseirinho'){mercadoPagoOnline=false;return;}
  try{
    const response=await api('/api/v1/public/store/'+encodeURIComponent(STORE)+'/mercadopago/config');
    const enabled=response?.available===true;
    if(mercadoPagoOnline!==enabled){mercadoPagoOnline=enabled;if(E('payment'))renderCheckoutConfig()}
  }catch(_){mercadoPagoOnline=false}
}
function mpPayable(o){
  const st=norm(o?.status);
  const freight=norm(o?.freteStatus),confirm=norm(o?.encomendaConfirmacao?.status);
  if(!mercadoPagoOnline||!mpSelected(o?.formaPagamento))return false;
  if(['REJEITADO','CANCELADO','ENTREGUE','RETIRADO','CONCLUIDO','FINALIZADO'].includes(st))return false;
  if(norm(o?.analisePedido?.status)==='REJEITADO'||confirm==='REJEITADO')return false;
  if(st==='AGUARDANDO_CLIENTE_REVISAO')return false;
  if(['COTACAO_PENDENTE','COTADO'].includes(freight)&&norm(o?.freteDecisaoCliente)!=='ACEITO')return false;
  return norm(o?.pagamentoOnline?.status)!=='APROVADO';
}
function mpStatusHtml(o){
  if(!mpSelected(o?.formaPagamento))return'';
  const status=norm(o?.pagamentoOnline?.status);
  if(status==='APROVADO')return'<div class="cx-note ok">✅ '+(o.encomendaSazonal?'Sinal confirmado. Acompanhe o saldo e a data de entrega.':'Pagamento confirmado. Acompanhe o andamento do pedido.')+'</div>';
  if(status==='ESTORNADO')return'<div class="cx-note">⚠️ Pagamento estornado. Aguarde orientações da loja.</div>';
  if(status==='RECUSADO')return'<div class="cx-note">❌ Pagamento recusado. Consulte a loja antes de tentar novamente.</div>';
  if(status==='CANCELADO')return'<div class="cx-note">⚠️ Cobrança cancelada. Solicite análise da loja antes de tentar novamente.</div>';
  if(!mercadoPagoOnline)return'<div class="cx-note">🕘 Não conseguimos consultar os meios de pagamento agora. Atualize o pedido para tentar novamente; nenhuma cobrança foi confirmada.</div>';
  if(o.formaPagamento===MP_PIX_LABEL&&!o.pagamentoOnline?.status)return'<div class="cx-note">O Pix automático está suspenso. Se ainda não pagou, utilize Alterar pagamento e selecione Pix Ton. Se já pagou, consulte a loja antes de pagar novamente.</div>';
  if(!mpPayable(o))return'<div class="cx-note">🕘 O pagamento poderá ser realizado assim que o valor final do pedido e da entrega estiver definido.</div>';
  return'<div class="cx-note">🔐 '+(paymentGroup(o.formaPagamento)==='PIX'?'Gere o Pix Copia e Cola e pague no aplicativo do seu banco.':'Pague com cartão pelo ambiente seguro.')+' O pedido só será considerado pago após a confirmação bancária.</div>'+
    '<button class="primary" data-mp-pay="'+esc(o.id)+'" type="button">'+(paymentGroup(o.formaPagamento)==='PIX'?'Gerar Pix Copia e Cola':'Pagar com cartão')+'</button>';
}
function showPixCopyAndPaste(order,pix){
  const codeValue=S(pix?.copiaECola).trim();
  if(!/^000201[\s\S]+6304[0-9A-Fa-f]{4}$/.test(codeValue))throw Error('Código Pix incompleto ou inválido. Não efetue o pagamento.');
  document.getElementById('pixOnlineDialog')?.remove();
  const overlay=document.createElement('div');overlay.id='pixOnlineDialog';
  overlay.style.cssText='position:fixed;inset:0;z-index:2147483000;background:#0009;display:grid;place-items:center;padding:16px';
  overlay.innerHTML=`<section role="dialog" aria-modal="true" aria-labelledby="pixOnlineTitle" style="background:white;border-radius:18px;padding:22px;width:min(460px,100%);max-height:90vh;overflow:auto"><h2 id="pixOnlineTitle">Pix — pague com qualquer banco</h2><p>Pedido ${esc(order.codigo||order.id)} · <b>${money(order.encomendaSazonal?.depositDue??order.total)}</b></p><p>Copie o código, abra o aplicativo do seu banco e escolha <b>Pix → Copia e Cola</b>.</p><label for="pixOnlineCode">Código Pix Copia e Cola</label><textarea id="pixOnlineCode" readonly style="width:100%;min-height:110px;overflow-wrap:anywhere">${esc(pix.copiaECola)}</textarea><button type="button" class="primary" id="pixOnlineCopy">Copiar código Pix</button><p role="status" id="pixOnlineMessage">O pedido ficará pendente até a confirmação bancária.</p><button type="button" class="soft" id="pixOnlineClose">Fechar</button></section>`;
  document.body.appendChild(overlay);
  const close=()=>{overlay.remove();document.removeEventListener('keydown',onKey);};
  const onKey=e=>{if(e.key==='Escape')close();};
  document.addEventListener('keydown',onKey);
  E('pixOnlineClose').onclick=close;
  E('pixOnlineCopy').onclick=async()=>{
    const code=E('pixOnlineCode');
    code.focus();code.select();code.setSelectionRange(0,code.value.length);
    let copied=false;
    try{copied=document.execCommand('copy')}catch(_){}
    if(!copied){try{if(!navigator.clipboard?.writeText)throw Error();await navigator.clipboard.writeText(codeValue);copied=true}catch(_){}}
    E('pixOnlineMessage').textContent=copied?'Código copiado. No banco, escolha Pix Copia e Cola e confira o valor antes de pagar.':'Não foi possível copiar automaticamente. Pressione o código acima, escolha Selecionar tudo e Copiar. Depois cole no banco.';
  };
  E('pixOnlineCopy').focus();
}
function showPaymentFeedback(button,message,error=false){
  if(!button?.isConnected){if(message)toast(message);return;}
  let feedback=button.nextElementSibling;
  if(!feedback?.classList.contains('mp-inline-feedback')){feedback=document.createElement('div');feedback.className='cx-note mp-inline-feedback';feedback.setAttribute('role','status');button.insertAdjacentElement('afterend',feedback);}
  feedback.textContent=message;feedback.hidden=!message;feedback.style.color=error?'#991b1b':'';feedback.style.background=error?'#fff1f2':'';
}
async function startMercadoPagoPayment(order,button){
  if(!order?.id||!order?.publicToken)return showPaymentFeedback(button,'Não foi possível recuperar a autorização deste pedido. Atualize o histórico ou recupere seus pedidos antes de pagar.',true);
  if(!mercadoPagoOnline)return showPaymentFeedback(button,'Pagamento online indisponível no momento. Consulte a loja.',true);
  if(button){button.disabled=true;button.textContent=paymentGroup(order.formaPagamento)==='PIX'?'Gerando Pix...':'Gerando pagamento seguro...';showPaymentFeedback(button,'Solicitando a cobrança ao Mercado Pago. Não feche esta tela nem repita o pagamento.');}
  try{
    const out=await api('/api/v1/public/store/'+encodeURIComponent(STORE)+'/orders/'+
      encodeURIComponent(order.id)+'/mercadopago/checkout',{
      method:'POST',body:JSON.stringify({publicToken:order.publicToken})
    });
    if(out.pix?.copiaECola){showPixCopyAndPaste(order,out.pix);showPaymentFeedback(button,'Código Pix gerado. O pagamento ainda depende da confirmação bancária.');if(button){button.disabled=false;button.textContent='Ver código Pix'}return;}
    if(out.pending)throw Error('O banco está gerando seu Pix. Clique novamente em alguns segundos.');
    if(paymentGroup(order.formaPagamento)==='PIX')throw Error('Código Pix indisponível. Não será aberto outro checkout; consulte o pedido e tente novamente.');
    const url=new URL(S(out.url));
    if(url.protocol!=='https:'||!/(^|\.)mercadopago\.com(\.br)?$/.test(url.hostname))
      throw Error('Link de pagamento inválido. Não prossiga.');
    window.location.assign(url.href);
  }catch(error){showPaymentFeedback(button,S(error?.message||'Falha ao gerar pagamento.'),true);
    if(button){button.disabled=false;button.textContent=paymentGroup(order.formaPagamento)==='PIX'?'Gerar Pix Copia e Cola':'Pagar com cartão'}
  }
}

function migrateLegacyCaseirinhoStorage(){
  if(STORE!=='caseirinho')return;
  const map={
    john_ecommerce_public_v1:CATALOG_KEY,
    caseirinho_cart_persistente_v1:CART_KEY,
    caseirinho_my_orders_v83:ORDERS_KEY,
    caseirinho_pending_order_v901:PENDING_ORDER_KEY,
    caseirinho_customer_notice_v911:CUSTOMER_NOTICE_KEY,
    caseirinho_customer_profile_v1:CUSTOMER_PROFILE_KEY,
    caseirinho_customer_history_v1:CUSTOMER_HISTORY_KEY
  };
  for(const [oldKey,newKey] of Object.entries(map)){
    try{
      if(localStorage.getItem(newKey)!==null)continue;
      const v=localStorage.getItem(oldKey);
      if(v!==null)localStorage.setItem(newKey,v);
    }catch(_){}
  }
}
migrateLegacyCaseirinhoStorage();
cart=readJson(CART_KEY,cart);
function customerProfile(){
  const p=readJson(CUSTOMER_PROFILE_KEY,{});
  if(!confirmedCustomer)return p;
  const same=normalizePhone(p.telefone)===confirmedCustomer.phone;
  return {...(same?p:{}),nome:confirmedCustomer.name,telefone:confirmedCustomer.phone};
}
function bindConfirmedCustomer(event){
  const name=S(event.detail?.name).trim(),phone=normalizePhone(event.detail?.phone);
  if(!name||!validPhone(phone)||event.detail?.consent!==true)return;
  confirmedCustomer=Object.freeze({name,phone});
  // A entrada é a fonte de verdade. O navegador não pode substituir a identidade no checkout.
  E('cName').value=name;E('cName').readOnly=true;
  E('cPhone').value=formatPhone(phone);E('cPhone').readOnly=true;
  for(const id of ['cName','cPhone'])E(id).setAttribute('autocomplete','off');
  if(!S(E('cep').value).replace(/\D/g,'')||!S(E('street').value).trim()){
    cepResolved=false;
    if(E('cepStatus')){E('cepStatus').className='info-box';E('cepStatus').textContent='Informe o CEP para calcular a entrega.';}
  }
  seasonalFreightQuote={phone:'',value:null,promise:null};
  mixedOrderMode='SEPARADOS';
  profileHydrated=false;
  applyCustomerProfile();
  renderCart();renderSeasonalCheckout();
}
function ensureCheckoutIdentity(){
  if(!confirmedCustomer){
    toast('Confirme seu nome e WhatsApp na entrada da loja antes de finalizar.');
    return false;
  }
  if(normalizePhone(E('cPhone').value)!==confirmedCustomer.phone||S(E('cName').value).trim()!==confirmedCustomer.name){
    E('cName').value=confirmedCustomer.name;
    E('cPhone').value=formatPhone(confirmedCustomer.phone);
    modeChanged();renderCart();renderSeasonalCheckout();
    toast('Corrigimos a identificação do pedido. Confira o total e confirme novamente.');
    return false;
  }
  return true;
}
function checkoutCustomer(){
  return {nome:confirmedCustomer.name,telefone:formatPhone(confirmedCustomer.phone),email:S(E('cEmail').value).trim(),cpf:S(E('cCpf').value).trim()};
}
window.addEventListener('caseirinho:customer-identified',bindConfirmedCustomer);
function customerHistory(){return readJson(CUSTOMER_HISTORY_KEY,{})}
function historyPhone(v){let d=S(v).replace(/\D/g,'');if(d.startsWith('55')&&d.length>11)d=d.slice(2);return d.slice(-11)}
function ownOrders(orders){const phone=historyPhone(customerProfile()?.telefone||E('cPhone')?.value);return phone?A(orders).filter(o=>historyPhone(o.cliente?.telefone)===phone):[]}
function saveCustomerHistory(session,meta={}){
  if(!S(session).trim())return;
  writeJson(CUSTOMER_HISTORY_KEY,{
    session:S(session).trim(),
    phone:historyPhone(meta.phone||customerProfile()?.telefone||E('cPhone')?.value),
    phoneSuffix:S(meta.phoneSuffix||''),
    expiresInDays:N(meta.expiresInDays)||90,
    savedAt:new Date().toISOString()
  });
}
function mergeHistoryOrders(incoming=[]){
  const current=readJson(ORDERS_KEY,[]);
  const map=new Map(current.map(x=>[S(x.id),x]));
  for(const x of A(incoming)){
    if(!x?.id)continue;
    map.set(S(x.id),{...(map.get(S(x.id))||{}),...x});
  }
  const merged=[...map.values()].sort((a,b)=>
    S(a.criadoEm||a.createdAt||a.savedAt).localeCompare(S(b.criadoEm||b.createdAt||b.savedAt))
  ).slice(-100);
  writeJson(ORDERS_KEY,merged);
  return merged;
}
async function bootstrapHistorySession(order){
  if(!order?.id||!order?.publicToken)return false;
  try{
    const r=await api('/api/v1/public/store/'+encodeURIComponent(STORE)+'/orders/history-session',{
      method:'POST',
      body:JSON.stringify({orderId:S(order.id),token:S(order.publicToken)})
    });
    if(r?.session){
      saveCustomerHistory(r.session,r);
      return true;
    }
  }catch(_){}
  return false;
}
async function ensureHistorySession(){
  const h=customerHistory();
  const phone=historyPhone(customerProfile()?.telefone||E('cPhone')?.value);
  if(S(h.session).trim()&&h.phone===phone)return true;
  const orders=readJson(ORDERS_KEY,[]);
  const candidate=[...ownOrders(orders)].reverse().find(x=>x?.id&&x?.publicToken);
  return candidate?bootstrapHistorySession(candidate):false;
}
async function syncCustomerHistory(){
  const h=customerHistory();
  if(!S(h.session).trim()||h.phone!==historyPhone(customerProfile()?.telefone||E('cPhone')?.value))return ownOrders(readJson(ORDERS_KEY,[]));
  if(historySyncBusy)return historySyncBusy;
  historySyncBusy=(async()=>{
    try{
      const r=await api(
        '/api/v1/public/store/'+encodeURIComponent(STORE)+'/orders/history?session='+
        encodeURIComponent(h.session)
      );
      return ownOrders(mergeHistoryOrders(r.orders||[]));
    }catch(_){
      return ownOrders(readJson(ORDERS_KEY,[]));
    }finally{
      historySyncBusy=null;
    }
  })();
  return historySyncBusy;
}
function saveCustomerProfileFromBody(body){
  const c=body?.cliente||{},a=body?.entrega||{};
  if(confirmedCustomer&&normalizePhone(c.telefone)!==confirmedCustomer.phone)return;
  writeJson(CUSTOMER_PROFILE_KEY,{
    nome:S(c.nome).trim(),
    telefone:S(c.telefone).trim(),
    email:S(c.email).trim(),
    cpf:S(c.cpf).trim(),
    modalidade:S(body?.modalidade||''),
    entrega:{
      cep:S(a.cep).replace(/\D/g,''),
      logradouro:S(a.logradouro).trim(),
      numero:S(a.numero).trim(),
      complemento:S(a.complemento).trim(),
      bairro:S(a.bairro).trim(),
      cidade:S(a.cidade).trim(),
      uf:S(a.uf).trim()
    },
    updatedAt:new Date().toISOString()
  });
}
function applyCustomerProfile(){
  if(profileHydrated)return;
  profileHydrated=true;
  const p=customerProfile(),a=p?.entrega||{};
  const set=(id,val)=>{const el=E(id);if(el&&!S(el.value).trim()&&S(val).trim())el.value=S(val)};
  set('cName',p.nome);
  set('cPhone',formatPhone(p.telefone));
  set('cEmail',p.email);
  set('cCpf',p.cpf);
  const mode=E('mode');
  if(mode&&p.modalidade&&[...mode.options].some(o=>o.value===p.modalidade))mode.value=p.modalidade;
  set('cep',S(a.cep).replace(/^(\d{5})(\d{3})$/,'$1-$2'));
  set('number',a.numero);
  set('street',a.logradouro);
  set('district',a.bairro);
  set('city',a.cidade);
  set('uf',a.uf);
  set('comp',a.complemento);
  if(S(a.cep).replace(/\D/g,'').length===8&&a.logradouro&&a.cidade){
    cepResolved=true;
    if(E('cepStatus')){
      E('cepStatus').className='info-box ok';
      E('cepStatus').innerHTML=`✅ Endereço salvo neste aparelho: <b>${esc(a.logradouro)}</b> · ${esc(a.bairro)} · ${esc(a.cidade)}/${esc(a.uf)}. Você pode alterar o CEP ou o número quando quiser.`;
    }
  }
  modeChanged();
}
function newRequestId(){
  try{if(crypto?.randomUUID)return crypto.randomUUID()}catch(_){}
  return 'req-'+Date.now().toString(36)+'-'+Math.random().toString(36).slice(2,12);
}
function orderFingerprint(body){
  return JSON.stringify({
    telefone:normalizePhone(body?.cliente?.telefone),
    modalidade:body?.modalidade,
    dataAtendimento:body?.dataAtendimento,
    horario:body?.horario,
    formaPagamento:body?.formaPagamento,
    entrega:body?.modalidade==='ENTREGA'?body?.entrega:{},
    itens:A(body?.itens).map(x=>({produtoId:S(x.produtoId),quantidade:N(x.quantidade)})),
    observacao:S(body?.observacao),
    campanhaSazonal:S(body?.encomendaSazonal?.campanhaId||body?.encomendaSazonal?.campaignId),
    incluirComuns:body?.encomendaSazonal?.incluirProdutosComuns===true
  });
}
function clientRequestIdFor(body){
  const signature=orderFingerprint(body),pending=readJson(PENDING_ORDER_KEY,{});
  if(pending?.id&&pending?.signature===signature)return pending.id;
  const id=newRequestId();
  writeJson(PENDING_ORDER_KEY,{id,signature,createdAt:new Date().toISOString()});
  return id;
}
function toast(msg){
  const el=E('toast');el.textContent=msg;el.classList.add('show');
  clearTimeout(toast.t);toast.t=setTimeout(()=>el.classList.remove('show'),2300);
}
async function api(path,opt={}){
  const method=S(opt.method||'GET').toUpperCase();
  // GET com cabeçalhos simples evita preflight. Nunca aborte POST de pagamento ou pedido:
  // um timeout no cliente não significa que o pedido não foi gravado no servidor.
  const headers={...(method==='GET'||method==='HEAD'?{}:{'Content-Type':'application/json'}),...(opt.headers||{})};
  const controller=(method==='GET'||method==='HEAD')&&!opt.signal&&typeof AbortController!=='undefined'
    ?new AbortController():null;
  const timeout=controller?setTimeout(()=>controller.abort(),12000):null;
  try{
    const r=await fetch(API+path+(path.includes('?')?'&':'?')+'_t='+Date.now(),{
      cache:'no-store',
      ...opt,
      ...(controller?{signal:controller.signal}:{}),
      headers
    });
    let data={};try{data=await r.json()}catch(_){}
    if(!r.ok)throw new Error(data.error||('Erro HTTP '+r.status));
    return data;
  }catch(error){
    if(controller?.signal.aborted)throw new Error('A consulta demorou mais de 12 segundos. Verifique a conexão e tente novamente.');
    throw error;
  }finally{
    if(timeout!==null)clearTimeout(timeout);
  }
}
function canonicalAvailability(p){
  if(p?.disponibilidadeEfetiva)return norm(p.disponibilidadeEfetiva);
  return norm(p?.disponibilidade||'AMBOS');
}
// Local calendar in America/Sao_Paulo; dates are inclusive.
const reaberturaWindow={pedidoInicio:'2026-12-30',pedidoFim:'2027-01-09',atendimentoInicio:'2027-01-05',atendimentoFim:'2027-01-09'};
function saleWindow(p){return p?.vigenciaVenda||p?.ecommerce?.vigenciaVenda||(String(p?.id||'').startsWith('caseirinho-reabertura-20270105-')?reaberturaWindow:null);}
function saleLocalDate(now=new Date()){const parts=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(now);const part=k=>parts.find(x=>x.type===k)?.value;return part('year')+'-'+part('month')+'-'+part('day');}
function validSaleWindow(w){return ['pedidoInicio','pedidoFim','atendimentoInicio','atendimentoFim'].every(k=>/^\d{4}-\d{2}-\d{2}$/.test(w[k]||''))&&w.pedidoInicio<=w.pedidoFim&&w.atendimentoInicio<=w.atendimentoFim;}
function isSaleWindowOpen(p,now=new Date()){const w=saleWindow(p),date=saleLocalDate(now);return !w||(validSaleWindow(w)&&date>=w.pedidoInicio&&date<=w.pedidoFim);}
function isServiceDateAllowed(p,date,now=new Date()){const w=saleWindow(p);return !w||(validSaleWindow(w)&&isSaleWindowOpen(p,now)&&/^\d{4}-\d{2}-\d{2}$/.test(date||'')&&date>=saleLocalDate(now)&&date>=w.atendimentoInicio&&date<=w.atendimentoFim);}

function cartServiceWindowAllowed(iso){return cart.every(i=>{const p=A(catalog.produtos).find(x=>S(x.id)===S(i.produtoId))||{id:i.produtoId};return isServiceDateAllowed(p,iso);});}
function canBuy(p){
  if(p&&!isSaleWindowOpen(p))return false;
  // O cache de emergência é apenas para consulta; estoque e preço devem
  // ser confirmados pela API antes de permitir nova compra.
  if(!catalogConnected)return false;
  // No Caseirinho a quantidade é conferida no ERP após o pedido, sem bloquear a compra.
  if(p?.ativo===false||p?.disponivelVenda===false||['INATIVO','ARQUIVADO','EXCLUIDO'].includes(norm(p?.status)))return false;
  if(STORE==='caseirinho')return true;
  if(typeof p?.podeComprar==='boolean')return p.podeComprar;
  const d=canonicalAvailability(p);
  return d==='SOB_ENCOMENDA'||d==='AMBOS'||N(p?.saldoDisponivel)>0;
}
function readyNeedsConfirmation(p){
  // Regras de estoque podem adiar a venda imediata, mas não devem apagar
  // a opção PRONTA_ENTREGA escolhida no cadastro do ERP.
  return norm(p?.disponibilidadeOriginal)==='PRONTA_ENTREGA'&&p?.encomendaAutomatica===true;
}
function availabilityText(p){
  const d=canonicalAvailability(p),stock=N(p?.saldoDisponivel),days=Math.max(0,N(p?.antecedenciaDias));
  if(STORE==='caseirinho'&&canBuy(p))return '✓ Disponível para pedido';
  if(readyNeedsConfirmation(p))return 'Pronta entrega · quantidade a confirmar com a loja';
  if(!canBuy(p))return 'Indisponível no momento';
  if(d==='PRONTA_ENTREGA'&&stock>0)return '✓ Pronta entrega disponível';
  if(d==='AMBOS'&&stock>0)return '✓ Pronta entrega · também aceitamos encomenda';
  const suffix=days>0?' · '+days+' dia(s) de antecedência':'';
  return (p?.encomendaAutomatica?'◷ Produção sob encomenda':'◷ Sob encomenda')+suffix;
}
function isOrderItem(p,quantity=1){
  if(!p)return false;
  const original=norm(p?.disponibilidade||'AMBOS');
  const effective=canonicalAvailability(p);
  const stock=Math.max(0,N(p?.saldoDisponivel));
  return effective==='SOB_ENCOMENDA'||(original==='AMBOS'&&N(quantity)>stock)||(original==='SOB_ENCOMENDA');
}
function pendingOrderItems(){
  return cart.map(i=>({item:i,product:A(catalog.produtos).find(p=>S(p.id)===S(i.produtoId))}))
    .filter(x=>isOrderItem(x.product,x.item.quantidade));
}
function orderNoticeHtml(items){
  const names=items.map(x=>esc(x.product?.nomeComercial||x.product?.nome||x.item.nome));
  if(items.some(x=>readyNeedsConfirmation(x.product))){
    return '<div class="cx-highlight warn"><b>Pronta entrega: confirmar quantidade de '+names.join(', ')+'</b></div>'+
      '<p>O produto está cadastrado como <b>pronta entrega</b>, mas ainda não há saldo de estoque disponível registrado para venda imediata.</p>'+
      '<p>A equipe confirmará a quantidade disponível antes de preparar ou cobrar o pedido.</p>';
  }
  return '<div class="cx-highlight warn"><b>Produto(s) sob encomenda: '+names.join(', ')+'</b></div>'+
    '<p>Você pode fazer o pedido normalmente. A equipe do Caseirinho confirmará se existe pronta entrega ou se será necessária a produção.</p>'+
    '<p><b>A data e o horário de entrega ou retirada dependem de confirmação da loja pelo WhatsApp.</b></p>';
}
function images(p){
  const arr=A(p?.imagens).filter(Boolean);
  return arr.length?arr:(p?.imagem?[p.imagem]:[]);
}
function minQty(p){return Math.max(.0001,N(p?.quantidadeMinima)||1)}
function stepQty(p){const m=minQty(p);return Number.isInteger(m)&&m>=1?1:Math.min(m,1)}
function categories(){
  return A(catalog.loja?.categorias)
    .map((c,i)=>({c,i}))
    .filter(x=>x.c&&x.c.ativo!==false&&S(x.c.id).toUpperCase()!=='GERAL')
    .sort((a,b)=>N(a.c.ordem)-N(b.c.ordem)||a.i-b.i)
    .map(x=>x.c);
}
function configuredCategory(p){
  const cs=categories();
  return cs.find(c=>S(c.id)===S(p?.categoriaId))||
         cs.find(c=>norm(c.nome)===norm(p?.categoria))||
         null;
}
// Disponibilidade de produção não equivale a exclusividade de campanha.
function isCampaignMenuItem(p){
 if(STORE!=='caseirinho'||!p)return false;
 const id=S(p.id);
 if(p.produtoSazonalExclusivo===true||p.exclusivoEncomenda===true)return true;
 const original=norm(p.disponibilidadeOriginal||p.disponibilidade||'AMBOS');
 if(original!=='SOB_ENCOMENDA'||p.encomendaAutomatica===true)return false;
 // A configuração do catálogo vem da mesma publicação, evitando que o
 // cardápio normal pisque produtos exclusivos antes da consulta sazonal.
 const campaigns=Array.isArray(catalog.loja?.encomendasSazonais)?catalog.loja.encomendasSazonais:seasonalCampaigns;
 return A(campaigns).some(c=>c.active!==false&&A(c.products).some(x=>S(x.id)===id));
}
function isPancakeSauceAddon(p){
 return /^caseirinho-panqueca-molho-(sugo|3queijos|bolonhesa|branco)-60g$/.test(S(p?.id));
}
function isRegularMenuProduct(p){return !isCampaignMenuItem(p);}
function requiresCampaign(p){return isCampaignMenuItem(p)&&!isPancakeSauceAddon(p);}
function validCampaignForProduct(p){
 const c=selectedSeasonalCampaign();
 return c?.status==='ABERTA'&&A(c.products).some(x=>S(x.id)===S(p?.id));
}

function visibleCatalogProducts(){
  // A API já esconde itens inativos. Reforce a regra para snapshots antigos
  // e restaurações do PWA: itens inativos não podem aparecer nem nas buscas.
  return A(catalog.produtos).filter(p=>isSaleWindowOpen(p)&&isRegularMenuProduct(p)&&p?.ativo!==false&&p?.publicado!==false&&
    !['INATIVO','DESATIVADO','ARQUIVADO','EXCLUIDO'].includes(norm(p?.status))&&!!configuredCategory(p));
}
function productsForCategory(cat){
  return visibleCatalogProducts().filter(p=>S(configuredCategory(p)?.id)===S(cat?.id));
}
function catalogGroups(){
  return categories().map(cat=>({
    cat,
    entries:visualEntries(productsForCategory(cat))
  })).filter(group=>group.entries.length);
}
function productCategory(p){
  return configuredCategory(p)||{id:'',nome:'Categoria não publicada',emoji:'✨'};
}
function gradeMeta(p){
  const g=A(catalog.loja?.grades).find(x=>S(x.id)===S(p?.gradeId))||{};
  const type=norm(p?.gradeTipoOpcao||g.tipoOpcao||'TAMANHO');
  const map={
    TAMANHO:['Tamanho','Tamanhos','📏'],SABOR:['Sabor','Sabores','😋'],
    RECHEIO:['Recheio','Recheios','🥟'],PESO:['Peso','Pesos','⚖️'],
    APRESENTACAO:['Apresentação','Apresentações','📦']
  };
  const m=map[type]||['Opção','Opções','✨'];
  return {
    title:S(p?.gradeTituloOpcao||g.tituloOpcao||m[0]),
    plural:S(p?.gradePluralOpcao||g.pluralOpcao||m[1]),
    icon:m[2]
  };
}
function gradeVariants(p){
  if(!p?.gradeId)return[p];
  return visibleCatalogProducts()
    .filter(x=>S(x.gradeId)===S(p.gradeId))
    .sort((a,b)=>N(a.variacaoOrdem)-N(b.variacaoOrdem)||S(a.variacaoLabel).localeCompare(S(b.variacaoLabel),'pt-BR'));
}
function visualEntries(list){
  const out=[],seen=new Set(),visibleIds=new Set(list.map(p=>S(p.id)));
  for(const p of list){
    if(!p.gradeId){out.push({rep:p,variants:[p],grouped:false});continue}
    const isPromotion=!!promoApi()?.isFeatured(p,catalog.produtos);
    if(isPromotion){out.push({rep:p,variants:[p],grouped:false,promotionSolo:true});continue}
    if(seen.has(S(p.gradeId)))continue;
    seen.add(S(p.gradeId));
    const vars=gradeVariants(p).filter(v=>visibleIds.has(S(v.id))&&!promoApi()?.isFeatured(v,catalog.produtos));
    if(!vars.length)continue;
    const cover=vars.find(v=>S(v.id)===S(p.gradeProdutoCapaId))||vars.find(canBuy)||vars[0];
    out.push({rep:cover,variants:vars,grouped:vars.length>1});
  }
  return out;
}
function isFlagOn(value){
  if(value===true||value===1)return true;
  const s=S(value).trim().toLowerCase();
  return s==='true'||s==='1'||s==='sim'||s==='yes'||s==='s';
}
function promoApi(){return window.CaseirinhoPromotions}
function productPriceInfo(p){return promoApi()?.priceInfo(p,catalog.produtos)||{regular:N(p?.preco),current:N(p?.preco),conditional:false}}
function productOfferText(p){return promoApi()?.offerText(p,catalog.produtos)||''}

function blackFridayDetails(p){
 const d=p?.promocao||p?.ecommerce?.promocao||{};
 if(S(d.tipo).toUpperCase()!=='BLACK_FRIDAY'||d.ativo!==true)return null;
 const start=Date.parse(d.inicioEm),end=Date.parse(d.fimEm),now=Date.now();
 if(!Number.isFinite(start)||!Number.isFinite(end)||start>=end||now<start||now>=end)return null;
 const dateText=value=>new Intl.DateTimeFormat('pt-BR',{timeZone:'America/Sao_Paulo',day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit'}).format(new Date(value));
 return {until:dateText(end),from:dateText(start),regular:Number(p.precoEcommerce||p.preco)||0,price:Number(d.precoPromocional)||0};
}

function productDetailsText(p){const parts=[];const peso=S(p?.pesoLiquido||p?.pesoComercial||'').trim(),rendimento=S(p?.rendimento||'').trim(),preparo=S(p?.modoPreparo||'').trim();if(peso)parts.push('Peso: '+peso);if(rendimento)parts.push('Rendimento: '+rendimento);if(preparo)parts.push('Preparo: '+preparo);if(N(p?.antecedenciaDias)>0)parts.push('Antecedência: '+N(p.antecedenciaDias)+' dia(s)');return parts.join(' · ')}
function productDescription(p){
  // Respeita a descrição comercial editada e publicada pela Central Caseirinho.
  const manual=S(p?.descricao).trim();
  if(manual)return manual;
  const grade=S(p?.gradeDescricao).trim();
  if(grade)return grade;
  const category=norm(p?.categoria||p?.categoriaNome||'');
  const rawName=S(p?.nomeComercial||p?.nome);
  if(category.includes('EMPADA')||/\\bEmpada\\b/i.test(rawName)){
    const name=rawName.replace(/\s*\(Unidade\)\s*$/i,'').replace(/^Empada\s+/i,'').trim();
    if(name){
      const connector=/^(com|de)\s+/i.exec(name)?.[1]?.toLowerCase();
      const filling=name.replace(/^(?:com|de)\s+/i,'').trim();
      return `Empada individual ${connector||'de'} ${filling}.`;
    }
    return 'Empada individual.';
  }
  return '';
}
function cartProductNameKey(value){
  return S(value).normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]/g,'');
}
function cartDisplayName(p){
  const commercial=S(p?.nomeComercial||p?.nome).trim();
  if(!p?.gradeId)return commercial;
  const variation=S(p?.variacaoLabel).trim();
  const gradeName=S(p?.gradeNome||commercial).trim();
  if(!variation)return commercial||gradeName;
  // Para sabores vendidos por peso/tamanho, preservar o sabor no nome comercial.
  const isSize=/^(?:[PMG]|\d+(?:[.,]\d+)?\s*(?:KG|G|ML|L|UN(?:IDADES?)?))$/i.test(variation);
  const base=isSize&&commercial?commercial:(gradeName||commercial);
  if(norm(base).endsWith(norm(variation)))return base;
  return base+' · '+variation;
}
function reconcileCartProducts(){
  // ID e SKU publicados pelo ERP são a autoridade. Nunca remapear pelo sabor
  // (ex.: "Frango"), pois vários produtos diferentes podem ter esse sabor.
  const products=cartCatalogProducts();
  if(!products.length)return false;
  const byId=new Map(products.map(p=>[S(p.id),p]));
  let changed=false;
  for(const item of cart){
    if(!item)continue;
    const current=byId.get(S(item.produtoId));
    const storedCode=S(item.codigo).trim(),realCode=S(current?.codigo).trim();
    const knownNames=current?[cartDisplayName(current),current.nomeComercial,current.nome,
      current.gradeId?`${current.gradeNome||current.nome} · ${current.variacaoLabel||current.nome}`:'']:[]; 
    const nameMatches=!item.nome||knownNames.some(name=>cartProductNameKey(name)===cartProductNameKey(item.nome));
    // SKU conflitante ou item antigo sem SKU e com nome incompatível:
    // impedir checkout em vez de substituir o produto silenciosamente.
    if(!current||(storedCode&&realCode&&storedCode!==realCode)||
       (!storedCode&&!nameMatches)){
      if(item.catalogMismatch!==true){item.catalogMismatch=true;changed=true}
      continue;
    }
    const canonicalName=cartDisplayName(current);
    const correctImage=images(current)[0]||'';
    const correctPrice=roundMoney(productPriceInfo(current).current);
    const set=(key,value)=>{if(item[key]!==value){item[key]=value;changed=true}};
    set('produtoId',S(current.id));
    set('codigo',realCode);
    set('nome',canonicalName);
    set('precoUnitario',correctPrice);
    set('imagem',correctImage);
    if(item.catalogMismatch){delete item.catalogMismatch;changed=true}
  }
  if(changed)writeJson(CART_KEY,cart);
  return changed;
}
function productPriceHtml(p){const x=productPriceInfo(p);return x.current<x.regular?`<span style="font-size:.8em;color:#64748b">De </span><s style="color:#64748b;font-size:.82em">${money(x.regular)}</s> <strong style="color:#15803d">Por ${money(x.current)}</strong>`:money(x.current)}
function isFeaturedProduct(p){
  return isFlagOn(p?.destaque)||isFlagOn(p?.novidade)||!!promoApi()?.isFeatured(p,catalog.produtos);
}
function cardHtml(entry){
  const p=entry.rep,vars=entry.variants,grouped=entry.grouped,c=productCategory(p);
  const im=images(p)[0],ok=vars.some(canBuy),gm=gradeMeta(p);
  const blockedByErp=vars.every(v=>v?.disponivelVenda===false);
  const priceInfos=vars.map(v=>productPriceInfo(v));
  const priceInfo=priceInfos.slice().sort((a,b)=>a.current-b.current)[0]||{regular:N(p.preco),current:N(p.preco)};
  const prices=priceInfos.map(v=>v.current),min=prices.length?Math.min(...prices):N(p.preco),max=prices.length?Math.max(...prices):N(p.preco);
  const hasPromo=vars.some(v=>productPriceInfo(v).current<productPriceInfo(v).regular||!!promoApi()?.isFeatured(v,catalog.produtos));
  const offerText=vars.map(productOfferText).find(Boolean)||'';
  const blackFriday=vars.map(blackFridayDetails).find(Boolean)||null;
  const title=grouped?(p.gradeNome||p.nome):p.nome;
  const desc=productDescription(p);
  const availability=grouped
    ?(ok?`${gm.icon} Escolha ${gm.title.toLowerCase()} para ver disponibilidade`:'Indisponível no momento')
    :availabilityText(p);
  return `<article class="product-card ${blockedByErp?'product-unavailable':''}">
    <div class="product-pic" data-view="${esc(p.id)}">
      ${im?`<img src="${esc(im)}" alt="${esc(title)}" loading="lazy"><span class="image-note">Imagem meramente ilustrativa</span>`:'<div class="no-image">🍽️</div>'}
      ${blockedByErp?'<span class="product-unavailable-ribbon">INDISPONÍVEL</span>':''}
      ${ok&&blackFriday?'<span class="bf-black-ribbon" aria-label="Oferta Black Friday">BLACK FRIDAY</span>':''}
      <div class="tags">${hasPromo&&!blackFriday?'<span class="tag" style="background:#15803d;color:#fff">PROMOÇÃO</span>':''}${vars.some(v=>isFlagOn(v.novidade))?'<span class="tag hot">NOVIDADE</span>':''}${vars.some(v=>isFlagOn(v.destaque))?'<span class="tag">DESTAQUE</span>':''}</div>
    </div>
    <div class="product-body">
      <div class="category-label">${esc(c.nome)}</div>
      <h3>${esc(title)}</h3>
      ${isUnitPancake(p)?'<div style="margin:6px 0;padding:8px;background:#fff4f7;color:#7b1438;border-radius:8px;font-size:13px;font-weight:700">❄️ Congelada · sem molho<br>Molho opcional: + R$ 2,49 / 60 g</div>':''}
      <div class="description">${esc(desc||'Produto selecionado da loja.')}</div>
      <div class="price">${grouped&&max>min+.001?'A partir de ':''}${priceInfo.current<priceInfo.regular?`<span style="font-size:.8em;color:#64748b">De </span><s style="color:#64748b;font-size:.82em">${money(priceInfo.regular)}</s> <strong style="color:#15803d">Por ${money(priceInfo.current)}</strong>`:money(min)}</div>
      ${blackFriday?`<div class="bf-validity" aria-label="Vigência Black Friday">🔴 BLACK FRIDAY · ${esc(blackFriday.from)} até ${esc(blackFriday.until)}</div>`:''}
      ${offerText?`<div style="margin-top:5px;color:#15803d;font-size:12px;font-weight:800">${esc(offerText)}</div>`:''}
      ${grouped?`<div class="variant-summary">${gm.icon} ${esc(gm.plural)}: ${vars.map(v=>esc(v.variacaoLabel||v.nome)).join(' · ')}</div>`:''}
      <div class="availability ${ok?'':'no'}">${esc(availability)}</div>
      <div class="actions">
        <button class="view-btn" data-view="${esc(p.id)}" type="button">${grouped?'Escolher '+esc(gm.title.toLowerCase()):'Ver produto'}</button>
        ${grouped?'':`<button class="add-btn" data-add="${esc(p.id)}" type="button" ${canBuy(p)&&catalog.loja?.ativo!==false?'':'disabled'} >Adicionar</button>`}
      </div>
    </div>
  </article>`;
}
function renderCatalogEntries(entries,{showPacks=false}={}){
  if(!showPacks)return entries.map(cardHtml).join('');
  const packGroups=new Map(),entryPack=new Map();
  for(const [index,entry] of entries.entries()){
    for(const p of entry.variants){
      // Na vigência da Black Friday, o produto aparece como oferta avulsa e não fica escondido no card do Pack.
      if(blackFridayDetails(p))continue;
      const d=promoApi()?.linkedPack?.(p,catalog.produtos)||p?.packVirtual||p?.ecommerce?.packVirtual||{};
      if(d.ativo!==true||d.tipo!=='LEVE_X_PAGUE_Y')continue;
      const raw=d.produtoIds||d.produtosIds||d.itensProdutoIds||d.produtos;
      const ids=Array.isArray(raw)?raw.map(x=>String(typeof x==='object'?(x.id??x.produtoId):x)).filter(Boolean):[];
      if(!ids.includes(String(p.id)))ids.push(String(p.id));
      if(ids.length<2)continue;
      const x=Math.floor(N(d.quantidadeLeve)),y=Math.floor(N(d.quantidadePague));
      const key=String(d.packId||JSON.stringify([ids.slice().sort(),x,y]));
      if(!packGroups.has(key))packGroups.set(key,{key,x,y,ids:new Set(ids),indices:new Set(),label:S(d.nome||'')});
      packGroups.get(key).indices.add(index);
      entryPack.set(index,key);
    }
  }
  const rendered=new Set(),out=[];
  entries.forEach((entry,index)=>{
    const key=entryPack.get(index),group=key&&packGroups.get(key);
    if(group){
      if(rendered.has(key))return;
      rendered.add(key);
      const members=[...group.indices].map(i=>entries[i]);
      out.push(promoPackHtml(members,group));
    }else out.push(cardHtml(entry));
  });
  return out.join('');
}
function promoPackHtml(entries,group){
  const title=group.label||`Leve ${group.x}, pague ${group.y}`;
  const items=entries.map(entry=>{
    const p=entry.rep,price=productPriceInfo(p).regular,im=images(p)[0],available=entry.variants.some(canBuy);
    return `<article class="promo-pack-item">
      <button class="promo-pack-image" data-view="${esc(p.id)}" type="button" aria-label="Ver ${esc(p.nome)}">${im?`<img src="${esc(im)}" alt="">`:'🍽️'}</button>
      <div class="promo-pack-copy"><b>${esc(p.nomeComercial||p.nome)}</b><strong>${money(price)} <small>cada</small></strong>${isOrderItem(p,1)?'<small style="display:block;color:#84530c;margin-top:5px">'+(readyNeedsConfirmation(p)?'Pronta entrega · quantidade a confirmar':'🕘 Sob encomenda · sujeita à confirmação')+'</small>':''}
      <div class="promo-pack-actions"><button class="soft" data-view="${esc(p.id)}" type="button">Ver</button><button class="primary" data-add="${esc(p.id)}" type="button" ${available&&catalog.loja?.ativo!==false?'':'disabled'}>Adicionar</button></div></div>
    </article>`;
  }).join('');
  return `<section class="promo-pack-card" aria-label="Oferta especial ${esc(title)}">
    <header class="promo-pack-heading"><span>🔥 OFERTA ESPECIAL · MONTE SEU PACK</span><h3>${esc(title)}</h3><p>Escolha seus sabores favoritos e complete ${group.x} unidades para liberar a oferta. Cada produto mantém seu preço individual; o desconto aparece automaticamente no carrinho quando as condições são atendidas.</p><div class="promo-pack-trust">✨ Mix de sabores &nbsp; · &nbsp; 💚 Desconto automático no carrinho</div></header>
    <div class="promo-pack-grid">${items}</div>
  </section>`;
}
function syncCardCartControls(root=document){
 for(const card of root.querySelectorAll('.product-card')){
  const actions=card.querySelector('.actions');if(!actions)continue;
  const buttons=[...actions.querySelectorAll('button.add-btn')];
  const add=buttons.find(b=>b.classList.contains('card-add-selected'))||buttons[0];
  if(!add)continue;
  buttons.filter(b=>b!==add).forEach(b=>b.remove());
  const id=add.classList.contains('card-add-selected')?card.dataset.selectedProductId:add.dataset.add;
  const p=id&&cartFindProduct(id),row=id&&cart.find(x=>S(x.produtoId)===S(id));
  const qty=N(row?.quantidade),old=actions.querySelector('.caseirinho-card-quantity');
  const available=p&&canBuy(p)&&catalog.loja?.ativo!==false;
  if(!available||!qty){
   old?.remove();add.hidden=false;
   if(available&&add.textContent!=='Adicionar')add.textContent='Adicionar';
   continue;
  }
  add.hidden=true;
  if(old?.dataset.productId===S(id)&&old.dataset.quantity===S(qty))continue;
  old?.remove();
  const box=document.createElement('div');box.className='caseirinho-card-quantity';box.dataset.productId=S(id);box.dataset.quantity=S(qty);
  box.style.cssText='display:flex;flex-direction:column;gap:4px;flex:1;min-width:90px;text-align:center';
  box.innerHTML='<small role="status" style="color:#166534;font-weight:800">Adicionado ✓</small><div style="display:flex;align-items:center;justify-content:space-between;gap:5px"><button class="soft" type="button" style="min-height:44px;min-width:36px" aria-label="Diminuir quantidade">−</button><b>'+esc(qty)+'</b><button class="soft" type="button" style="min-height:44px;min-width:36px" aria-label="Aumentar quantidade">+</button></div>';
  const [minus,plus]=box.querySelectorAll('button');
  minus.onclick=e=>{e.stopPropagation();const i=cart.findIndex(x=>S(x.produtoId)===S(id));if(i<0)return;const rule=selectedSeasonalCampaign()?.products?.find(x=>S(x.id)===S(id));const min=Math.max(minQty(p),N(rule?.minQuantity)||1),step=stepQty(p);if(N(cart[i].quantidade)-step<min-1e-9)cart.splice(i,1);else cart[i].quantidade-=step;renderCart()};
  plus.onclick=e=>{e.stopPropagation();void quickAdd(id)};
  actions.appendChild(box);
 }
}
window.CaseirinhoSyncCardCartControls=syncCardCartControls;
function wireProductCards(root){
  root.querySelectorAll('[data-view]').forEach(b=>b.onclick=()=>showProduct(b.dataset.view));
  root.querySelectorAll('[data-add]').forEach(b=>b.onclick=e=>{e.stopPropagation();quickAdd(b.dataset.add)});
  syncCardCartControls(root);
}
function updateCategoryHeader(){
  const group=catalogGroups().find(g=>S(g.cat.id)===S(activeCategory));
  if(!group)return;
  if(E('catalogTitle'))E('catalogTitle').textContent=group.cat.nome||'Cardápio';
  if(E('catalogCount'))E('catalogCount').textContent=group.entries.length+' produto(s)';
}
function markActiveCategory(id,centerChip=false){
  if(!id)return;
  activeCategory=S(id);
  const row=E('categories');
  if(row){
    row.querySelectorAll('[data-cat]').forEach(b=>b.classList.toggle('active',S(b.dataset.cat)===activeCategory));
    const btn=[...row.querySelectorAll('[data-cat]')].find(b=>S(b.dataset.cat)===activeCategory);
    if(centerChip&&btn){
      const left=Math.max(0,row.scrollLeft+btn.getBoundingClientRect().left-row.getBoundingClientRect().left-(row.clientWidth-btn.offsetWidth)/2);
      try{row.scrollTo({left,behavior:'smooth'})}catch(_){row.scrollLeft=left}
    }
  }
  updateCategoryHeader();
}
function categoryStickyHeight(){
  const header=document.querySelector('header.top');
  const tabs=document.querySelector('.hub-tabs');
  const row=E('categories')?.closest('.category-row')||E('categories');
  const height=el=>el&&el.getClientRects().length?el.getBoundingClientRect().height:0;
  return Math.ceil(height(header)+height(tabs)+height(row));
}
function scrollToCategory(id){
  const root=E('products');
  const target=root&&[...root.querySelectorAll('[data-category-section]')].find(x=>S(x.dataset.categorySection)===S(id));
  if(!target)return false;
  markActiveCategory(id,true);
  const margin=categoryStickyHeight()+8;
  const top=Math.max(0,window.scrollY+target.getBoundingClientRect().top-margin);
  window.scrollTo({top,behavior:'auto'});
  scheduleCategorySpy();
  return true;
}
function renderCategories(){
  const groups=catalogGroups();
  if(groups.length&&!groups.some(g=>S(g.cat.id)===S(activeCategory)))activeCategory=S(groups[0].cat.id);
  if(!groups.length)activeCategory='';
  E('categories').innerHTML=groups.map(g=>`<button type="button" class="cat-chip ${S(activeCategory)===S(g.cat.id)?'active':''}" data-cat="${esc(g.cat.id)}">${esc(g.cat.emoji||'✨')} ${esc(g.cat.nome)}</button>`).join('');
  E('categories').querySelectorAll('[data-cat]').forEach(b=>b.onclick=()=>{
    const id=S(b.dataset.cat);
    const wasSearching=!!S(E('search')?.value).trim();
    if(E('search'))E('search').value='';
    hideSearchResults();
    if(wasSearching)renderProducts();
    markActiveCategory(id,true);
    requestAnimationFrame(()=>requestAnimationFrame(()=>scrollToCategory(id)));
  });
  updateCategoryHeader();
}
let categorySpyRaf=0;
function syncActiveCategoryFromScroll(){
  categorySpyRaf=0;
  if(S(E('search')?.value).trim())return;
  const root=E('products');
  if(!root)return;
  const sections=[...root.querySelectorAll('[data-category-section]')];
  if(!sections.length)return;
  const marker=categoryStickyHeight()+12;
  let current=sections[0];
  for(const section of sections){
    if(section.getBoundingClientRect().top<=marker)current=section;
    else break;
  }
  const id=S(current.dataset.categorySection);
  if(id&&id!==activeCategory)markActiveCategory(id,true);
}
function scheduleCategorySpy(){
  if(categorySpyRaf)return;
  categorySpyRaf=requestAnimationFrame(syncActiveCategoryFromScroll);
}
function productSearchText(p){
  const cat=productCategory(p);
  return [
    p?.codigo,p?.nome,p?.descricao,p?.categoria,cat?.nome,
    p?.gradeNome,p?.variacaoLabel,p?.gradeTituloOpcao
  ].filter(Boolean).join(' ');
}
function searchEntries(query){
  const q=norm(query);
  if(!q)return[];
  return visualEntries(visibleCatalogProducts().filter(p=>norm(productSearchText(p)).includes(q)));
}
function filteredProducts(){
  const q=norm(E('search')?.value);
  return visibleCatalogProducts().filter(p=>!q||norm(productSearchText(p)).includes(q));
}
function hideSearchResults(){
  const box=E('searchResults'),input=E('search');
  if(box){box.hidden=true;box.innerHTML=''}
  if(input)input.setAttribute('aria-expanded','false');
}
function renderSearchSuggestions(){
  const box=E('searchResults'),input=E('search');
  if(!box||!input)return;
  const raw=S(input.value).trim();
  if(!raw){hideSearchResults();return}
  const entries=searchEntries(raw);
  input.setAttribute('aria-expanded','true');
  box.hidden=false;
  if(!entries.length){
    box.innerHTML='<div class="search-empty">Nenhum produto encontrado. Tente outro nome.</div>';
    return;
  }
  const top=entries.slice(0,6);
  box.innerHTML=top.map(entry=>{
    const p=entry.rep,vars=entry.variants,grouped=entry.grouped;
    const title=grouped?(p.gradeNome||p.nome):p.nome;
    const im=images(p)[0];
    const prices=vars.map(v=>N(v.preco)).filter(v=>v>=0);
    const min=prices.length?Math.min(...prices):N(p.preco);
    const priceLabel=(grouped?'A partir de ':'')+money(min);
    return '<button type="button" class="search-result" data-search-view="'+esc(p.id)+'" role="option" aria-label="'+esc(title+' · '+priceLabel)+'">'+
      '<span class="search-result-pic">'+(im?'<img src="'+esc(im)+'" alt="" loading="lazy">':'🍽️')+'</span>'+
      '<span class="search-result-copy"><b>'+esc(title)+'</b><span class="search-result-meta"><small>'+esc(productCategory(p).nome)+'</small><strong>'+esc(priceLabel)+'</strong></span></span>'+
      '<span class="search-result-arrow" aria-hidden="true">›</span></button>';
  }).join('')+
  '<button type="button" class="search-all" data-search-all>Mostrar '+entries.length+' resultado(s)</button>';
  box.querySelectorAll('[data-search-view]').forEach(b=>b.onclick=()=>{
    hideSearchResults();
    showProduct(b.dataset.searchView);
  });
  const all=box.querySelector('[data-search-all]');
  if(all)all.onclick=()=>{
    hideSearchResults();
    E('catalogSection')?.scrollIntoView({behavior:'smooth',block:'start'});
  };
}

function seasonalCampaign(id){return seasonalCampaigns.find(c=>S(c.id)===S(id))||null}
function selectedSeasonalCampaign(){return seasonalCampaign(seasonalCampaignId)}
const seasonalSplit=(amount,c=selectedSeasonalCampaign())=>{const cents=Math.round(N(amount)*100),deposit=seasonalNeedsDeposit(c)?Math.ceil(cents/2):0;return{deposit:deposit/100,balance:(cents-deposit)/100}};
function seasonVirtualProducts(){
 const c=selectedSeasonalCampaign();
 return A(c?.products).filter(p=>p.exclusive===true).map(p=>({
  id:S(p.id),codigo:S(p.id),nome:S(p.name),descricao:S(p.description),preco:N(p.price),
  imagem:S(p.image),imagens:p.image?[S(p.image)]:[],ativo:true,disponivelVenda:true,
  disponibilidade:'SOB_ENCOMENDA',quantidadeMinima:N(p.minQuantity)||1,
  limitePedido:N(p.maxQuantity)||0,produtoSazonalExclusivo:true
 }));
}
function cartCatalogProducts(){return [...A(catalog.produtos),...seasonVirtualProducts()]}
function cartFindProduct(id){return cartCatalogProducts().find(p=>S(p.id)===S(id))}
function seasonalPricing(rows){
 const products=cartCatalogProducts();
 let totals=promoApi()?.cartTotals(rows,products);
 if(!totals){
  const map=new Map(products.map(p=>[S(p.id),p])),lines=new Map();
  for(const item of rows){
   const id=S(item.produtoId),q=N(item.quantidade),price=N(map.get(id)?.preco||item.precoUnitario),total=roundMoney(price*q);
   lines.set(id,{total,unitPrice:price,savings:0,promotionLabel:'',promotionGroupId:''});
  }
  totals={lines,subtotal:roundMoney([...lines.values()].reduce((sum,x)=>sum+x.total,0)),savings:0};
 }
 const campaign=selectedSeasonalCampaign();
 return campaign&&window.CaseirinhoSeasonalPacks?.apply
   ?window.CaseirinhoSeasonalPacks.apply(totals,rows,A(campaign.packs)):totals;
}

function seasonalCartParts(){const c=selectedSeasonalCampaign();const ids=new Set(A(c?.products).map(p=>S(p.id)));return{seasonal:cart.filter(i=>ids.has(S(i.produtoId))),regular:cart.filter(i=>!ids.has(S(i.produtoId)))}}
let seasonalPhotoTimer=null,seasonalPhotoIndex=0,seasonalPhotoCampaign='',seasonalPhotoImagesKey='';
let seasonalCheckoutFrame=0;
function renderSeasonalPhotos(c){
 const host=E('seasonalPhotoCarousel'),photo=E('seasonalPhoto'),dots=E('seasonalPhotoDots');
 const images=A(c.bannerImages).filter(src=>typeof src==='string'&&(/^(https:\/\/|data:image\/(jpeg|png|webp);base64,)/i.test(src))).slice(0,8);
 const imgKey=JSON.stringify(images);
 if(seasonalPhotoCampaign===c.id&&seasonalPhotoImagesKey===imgKey)return;
 if(seasonalPhotoTimer){clearInterval(seasonalPhotoTimer);seasonalPhotoTimer=null;}
 seasonalPhotoImagesKey=imgKey;
 host.hidden=!images.length;dots.innerHTML='';
 if(!images.length){photo.removeAttribute('src');return;}
 if(seasonalPhotoCampaign!==c.id){seasonalPhotoIndex=0;seasonalPhotoCampaign=c.id;}
 seasonalPhotoIndex%=images.length;
 const draw=()=>{
  photo.src=images[seasonalPhotoIndex];
  photo.alt='Foto '+(seasonalPhotoIndex+1)+' de '+images.length+' da campanha '+c.title;
  dots.querySelectorAll('button').forEach((b,i)=>{b.classList.toggle('active',i===seasonalPhotoIndex);b.setAttribute('aria-pressed',String(i===seasonalPhotoIndex));});
 };
 dots.innerHTML=images.length>1?images.map((_,i)=>'<button type="button" data-season-photo="'+i+'" aria-label="Ver foto '+(i+1)+'"></button>').join(''):'';
 dots.onclick=e=>{const b=e.target.closest('[data-season-photo]');if(!b)return;seasonalPhotoIndex=Number(b.dataset.seasonPhoto);draw();};
 photo.onclick=()=>E('seasonalSection').scrollIntoView({behavior:'smooth',block:'start'});
 draw();
 if(images.length>1&&!window.matchMedia('(prefers-reduced-motion: reduce)').matches){
  seasonalPhotoTimer=setInterval(()=>{if(document.hidden)return;seasonalPhotoIndex=(seasonalPhotoIndex+1)%images.length;draw();},5000);
 }
}
function paymentOptionsForRegular(){
 const old=seasonalCampaignId;seasonalCampaignId='';
 try{return paymentOptionsFor(E('mode')?.value).filter(x=>x!=='PIX_SINAL_50_MANUAL')}finally{seasonalCampaignId=old}
}
function nextRegularDateForMixed(start,mode){
 let d=new Date(start+'T12:00:00Z');
 for(let i=0;i<35;i++){const iso=d.toISOString().slice(0,10);if(serviceDays(mode).includes(dayOf(iso)))return iso;d.setUTCDate(d.getUTCDate()+1)}
 return start;
}
function seasonalDateBR(x){if(!x)return'—';const [y,m,d]=S(x).split('-');return d+'/'+m+'/'+y}
// Uma falha/resultado vazio temporário da API nunca deve apagar a vitrine já conhecida.
// O backup é apenas para consulta: campanhas de fallback não permitem checkout.
const SEASONAL_LAST_GOOD_KEY='caseirinho-seasonal-last-good-v2';
let seasonalLoadFailures=0,seasonalRetryTimer=null,seasonalFallback=false,seasonalLoadBusy=false;
function safeSeasonalSnapshot(){
 const backup=readJson(SEASONAL_LAST_GOOD_KEY,null);
 return backup&&Array.isArray(backup.campaigns)?backup.campaigns.filter(c=>c&&c.id&&!String(c.id).startsWith('sazonal-caseirinho-reabertura-2027-01-')&&c.active!==false):[];
}
function scheduleSeasonalRetry(){
 // Não abandona a recuperação após cinco tentativas. Retorna gradualmente
 // até 60s e retoma assim que o cliente volta ao app ou a rede reconecta.
 if(seasonalRetryTimer||document.hidden)return;
 const delay=Math.min(60000,5000*Math.max(1,seasonalLoadFailures));
 seasonalRetryTimer=setTimeout(()=>{
  seasonalRetryTimer=null;
  if(!document.hidden)loadSeasonalCampaigns();
 },delay);
}
async function loadSeasonalCampaigns(){
 if(STORE!=='caseirinho'||seasonalLoadBusy)return;
 seasonalLoadBusy=true;
 try{
 try{
  const r=await api('/api/v1/public/store/'+encodeURIComponent(STORE)+'/seasonal-campaigns');
  if(r?.ok!==true||!Array.isArray(r.campaigns))throw Error('Resposta inválida do catálogo de encomendas');
  const savedCampaigns=safeSeasonalSnapshot();
  // Resposta válida vazia significa que o administrador despublicou as campanhas.
  // Protege também quando uma resposta temporária traz a campanha, mas sem os produtos.
  if(r.campaigns.length&&r.campaigns.every(c=>!A(c.products).length)&&savedCampaigns.some(c=>A(c.products).length))
    throw Error('Servidor retornou produtos de encomendas vazios; mantendo última vitrine conhecida');
  seasonalCampaigns=r.campaigns.filter(c=>!String(c.id).startsWith('sazonal-caseirinho-reabertura-2027-01-')&&c.active!==false);
  seasonalFallback=false;
  seasonalLoadFailures=0;
  if(seasonalRetryTimer){clearTimeout(seasonalRetryTimer);seasonalRetryTimer=null;}
  writeJson(SEASONAL_LAST_GOOD_KEY,{campaigns:seasonalCampaigns,savedAt:Date.now()});
 }catch(err){
  console.warn('[Caseirinho sazonal] falha ao carregar; vitrine protegida',err.message);
  seasonalLoadFailures++;
  const backup=seasonalCampaigns.length?seasonalCampaigns:safeSeasonalSnapshot();
  seasonalCampaigns=backup.map(c=>({...c,status:'FECHADA'}));
  seasonalFallback=seasonalCampaigns.length>0;
  scheduleSeasonalRetry();
 }
 const saved=readJson(SEASON_KEY,{});
 if(cart.length&&saved.campaignId&&seasonalCampaign(saved.campaignId))seasonalCampaignId=saved.campaignId;
 if(!seasonalCampaign(seasonalSelected))seasonalSelected=seasonalCampaigns.find(c=>c.status==='ABERTA')?.id||seasonalCampaigns[0]?.id||'';
 reconcileCartProducts();renderSeasonalCampaigns();renderSeasonalCheckout();
 if(!Array.isArray(catalog.loja?.encomendasSazonais)&&A(catalog.produtos).length){renderCategories();renderFeatured();renderProducts();renderSearchSuggestions();}
 window.dispatchEvent(new CustomEvent('caseirinho:seasonal-updated',{detail:{
  count:seasonalCampaigns.length,products:seasonalCampaigns.reduce((total,c)=>total+A(c.products).length,0),
  fallback:seasonalFallback
 }}));
 if(seasonalFallback){
  const notice=E('seasonalBannerNotice');
  if(notice)notice.textContent='⚠️ Cardápio temporariamente em consulta. Reconectando para liberar pedidos com valores atualizados.';
 }
 }finally{seasonalLoadBusy=false}
}
function renderSeasonalCampaigns(){
 const enabled=seasonalCampaigns.length>0;
 E('seasonalBanner').hidden=!enabled;E('seasonalSection').hidden=!enabled;
 if(!enabled){window.dispatchEvent(new Event('caseirinho:seasonal-experience'));return;}
 const chosen=seasonalCampaign(seasonalSelected)||seasonalCampaigns[0],orderable=chosen.status==='ABERTA';
 const theme=chosen.christmasTheme===true;const pill=document.querySelector('.seasonal-pill');if(pill)pill.textContent=theme?'🎄 ENCOMENDAS DE NATAL':'🍲 PRATOS TÍPICOS';
 window.dispatchEvent(new Event('caseirinho:seasonal-experience'));
 E('seasonalBannerTitle').textContent=chosen.title||'Encomendas especiais';
 E('seasonalBannerText').textContent=chosen.bannerText||chosen.description||'Reserve seus produtos para datas especiais.';
 const bannerNotice=E('seasonalBannerNotice');
 if(bannerNotice)bannerNotice.textContent=orderable
  ?(seasonalNeedsDeposit(chosen)?'💚 50% de sinal na encomenda · 50% na entrega ou retirada':'✅ Encomendas abertas · pagamento na entrega ou retirada')
  :chosen.status==='FECHADA'?'🔒 Encomendas fechadas no momento. Cardápio publicado para consulta.'
  :chosen.status==='AGENDADA'?'📅 Em breve: encomendas ainda não abertas.'
  :'📦 Prazo de encomendas encerrado. Confira nosso cardápio.';
 renderSeasonalPhotos(chosen);
 E('seasonalCampaignTabs').innerHTML=seasonalCampaigns.map(c=>'<button type="button" data-season-tab="'+esc(c.id)+'" class="'+(c.id===chosen.id?'active':'')+'">'+esc(c.title)+'</button>').join('');
 E('seasonalCampaignDetails').innerHTML='<div class="seasonal-campaign-details"><strong>'+esc(chosen.title)+'</strong> · '+esc(chosen.description||'')+
 '<br>📅 Encomendas: '+esc(seasonalDateBR(chosen.orderFrom))+' até '+esc(seasonalDateBR(chosen.orderUntil))+
 ' · Recebimento: '+chosen.fulfillmentDates.map(seasonalDateBR).map(esc).join(' · ')+
 '<br>📦 Quantidade mínima total: '+N(chosen.minTotalQuantity)+
 (N(chosen.minimumOrderValue)>0?' · Pedido mínimo '+money(chosen.minimumOrderValue):'')+
 (N(chosen.maximumOrderValue)>0?' · Valor máximo '+money(chosen.maximumOrderValue):'')+
 '<br><strong>'+ (orderable?(seasonalNeedsDeposit(chosen)?'✅ Encomendas abertas · 50% de sinal':'✅ Encomendas abertas · pagamento no recebimento'):chosen.status==='FECHADA'?'🔒 Encomendas fechadas no momento — produtos disponíveis apenas para consulta':chosen.status==='AGENDADA'?'🗓️ Em breve — aguarde a abertura':'📦 Prazo de encomendas encerrado')+'</strong></div>';
 E('seasonalProducts').innerHTML=chosen.products.map(p=>
 '<article class="seasonal-item">'+(p.image?'<img alt="'+esc(p.name)+'" src="'+esc(p.image)+'" loading="lazy">':'')+
 '<div class="seasonal-item-content"><h3>'+esc(p.name)+'</h3><span class="seasonal-price">'+money(p.price)+'</span>'+
 '<small>Pedido mínimo: '+N(p.minQuantity)+(N(p.maxQuantity)>0?' · máximo: '+N(p.maxQuantity):'')+'</small>'+
 '<button type="button" data-season-add="'+esc(p.id)+'" '+(!orderable?'disabled':'')+'>🎁 Adicionar à encomenda</button></div></article>'
 ).join('')||'<p>Sem produtos disponíveis nesta campanha.</p>';
 window.CaseirinhoSeasonalMerch?.render?.(chosen);
}
function renderSeasonalCheckout(){
 const c=selectedSeasonalCampaign(),visible=!!c&&seasonalCartParts().seasonal.length>0;
 E('seasonalCheckout').hidden=!visible;
 if(!visible){if(!cart.length&&seasonalCampaignId){seasonalCampaignId='';removeLocal(SEASON_KEY);}return;}
 E('seasonalCheckoutTitle').textContent=ownBonus()?c.title+' · Consumo próprio sem cobrança':c.title+(seasonalNeedsDeposit(c)?' · 50% no pedido e o restante na ':' · Pagamento na ')+(E('mode').value==='ENTREGA'?'entrega':'retirada');
 const checkoutNotice=E('seasonalCheckoutNotice');
 if(checkoutNotice)checkoutNotice.textContent=c.status==='ABERTA'
  ?(seasonalNeedsDeposit(c)?'A produção é confirmada após o recebimento do sinal mínimo. Você pode pagar até o valor total.':'Faça a encomenda agora e pague na entrega ou retirada.')
  :'🔒 Esta campanha não está aceitando novas encomendas. Os itens já existentes no carrinho não podem ser finalizados até a reabertura. Não realize o pagamento.';
 const select=E('seasonalFulfillmentDate'),prev=select.value;
 select.innerHTML='<option value="">Selecione a data da encomenda</option>'+c.fulfillmentDates.map(date=>'<option value="'+esc(date)+'">'+esc(seasonalDateBR(date))+'</option>').join('');
 const chosen=c.fulfillmentDates.includes(prev)?prev:c.fulfillmentDates.includes(E('date').value)?E('date').value:'';
 select.value=chosen;
 if(chosen)E('date').value=chosen;
 const parts=seasonalCartParts();
 if(ownBonus()){mixedOrderMode='ENCOMENDA_UNICA';E('seasonalFinanceSummary').innerHTML='<b>Bonificação – consumo próprio</b><br>Total a pagar: R$ 0,00. Autorize na Central. Não gera sinal nem número da sorte.';if(E('seasonalMixedOptions')){E('seasonalMixedOptions').hidden=true;E('seasonalMixedOptions').innerHTML='';}return;}
 const mixed=parts.regular.length>0;
 const joined=mixed&&mixedOrderMode==='ENCOMENDA_UNICA';
 const seasonalPrice=roundMoney(seasonalPricing(parts.seasonal)?.subtotal??parts.seasonal.reduce((sum,x)=>sum+N(x.precoUnitario)*N(x.quantidade),0));
 const regularPrice=roundMoney(seasonalPricing(parts.regular)?.subtotal??parts.regular.reduce((sum,x)=>sum+N(x.precoUnitario)*N(x.quantidade),0));
 const jointPrice=roundMoney(seasonalPricing(cart)?.subtotal??seasonalPrice+regularPrice);
 const fees=E('mode').value==='ENTREGA'?seasonalDeliveryFee():0;
 const regularFreight=freightInfo(true);
 const seasonTotal=roundMoney((joined?jointPrice:seasonalPrice)+fees);
 const separateNormalTotal=roundMoney(regularPrice+(regularFreight.pending?0:regularFreight.value));
 const split=seasonalSplit(seasonTotal);
 E('seasonalFinanceSummary').innerHTML=!seasonalNeedsDeposit(c)?'<b>Total previsto da encomenda: '+money(seasonTotal)+'</b><br>Pagamento integral na entrega/retirada. Nenhuma cobrança antecipada.':(joined?
  '🍲 <b>Encomenda única com todos os itens</b><br>Valor previsto: <b>'+money(seasonTotal)+'</b><br>'+
  '💚 Pagar 50% de sinal via PIX: <b>'+money(split.deposit)+'</b><br>'+
  '📦 Saldo na entrega/retirada: <b>'+money(split.balance)+'</b><br>'+
  '<small>Uma encomenda, uma numeração e um único frete (quando houver). O total será confirmado pelo servidor.</small>':
  'Total previsto da encomenda: <b>'+money(seasonTotal)+'</b><br>'+
  '💚 Sinal (50%): <b>'+money(split.deposit)+'</b><br>'+
  '📦 Na entrega/retirada: <b>'+money(split.balance)+'</b><br>'+
  '<small>Os descontos dos packs completos já estão incluídos. Valores e frete serão conferidos no servidor.</small>');
 const eligibleSubtotal=joined?jointPrice:seasonalPrice;
 if(c.luckyDrawEnabled===true)E('seasonalFinanceSummary').innerHTML+='<br><small>🍀 '+(eligibleSubtotal>=80?'Encomenda elegível ao número da sorte.':'Faltam '+money(roundMoney(80-eligibleSubtotal))+' em produtos para ganhar um número da sorte.')+'</small>'+(fees?'<br><small>🛵 Frete fixo da encomenda: '+money(fees)+'.</small>':'');
 let mixedOptions=E('seasonalMixedOptions');
 if(!mixedOptions){
  mixedOptions=document.createElement('div');
  mixedOptions.id='seasonalMixedOptions';mixedOptions.className='cx-note';
  E('seasonalFinanceSummary').insertAdjacentElement('afterend',mixedOptions);
 }
 mixedOptions.hidden=!mixed;
 if(mixed){
  const prevDate=E('mixedRegularDate')?.value||mixedRegularDatePref;
  const prevPay=E('mixedRegularPayment')?.value||mixedRegularMethodPref;
   const prevTime=E('mixedRegularTime')?.value||'';
  const methods=paymentOptionsForRegular();
  mixedOptions.innerHTML=
   '<div class="caseirinho-mixed-choice"><b>🛒 Como deseja finalizar os dois tipos de produto?</b>'+
   '<label><input type="radio" name="mixedOrderChoice" value="ENCOMENDA_UNICA"'+(joined?' checked':'')+'> <span><strong>🍲 Tudo como UMA encomenda</strong><small>Todos os produtos para a data especial, 1 pedido'+(seasonalNeedsDeposit(c)?' e 50% de sinal sobre o total.':' e pagamento no recebimento.')+'</small></span></label>'+
   '<label><input type="radio" name="mixedOrderChoice" value="SEPARADOS"'+(!joined?' checked':'')+'> <span><strong>🛍️ Separar em 2 pedidos</strong><small>Encomenda '+(seasonalNeedsDeposit(c)?'com 50% de sinal':'com pagamento no recebimento')+' + compra comum com pagamento próprio.</small></span></label></div>'+
   (joined?
    '<div class="caseirinho-mixed-all"><b>✅ Todos os itens serão entregues/retirados na data da encomenda: '+esc(seasonalDateBR(chosen))+'</b><p>Inclui '+parts.seasonal.length+' item(ns) de encomenda e '+parts.regular.length+' item(ns) comuns. O pedido será único.</p></div>':
    '<div class="caseirinho-mixed-separated"><b>📦 Serão gerados dois pedidos separados</b>'+
    '<label>Data do pedido comum *<select id="mixedRegularDate" required></select></label>'+(modeChangedValue()==='RETIRADA'?'<label>Faixa de retirada do pedido comum *<select id="mixedRegularTime" required></select></label>':'')+
    '<label>Pagamento do pedido comum *<select id="mixedRegularPayment" required>'+methods.map(v=>'<option value="'+esc(v)+'">'+esc(paymentPublicLabel(v))+'</option>').join('')+'</select></label></div>')+
   (seasonalNeedsDeposit(c)?'<section class="caseirinho-mixed-due-preview" aria-live="polite"><h4>💰 QUANTO PAGAR E QUANDO?</h4>'+
   '<div><span>💚 PIX de sinal de 50% '+(joined?'(todos os produtos)':'(encomenda)')+'</span><b>'+money(split.deposit)+'</b></div>'+
   '<small>Pague o sinal somente após o aceite da loja em Meus pedidos.</small>'+
   (joined?'':('<div><span>🛒 Compra comum ('+esc(paymentPublicLabel(prevPay&&methods.includes(prevPay)?prevPay:methods[0]||'A definir'))+')</span><b>'+money(separateNormalTotal)+'</b></div>'+
   '<small>Pagamento separado, pela modalidade escolhida. Cartão não deve ser pago por PIX.</small>'))+
   '<div><span>📦 Saldo da encomenda na entrega/retirada</span><b>'+money(split.balance)+'</b></div>'+
   '<div class="caseirinho-mixed-due-highlight"><span>💰 TOTAL DOS PAGAMENTOS INICIAIS'+(joined?'':' (EM MODALIDADES SEPARADAS)')+'</span><b>'+money(roundMoney(split.deposit+(joined?0:separateNormalTotal)))+'</b></div>'+
   '<small>'+(joined?'Este total inicial é apenas o sinal da encomenda única.':'Este total inicial inclui o sinal PIX e o pagamento do pedido comum, em operações independentes e quando liberados.')+'</small>'+
   '<p><b>Total da compra: '+money(roundMoney(seasonTotal+(joined?0:separateNormalTotal)))+'</b> · Esse valor total NÃO é um PIX a pagar agora. Valores finais podem mudar se houver ajuste de frete.</p></section>':'<section class="caseirinho-mixed-due-preview"><b>Encomenda: '+money(seasonTotal)+'</b><br>Pagamento integral na entrega/retirada.'+(joined?'':'<br>Pedido comum: '+money(separateNormalTotal)+' · pagamento separado.')+'</section>');
  const date=E('mixedRegularDate');
  if(date){
   const min=localServiceDate(Math.max(0,N(catalog.loja?.antecedenciaPadraoDias),...parts.regular.map(x=>N(cartFindProduct(x.produtoId)?.antecedenciaDias))));
    const dates=regularDateOptions(min,modeChangedValue());date.innerHTML=dates.map(iso=>'<option value="'+esc(iso)+'">'+esc(seasonalDateBR(iso))+'</option>').join('')||'<option value="">Sem data disponível</option>';if(dates.includes(prevDate))date.value=prevDate;
    const update=()=>{mixedRegularDatePref=date.value;const t=E('mixedRegularTime');if(t){const old=t.value||prevTime;const slots=regularSlots(date.value,'RETIRADA')||[];t.innerHTML=slots.map(x=>'<option value="'+esc(x.inicio)+'">'+esc(x.inicio+'–'+x.fim)+'</option>').join('')||'<option value="">Sem horário disponível</option>';if(slots.some(x=>x.inicio===old))t.value=old;}};
    date.addEventListener('change',update);update();
  }
  const pay=E('mixedRegularPayment');
  if(pay){
   if(prevPay&&methods.includes(prevPay))pay.value=prevPay;
   mixedRegularMethodPref=pay.value;
   pay.addEventListener('change',()=>{mixedRegularMethodPref=pay.value;renderSeasonalCheckout()});
  }
  mixedOptions.querySelectorAll('input[name="mixedOrderChoice"]').forEach(input=>input.addEventListener('change',()=>{
   if(!input.checked)return;
   mixedOrderMode=input.value;
   renderCheckoutConfig();
   renderSeasonalCheckout();
  }));
 }

}
function seasonalAdd(id){
 const c=seasonalCampaign(seasonalSelected),line=c?.products.find(x=>x.id===id);
 if(!c||c.status!=='ABERTA'||!line)return toast('A campanha está fechada ou o produto não participa.');
 // Os produtos comuns podem permanecer no carrinho; o checkout os separará em dois pedidos.
 if(seasonalCampaignId&&seasonalCampaignId!==c.id)return toast('Finalize primeiro a encomenda da outra campanha.');
 seasonalCampaignId=c.id;writeJson(SEASON_KEY,{campaignId:c.id});
 quickAdd(id,Math.max(1,N(line.minQuantity)));
 modeChanged();renderSeasonalCheckout();
 toast('🎁 Produto adicionado à encomenda de '+c.title);
}
function bindSeasonal(){
 document.addEventListener('click',async e=>{
  const b=e.target.closest?.('[data-copy-season-pix]');if(!b)return;
  try{await navigator.clipboard.writeText('69195483000123');toast('CNPJ copiado! Pague somente o sinal de 50%.');}
  catch(_){toast('Chave Pix: 69.195.483/0001-23');}
 });
 E('seasonalBannerButton').addEventListener('click',()=>E('seasonalSection').scrollIntoView({behavior:'smooth',block:'start'}));
 E('seasonalCampaignTabs').addEventListener('click',e=>{const b=e.target.closest('[data-season-tab]');if(b){seasonalSelected=b.dataset.seasonTab;renderSeasonalCampaigns();}});
 E('seasonalProducts').addEventListener('click',e=>{const b=e.target.closest('[data-season-add]');if(b)seasonalAdd(b.dataset.seasonAdd);});
 E('seasonalFulfillmentDate').addEventListener('change',()=>{E('date').value=E('seasonalFulfillmentDate').value;});
}
function renderProducts(){
  const raw=S(E('search')?.value).trim();
  const root=E('products');
  if(raw){
    const entries=visualEntries(filteredProducts());
    E('catalogTitle').textContent='Resultados para “'+raw+'”';
    E('catalogCount').textContent=entries.length+' produto(s)';
    root.innerHTML=renderCatalogEntries(entries)||'<div class="empty">Nenhum produto encontrado.</div>';
    wireProductCards(root);
    return;
  }
  const groups=catalogGroups();
  if(groups.length&&!groups.some(g=>S(g.cat.id)===S(activeCategory)))activeCategory=S(groups[0].cat.id);
  const total=groups.reduce((sum,g)=>sum+g.entries.length,0);
  root.innerHTML=groups.map(g=>
    `<div class="catalog-category-break" data-category-section="${esc(g.cat.id)}"><div><b>${esc(g.cat.emoji||'✨')} ${esc(g.cat.nome)}</b><small>${g.entries.length} produto(s)</small></div></div>`+
    renderCatalogEntries(g.entries)
  ).join('')||(categories().length?'<div class="empty">Nenhum produto publicado nas categorias cadastradas.</div>':'<div class="empty">Nenhuma categoria publicada no momento.</div>');
  wireProductCards(root);
  if(!groups.length){
    E('catalogTitle').textContent='Cardápio';
    E('catalogCount').textContent='0 produto(s)';
    return;
  }
  updateCategoryHeader();
  requestAnimationFrame(syncActiveCategoryFromScroll);
}
function renderFeatured(){
  const root=E('featured');
  if(!root)return;
  const entries=visualEntries(visibleCatalogProducts()).filter(e=>e.variants.some(p=>!!saleWindow(p)||!!promoApi()?.isFeatured(p,catalog.produtos)));
  const section=root.closest('.section');
  if(section)section.hidden=!entries.length;
  root.innerHTML=renderCatalogEntries(entries,{showPacks:true});
  if(entries.length)wireProductCards(root);
}
function applyStoreManifest(){
  const link=document.querySelector('link[rel="manifest"]');
  if(!link)return;
  try{
    if(window.__JOHN_STORE_MANIFEST_URL__)URL.revokeObjectURL(window.__JOHN_STORE_MANIFEST_URL__);
    const name=S(catalog.loja?.nome||STORE||'Loja');
    const manifest={
      name:`${name} · Loja Online`,
      short_name:name.slice(0,30),
      start_url:`./?empresa=${encodeURIComponent(STORE)}`,
      scope:'./',
      display:'standalone',
      background_color:'#fff7f7',
      theme_color:'#7b1438',
      orientation:'any',
      icons:[
        {src:'./icons/icon-192.png',sizes:'192x192',type:'image/png'},
        {src:'./icons/icon-512.png',sizes:'512x512',type:'image/png'},
        {src:'./icons/icon-maskable-512.png',sizes:'512x512',type:'image/png',purpose:'maskable any'}
      ]
    };
    const blob=new Blob([JSON.stringify(manifest)],{type:'application/manifest+json'});
    const url=URL.createObjectURL(blob);
    window.__JOHN_STORE_MANIFEST_URL__=url;
    link.href=url;
  }catch(e){console.warn('[Loja] manifest dinâmico:',e)}
}

function mountHeroFood(){
  const img=E('heroFoodImg'),fallback=E('heroFoodFallback');
  if(!img)return;
  const showImage=()=>{
    img.hidden=false;
    if(fallback)fallback.hidden=true;
  };
  const showFallback=()=>{
    img.hidden=true;
    if(fallback)fallback.hidden=false;
  };
  img.onload=showImage;
  img.onerror=showFallback;
  if(img.complete){
    if(img.naturalWidth>0)showImage();
    else showFallback();
  }else{
    img.hidden=false;
    if(fallback)fallback.hidden=true;
  }
}
function mount(){
  const storeName=catalog.loja?.nome||STORE||'Loja';
  E('storeName').textContent=storeName;
  E('footerName').textContent=storeName;
  const storeSub=E('storeSub');
  if(storeSub&&storeSub.dataset.fixed!=='promo')storeSub.textContent=catalog.loja?.subtitulo||'Feito com carinho para você.';
  document.title=storeName+' · Loja Online';
  applyStoreManifest();
  mountHeroFood();
  renderCategories();renderFeatured();renderProducts();renderSearchSuggestions();renderCart();renderCheckoutConfig();applyCustomerProfile();
  window.CaseirinhoHoursBanner?.refresh?.(catalog.loja);
}

async function catalogBackup(){
  // Por segurança, não utilizamos o antigo localStorage como autoridade.
  // Só mantemos snapshot recente da resposta pública confirmado pela API.
  if(!('caches'in window)||!API)return null;
  try{
    const hit=await (await caches.open(CATALOG_BACKUP_CACHE)).match(API+CATALOG_PATH);
    if(!hit)return null;
    const saved=await hit.json();
    return saved&&A(saved.produtos).length?saved:null;
  }catch(_){return null}
}
async function saveCatalogBackup(data){
  if(!('caches'in window)||!API||!A(data?.produtos).length)return;
  try{
    const backup=await caches.open(CATALOG_BACKUP_CACHE);
    await backup.put(API+CATALOG_PATH,new Response(JSON.stringify(data),{
      headers:{'Content-Type':'application/json'}
    }));
  }catch(error){console.warn('[Caseirinho] backup local do cardápio:',error)}
}
function setCatalogConnectionStatus(online,message){
  catalogConnected=online;
  const status=E('syncStatus');
  if(status)status.textContent=message;
  const root=E('catalogStatusLine');
  if(root)root.dataset.connection=online?'online':'offline';
  const retry=E('retryCatalog');
  if(retry)retry.hidden=online;
}
function scheduleCatalogRecovery(){
  if(catalogRecoveryTimer||document.hidden)return;
  const wait=Math.min(60000,5000*Math.pow(2,Math.min(catalogRecoveryCount++,3)));
  catalogRecoveryTimer=setTimeout(()=>{
    catalogRecoveryTimer=null;
    if(!catalogConnected&&!document.hidden)loadCatalog(true);
  },wait);
}
async function fetchCatalogWithRetry(){
  let lastError;
  for(let attempt=0;attempt<3;attempt++){
    try{
      const result=await api(CATALOG_PATH);
      if(!result||!Array.isArray(result.produtos))throw new Error('Resposta inválida do catálogo.');
      // Um catálogo que volta subitamente vazio não pode apagar a última vitrine
      // confirmada. Preserva apenas a consulta, com compras desativadas até reconexão.
      if(!result.produtos.length&&(A(catalog.produtos).length||(await catalogBackup())?.produtos?.length))
        throw new Error('Catálogo público inesperadamente vazio; mantendo vitrine anterior somente para consulta.');
      return result;
    }catch(error){
      lastError=error;
      if(attempt<2)await new Promise(resolve=>setTimeout(resolve,350*(attempt+1)));
    }
  }
  throw lastError;
}
async function loadCatalog(silent=false){
  if(catalogBusy)return;
  catalogBusy=true;
  try{
    const cloud=await fetchCatalogWithRetry();
    const cached=A(cloud.produtos).some(p=>!images(p).length)?await catalogBackup()||{produtos:[]}:{produtos:[]};
    const oldMap=new Map(A(cached.produtos).map(p=>[S(p.id),p]));
    cloud.produtos=A(cloud.produtos).map(p=>{
      if(images(p).length)return p;
      const old=oldMap.get(S(p.id));
      return old&&images(old).length?{...p,imagem:images(old)[0],imagens:images(old)}:p;
    });
    catalog=cloud;
    lastCatalogLoadedAt=Date.now();
    reconcileCartProducts();
    saveCatalogBackup(catalog).catch(console.warn);
    if(catalogRecoveryTimer){clearTimeout(catalogRecoveryTimer);catalogRecoveryTimer=null}
    catalogRecoveryCount=0;
    setCatalogConnectionStatus(true,`Loja conectada · ${visibleCatalogProducts().length} produto(s) no cardápio · atualizado ${catalog.publicadoEm?new Date(catalog.publicadoEm).toLocaleString('pt-BR'):'agora'}`);
    mount();
    // Se o cliente já está vendo um SKU, atualize a descrição sem fechar a janela,
    // trocar o peso selecionado ou alterar a quantidade digitada.
    const overlay=E('productOverlay');
    if(overlay?.classList.contains('open')&&selectedProduct){
      const live=A(catalog.produtos).find(x=>S(x.id)===S(selectedProduct.id));
      if(live){
        selectedProduct=live;
        const desc=E('modalDescription');
        if(desc)desc.textContent=productDescription(live)||'Produto selecionado da loja.';
      }
    }
    return true;
  }catch(err){
    const cached=A(catalog.produtos).length?catalog:await catalogBackup();
    if(cached&&A(cached.produtos).length){
      catalog=cached;
      reconcileCartProducts();
      setCatalogConnectionStatus(false,'Conexão instável · cardápio salvo disponível para consulta. Compras pausadas até reconectar.');
      mount();
      if(!silent)toast('Conexão temporariamente indisponível. Cardápio salvo exibido.');
    }else{
      setCatalogConnectionStatus(false,'Cardápio indisponível no momento. Tentando reconectar automaticamente...');
      E('products').innerHTML='<div class="empty">Não foi possível carregar o cardápio. Toque em Tentar novamente.</div>';
      console.warn('[Caseirinho] tentativa de carregar cardápio:',err);
    }
    scheduleCatalogRecovery();
    return false;
  }finally{catalogBusy=false}
}

function showProduct(id){
  const p=visibleCatalogProducts().find(x=>S(x.id)===S(id));if(!p)return;
  window.CaseirinhoStoreAnalytics127?.send('PRODUCT_VIEWED',{productId:String(p.id)});
  selectedProduct=p;selectedGradeId=S(p.gradeId||'');
  const promotionSolo=!!promoApi()?.isFeatured(p,catalog.produtos);
  const vars=promotionSolo?[p]:gradeVariants(p).filter(v=>!promoApi()?.isFeatured(v,catalog.produtos)),grouped=vars.length>1,gm=gradeMeta(p);
  const cat=productCategory(p);

  E('modalCategory').textContent=cat.nome;
  E('modalName').textContent=grouped?(p.gradeNome||p.nome):p.nome;
  E('modalDescription').textContent=[productDescription(p),productDetailsText(p)].filter(Boolean).join('\n')||'Produto selecionado da loja.';

  if(grouped){
    E('variantBox').className='variant-box';
    E('variantBox').innerHTML=`<div class="variant-title">${gm.icon} Escolha ${esc(gm.title.toLowerCase())}</div><div class="variant-buttons">${
      vars.map(v=>`<button data-variant="${esc(v.id)}" class="${S(v.id)===S(p.id)?'active':''}" ${canBuy(v)?'':'disabled'} type="button"><span>${esc(v.variacaoLabel||v.nome)}</span><strong>${money(productPriceInfo(v).current)}</strong></button>`).join('')
    }</div>`;
    E('variantBox').querySelectorAll('[data-variant]').forEach(b=>b.onclick=()=>showProduct(b.dataset.variant));
  }else{
    E('variantBox').className='';E('variantBox').innerHTML='';
  }

  const bfModal=blackFridayDetails(p);
  E('modalPrice').innerHTML=(!canBuy(p)?'<span class="modal-unavailable-ribbon">🚫 INDISPONÍVEL · Não disponível para compra</span>':bfModal?'<span class="bf-modal-badge">BLACK FRIDAY</span><span class="bf-modal-validity">🔴 Válido de '+esc(bfModal.from)+' até '+esc(bfModal.until)+'</span>':'')+productPriceHtml(p);
  E('modalAvailability').textContent=availabilityText(p);
  E('modalAvailability').className='availability '+(canBuy(p)?'':'no');
  E('modalQty').min=minQty(p);E('modalQty').step=stepQty(p);E('modalQty').value=minQty(p);
  E('modalQty').disabled=!canBuy(p);
  E('modalAdd').disabled=!canBuy(p)||catalog.loja?.ativo===false;
  E('modalAdd').textContent=canBuy(p)?'Adicionar ao carrinho':'Indisponível no momento';
  pancakeModalSauce(p);
  renderGallery(images(p),0);
  openOverlay(E('productOverlay'));
}
function renderGallery(imgs,index){
  currentImages=imgs;
  const src=imgs[index];
  E('galleryMain').innerHTML=src?`<img src="${esc(src)}" alt="Produto"><span class="image-note">Imagem meramente ilustrativa</span>`:'<div class="no-image">🍽️</div>';
  E('thumbs').innerHTML=imgs.length>1?imgs.map((x,i)=>`<button class="thumb ${i===index?'active':''}" data-thumb="${i}" type="button"><img src="${esc(x)}" alt=""></button>`).join(''):'';
  E('thumbs').querySelectorAll('[data-thumb]').forEach(b=>b.onclick=()=>renderGallery(imgs,N(b.dataset.thumb)));
}
async function quickAdd(id,qty){
  // O carrinho aceita produtos comuns e sazonais, separados no envio do pedido.
  const p=cartFindProduct(id);if(!p)return;
  if(requiresCampaign(p)&&!validCampaignForProduct(p))return toast('Este produto é exclusivo de Encomendas. Escolha uma campanha aberta para comprar.');
  if(!canBuy(p))return toast('Este produto está indisponível no momento.');
  const seasonRule=selectedSeasonalCampaign()?.products?.find(x=>S(x.id)===S(id));
  const min=Math.max(minQty(p),N(seasonRule?.minQuantity)||1),step=stepQty(p),wanted=Math.max(min,N(qty)||min),limit=N(seasonRule?.maxQuantity)||N(p.limitePedido);
  const existing=cart.find(x=>S(x.produtoId)===S(id));
  const requested=existing?N(existing.quantidade)+(N(qty)>0?wanted:step):wanted;
  // O cliente pode solicitar qualquer produto ativo; a falta será analisada no ERP.
  const row=cart.find(x=>S(x.produtoId)===S(id));
  const add=row?(N(qty)>0?wanted:step):wanted;
  if(limit&&N(row?.quantidade)+add>limit+1e-9)return toast('Limite por pedido: '+limit);
  if(row)row.quantidade+=add;
  else cart.push({
    produtoId:p.id,
    codigo:p.codigo,
    nome:cartDisplayName(p),
    quantidade:add,
    precoUnitario:N(p.preco),
    imagem:images(p)[0]||''
  });
  renderCart();window.CaseirinhoStoreAnalytics127?.send('ADD_TO_CART',{productId:String(p.id),quantity:add});toast('Produto adicionado ao carrinho.');
}
function isUnitPancake(p){return ['ms6hq90ye0n9h','ms6hpvuyudq1e','ms6hqp02zr3ii'].includes(String(p?.id));}
function pancakeModalSauce(p){
 const prior=E('pancakeModalSauce');if(prior)prior.remove();
 if(!isUnitPancake(p))return;
 const box=document.createElement('div');box.id='pancakeModalSauce';box.style.cssText='margin:12px 0;padding:12px;border:1px solid #e7c9d3;border-radius:12px;background:#fff9fb;color:#321b26';
 const options=['sugo','3queijos','bolonhesa','branco'].map(x=>cartFindProduct('caseirinho-panqueca-molho-'+x+'-60g')).filter(x=>x&&canBuy(x));
 box.innerHTML='<b style="color:#7b1438">❄️ Congelada e sem molho</b><p style="margin:6px 0">Escolha um molho opcional: 60 g por panqueca, + R$ 2,49 cada.</p><label>Molho<select id="pancakeModalSauceSelect" style="display:block;width:100%;padding:10px;margin-top:6px;border:1px solid #d9b4c0;border-radius:8px;background:white;color:#321b26"><option value="">Sem molho</option>'+options.map(x=>'<option value="'+esc(x.id)+'">'+esc(x.nome.replace(/^Adicional de Molho /,''))+' · '+money(productPriceInfo(x).current)+'</option>').join('')+'</select></label><small>O molho escolhido será acrescentado a cada unidade. Para combinar sabores, use o carrinho.</small>';
 E('modalAdd').before(box);
}
async function addSelectedProductWithSauce(){
 const p=selectedProduct;if(!p||!canBuy(p))return;
 const sauce=isUnitPancake(p)?cartFindProduct(E('pancakeModalSauceSelect')?.value):null;
 const before=N(cart.find(x=>S(x.produtoId)===S(p.id))?.quantidade);
 await quickAdd(p.id,E('modalQty').value);
 const added=N(cart.find(x=>S(x.produtoId)===S(p.id))?.quantidade)-before;
 if(sauce&&added>0&&canBuy(sauce))await quickAdd(sauce.id,added);
}
function pancakeSaucePanel(){
 if(typeof document==='undefined')return;
 const pancakeIds=new Set(['ms6hq90ye0n9h','ms6hpvuyudq1e','ms6hqp02zr3ii']);
 const sauceIds=['sugo','3queijos','bolonhesa','branco'].map(x=>'caseirinho-panqueca-molho-'+x+'-60g');
 const options=sauceIds.map(id=>cartFindProduct(id)).filter(p=>p&&canBuy(p));
 const count=cart.reduce((sum,x)=>sum+(pancakeIds.has(S(x.produtoId))?N(x.quantidade):0),0);
 if(!count||!options.length)return;
 const added=cart.reduce((sum,x)=>sum+(sauceIds.includes(S(x.produtoId))?N(x.quantidade):0),0);
 const remaining=Math.max(0,Math.floor(count-added));
 const panel=document.createElement('section');
 panel.setAttribute('aria-label','Molho opcional para panquecas');
 panel.style.cssText='margin:10px 0;padding:14px;border:1px solid #e7c9d3;border-radius:14px;background:#fff9fb;color:#321b26;display:grid;gap:9px';
 panel.innerHTML='<b style="font-size:1rem;color:#7b1438">🍅 Quer molho para suas panquecas?</b><small>As panquecas são congeladas e vêm sem molho. É opcional: 60 g por panqueca, + R$ 2,49 por porção. Você pode combinar sabores.</small><small><b>'+added+' de '+count+' porções selecionadas</b></small>'+(remaining>0?'<label>Escolha o molho<select data-pancake-sauce style="display:block;width:100%;margin-top:5px;padding:10px;border:1px solid #d9b4c0;border-radius:9px;background:#fff;color:#321b26">'+options.map(p=>'<option value="'+esc(p.id)+'">'+esc(p.nome.replace(/^Adicional de Molho /,''))+' · '+money(productPriceInfo(p).current)+'</option>').join('')+'</select></label><label>Quantas panquecas receberão este molho?<input data-pancake-sauce-qty type="number" min="1" max="'+remaining+'" step="1" value="'+remaining+'" inputmode="numeric" style="display:block;width:100%;margin-top:5px;padding:9px;border:1px solid #d9b4c0;border-radius:9px;background:#fff;color:#321b26"></label><button type="button" class="primary" data-pancake-sauce-add>Adicionar molho</button><small>Se não quiser molho, continue normalmente.</small>':'<small>Você pode alterar ou remover os molhos na lista do carrinho.</small>');
 E('cartItems').prepend(panel);
 const select=panel.querySelector('[data-pancake-sauce]'),qty=panel.querySelector('[data-pancake-sauce-qty]'),button=panel.querySelector('[data-pancake-sauce-add]');
 if(!button)return;
 const update=()=>{const p=cartFindProduct(select.value),q=Number(qty.value),ok=Number.isInteger(q)&&q>=1&&q<=remaining&&p&&canBuy(p);button.disabled=!ok;button.textContent=ok?'Adicionar '+q+' porção(ões) · '+money(q*productPriceInfo(p).current):'Informe de 1 a '+remaining+' porções';};
 select.onchange=update;qty.oninput=update;update();
 button.onclick=()=>{const q=Number(qty.value),p=cartFindProduct(select.value);if(!p||!canBuy(p)||!Number.isInteger(q)||q<1||q>remaining)return;void quickAdd(p.id,q);};
}
function renderCart(){
  const pay=E('payment');if(pay&&ownBonus()&&pay.value!==BONUS_METHOD){pay.innerHTML='<option value="'+BONUS_METHOD+'">Bonificação – consumo próprio (sem cobrança)</option>';updateMpCheckoutGuidance();}else if(pay&&!ownBonus()&&pay.value===BONUS_METHOD){pay.innerHTML=paymentOptionsFor(E('mode')?.value).map(x=>'<option value="'+esc(x)+'">'+esc(paymentPublicLabel(x))+'</option>').join('');updateMpCheckoutGuidance();}
  if(ownBonus())mixedOrderMode='ENCOMENDA_UNICA';
  if(seasonalCampaignId&&!seasonalCartParts().seasonal.length){seasonalCampaignId='';removeLocal(SEASON_KEY);}
  // Repare também carrinhos persistidos antes da atualização do catálogo.
  reconcileCartProducts();
  cart=cart.filter(x=>x&&x.produtoId);
  writeJson(CART_KEY,cart);
  const count=cart.reduce((s,x)=>s+N(x.quantidade),0);
  if(E('seasonalCheckout')&&!E('seasonalCheckout').hidden||seasonalCampaignId){
    if(!seasonalCheckoutFrame)seasonalCheckoutFrame=requestAnimationFrame(()=>{
      seasonalCheckoutFrame=0;renderSeasonalCheckout();
    });
  }
  E('cartCount').textContent=count;E('navCartCount').textContent=count;

  const promoTotals=seasonalPricing(cart)||{lines:new Map(),subtotal:cart.reduce((s,x)=>s+N(x.quantidade)*N(x.precoUnitario),0),savings:0};
  const hasCatalogMismatch=cart.some(x=>x.catalogMismatch);
  const entries=cart.map((x,i)=>{
    const p=cartFindProduct(x.produtoId);
    const min=p?minQty(p):1,step=p?stepQty(p):1;
    const pricing=promoTotals.lines.get(S(x.produtoId))||{total:N(x.quantidade)*N(x.precoUnitario),unitPrice:N(x.precoUnitario),promotionLabel:''};
    return {x,i,p,min,step,pricing};
  });
  const groups=new Map();
  entries.forEach(entry=>{
    const key=entry.pricing.promotionGroupId||`item:${entry.i}`;
    if(!groups.has(key))groups.set(key,{key,promoted:!!entry.pricing.promotionGroupId,label:entry.pricing.promotionGroupLabel||'',hint:entry.pricing.promotionGroupHint||'',progress:entry.pricing.promotionGroupProgress||null,entries:[]});
    groups.get(key).entries.push(entry);
  });
  const renderItem=({x,i,p,min,step,pricing})=>{
    const valid=!!p&&!x.catalogMismatch;
    const standardUnit=valid?productPriceInfo(p).current:N(x.precoUnitario);
    const packDiscount=valid&&!!pricing.promotionGroupId&&N(pricing.savings)>0;
    const unitText=packDiscount?
      `${money(standardUnit)} cada · <b style="color:#15803d">desconto do combo no total</b>`:
      pricing.unitPrice===0&&pricing.promotionGroupId?
        '<b style="color:#15803d">Unidade incluída na oferta</b>':
        `${money(pricing.unitPrice)} cada`;
    return `<div class="cart-item">
      ${valid&&x.imagem?`<img src="${esc(x.imagem)}" alt="">`:'<div class="no-image" style="font-size:25px">🍽️</div>'}
      <div><h4>${esc(valid?cartDisplayName(p):x.nome)}</h4>${valid&&productDescription(p)?`<small class="cart-item-description" style="display:block;color:#5f6368;line-height:1.4;margin:2px 0 5px">${esc(productDescription(p))}</small>`:''}<small>${valid?unitText:'<b style="color:#b91c1c">Produto desatualizado · remova e escolha novamente</b>'}${valid&&pricing.promotionLabel&&!pricing.promotionLabel.startsWith('Leve ')?` · <b style="color:#15803d">${esc(pricing.promotionLabel)}</b>`:''}</small>
        <div class="qty"><button data-minus="${i}" type="button">−</button><b>${x.quantidade}</b><button data-plus="${i}" type="button">+</button></div>
      </div>
      <div class="cart-item-price" style="text-align:right"><b>${valid?money(pricing.total):'A confirmar'}</b><br><button class="remove" data-remove="${i}" type="button">Remover</button></div>
    </div>`;
  };
  const renderGroup=group=>{
    if(!group.promoted)return renderItem(group.entries[0]);
    const savings=roundMoney(group.entries.reduce((sum,e)=>sum+N(e.pricing.savings),0));
    const labels=[...new Set(group.entries.map(e=>S(e.pricing.promotionLabel)).filter(Boolean))];
    const packLabel=labels.find(x=>x.startsWith('Leve '));
    const label=group.label||(packLabel?packLabel.split(' · ')[0]:labels[0]||'Promoção aplicada');
    const progress=group.progress;
    const summary=progress?.pending
      ? `${progress.eligible}/${progress.required} itens no carrinho · faltam ${progress.remaining}`
      : group.entries.length>1?'Itens participantes desta mesma promoção':'Preço especial aplicado neste produto';
    return `<section class="cart-promo-group${progress?.pending?' is-pending':''}">
      <header class="cart-promo-head"><div><b>${progress?.pending?'Promoção disponível':'Oferta'}: ${esc(label)}</b><small>${esc(summary)}</small>${group.hint?`<small class="cart-promo-hint">${esc(group.hint)}</small>`:''}</div>${savings>0?`<strong>Você economiza ${money(savings)}</strong>`:''}</header>
      <div class="cart-promo-items${group.entries.length>1||progress?' is-pack':''}">${group.entries.map(renderItem).join('')}</div>
    </section>`;
  };
  E('cartItems').innerHTML=(hasCatalogMismatch?'<div class="cx-highlight warn" role="alert"><b>Há um produto antigo no carrinho que não confere com o catálogo atual.</b> Remova esse item e selecione-o novamente antes de finalizar. A loja não enviará um produto diferente do escolhido.</div>':'')+([...groups.values()].map(renderGroup).join('')||'<div class="empty">Seu carrinho está vazio.</div>');
  if(promoTotals.savings>0)E('cartItems').insertAdjacentHTML('afterbegin',`<div style="margin-bottom:10px;padding:10px 12px;border-radius:10px;background:#f0fdf4;color:#166534;font-weight:800">Você economiza ${money(promoTotals.savings)} nas promoções do carrinho.</div>`);

  pancakeSaucePanel();
  E('cartItems').querySelectorAll('[data-minus]').forEach(b=>b.onclick=()=>{
    const i=N(b.dataset.minus),x=cart[i],p=cartFindProduct(x.produtoId),rule=selectedSeasonalCampaign()?.products?.find(y=>S(y.id)===S(x.produtoId)),min=Math.max(p?minQty(p):1,N(rule?.minQuantity)||1),step=p?stepQty(p):1;
    if(N(x.quantidade)-step<min-1e-9)return toast('Use Remover para retirar o produto do carrinho.');
    x.quantidade=Math.max(min,N(x.quantidade)-step);renderCart();
  });
  E('cartItems').querySelectorAll('[data-plus]').forEach(b=>b.onclick=()=>{
    const i=N(b.dataset.plus),x=cart[i],p=cartFindProduct(x.produtoId),rule=selectedSeasonalCampaign()?.products?.find(y=>S(y.id)===S(x.produtoId)),step=p?stepQty(p):1,limit=N(rule?.maxQuantity)||N(p?.limitePedido);
    if(limit&&N(x.quantidade)+step>limit+1e-9)return toast('Limite por pedido: '+limit);
    x.quantidade+=step;renderCart();
  });
  E('cartItems').querySelectorAll('[data-remove]').forEach(b=>b.onclick=()=>{cart.splice(N(b.dataset.remove),1);renderCart()});

  const sub=ownBonus()?0:roundMoney(promoTotals.subtotal);
  const freight=ownBonus()?{pending:false,value:0}:freightInfo();
  const subtotalText=money(sub),shippingText=E('mode')?.value==='ENTREGA'?(freight.pending?'A cotar':money(freight.value)):money(0);
  if(E('subtotal').textContent!==subtotalText)E('subtotal').textContent=subtotalText;
  if(E('shipping').textContent!==shippingText)E('shipping').textContent=shippingText;
  window.CaseirinhoCheckoutTotals.refresh();
  // Atualize a discriminação por último: outras camadas também observam o subtotal.
  syncPackPriceRows(promoTotals);
  updateDateMin();syncCardCartControls();
}
function roundMoney(value){return Math.round((N(value)+Number.EPSILON)*100)/100}
function syncPackPriceRows(pricing){
  const p=pricing||seasonalPricing(cart);
  if(!p||!Number.isFinite(Number(p.subtotal)))return;
  const net=ownBonus()?0:roundMoney(p.subtotal);
  const saved=ownBonus()?0:roundMoney(Math.max(0,N(p.savings)));
  const original=roundMoney(net+saved);
  const subtotal=E('subtotal');
  const grossRow=E('originalProductsLine');
  const discountRow=E('packDiscountLine');
  // Linhas demonstrativas nunca entram na soma de cupons ou cashback.
  if(discountRow)discountRow.dataset.discountIncluded='true';
  const updateText=(id,text)=>{const el=E(id);if(el&&el.textContent!==text)el.textContent=text;};
  // O valor cobrado é sempre o preço já promocionado, não o original.
  if(subtotal&&subtotal.textContent!==money(net))subtotal.textContent=money(net);
  if(grossRow&&grossRow.hidden!==(saved<=0))grossRow.hidden=saved<=0;
  if(discountRow&&discountRow.hidden!==(saved<=0))discountRow.hidden=saved<=0;
  updateText('originalProductsValue',money(original));
  // O sinal de menos é exclusivo do CSS para não duplicá-lo em HTML legado.
  updateText('packDiscountTotal',money(saved));
  const offers=new Set();
  for(const item of cart){
    const detail=p.lines?.get(S(item.produtoId));
    if(!detail||N(detail.savings)<=0)continue;
    const label=S(detail.promotionGroupLabel||detail.promotionLabel).split(' · ')[0].trim();
    if(label)offers.add(label);
  }
  const offerText=[...offers].slice(0,2).join(' + ');
  updateText('packDiscountLabel',offerText?'🎁 Desconto '+offerText+' (já aplicado)':'🎁 Desconto das promoções (já aplicado)');
}
// Corrige valores de um script/cache antigo que tente reescrever o subtotal,
// sem mexer nas linhas de cupom, cashback, parmesão ou entrega.
function watchPackPriceRows(){
  const subtotal=E('subtotal');
  if(!subtotal||!window.MutationObserver||subtotal.dataset.packPricingObserved==='1')return;
  subtotal.dataset.packPricingObserved='1';
  const observer=new MutationObserver(()=>syncPackPriceRows());
  observer.observe(subtotal,{childList:true,subtree:true,characterData:true});
}
function normalizePhone(v){
  let d=S(v).replace(/\D/g,'');
  if(d.startsWith('55')&&d.length===13)d=d.slice(2);
  return d.slice(0,11);
}
function formatPhone(v){
  const d=normalizePhone(v);
  if(d.length<=2)return d;
  if(d.length<=7)return `(${d.slice(0,2)}) ${d.slice(2)}`;
  return `(${d.slice(0,2)}) ${d.slice(2,7)}-${d.slice(7)}`;
}
function validPhone(v){return /^[1-9][0-9]9[0-9]{8}$/.test(normalizePhone(v))}
function deliveryStartTime(){
  const configured=S(catalog.loja?.horarioInicioEntrega).trim();
  return /^([01]\d|2[0-3]):[0-5]\d$/.test(configured)?configured:STORE==='caseirinho'?'11:30':'';
}
function deliveryWindowText(){
  const start=deliveryStartTime();
  return start?'A partir das '+start+' (a combinar)':'A combinar';
}
function deliveryWindowNote(mode){
  const start=deliveryStartTime();
  return mode==='ENTREGA'&&start?'[ENTREGA A PARTIR DAS '+start+' · horário a combinar]':'';
}
function serviceDays(mode){
  const key=mode==='ENTREGA'?'diasEntregaSemana':'diasRetiradaSemana';
  const a=A(catalog.loja?.[key]).map(Number).filter(x=>x>=0&&x<=6);
  return a.length?a:[0,1,2,3,4,5,6];
}
function dayOf(iso){
  if(!/^\d{4}-\d{2}-\d{2}$/.test(S(iso)))return -1;
  const [y,m,d]=iso.split('-').map(Number);return new Date(Date.UTC(y,m-1,d)).getUTCDay();
}
function regularSlots(iso,mode){
 if(mode==='ENTREGA')return null;
 if(!serviceDays(mode).includes(dayOf(iso)))return [];
 return window.CaseirinhoHoursBanner?.getSlots?.(catalog.loja,iso)??null;
}
function localServiceDate(days=0){
 const today=window.CaseirinhoHoursBanner?.local?.(new Date())?.date||new Date().toLocaleDateString('en-CA',{timeZone:'America/Sao_Paulo'});
 const date=new Date(today+'T12:00:00Z');date.setUTCDate(date.getUTCDate()+days);return date.toISOString().slice(0,10);
}
function allowedRegularDate(iso,mode){
 if(!cartServiceWindowAllowed(iso))return false;
 if(!iso||iso<localServiceDate()||!serviceDays(mode).includes(dayOf(iso)))return false;
 const slots=regularSlots(iso,mode);
 return slots===null?true:slots.length>0;
}
function allowedDate(iso,mode){const campaign=selectedSeasonalCampaign();return cartServiceWindowAllowed(iso)&&(campaign&&seasonalCampaignId?(campaign.fulfillmentDates||[]).includes(iso):allowedRegularDate(iso,mode));}
function syncPickupSlots(mode){
 const time=E('time');if(!time)return;
 let select=E('pickupSlots');
 if(!select){select=document.createElement('select');select.id='pickupSlots';select.setAttribute('aria-label','Faixa de horário da retirada');time.after(select);select.onchange=()=>{time.value=select.value;};}
 const active=mode==='RETIRADA'&&!seasonalCampaignId;
 if(mode==='ENTREGA'){time.type='text';time.readOnly=true;time.value=deliveryWindowText();time.setAttribute('aria-label','Horário de entrega: '+deliveryWindowText());}
 time.hidden=active;time.required=false;select.hidden=!active;select.required=active;select.disabled=!active;
 if(!active)return;
 const slots=regularSlots(E('date').value,mode);
 const old=select.value;
 const markup=(slots||[]).map(x=>'<option value="'+esc(x.inicio)+'">'+esc(x.inicio+'–'+x.fim)+'</option>').join('')||'<option value="">Sem faixa disponível — consulte a loja</option>';
 if(select.innerHTML!==markup)select.innerHTML=markup;
 if((slots||[]).some(x=>x.inicio===old))select.value=old;
 time.value=select.value;
}
function regularDateOptions(min,mode){
 const rows=[];
 for(let i=0;i<45;i++){const d=new Date(min+'T12:00:00Z');d.setUTCDate(d.getUTCDate()+i);const iso=d.toISOString().slice(0,10);if(allowedRegularDate(iso,mode))rows.push(iso);}
 return rows;
}
function syncRegularDate(min,mode){
 const input=E('date');
 let select=E('validServiceDate');
 if(!select){select=document.createElement('select');select.id='validServiceDate';select.setAttribute('aria-label','Data disponível de atendimento');input.after(select);select.onchange=()=>{input.value=select.value;syncPickupSlots(modeChangedValue());};}
 const active=!seasonalCampaignId;input.hidden=active;input.required=!active;select.hidden=!active;select.required=active;select.disabled=!active;
 if(!active)return;
 const dates=regularDateOptions(min,mode),old=input.value;
 const markup=dates.map(iso=>'<option value="'+esc(iso)+'">'+esc(new Intl.DateTimeFormat('pt-BR',{timeZone:'UTC',weekday:'long',day:'2-digit',month:'2-digit',year:'numeric'}).format(new Date(iso+'T12:00:00Z')))+'</option>').join('')||'<option value="">Sem data disponível</option>';
 if(select.innerHTML!==markup)select.innerHTML=markup;
 if(dates.includes(old))select.value=old;
 input.value=select.value;syncPickupSlots(mode);
}
function modeChangedValue(){return E('mode')?.value||'RETIRADA'}

function nextAllowed(min,mode){
  let d=new Date(min+'T12:00:00');
  for(let i=0;i<30;i++){const x=d.toISOString().slice(0,10);if(allowedDate(x,mode))return x;d.setDate(d.getDate()+1)}
  return min;
}
function updateDateMin(){
  if(!E('date'))return;
  const season=selectedSeasonalCampaign();
  if(season&&seasonalCampaignId){const ds=A(season.fulfillmentDates).slice().sort();E('date').min=ds[0]||'';E('date').max=ds.at(-1)||'';
   if(!ds.includes(E('date').value))E('date').value=E('seasonalFulfillmentDate')?.value||ds[0]||'';
   E('deliveryDays').textContent='Datas de '+(E('mode')?.value==='ENTREGA'?'entrega':'retirada')+' para '+season.title+': '+ds.map(seasonalDateBR).join(' · ')+(modeChangedValue()==='ENTREGA'&&deliveryStartTime()?' · '+deliveryWindowText():'');syncRegularDate('',modeChangedValue());syncPickupSlots(modeChangedValue());return;}
  E('date').max='';
  let days=Math.max(0,N(catalog.loja?.antecedenciaPadraoDias));
  for(const x of cart){const p=cartFindProduct(x.produtoId);days=Math.max(days,N(p?.antecedenciaDias))}
  const min=localServiceDate(days),mode=modeChangedValue();
  E('date').min=min;
  if(!E('date').value||E('date').value<min||!allowedDate(E('date').value,mode))E('date').value=nextAllowed(min,mode);
  const labels=['domingo','segunda','terça','quarta','quinta','sexta','sábado'];
  const next=nextAllowed(min,mode);
  const nextDate=new Date(next+'T12:00:00Z');
  const nextLabel=new Intl.DateTimeFormat('pt-BR',{timeZone:'UTC',weekday:'long',day:'2-digit',month:'2-digit',year:'numeric'}).format(nextDate);
  syncRegularDate(min,mode);
  const configuredDays=serviceDays(mode);
  const weekly=catalog.loja?.horariosSemana?.dias;
  const shownDays=mode==='RETIRADA'&&Array.isArray(weekly)&&weekly.length===7?configuredDays.filter(d=>weekly.some(p=>Number(p.dia)===d&&p.ativo&&(p.periodos||[]).length)):configuredDays;
  const firstDate=regularDateOptions(min,mode)[0];
  E('deliveryDays').innerHTML=`<b>Dias habituais para ${mode==='ENTREGA'?'entrega':'retirada'}:</b> ${shownDays.map(x=>labels[x]).join(', ')||'Consulte a loja'}.${mode==='ENTREGA'&&deliveryStartTime()?'<br><b>Horário das entregas:</b> '+esc(deliveryWindowText())+'.':''}<br><b>Próxima data disponível:</b> ${firstDate?esc(new Intl.DateTimeFormat('pt-BR',{timeZone:'UTC',weekday:'long',day:'2-digit',month:'2-digit',year:'numeric'}).format(new Date(firstDate+'T12:00:00Z'))):'Consulte a loja'}.<br><b>Horários de funcionamento</b>${window.CaseirinhoHoursBanner?.weeklyText?.(catalog.loja)||''}`;
}

// Política informativa de pedidos após o expediente (fuso da loja: São Paulo).
function storeHoursStatus(){
  const weekly=window.CaseirinhoHoursBanner?.getStatus?.(catalog.loja);
  if(weekly)return weekly;
  const raw=S(catalog.loja?.horarioFuncionamento||'');
  const hours=[...raw.matchAll(/([01]?\d|2[0-3]):([0-5]\d)/g)].map(m=>Number(m[1])*60+Number(m[2]));
  if(hours.length<2||hours[0]>=hours[1])return null;
  const normalized=raw.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
  let days=[1,2,3,4,5,6];
  if(/seg\s*(?:a|ate|-)\s*sex/.test(normalized))days=[1,2,3,4,5];
  else if(/(?:todos os dias|diariamente|seg\s*(?:a|ate|-)\s*dom)/.test(normalized))days=[0,1,2,3,4,5,6];
  else if(!/seg\s*(?:a|ate|-)\s*sab/.test(normalized))return null;
  const format=new Intl.DateTimeFormat('en-US',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',weekday:'short',hour12:false});
  const parts=Object.fromEntries(format.formatToParts(new Date()).map(p=>[p.type,p.value]));
  const dayNo={Sun:0,Mon:1,Tue:2,Wed:3,Thu:4,Fri:5,Sat:6}[parts.weekday];
  if(dayNo===undefined)return null;
  const minute=Number(parts.hour)%24*60+Number(parts.minute);
  if(days.includes(dayNo)&&minute>=hours[0]&&minute<hours[1])return{closed:false};
  const today=Date.UTC(Number(parts.year),Number(parts.month)-1,Number(parts.day));
  for(let offset=0;offset<8;offset++){
    const candidate=new Date(today+offset*86400000);
    if(!days.includes(candidate.getUTCDay())||(offset===0&&minute>=hours[0]))continue;
    const dayText=new Intl.DateTimeFormat('pt-BR',{timeZone:'UTC',weekday:'long',day:'2-digit',month:'2-digit'}).format(candidate);
    const hh=String(Math.floor(hours[0]/60)).padStart(2,'0'),mm=String(hours[0]%60).padStart(2,'0');
    return{closed:true,nextOpening:dayText+' às '+hh+':'+mm,operatingHours:raw};
  }
  return null;
}
function updateHoursNotice(){
  const target=E('checkoutHoursNotice');if(!target)return;
  const current=storeHoursStatus();
  target.hidden=!current?.closed;
  if(current?.closed)target.textContent='🕘 Loja fechada no momento. Seu pedido pode ser feito normalmente! Atendimento a partir de '+current.nextOpening+'. A entrega ou retirada será confirmada pela equipe no primeiro horário disponível.';
}

function renderCheckoutConfig(){
  const currentMode=E('mode')?.value||'';
  const currentPayment=E('payment')?.value||'';
  const modes=[];
  if(catalog.loja?.permitirRetirada!==false)modes.push(['RETIRADA','Retirada']);
  if(catalog.loja?.permitirEntrega)modes.push(['ENTREGA','Entrega']);
  E('mode').innerHTML=modes.map(([v,l])=>`<option value="${v}">${l}</option>`).join('')||'<option value="">Indisponível</option>';
  if(currentMode&&modes.some(([v])=>v===currentMode))E('mode').value=currentMode;

  const paymentOptions=paymentOptionsFor(E('mode')?.value);
  if(E('paymentPreviewNotice'))E('paymentPreviewNotice').hidden=!PAYMENT_UI_PREVIEW;
  E('payment').innerHTML=paymentOptions.length
    ?paymentOptions.map(x=>`<option value="${esc(x)}">${esc(paymentPublicLabel(x))}</option>`).join('')
    :'<option value="">Pagamento online indisponível</option>';
  E('payment').required=true;
  if(currentPayment&&paymentOptions.includes(currentPayment))E('payment').value=currentPayment;
  renderBankPixField();
  let mpNote=E('mpCheckoutGuidance');
  if(!mpNote){
    mpNote=document.createElement('div');
    mpNote.id='mpCheckoutGuidance';
    mpNote.className='cx-note';
    mpNote.style.cssText='margin-top:8px;border:1px solid #b7decf;background:#f3faf7;color:#174c3c';
    E('payment').closest('label')?.insertAdjacentElement('afterend',mpNote);
    E('payment').addEventListener('change',()=>{updateMpCheckoutGuidance();renderBankPixField()});
  }
  updateMpCheckoutGuidance();
  modeChanged();
  updateHoursNotice();
}
function updateMpCheckoutGuidance(){
  const hint=E('mpCheckoutGuidance');
  if(!hint)return;
  const selected=S(E('payment')?.value);
  if(selected===BONUS_METHOD){hint.hidden=false;hint.innerHTML='<b>Bonificação – consumo próprio</b><br>Sem pagamento. Após o envio, autorize o pedido na Central para iniciar a produção.';return;}
  hint.hidden=!mpSelected(selected)&&selected!==PIX_CNPJ_LABEL&&selected!=='PIX_SINAL_50_MANUAL';
  if(hint.hidden)return;
  if(selected==='PIX_SINAL_50_MANUAL'){
    hint.innerHTML='<b>💚 Encomenda: sinal de 50% via Pix</b><br>Após o aceite, escolha quanto pagar: do sinal mínimo até o total. O código Pix terá o valor escolhido; o saldo restante será cobrado na entrega/retirada.';
    return;
  }
  if(selected===MP_PIX_LABEL){hint.innerHTML='<b>💚 Pix Copia e Cola com confirmação automática</b><br>O código será gerado com o valor do pedido ou sinal, sem redirecionar para outro checkout. Pague no aplicativo do seu banco. Informe um e-mail válido.';return;}
  if(selected===PIX_CNPJ_LABEL){
    hint.innerHTML='<b>💠 Pix pelo CNPJ do Caseirinho</b><br>O QR Code ficará disponível em “Meus pedidos” depois que a loja aceitar o pedido. Após pagar, toque em <b>Já paguei</b> para avisar a equipe. O pedido continuará pendente até a conferência do extrato.';
    return;
  }
  const chosen=norm(selected);
  const method=chosen.includes('PIX')?'Pix pelo aplicativo do seu banco':
    chosen.includes('DEBITO')?'cartão de débito':'cartão de crédito';
  hint.innerHTML='<b>🔒 Pagamento online seguro</b><br>Preferência: <b>'+esc(method)+'</b>. Para Pix, pague pelo aplicativo do seu banco. Para cartões, são aceitas as bandeiras e modalidades habilitadas na plataforma de pagamentos. Não é necessário criar outra conta. Após continuar, as opções efetivamente disponíveis serão apresentadas pelo ambiente seguro de pagamento. O pedido só será considerado pago após a confirmação automática.';
}
function modeChanged(){
  const delivery=E('mode').value==='ENTREGA';
  E('deliveryBox').classList.toggle('hidden',!delivery);
  E('cep').required=delivery;E('number').required=delivery;
  if(E('time')){
    if(delivery){
      E('time').type='text';
      E('time').value=deliveryWindowText();
      E('time').readOnly=true;
      E('time').setAttribute('aria-label','Horário de entrega: '+deliveryWindowText());
    }else{
      E('time').readOnly=false;
      E('time').type='time';
      E('time').removeAttribute('aria-label');
    }
  }
  // Muda a lista de pagamentos imediatamente quando o cliente alterna entrega/retirada.
  const previous=S(E('payment')?.value);
  const allowed=paymentOptionsFor(E('mode').value);
  E('payment').innerHTML=allowed.length
    ?allowed.map(x=>`<option value="${esc(x)}">${esc(paymentPublicLabel(x))}</option>`).join('')
    :'<option value="">Pagamento online indisponível</option>';
  if(allowed.includes(previous))E('payment').value=previous;
  renderBankPixField();updateMpCheckoutGuidance();
  if(!seasonalCampaignId)updateDateMin();
  renderCart();renderSeasonalCheckout();updateHoursNotice();
}
function address(){
  return {
    cep:S(E('cep').value).replace(/\D/g,''),
    logradouro:S(E('street').value).trim(),
    numero:S(E('number').value).trim(),
    complemento:S(E('comp').value).trim(),
    bairro:S(E('district').value).trim(),
    cidade:S(E('city').value).trim(),
    uf:S(E('uf').value).trim()
  };
}
let seasonalFreightQuote={phone:'',value:null,promise:null};
function getSeasonalDeliveryQuote(retry=false){
  const phone=normalizePhone(E('cPhone')?.value);
  if(STORE!=='caseirinho'||!validPhone(phone))return Promise.resolve(12.99);
  if(seasonalFreightQuote.phone!==phone)seasonalFreightQuote={phone,value:null,promise:null};
  const quote=seasonalFreightQuote;
  if(quote.value!==null)return Promise.resolve(quote.value);
  if(quote.promise&&!retry)return quote.promise;
  if(quote.promise&&retry&&!quote.failed)return quote.promise;
  quote.failed=false;
  quote.promise=api('/api/v1/public/store/'+encodeURIComponent(STORE)+'/seasonal-freight',{
    method:'POST',body:JSON.stringify({telefone:phone})
  }).then(data=>{
    if(![12.99,19.99].includes(Number(data.value)))throw new Error('Frete inválido.');
    quote.value=Number(data.value);
    if(seasonalFreightQuote===quote&&normalizePhone(E('cPhone')?.value)===phone){renderCart();renderSeasonalCheckout();}
    return quote.value;
  }).catch(error=>{quote.failed=true;return null;});
  return quote.promise;
}
function seasonalDeliveryFee(){
  const phone=normalizePhone(E('cPhone')?.value);
  if(STORE!=='caseirinho'||!validPhone(phone))return 12.99;
  void getSeasonalDeliveryQuote();
  return seasonalFreightQuote.phone===phone&&seasonalFreightQuote.value!==null?seasonalFreightQuote.value:12.99;
}
function freightInfo(regularOnly=false){
  if(E('mode')?.value!=='ENTREGA')return{pending:false,value:0};
  if(!regularOnly&&STORE==='caseirinho'&&selectedSeasonalCampaign()&&seasonalCartParts().seasonal.length)return{pending:false,value:seasonalDeliveryFee(),rule:{nome:'Frete fixo de encomendas'}};
  if(regularOnly){const q=window.CaseirinhoDeliveryMoto954?.quote;if(q?.ok&&q.canDeliver!==false)return{pending:false,value:N(q.amount)};}
  const a=address(),rules=A(catalog.loja?.regrasFreteEcommerce);
  const normT=v=>norm(v);
  const matches=r=>{
    const type=normT(r.vinculoTipo||'CIDADE'),loc=normT(r.localidade),cep=S(a.cep).replace(/\D/g,'');
    if(r.uf&&normT(r.uf)!==normT(a.uf))return false;
    if(r.cidadeBase&&normT(r.cidadeBase)!==normT(a.cidade))return false;
    if(type==='CIDADE')return normT(a.cidade)===loc;
    if(type==='BAIRRO')return normT(a.bairro)===loc;
    if(type==='CEP')return cep===S(r.localidade).replace(/\D/g,'');
    if(type==='CEP_PREFIXO')return cep.startsWith(S(r.localidade).replace(/\D/g,''));
    if(type==='CEP_FAIXA'){
      let x=S(r.cepInicial).replace(/\D/g,''),y=S(r.cepFinal).replace(/\D/g,'');
      if(x>y)[x,y]=[y,x];return cep.length===8&&x.length===8&&y.length===8&&cep>=x&&cep<=y;
    }
    return false;
  };
  const rule=rules.find(r=>r&&r.ativo!==false&&matches(r));
  if(rule&&norm(rule.tipo||'FIXO')==='FIXO')return{pending:false,value:Math.max(0,N(rule.valorFixo)),rule};
  if(!rules.length){
    const cities=A(catalog.loja?.localidadesFretePadrao).length?A(catalog.loja.localidadesFretePadrao):['Ferraz de Vasconcelos','Poá','Suzano'];
    const local=cities.some(x=>norm(typeof x==='string'?x:x?.cidade)===norm(a.cidade));
    if(local)return{pending:false,value:Math.max(0,N(catalog.loja?.freteFixo))};
  }
  return{pending:true,value:0};
}
async function lookupCep(){
  const raw=S(E('cep').value).replace(/\D/g,'');
  if(raw.length!==8)return;
  cepResolved=false;E('cepStatus').className='info-box';E('cepStatus').textContent='Consultando CEP...';
  try{
    let data=null;
    try{data=await api('/api/v1/public/store/'+encodeURIComponent(STORE)+'/address/cep/'+raw)}catch(_){}
    if(!data||!(data.logradouro||data.localidade||data.cidade)){
      const r=await fetch('https://viacep.com.br/ws/'+raw+'/json/',{cache:'no-store'});
      data=await r.json();if(data.erro)throw new Error('CEP não encontrado.');
    }
    if(S(E('cep').value).replace(/\D/g,'')!==raw)return; // ignora consulta antiga de outro endereço
    E('cep').value=raw.replace(/^(\d{5})(\d{3})$/,'$1-$2');
    E('street').value=data.logradouro||'';
    E('district').value=data.bairro||'';
    E('city').value=data.cidade||data.localidade||'';
    E('uf').value=data.uf||'';
    if(data.complemento&&!E('comp').value)E('comp').value=data.complemento;
    cepResolved=true;
    E('cepStatus').className='info-box ok';
    E('cepStatus').innerHTML=`✅ Endereço localizado: <b>${esc(E('street').value)}</b> · ${esc(E('district').value)} · ${esc(E('city').value)}/${esc(E('uf').value)}. Agora informe somente o número.`;
    E('number').focus();renderCart();
  }catch(err){
    E('cepStatus').className='info-box err';E('cepStatus').textContent='❌ '+err.message;
  }
}


function customerModal(){
  let ov=E('customerExperienceOverlay');
  if(ov)return ov;
  ov=document.createElement('div');
  ov.id='customerExperienceOverlay';
  ov.className='customer-experience-overlay';
  ov.setAttribute('aria-hidden','true');
  ov.innerHTML=`<div class="customer-experience-card" role="dialog" aria-modal="true" aria-labelledby="customerExperienceTitle">
    <div class="customer-experience-icon" id="customerExperienceIcon">✨</div>
    <h3 id="customerExperienceTitle">Atualização do pedido</h3>
    <div id="customerExperienceBody" class="customer-experience-body"></div>
    <div id="customerExperienceActions" class="customer-experience-actions"></div>
  </div>`;
  document.body.appendChild(ov);
  ov.addEventListener('click',async e=>{
    if(e.target===ov&&ov.dataset.locked!=='1')return closeCustomerModal();
    const copy=e.target.closest?.('[data-copy-pix]');
    if(copy){
      const value=copy.getAttribute('data-copy-pix')||'';
      try{await navigator.clipboard.writeText(value);toast('Chave PIX copiada.')}catch(_){toast('Não foi possível copiar. Selecione a chave manualmente.')}
    }
  });
  return ov;
}
function closeCustomerModal(){
  const ov=E('customerExperienceOverlay');if(!ov)return;
  ov.classList.remove('open');ov.setAttribute('aria-hidden','true');ov.dataset.locked='0';
}
function customerDialog({title,html,icon='✨',actions=[{label:'OK',value:true,primary:true}],locked=false}={}){
  return new Promise(resolve=>{
    const ov=customerModal();
    E('customerExperienceTitle').textContent=title||'Atualização do pedido';
    E('customerExperienceIcon').textContent=icon;
    E('customerExperienceBody').innerHTML=html||'';
    const box=E('customerExperienceActions');box.innerHTML='';
    ov.dataset.locked=locked?'1':'0';
    for(const a of actions){
      const b=document.createElement('button');
      b.type='button';b.className=a.primary?'primary':'soft';b.textContent=a.label;
      b.onclick=()=>{closeCustomerModal();resolve(a.value)};box.appendChild(b);
    }
    const sheet=ov.querySelector('.customer-experience-card');
    if(sheet)sheet.scrollTop=0;
    ov.classList.add('open');ov.setAttribute('aria-hidden','false');
  });
}
function freightWarningHtml(info){
  if(info.pending){
    return `<div class="cx-highlight warn">🛵 <b>Este pedido terá valor de entrega.</b></div>
      <p>Seu endereço precisa de cotação. A loja calculará o frete no ERP e o valor aparecerá aqui no app.</p>
      <p>Você poderá responder <b>Sim</b> ou <b>Não</b> ao valor antes de o pedido ser aceito.</p>
      <div class="cx-note">Horário de entrega: <b>${esc(deliveryWindowText())}</b>. A loja informará o horário depois do aceite.</div>`;
  }
  return `<div class="cx-highlight">🛵 <b>Valor de entrega: ${money(info.value)}</b></div>
    <p>Este valor será somado ao pedido.</p>
    <div class="cx-note">Horário de entrega: <b>${esc(deliveryWindowText())}</b>. A loja informará o horário depois do aceite.</div>`;
}
async function confirmDeliveryExperience(){
  const info=freightInfo();
  return customerDialog({
    title:'Confirme sua entrega',icon:'🛵',html:freightWarningHtml(info),locked:true,
    actions:[{label:'Voltar',value:false},{label:'Continuar pedido',value:true,primary:true}]
  });
}
function pixCard(pix,order){
  if(norm(order?.status)!=='ACEITO'||order?.pagamentoPix?.status==='CONFIRMADO_MANUALMENTE'||order?.encomendaSazonal?.depositStatus==='PAID')return '';
  if(order?.encomendaSazonal){if(!seasonalNeedsDeposit(order.encomendaSazonal)||order.encomendaSazonal.depositStatus==='PAID'||!/PIX/i.test(S(order.formaPagamento))||mpSelected(order.formaPagamento))return '';return '<div class="pix-card" data-pix-937="1"><b>Pix Ton · sinal mínimo '+money(order.encomendaSazonal.depositDue)+'</b><p>Escolha de 50% até 100% e gere o código com valor preenchido.</p><button class="primary" type="button" data-seasonal-pix-order="'+esc(order.id)+'">Escolher valor e copiar Pix</button></div>';}
  if(!pix?.chave)return'';
  return `<div class="pix-card"><div class="pix-title">💠 PIX disponível</div>
    <div><small>Chave PIX</small><b class="pix-key">${esc(pix.chave)}</b></div>
    ${pix.nome?`<div><small>Recebedor</small><b>${esc(pix.nome)}</b></div>`:''}
    ${pix.valor!==undefined?`<div><small>Valor</small><b>${money(pix.valor)}</b></div>`:''}
    <button class="soft" type="button" data-copy-pix="${esc(pix.chave)}">Copiar chave PIX</button></div>`;
}
function orderTimeText(o){
  if(norm(o.modalidade)!=='ENTREGA')return S(o.horario||'');
  const h=S(o.horario||o.horarioEntrega||'').trim();
  if(/^([01]\d|2[0-3]):[0-5]\d$/.test(h))return h;
   const start=S(o.observacao).match(/\[ENTREGA A PARTIR DAS ((?:[01]\d|2[0-3]):[0-5]\d)/)?.[1];
   return start?'A partir das '+start+' (a combinar)':'A combinar';
}
function customerStatusLabel(st){
  const labels={
    NOVO:'Recebido',PENDENTE:'Recebido',COTACAO_PENDENTE:'Frete a calcular',
    AGUARDANDO_CLIENTE_FRETE:'Aguardando sua resposta',AGUARDANDO_ACEITE_ERP:'Frete aprovado · aguardando loja',
    FRETE_RECUSADO_CLIENTE:'Pedido cancelado',CANCELADO:'Pedido cancelado',ACEITO:'Aceito',REJEITADO:'Rejeitado',
    IMPORTADO:'Aceito',EM_PRODUCAO:'Em produção',PRONTO:'Pronto',ENTREGUE:'Entregue',RETIRADO:'Retirado'
  };
  return labels[norm(st)]||S(st||'Recebido').replaceAll('_',' ');
}
function saveOrderUpdate(updated){
  const orders=readJson(ORDERS_KEY,[]);
  const i=orders.findIndex(x=>S(x.id)===S(updated.id));
  if(i>=0)orders[i]={...orders[i],...updated};else orders.push(updated);
  writeJson(ORDERS_KEY,orders.slice(-100));
  return orders[i>=0?i:orders.length-1];
}
async function shippingDecision(o,accept){
  if(!o?.id)return false;
  const history=customerHistory();
  const token=S(o?.publicToken).trim();
  const historySession=S(history?.session).trim();
  if(!token&&!historySession){
    toast('Abra Meus Pedidos e recupere seu histórico para responder à cotação.');
    setTimeout(()=>recoverOrdersForm(),150);
    return false;
  }
  try{
    const d=await api('/api/v1/public/store/'+encodeURIComponent(STORE)+'/orders/'+encodeURIComponent(o.id)+'/shipping-decision',{
      method:'POST',body:JSON.stringify({
        token:token||undefined,
        historySession:historySession||undefined,
        decision:accept?'ACCEPT':'REJECT',
        quoteRevision:Number.isFinite(Number(o.freteCotacaoVersao))?Number(o.freteCotacaoVersao):undefined
      })
    });
    const saved=saveOrderUpdate({...o,...d});
    if(accept){
      await customerDialog({
        title:'Frete aprovado',icon:'✅',
        html:'<p>Obrigado! O pedido voltou para a loja e agora aguarda o aceite final.</p>'
      });
    }else{
      const action=await customerDialog({
        title:'Pedido cancelado',icon:'🛑',
        html:'<div class="cx-highlight warn"><b>Pedido cancelado.</b></div><p>Você não aceitou o valor da entrega.</p><p>Se quiser continuar comprando, faça um <b>novo pedido</b>.</p>',
        actions:[
          {label:'Fechar',value:'CLOSE'},
          {label:'Fazer novo pedido',value:'NEW_ORDER',primary:true}
        ]
      });
      if(action==='NEW_ORDER'){
        closeOverlay(E('simpleOverlay'));
        E('catalogSection')?.scrollIntoView({behavior:'smooth'});
      }
    }
    await showOrders();
    return true;
  }catch(err){toast(err.message);setTimeout(()=>pollCustomerOrders(),250);return false}
}
function bindCustomerExperienceActions(root=document){
  root.querySelectorAll('[data-seasonal-pix-order]').forEach(b=>b.onclick=async()=>{try{if(!window.CaseirinhoPixPayment937?.generateForOrder)throw Error('Atualize a loja para gerar o Pix.');await window.CaseirinhoPixPayment937.generateForOrder(b.dataset.seasonalPixOrder);}catch(e){toast(e.message||'Não foi possível gerar o Pix.')}});
  root.querySelectorAll('[data-copy-pix]').forEach(b=>b.onclick=async()=>{
    const value=b.getAttribute('data-copy-pix')||'';
    try{await navigator.clipboard.writeText(value);toast('Chave PIX copiada.')}catch(_){toast('Não foi possível copiar. Selecione a chave manualmente.')}
  });
  root.querySelectorAll('[data-shipping-yes]').forEach(b=>b.onclick=async()=>{
    let orders=readJson(ORDERS_KEY,[]);
    let o=orders.find(x=>S(x.id)===S(b.dataset.shippingYes));
    if(!o){
      orders=await syncCustomerHistory();
      o=orders.find(x=>S(x.id)===S(b.dataset.shippingYes));
    }
    if(o)await shippingDecision(o,true);
  });
  root.querySelectorAll('[data-shipping-no]').forEach(b=>b.onclick=async()=>{
    let orders=readJson(ORDERS_KEY,[]);
    let o=orders.find(x=>S(x.id)===S(b.dataset.shippingNo));
    if(!o){
      orders=await syncCustomerHistory();
      o=orders.find(x=>S(x.id)===S(b.dataset.shippingNo));
    }
    if(o)await shippingDecision(o,false);
  });
}
function seenNotices(){return readJson(CUSTOMER_NOTICE_KEY,{})}
function markNotice(key){const x=seenNotices();x[key]=new Date().toISOString();writeJson(CUSTOMER_NOTICE_KEY,x)}
const acceptedNoticesThisSession=new Set();
function claimAcceptanceNotice(before,after){
  const id=S(after?.id).trim(),code=S(after?.codigo||after?.code).trim();
  if(!id||norm(after?.status)!=='ACEITO')return false;
  const prefix=id+':accepted:',keys=[prefix+'once'];
  if(code)keys.push('accepted:order-code:'+code);
  const saved=seenNotices(),old=norm(before?.status);
  const already=keys.some(k=>saved[k]||acceptedNoticesThisSession.has(k))||
    Object.keys(saved).some(k=>k.startsWith(prefix));
  // Importação do histórico não é um novo aceite. Nunca repetir um aceite conhecido.
  const shouldShow=!already&&!!old&&old!=='ACEITO';
  for(const k of keys){acceptedNoticesThisSession.add(k);if(!saved[k])saved[k]=new Date().toISOString();}
  writeJson(CUSTOMER_NOTICE_KEY,saved);
  return shouldShow;
}
// A mensagem histórica de aceite não é motivo de cancelamento/rejeição.
function customerOrderMessage(order){
  const status=norm(order?.status),message=S(order?.mensagemCliente).trim();
  if(['REJEITADO','CANCELADO','FRETE_RECUSADO_CLIENTE'].includes(status)&&
     /pedido (?:foi )?(?:confirmado|aceito|aprovado)|estamos preparando|disponibilidade confirmada/i.test(message))return '';
  return message;
}
function historicalTerminalNotice(before,after){
  const changed=Date.parse(S(after.rejeitadoEm||after.canceladoEm||after.updatedAt||after.atualizadoEm||''));
  // A recuperação de pedidos antigos não deve disparar notificações como se fossem novas.
  return Number.isFinite(changed)?Date.now()-changed>7*24*60*60*1000:!before?.status;
}
async function notifyOrderChange(before,after){
  if(!after?.id)return;
  // Pedidos de homologação são históricos administrativos: não interrompem a compra.
  // Sua rejeição significa apenas que não contam como venda comercial.
  const testPhone=S(after?.cliente?.telefone||before?.cliente?.telefone).replace(/\D/g,'').slice(-11);
  if(after.pedidoTeste===true||before?.pedidoTeste===true||testPhone==='11989310929'||/pedido de teste.*sem venda comercial/i.test(S(after?.mensagemCliente)))return;
  const seen=seenNotices(),st=norm(after.status),old=norm(before?.status);
  if(['REJEITADO','CANCELADO','FRETE_RECUSADO_CLIENTE'].includes(st)){
    if(historicalTerminalNotice(before,after))return;
    const cancelKey=`${after.id}:cancelled:${after.canceladoEm||after.updatedAt}`;
    if(st==='CANCELADO'&&old!=='CANCELADO'&&!seen[cancelKey]){
      markNotice(cancelKey);
      const action=await customerDialog({
        title:'Pedido cancelado',icon:'🛑',
        html:`<div class="cx-highlight warn"><b>Pedido cancelado.</b></div><p>${esc(customerOrderMessage(after)||'O pedido foi cancelado. Caso precise de ajuda, entre em contato com a loja.')}</p>`,
        actions:[
          {label:'Fechar',value:'CLOSE'},
          {label:'Fazer novo pedido',value:'NEW_ORDER',primary:true}
        ]
      });
      if(action==='NEW_ORDER'){
        closeOverlay(E('simpleOverlay'));
        E('catalogSection')?.scrollIntoView({behavior:'smooth'});
      }
      return;
    }
    const rejectKey=`${after.id}:rejected:${after.rejeitadoEm||after.updatedAt}`;
    if(st==='REJEITADO'&&old!=='REJEITADO'&&!seen[rejectKey]){
      markNotice(rejectKey);
      await customerDialog({title:'Pedido não aceito',icon:'❌',html:`<p>O pedido ${esc(after.codigo||after.id)} não foi aceito pela loja.</p><div class="cx-note">${esc(customerOrderMessage(after)||'Entre em contato conosco caso precise de ajuda.')}</div>`});
    }
    return;
  }
  const quoteKey=`${after.id}:quote:${after.freteCotacaoVersao||after.freteCotadoEm||after.updatedAt||after.valorFrete}`;
  if(
    st==='AGUARDANDO_CLIENTE_FRETE'&&
    norm(after.freteDecisaoCliente||'PENDENTE')==='PENDENTE'&&
    !seen[quoteKey]&&
    activeQuoteNotice!==quoteKey
  ){
    activeQuoteNotice=quoteKey;
    try{
      const yes=await customerDialog({title:'Novo valor de entrega',icon:'🛵',locked:true,
        html:`<div class="cx-highlight">Frete: <b>${money(after.valorFrete)}</b></div><p>Total atualizado do pedido: <b>${money(after.total)}</b></p><p>Você aceita esse valor de entrega?</p>`,
        actions:[{label:'Não, cancelar pedido',value:false},{label:'Sim, aceito',value:true,primary:true}]});
      const ok=await shippingDecision(after,yes);
      if(ok)markNotice(quoteKey);
    }finally{
      activeQuoteNotice='';
    }
    return;
  }
  // O ERP só alerta sobre indisponibilidade quando registra a proposta de revisão.
  if(st==='AGUARDANDO_CLIENTE_REVISAO'){
    const revisionKey=`${after.id}:revision:${after.updatedAt||after.atualizadoEm||st}`;
    if(!seen[revisionKey]&&(old!==st||S(before?.updatedAt)!==S(after.updatedAt))){
      markNotice(revisionKey);
      if(window.CaseirinhoOrderRevision938?.openForOrder){
        try{await window.CaseirinhoOrderRevision938.openForOrder(after.id);return}catch(e){console.warn('[revisão] Abrir proposta:',e)}
      }
      await customerDialog({title:'Atenção: item indisponível',icon:'⚠️',html:'<p>O Caseirinho avisou que um item não está disponível. Abra <b>Meus pedidos</b> para conferir a proposta, o novo valor e escolher se aceita.</p>'});
      return;
    }
  }
  const confirmationAt=S(after.encomendaConfirmacao?.atualizadoEm||'');
  const oldConfirmationAt=S(before?.encomendaConfirmacao?.atualizadoEm||'');
  const decisionKey=after.id+':encomenda:'+confirmationAt;
  if(confirmationAt&&confirmationAt!==oldConfirmationAt&&
     after.encomendaConfirmacao?.status!=='PENDENTE'&&!seen[decisionKey]){
    markNotice(decisionKey);
    await customerDialog({title:'Atualização da sua encomenda',icon:'📦',
      html:'<div class="cx-note">'+esc(after.mensagemCliente||'A loja confirmou a disponibilidade da sua encomenda. Confira os detalhes do pedido.')+'</div>'});
    return;
  }
  if(st==='ACEITO'&&claimAcceptanceNotice(before,after)){
    await customerDialog({title:'Seu pedido foi aceito!',icon:'🎉',
      html:`<p>Pedido <b>${esc(after.codigo||after.id)}</b> confirmado pela loja.</p>${pixCard(after.pix,after)}${norm(after.modalidade)==='ENTREGA'?`<div class="cx-note">Horário de entrega: <b>${esc(orderTimeText(after))}</b></div>`:''}`});
    bindCustomerExperienceActions(customerModal());return;
  }
  const h=orderTimeText(after),oldH=orderTimeText(before||{});
  const timeKey=`${after.id}:time:${h}`;
  if(norm(after.modalidade)==='ENTREGA'&&/^([01]\d|2[0-3]):[0-5]\d$/.test(h)&&h!==oldH&&!seen[timeKey]){
    markNotice(timeKey);
    await customerDialog({title:'Horário de entrega confirmado',icon:'🕐',html:`<p>Sua entrega foi programada para <b>${esc(h)}</b>.</p>`});return;
  }

}
async function pollCustomerOrders(){
  if(document.hidden||pollBusy||Date.now()-lastOrderPollAt<20000)return;
  lastOrderPollAt=Date.now();
  pollBusy=true;
  try{
    const beforeOrders=ownOrders(readJson(ORDERS_KEY,[]));
    if(!beforeOrders.length)return;
    const beforeMap=new Map(beforeOrders.map(x=>[S(x.id),x]));
    const hasHistory=await ensureHistorySession();

    if(hasHistory){
      const afterOrders=await syncCustomerHistory();
      if(E('ordersCardsArea')&&JSON.stringify(afterOrders)!==JSON.stringify(beforeOrders)){E('ordersCardsArea').innerHTML=ordersCardsHtml(afterOrders);wireOrdersView(afterOrders)}
      for(const after of afterOrders.slice(-20)){
        const before=beforeMap.get(S(after.id))||{};
        if(JSON.stringify(after)!==JSON.stringify(before)){
          await notifyOrderChange(before,after);
        }
      }
      return;
    }

    const recent=beforeOrders.slice(-3);
    const updated=await Promise.all(recent.map(async before=>({before,after:await refreshOrder(before)})));
    for(const {before,after} of updated){
      if(JSON.stringify(after)!==JSON.stringify(before))saveOrderUpdate(after);
      await notifyOrderChange(before,after);
    }
    if(E('ordersCardsArea')){const orders=ownOrders(readJson(ORDERS_KEY,[]));E('ordersCardsArea').innerHTML=ordersCardsHtml(orders);wireOrdersView(orders)}
  }finally{
    pollBusy=false;
  }
}

function duplicateOrderSignature(body){
 const list=A(body?.itens).map(x=>[S(x.produtoId),N(x.quantidade)]).sort((a,b)=>a[0].localeCompare(b[0]));
 const seasonal=body?.encomendaSazonal||{};
 return JSON.stringify({
  phone:normalizePhone(body?.cliente?.telefone),
  date:S(body?.dataAtendimento),mode:S(body?.modalidade),
  campaign:S(seasonal.campanhaId||seasonal.campaignId),
  allSeasonal:seasonal.incluirProdutosComuns===true,
  items:list
 });
}
function recentOrderFor(body){
 const wanted=duplicateOrderSignature(body),now=Date.now();
 return A(readJson(ORDERS_KEY,[])).slice().reverse().find(order=>{
  const when=Date.parse(S(order.criadoEm||order.createdAt||order.savedAt));
  const status=norm(order.status);
  return Number.isFinite(when)&&now>=when&&now-when<30*60*1000&&
   !['CANCELADO','REJEITADO','FRETE_RECUSADO_CLIENTE'].includes(status)&&
   duplicateOrderSignature(order)===wanted;
 })||null;
}
async function previousOrderNotice(code){
 const reference=S(code).trim();
 const response=await customerDialog({
  title:'Este pedido já foi realizado',icon:'🛒',
  html:'<div class="cx-highlight warn"><b>⚠️ Pedido já registrado'+(reference?': nº '+esc(reference):'')+'.</b></div>'+
       '<p>Identificamos uma compra igual feita recentemente. Para evitar cobrança e produção em duplicidade, nenhum novo pedido foi enviado.</p>'+
       '<p>Consulte a aba <b>Pedidos</b> para acompanhar ou confirmar o pagamento do pedido anterior.</p>',
  actions:[{label:'Voltar ao carrinho',value:'CART'},{label:'📦 Ver meus pedidos',value:'ORDERS',primary:true}]
 });
 if(response==='ORDERS')await showOrders();
}

async function submitMixedOrder(ev){
 if(!ensureCheckoutIdentity())return;
 const c=selectedSeasonalCampaign(),parts=seasonalCartParts(),mode=E('mode').value;
 const date=E('seasonalFulfillmentDate')?.value,regularDate=E('mixedRegularDate')?.value,regularPayment=E('mixedRegularPayment')?.value;
 if(!c||c.status!=='ABERTA'||!A(c.fulfillmentDates).includes(date))return toast('Selecione a data de entrega da encomenda.');
 if(!allowedRegularDate(regularDate,mode))return toast('Selecione uma data válida para o pedido comum.');
  if(mode==='RETIRADA'&&!(regularSlots(regularDate,mode)||[]).some(x=>x.inicio===E('mixedRegularTime')?.value))return toast('Selecione uma faixa de retirada válida para o pedido comum.');
 if(!paymentOptionsForRegular().includes(regularPayment))return toast('Selecione a forma de pagamento do pedido comum.');
 if(!validPhone(E('cPhone').value))return toast('Informe seu WhatsApp válido.');
 if(!E('consent').checked)return toast('Aceite a Política de Privacidade.');
 if(mode==='ENTREGA'){const a=address();if(a.cep.length!==8||!cepResolved||!a.logradouro||!a.numero||!a.cidade)return toast('Confira CEP e número da entrega.');}
 if(parts.seasonal.some(x=>{const rule=c.products.find(p=>S(p.id)===S(x.produtoId));return !rule||N(x.quantidade)<N(rule.minQuantity)||N(rule.maxQuantity)>0&&N(x.quantidade)>N(rule.maxQuantity)}))return toast('Revise as quantidades da campanha.');
 if(parts.seasonal.reduce((sum,x)=>sum+N(x.quantidade),0)<N(c.minTotalQuantity))return toast('Quantidade mínima da campanha não atingida.');
 const f=freightInfo();
 if(mode==='ENTREGA'&&f.pending)return toast('O valor da entrega precisa ser confirmado antes de registrar uma encomenda.');
 const sum=xs=>xs.reduce((acc,x)=>acc+N(x.quantidade)*N(x.precoUnitario),0);
 const estimatedSeason=seasonalPricing(parts.seasonal).subtotal+(mode==='ENTREGA'?N(f.value):0);
 const regularFreight=freightInfo(true);
 const estimatedRegular=sum(parts.regular)+(mode==='ENTREGA'&&!regularFreight.pending?N(regularFreight.value):0);
 const split=seasonalSplit(estimatedSeason);
 const comboTotal=roundMoney(estimatedSeason+estimatedRegular);
 const cardPayment=/CARTAO|CREDITO|DEBITO/.test(norm(regularPayment));
 const regularInstruction=cardPayment?'Cartão em etapa própria, após liberação. NÃO faça PIX deste valor.':
  /PIX/.test(norm(regularPayment))?'PIX separado do pedido comum.':
  'Pagamento separado, seguindo a modalidade escolhida.';
 const approved=await customerDialog({
  title:'Confirmar dois pedidos separados',icon:'🛒',locked:true,
  html:'<div class="cx-highlight"><b>Serão emitidos dois números de pedido para a mesma compra.</b></div>'+(mode==='ENTREGA'?'<p>Horário de entrega: '+esc(deliveryWindowText())+'</p>':'')+
   '<p>🍲 <b>Encomenda '+esc(c.title)+'</b><br>Data: '+esc(seasonalDateBR(date))+
   '<br>Produtos: '+parts.seasonal.map(x=>esc(x.quantidade+' × '+x.nome)).join(', ')+
   '<br>Estimativa: '+money(estimatedSeason)+(seasonalNeedsDeposit(c)?' · <b>Sinal de 50%: '+money(split.deposit)+'</b> · Saldo: '+money(split.balance):' · Pagamento no recebimento')+'</p>'+
   '<p>🛒 <b>Pedido comum</b><br>Data: '+esc(seasonalDateBR(regularDate))+
   '<br>Produtos: '+parts.regular.map(x=>esc(x.quantidade+' × '+x.nome)).join(', ')+
   '<br>Estimativa: '+money(estimatedRegular)+' · Pagamento: '+esc(paymentPublicLabel(regularPayment))+'</p>'+
   '<div class="cx-note" style="background:#effaf2;border:1px solid #a9d1b9;color:#19513a;font-size:13px;line-height:1.65"><b>💰 RESUMO — QUANTO PAGAR E QUANDO</b><br>'+
   (seasonalNeedsDeposit(c)?'<b>💚 Sinal da encomenda via PIX: '+money(split.deposit)+'</b><br>Pague somente o sinal após o aceite da loja em Meus pedidos.<br>':'<b>Encomenda sem pagamento antecipado.</b><br>')+
   '<b>🛒 Pedido comum ('+esc(paymentPublicLabel(regularPayment))+'): '+money(estimatedRegular)+'</b><br>'+esc(regularInstruction)+'<br>'+
   '<b>📦 Saldo da encomenda na entrega/retirada: '+money(split.balance)+'</b><br>'+
   '<b>💰 SOMA DOS PAGAMENTOS INICIAIS: '+money(roundMoney(split.deposit+estimatedRegular))+'</b><br>São pagamentos separados. O pedido comum deve ser pago no método escolhido, quando liberado.<br>'+
   '<b>Valor total dos dois pedidos: '+money(comboTotal)+'</b> — não pague esse total em um PIX.</div>'+
   '<details class="cx-note" style="font-size:12px"><summary style="font-weight:850;cursor:pointer">Ver condições de entrega e cancelamento</summary><p>Cada pedido será calculado pelo servidor com preços, frete e pagamento independentes. Na entrega pode haver frete em ambos. A encomenda segue as condições da campanha; o pedido comum segue seu próprio fluxo. O direito legal de arrependimento é respeitado. Em falha parcial, pedidos já registrados serão preservados para evitar duplicidade.</p></details>',
  actions:[{label:'Voltar e revisar',value:false},{label:'Confirmar os dois pedidos',value:true,primary:true}]
 });
 if(!approved||!ensureCheckoutIdentity())return;
 const now=new Date().toISOString(),base={
  cliente:checkoutCustomer(),
  modalidade:mode,horario:mode==='ENTREGA'?'A combinar':S(E('time')?.value),entrega:mode==='ENTREGA'?address():{},
  observacao:[deliveryWindowNote(mode),S(E('obs').value).trim()].filter(Boolean).join('\n').slice(0,1000),
  lgpd:{consent:true,consentAt:now,policyVersion:S(catalog.loja?.lgpd?.versao||catalog.loja?.lgpd?.policyVersion||'1.0'),purpose:'CADASTRO_PEDIDO_ENTREGA_CONTATO'}
 };
 const seasonBody={...base,dataAtendimento:date,formaPagamento:seasonalPayment(c),encomendaSazonal:{campanhaId:c.id},itens:parts.seasonal.map(x=>({produtoId:S(x.produtoId),quantidade:N(x.quantidade)}))};
 const regularBody={...base,dataAtendimento:regularDate,horario:mode==='ENTREGA'?'A combinar':E('mixedRegularTime').value,formaPagamento:regularPayment,itens:parts.regular.map(x=>({produtoId:S(x.produtoId),quantidade:N(x.quantidade)}))};
 // Impede confirmação repetida da mesma compra no mesmo aparelho.
 const already=recentOrderFor(seasonBody)||recentOrderFor(regularBody);
 if(already){
  await previousOrderNotice(already.codigo||already.code);
  return;
 }
 const signature=JSON.stringify({phone:base.cliente.telefone,season:seasonBody.itens,date,regular:regularBody.itens,regularDate,regularPayment,mode});
 let pending=readJson(MIXED_PENDING_KEY,null);
 if(!pending||pending.signature!==signature){
  const id=crypto.randomUUID?crypto.randomUUID():'mixed-'+Date.now()+'-'+Math.random().toString(36).slice(2);
  pending={signature,seasonRequestId:id+'-S',regularRequestId:id+'-R',seasonResult:null,regularResult:null};
  writeJson(MIXED_PENDING_KEY,pending);
 }
 seasonBody.clientRequestId=pending.seasonRequestId;regularBody.clientRequestId=pending.regularRequestId;
 const mixedGroupId=S(pending.seasonRequestId).replace(/-S$/,'');
 seasonBody.grupoCompraMista={id:mixedGroupId,tipo:'ENCOMENDA'};
 regularBody.grupoCompraMista={id:mixedGroupId,tipo:'COMUM'};
 const btn=ev.submitter||E('checkout').querySelector('[type=submit]'),label=btn.textContent;
 btn.disabled=true;
 try{
  for(const [key,body] of [['seasonResult',seasonBody],['regularResult',regularBody]]){
   if(pending[key])continue;
   btn.textContent=key==='seasonResult'?'Enviando encomenda...':'Enviando pedido comum...';
   const result=await api('/api/v1/public/store/'+encodeURIComponent(STORE)+'/orders',{method:'POST',body:JSON.stringify(body)});
   pending[key]=result;writeJson(MIXED_PENDING_KEY,pending);
   saveOrderUpdate({...body,...result,publicToken:result.publicToken,savedAt:new Date().toISOString()});
   saveCustomerProfileFromBody(body);
  }
  removeLocal(MIXED_PENDING_KEY);removeLocal(PENDING_ORDER_KEY);removeLocal(SEASON_KEY);
  seasonalCampaignId='';cart=[];renderCart();
  const sr=pending.seasonResult,rr=pending.regularResult;
  for(const o of [sr,rr])if(o?.id)window.CaseirinhoStoreAnalytics127?.send('ORDER_COMPLETED',{orderId:String(o.id)});
  // Resultados e pagamentos vieram do servidor. Não deixe o carrinho vazio atrás do aviso.
  E('checkoutResult').innerHTML='';
  let receiptOpened=false;
  try{
    receiptOpened=window.CaseirinhoReceiptModal91084?.showMixed?.({
      season:sr,regular:rr,regularPaymentLabel:paymentPublicLabel(rr.formaPagamento||regularPayment),onOrders:showOrders
    })===true;
  }catch(receiptError){console.warn('[Caseirinho] pedidos registrados; aviso nao abriu:',receiptError)}
  if(!receiptOpened){
    // Recibo completo mesmo quando alguma versão antiga não carregou o componente visual.
    const deposit=N(sr.encomendaSazonal?.depositDue),balance=N(sr.encomendaSazonal?.balanceDue),regularTotal=N(rr.total);
    const fallback='<div class="result" style="font-size:14px;line-height:1.6">'+
      '<b>✅ Seus dois pedidos foram registrados!</b>'+luckyOrderHtml(sr)+'<hr>'+
      '<b>🍲 Encomenda nº '+esc(sr.codigo)+'</b><br>'+(seasonalNeedsDeposit(sr.encomendaSazonal)?'💚 PIX do sinal de 50%: <strong>'+money(deposit)+'</strong><br>':'Pagamento integral no recebimento.<br>')+
      '📦 Restante na entrega/retirada: <b>'+money(balance)+'</b><hr>'+
      '<b>🛒 Pedido comum nº '+esc(rr.codigo)+'</b><br>Forma: '+esc(paymentPublicLabel(regularPayment))+
      '<br>Valor: <strong>'+money(regularTotal)+'</strong><hr>'+
      '<div style="padding:12px;background:#e6f9ec;border-radius:10px;font-weight:900">'+
      '💰 SOMA DOS PAGAMENTOS INICIAIS: '+money(roundMoney(deposit+regularTotal))+'</div>'+
      '<p>Os pedidos têm pagamentos independentes, cada um na forma escolhida.</p>'+
      '<p>Pedido recebido — aguarde o aceite da loja para liberar os pagamentos.</p>'+
      
      '<button type="button" class="soft" id="mixedFallbackOrders">📦 Acompanhar meus pedidos</button></div>';
    closeOverlay(E('cartDrawer'));
    openSimple('Pedidos recebidos',fallback);
    
    E('mixedFallbackOrders').onclick=showOrders;
  }
  try{await bootstrapHistorySession({...seasonBody,...sr});await syncCustomerHistory()}catch(_){}
 }catch(err){
  if(/j[aá] realizou este pedido|RECENT_DUPLICATE|compra igual|pedido duplicado/i.test(S(err.message))){
   await previousOrderNotice(S(err.message).match(/n[º°o]?\s*(\d+)/i)?.[1]||'');
   return;
  }
  E('checkoutResult').innerHTML='<div class="result err"><b>Não foi possível concluir os dois pedidos.</b><br>'+
   (pending.seasonResult?'🍲 Encomenda recebida: '+esc(pending.seasonResult.codigo)+'<br>':'')+
   (pending.regularResult?'🛒 Pedido comum recebido: '+esc(pending.regularResult.codigo)+'<br>':'')+
   'O carrinho e os números já registrados foram preservados. Nenhum pedido existente será reenviado com um novo identificador.<br>'+
   esc(err.message)+'<br><b>Toque em Confirmar novamente apenas para concluir a parte pendente.</b></div>';
 }finally{btn.disabled=false;btn.textContent=label}
}
async function submitOrder(ev){
  ev.preventDefault();
  E('checkoutResult').innerHTML='';
  if(!ensureCheckoutIdentity())return;
  // O link de prévia não envia pedidos: ofereça saída clara para a loja real sem apagar o carrinho.
  if(PAYMENT_UI_PREVIEW){
    const liveUrl=new URL(location.href);
    liveUrl.searchParams.delete('preview_cartoes');
    E('checkoutResult').innerHTML=
      '<div class="result err" role="alert"><b>Você está no modo de demonstração.</b><br>'+
      'Seu pedido não foi enviado e nenhum pagamento foi iniciado.<br>'+
      '<a class="primary" style="display:inline-block;margin:12px 0;text-align:center" href="'+esc(liveUrl.toString())+'">Abrir loja oficial e finalizar →</a><br>'+
      '<small>Os itens do carrinho permanecem salvos neste navegador.</small></div>';
    return toast('Prévia de interface: nenhum pedido ou pagamento é enviado neste modo.');
  }
  if(!catalogConnected||Date.now()-lastCatalogLoadedAt>45000)await loadCatalog(true);
  if(!catalogConnected){
    E('checkoutResult').textContent='Sem conexão com a loja. Aguarde o cardápio atualizar antes de finalizar o pedido.';
    return toast('Aguarde a conexão com a loja para confirmar preços e disponibilidade.');
  }
  if(!cart.length)return toast('Seu carrinho está vazio.');
  if(cart.some(x=>{const p=cartFindProduct(x.produtoId);return requiresCampaign(p)&&!validCampaignForProduct(p);})){E('checkoutResult').textContent='Há produtos exclusivos de Encomendas no carrinho. Remova-os e adicione novamente pela campanha aberta.';return toast('Confira os produtos exclusivos de Encomendas.');}
  if(cart.some(x=>{
    const p=cartFindProduct(x.produtoId);
    return p&&!canBuy(p);
  })){
    E('checkoutResult').textContent='Um ou mais produtos ficaram indisponíveis no ERP. Remova-os do carrinho antes de finalizar.';
    return toast('Há produtos indisponíveis. Confira o carrinho e remova-os.');
  }
  if(cart.some(x=>x.catalogMismatch||!cartFindProduct(x.produtoId))){
    E('checkoutResult').textContent='Um produto do seu carrinho está desatualizado. Remova-o e selecione novamente no catálogo.';
    return toast('Confira o carrinho: há um produto sem correspondência segura no catálogo.');
  }
  const paymentChoice=S(E('payment')?.value);
  if(!paymentChoice||!paymentOptionsFor(E('mode')?.value).includes(paymentChoice))
    return toast('Selecione um pagamento disponível para entrega ou retirada.');
  if(mpSelected(E('payment')?.value)&&!mercadoPagoOnline)return toast('O pagamento online ainda não está ativado nesta loja.');
  if(mpSelected(E('payment')?.value)&&S(E('cPhone')?.value).replace(/\D/g,'').slice(-11)==='11989310929')
    return toast('Este telefone identifica pedidos de teste. Escolha outra forma de pagamento sem cobrança real.');
  if(!validPhone(E('cPhone').value)){
    E('cPhone').focus();
    return toast('Informe um WhatsApp válido com DDD.');
  }
  if(!E('consent').checked){
    E('consent').focus();
    return toast('Aceite a Política de Privacidade / LGPD para continuar.');
  }

  if(STORE==='caseirinho'&&seasonalCampaignId&&E('mode')?.value==='ENTREGA'){
    const quotedPhone=normalizePhone(E('cPhone').value);
    const confirmedFee=await getSeasonalDeliveryQuote(true);
    if(confirmedFee===null||quotedPhone!==normalizePhone(E('cPhone').value))return toast('Não foi possível confirmar o frete. Confira seu WhatsApp e tente novamente.');
  }

  if(seasonalCampaignId&&seasonalCartParts().regular.length&&seasonalCartParts().seasonal.length&&mixedOrderMode==='SEPARADOS'){
    return submitMixedOrder(ev);
  }
  if(seasonalCampaignId&&paymentChoice!==seasonalPayment(selectedSeasonalCampaign())&&paymentChoice!==BONUS_METHOD)return toast('Confira a forma de pagamento da encomenda.');
  if(paymentChoice===MP_PIX_LABEL&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(S(E('cEmail').value).trim())){E('cEmail').focus();return toast('Informe um e-mail válido para gerar o Pix Copia e Cola.');}
  const mode=E('mode').value;
  if(!mode)return toast('Selecione Retirada ou Entrega.');
  if(seasonalCampaignId){
    const c=selectedSeasonalCampaign();
    const date=E('seasonalFulfillmentDate').value;
    if(!c||c.status!=='ABERTA'||!c.fulfillmentDates.includes(date))return toast('Escolha uma data válida da encomenda sazonal.');
    E('date').value=date;
    const campaignIds=new Set(c.products.map(p=>S(p.id)));
    const isAll=mixedOrderMode==='ENCOMENDA_UNICA'&&seasonalCartParts().regular.length>0;
    if(!isAll&&cart.some(x=>!campaignIds.has(S(x.produtoId))))return toast('O carrinho de encomenda contém produtos fora da campanha.');
    if(cart.some(x=>{const rule=c.products.find(p=>S(p.id)===S(x.produtoId));return !!rule&&(N(x.quantidade)<N(rule.minQuantity)||N(rule.maxQuantity)>0&&N(x.quantidade)>N(rule.maxQuantity))}))return toast('Revise as quantidades mínimas/máximas da campanha.');
    if(cart.filter(x=>campaignIds.has(S(x.produtoId))).reduce((sum,x)=>sum+N(x.quantidade),0)<N(c.minTotalQuantity))return toast('Quantidade mínima total da encomenda: '+c.minTotalQuantity);
  }else if(!allowedDate(E('date').value,mode)||E('date').value<E('date').min)return toast('A data escolhida não está disponível.');
  if(!seasonalCampaignId&&mode==='RETIRADA'&&!(regularSlots(E('date').value,mode)||[]).some(x=>x.inicio===E('time').value)){syncPickupSlots(mode);return toast('Escolha uma faixa de retirada dentro do horário de atendimento.');}

  if(mode==='ENTREGA'){
    const a=address();
    if(a.cep.length!==8||!cepResolved||!a.logradouro||!a.numero||!a.cidade){
      return toast('Consulte o CEP e informe o número do endereço.');
    }
  }

  const afterHours=seasonalCampaignId?null:storeHoursStatus();
  // Confirmação explícita das condições antes de registrar encomendas especiais.
  // Não presume renúncia ao direito legal de arrependimento.
  if(seasonalCampaignId&&!ownBonus()){
    const c=selectedSeasonalCampaign();
    const pricing=seasonalPricing(cart);
    const amount=pricing.subtotal;
    const freight=mode==='ENTREGA'?freightInfo():{pending:false,value:0};
    const total=amount+(freight.pending?0:N(freight.value));
    const split=seasonalSplit(total);
    const itemLines=cart.map(x=>{
      const p=c?.products?.find(p=>S(p.id)===S(x.produtoId))||cartFindProduct(x.produtoId);
      const line=pricing.lines.get(S(x.produtoId));
      const lineTotal=line?.total??roundMoney(N(x.quantidade)*N(x.precoUnitario));
      return '<li>'+esc(N(x.quantidade)+' × '+S(p?.name||p?.nome||x.nome||'Produto'))+' — '+money(lineTotal)+'</li>';
    }).join('');
    const accepted=await customerDialog({
      title:'Revise e aceite sua encomenda',icon:'🍲',locked:true,
      html:'<div class="cx-highlight"><b>'+esc(c?.title||'Encomenda especial')+'</b><br>'+
        '📅 '+esc(seasonalDateBR(E('date').value))+' · '+esc(mode==='ENTREGA'?'Entrega':'Retirada')+
        (mode==='ENTREGA'?' · '+esc(deliveryWindowText()):' · '+esc(E('time').value||'Horário a confirmar'))+
        '</div><ul>'+itemLines+'</ul>'+
        '<p><b>Total estimado: '+money(total)+'</b><br>'+(seasonalNeedsDeposit(c)?'💚 Sinal (50%): <b>'+money(split.deposit)+'</b><br>📦 Saldo (50%): <b>'+money(split.balance)+'</b>':'Pagamento integral na entrega/retirada.')+'</p>'+
        (freight.pending?'<p><b>Frete ainda será cotado.</b> Não pague um valor adicional sem a confirmação do Caseirinho.</p>':'')+
        '<div class="cx-note"><b>Condições importantes</b><p>'+(seasonalNeedsDeposit(c)?'O pedido fica reservado após a confirmação efetiva do sinal. O saldo deve ser quitado conforme combinado.':'Encomende agora e aguarde o aceite do Caseirinho. Pague na entrega ou retirada.')+'</p>'+
        '<p>Por ser uma produção artesanal agendada, pedimos cancelamentos com antecedência. Antes de iniciar a produção, avaliamos o reembolso conforme a situação; após a compra de insumos ou início do preparo, custos comprovados poderão ser considerados nos limites da lei. O direito legal de arrependimento em compras a distância permanece preservado. Problemas causados pelo Caseirinho dão direito às soluções previstas na legislação.</p>'+
        '<p>Confirme os itens, quantidades, data, modalidade e endereço antes de prosseguir. Alterações dependem de disponibilidade.</p></div>'+
        '<p><b>Ao continuar, você confirma que leu e concorda com as condições informadas.</b></p>',
      actions:[{label:'Voltar e revisar',value:false},{label:'Li e concordo · fazer encomenda',value:true,primary:true}]
    });
    if(!accepted)return;
  }
  const now=new Date().toISOString();
  if(!ensureCheckoutIdentity())return;
  if(!paymentOptionsFor(mode).includes(E('payment').value))return toast('Confira a forma de pagamento e confirme novamente.');
  const body={
    cliente:checkoutCustomer(),
    modalidade:mode,
    ...(seasonalCampaignId?{encomendaSazonal:{campanhaId:seasonalCampaignId,incluirProdutosComuns:mixedOrderMode==='ENCOMENDA_UNICA'&&seasonalCartParts().regular.length>0}}:{}),
    dataAtendimento:E('date').value,
    horario:mode==='ENTREGA'?'A combinar':E('time').value,
    formaPagamento:E('payment').value,
    entrega:mode==='ENTREGA'?address():{},
    itens:cart.map(x=>({produtoId:S(x.produtoId),quantidade:N(x.quantidade)})),
    observacao:[deliveryWindowNote(mode),!seasonalCampaignId&&mode==='RETIRADA'?'[FAIXA DE RETIRADA: '+(E('pickupSlots')?.selectedOptions?.[0]?.textContent||E('time').value)+']':'',afterHours?.closed?'[PEDIDO FORA DO HORÁRIO · Primeiro atendimento previsto: '+afterHours.nextOpening+' · Horário da entrega/retirada sujeito à confirmação.]':'',S(E('obs').value).trim()].filter(Boolean).join('\n').slice(0,1000),
    lgpd:{
      consent:true,
      consentAt:now,
      policyVersion:S(catalog.loja?.lgpd?.versao||catalog.loja?.lgpd?.policyVersion||'1.0'),
      purpose:'CADASTRO_PEDIDO_ENTREGA_CONTATO'
    }
  };

  const previousPurchase=recentOrderFor(body);
  if(previousPurchase){
    await previousOrderNotice(previousPurchase.codigo||previousPurchase.code);
    return;
  }
  // O mesmo pedido/retry mantém o mesmo ID até receber confirmação do servidor.
  body.clientRequestId=clientRequestIdFor(body);

  const btn=ev.submitter||E('checkout').querySelector('[type=submit]');
  const old=btn.textContent;
  btn.disabled=true;
  btn.textContent='Enviando...';

  try{
    const result=await api(
      '/api/v1/public/store/'+encodeURIComponent(STORE)+'/orders',
      {method:'POST',body:JSON.stringify(body)}
    );

    const appliedPromotions=seasonalPricing(cart);
    const promoSavings=roundMoney(appliedPromotions?.savings||0);
    const saved={
      ...body,
      ...result,
      subtotalOriginal:result.subtotalOriginal??roundMoney(N(result.subtotal)+promoSavings),
      descontoPromocional:result.descontoPromocional??promoSavings,
      publicToken:result.publicToken,
      savedAt:new Date().toISOString(),
      itens:Array.isArray(result.itens)?result.itens:cart.map(x=>{const row=appliedPromotions?.lines.get(S(x.produtoId));return{...x,precoUnitario:row?.unitPrice??N(x.precoUnitario),total:row?.total??N(x.quantidade)*N(x.precoUnitario),economia:row?.savings??0,promocaoAplicada:row?.promotionLabel||''}})
    };

    const orders=readJson(ORDERS_KEY,[]);
    const idx=orders.findIndex(x=>S(x.id)===S(saved.id));
    if(idx>=0)orders[idx]={...orders[idx],...saved};
    else orders.push(saved);
    writeJson(ORDERS_KEY,orders.slice(-100));
    saveCustomerProfileFromBody(body);
    try{
      await bootstrapHistorySession(saved);
      await syncCustomerHistory();
    }catch(historyError){console.warn('[Caseirinho] pedido registrado; sincronização do histórico pendente:',historyError)}

    // Somente depois de uma resposta válida podemos liberar o requestId.
    removeLocal(PENDING_ORDER_KEY);
    if(seasonalCampaignId){seasonalCampaignId='';removeLocal(SEASON_KEY);}

    let freightText='';
    if(mode==='RETIRADA'){
      freightText='Retirada selecionada · sem cobrança de frete.';
    }else if(result.freteStatus==='COTACAO_PENDENTE'){
      freightText=result.freteMensagem||'Frete pendente de cálculo. A equipe informará o valor antes da confirmação.';
    }else{
      freightText=`Frete: ${money(result.valorFrete||0)}`;
      if(result.freteRegraNome)freightText+=` · ${result.freteRegraNome}`;
    }

    E('checkoutResult').innerHTML=
      `<div class="result">
        <b>Pedido nº ${esc(result.codigo)} recebido! 🎉</b><br>
        ${luckyOrderHtml(saved)}
        ${saved.bonificacao?'<div class="cx-note ok"><b>Bonificação – consumo próprio.</b> Total a pagar: R$ 0,00. Aguarde autorização na Central.</div>':''}
        ${window.JohnOrderAmounts.celebration(saved)?`<strong style="color:#166534">${esc(window.JohnOrderAmounts.celebration(saved))}</strong><br>`:''}
        ${afterHours?.closed?'<div class="cx-note">🕘 Pedido feito fora do expediente. Atendimento a partir de <b>'+esc(afterHours.nextOpening)+'</b>. Entrega/retirada sujeita à confirmação da loja.</div>':''}

        ${mpSelected(saved.formaPagamento)?(result.freteStatus==='COTACAO_PENDENTE'?'<div class="cx-note">🕘 Seu link de pagamento online será liberado quando o Caseirinho confirmar disponibilidade e frete. Acompanhe em Meus pedidos.</div>':'<div class="cx-note">💳 Pagamento online aguardando aprovação. Use a modalidade escolhida para pagar.</div><button class="primary" type="button" id="mpPayNow">'+(saved.formaPagamento===MP_PIX_LABEL?'Gerar Pix Copia e Cola':'Abrir pagamento seguro')+'</button>'):''}
        ${result.encomendaSazonal&&!seasonalNeedsDeposit(result.encomendaSazonal)?'<div class="cx-note ok"><b>🍲 Encomenda recebida</b><br>Data: '+esc(seasonalDateBR(result.encomendaSazonal.fulfillmentDate))+'<br>Pagamento na entrega/retirada: <b>'+money(result.encomendaSazonal.balanceDue)+'</b></div>':result.encomendaSazonal?'<div class="cx-note" style="background:#eaf7e9;border-color:#b8d5b5"><b>🍲 Encomenda especial · '+esc(result.encomendaSazonal.campaignTitle)+'</b><br>Data: '+esc(seasonalDateBR(result.encomendaSazonal.fulfillmentDate))+'<br>💚 Sinal de 50%: <b>'+money(result.encomendaSazonal.depositDue)+'</b> — pagamento pendente de confirmação.<br>'+(mpSelected(saved.formaPagamento)?'Use somente o código Pix gerado acima.':'Após o aceite, escolha o valor em Meus pedidos e gere o Pix Copia e Cola.')+'<br>📦 Restante na entrega/retirada: <b>'+money(result.encomendaSazonal.balanceDue)+'</b><br>Produção após confirmação do sinal.</div>':''}
        ${esc(freightText)}<br>
        ${window.JohnOrderAmounts.lines(saved).map(([label,value])=>esc(label)+': <b>'+esc(value)+'</b>').join('<br>')}<br>
        <button class="soft" type="button" id="openSavedOrders" style="margin-top:9px">Acompanhar pedido</button>
      </div>`;

    E('openSavedOrders').onclick=showOrders;
    if(mpSelected(saved.formaPagamento)){
      const mpButton=E('mpPayNow');
      if(mpButton)mpButton.onclick=()=>startMercadoPagoPayment(saved,mpButton);
    }
    cart=[];
    renderCart();
    if(saved?.id)window.CaseirinhoStoreAnalytics127?.send('ORDER_COMPLETED',{orderId:String(saved.id)});
    // O recibo deve aparecer como popup separado; não permaneça no formulário do carrinho vazio.
    try{
      const receiptNode=E('checkoutResult')?.querySelector('.result:not(.err)');
      const opened=window.CaseirinhoReceiptModal91084?.showSingle?.({
        order:saved,receiptNode,onOrders:showOrders,publicPaymentLabel:paymentPublicLabel(saved.formaPagamento)
      });
      if(opened)E('checkoutResult').innerHTML='';
    }catch(receiptError){
      console.warn('[Caseirinho] pedido salvo; falha apenas na janela de recibo:',receiptError);
      closeOverlay(E('cartDrawer'));
      openSimple('Pedido recebido',E('checkoutResult').innerHTML);
      E('checkoutResult').innerHTML='';
    }
  }catch(err){
    if(/j[aá] realizou este pedido|RECENT_DUPLICATE|compra igual|pedido duplicado/i.test(S(err.message))){
      await previousOrderNotice(S(err.message).match(/n[º°o]?\s*(\d+)/i)?.[1]||'');
      return;
    }
    E('checkoutResult').innerHTML=
      `<div class="result err">
        <b>Pedido não enviado.</b><br>
        ${esc(err.message)}<br>
        Seu carrinho foi preservado. Você pode corrigir e tentar novamente.
      </div>`;
  }finally{
    btn.disabled=false;
    btn.textContent=old;
  }
}

function openOverlay(el){el.classList.add('open');el.setAttribute('aria-hidden','false');document.body.style.overflow='hidden'}
function closeOverlay(el){el.classList.remove('open');el.setAttribute('aria-hidden','true');document.body.style.overflow=''}
function openSimple(title,html){
  E('simpleTitle').textContent=title;E('simpleBody').innerHTML=html;openOverlay(E('simpleOverlay'));
}
async function refreshOrder(o){
  if(!o?.id||!o?.publicToken)return o;
  const token=encodeURIComponent(o.publicToken);
  try{
    const d=await api('/api/v1/public/store/'+encodeURIComponent(STORE)+'/orders/'+encodeURIComponent(o.id)+'/experience?token='+token);
    return{...o,...d,publicToken:o.publicToken};
  }catch(_){
    try{
      const d=await api('/api/v1/public/store/'+encodeURIComponent(STORE)+'/orders/'+encodeURIComponent(o.id)+'?token='+token);
      return{...o,...d,publicToken:o.publicToken};
    }catch(__){return o}
  }
}
async function recoverOrdersForm(){
  const p=customerProfile();
  openSimple('Recuperar meus pedidos',`
    <div class="cx-note">Use o mesmo WhatsApp do pedido e o código de um pedido anterior. Isso é necessário para proteger seus dados.</div>
    <form id="recoverOrdersForm" class="checkout" style="margin-top:12px">
      <label>WhatsApp<input id="recoverPhone" required inputmode="tel" value="${esc(formatPhone(p.telefone||''))}" placeholder="(11) 99999-9999"></label>
      <label>Número do pedido<input id="recoverCode" required autocomplete="off" placeholder="Ex.: 100001 (ou código de pedido antigo)"></label>
      <button class="primary" type="submit">Recuperar pedidos</button>
      <div id="recoverOrdersResult"></div>
    </form>
  `);
  const form=E('recoverOrdersForm');
  if(!form)return;
  E('recoverPhone').oninput=()=>E('recoverPhone').value=formatPhone(E('recoverPhone').value);
  form.onsubmit=async ev=>{
    ev.preventDefault();
    const phone=S(E('recoverPhone').value).trim();
    const code=S(E('recoverCode').value).trim();
    const out=E('recoverOrdersResult');
    if(!confirmedCustomer||normalizePhone(phone)!==confirmedCustomer.phone){out.textContent='Use o WhatsApp confirmado na entrada. Para consultar outro cliente, volte à entrada da loja.';return;}
    out.innerHTML='<div class="cx-note">Buscando seus pedidos…</div>';
    try{
      const r=await api('/api/v1/public/store/'+encodeURIComponent(STORE)+'/orders/history-recover',{
        method:'POST',
        body:JSON.stringify({telefone:phone,codigoPedido:code})
      });
      saveCustomerHistory(r.session,{...r,phone});
      mergeHistoryOrders(r.orders||[]);
      const recovered=[...A(r.orders)].sort((a,b)=>S(b.criadoEm||b.createdAt).localeCompare(S(a.criadoEm||a.createdAt)))[0];
      if(recovered?.cliente&&normalizePhone(recovered.cliente.telefone)===confirmedCustomer?.phone)saveCustomerProfileFromBody({...recovered,cliente:{...customerProfile(),...recovered.cliente,nome:confirmedCustomer.name,telefone:confirmedCustomer.phone}});
      const old=customerProfile();
      writeJson(CUSTOMER_PROFILE_KEY,{...old,telefone:phone,updatedAt:new Date().toISOString()});
      if(E('cPhone'))E('cPhone').value=formatPhone(phone);
      try{await window.CaseirinhoCashback960?.queryBalance?.(true)}catch(_){}
      toast('Pedidos recuperados com sucesso.');
      await showOrders();
    }catch(err){
      out.innerHTML=`<div class="result err">${esc(err.message)}</div>`;
    }
  };
}
function canChangeOrderPayment(o){
  if(o?.bonificacao||o?.formaPagamento===BONUS_METHOD)return false;
  const st=norm(o?.status||'');
  const status=norm(o?.pagamentoOnline?.status||'');
  const integration=norm(o?.statusIntegracao||'');
  return !!o?.id&&!!o?.publicToken&&
    !['ACEITO','ENTREGUE','RETIRADO','CONCLUIDO','FINALIZADO','REJEITADO','CANCELADO','FRETE_RECUSADO_CLIENTE'].includes(st)&&
    !['IMPORTADO','IMPORTANDO'].includes(integration)&&
    !['APROVADO','ESTORNADO','CANCELADO'].includes(status);
}
async function editOrderPayment(id,renderedOrders){
  const orders=ownOrders(readJson(ORDERS_KEY,[]));
  const local=orders.find(o=>S(o?.id)===S(id));
  const rendered=A(renderedOrders).find(o=>S(o?.id)===S(id));
  const order=rendered?.publicToken?rendered:local;
  if(!order?.publicToken){toast('Confirme seu WhatsApp e o número do pedido para recuperar o acesso.');return recoverOrdersForm();}
  if(!canChangeOrderPayment(order))return toast('A alteração de pagamento já não está disponível para este pedido.');
  await loadMercadoPagoConfig();
  const options=order.encomendaSazonal?[seasonalPayment(order.encomendaSazonal)]:paymentOptionsForRegular();
  if(!options.length)return toast('Nenhuma forma de pagamento está disponível neste momento.');
  openSimple('Alterar forma de pagamento',`
    <form id="paymentChangeForm" class="checkout" style="margin-top:12px">
      <div class="cx-note">Pedido <b>${esc(order.codigo||order.id)}</b><br>Você só poderá mudar o pagamento enquanto o pedido ainda não tiver sido pago ou importado no ERP. Uma cobrança online já gerada não pode ser trocada por pagamento presencial sem cancelamento seguro.</div>
      <label>Nova forma de pagamento
        <select id="paymentChangeChoice" required>
          ${options.map(option=>`<option value="${esc(option)}"${option===order.formaPagamento?' selected':''}>${esc(paymentPublicLabel(option))}</option>`).join('')}
        </select>
      </label>
      <button class="primary" type="submit">Salvar forma de pagamento</button>
      <button class="soft" id="cancelPaymentChange" type="button">Voltar aos pedidos</button>
      <div id="paymentChangeResult" role="status"></div>
    </form>`);
  const choice=E('paymentChangeChoice');
  E('cancelPaymentChange').onclick=showOrders;
  E('paymentChangeForm').onsubmit=async ev=>{
    ev.preventDefault();
    const method=S(choice.value);
    if(!method)return;
    const button=E('paymentChangeForm').querySelector('[type=submit]');
    button.disabled=true;button.textContent='Salvando...';
    try{
      const result=await api('/api/v1/public/store/'+encodeURIComponent(STORE)+'/orders/'+
        encodeURIComponent(order.id)+'/payment-method',{method:'POST',
        body:JSON.stringify({publicToken:order.publicToken,formaPagamento:method})});
      saveOrderUpdate({...order,formaPagamento:result.formaPagamento,pixBank:'',
        ...(result.pagamentoOnline?{pagamentoOnline:result.pagamentoOnline}:{})});
      toast('Pagamento alterado. Você já pode continuar o pedido.');
      await showOrders();
    }catch(err){
      E('paymentChangeResult').textContent=S(err.message||'Não foi possível trocar a forma de pagamento.');
      button.disabled=false;button.textContent='Salvar forma de pagamento';
    }
  };
}
function reviewDetailsHtml(order){
  const review=order.analisePedido,items=A(order.encomendaConfirmacao?.itens),cash=order.cashbackAprovacao;
  if(!review&&!items.length&&!cash)return'';
  const states={PENDENTE:'Aguardando análise',PRONTA_ENTREGA:'Pronta entrega confirmada',PRODUZIR:'Produção sob encomenda',INDISPONIVEL:'Indisponível'};
  return '<div class="cx-note"><b>Análise do pedido: '+esc(({PENDENTE:'aguardando análise',APROVADO:'aprovada',REJEITADO:'não aprovado'})[review?.status]||'atualizada')+'</b>'+items.map(i=>'<p style="margin:8px 0">'+esc(i.nome||i.produtoId)+': <b>'+esc(states[i.decisao]||'Aguardando análise')+'</b>'+(i.previsao?' · Previsão: '+esc(S(i.previsao).split('-').reverse().join('/')):'')+(i.observacao?'<br>'+esc(i.observacao):'')+'</p>').join('')+(cash?'<p><b>Cashback:</b> '+esc(({PENDENTE:'aguardando aprovação da loja',APROVADO:'aprovado; disponível após a conclusão da compra',REJEITADO:'não aprovado para este pedido'})[cash.status]||'em análise')+'</p>':'')+'</div>';
}
function luckyOrderHtml(order){
 const n=order?.encomendaSazonal?.numeroSorte;
 return Number.isInteger(n)&&n>=1&&n<=100?'<div style="background:#eaf8eb;color:#075b46;border:1px solid #b1dfbd;border-radius:12px;padding:12px;margin:9px 0;font-weight:800">🍀 Número da sorte: <strong style="font-size:24px;color:#087b5b">'+String(n).padStart(2,'0')+'</strong></div>':'';
}
function ordersCardsHtml(orders){
  const cards=orders.slice().reverse().map(o=>{
    const st=norm(o.status||'NOVO'),msg=customerOrderMessage(o),delivery=norm(o.modalidade)==='ENTREGA';
    const awaiting=
      (
        st==='AGUARDANDO_CLIENTE_FRETE' ||
        norm(o.freteStatus)==='COTADO'
      ) &&
      norm(o.freteDecisaoCliente||'PENDENTE')==='PENDENTE' &&
      !['ACEITO','REJEITADO','CANCELADO'].includes(st);

    const pixManual=/PIX/i.test(S(o.formaPagamento))&&!mpSelected(o.formaPagamento);
    const confirmed=o.pagamentoPix?.status==='CONFIRMADO_MANUALMENTE'||o.encomendaSazonal?.depositStatus==='PAID';
    const stage=pixManual&&confirmed?'confirmed':pixManual&&st==='ACEITO'?'accepted':'pending';
    return `<div class="order-card" data-payment-stage="${stage}"><div class="order-top"><div><b>${esc(o.codigo||o.id)}</b><br><small>${new Date(o.criadoEm||o.createdAt||o.savedAt||Date.now()).toLocaleString('pt-BR')}</small></div><span class="status-badge ${esc(st)}">${esc(customerStatusLabel(st))}</span></div>
      <div class="order-customer-grid">${window.JohnOrderAmounts.lines(o).map(([label,value])=>`<div><small>${esc(label)}</small><b>${esc(value)}</b></div>`).join('')}${delivery?`<div><small>Entrega</small><b>${esc(orderTimeText(o))}</b></div>`:''}</div>
      ${luckyOrderHtml(o)}
      ${o.bonificacao?'<div class="cx-note ok"><b>Bonificação – consumo próprio · sem cobrança</b><br>'+esc(o.bonificacao.status==='CONCLUIDA'?'Concluída':o.bonificacao.status==='AUTORIZADA'?'Autorizada para produção':'Aguardando autorização administrativa')+(['AUTORIZADA','CONCLUIDA'].includes(o.bonificacao.status)&&!['REJEITADO','CANCELADO'].includes(st)?'<br><b>✅ Quitado – sem pagamento</b><br>Custo '+(o.bonificacao.costBasis==='REAL'?'registrado':'estimado')+': <b>'+(o.bonificacao.displayCostCents==null?'Aguardando apuração':money(Number(o.bonificacao.displayCostCents)/100))+'</b><br>Saldo a pagar: <b>'+money(0)+'</b>':'')+'</div>':''}
      ${pixManual&&!['REJEITADO','CANCELADO','FRETE_RECUSADO_CLIENTE','ENTREGUE','RETIRADO','PRONTO','CONCLUIDO','FINALIZADO'].includes(st)?`<div class="cx-note" role="status"><b>${stage==='confirmed'?'3. Pagamento confirmado — em produção':stage==='accepted'?'2. Pedido aceito — pague agora':'1. Pedido recebido — aguardando análise da loja'}</b></div>`:''}
      ${o.encomendaSazonal&&!seasonalNeedsDeposit(o.encomendaSazonal)?'<div class="seasonal-finance-summary"><b>🍲 Encomenda '+esc(o.encomendaSazonal.campaignTitle||'especial')+'</b><br>Pagamento na entrega/retirada: '+money(o.encomendaSazonal.balanceDue)+' · '+(o.encomendaSazonal.balanceStatus==='PAID'?'✅ Quitado':'Pendente')+'</div>':o.encomendaSazonal?'<div class="seasonal-finance-summary"><b>🍲 Encomenda '+esc(o.encomendaSazonal.campaignTitle||'sazonal')+'</b><br>💚 Sinal (50%): '+money(o.encomendaSazonal.depositDue)+' · '+(o.encomendaSazonal.depositStatus==='PAID'?'✅ Confirmado':'⏳ Aguardando pagamento')+'<br>📦 Na entrega/retirada: '+money(o.encomendaSazonal.balanceDue)+' · '+(o.encomendaSazonal.balanceStatus==='PAID'?'✅ Quitado':'Pendente')+'</div>':''}
      ${window.JohnOrderAmounts.celebration(o)?`<div class="cx-note ok" style="color:#166534;font-weight:800">${esc(window.JohnOrderAmounts.celebration(o))}</div>`:''}
      ${o.freteStatus==='COTACAO_PENDENTE'?'<div class="cx-note">🛵 A loja calculará a entrega e enviará o valor aqui para sua aprovação.</div>':''}
      ${awaiting?`<div class="freight-decision"><b>🛵 Novo valor de entrega aguardando sua resposta</b><div>Frete: <strong>${money(o.valorFrete)}</strong> · Total atualizado: <strong>${money(o.total)}</strong></div><div class="order-actions"><button class="soft" data-shipping-no="${esc(o.id)}" type="button">Não, cancelar pedido</button><button class="primary" data-shipping-yes="${esc(o.id)}" type="button">Sim, aprovar frete</button></div></div>`:''}
      ${st==='AGUARDANDO_ACEITE_ERP'?'<div class="cx-note ok">✅ Você aceitou o novo frete. Agora o pedido aguarda o aceite final da loja.</div>':''}
      ${st==='FRETE_RECUSADO_CLIENTE'||st==='CANCELADO'?`<div class="result err">🛑 <b>Pedido cancelado</b><br>${esc(msg||(st==='FRETE_RECUSADO_CLIENTE'?'Você não aceitou o valor da entrega.':'O pedido foi cancelado. Entre em contato conosco se precisar de ajuda.'))}</div>`:''}
      ${st==='ACEITO'?`<div class="result"><b>🎉 Seu pedido foi aceito!</b>${delivery?`<br>Horário de entrega: <b>${esc(orderTimeText(o))}</b>`:''}</div>${mpSelected(o.formaPagamento)?'':pixCard(o.pix,o)}`:''}
      ${st==='REJEITADO'?`<div class="result err">❌ <b>Pedido rejeitado</b><br>${esc(msg||'Seu pedido não pôde ser aceito. Entre em contato conosco se precisar de ajuda.')}</div>`:''}
      ${o.encomendaConfirmacao?.status==='PENDENTE'?'<div class="cx-note">🕘 Aguardando confirmação de disponibilidade e prazo da loja.</div>':''}
      ${o.encomendaConfirmacao?.status==='CONFIRMADO'?'<div class="cx-note ok">✅ Disponibilidade analisada pelo Caseirinho. Confira a atualização abaixo.</div>':''}
      ${o.encomendaConfirmacao?.status==='AGUARDANDO_CONTATO'?'<div class="cx-note">⚠️ Item indisponível: a loja entrará em contato para combinar uma alternativa.</div>':''}
      ${reviewDetailsHtml(o)}
      ${msg&&!['REJEITADO','CANCELADO','FRETE_RECUSADO_CLIENTE'].includes(st)?`<div class="cx-note">${esc(msg)}</div>`:''}
      <div class="cx-note" style="font-size:12px"><b>Forma de pagamento:</b> ${esc(paymentPublicLabel(o.formaPagamento||'A definir'))}</div>
      ${o.pagamentoPix?.status==='CONFIRMADO_MANUALMENTE'?'<div class="cx-note ok">✅ Pix conferido e confirmado manualmente pelo Caseirinho.</div>':o.pagamentoPix?.status==='INFORMADO_PELO_CLIENTE'?'<div class="cx-note">🕘 Seu aviso foi recebido. O pagamento aguarda a conferência do extrato pelo Caseirinho.</div>':''}
      ${mpStatusHtml(o)}
      <div class="order-actions">${canChangeOrderPayment(o)?`<button class="soft" type="button" data-edit-payment="${esc(o.id)}">✏️ Alterar pagamento</button>`:''}${['ENTREGUE','RETIRADO','CONCLUIDO','FINALIZADO'].includes(st)&&!window.CaseirinhoReviewsV2?.productRated?.(o.id)?`<button class="primary" data-review-order="${esc(o.id)}" type="button">⭐ Avaliar este pedido</button>`:''}${['CANCELADO','FRETE_RECUSADO_CLIENTE'].includes(st)?`<button class="primary" data-new-order="${esc(o.id)}" type="button">Fazer novo pedido</button>`:''}<button class="soft" data-refresh-orders type="button">Atualizar status</button></div></div>`;
  }).join('');

  return `
    <div class="order-actions" style="margin-bottom:12px">
      <button class="soft" id="recoverOrdersBtn" type="button">📱 Troquei de celular</button>
    </div>
    ${cards||'<div class="empty">Nenhum pedido foi encontrado neste aparelho. Se você já comprou antes, use “Recuperar pedidos”.</div>'}
  `;
}

function wireOrdersView(renderedOrders){
  const root=E('simpleBody');
  if(!root)return;
  E('recoverOrdersBtn')?.addEventListener('click',recoverOrdersForm);
  root.querySelectorAll('[data-refresh-orders]').forEach(b=>b.onclick=showOrders);
  root.querySelectorAll('[data-new-order]').forEach(b=>b.onclick=()=>{
    closeOverlay(E('simpleOverlay'));
    E('catalogSection')?.scrollIntoView({behavior:'smooth'});
  });
  root.querySelectorAll('[data-edit-payment]').forEach(b=>b.onclick=()=>editOrderPayment(b.dataset.editPayment,renderedOrders));
  root.querySelectorAll('[data-mp-pay]').forEach(b=>b.onclick=()=>{
    const local=ownOrders(readJson(ORDERS_KEY,[])).find(o=>S(o.id)===S(b.dataset.mpPay));
    const rendered=A(renderedOrders).find(o=>S(o.id)===S(b.dataset.mpPay));
    const order=local||rendered;
    if(!order)return showPaymentFeedback(b,'Pedido não encontrado neste aparelho. Atualize o status ou recupere seus pedidos.',true);
    startMercadoPagoPayment(order,b);
  });
  bindCustomerExperienceActions(root);
}

async function showOrders(){
  loadMercadoPagoConfig().catch(()=>{});
  const cached=ownOrders(readJson(ORDERS_KEY,[]));
  openSimple('Meus pedidos',`
    <div class="cx-note" id="ordersSyncState">🔄 Atualizando pedidos…</div>
    <div id="ordersCardsArea">${cached.length?ordersCardsHtml(cached):'<div class="empty">Carregando seu histórico…</div>'}</div>
  `);
  if(cached.length)wireOrdersView(cached);
  // O convite só abre depois da confirmação atualizada do servidor.

  try{
    await ensureHistorySession();
    const orders=await syncCustomerHistory();
    const area=E('ordersCardsArea');
    if(area)area.innerHTML=ordersCardsHtml(orders);
    E('ordersSyncState')?.remove();
    wireOrdersView(orders);
    window.CaseirinhoReviewsV2?.onOrdersViewed?.(orders);
  }catch(_){
    const area=E('ordersCardsArea');
    if(area&&!cached.length)area.innerHTML=ordersCardsHtml([]);
    const st=E('ordersSyncState');
    if(st)st.textContent='Não foi possível atualizar agora. Mostrando os dados disponíveis neste aparelho.';
    wireOrdersView();
  }
}
function showReviews(){
  const template=E('reviewsViewTemplate');
  if(!template)return toast('Avaliações temporariamente indisponíveis.');
  openSimple('⭐ Avaliações e Experiências',template.innerHTML);
  window.CaseirinhoReviewsV2?.openShowcase?.();
}
function showStore(){
  const l=catalog.loja||{},addr=[l.logradouro||l.endereco,l.numero,l.complemento,l.bairro,l.cidade,l.uf].filter(Boolean).join(', ');
  const weekly=window.CaseirinhoHoursBanner?.weeklyText?.(l);
  const hoursInfo=weekly?'<p><b>🕐 Dias e horários de atendimento</b></p><div class="caseirinho-hours-about">'+weekly+'</div>':l.horarioFuncionamento?'<p><b>🕐 Funcionamento</b><br>'+esc(l.horarioFuncionamento)+'</p>':'';
  openSimple('Sobre a loja',`<h3>${esc(l.nome||STORE||'Loja')}</h3><p>${esc(l.apresentacao||l.subtitulo||'Conheça nossos produtos e faça seu pedido online.')}</p>${addr?`<p><b>📍 Endereço</b><br>${esc(addr)}</p>`:''}${hoursInfo}${l.whatsapp?`<p><b>📱 WhatsApp</b><br>${esc(l.whatsapp)}</p>`:''}`);
}
function showPrivacy(){
  const l=catalog.loja?.lgpd||{};
  openSimple('Política de Privacidade / LGPD',`<p><b>Controlador:</b> ${esc(l.controlador||catalog.loja?.nome||STORE||'Loja')}</p><p>${esc(l.politica||'Os dados informados são utilizados para atendimento, cadastro, processamento do pedido, entrega e contato relacionados à compra.')}</p><p><b>Retenção:</b> ${esc(l.retencao||'Os dados são mantidos pelo período necessário às finalidades informadas e às obrigações legais aplicáveis.')}</p>`);
}
function whatsapp(message=''){
  const n=S(catalog.loja?.whatsapp).replace(/\D/g,'');
  if(!n)return toast('WhatsApp da loja não informado.');
  const base='https://wa.me/'+(n.startsWith('55')?n:'55'+n);
  const url=message?base+'?text='+encodeURIComponent(message):base;
  window.open(url,'_blank','noopener');
}
function promoWhatsapp(){
  whatsapp('Olá! 🎉 Quero encomendar salgados fritos do Caseirinho para uma festa. Gostaria de conhecer as opções, valores e condições para quantidades maiores. Pode me ajudar?');
}

function wire(){
  E('search').oninput=()=>{
    renderProducts();
    renderSearchSuggestions();
    if(!S(E('search').value).trim())requestAnimationFrame(syncActiveCategoryFromScroll);
  };
  E('search').onfocus=renderSearchSuggestions;
  E('search').onkeydown=e=>{
    if(e.key==='Enter'&&S(E('search').value).trim()){
      e.preventDefault();
      hideSearchResults();
      E('catalogSection')?.scrollIntoView({behavior:'smooth',block:'start'});
    }else if(e.key==='Escape'){
      hideSearchResults();
    }
  };
  if(E('clearFilter'))E('clearFilter').onclick=()=>{E('search').value='';hideSearchResults();renderCategories();renderProducts()};
  E('homeBtn').onclick=E('navMenu').onclick=E('shopBtn').onclick=()=>E('catalogSection').scrollIntoView({behavior:'smooth'});
  E('cartTop').onclick=E('navCart').onclick=()=>openOverlay(E('cartDrawer'));
  E('cartClose').onclick=()=>closeOverlay(E('cartDrawer'));
  E('productClose').onclick=()=>closeOverlay(E('productOverlay'));
  E('simpleClose').onclick=()=>closeOverlay(E('simpleOverlay'));
  E('productOverlay').onclick=e=>{if(e.target===E('productOverlay'))closeOverlay(E('productOverlay'))};
  E('simpleOverlay').onclick=e=>{if(e.target===E('simpleOverlay'))closeOverlay(E('simpleOverlay'))};
  E('cartDrawer').onclick=e=>{if(e.target===E('cartDrawer'))closeOverlay(E('cartDrawer'))};
  E('modalAdd').onclick=()=>void addSelectedProductWithSauce();
  E('mode').onchange=modeChanged;
  E('cPhone').oninput=()=>{E('cPhone').value=formatPhone(E('cPhone').value);renderCart();renderSeasonalCheckout();};
  let cepTimer;
  E('cep').oninput=()=>{
    const d=S(E('cep').value).replace(/\D/g,'').slice(0,8);
    E('cep').value=d.replace(/^(\d{5})(\d{0,3})$/,'$1-$2').replace(/-$/,'');
    cepResolved=false;clearTimeout(cepTimer);if(d.length===8)cepTimer=setTimeout(lookupCep,250);
  };
  E('number').oninput=renderCart;
  E('date').onchange=()=>{if(!allowedDate(E('date').value,E('mode').value)){toast('Escolha um dos dias disponíveis.');updateDateMin()}else syncPickupSlots(modeChangedValue())};
  E('checkout').onsubmit=submitOrder;
  E('checkout').addEventListener('focusin',()=>{if(!cart.length)return;const visit=window.CaseirinhoStoreAnalytics127?.visit();if(!visit)return;const key='caseirinho_checkout_started_'+visit;if(sessionStorage.getItem(key))return;sessionStorage.setItem(key,'1');window.CaseirinhoStoreAnalytics127?.send('CHECKOUT_STARTED');});
  E('navOrders').onclick=showOrders;E('navStore').onclick=showStore;E('navReviews').onclick=showReviews;
  E('navWhats').onclick=()=>whatsapp();
  E('whatsHero').onclick=promoWhatsapp;
  E('privacyBtn').onclick=showPrivacy;
  document.addEventListener('click',e=>{if(E('searchBox')&&!E('searchBox').contains(e.target))hideSearchResults()});
  document.addEventListener('keydown',e=>{if(e.key==='Escape'){hideSearchResults();closeOverlay(E('productOverlay'));closeOverlay(E('simpleOverlay'));closeOverlay(E('cartDrawer'))}});
  window.addEventListener('scroll',scheduleCategorySpy,{passive:true});
  window.addEventListener('resize',scheduleCategorySpy,{passive:true});
}

function installPwa(){
  if('serviceWorker'in navigator&&location.protocol==='https:'){
    window.addEventListener('load',()=>navigator.serviceWorker.register('./service-worker.js',{updateViaCache:'none'}).catch(console.warn));
  }
}
let lastCatalogMarker='';
async function checkCatalogVersion(){
  try{
    const v=await api('/api/v1/public/store/'+encodeURIComponent(STORE)+'/catalog/version');
    const marker=S(v.version)+'|'+S(v.publishedAt);
    if(!lastCatalogMarker){
      const known=Date.parse(S(catalog?.publicadoEm));
      const server=Date.parse(S(v.publishedAt));
      // Somente considere a versão sincronizada se o catálogo já carregado
      // corresponder à data anunciada pela API de versão.
      if(A(catalog.produtos).length&&Number.isFinite(known)&&known===server){
        lastCatalogMarker=marker;
        return;
      }
    }
    if(marker!==lastCatalogMarker){
      // Não confirme versão nova enquanto outra busca ainda está em andamento.
      // Assim o próximo ciclo tentará novamente se houver concorrência ou falha.
      if(catalogBusy)return;
      const loaded=await loadCatalog(true);
      if(loaded===true)lastCatalogMarker=marker;
    }
  }catch(_){}
}

let previousSaleWindowDay=saleLocalDate();
function refreshSaleWindowBoundary(){const today=saleLocalDate();if(today===previousSaleWindowDay)return;previousSaleWindowDay=today;if(!A(catalog.produtos).some(p=>saleWindow(p)))return;renderCategories();renderProducts();renderFeatured();renderCart();}
let previousBlackFridayActive=null;
function refreshBlackFridayBoundary(){
 const products=A(catalog.produtos).filter(p=>S(p?.promocao?.tipo||p?.ecommerce?.promocao?.tipo).toUpperCase()==='BLACK_FRIDAY');
 if(!products.length){previousBlackFridayActive=null;return;}
 const signature=products.filter(p=>!!blackFridayDetails(p)).map(p=>S(p.id)).sort().join('|');
 if(previousBlackFridayActive===null){previousBlackFridayActive=signature;return;}
 if(previousBlackFridayActive===signature)return;
 previousBlackFridayActive=signature;
 // Start/end automatically updates badges, sale prices, cart, and open product modal.
 renderProducts();renderFeatured();renderCart();
 if(selectedProduct){
  const p=A(catalog.produtos).find(x=>S(x.id)===S(selectedProduct.id));
  if(p){
   const bf=blackFridayDetails(p);
   E('modalPrice').innerHTML=(bf?'<span class="bf-modal-badge">BLACK FRIDAY</span><span class="bf-modal-validity">🔴 Válido de '+esc(bf.from)+' até '+esc(bf.until)+'</span>':'')+productPriceHtml(p);
  }
 }
}
function start(){
  wire();bindSeasonal();
  E('retryCatalog')?.addEventListener('click',()=>loadCatalog(false));
  watchPackPriceRows();
  renderCart();
  // Encomendas não dependem da consulta do cardápio geral; carregar já na abertura.
  loadSeasonalCampaigns().catch(err=>console.warn('[Caseirinho] Encomendas:',err));
  loadCatalog().then(()=>{
    // O marcador passa a incluir a versão retornada pela API; evite usar só a data.
    checkCatalogVersion();
    refreshBlackFridayBoundary();
    // Se a consulta sazonal falhou enquanto carregávamos o catálogo, tentar novamente.
    if(!seasonalCampaigns.length&&!seasonalLoadBusy)loadSeasonalCampaigns().catch(console.warn);
    loadMercadoPagoConfig().catch(console.warn);
  });
  installPwa();

  // Heartbeats leves: catálogo por versão e pedidos do próprio aparelho por token público.
  setInterval(()=>{if(!document.hidden)checkCatalogVersion()},30000);
  setInterval(()=>{if(!document.hidden){refreshBlackFridayBoundary();refreshSaleWindowBoundary();}},15000);
  setInterval(()=>{if(!document.hidden)pollCustomerOrders()},30000);
  setTimeout(()=>pollCustomerOrders(),1200);
  if(new URLSearchParams(location.search).get('mp')==='retorno'){
    setTimeout(()=>showOrders().catch(console.warn),1800);
  }
  const recoverSeasonal=()=>{
    if(STORE!=='caseirinho'||seasonalLoadBusy)return;
    if(seasonalFallback||!seasonalCampaigns.length){
      if(seasonalRetryTimer){clearTimeout(seasonalRetryTimer);seasonalRetryTimer=null}
      loadSeasonalCampaigns();
    }
  };
  window.addEventListener('focus',()=>{if(!catalogConnected)loadCatalog(true);checkCatalogVersion();recoverSeasonal();pollCustomerOrders()});
  window.addEventListener('online',()=>{if(!catalogConnected)loadCatalog(true);checkCatalogVersion();recoverSeasonal();pollCustomerOrders()});
  document.addEventListener('visibilitychange',()=>{if(!document.hidden){if(!catalogConnected)loadCatalog(true);checkCatalogVersion();recoverSeasonal();pollCustomerOrders()}});
}
window.CaseirinhoSeasonalBridge={
 visibleCampaign:()=>seasonalCampaign(seasonalSelected)||seasonalCampaigns[0]||null,
  S,N,A,esc,money,roundMoney,cartCatalogProducts,promoApi,selectedSeasonalCampaign,seasonalCampaign,
 E,quickAdd,modeChanged,renderSeasonalCheckout,toast,
 hasSeasonalOrder:()=>STORE==='caseirinho'&&!!selectedSeasonalCampaign()&&seasonalCartParts().seasonal.length>0,
 hasSeparateRegular:()=>mixedOrderMode==='SEPARADOS'&&seasonalCartParts().regular.length>0,
 getCart:()=>cart,getSelectedCampaignId:()=>seasonalSelected,getActiveCampaignId:()=>seasonalCampaignId,
 setActiveCampaignId:id=>{seasonalCampaignId=id;writeJson(SEASON_KEY,{campaignId:id});},
 renderCampaigns:()=>renderSeasonalCampaigns(),
 refreshCampaigns:()=>loadSeasonalCampaigns(),
 campaignSummary:()=>({count:seasonalCampaigns.length,
   products:seasonalCampaigns.reduce((total,c)=>total+A(c.products).length,0),
   loading:seasonalLoadBusy,fallback:seasonalFallback})
};
window.CaseirinhoCustomerHistory={recover:recoverOrdersForm,sync:async()=>{await ensureHistorySession();return syncCustomerHistory()}};
if(document.readyState==='complete')start();else document.addEventListener('DOMContentLoaded',start,{once:true});

})();

