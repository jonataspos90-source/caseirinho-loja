'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm');
const fs=require('node:fs');
const source=fs.readFileSync(require('node:path').join(__dirname,'seasonal-storefront-merch.js'),'utf8');
const functions=source.slice(source.indexOf('function seasonalVariantsByPrice('),source.indexOf('function seasonalPackMarkup('));
const state=new Map();
const ctx=vm.createContext({N:Number,esc:String,money:v=>Number(v).toFixed(2),seasonStoreVariants:state});
vm.runInContext(functions,ctx);
const grade={id:'salpicao',name:'Salpicão'};
const variants=[{id:'big',price:109.99,variantLabel:'2 kg',image:'big.jpg',minQuantity:1},{id:'small',price:64.99,variantLabel:'1 kg',image:'small.jpg',minQuantity:1}];
test('ascending price, cheapest photo and add target are default despite reversed API order',()=>{
 const html=ctx.seasonalGradeMarkup(grade,variants,true);
 assert.ok(html.indexOf('data-season-variant="small"')<html.indexOf('data-season-variant="big"'));
 assert.match(html,/class="active" data-season-variant="small"/);
 assert.match(html,/src="small.jpg"/);
 assert.match(html,/data-season-add="small"/);
 assert.equal(variants[0].id,'big');
 assert.equal(state.size,0);
});
test('explicit selection of higher price is respected without moving its option',()=>{
 state.set(grade.id,'big');
 try{
 const html=ctx.seasonalGradeMarkup(grade,variants,true);
 assert.ok(html.indexOf('data-season-variant="small"')<html.indexOf('data-season-variant="big"'));
 assert.match(html,/class="active seasonal-size-best" data-season-variant="big"/);
 assert.match(html,/data-season-add="big"/);
 }finally{state.clear()}
});
test('if the explicit selection is absent, falls back to cheapest',()=>{
 state.set(grade.id,'removed');
 try{assert.match(ctx.seasonalGradeMarkup(grade,variants,true),/data-season-add="small"/)}finally{state.clear()}
});

test('higher weight gets real savings label, not selected by default',()=>{
 const html=ctx.seasonalGradeMarkup(grade,variants,true);
 assert.match(html,/class="active" data-season-variant="small"/);
 assert.match(html,/class=" seasonal-size-best" data-season-variant="big"/);
 assert.match(html,/Economize 19\.99/);
 assert.match(html,/55\.00\/kg/);
});
test('250g and 410g compare proportional weight rather than pretending to be double',()=>{
 const result=ctx.seasonalSizeDeal([{id:'250',price:49.99,variantLabel:'250 g'},{id:'410',price:74.99,variantLabel:'410 g'}]);
 assert.equal(result.id,'410');assert.equal(result.savings,6.99);
});
test('no invented savings when unit value is equal or higher, or sizes are unknown',()=>{
 assert.equal(ctx.seasonalSizeDeal([{price:40,variantLabel:'1 kg'},{price:80,variantLabel:'2 kg'}]),null);
 assert.equal(ctx.seasonalSizeDeal([{price:40,variantLabel:'1 kg'},{price:85,variantLabel:'2 kg'}]),null);
 assert.equal(ctx.seasonalSizeDeal([{price:40,variantLabel:'Frango'},{price:60,variantLabel:'Palmito'}]),null);
});
