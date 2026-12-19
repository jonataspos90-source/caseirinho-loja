'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');

function harness(){
  const listeners={},requests=[],storage=new Map([['john_store_caseirinho_cashback_v1',JSON.stringify({phone:'11911111111',available:5.31})]]);
  const fields={cPhone:{value:'11911111111'},cName:{value:'A'},cCpf:{value:''}};
  const doc={getElementById:id=>fields[id]||null,querySelector:()=>null,readyState:'loading',addEventListener(){},createElement:()=>({style:{},innerHTML:''}),head:{appendChild(){} }};
  const window={CASEIRINHO_CONFIG:{apiUrl:'https://test.invalid',storeSlug:'caseirinho'},addEventListener:(k,f)=>(listeners[k]||=[]).push(f),dispatchEvent:e=>(listeners[e.type]||[]).forEach(f=>f(e)),fetch:async (url,opt)=>new Promise(resolve=>requests.push({url,opt,resolve}))};
  const ctx={window,document:doc,location:{search:'',href:'https://store.invalid'},URLSearchParams,URL,Request,Response,Headers,CustomEvent:class{constructor(type,opt){this.type=type;this.detail=opt?.detail}},localStorage:{getItem:k=>storage.get(k),setItem:(k,v)=>storage.set(k,v),removeItem:k=>storage.delete(k)},setTimeout,clearTimeout,console,crypto:require('node:crypto').webcrypto};
  vm.runInNewContext(fs.readFileSync('caseirinho-cashback-v9-6-0.js','utf8'),ctx);
  // Don't need a DOM for balance/identity tests: skip mounting by supplying missing-place dummy.
  fields.cashback960Style={};fields.cashback960Box={classList:{remove(){},add(){}}};fields.cashback960Balance={textContent:'',innerHTML:''};fields.cashback960Actions={innerHTML:''};
  // Buttons need to exist when rendering the offer.
  for(const name of ['Use','Skip','Release','Reconsider'])fields['cashback960'+name]={};
  const core=window.CaseirinhoCashback960;
  const identify=p=>{fields.cPhone.value=p;window.dispatchEvent(new ctx.CustomEvent('caseirinho:customer-identified',{detail:{phone:p,consent:true}}))};
  const reply=(i,data)=>requests[i].resolve({ok:true,json:async()=>data});
  return{core,identify,reply,requests,storage,fields};
}
const tick=()=>new Promise(resolve=>setImmediate(resolve));

test('saldo antigo não aparece antes da identificação e outro cliente não herda cashback',async()=>{
  const h=harness();
  assert.equal(h.core.readState(),null);assert.equal(h.storage.size,0);assert.equal(h.core.effectiveUse(),0);
  h.identify('11911111111');await tick();
  assert.equal(JSON.parse(h.requests[0].opt.body).phone,'11911111111');
  h.reply(0,{enabled:true,available:5.31,balance:5.31});await tick();
  assert.equal(h.core.readState().available,5.31);
  h.identify('11922222222');assert.equal(h.core.readState(),null);await tick();
  h.reply(1,{enabled:true,available:0,balance:0});await tick();
  assert.equal(h.core.readState().available,0);assert.equal(h.core.effectiveUse(),0);
});
test('resposta anterior atrasada não sobrescreve o saldo do novo cliente',async()=>{
  const h=harness();h.identify('11911111111');await tick();h.identify('11922222222');await tick();
  h.reply(1,{enabled:true,available:0});await tick();
  h.reply(0,{enabled:true,available:5.31});await tick();
  assert.equal(h.core.readState().phone,'11922222222');assert.equal(h.core.readState().available,0);
});
test('se telefone do checkout diverge da identificação, nenhum saldo fica acessível',async()=>{
  const h=harness();h.identify('11911111111');await tick();h.reply(0,{enabled:true,available:5.31});await tick();
  h.fields.cPhone.value='11922222222';
  assert.equal(h.core.readState(),null);assert.equal(h.core.effectiveUse(),0);
});
test('modal usa os mesmos valores das linhas do carrinho (inclusive produto comum)',()=>{
  const app=fs.readFileSync('app.js','utf8');
  const segment=app.slice(app.indexOf('const pricing=seasonalPricing(cart);',app.indexOf('// Confirmação explícita')),app.indexOf('const accepted=await customerDialog',app.indexOf('// Confirmação explícita')));
  const cart=[{produtoId:'g',quantidade:1,nome:'Lasanha G',precoUnitario:49.99},{produtoId:'maio',quantidade:1,nome:'Maionese',precoUnitario:49.99},{produtoId:'m',quantidade:1,nome:'Lasanha M',precoUnitario:28.99}];
  const lines=new Map(cart.map(x=>[x.produtoId,{total:x.precoUnitario}]));
  const ctx={cart,c:{products:[{id:'g',name:'Lasanha G',price:49.99},{id:'maio',name:'Maionese',price:49.99}]},mode:'RETIRADA',seasonalPricing:()=>({subtotal:128.97,lines}),seasonalSplit:n=>({deposit:Math.ceil(n*50)/100,balance:Math.floor(n*50)/100}),cartFindProduct:()=>({nome:'Lasanha M',preco:28.99}),esc:String,S:String,N:Number,roundMoney:n=>Math.round(n*100)/100,money:n=>n.toFixed(2)};
  const result=vm.runInNewContext(segment+'\n({itemLines,total,split})',ctx);
  assert.match(result.itemLines,/Lasanha M — 28\.99/);assert.equal(result.total,128.97);assert.equal(result.split.deposit,64.49);assert.equal(result.split.balance,64.48);
});
