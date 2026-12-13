import type { TestContext } from 'node:test';
import type { BrowserPage,FixtureData } from './support/fixtures.cts';

const {test} = (require('node:test') as typeof import('node:test'));
const assert: typeof import('node:assert/strict') = require('node:assert/strict');
const {browser,until} = (require('./support/browser.cts') as import('./support/browser.cts').API);
const cabins = ['Y','C','F','Cargo'];
const key = 'paine42AAABBBrouteAnalysis';
const header = `<script>window.frontendSettings = {"fixedEnterpriseId":42,"server":{"time":"2026-09-08T00:00:00Z"}};</script><div id="header"><div><button aria-haspopup="menu"><span class="_name_test">AES Airlines</span></button><div role="menubar"></div></div></div>`;
function settings(extra: FixtureData={}): FixtureData { return {invPricing:{autoAnalysisSave:0,autoPriceUpdate:0,autoClose:0,showReferenceRecommendation:1,historyTable:{showNow:1,showOnlyPricing:0,numberOfDates:'5'},recommendation:Object.fromEntries(cabins.map(c => [c,{minPrice:60,maxPrice:200,steps:[{min:0,max:69,name:'Lower',step:-10},{min:70,max:100,name:'Raise',step:10}]}])),...extra}}; }
function row(c='Y', price=100, booked=80,status='finished') {return `<tr><td></td><td><a href="numbers/1">AA 100</a></td><td>08.09.</td><td></td><td></td><td>${c}</td><td>100</td><td>${booked}</td><td></td><td>${price}</td><td>${status}</td></tr>`;}
function inventory(t: TestContext,{rows=row(),current=100,data={},grouped=false}={}) {
    const prices = `<form class="pricing"><table><tbody>${cabins.map(c => `<tr><td>${c}</td><td>${current}</td><td><input value="${current}"></td><td></td><td>100</td></tr>`).join('')}</tbody></table><button name="submit-prices">Submit</button></form>`;
    const validation = '<ul><li class="active">All Flight Numbers</li></ul><div><div><div><fieldset></fieldset><fieldset></fieldset><fieldset><div><input type="checkbox" checked><input type="checkbox" checked><input type="checkbox"><input type="checkbox"></div></fieldset></div></div></div>';
    const p = Object.assign(browser(t,{path:'/app/com/inventory/AAABBB',data:{settings:settings(),...data},html:header+`<h1>Inventory</h1><h2><a>AAA</a><a>BBB</a></h2><div class="container-fluid"><div class="row"><div class="col-md-10"><div><div class="as-panel">${prices}</div><div class="as-panel">${validation}</div><table id="${grouped?'inventory-grouped-table':'inventory-table'}"><tbody>${rows}</tbody></table></div></div></div></div>`}), {submissions: [] as FixtureData[], closed: 0});
    Object.defineProperty(p.w.HTMLElement.prototype,'innerText',{get(){return this.textContent;},set(v){this.textContent=v;},configurable:true});
    // Resolve the controlled airline without relying on unrelated enterprise-page markup.
    p.run('AES.getAirline = AES.getCurrentAirline');
    p.w.close = () => {p.closed++;};
    const send=p.w.chrome.runtime.sendMessage;
    p.w.chrome.runtime.sendMessage=(message: { type: string; },reply: (arg0: { ok: boolean; }) => void)=>{
        if(message.type==='AES_CLOSE_TAB'){p.closed++;reply({ok:true});return;}
        return send!(message,reply);
    };
    p.w.document.querySelector<HTMLFormElement>('form')!.addEventListener('submit',(event: { preventDefault: () => void; })=>{event.preventDefault();p.submissions.push(p.saved[key] === undefined ? undefined : JSON.parse(JSON.stringify(p.saved[key])));});
    const get = p.w.chrome.storage.local.get;
    p.w.chrome.storage.local.get = (keys,callback) => callback ? get(keys,callback) : new Promise(resolve=>setTimeout(resolve,10)).then(()=>get(keys));
    p.load('modules/inventory/validation.js');
    return p;
}
async function load(p: BrowserPage) {p.load('content_inventory.js');await until(()=>p.w.document.querySelector<HTMLTableRowElement>('#aes-table-analysis tbody tr'));}
const click = (p: BrowserPage,id: string) => p.w.document.querySelector<HTMLElement>(id)!.click();

test('inventory waits for the game clock and controlled airline before rendering or saving',async t=>{
    const p=inventory(t,{data:{settings:settings({autoAnalysisSave:1})}});
    p.w.document.querySelector('script')!.remove();
    p.w.document.getElementById('header')!.remove();
    p.load('content_inventory.js');
    await new Promise(resolve=>setTimeout(resolve,30));
    assert.equal(p.w.document.getElementById('aes-table-analysis'),null);
    assert.equal(p.calls.length,0);
    p.w.document.body.insertAdjacentHTML('afterbegin',header);
    await until(()=>p.saved[key]?.date['20260908']);
    assert.ok(p.w.document.getElementById('aes-table-analysis'));
    assert.equal(p.saved.painenullAAABBBrouteAnalysis,undefined);
    assert.equal(p.errors.length,0);
});

test('inventory computes current-price recommendations and saves a snapshot',async t=>{
    const p=inventory(t);await load(p);
    assert.equal(p.w.document.querySelector<HTMLInputElement>('.pricing input')!.value,'110');
    click(p,'#aes-btn-invPricing-save-snapshot');
    await until(()=>p.saved[key]);
    const y=p.saved[key].date['20260908'].data.Y;
    assert.equal(y.totalBkd,80);assert.equal(y.totalCap,100);assert.equal(y.index,80);assert.equal(y.newPrice,110);
    assert.equal(p.saved[key].date['20260908'].pricingUpdated,0);
});

test('inventory clamps recommendations to bounds even without completed flights',async t=>{
    const p=inventory(t,{current:250,rows:row('Y',250,80,'scheduled')});await load(p);
    assert.equal(p.w.document.querySelector<HTMLInputElement>('.pricing input')!.value,'200');
    assert.match(p.w.document.querySelector<HTMLElement>('#aes-table-analysis')!.textContent,/Drop to maximum/);
});

test('cancelled automatic close keeps confirmed pricing visible without a content error',async t=>{
    for (const reason of ['disabled','page-changed']) {
        const p=inventory(t,{data:{settings:settings({autoClose:1}),[key]:{key,date:{'20260908':{data:{},pricingUpdated:1}}}}});
        const send=p.w.chrome.runtime.sendMessage;
        let closes=0;
        p.w.chrome.runtime.sendMessage=(message,reply)=>{
            if(message.type==='AES_CLOSE_TAB'){closes++;reply({ok:false,reason});return;}
            return send!(message,reply);
        };
        p.load('content_inventory.js');await until(()=>closes===1);
        assert.equal(p.closed,0);assert.equal(p.errors.length,0);
        assert.match(p.w.document.querySelector<HTMLElement>('#aes-pricing-status')!.textContent,/Price update completed/);
        assert.equal(p.submissions.length,0);
    }
});

test('old active prices generate reference-only recommendations',async t=>{
    const p=inventory(t,{current:120});await load(p);
    assert.equal(p.w.document.querySelector<HTMLInputElement>('.pricing input')!.value,'120');
    assert.equal(p.w.document.querySelector<HTMLButtonElement>('#aes-btn-invPricing-apply-new-prices'),null);
    click(p,'#aes-btn-invPricing-apply-reference-prices');
    await until(()=>p.submissions.length);
    assert.equal(p.w.document.querySelector<HTMLInputElement>('.pricing input')!.value,'110');
    assert.deepEqual(p.submissions[0].date['20260908'].pricingUpdatePending.targetPrices,{Y:110});
});

test('pending updates are persisted before submit and confirmed only at matching current prices',async t=>{
    const p=inventory(t);await load(p);click(p,'#aes-btn-invPricing-apply-new-prices');await until(()=>p.submissions.length);
    const saved=p.submissions[0];assert.equal(saved.date['20260908'].pricingUpdated,0);
    const q=inventory(t,{current:110,data:{[key]:saved}});await load(q);
    assert.equal(q.saved[key].date['20260908'].pricingUpdated,1);
    assert.match(q.w.document.querySelector<HTMLElement>('#aes-pricing-status')!.textContent,/Price update completed/);
    assert.equal(q.saved[key].date['20260908'].pricingUpdatePending,undefined);
    assert.equal(q.submissions.length,0);
});

test('grouped inventory shares flight metadata across cabin rows',async t=>{
    const p=inventory(t,{grouped:true,rows:row()+'<tr><td>C</td><td>20</td><td>10</td><td></td><td>100</td></tr>'});await load(p);
    click(p,'#aes-btn-invPricing-save-snapshot');await until(()=>p.saved[key]);
    assert.equal(p.saved[key].date['20260908'].data.C.totalCap,20);
    assert.equal(p.saved[key].date['20260908'].data.C.newPrice,90);
});

test('failed snapshot writes retain history, show failure, and permit retry without closing',async t=>{
    const original={key,date:{'20260901':{extra:'keep'}},extra:'root'};
    const p=inventory(t,{data:{[key]:original,settings:settings({autoClose:1})}});await load(p);
    p.failures.set='Write failed';click(p,'#aes-btn-invPricing-save-snapshot');
    await until(()=>/Unable to save/.test(p.w.document.querySelector<HTMLElement>('#aes-div-analysis')!.textContent));
    assert.deepEqual(p.saved[key],original);assert.equal(p.closed,0);
    assert.equal(p.w.document.querySelector<HTMLButtonElement>('#aes-btn-invPricing-save-snapshot')!.disabled,false);
    delete p.failures.set;click(p,'#aes-btn-invPricing-save-snapshot');await until(()=>p.closed===1);
    assert.deepEqual(p.saved[key].date['20260901'],{extra:'keep'});assert.equal(p.saved[key].extra,'root');assert.equal(p.closed,1);
    assert.ok(!('getLoad' in p.calls.findLast(c=>c.values?.[key])!.values![key].date['20260908']));
});

test('failed pending writes never submit and retry succeeds',async t=>{
    const p=inventory(t);await load(p);p.failures.set='Write failed';click(p,'#aes-btn-invPricing-apply-new-prices');
    await until(()=>/Unable to save/.test(p.w.document.querySelector<HTMLElement>('#aes-div-analysis')!.textContent));
    assert.equal(p.submissions.length,0);assert.equal(p.saved[key],undefined);
    delete p.failures.set;click(p,'#aes-btn-invPricing-apply-new-prices');await until(()=>p.submissions.length);
    assert.equal(p.submissions.length,1);
});

test('unconfirmed pending prices suppress automatic resubmission and survive snapshot saving',async t=>{
    const p=inventory(t);await load(p);click(p,'#aes-btn-invPricing-apply-new-prices');await until(()=>p.submissions.length);
    const saved=p.submissions[0];
    const q=inventory(t,{data:{[key]:saved,settings:settings({autoPriceUpdate:1})}});await load(q);
    assert.equal(q.submissions.length,0);
    click(q,'#aes-btn-invPricing-save-snapshot');await until(()=>q.w.document.querySelector<HTMLElement>('#aes-div-analysis')!.textContent.includes('Data Saved!'));
    assert.deepEqual(q.saved[key].date['20260908'].pricingUpdatePending.targetPrices,{Y:110});
});

test('history ignores malformed dates and retains unknown records while saving',async t=>{
    const item={valid:1,totalCap:100,totalBkd:50,analysisPrice:90,analysisPricePoint:90,index:40};
    const history={'20260901':{data:{Y:item},extra:'keep'},'20260902':null,'2026bad':{data:{Y:item}},notes:{custom:true}};
    const p=inventory(t,{data:{[key]:{key,date:history}}});await load(p);
    assert.ok(p.w.document.querySelector<HTMLElement>('#aes-table-inventory-history'));
    assert.doesNotMatch(p.w.document.querySelector<HTMLElement>('#aes-table-inventory-history')!.textContent,/NaN|undefined/);
    click(p,'#aes-btn-invPricing-save-snapshot');await until(()=>p.saved[key].date['20260908']);
    for(const [date,value] of Object.entries(history)) assert.deepEqual(p.saved[key].date[date],value);
});

test('native table replacement with unchanged row counts refreshes analysis',async t=>{
    const p=inventory(t);await load(p);
    p.w.document.querySelector<HTMLTableSectionElement>('#inventory-table tbody')!.innerHTML=row('Y',100,50);
    await until(()=>p.w.document.querySelector<HTMLInputElement>('.pricing input')!.value==='90');
    click(p,'#aes-btn-invPricing-save-snapshot');await until(()=>p.saved[key]);
    assert.equal(p.saved[key].date['20260908'].data.Y.totalBkd,50);
});

test('extension disconnection during pending persistence prevents form submission',async t=>{
    const p=inventory(t);await load(p);
    const original=p.w.chrome.storage.local.set;let finish!: () => void;
    p.w.chrome.storage.local.set=(values,callback)=>values[key]?new Promise<void>(resolve=>{finish=()=>{original(values,callback);resolve();};}):original(values,callback);
    click(p,'#aes-btn-invPricing-apply-new-prices');await until(()=>finish);
    delete p.w.chrome.runtime.id;finish();
    await new Promise(resolve=>setTimeout(resolve,20));
    assert.equal(p.submissions.length,0);
});

test('invalid pricing configuration and incomplete flight rows do not submit or save',async t=>{
    const config=settings({autoPriceUpdate:1});config.invPricing.recommendation.Y.minPrice=300;
    const p=inventory(t,{data:{settings:config}});p.load('content_inventory.js');await until(()=>p.errors.length);
    assert.equal(p.saved[key],undefined);assert.equal(p.submissions.length,0);
    const q=inventory(t,{rows:'<tr><td>Loading</td></tr>',data:{settings:settings({autoPriceUpdate:1})}});q.load('content_inventory.js');
    await new Promise(resolve=>setTimeout(resolve,80));
    assert.equal(q.saved[key],undefined);assert.equal(q.submissions.length,0);
});

test('automatic analysis saving and automatic price updates retain their distinct behavior',async t=>{
    const p=inventory(t,{data:{settings:settings({autoAnalysisSave:1})}});await load(p);await until(()=>p.saved[key]);
    assert.equal(p.submissions.length,0);assert.equal(p.saved[key].date['20260908'].pricingUpdatePending,undefined);
    const q=inventory(t,{data:{settings:settings({autoPriceUpdate:1})}});await load(q);await until(()=>q.submissions.length);
    assert.deepEqual(q.submissions[0].date['20260908'].pricingUpdatePending.targetPrices,{Y:110});
});

test('failed confirmation preserves the pending marker and suppresses further automated submits',async t=>{
    const p=inventory(t);await load(p);click(p,'#aes-btn-invPricing-apply-new-prices');await until(()=>p.submissions.length);
    const q=inventory(t,{current:110,data:{[key]:p.submissions[0],settings:settings({autoPriceUpdate:1,autoClose:1})}});
    q.failures.set='Cannot confirm';await load(q);
    assert.equal(q.saved[key].date['20260908'].pricingUpdated,0);
    assert.ok(q.saved[key].date['20260908'].pricingUpdatePending);
    assert.equal(q.closed,0);
    assert.equal(q.submissions.length,0);
});

test('invalid edited prices block the entire submission and leave the action retryable',async t=>{
    const p=inventory(t);await load(p);p.w.document.querySelector<HTMLInputElement>('.pricing input')!.value='invalid';
    click(p,'#aes-btn-invPricing-apply-new-prices');
    await until(()=>p.w.document.querySelector<HTMLElement>('#aes-div-analysis')!.textContent.includes('Invalid target price'));
    assert.equal(p.submissions.length,0);assert.equal(p.saved[key],undefined);
    assert.equal(p.w.document.querySelector<HTMLButtonElement>('#aes-btn-invPricing-apply-new-prices')!.disabled,false);
});

test('native pricing changes during a pending save invalidate the old submit action',async t=>{
    const p=inventory(t);await load(p);
    const original=p.w.chrome.storage.local.set;let finish!: () => void;
    p.w.chrome.storage.local.set=(values,callback)=>values[key]?new Promise<void>(resolve=>{finish=()=>{original(values,callback);resolve();};}):original(values,callback);
    click(p,'#aes-btn-invPricing-apply-new-prices');await until(()=>finish);
    p.w.document.querySelector<HTMLTableCellElement>('.pricing tbody tr td:nth-child(2)')!.textContent='120';finish();
    await new Promise(resolve=>setTimeout(resolve,80));
    assert.equal(p.submissions.length,0);
    assert.ok(p.saved[key].date['20260908'].pricingUpdatePending);
});

test('zero minimum price remains compatible with the settings editor',async t=>{
    const config=settings();config.invPricing.recommendation.Y.minPrice=0;
    const p=inventory(t,{data:{settings:config}});await load(p);
    assert.equal(p.w.document.querySelector<HTMLInputElement>('.pricing input')!.value,'110');
    assert.equal(p.errors.length,0);
});

test('queued price update waits before saving or submitting and rejects changed inputs',async t=>{
    const p=inventory(t);await load(p);let grant!: (arg0: { ok: boolean; state: string; expires: number; }) => void;
    p.w.chrome.runtime.sendMessage=(message,callback)=>message.op==='poll'?(grant=callback):callback({ok:true,state:'queued'});
    click(p,'#aes-btn-invPricing-apply-new-prices');await until(()=>grant);
    assert.equal(p.submissions.length,0);assert.equal(p.saved[key],undefined);
    p.w.document.querySelector<HTMLInputElement>('.pricing input')!.value='115';grant({ok:true,state:'running',expires:Date.now()+10000});
    await until(()=>!p.w.document.querySelector<HTMLButtonElement>('#aes-btn-invPricing-apply-new-prices')!.disabled);
    assert.equal(p.submissions.length,0);assert.equal(p.saved[key],undefined);
});
test('native price submit uses the same queue and ignores repeated clicks while waiting',async t=>{
    const p=inventory(t);await load(p);let grant!: (arg0: { ok: boolean; state: string; expires: number; }) => void;let enqueues=0;
    p.w.chrome.runtime.sendMessage=(message: { op: string; },callback: (arg0: { ok: boolean; state: string; }) => void)=>{
        if(message.op==='enqueue')enqueues++;
        if(message.op==='poll')grant=callback;else callback({ok:true,state:'queued'});
    };
    click(p,'.pricing [name="submit-prices"]');click(p,'.pricing [name="submit-prices"]');await until(()=>grant);
    assert.equal(enqueues,1);assert.equal(p.submissions.length,0);
    grant({ok:true,state:'running',expires:Date.now()+10000});await until(()=>p.submissions.length===1);
    assert.equal(p.saved[key],undefined);
});
test('switching airlines while a native price submission is queued cancels the request', async t => {
    const p = inventory(t);
    await load(p);
    let grant!: (result: {ok:boolean; state:string; expires:number}) => void;
    let settled = '';
    p.w.chrome.runtime.sendMessage = (message, callback) => {
        if (message.op === 'poll') grant = callback;
        else {
            if (message.op === 'cancel' || message.op === 'complete') settled = message.op;
            callback({ok:true, state:'queued'});
        }
    };
    click(p, '.pricing [name="submit-prices"]');
    await until(() => grant);
    const script = p.w.document.querySelector('script')!;
    script.textContent = script.textContent!.replace('"fixedEnterpriseId":42', '"fixedEnterpriseId":77');
    grant({ok:true,state:'running',expires:Date.now()+10000});
    await until(() => settled === 'cancel' || settled === 'complete');
    assert.equal(p.submissions.length, 0);
    assert.equal(settled, 'cancel');
});

test('queue failure never falls back to immediate price submission',async t=>{
    const p=inventory(t);await load(p);
    p.w.chrome.runtime.sendMessage=(message,callback)=>callback({ok:false,error:'Queue unavailable'});
    click(p,'#aes-btn-invPricing-apply-new-prices');await until(()=>/Queue unavailable/.test(p.w.document.body.textContent));
    assert.equal(p.submissions.length,0);assert.equal(p.saved[key],undefined);
});
test('an expired queue permit cannot submit prices',async t=>{
    const p=inventory(t);await load(p);
    p.w.chrome.runtime.sendMessage=(message,callback)=>callback({ok:true,state:'running',expires:Date.now()-1});
    click(p,'#aes-btn-invPricing-apply-new-prices');await until(()=>/expired/.test(p.w.document.body.textContent));
    assert.equal(p.submissions.length,0);assert.equal(p.saved[key],undefined);
});

for(const locale of ['en','de','es','fr','hu','nl','pl','zh-TW','ja'])test(`${locale}: built-in inventory advice translates without changing prices`,async t=>{
    const p=inventory(t,{current:250,rows:row('Y',250,80,'scheduled'),data:{aesLanguage:locale}});await load(p);
    assert.equal(p.w.document.querySelector<HTMLInputElement>('.pricing input')!.value,'200');
    assert.ok(p.w.document.querySelector<HTMLElement>('#aes-table-analysis')!.textContent.includes(require('../extension/locales/'+locale+'.json')['Drop to maximum']));
});
test('custom recommendation names matching translation keys remain verbatim through storage',async t=>{
    const config=settings();config.invPricing.recommendation.Y.steps[1].name='Save';
    const p=inventory(t,{data:{aesLanguage:'zh-TW',settings:config}});await load(p);
    assert.ok(p.w.document.querySelector<HTMLElement>('#aes-table-analysis')!.textContent.includes('Save'));
    click(p,'#aes-btn-invPricing-save-snapshot');await until(()=>p.saved[key]);
    assert.equal(p.saved[key].date['20260908'].data.Y.recommendation,'Save');
    assert.equal(p.saved[key].date['20260908'].data.Y.recommendationIsCustom,true);
});

function curveSettings(extra={}) {
    const config=settings(extra);
    config.invPricing.mode='curve';
    config.invPricing.recommendation.Y={minPrice:60,maxPrice:200,steps:[],points:[{load:0,change:-15},{load:85,change:0},{load:95,change:3},{load:100,change:6}]};
    return config;
}
for(const mode of ['steps','curve']) for(const boundary of ['min','max']) {
    test(`${mode} pricing at the ${boundary} limit closes without submitting, with or without today's snapshot`,async t=>{
        const current=boundary==='min'?60:200;
        for(const savedToday of [false,true]) for(const autoAnalysisSave of [0,1]) {
            const config=(mode==='curve'?curveSettings:settings)({autoPriceUpdate:1,autoClose:1,autoAnalysisSave});
            const data: FixtureData={settings:config};
            if(savedToday) data[key]={date:{20260908:{data:{},pricingUpdated:0}}};
            const p=inventory(t,{current,rows:row('Y',current,boundary==='min'?20:100),data});
            await load(p);await until(()=>p.closed===1);
            assert.equal(p.submissions.length,0);
            assert.equal(p.w.document.querySelector<HTMLInputElement>('.pricing input')!.value,String(current));
            if(savedToday || autoAnalysisSave) {
                assert.equal(p.saved[key].date['20260908'].pricingUpdated,0);
                assert.equal(p.saved[key].date['20260908'].pricingUpdatePending,undefined);
            } else assert.equal(p.saved[key],undefined);
            if(!savedToday && autoAnalysisSave) assert.equal(p.saved[key].date['20260908'].data.Y.currentPrice,current);
        }
    });
}
test('limit no-op waits for snapshot persistence and stays open after a failed save',async t=>{
    const p=inventory(t,{current:200,rows:row('Y',200),data:{settings:settings({autoPriceUpdate:1,autoAnalysisSave:1,autoClose:1})}});
    const original=p.w.chrome.storage.local.set;let finish!: (...args: import("./support/fixtures.cts").VMValue[]) => void;
    p.w.chrome.storage.local.set=(values,callback)=>values[key]?new Promise((resolve,reject)=>{finish=()=>{const result=original(values,callback);if(result)result.then(resolve,reject);else resolve(undefined);};}):original(values,callback);
    await load(p);await until(()=>finish);assert.equal(p.closed,0);
    p.failures.set='Write failed';finish();
    await until(()=>/Unable to save/.test(p.w.document.querySelector<HTMLElement>('#aes-div-analysis')!.textContent));
    assert.equal(p.closed,0);assert.equal(p.saved[key],undefined);assert.equal(p.submissions.length,0);
});
test('limit no-op respects disabled closing, pending updates, other cabin changes and reference-only analysis',async t=>{
    for(const scenario of ['disabled','pending','other cabin','reference','no data']) {
        const data: FixtureData={settings:settings({autoPriceUpdate:1,autoClose:scenario==='disabled'?0:1})};
        if(scenario==='pending') data[key]={date:{20260907:{data:{},pricingUpdated:0,pricingUpdatePending:{targetPrices:{Y:190}}}}};
        const rows=scenario==='reference'?row('Y',190):scenario==='no data'?row('Y',200,80,'scheduled'):row('Y',200)+(scenario==='other cabin'?row('C',200,20):'');
        const p=inventory(t,{current:200,rows,data});await load(p);
        if(scenario==='other cabin') await until(()=>p.submissions.length===1);
        assert.equal(p.closed,0);
        if(scenario!=='other cabin') assert.equal(p.submissions.length,0);
    }
});
test('curve pricing uses fractional loads and actual prices, and persists the rounded recommendation',async t=>{
    const p=inventory(t,{current:164,rows:row('Y',164,183).replace('<td>100</td>','<td>200</td>'),data:{settings:curveSettings()}});
    p.w.document.querySelectorAll<HTMLTableRowElement>('.pricing tr').forEach((tr)=>tr.lastElementChild!.textContent='137');
    await load(p);
    assert.equal(p.w.document.querySelector<HTMLInputElement>('.pricing input')!.value,'167');
    assert.match(p.w.document.querySelector<HTMLElement>('#aes-table-analysis')!.textContent,/92%/);
    click(p,'#aes-btn-invPricing-save-snapshot');await until(()=>p.saved[key]);
    const item=p.saved[key].date['20260908'].data.Y;
    assert.equal(item.newPrice,167);assert.equal(item.recommendationIsCustom,false);
    assert.equal(item.totalCap,200);assert.equal(item.totalBkd,183);
});
test('curve no-op after rounding closes without submitting prices automatically',async t=>{
    const config=curveSettings({autoPriceUpdate:1,autoClose:1});config.invPricing.recommendation.Y.points=[{load:0,change:0.1},{load:100,change:0.1}];
    const p=inventory(t,{data:{settings:config}});await load(p);
    await until(()=>p.closed===1);
    assert.equal(p.w.document.querySelector<HTMLInputElement>('.pricing input')!.value,'100');
    assert.equal(p.w.document.querySelector<HTMLButtonElement>('#aes-btn-invPricing-apply-new-prices'),null);assert.equal(p.submissions.length,0);
    assert.match(p.w.document.querySelector<HTMLElement>('#aes-table-analysis')!.textContent,/Keep price/);
});
test('curve old-price results remain reference-only and scheduled flights do not influence recommendations',async t=>{
    const p=inventory(t,{current:120,rows:row('Y',100,95)+row('Y',120,100,'scheduled'),data:{settings:curveSettings()}});await load(p);
    assert.equal(p.w.document.querySelector<HTMLInputElement>('.pricing input')!.value,'120');
    assert.equal(p.w.document.querySelector<HTMLButtonElement>('#aes-btn-invPricing-apply-new-prices'),null);
    click(p,'#aes-btn-invPricing-apply-reference-prices');await until(()=>p.submissions.length);
    assert.equal(p.w.document.querySelector<HTMLInputElement>('.pricing input')!.value,'103');
});
test('curve mode with an invalid imported configuration cannot submit or overwrite history',async t=>{
    const config=curveSettings({autoPriceUpdate:1});config.invPricing.recommendation.Y.points[1].load=0;
    const p=inventory(t,{data:{settings:config,[key]:{date:{20260901:{keep:true}}}}});p.load('content_inventory.js');
    await until(()=>p.errors.length);assert.equal(p.submissions.length,0);assert.deepEqual(p.saved[key].date,{20260901:{keep:true}});
});

test('curve recommendations use the existing confirmed submission workflow',async t=>{
    const p=inventory(t,{rows:row('Y',100,95),data:{settings:curveSettings({autoPriceUpdate:1})}});await load(p);
    await until(()=>p.submissions.length===1);
    assert.equal(p.w.document.querySelector<HTMLInputElement>('.pricing input')!.value,'103');
    assert.equal(p.saved[key].date['20260908'].pricingUpdatePending.targetPrices.Y,103);
    assert.equal(p.saved[key].date['20260908'].pricingUpdated,0);
});

test('one global mode drives all cabin recommendations despite legacy per-cabin modes',async t=>{
    for(const mode of ['curve','steps']) {
        const config=settings();config.invPricing.mode=mode;
        cabins.forEach((c,i)=>{
            config.invPricing.recommendation[c].mode=mode==='curve'?'steps':'curve';
            config.invPricing.recommendation[c].points=[{load:0,change:i+1},{load:100,change:i+1}];
        });
        const p=inventory(t,{rows:cabins.map(c=>row(c)).join(''),data:{settings:config}});await load(p);
        assert.deepEqual(Array.from(p.w.document.querySelectorAll<HTMLInputElement>('.pricing input'),(input: HTMLInputElement)=>Number(input.value)),mode==='curve'?[101,102,103,104]:[110,110,110,110]);
    }
});

for(const layout of ['sibling','associated'])test('automatic pricing finds the '+layout+' submitter by form ownership',async t=>{
    const p=inventory(t,{data:{settings:settings({autoPriceUpdate:1})}});
    const form=p.w.document.querySelector<HTMLFormElement>('form');form!.id='price-form';
    const panel=p.w.document.createElement('div');panel.className='pricing';
    form!.classList.remove('pricing');panel.append(form!.querySelector<HTMLTableElement>('table')!);form!.prepend(panel);
    if(layout==='associated') {
        const button=form!.querySelector<HTMLButtonElement>('button');button!.setAttribute('form',form!.id);form!.after(button!);
    }
    await load(p);await until(()=>p.submissions.length===1);
    assert.equal(p.saved[key].date['20260908'].pricingUpdatePending.targetPrices.Y,110);
    assert.equal(p.saved[key].date['20260908'].pricingUpdated,0);
});
test('unrelated submit-prices form is never used when the price form has no submitter',async t=>{
    const p=inventory(t,{data:{settings:settings({autoPriceUpdate:1})}});
    p.w.document.querySelector<HTMLButtonElement>('[name="submit-prices"]')!.remove();
    const other=p.w.document.createElement('form');other.innerHTML='<button name="submit-prices">Submit</button>';
    p.w.document.body.append(other);let submitted=0;other.addEventListener('submit',(event: { preventDefault: () => void; })=>{event.preventDefault();submitted++;});
    await load(p);await until(()=>p.w.document.querySelector<HTMLElement>('#aes-div-analysis')!.textContent.includes('Price submission form is unavailable'));
    assert.equal(submitted,0);assert.equal(p.submissions.length,0);assert.equal(p.saved[key],undefined);
});
test('native sibling submitter still waits in the page queue',async t=>{
    const p=inventory(t);const form=p.w.document.querySelector<HTMLFormElement>('form');
    form!.classList.remove('pricing');const panel=p.w.document.createElement('div');panel.className='pricing';
    panel.append(form!.querySelector<HTMLTableElement>('table')!);form!.prepend(panel);
    await load(p);let grant!: (arg0: { ok: boolean; state: string; expires: number; }) => void;
    p.w.chrome.runtime.sendMessage=(message,callback)=>message.op==='poll'?(grant=callback):callback({ok:true,state:'queued'});
    click(p,'[name="submit-prices"]');await until(()=>grant);assert.equal(p.submissions.length,0);
    grant({ok:true,state:'running',expires:Date.now()+10000});await until(()=>p.submissions.length===1);
});
test('queued pricing rejects edits to externally associated form controls',async t=>{
    const p=inventory(t);const form=p.w.document.querySelector<HTMLFormElement>('form');form!.id='price-form';
    const external=p.w.document.createElement('input');external.name='scope';external.value='all';external.setAttribute('form',form!.id);form!.after(external);
    await load(p);let grant!: (arg0: { ok: boolean; state: string; expires: number; }) => void;
    p.w.chrome.runtime.sendMessage=(message,callback)=>message.op==='poll'?(grant=callback):callback({ok:true,state:'queued'});
    click(p,'#aes-btn-invPricing-apply-new-prices');await until(()=>grant);
    external.value='changed';grant({ok:true,state:'running',expires:Date.now()+10000});
    await until(()=>!p.w.document.querySelector<HTMLButtonElement>('#aes-btn-invPricing-apply-new-prices')!.disabled);
    assert.equal(p.submissions.length,0);assert.equal(p.saved[key],undefined);
});

test('unrelated DOM changes do not rescan inventory while native text updates refresh analysis',async t=>{
    const p=inventory(t);await load(p);await new Promise(r=>setTimeout(r,40));
    let scans=0;const query=p.w.document.querySelectorAll.bind(p.w.document);
    p.w.document.querySelectorAll=(selector: string)=>{if(selector==='#inventory-table')scans++;return query(selector)};
    for(let i=0;i<10;i++){p.w.document.querySelector<HTMLElement>('.col-md-10')!.append(p.w.document.createElement('span'));await new Promise(r=>setImmediate(r))}
    assert.equal(scans,0);
    p.w.document.querySelector<HTMLTableCellElement>('#inventory-table tbody tr td:nth-child(8)')!.firstChild!.textContent='40';
    await until(()=>scans>0);
    await until(()=>p.w.document.querySelector<HTMLTableRowElement>('#aes-table-analysis tbody tr')?.textContent.includes('40'));
});


test('confirmed inventory closes even when the new prices leave no valid analysis',async t=>{
    const pending={key,date:{'20260908':{data:{},pricingUpdated:0,pricingUpdatePending:{targetPrices:{Y:110},updateTime:'00:00'}}}};
    const p=inventory(t,{current:110,rows:row('Y',110,0,'scheduled'),data:{[key]:pending,settings:settings({autoClose:1})}});
    await load(p);await until(()=>p.closed===1);
    assert.equal(p.saved[key].date['20260908'].pricingUpdated,1);
    assert.equal(p.saved[key].date['20260908'].pricingUpdatePending,undefined);
});

test('confirmed prices at a limit request closure only once',async t=>{
    const pending={date:{20260908:{data:{},pricingUpdated:0,pricingUpdatePending:{targetPrices:{Y:200}}}}};
    const p=inventory(t,{current:200,rows:row('Y',200),data:{[key]:pending,settings:settings({autoClose:1})}});
    await load(p);assert.equal(p.closed,1);
    assert.equal(p.saved[key].date['20260908'].pricingUpdated,1);
});


test('load display rounds to whole percentages without rounding stored load data',async t=>{
    const p=inventory(t,{rows:row('Y',100,81).replace('<td>100</td><td>81</td>','<td>123</td><td>81</td>')});
    await load(p);
    assert.match(p.w.document.querySelector<HTMLTableRowElement>('#aes-table-analysis tbody tr')!.textContent,/81 \/ 123 \(66%\)/);
    click(p,'#aes-btn-invPricing-save-snapshot');await until(()=>p.saved[key]);
    const item=p.saved[key].date['20260908'].data.Y;
    assert.equal(item.totalBkd,81);assert.equal(item.totalCap,123);
});


test('history flags use the same legacy toggle rules as pricing automation',async t=>{
    const config=settings();config.invPricing.historyTable.showNow='0';config.invPricing.historyTable.showOnlyPricing='0';
    const p=inventory(t,{data:{settings:config,[key]:{key,date:{'20260901':{data:{}}}}}});await load(p);
    assert.equal(p.w.document.querySelector<HTMLInputElement>('#aes-check-inventory-history-showNow')!.checked,false);
    assert.equal(p.w.document.querySelector<HTMLInputElement>('#aes-check-inventory-history-showOnlyPricing')!.checked,false);
});


test('a stale inventory page cannot overwrite another page confirmation or submit again',async t=>{
    const p=inventory(t);await load(p);
    const confirmed={key,date:{'20260908':{data:{},pricingUpdated:1,updateTime:'12:00'}}};
    p.saved[key]=confirmed;
    click(p,'#aes-btn-invPricing-apply-new-prices');
    await until(()=>p.w.document.querySelector('#aes-pricing-status')!.textContent.includes('changed in another page'));
    assert.deepEqual(p.saved[key],confirmed);assert.equal(p.submissions.length,0);
    click(p,'#aes-btn-invPricing-save-snapshot');
    await until(()=>!p.w.document.querySelector<HTMLButtonElement>('#aes-btn-invPricing-save-snapshot')!.disabled);
    assert.deepEqual(p.saved[key],confirmed);
});
