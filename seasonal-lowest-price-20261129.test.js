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
 assert.match(html,/class="active" data-season-variant="big"/);
 assert.match(html,/data-season-add="big"/);
 }finally{state.clear()}
});
test('if the explicit selection is absent, falls back to cheapest',()=>{
 state.set(grade.id,'removed');
 try{assert.match(ctx.seasonalGradeMarkup(grade,variants,true),/data-season-add="small"/)}finally{state.clear()}
});
