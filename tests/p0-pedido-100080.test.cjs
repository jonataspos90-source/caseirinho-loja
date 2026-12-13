const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const sandbox={window:{},document:{readyState:'loading',addEventListener(){}},setInterval(){}};
vm.runInNewContext(fs.readFileSync('store-hours-banner-v9-10-87.js','utf8'),sandbox);
const api=sandbox.window.CaseirinhoHoursBanner;
const store={horariosSemana:{dias:Array.from({length:7},(_,dia)=>({dia,ativo:dia>=2,periodos:dia>=2?[{inicio:dia===6?'09:00':'11:00',fim:'18:00'}]:[]})),excecoes:[]}};
const sunday=new Date('2026-12-13T04:05:00Z');
const slots=(date,now=sunday)=>JSON.parse(JSON.stringify(api.getSlots(store,date,now)));
test('domingo e segunda fechados; terça abre às 11h',()=>{
 assert.deepEqual(slots('2026-12-13'),[]);
 assert.deepEqual(slots('2026-12-14'),[]);
 assert.equal(api.getStatus(store,sunday).nextOpeningDate,'2026-12-15');
 assert.deepEqual(slots('2026-12-15'),[{inicio:'11:00',fim:'13:00'},{inicio:'13:00',fim:'15:00'},{inicio:'15:00',fim:'17:00'},{inicio:'17:00',fim:'18:00'}]);
});
test('não oferece faixa passada nem depois do encerramento',()=>{
 assert.deepEqual(slots('2026-12-15',new Date('2026-12-15T21:00:00Z')),[]);
 assert.equal(slots('2026-12-15',new Date('2026-12-15T16:01:00Z'))[0].inicio,'13:15');
});
test('exceção de feriado prevalece',()=>{
 store.horariosSemana.excecoes=[{data:'2026-12-15',ativo:false,periodos:[]}];
 assert.deepEqual(slots('2026-12-15'),[]);
 assert.equal(api.getStatus(store,sunday).nextOpeningDate,'2026-12-16');
});
test('o recibo não mostra pagamento manual antes do aceite',()=>{
 const code=fs.readFileSync('payment-proof-whatsapp-v9-10-83.js','utf8');
 assert.ok(code.includes("card.dataset.paymentStage!=='accepted'"));
 assert.ok(code.includes('Não pague antes da liberação.'));
 const app=fs.readFileSync('app.js','utf8');
 assert.ok(app.includes("if(norm(order?.status)!=='ACEITO'"));
 assert.ok(!app.includes('Fazer pedido mesmo assim'));
});
