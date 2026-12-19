(function(root){'use strict';
// Exibição consistente dos valores do pedido sem alterar os dados financeiros gravados.

function amount(v){if(v===null||v===undefined||v==='')return null;const n=Number(v);return Number.isFinite(n)?n:null}
function pick(...vs){for(const v of vs){const n=amount(v);if(n!==null)return n}return null}
function round(v){return Math.round((Number(v)+Number.EPSILON)*100)/100}
function money(n){return Number(n).toLocaleString('pt-BR',{style:'currency',currency:'BRL'})}
function order(input={}){return {...(input.payload||{}),...input}}
function itemsFor(o){return [...(Array.isArray(o.itens)?o.itens:[]),...(Array.isArray(o.adicionaisEcommerce)?o.adicionaisEcommerce:[])]}
function itemPaid(i){
  const q=pick(i.quantidade,i.qtd,1);
  return round(Math.max(0,pick(i.total,amount(i.precoUnitario)!==null?q*Number(i.precoUnitario):null,amount(i.preco_unitario)!==null?q*Number(i.preco_unitario):null,amount(i.preco)!==null?q*Number(i.preco):null,0)));
}
function itemSavings(i){
  const q=pick(i.quantidade,i.qtd,1),paid=itemPaid(i);
  const original=pick(i.totalOriginal,amount(i.precoUnitarioOriginal)!==null?q*Number(i.precoUnitarioOriginal):null);
  return round(Math.max(0,pick(i.economia,original!==null?original-paid:null,0)));
}
function promoLabel(i){
  const label=String(i.promocaoAplicada||i.promotionLabel||'').trim();
  const name=label.split(' · ')[0].trim();
  return name||'Promoção de produtos';
}
function promotions(o){
  const fromSaved=Array.isArray(o.promocoesAplicadas)?o.promocoesAplicadas:[];
  const saved=fromSaved.filter(x=>pick(x.economia,x.desconto)!==null&&pick(x.economia,x.desconto)>0)
    .map(x=>({label:String(x.nome||x.label||'Promoção de produtos').trim(),amount:round(pick(x.economia,x.desconto,0))}));
  if(saved.length)return saved;
  const grouped=new Map();
  for(const i of itemsFor(o)){
    const savings=itemSavings(i);
    if(savings<=0)continue;
    const label=promoLabel(i),key=String(i.promocaoGrupoId||i.promotionGroupId||label);
    const prev=grouped.get(key)||{label,amount:0};
    prev.amount=round(prev.amount+savings);
    grouped.set(key,prev);
  }
  if(grouped.size)return [...grouped.values()];
  const explicit=pick(o.descontoPromocional,o.valores?.descontoPromocional,0);
  return explicit>0?[{label:'Promoções dos produtos',amount:round(explicit)}]:[];
}
function breakdown(input={}){
  const o=order(input),v=o.valores||{},items=itemsFor(o),promo=promotions(o);
  const freight=round(Math.max(0,pick(o.valorFrete,typeof o.frete==='number'?o.frete:null,v.taxa_entrega,0)));
  const knownTotal=pick(o.total,o.valorTotal,v.total);
  const paidItems=items.length?round(items.reduce((sum,i)=>sum+itemPaid(i),0)):null;
  const savedPromo=round(promo.reduce((sum,p)=>sum+p.amount,0));
  const coupon=pick(o.descontoCupom,o.cupom?.desconto,o.comercial?.coupon?.discount,v.descontoCupom,0);
  const cashback=pick(o.cashbackDiscount,o.cashback?.used,v.cashbackDiscount,0);
  const gross=round(Math.max(0,pick(
    o.subtotalOriginal,v.subtotalOriginal,
    paidItems!==null?paidItems+savedPromo:null,
    amount(o.subtotal)!==null?Number(o.subtotal)+savedPromo+coupon+cashback:null,
    amount(v.subtotal)!==null?Number(v.subtotal)+savedPromo+coupon+cashback:null,
    knownTotal!==null?knownTotal-freight+savedPromo+coupon+cashback:0
  )));
  const total=round(Math.max(0,knownTotal??gross-savedPromo-coupon-cashback+freight));
  const discounts=round(Math.max(0,gross+freight-total));
  let remaining=discounts;
  const promoLines=[];
  for(const p of promo){
    const discount=round(Math.min(remaining,Math.max(0,p.amount)));
    if(discount>0){promoLines.push({label:p.label,amount:discount});remaining=round(Math.max(0,remaining-discount))}
  }
  const savings=round(promoLines.reduce((sum,p)=>sum+p.amount,0));
  const adjustment=round(Math.max(0,total-gross-freight));
  const pending=String(o.freteStatus||'').toUpperCase()==='COTACAO_PENDENTE';
  return {products:gross,freight,discounts,promoDiscount:savings,promoLines,otherDiscounts:remaining,
    adjustment,total,pending,pickup:String(o.modalidade||'').toUpperCase()==='RETIRADA'};
}
function lines(o){
  const b=breakdown(o),out=[['Produtos',money(b.products)]];
  for(const p of b.promoLines)out.push(['Desconto - '+p.label,'- '+money(p.amount)]);
  if(b.otherDiscounts>0){
    const raw=order(o);
    const couponCode=String(raw.cupom?.codigo||raw.comercial?.coupon?.code||'').trim().toUpperCase();
    const couponValue=pick(raw.descontoCupom,raw.cupom?.desconto,raw.comercial?.coupon?.discount,0);
    // Exibe o código quando o desconto se reconcilia com o total do pedido.
    const couponMatches=couponCode&&couponValue>0&&Math.abs(b.otherDiscounts-couponValue)<0.015;
    const label=couponMatches?'Cupom '+couponCode:(b.promoDiscount>0?'Outros descontos / cashback':'Descontos / cashback');
    out.push([label,'- '+money(b.otherDiscounts)]);
  }
  out.push(['Frete',b.pending?'A calcular':money(b.freight)+(b.pickup?' (retirada)':'')]);
  if(b.adjustment>0)out.push(['Ajustes do pedido',money(b.adjustment)]);
  out.push([b.pending?'Total atual (frete a calcular)':'Total do pedido',money(b.total)]);
  return out;
}
function celebration(o){
  const b=breakdown(o);
  return b.promoDiscount>0?'🎉 Parabéns! Você economizou '+money(b.promoDiscount)+' com as promoções do Caseirinho!':'';
}
function text(o,separator='\n'){return lines(o).map(([label,value])=>label+': '+value).join(separator)}

root.JohnOrderAmounts={breakdown,lines,text,celebration,promotions};
})(typeof window!=='undefined'?window:globalThis);

/* Uma única fonte para o total do carrinho; promoções de pack já estão no subtotal. */
(function(root){'use strict';
const cents=v=>Math.round((Number(v)||0)*100);
const money=v=>(Number(v)||0).toLocaleString('pt-BR',{style:'currency',currency:'BRL'});
function parse(v){const s=String(v??'').replace(/\s/g,'').replace(/R\$/gi,'').replace(/\./g,'').replace(',','.').replace(/[^0-9.-]/g,'');return Number(s)||0}
function calculate({products=0,addon=0,discounts=0,freight=0,pending=false,delivery=false}={}){
 const p=Math.max(0,cents(products)),a=Math.max(0,cents(addon)),d=Math.min(p,Math.max(0,cents(discounts))),f=delivery&&!pending?Math.max(0,cents(freight)):0;
 const net=Math.max(0,p-d)+a;
 return {products:p/100,addon:a/100,discounts:d/100,delivery,pending:delivery&&pending,freight:f/100,productsAfter:net/100,total:(net+f)/100};
}
function state(doc=root.document){
 const e=id=>doc?.getElementById(id);
 const products=parse(e('subtotal')?.textContent);
 const addon=root.CaseirinhoParmesaoUpsell936?.amount?.()||0;
 const shippingText=String(e('shipping')?.textContent||'').trim();
 const delivery=String(e('mode')?.value||'').toUpperCase()==='ENTREGA';
 const pending=delivery&&(/cot|confirm|calcul|pend/i.test(shippingText)||!/[0-9]/.test(shippingText));
 const rows=Array.from(doc?.querySelector('.totals')?.children||[]);
 const discounts=rows.reduce((sum,row)=>{
   if(row.hidden||['packDiscountLine','originalProductsLine','parmesaoTotalRow'].includes(row.id)||row.dataset?.discountIncluded==='true'||row.classList?.contains('grand'))return sum;
   const raw=String(row.querySelector?.('b')?.textContent||'').trim();
   if(!['coupon958DiscountRow','cashback960DiscountRow'].includes(row.id)&&!/^\s*[-−]/.test(raw))return sum;
   return sum+Math.abs(parse(raw.replace('−','-')));
 },0);
 return {...calculate({products,addon,discounts,freight:parse(shippingText),pending,delivery}),shippingText};
}
function refresh(doc=root.document){
 const result=state(doc),grand=doc?.getElementById('grandTotal');
 const value=result.pending?money(result.productsAfter)+' + frete':money(result.total);
 if(grand&&grand.textContent!==value)grand.textContent=value;
 return result;
}
root.CaseirinhoCheckoutTotals={calculate,state,refresh};
})(typeof window!=='undefined'?window:globalThis);
