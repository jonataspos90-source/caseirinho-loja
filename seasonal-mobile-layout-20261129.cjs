'use strict';
const {chromium,webkit}=require('playwright');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const root='http://127.0.0.1:8080/';
const index=fs.readFileSync('index.html','utf8');
const sheets=[...index.matchAll(/<link[^>]+rel="stylesheet"[^>]+href="\.\/([^"]+)"/g)].map(m=>'<link rel="stylesheet" href="'+root+m[1]+'">').join('');
const card='<article class="seasonal-item seasonal-grade"><img src="data:image/svg+xml,%3Csvg xmlns=%22http://www.w3.org/2000/svg%22 width=%22200%22 height=%22180%22/%3E" alt=""><div class="seasonal-item-content"><h3>Torta de Massa Leve de Frango com Requeijão</h3><p>Escolha o tamanho</p><div class="seasonal-variant-options"><button class="active">1 kg<small>R$ 49,99</small></button><button>2 kg<small>R$ 94,99</small></button></div><p>Descrição do produto</p><span class="seasonal-price">R$ 49,99</span><button data-season-add="1">Adicionar à encomenda</button></div></article>';
(async()=>{
 for(const [name,engine] of [['Chromium',chromium],['WebKit',webkit]]){
  const browser=await engine.launch({headless:true});
  try{
   for(const width of [320,360,375,390,414,430]){
    const context=await browser.newContext({viewport:{width,height:844},isMobile:true,hasTouch:true,deviceScaleFactor:1});
    const page=await context.newPage();
    await page.setContent('<!doctype html><html lang="pt-BR"><head><meta name="viewport" content="width=device-width,initial-scale=1">'+sheets+'</head><body class="caseirinho-hub-enabled" data-hub-view="encomendas"><main><section class="seasonal-section wrap" id="seasonalSection"><div class="seasonal-category-filter" id="seasonalCategoryFilter"><label class="seasonal-category-label" for="seasonalCategorySelect">Categorias</label><select id="seasonalCategorySelect"><option>Todos os produtos</option></select><button class="seasonal-all-categories">Todos</button></div><div class="seasonal-products" id="seasonalProducts">'+card+card+'</div></section></main></body></html>',{waitUntil:'load'});
    const layout=await page.evaluate(()=>{
     const grid=document.querySelector('#seasonalProducts'),a=grid.children[0].getBoundingClientRect(),b=grid.children[1].getBoundingClientRect();
     const menu=document.querySelector('#seasonalCategoryFilter').getBoundingClientRect();
     const opt=grid.querySelector('.seasonal-variant-options button').getBoundingClientRect();
     return {a:a.toJSON(),b:b.toJSON(),menu:menu.toJSON(),opt:opt.toJSON(),viewport:innerWidth,scroll:document.documentElement.scrollWidth,selectFont:getComputedStyle(document.querySelector('#seasonalCategorySelect')).fontSize,menuPosition:getComputedStyle(document.querySelector('#seasonalCategoryFilter')).position};
    });
    assert.ok(layout.a.width>0&&Math.abs(layout.a.top-layout.b.top)<2&&layout.b.left>layout.a.right, name+' '+width+': expected two visible cards per row');
    assert.ok(layout.b.right<=layout.viewport+1&&layout.menu.right<=layout.viewport+1,name+' '+width+': overflow');
    assert.ok(layout.opt.height>=44,name+' '+width+': touch target too small');
    assert.equal(layout.selectFont,'16px');
    assert.equal(layout.menuPosition,'sticky');
    await context.close();
   }
  }finally{await browser.close()}
 }
 console.log('PASS: seasonal cards in two columns on Chromium and WebKit at 320–430px');
})().catch(e=>{console.error(e);process.exitCode=1});
