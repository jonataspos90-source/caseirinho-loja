/* Caseirinho 9.10.84 | recibo pós-compra em modal, com cobrança mista discriminada. */
(()=>{
'use strict';
if(window.__CASEIRINHO_MIXED_RECEIPT_91084__)return;
window.__CASEIRINHO_MIXED_RECEIPT_91084__=true;
const $=id=>document.getElementById(id);
const S=v=>String(v??''),N=v=>Number(v),F=v=>v!==null&&v!==undefined&&v!==''&&Number.isFinite(N(v)),brl=v=>F(v)?N(v).toLocaleString('pt-BR',{style:'currency',currency:'BRL'}):'A confirmar';
const esc=v=>S(v).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;','\'':'&#39;'}[c]));
const METHOD=value=>S(value).normalize('NFD').replace(/[\u0300-\u036f]/g,'').toUpperCase();
const isPix=v=>METHOD(v).includes('PIX'),isCard=v=>/CARTAO|CREDITO|DEBITO/.test(METHOD(v));
const CPF='69195483000123',CNPJ='69.195.483/0001-23';
let keyListener=null;
function safeCode(o){return S(o?.codigo||o?.code||o?.id||'').trim()}
function firstAvailable(...values){return values.find(v=>v!==undefined&&v!==null&&v!=='')??null}
function phoneLink(codes,seasonal){
  try{return window.CaseirinhoPaymentProof91083?.whatsUrl?.(codes,seasonal)||''}catch(_){return''}
}
function whatsappButton(codes,seasonal,label){
  const a=document.createElement('a');
  a.className='caseirinho-receipt-whats';
  a.href=phoneLink(codes,seasonal)||'#';
  a.target='_blank';a.rel='noopener noreferrer';
  a.textContent=label||'📲 Enviar comprovante pelo WhatsApp';
  a.addEventListener('click',event=>{
    const live=phoneLink(codes,seasonal);
    if(!live){event.preventDefault();alert('WhatsApp da loja ainda não configurado. Entre em contato pelo botão WhatsApp do cardápio.');}
    else a.href=live;
  });
  return a;
}
async function copyPix(){
 try{await navigator.clipboard.writeText(CPF)}catch(_){
  const inp=document.createElement('textarea');inp.value=CPF;inp.style.cssText='position:fixed;opacity:0';document.body.appendChild(inp);inp.select();
  try{document.execCommand('copy')}catch(_){}inp.remove();
 }
 const out=$('caseirinhoReceiptCopyStatus');
 if(out)out.textContent='✅ CNPJ copiado: '+CNPJ;
}
function copyBlock(order=null){
 const row=document.createElement('div');row.className='caseirinho-receipt-pix';
 const text=document.createElement('div');
 const small=document.createElement('span');small.textContent='💠 Chave PIX · CNPJ Caseirinho';
 const value=document.createElement('strong');value.textContent=CNPJ;
 text.append(small,value);
 const btn=document.createElement('button');btn.type='button';btn.textContent=order?.encomendaSazonal?'📋 Gerar Pix com valor':'📋 Copiar';
 const info=document.createElement('small');info.id='caseirinhoReceiptCopyStatus';info.setAttribute('role','status');
 row.append(text,btn,info);
 if(order?.encomendaSazonal){
  const minimum=N(order.encomendaSazonal.depositDue),total=N(order.total);
  small.textContent='💠 Pix Ton · escolha quanto pagar';
  value.textContent='Sinal mínimo '+brl(minimum);
  const choose=document.createElement('div');choose.style.cssText='grid-column:1/-1;display:grid;gap:8px';
  choose.innerHTML='<label>Valor a pagar agora (R$)<input type="number" inputmode="decimal" step="0.01" min="'+minimum.toFixed(2)+'" max="'+total.toFixed(2)+'" value="'+minimum.toFixed(2)+'" style="width:100%;font-size:18px"></label><div style="display:flex;gap:8px;flex-wrap:wrap"><button type="button" data-min>50% · '+brl(minimum)+'</button><button type="button" data-full>100% · '+brl(total)+'</button></div><small data-balance>Saldo previsto: '+brl(total-minimum)+'</small>';
  row.insertBefore(choose,btn);const input=choose.querySelector('input');
  const refresh=()=>{row.querySelector('textarea')?.remove();row.querySelector('[data-copy-generated]')?.remove();info.textContent='';value.textContent='Sinal mínimo '+brl(minimum);choose.querySelector('[data-balance]').textContent=input.checkValidity()&&input.value!==''?'Saldo previsto: '+brl(Math.round((total-input.valueAsNumber)*100)/100):'Informe um valor entre '+brl(minimum)+' e '+brl(total);};
  input.oninput=refresh;choose.querySelector('[data-min]').onclick=()=>{input.value=minimum.toFixed(2);refresh()};choose.querySelector('[data-full]').onclick=()=>{input.value=total.toFixed(2);refresh()};
  btn.textContent='Gerar Pix Copia e Cola';
  btn.addEventListener('click',async()=>{
   if(!input.checkValidity()||input.value===''){info.textContent='Informe um valor válido.';return;}
   const amount=input.valueAsNumber;
   if(!Number.isFinite(amount)||amount<minimum||amount>total){info.textContent='Valor fora do limite permitido.';return;}
   input.disabled=true;choose.querySelectorAll('button').forEach(b=>b.disabled=true);
   btn.disabled=true;info.textContent='Consultando cobrança do pedido...';
   try{
    const cfg=window.CASEIRINHO_CONFIG||{},api=S(cfg.apiUrl).replace(/\/+$/,'');
    if(!api||!order.id||!order.publicToken)throw Error('Abra Meus pedidos para gerar o Pix deste pedido.');
    const resp=await fetch(api+'/api/v1/public/store/caseirinho/orders/'+encodeURIComponent(order.id)+'/pix',{method:'POST',cache:'no-store',headers:{'Content-Type':'application/json'},body:JSON.stringify({token:order.publicToken,amount})});
    const result=await resp.json();if(!resp.ok)throw Error(result.error||'Não foi possível gerar o Pix.');
    const pix=result.pix;if(!pix||!S(pix.copiaECola).startsWith('000201')||!F(pix.valor)||Math.round(N(pix.valor)*100)!==Math.round(amount*100))throw Error('Código ou valor divergente. Não pague.');
    let field=row.querySelector('textarea');if(!field){field=document.createElement('textarea');field.readOnly=true;field.rows=3;field.setAttribute('aria-label','Código Pix copia e cola');field.style.cssText='width:100%;grid-column:1/-1;box-sizing:border-box';row.appendChild(field)}field.value=pix.copiaECola;
    value.textContent=brl(pix.valor);
    let copy=row.querySelector('[data-copy-generated]');if(!copy){copy=document.createElement('button');copy.type='button';copy.dataset.copyGenerated='1';copy.textContent='Copiar código Pix';row.appendChild(copy);}
    copy.onclick=async()=>{field.focus();field.select();field.setSelectionRange(0,field.value.length);let ok=false;try{ok=document.execCommand('copy')===true}catch(_){}if(!ok){try{await navigator.clipboard.writeText(field.value);ok=true}catch(_){}}info.textContent=ok?'✅ Pix de '+brl(pix.valor)+' copiado.':'Toque e segure o código e escolha Copiar.';};
    info.textContent='Código de '+brl(pix.valor)+' gerado. Toque em Copiar código Pix. Confirmação manual.';
   }catch(err){info.textContent=err.message+' Consulte também Meus pedidos.';}
   finally{btn.disabled=false;input.disabled=false;choose.querySelectorAll('button').forEach(b=>b.disabled=false);}
  });
 }else btn.addEventListener('click',copyPix);
 return row;
}
function closeModal(){
 const modal=$('caseirinhoReceiptModal');
 if(modal)modal.remove();
 if(keyListener){document.removeEventListener('keydown',keyListener);keyListener=null;}
 document.body.style.overflow='';
}
function dismissCart(){
 const cart=$('cartDrawer');
 if(cart){cart.classList.remove('open');cart.setAttribute('aria-hidden','true');}
 document.body.style.overflow='';
}
function modal(title,heading){
 closeModal();dismissCart();
 const outer=document.createElement('div');outer.id='caseirinhoReceiptModal';outer.className='caseirinho-receipt-backdrop';
 const shell=document.createElement('section');shell.className='caseirinho-receipt-dialog';
 shell.setAttribute('role','dialog');shell.setAttribute('aria-modal','true');shell.setAttribute('aria-labelledby','caseirinhoReceiptTitle');
 const header=document.createElement('header');header.className='caseirinho-receipt-header';
 const titles=document.createElement('div');const eyebrow=document.createElement('small');
 eyebrow.textContent='✅ PEDIDO RECEBIDO • CASEIRINHO';
 const h=document.createElement('h2');h.id='caseirinhoReceiptTitle';h.textContent=title;
 titles.append(eyebrow,h);
 const close=document.createElement('button');close.type='button';close.className='caseirinho-receipt-close';
 close.setAttribute('aria-label','Fechar confirmação');close.textContent='✕';close.onclick=closeModal;
 header.append(titles,close);
 const body=document.createElement('div');body.className='caseirinho-receipt-body';
 if(heading){const p=document.createElement('p');p.className='caseirinho-receipt-lead';p.textContent=heading;body.appendChild(p);}
 const actions=document.createElement('div');actions.className='caseirinho-receipt-footer';
 shell.append(header,body,actions);outer.appendChild(shell);document.body.appendChild(outer);
 document.body.style.overflow='hidden';
 keyListener=e=>{if(e.key==='Escape')closeModal();};
 document.addEventListener('keydown',keyListener);
 close.focus();
 return{outer,shell,body,actions};
}
function navigationButtons(actions,onOrders){
 const orders=document.createElement('button');
 orders.type='button';orders.className='caseirinho-receipt-orders';orders.textContent='📦 Acompanhar meus pedidos';
 orders.onclick=()=>{closeModal();if(typeof onOrders==='function')onOrders();};
 const back=document.createElement('button');back.type='button';back.className='caseirinho-receipt-back';
 back.textContent='Voltar ao cardápio';back.onclick=closeModal;
 actions.append(orders,back);
}
function pairLine(label,value,description,kind=''){
 const row=document.createElement('div');row.className='caseirinho-receipt-row'+(kind?' '+kind:'');
 const main=document.createElement('div');main.className='caseirinho-receipt-row-copy';
 const title=document.createElement('b');title.textContent=label;main.appendChild(title);
 if(description){const small=document.createElement('small');small.textContent=description;main.appendChild(small);}
 const amount=document.createElement('strong');amount.textContent=value;row.append(main,amount);
 return row;
}
function section(title,code){
 const el=document.createElement('article');el.className='caseirinho-receipt-section';
 const head=document.createElement('h3');head.textContent=title+(code?' · nº '+code:'');
 el.appendChild(head);return el;
}
function commonPaymentNote(method){
 if(isCard(method))return'Pagamento por cartão em etapa separada, quando o link seguro estiver disponível. Não transfira este valor por PIX.';
 if(isPix(method))return'PIX próprio do pedido comum, somente após conferir a cobrança liberada em Meus pedidos. Pague separadamente.';
 if(/DINHEIRO|ESPECIE/.test(METHOD(method)))return'Pagamento em dinheiro conforme a modalidade combinada com o Caseirinho.';
 return'Pagamento separado da encomenda, conforme a modalidade escolhida.';
}
function cashbackReceipt(order){const box=document.createElement('p');box.className='caseirinho-receipt-note';const credited=Number(order?.cashbackGerado??0),estimated=Number(order?.cashbackPrevisto??order?.cashback?.generatedEstimate??0);box.textContent=credited>0?'Cashback gerado: '+brl(credited)+'. Consulte Meu cashback e use o saldo em uma próxima compra.':estimated>0?'Cashback previsto: '+brl(estimated)+'. O crédito elegível será liberado após a entrega ou retirada confirmada pelo ERP. Use em uma próxima compra pelo Meu cashback.':'O cashback elegível será confirmado pelo ERP após a entrega ou retirada. Consulte Meu cashback para usar seu saldo em uma próxima compra.';return box}
function showMixed({season,regular,regularPaymentLabel='',onOrders}={}){
 if(!season||!regular)return false;
 const sc=safeCode(season),rc=safeCode(regular);
 const st=season.encomendaSazonal||{};
 const deposit=firstAvailable(st.depositDue,st.sinalDevido,st.sinal);
 const balance=firstAvailable(st.balanceDue,st.saldoDevido,st.saldo);
 const method=firstAvailable(regular.formaPagamento,regularPaymentLabel,'A definir');
 const publicMethod=S(regularPaymentLabel||method);
 const {body,actions}=modal('Seus dois pedidos foram registrados!','São dois pagamentos independentes. Confira os valores e quando pagar cada um.');
 const seasonal=section('🍲 1. Encomenda',sc);
 seasonal.appendChild(pairLine('Valor total da encomenda',brl(season.total),'Valor confirmado pelo servidor'));
 if(st.depositRequired!==false&&st.depositStatus!=='NOT_REQUIRED')seasonal.appendChild(pairLine('💚 SINAL VIA PIX',brl(deposit),'Este é o valor do PIX para iniciar a produção após confirmação','due'));
 seasonal.appendChild(pairLine(st.depositRequired===false||st.depositStatus==='NOT_REQUIRED'?'📦 Pagamento integral na entrega/retirada':'📦 Restante na entrega/retirada',brl(balance),'Pagamento conforme a campanha','later'));
 const luck=luckyCard(season);if(luck)body.appendChild(luck);
 body.appendChild(seasonal);
 const normal=section('🛒 2. Pedido comum',rc);
 normal.appendChild(pairLine('Valor do pedido comum',brl(regular.total),'Forma de pagamento: '+publicMethod,'due-regular'));
 const note=document.createElement('p');note.className='caseirinho-receipt-note';note.textContent=commonPaymentNote(method);normal.appendChild(note);
 body.appendChild(normal);body.appendChild(cashbackReceipt(regular));
 if(F(season.total)&&F(regular.total)){
  const total=document.createElement('p');total.className='caseirinho-receipt-grand';
  total.innerHTML='<span>Total dos dois pedidos (não é um único pagamento)</span><b>'+brl(N(season.total)+N(regular.total))+'</b>';
  body.appendChild(total);
 }
 const pending=document.createElement('p');pending.className='caseirinho-receipt-note';pending.textContent='Pedido recebido — aguardando análise da loja. O pagamento de cada pedido será liberado em Meus pedidos após o aceite.';body.appendChild(pending);
 navigationButtons(actions,onOrders);
 return true;
}
function luckyCard(order){
 const n=order?.encomendaSazonal?.numeroSorte;if(!Number.isInteger(n)||n<1||n>100)return null;
 const div=document.createElement('div');div.style.cssText='background:linear-gradient(135deg,#075b46,#0a9872);color:white;border:2px solid #e6b94e;border-radius:17px;text-align:center;padding:15px;margin:8px 0 14px';
 const caption=document.createElement('div');caption.textContent='🍀 Seu número da sorte é';caption.style.cssText='font-size:15px;font-weight:750';
 const value=document.createElement('strong');value.textContent=String(n).padStart(2,'0');value.style.cssText='display:block;color:#ffdf80;font-size:47px;line-height:1.3';
 const note=document.createElement('small');note.textContent='Guarde seu número! Ele também está em Meus pedidos.';div.append(caption,value,note);return div;
}
function showSingle({order,receiptNode,onOrders,publicPaymentLabel=''}={}){
 if(!order)return false;
 const code=safeCode(order),seasonal=!!order.encomendaSazonal,payment=order.formaPagamento;
 const onlinePix=isPix(payment)&&/MERCADO.?PAGO/.test(METHOD(payment));
 const {body,actions}=modal('Pedido '+(code?'nº '+code+' ':'')+'recebido!','Seu carrinho foi concluído. Acompanhe aqui os próximos passos para pagamento e produção.');
 const intro=section(seasonal?'🍲 Sua encomenda':'🛒 Seu pedido',code);
 intro.appendChild(pairLine('Total do pedido',brl(order.total),'Forma de pagamento: '+S(publicPaymentLabel||payment||'A definir')));
 if(seasonal&&(order.encomendaSazonal.depositRequired===false||order.encomendaSazonal.depositStatus==='NOT_REQUIRED')){
  intro.appendChild(pairLine('📦 Pagamento na entrega/retirada',brl(order.encomendaSazonal.balanceDue),'Nenhuma cobrança antecipada','later'));
 }else if(seasonal){
  intro.appendChild(pairLine('💚 Sinal mínimo via Pix (50%)',brl(order.encomendaSazonal.depositDue),'A produção começa após confirmação','due'));
  intro.appendChild(pairLine('📦 Saldo na entrega/retirada',brl(order.encomendaSazonal.balanceDue),'Saldo previsto se pagar somente o mínimo','later'));
 }else if(isCard(payment)){
  const p=document.createElement('p');p.className='caseirinho-receipt-note';p.textContent='Pague pelo ambiente seguro de cartão quando o link de pagamento estiver liberado. Não faça PIX para quitar uma compra em cartão.';intro.appendChild(p);
 }else if(isPix(payment)){
  const p=document.createElement('p');p.className='caseirinho-receipt-note';p.textContent=onlinePix?'Gere o código Pix Copia e Cola abaixo.':'No PIX de pedido comum, aguarde a liberação do QR Code em Meus pedidos antes de pagar.';intro.appendChild(p);
 }
 const luck=luckyCard(order);if(luck)body.appendChild(luck);
 body.appendChild(intro);body.appendChild(cashbackReceipt(order));
 if(receiptNode){
  const oldPay=receiptNode.querySelector('#mpPayNow');
  if(oldPay){oldPay.classList.add('caseirinho-receipt-mp');body.appendChild(oldPay);}
  const details=document.createElement('details');details.className='caseirinho-receipt-details';
  const summary=document.createElement('summary');summary.textContent='Ver detalhes e condições do pedido';
  receiptNode.querySelectorAll('[data-copy-season-pix], .caseirinho-proof-notice').forEach(el=>el.remove());details.append(summary,receiptNode);body.appendChild(details);
 }
 if(seasonal&&(order.encomendaSazonal.depositRequired===false||order.encomendaSazonal.depositStatus==='NOT_REQUIRED')){navigationButtons(actions,onOrders);return true;}
 if(isPix(payment)&&!onlinePix){const pending=document.createElement('p');pending.className='caseirinho-receipt-note';pending.textContent='Pedido recebido — aguardando análise da loja. O Pix e o envio do comprovante serão liberados em Meus pedidos após o aceite.';body.appendChild(pending);navigationButtons(actions,onOrders);return true;}
 if(onlinePix){
  const note=document.createElement('p');note.className='caseirinho-receipt-note';note.textContent='O Mercado Pago confirmará o recebimento automaticamente. Use apenas o código Copia e Cola vinculado a este pedido; não envie Pix para outra chave.';body.appendChild(note);navigationButtons(actions,onOrders);return true;
 }
 const proof=document.createElement('section');proof.className='caseirinho-receipt-proof';
 const title=document.createElement('h3');title.textContent='🔔 Envie seu comprovante após o pagamento';
 const text=document.createElement('p');text.textContent=seasonal?
  'Escolha o valor entre o sinal mínimo e o total, gere o Pix e anexe o comprovante no WhatsApp para conferência e início da produção.':
  'Após concluir o pagamento da modalidade escolhida, envie o comprovante no WhatsApp para conferência. Não significa pagamento aprovado.';
 proof.append(title,text);
 if(isPix(payment))proof.appendChild(copyBlock(seasonal?order:null));
 proof.appendChild(whatsappButton(code?[code]:[],seasonal,'📲 Enviar comprovante pelo WhatsApp'));
 body.appendChild(proof);
 navigationButtons(actions,onOrders);
 return true;
}
window.CaseirinhoReceiptModal91084={version:'9.10.84',showMixed,showSingle,close:closeModal,commonPaymentNote};
})();