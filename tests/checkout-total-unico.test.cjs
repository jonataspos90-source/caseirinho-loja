const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const code=fs.readFileSync('order-amounts.js','utf8');
function checkout(){
 let addon=0,writes=0,total='';
 const elems={subtotal:{textContent:'R$ 25,98'},shipping:{textContent:'R$ 0,00'},mode:{value:'RETIRADA'},grandTotal:{get textContent(){return total},set textContent(v){total=v;writes++}}};
 const rows=[];
 const document={getElementById:id=>elems[id],querySelector:selector=>selector==='.totals'?{children:rows}:null};
 const context={document,CaseirinhoParmesaoUpsell936:{amount:()=>addon}};
 vm.runInNewContext(code,context);
 return {api:context.CaseirinhoCheckoutTotals,elems,rows,setAddon:v=>addon=v,writes:()=>writes};
}
function row(id,value,hidden=false){return{id,hidden,dataset:{},classList:{contains:()=>false},querySelector:()=>({textContent:value})}}
test('dois itens R$ 25,98 + queijo R$ 4,00 = R$ 29,98 sem oscilação',()=>{
 const c=checkout();assert.equal(c.api.refresh().total,25.98);
 c.setAddon(4);c.rows.push(row('parmesaoTotalRow','+ R$ 4,00'));
 assert.equal(c.api.refresh().total,29.98);const n=c.writes();
 for(let i=0;i<100;i++)assert.equal(c.api.refresh().total,29.98);
 assert.equal(c.writes(),n);
 c.setAddon(0);assert.equal(c.api.refresh().total,25.98);
});
test('desconto de combo não é abatido novamente; cupom e cashback visíveis são abatidos uma vez',()=>{
 const c=checkout();c.setAddon(4);c.rows.push(row('packDiscountLine','- R$ 9,99'),row('originalProductsLine','R$ 35,97'),row('coupon958DiscountRow','- R$ 2,60'),row('cashback960DiscountRow','- R$ 3,51',true));
 assert.equal(c.api.refresh().total,27.38);
 c.rows[2].hidden=true;c.rows[3].hidden=false;
 assert.equal(c.api.refresh().total,26.47);
});
test('frete confirmado, pendente e retirada não duplicam valor',()=>{
 const c=checkout();c.setAddon(4);c.elems.mode.value='ENTREGA';c.elems.shipping.textContent='R$ 12,99';assert.equal(c.api.refresh().total,42.97);
 c.elems.shipping.textContent='A cotar';assert.equal(c.api.refresh().pending,true);assert.equal(c.api.refresh().total,29.98);assert.match(c.elems.grandTotal.textContent,/\+ frete/);
 c.elems.mode.value='RETIRADA';assert.equal(c.api.refresh().pending,false);assert.equal(c.api.refresh().total,29.98);
});
test('nenhum dos cinco módulos disputa o valor final com o calculador',()=>{
 for(const path of ['app.js','checkout-parmesao-v9-3-6.js','caseirinho-cashback-v9-6-0.js','caseirinho-coupon-assistant-v9-5-8.js','caseirinho-john-coupon-v9-5-9.js','delivery-moto-v9-5-4.js']){
 const source=fs.readFileSync(path,'utf8');assert.match(source,/CaseirinhoCheckoutTotals\.(refresh|state)/);assert.doesNotMatch(source,/(?:grandEl|grand|E\('grandTotal'\))\.textContent\s*=(?!=)/,path);
 }
});
