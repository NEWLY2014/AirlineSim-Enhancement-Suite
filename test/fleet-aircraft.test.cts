import type { TestContext } from 'node:test';
import type { Reply,VMValue } from './support/fixtures.cts';

const { test } = (require('node:test') as typeof import('node:test'));
const assert: typeof import('node:assert/strict') = require('node:assert/strict');
const { browser, until } = (require('./support/browser.cts') as import('./support/browser.cts').API);
const header = `<script>window.frontendSettings = {"fixedEnterpriseId":42,"server":{"time":"2026-09-08T00:00:00Z"}};</script><div id="header"><div><button aria-haspopup="menu"><span class="_name_test">AES Airlines</span><span class="_code_test">AA</span></button><div role="menubar"></div></div></div>`;
const fleetKey = 'paine42aircraftFleet';
const aircraftRow = (id: number|null, registration: string, model = 'A320') => `<tr><td><input type="checkbox" name="aircraftsContainer" checked></td><td><span>${registration}</span><div>...</div></td><td><a>${model}</a></td><td></td><td><span>2,5 years</span><div><span></span><span>95,5%</span></div></td><td><span>100</span><span>10</span><span>0</span><div class="subrow">Yes</div></td><td></td><td><span><span>Note</span></span>${id ? `<a title="Flight Planning" class="btn-success" href="/app/fleets/aircraft/${id}/0"></a>` : ''}</td></tr>`;
function fleet(t: TestContext, rows: string, data = {}) {
    return browser(t, { data, html: header + `<div class="as-page-fleet-management"><h1>Fleet</h1><div class="row"><div class="col-md-9"><h2>Main</h2><div class="as-panel"><table><thead><tr>${Array.from({length:8}, () => '<th>Aircraft model</th>').join('')}</tr></thead><tbody>${rows}</tbody></table></div></div></div></div>` });
}
const flightRow = (id: string|number, origin: string, destination: string, depart: string, arrive: string, status = 'finished') => `<tr><td></td><td>AA ${id}</td><td><span>${origin}</span></td><td><span>${depart} UTC</span></td><td><span>${destination}</span></td><td><span>${arrive} UTC</span></td><td class="flightStatusPanel">${status}</td><td><a href="/action/info/flight?id=${id}">Details</a></td></tr>`;
function flights(t: TestContext, rows: string, data = {}) {
    const p = browser(t, { data, path: '/app/fleets/aircraft/123/1', html: header + `<h1><span>AA-123</span><span>A320</span></h1><div class="as-table-well"><table id="aircraft-flight-instances-table"><thead><tr>${Array.from({length:8}, () => '<th>Column</th>').join('')}</tr></thead><tbody>${rows}</tbody></table></div>` });
    Object.defineProperty(p.w.HTMLElement.prototype, 'innerText', { get() { return this.textContent; }, set(v) { this.textContent = v; }, configurable: true });
    return p;
}
const rows = flightRow(1, 'AAA', 'BBB', '08.09. 01:00', '08.09. 03:00') + flightRow(2, 'BBB', 'AAA', '08.09. 04:00', '08.09. 06:00', 'inflight');

test('manual fleet extraction reads native columns repeatedly without duplicating data', async t => {
    const p=fleet(t,aircraftRow(123,'AA-123'));
    p.load('content_fleetManagement.js');
    await until(()=>p.w.document.querySelector<HTMLSelectElement>('#aes-fleet-management-root select'));
    for(let i=0;i<2;i++) {
        p.w.document.querySelector<HTMLElement>('#aes-fleet-extract')!.click();
        await until(()=>!p.w.document.querySelector<HTMLButtonElement>('#aes-fleet-extract')!.disabled);
        const stored=p.saved[fleetKey].fleet;
        assert.equal(stored.length,1);
        assert.equal(stored[0].equipment,'A320');
        assert.equal(stored[0].age,2.5);
        assert.equal(stored[0].seatConfig,'100/10/0');
        assert.equal(p.w.document.querySelectorAll<HTMLElement>('.aes-fleet-extra-cell').length,3);
    }
    assert.equal(p.errors.length,0);
});

test('fleet extraction handles wrapped headings and a different layout column',async t=>{
    const p=fleet(t,aircraftRow(123,'AA-123'));
    p.w.$('.col-md-9').removeClass('col-md-9').addClass('col-md-12');
    p.w.$('h1').wrap('<header></header>');
    p.w.$('table').wrap('<div class="as-table-well"></div>');
    p.load('content_fleetManagement.js');
    await until(()=>p.w.document.querySelector<HTMLSelectElement>('#aes-fleet-management-root select'));
    assert.equal(p.saved[fleetKey].fleet[0].aircraftId,123);
    assert.equal(p.saved[fleetKey].fleet[0].fleet,'Main');
});

test('late fleet rows are collected and a replaced table refreshes stored data',async t=>{
    const other={aircraftId:9,registration:'OTHER',fleet:'Other'};
    const p=fleet(t,'',{[fleetKey]:{fleet:[other]}});
    p.load('content_fleetManagement.js');
    await until(()=>p.w.document.querySelector<HTMLElement>('#aes-fleet-extract'));
    assert.deepEqual(p.saved[fleetKey].fleet,[other]);
    p.w.$('tbody').html(aircraftRow(123,'AA-123'));
    await until(()=>p.saved[fleetKey].fleet.some((a: { aircraftId: number; })=>a.aircraftId===123));
    await until(()=>p.w.document.querySelector<HTMLSelectElement>('#aes-fleet-management-root select'));
    p.w.$('tbody').replaceWith('<tbody>'+aircraftRow(124,'AA-124','B737')+'</tbody>');
    await until(()=>p.saved[fleetKey].fleet.some((a: { aircraftId: number; })=>a.aircraftId===124));
    assert.deepEqual(p.saved[fleetKey].fleet.map((a: VMValue)=>a.aircraftId),[124,9]);
    assert.equal(p.saved[fleetKey].fleet[0].equipment,'B737');
    assert.equal(p.errors.length,0);
});

test('fleet merges registration-only aircraft, preserves other fleets and removes stale current rows', async t => {
    const p = fleet(t, aircraftRow(123, 'AA-123') + aircraftRow(null, 'AA-NEW'), { [fleetKey]: { fleet: [{ registration: 'AA-123', fleet: 'Main', hubOverride: 'CCC', extra: 'keep' }, {aircraftId: 9, registration:'OLD', fleet:'Other'}, {aircraftId:8, registration:'REMOVED',fleet:'Main'}, {fleet:'Other'}] } });
    p.load('content_fleetManagement.js');
    await until(() => p.w.document.querySelector<HTMLSelectElement>('#aes-fleet-management-root select'));
    const stored = p.saved[fleetKey].fleet;
    assert.equal(stored.length, 3);
    assert.equal(stored[0].aircraftId, 123);
    assert.equal(stored[0].extra, 'keep');
    assert.equal(stored[0].hubEffective, 'CCC');
    assert.equal(stored[0].age, 2.5);
    assert.equal(stored[0].maintenance, 95.5);
    assert.equal(stored[0].seatConfig, '100/10/0');
    assert.equal(stored[1].registration, 'AA-NEW');
    assert.equal(stored[1].aircraftId, null);
    assert.equal(stored[2].aircraftId, 9);
    assert.ok(stored.every((a: VMValue) => !('row' in a)));
});

test('fleet filters hide mismatched models and clear hidden aircraft selection', async t => {
    const p = fleet(t, aircraftRow(123, 'AA-123') + aircraftRow(124, 'AA-124', 'B737'));
    p.load('content_fleetManagement.js');
    await until(() => p.w.document.querySelector<HTMLSelectElement>('#aes-fleet-management-root select'));
    p.w.$('#aes-fleet-management-root select').first().val('A320').trigger('change');
    const aircraft = p.w.document.querySelectorAll<HTMLTableRowElement>('.aes-fleet-table tbody tr');
    assert.equal(aircraft[0].style.display, '');
    assert.equal(aircraft[1].style.display, 'none');
    assert.equal(aircraft[1].querySelector<HTMLInputElement>('input')!.checked, false);
    p.w.$('#aes-fleet-management-root button').filter((i: VMValue,e: VMValue)=>e.textContent==='Reset filters').trigger('click');
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(aircraft[1].style.display, '');
});

test('fleet refresh preserves active filters and disclosure state',async t=>{
    const p=fleet(t,aircraftRow(123,'AA-123')+aircraftRow(124,'AA-124','B737'));
    p.load('content_fleetManagement.js');
    await until(()=>p.w.document.querySelector<HTMLElement>('.aes-fleet-filters'));
    const d=p.w.document;
    assert.equal(d.querySelector<HTMLDialogElement>('.aes-fleet-filters')!.open,false);
    assert.equal(d.querySelector<HTMLDialogElement>('.aes-fleet-help')!.open,false);
    d.querySelector<HTMLDialogElement>('.aes-fleet-filters')!.open=true;
    p.w.$('#aes-fleet-filter-model').val('A320').trigger('change');
    d.querySelector<HTMLElement>('#aes-fleet-extract')!.click();
    await until(()=>!d.querySelector<HTMLButtonElement>('#aes-fleet-extract')!.disabled);
    assert.equal(d.querySelector<HTMLDialogElement>('.aes-fleet-filters')!.open,true);
    assert.equal(d.querySelector<HTMLInputElement>('#aes-fleet-filter-model')!.value,'A320');
    assert.match(d.querySelector<HTMLElement>('.aes-fleet-filter-count')!.textContent,/Showing 1 of 2/);
    assert.equal(d.querySelectorAll<HTMLTableRowElement>('.aes-fleet-table tbody tr')[1].style.display,'none');
    for(const select of d.querySelectorAll<HTMLSelectElement>('.aes-fleet-filter-grid select')) assert.equal(select.labels.length,1);
});

test('aircraft flights sum stored profits and preserve fleet HUB override', async t => {
    const p = flights(t, rows, { [fleetKey]: { fleet: [{aircraftId:123, hubOverride:'CCC', extra:'keep'}] }, paineflightInfo1: {flightId:1, money:{CM5:{Total:100}},date:'20260907',time:'00:00 UTC'}, paineflightInfo2: {flightId:2,money:{CM5:{Total:-20}},date:'20260908',time:'00:00 UTC'} });
    p.load('content_aircraftFlights.js');
    await until(() => p.w.document.querySelector<HTMLElement>('.aes-aircraft-flights-block'));
    assert.equal(p.saved.paineaircraftFlights123.profit, 80);
    assert.equal(p.saved.paineaircraftFlights123.profitFlights, 2);
    assert.equal(p.saved.paineaircraftFlights123.hubDetected, 'AAA');
    assert.equal(p.saved.paineaircraftFlights123.hubEffective, 'CCC');
    assert.equal(p.saved[fleetKey].fleet[0].extra, 'keep');
    assert.match(p.w.document.querySelector<HTMLElement>('.aes-aircraft-flights-sequence-cell')!.textContent, /Valid sequence/);
    assert.equal(p.w.document.querySelectorAll<HTMLElement>('.aes-aircraft-flights-extra-cell').length, 4);
});

test('aircraft sequence flags overlaps and airport discontinuity but excludes cancelled flights', async t => {
    const p = flights(t, flightRow(1,'AAA','BBB','31.12. 23:00','01.01. 01:00') + flightRow(2,'CCC','AAA','01.01. 00:30','01.01. 02:00') + flightRow(3,'','','bad','bad','cancelled'));
    p.load('content_aircraftFlights.js');
    await until(() => p.w.document.querySelector<HTMLElement>('.aes-aircraft-flights-block'));
    assert.match(p.w.document.querySelector<HTMLElement>('.aes-aircraft-flights-sequence-cell')!.textContent, /2 issues found.*2 checked/);
    assert.equal(p.w.document.querySelectorAll<HTMLElement>('.aes-aircraft-flights-sequence-issue-row').length, 2);
});

test('empty fleet placeholder removes only the current fleet', async t => {
    const p = fleet(t, '<tr><td colspan="8">No aircraft</td></tr>', { [fleetKey]: {fleet:[{aircraftId:1, fleet:'Main'}, {aircraftId:2, fleet:'Other'}]} });
    p.load('content_fleetManagement.js');
    await until(() => p.saved[fleetKey].fleet.length === 1);
    assert.equal(p.saved[fleetKey].fleet[0].aircraftId, 2);
});

test('failed fleet reads and writes do not report a successful update', async t => {
    for (const operation of ['get','set'] as const) {
        const original = {fleet:[{aircraftId:9, registration:'OLD',fleet:'Main'}]};
        const summary = {aircraftId:123,date:'20260908',time:'00:00 UTC',finishedFlights:1,totalFlights:1,profit:125,profitFlights:1};
        const p = fleet(t, aircraftRow(123,'AA-123'), {[fleetKey]:original,paineaircraftFlights123:summary});
        p.failures[operation] = 'Storage unavailable';
        p.load('content_fleetManagement.js');
        await until(() => p.errors.length);
        assert.deepEqual(p.saved[fleetKey], original);
        assert.match(p.w.document.querySelector<HTMLElement>('#aes-fleet-extract-status')!.textContent, /Fleet extraction failed/);
        assert.equal(p.w.document.querySelector<HTMLButtonElement>('#aes-fleet-extract')!.disabled, false);
        if (operation === 'get') assert.ok(!p.calls.some(c => c.values?.[fleetKey]));
        if (operation === 'set') assert.equal(p.w.$('.aes-fleet-extra-cell .good').last().prop('innerText'), '125');
        delete p.failures[operation];
        p.w.document.querySelector<HTMLElement>('#aes-fleet-extract')!.click();
        await until(()=>p.w.document.querySelector<HTMLSelectElement>('#aes-fleet-management-root select'));
        assert.equal(p.saved[fleetKey].fleet[0].aircraftId,123);
    }
});

test('malformed profit records and malformed flight links do not break the summary', async t => {
    const p = flights(t, rows + flightRow('bad','AAA','BBB','08.09. 08:00','08.09. 09:00'), {paineflightInfo1:{flightId:1,money:null},paineflightInfo2:{flightId:2,money:{CM5:{Total:'100'}},date:'20260908',time:'00:00 UTC'}});
    p.load('content_aircraftFlights.js');
    await until(() => p.w.document.querySelector<HTMLElement>('.aes-aircraft-flights-block'));
    assert.equal(p.saved.paineaircraftFlights123.totalFlights, 2);
    assert.equal(p.saved.paineaircraftFlights123.profit, 0);
    assert.equal(p.saved.paineaircraftFlights123.profitFlights, 0);
    assert.equal(p.errors.length, 0);
});

test('stored flight-plan HUB takes precedence and override can be saved and reset', async t => {
    const p = flights(t, rows, {[fleetKey]:{extra:'keep',fleet:[{aircraftId:123,hubOverride:'CCC'}]},paine42aircraftFlightPlanHub123:{type:'aircraftFlightPlanHub',aircraftId:123,hub:'DDD',counts:{DDD:5,bad:'invalid'}}});
    p.load('content_aircraftFlights.js');
    await until(() => p.w.document.querySelector<HTMLElement>('.aes-aircraft-flights-block'));
    assert.equal(p.saved.paineaircraftFlights123.hubDetected, 'DDD');
    assert.equal(p.saved.paineaircraftFlights123.hubDetectionSource, 'flightPlan');
    assert.deepEqual(p.saved.paineaircraftFlights123.hubCounts, {DDD:5});
    p.w.$('.aes-aircraft-flights-hub-input').val('bbb');
    p.w.$('button').filter((i: VMValue,e: VMValue) => e.textContent === 'Save HUB override').trigger('click');
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(p.saved[fleetKey].fleet[0].hubOverride, 'BBB');
    assert.equal(p.saved.paineaircraftFlights123.hubEffective, 'BBB');
    p.w.$('button').filter((i: VMValue,e: VMValue) => e.textContent === 'Reset to default').trigger('click');
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(p.saved.paineaircraftFlights123.hubEffective, 'DDD');
    assert.equal(p.saved[fleetKey].fleet[0].hubOverride, '');
    assert.equal(p.saved[fleetKey].extra, 'keep');
});

test('failed aircraft reads preserve the previous summary and failed HUB writes show no success', async t => {
    const p = flights(t, rows, {paineaircraftFlights123:{profit:777}});
    p.failures.get = 'Read failed';
    p.load('content_aircraftFlights.js');
    await until(() => p.errors.length);
    assert.deepEqual(p.saved.paineaircraftFlights123,{profit:777});
    assert.equal(p.w.document.querySelector<HTMLElement>('.aes-aircraft-flights-block'),null);
    const q = flights(t, rows, {[fleetKey]:{fleet:[{aircraftId:123,hubOverride:'CCC'}]}});
    q.load('modules/notification.js'); q.load('modules/notifications.js');
    q.load('content_aircraftFlights.js');
    await until(() => q.w.document.querySelector<HTMLElement>('.aes-aircraft-flights-block'));
    q.failures.set = 'Write failed';
    q.w.$('.aes-aircraft-flights-hub-input').val('BBB');
    q.w.$('button').filter((i: VMValue,e: VMValue) => e.textContent === 'Save HUB override').trigger('click');
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(q.saved[fleetKey].fleet[0].hubOverride,'CCC');
    assert.equal(q.w.document.querySelector<HTMLElement>('#aes-aircraft-hub-effective')!.textContent,'CCC');
    assert.doesNotMatch(q.w.document.querySelector<HTMLElement>('.feedbackPanel')!.textContent,/HUB override saved/);
    assert.match(q.w.document.querySelector<HTMLElement>('.feedbackPanel')!.textContent,/could not be read or saved/);
});

test('pending storage reads stop after the extension is disconnected in both modules', async t => {
    for (const [p, file, key] of [[fleet(t,aircraftRow(123,'AA-123')),'content_fleetManagement.js',fleetKey], [flights(t,rows),'content_aircraftFlights.js','paineaircraftFlights123']] as const) {
        let pending!: (...args: import("./support/fixtures.cts").VMValue[]) => void;
        const originalGet = p.w.chrome.storage.local.get;
        p.w.chrome.storage.local.get = (keys: VMValue, callback: Reply) => { pending = () => originalGet(keys,callback); };
        p.load(file);
        await until(() => pending);
        assert.equal(p.saved[key],undefined);
        delete p.w.chrome.runtime.id;
        pending();
        assert.equal(p.saved[key],undefined);
        assert.equal(p.w.document.querySelector<HTMLElement>('#aes-fleet-management-root select, .aes-aircraft-flights-block'),null);
    }
});

test('extraction fetches finished/inflight data without tabs and reports queue failures', async t => {
    const p = flights(t, rows + flightRow(3,'AAA','BBB','09.09. 01:00','09.09. 03:00','scheduled'));
    const opened: {op: string; url: string; kind: string}[] = [];
    const requests=(require('./support/read-pages.cts') as import('./support/read-pages.cts').API).install(p);
    const send=p.w.chrome.runtime.sendMessage;
    p.w.chrome.runtime.sendMessage = (message: {type: string; op: string; url: string; kind: string}, callback: (arg0: { ok: boolean; state: string; expires: number; error: string; }) => void) => { if(message.type!=='AES_PAGE_QUEUE') return send!(message,callback); if (message.op === 'enqueue') opened.push(message); callback({ok:opened.length === 1 || message.op === 'cancel', state:'running', expires:Date.now()+10000,error:'blocked'}); };
    p.w.open = () => null;
    p.load('content_aircraftFlights.js');
    await until(() => p.w.document.querySelector<HTMLElement>('.aes-aircraft-flights-block'));
    p.w.$('button').filter((i: VMValue,e: VMValue) => e.textContent === 'Extract finished flight data').trigger('click');
    await new Promise(resolve => setImmediate(resolve));
    await until(() => /Collected 1\/2/.test(p.w.document.querySelector<HTMLElement>('.aes-aircraft-flights-extract-status')!.textContent));
    assert.deepEqual(opened.map(m => m.url), ['https://paine.airlinesim.aero/action/info/flight?id=1','https://paine.airlinesim.aero/action/info/flight?id=2']);
    assert.ok(opened.every(m => m.kind === 'read'));
    assert.equal(requests.length,1);assert.equal(p.saved.paineflightInfo1.money.CM5.Total,100);
    assert.equal(p.saved.paineaircraftFlights123.profit,100);
    assert.equal(p.w.document.querySelector<HTMLButtonElement>('.aes-aircraft-flights-extract-btn')!.disabled,false);
});

test('legacy nullable HUB fields survive fleet refresh and valid profits are displayed', async t => {
    const other = {aircraftId:'9', registration:'OTHER',fleet:'Other',hubDetected:null,hubOverride:null,extra:'keep'};
    const p = fleet(t, aircraftRow(123,'AA-123'), {[fleetKey]:{fleet:[other]},paineaircraftFlights123:{aircraftId:123,date:'20260908',time:'00:00 UTC',finishedFlights:2,totalFlights:2,profit:80,profitFlights:2,hubDetected:'AAA',hubOverride:null}});
    p.load('content_fleetManagement.js');
    await until(() => p.w.document.querySelector<HTMLSelectElement>('#aes-fleet-management-root select'));
    assert.deepEqual(p.saved[fleetKey].fleet[1],other);
    assert.equal(p.saved[fleetKey].fleet[0].hubDetected,'AAA');
    assert.match(p.w.document.querySelector<HTMLTableSectionElement>('.aes-fleet-table tbody')!.textContent,/80/);
});

test('aircraft startup waits for profit and fleet reads before replacing a saved summary', async t => {
    const p = flights(t, rows, {paineaircraftFlights123:{profit:777},paineflightInfo1:{flightId:1,money:{CM5:{Total:100}},date:'20260908',time:'00:00 UTC'}});
    const pending: VMValue[] = [];
    const originalGet = p.w.chrome.storage.local.get;
    p.w.chrome.storage.local.get = (keys,callback) => { pending.push(() => originalGet(keys,callback)); };
    p.load('content_aircraftFlights.js');
    await until(() => pending.length);
    assert.equal(pending.length,1);
    assert.equal(p.saved.paineaircraftFlights123.profit,777);
    pending.shift()();
    await until(() => pending.length === 1);
    assert.equal(pending.length,1);
    assert.equal(p.saved.paineaircraftFlights123.profit,777);
    pending.shift()();
    p.w.chrome.storage.local.get=originalGet;
    while(pending.length) pending.shift()();
    await until(()=>p.saved.paineaircraftFlights123.profit===100);
    assert.equal(p.saved.paineaircraftFlights123.profit,100);
    assert.equal(p.saved.paineaircraftFlights123.profitFlights,1);
});

test('aircraft table reconciles extra columns after a native column-span update', async t => {
    const p = flights(t, rows);
    p.load('content_aircraftFlights.js');
    await until(() => p.w.document.querySelector<HTMLElement>('.aes-aircraft-flights-block'));
    const table = p.w.document.querySelector<HTMLTableElement>('#aircraft-flight-instances-table');
    const footer = p.w.document.createElement('tr');
    footer.innerHTML = '<td colspan="8">Totals</td>';
    table!.createTFoot().append(footer);
    await until(() => footer.cells[0].colSpan === 10);
    assert.equal(p.w.document.querySelectorAll<HTMLElement>('.aes-aircraft-flights-extra-header').length,2);
});

test('collection waits for summary persistence and refreshes profits without replacing the toolbar',async t=>{
    const p=flights(t,rows);(require('./support/read-pages.cts') as import('./support/read-pages.cts').API).install(p);
    p.load('content_aircraftFlights.js');
    await until(()=>p.w.document.querySelector<HTMLElement>('.aes-aircraft-flights-block'));
    const hub=p.w.document.querySelector<HTMLInputElement>('.aes-aircraft-flights-hub-input');hub!.value='XYZ';
    const set=p.w.chrome.storage.local.set;let finish!: (...args: import("./support/fixtures.cts").VMValue[]) => void;
    p.w.chrome.storage.local.set=(data,callback)=>data.paineaircraftFlights123?(finish=()=>set(data,callback)):set(data,callback);
    const button=[...p.w.document.querySelectorAll<HTMLButtonElement>('button')].find(b=>b.textContent==='Extract finished flight data');button!.click();
    await until(()=>finish);
    assert.equal(button!.disabled,true);
    assert.doesNotMatch(p.w.document.querySelector<HTMLElement>('.aes-aircraft-flights-extract-status')!.textContent,/Profit data refreshed/);
    finish();
    await until(()=>p.w.document.querySelector<HTMLElement>('.aes-aircraft-flights-extract-status')!.textContent.includes('Profit data refreshed'));
    assert.equal(p.saved.paineaircraftFlights123.profit,200);
    assert.equal(p.w.document.querySelector<HTMLInputElement>('.aes-aircraft-flights-hub-input'),hub);
    assert.equal(hub!.value,'XYZ');assert.equal(button!.disabled,false);
    assert.match(p.w.document.querySelector<HTMLTableElement>('.aes-aircraft-flights-table')!.textContent,/200/);
});

test('summary write failure cannot produce collection success and exposes error details',async t=>{
    const p=flights(t,rows);(require('./support/read-pages.cts') as import('./support/read-pages.cts').API).install(p);
    p.load('content_aircraftFlights.js');await until(()=>p.w.document.querySelector<HTMLElement>('.aes-aircraft-flights-block'));
    const set=p.w.chrome.storage.local.set;
    p.w.chrome.storage.local.set=(data,callback)=>{
        if(data.paineaircraftFlights123){p.w.chrome.runtime.lastError={message:'Summary unavailable'};callback!();p.w.chrome.runtime.lastError=null;return;}
        return set(data,callback);
    };
    [...p.w.document.querySelectorAll<HTMLButtonElement>('button')].find(b=>b.textContent==='Extract finished flight data')!.click();
    await until(()=>p.w.document.querySelector<HTMLElement>('.aes-aircraft-flights-extract-status')!.classList.contains('bad'));
    assert.match(p.w.document.querySelector<HTMLElement>('.aes-read-details')!.textContent,/Summary unavailable/);
    assert.doesNotMatch(p.w.document.querySelector<HTMLElement>('.aes-aircraft-flights-extract-status')!.textContent,/refreshed/);
});

test('fleet save reconnects after a closed message port without losing other fleet data',async t=>{
    const p=fleet(t,aircraftRow(123,'AA-123'),{[fleetKey]:{fleet:[{aircraftId:9,registration:'OTHER',fleet:'Other'}]}});
    const send=p.w.chrome.runtime.sendMessage;
    let requests=0;
    p.w.chrome.runtime.sendMessage=(message: { type: string; },reply: () => void)=>{
        if(message.type==='AES_RECORD_PATCH' && ++requests===1){
            p.w.chrome.runtime.lastError={message:'The message port closed before a response was received.'};
            reply();delete p.w.chrome.runtime.lastError;return;
        }
        send!(message,reply);
    };
    p.load('content_fleetManagement.js');
    await until(()=>p.w.document.querySelector<HTMLSelectElement>('#aes-fleet-management-root select'));
    assert.equal(requests,2);
    assert.deepEqual(p.saved[fleetKey].fleet.map((a: VMValue)=>a.aircraftId),[123,9]);
    assert.equal(p.errors.length,0);
});

test('an outdated background produces actionable recovery instructions and does not write locally',async t=>{
    const before={fleet:[{aircraftId:9,registration:'OTHER',fleet:'Other'}]};
    const p=fleet(t,aircraftRow(123,'AA-123'),{[fleetKey]:before});
    let requests=0;
    p.w.chrome.runtime.sendMessage=(message,reply)=>{
        if(message.type==='AES_RECORD_PATCH') requests++;
        p.w.chrome.runtime.lastError={message:'The message port closed before a response was received.'};
        reply();delete p.w.chrome.runtime.lastError;
    };
    p.load('content_fleetManagement.js');
    await until(()=>p.errors.length);
    assert.equal(requests,2);
    assert.match(String(p.errors.flat().join(' ')),/Reload AES on chrome:\/\/extensions/);
    assert.deepEqual(p.saved[fleetKey],before);
});

test('lost acknowledgement retries an already saved patch without duplicating aircraft',async t=>{
    const p=fleet(t,aircraftRow(123,'AA-123'));
    const send=p.w.chrome.runtime.sendMessage;
    let requests=0;
    p.w.chrome.runtime.sendMessage=(message: { type: string; },reply: () => void)=>{
        if(message.type==='AES_RECORD_PATCH' && ++requests===1){
            send!(message,()=>{
                p.w.chrome.runtime.lastError={message:'The message port closed before a response was received.'};
                reply();delete p.w.chrome.runtime.lastError;
            });return;
        }
        send!(message,reply);
    };
    p.load('content_fleetManagement.js');
    await until(()=>p.w.document.querySelector<HTMLSelectElement>('#aes-fleet-management-root select'));
    assert.equal(requests,2);assert.equal(p.saved[fleetKey].fleet.length,1);
});

test('fleet refresh retains unknown record metadata',async t=>{
    const p=fleet(t,aircraftRow(123,'AA-123'),{[fleetKey]:{fleet:[],extra:{keep:true}}});
    p.load('content_fleetManagement.js');
    await until(()=>p.w.document.querySelector<HTMLSelectElement>('#aes-fleet-management-root select'));
    assert.deepEqual(p.saved[fleetKey].extra,{keep:true});
    assert.equal(p.saved[fleetKey].fleet[0].aircraftId,123);
});

for (const locale of ['en','de','es','fr','hu','nl','pl','zh-TW','ja']) test(`${locale}: saved fleet count and undelivered explanation are translated`,async t=>{
    const messages=require('../extension/locales/'+locale+'.json');
    const p=fleet(t,Array.from({length:22},(_,i)=>aircraftRow(i ? 100+i : null,'AA-'+i)).join(''),{aesLanguage:locale});
    p.load('content_fleetManagement.js');await until(()=>p.w.document.querySelector<HTMLSelectElement>('#aes-fleet-management-root select'));
    const text=p.w.document.querySelector<HTMLElement>('#aes-fleet-management-root')!.textContent;
    assert.ok(text.includes(messages['Currently {0} aircrafts stored in memory.'].replace('{0}','22')),text);
    assert.ok(text.includes(messages['Undelivered aircraft are stored by registration and will be merged once AirlineSim assigns an aircraft ID.']),text);
    assert.equal(p.saved[fleetKey].fleet.length,22);
    assert.equal(p.saved[fleetKey].fleet[0].registration,'AA-0');
});

test('sequence validation translates summaries and issue details while preserving airport codes',async t=>{
    const p=flights(t,flightRow(1,'AAA','BBB','31.12. 23:00','01.01. 01:00')+flightRow(2,'CCC','AAA','01.01. 00:30','01.01. 02:00'),{aesLanguage:'zh-TW'});
    p.load('content_aircraftFlights.js');await until(()=>p.w.document.querySelector<HTMLElement>('.aes-aircraft-flights-sequence-cell'));
    const text=p.w.document.querySelector<HTMLElement>('.aes-aircraft-flights-sequence-cell')!.textContent;
    assert.ok(text.includes(require('../extension/locales/zh-TW.json')['{0} issues found'].replace('{0}','2')));
    assert.match(text,/BBB/);assert.match(text,/CCC/);assert.doesNotMatch(text,/overlap|mismatch|issues found/i);
});

test('aircraft profit and extraction controls survive startup summary and fleet save failures', async t => {
    for (const fleet of [[], [{aircraftId:123,hubOverride:'CCC'}]]) {
        const p = flights(t, rows, {
            [fleetKey]:{fleet},
            paineflightInfo1:{flightId:1,money:{CM5:{Total:125}},date:'20260908',time:'00:00 UTC'}
        });
        p.failures.set = 'Write failed';
        p.load('content_aircraftFlights.js');
        await until(() => p.w.document.querySelector('.aes-aircraft-flights-extract-btn'));
        assert.match(p.w.$('.aes-aircraft-flights-extra-cell').text(), /125/);
        assert.equal(p.saved.paineaircraftFlights123, undefined);
    }
});

test('a fleet redraw retains profit stored only in an older fleet record', async t => {
    const profit = {date:'20260908', time:'12:00 UTC', totalFlights:1, finishedFlights:1, profitFlights:1, profit:812};
    const p = fleet(t, aircraftRow(123, 'AA-123'), {[fleetKey]: {fleet:[{aircraftId:123, registration:'AA-123', fleet:'Main', profit}]}});
    p.load('content_fleetManagement.js');
    await until(() => p.w.$('.aes-fleet-extra-cell .good').last().prop('innerText') === '812');
    const native = p.w.document.querySelector('.as-page-fleet-management')!;
    const replacement = native.cloneNode(true) as Element;
    replacement.querySelector('#aes-fleet-management-root')!.remove();
    native.replaceWith(replacement);
    await until(() => replacement.querySelector('#aes-fleet-management-root select'));
    assert.equal(p.w.$('.aes-fleet-extra-cell .good').last().prop('innerText'), '812');
    assert.deepEqual(p.saved[fleetKey].fleet[0].profit, profit);
});

test('delayed flight rows and a replacement table bind the new records and live controls', async t => {
    const cached: Record<string, unknown> = {aircraftId:123, profit:777};
    const p = flights(t, '', {paineaircraftFlights123:cached, paineflightInfo2:{
        flightId:2, money:{CM5:{Total:95}}, date:'20260908', time:'01:00 UTC'
    }});
    p.w.$('h1').text('Aircraft: AA-123 / A320');
    p.w.$('table').unwrap();
    p.load('content_aircraftFlights.js');
    await until(() => p.w.document.querySelector('.aes-aircraft-flights-block'));
    assert.deepEqual(p.saved.paineaircraftFlights123, cached);
    p.w.$('tbody').last().append(rows);
    await until(() => p.saved.paineaircraftFlights123.profit === 95);
    assert.equal(p.saved.paineaircraftFlights123.registration, 'AA-123');
    const table = p.w.document.querySelector('#aircraft-flight-instances-table')!;
    const replacement = table.cloneNode(true) as Element;
    replacement.querySelector('tbody')!.innerHTML = flightRow(2,'BBB','AAA','08.09. 04:00','08.09. 06:00');
    table.replaceWith(replacement);
    await until(() => p.saved.paineaircraftFlights123.totalFlights === 1 && replacement.querySelector('.aes-aircraft-flights-extra-cell'));
    assert.match(replacement.textContent, /95/);
    assert.equal(p.w.document.querySelectorAll('.aes-aircraft-flights-block').length, 1);
});

test('a transient extension storage read failure does not require reinstallation or reload', async t => {
    const p = flights(t, rows, {paineflightInfo1:{flightId:1, money:{CM5:{Total:125}}, date:'20260908', time:'00:00 UTC'}});
    const read = p.w.chrome.storage.local.get;
    let interrupted = false;
    p.w.chrome.storage.local.get = (keys, callback) => {
        if (!interrupted && Array.isArray(keys) && keys.includes('paineflightInfo1')) {
            interrupted = true;
            p.failures.get = 'Temporary read failure';
            try { return read(keys, callback); } finally { delete p.failures.get; }
        }
        return read(keys, callback);
    };
    p.load('content_aircraftFlights.js');
    await until(() => p.w.document.querySelector('.aes-aircraft-flights-block'));
    assert.ok(interrupted);
    assert.equal(p.saved.paineaircraftFlights123.profit, 125);
});

test('fleet refresh uses the replacement rows when the native table changes during its read', async t => {
    const p = fleet(t, aircraftRow(123, 'AA-123'));
    const read = p.w.chrome.storage.local.get;
    let release: (() => void) | undefined;
    p.w.chrome.storage.local.get = (keys, callback) => {
        if (!release && Array.isArray(keys) && keys.includes(fleetKey)) {
            release = () => read(keys, callback);
            return;
        }
        return read(keys, callback);
    };
    p.load('content_fleetManagement.js');
    await until(() => release);
    p.w.$('tbody').html(aircraftRow(124, 'AA-124'));
    release!();
    await until(() => p.w.document.querySelector('#aes-fleet-management-root select'));
    assert.deepEqual(p.saved[fleetKey].fleet.map((a: {aircraftId:number}) => a.aircraftId), [124]);
    assert.equal(p.calls.filter(call => call.values?.[fleetKey]).length, 1);
});

test('a fleet read that crosses an airline change cannot write either airline’s fleet', async t => {
    const p = fleet(t, aircraftRow(123, 'AA-123'));
    const read = p.w.chrome.storage.local.get;
    p.w.chrome.storage.local.get = (keys, callback) => {
        if (Array.isArray(keys) && keys.includes(fleetKey)) {
            const script = p.w.document.querySelector('script')!;
            script.textContent = script.textContent!.replace('"fixedEnterpriseId":42', '"fixedEnterpriseId":77');
        }
        return read(keys, callback);
    };
    p.load('content_fleetManagement.js');
    await until(() => p.w.document.querySelector('#aes-fleet-extract-status.bad'));
    assert.equal(p.saved[fleetKey], undefined);
    assert.equal(p.saved.paine77aircraftFleet, undefined);
});

test('a known airline ID opens the fleet before the navbar name appears and preserves its saved name', async t => {
    const airline = {id:'42', name:'AES_Airlines', displayName:'AES Airlines', code:'AA'};
    const p = fleet(t, aircraftRow(123, 'AA-123'), {[fleetKey]:{airline, fleet:[]}});
    p.w.$('#header').empty();
    p.load('content_fleetManagement.js');
    await until(() => p.w.document.querySelector('#aes-fleet-management-root select'));
    assert.deepEqual(p.saved[fleetKey].airline, airline);
});

test('permanent failure reading flight profits keeps the previous data and shows copyable diagnostics', async t => {
    const p = flights(t, rows, {paineaircraftFlights123:{profit:777}});
    p.load('modules/startup-diagnostics.js');
    p.failures.get = 'Read failed';
    p.load('content_aircraftFlights.js');
    await until(() => p.w.document.querySelector('#aes-startup-error'));
    assert.match(p.w.$('#aes-startup-error').text(), /could not access saved data/);
    assert.match(p.w.$('#aes-startup-error').text(), /Copy diagnostics/);
    assert.equal(p.saved.paineaircraftFlights123.profit, 777);
});

test('aircraft summary retains its last value when the owner changes during a fleet read', async t => {
    const p = flights(t, rows, {paineaircraftFlights123:{profit:777}});
    const get = p.w.chrome.storage.local.get;
    let resume: (() => void) | undefined;
    p.w.chrome.storage.local.get = (keys, callback) => {
        if (Array.isArray(keys) && keys.includes(fleetKey)) resume = () => get(keys,callback);
        else return get(keys,callback);
    };
    p.load('content_aircraftFlights.js');
    await until(() => resume);
    const script = p.w.document.querySelector('script')!;
    script.textContent = script.textContent!.replace('"fixedEnterpriseId":42','"fixedEnterpriseId":77');
    resume!();
    await new Promise(resolve => setImmediate(resolve));
    assert.deepEqual(p.saved.paineaircraftFlights123,{profit:777});
    assert.equal(p.w.document.querySelector('.aes-aircraft-flights-block'),null);
});
