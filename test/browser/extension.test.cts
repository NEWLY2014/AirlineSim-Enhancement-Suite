import type { BrowserContext } from '@playwright/test';
import type { IncomingMessage,Server,ServerResponse } from 'node:http';
import type { VMValue } from '../support/fixtures.cts';

const { test } = (require('node:test') as typeof import('node:test'));
const assert: typeof import('node:assert/strict') = require('node:assert/strict');
const { chromium, expect } = (require('@playwright/test') as typeof import('@playwright/test'));
const { mkdtemp, rm, readFile } = (require('node:fs/promises') as typeof import('node:fs/promises'));
const { tmpdir } = (require('node:os') as typeof import('node:os'));
const { join, resolve } = (require('node:path') as typeof import('node:path'));
const {createServer} = (require('node:https') as typeof import('node:https'));
const {execFileSync} = (require('node:child_process') as typeof import('node:child_process'));

test('Chromium loads the extension runtime, exports real storage and injects the dashboard', { timeout: 60000 }, async t => {
    const profile = await mkdtemp(join(tmpdir(), 'aes-browser-'));
    const extension = resolve('build/extension');
    let context: BrowserContext;
    let server: Server<typeof IncomingMessage,typeof ServerResponse>;
    let releaseFirst!: () => void;
    const inventoryRequests: number[] = [];
    const priceRequests: number[] = [];
    const priceDispatches: VMValue[] = [];
    const firstGate = new Promise<void>(resolve => { releaseFirst = resolve; });
    t.after(async () => {
        releaseFirst();
        if (context) await context.close();
        if (server) {server.closeAllConnections(); await new Promise(resolve=>server.close(()=>resolve(undefined)));}
        await rm(profile, {recursive:true,force:true});
    });
    execFileSync('openssl',['req','-x509','-newkey','rsa:2048','-nodes','-keyout',join(profile,'key.pem'),'-out',join(profile,'cert.pem'),'-days','1','-subj','/CN=paine.airlinesim.aero'],{stdio:'ignore'});
    const fixture = `<script>window.frontendSettings = {"fixedEnterpriseId":42,"server":{"time":"2026-09-08T00:00:00Z"}};</script>
        <div id="header"><div><button aria-haspopup="menu"><span class="_name_test">AES Airlines</span><span class="_code_test">AA</span></button><div role="menubar"></div></div></div>
        <div class="bootstrap container-fluid"><h1>Dashboard</h1><div id="enterprise-dashboard"></div></div>`;
    const cabins=['Y','C','F','Cargo'];
    const prices=`<form class="pricing" method="post"><table><tbody>${cabins.map(c=>`<tr><td>${c}</td><td>100</td><td><input name="price${c}" value="100"></td><td></td><td>100</td></tr>`).join('')}</tbody></table><button name="submit-prices">Submit prices</button></form>`;
    const validation='<ul><li class="active">All Flight Numbers</li></ul><div><div><div><fieldset></fieldset><fieldset></fieldset><fieldset><div><input type="checkbox" checked><input type="checkbox" checked><input type="checkbox"><input type="checkbox"></div></fieldset></div></div></div>';
    const inventoryFixture=fixture+`<h2><a>AAA</a><a>BBB</a></h2><div class="container-fluid"><div class="row"><div class="col-md-10"><div><div class="as-panel">${prices}</div><div class="as-panel">${validation}</div><table id="inventory-table"><tbody><tr><td></td><td><a href="numbers/1">AA 100</a></td><td>08.09.</td><td></td><td></td><td>Y</td><td>100</td><td>80</td><td></td><td>100</td><td>finished</td></tr></tbody></table></div></div></div></div>`;
    const flightFixture=fixture+`<div id="privInf"></div><div id="flight-page"><ul><li class="active">Overview</li></ul></div>
        <table>${Array.from({length:5},()=>'<tr class="cm">'+'<td>100</td>'.repeat(6)+'</tr>').join('')}</table>`;
    server=createServer({key:await readFile(join(profile,'key.pem')),cert:await readFile(join(profile,'cert.pem'))},async(req,res)=>{
        if (req.url!!.startsWith('/app/com/inventory/')) {
            if (req.method === 'POST') priceRequests.push(Date.now());
            else {inventoryRequests.push(Date.now()); if (inventoryRequests.length <= 5) await firstGate;}
            if (req.url!!.endsWith('/RATE-LIMIT')) {
                res.writeHead(200,{'Content-Type':'text/html'});res.end('<title>Unexpected Error</title><h1>Unexpected Error</h1>');return;
            }
        }
        res.writeHead(200,{'Content-Type':'text/html'});req.resume();res.end(req.url!!.startsWith('/app/com/inventory/') ? inventoryFixture : req.url!!.startsWith('/action/info/flight') ? flightFixture : fixture);
    });
    await new Promise<void>(resolve=>server.listen(0,'127.0.0.1',resolve));
    const port=(server.address() as import('node:net').AddressInfo).port;
    // Chrome-created tabs can bypass Playwright routing on their first request.
    // Resolve every host to this local HTTPS fixture server instead.
    context = await chromium.launchPersistentContext(profile, {
        channel:'chromium',headless:true,ignoreHTTPSErrors:true,
        args:[`--disable-extensions-except=${extension}`,`--load-extension=${extension}`,
            `--host-resolver-rules=MAP * 127.0.0.1:${port}`,'--no-proxy-server','--ignore-certificate-errors'],
    });
    const worker = context.serviceWorkers()[0] || await context.waitForEvent('serviceworker');
    const id = new URL(worker.url()).host;
    // Record actual client dispatch separately from server receipt: network
    // scheduling can bunch arrivals even when the shared queue paces dispatch.
    await context.exposeBinding('recordPriceDispatch', (_source, event) => priceDispatches.push(event));
    await context.addInitScript(() => {
        document.addEventListener('submit', event => {
            // AES cancels the first native attempt in capture phase. Only the
            // authorized resubmission reaches this bubble-phase observer.
            if (event.target instanceof Element && event.target.matches('form.pricing') && !event.defaultPrevented) {
                void window.recordPriceDispatch({url:location.href,time:Date.now()});
            }
        });
    });
    await worker.evaluate(() => {
        globalThis.auditPageDispatches=[];
        const create=chrome.tabs.create.bind(chrome.tabs);
        chrome.tabs.create=((options: chrome.tabs.CreateProperties, callback?: (tab: chrome.tabs.Tab) => void)=>{
            globalThis.auditPageDispatches.push({url:options.url,time:Date.now()});
            return callback ? create(options,callback) : create(options);
        }) as typeof chrome.tabs.create;
    });
    assert.equal(await worker.evaluate(() => chrome.runtime.getManifest().version), require('../../extension/manifest.json').version);
    // A fresh profile's onInstalled handler writes the defaults asynchronously.
    // Wait for that write before replacing the settings with our pricing rule.
    await expect.poll(() => worker.evaluate(async () => 'settings' in await chrome.storage.local.get('settings')),
        {message: 'Fresh installation persisted its default settings'}).toBe(true);
    await worker.evaluate(async () => {
        await chrome.storage.local.clear();
        await chrome.storage.local.set({settings:{general:{defaultDashboard:'general'},schedule:{},invPricing:{autoAnalysisSave:0,autoPriceUpdate:0,autoClose:0,showReferenceRecommendation:1,historyTable:{showNow:1,showOnlyPricing:0,numberOfDates:'5'},recommendation:Object.fromEntries(['Y','C','F','Cargo'].map(c=>[c,{minPrice:60,maxPrice:200,steps:[{min:0,max:100,name:'Raise',step:10}]}]))}}, migrationSmoke:{preserve:true},
            paine42schedule:{type:'schedule',server:'paine',airline:{id:'42'},date:{'20260908':{schedule:Array.from({length:12},(_,i)=>({origin:'AAA',destination:'B'+i,od:'AAAB'+i,flightNumber:{100:{paxFreq:7,cargoFreq:0}}}))}}}});
    });
    const page = await context.newPage();
    const errors: string[] = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.goto(`chrome-extension://${id}/options.html`);
    await page.locator('#aes-backup-btn').waitFor();
    assert.equal(await page.evaluate(() => jQuery.fn.jquery), '4.0.0');
    assert.equal(await page.evaluate(() => typeof jQuery.fn.delay), 'function');
    const downloadReady = page.waitForEvent('download');
    await page.locator('#aes-backup-btn').click();
    const download = await downloadReady;
    const backup = JSON.parse(await readFile(await download.path(), 'utf8'));
    assert.deepEqual(backup.data.migrationSmoke, {preserve:true});
    await page.goto(`chrome-extension://${id}/popup.html`);
    const optionsReady = context.waitForEvent('page');
    await page.locator('#aes-openOptions-btn').click();
    const openedOptions = await optionsReady;
    await openedOptions.waitForURL(`chrome-extension://${id}/options.html`);
    await page.goto('https://paine.airlinesim.aero/app/enterprise/dashboard');
    const panel = page.locator('#aes-dashboard-root');
    await panel.evaluate(root => {
        root.setAttribute('data-redrawn', 'true');
        root.replaceChildren(...Array.from(root.children, child => child.cloneNode(true)));
    });
    await page.locator('#aes-dashboard-root:not([data-redrawn])').waitFor();
    // Exercise Chrome's actual toolbar popup while the Dashboard is the active tab.
    await page.bringToFront();
    await worker.evaluate(() => chrome.action.openPopup());
    await expect.poll(() => openedOptions.evaluate(() => {
        const [popup] = chrome.extension.getViews({type:'popup'});
        const status = popup?.document.getElementById('aes-page-status');
        const button = popup?.document.getElementById('aes-openOptions-btn');
        return status?.getBoundingClientRect().height && button?.getBoundingClientRect().width
            ? status.textContent : '';
    })).toBe('Connected. The AES menu is present.');
    await expect.poll(async () => {
        const copy = openedOptions.locator('#aes-copy-startup');
        await copy.evaluate(button => (button as HTMLElement).click());
        await expect(copy).toBeEnabled();
        const raw = await openedOptions.locator('#aes-startup-report').inputValue();
        return JSON.parse(raw).history.filter((entry: {detail?:string}) => entry.detail === 'toolbar')
            .map((entry: {event:string}) => entry.event);
    }).toEqual(['popup-script-start', 'popup-controls-ready', 'popup-status-ready']);
    await openedOptions.evaluate(() => chrome.extension.getViews({type:'popup'})[0]?.close());
    await page.locator('#aes-select-dashboard-main').selectOption('routeManagement');
    // Exercise the content-script sender/document identity and background CAS in Chrome.
    assert.equal(await worker.evaluate(async () => {
        for (let i = 0; i < 100; i++) {
            const settings = (await chrome.storage.local.get<import('../support/fixtures.cts').FixtureData>('settings')).settings;
            if (settings.general.defaultDashboard === 'routeManagement') return true;
            await new Promise(resolve => setTimeout(resolve, 20));
        }
        return false;
    }), true);
    await page.locator('#aes-select-dashboard-main').selectOption('general');
    await page.locator('#aes-div-dashboard-general').waitFor();
    assert.deepEqual(await worker.evaluate(async () => (await chrome.storage.local.get<import('../support/fixtures.cts').FixtureData>('migrationSmoke')).migrationSmoke), {preserve:true});
    await page.locator('#aes-select-dashboard-main').selectOption('routeManagement');
    const releaseClose = page.locator('.aes-release-notes-close');
    if (await releaseClose.count()) await releaseClose.click();
    const disclosure=page.locator('.aes-dashboard-disclosure').first();
    const expanded=await disclosure.getAttribute('aria-expanded');
    await disclosure.focus();await page.keyboard.press('Space');
    assert.equal(await disclosure.getAttribute('aria-expanded'),String(expanded!=='true'));
    await page.keyboard.press('Enter');assert.equal(await disclosure.getAttribute('aria-expanded'),expanded);
    await page.getByRole('button', {name:'Select first 10',exact:true}).click();
    await page.getByRole('button', {name:'Open inventory (max 10)',exact:true}).click();
    const waitUntil = async (check: () => unknown) => {
        for (let i=0;i<400;i++) {if(check()) return; await new Promise(resolve=>setTimeout(resolve,100));}
        throw new Error('Queue browser condition timed out');
    };
    assert.equal(await page.locator('#aes-table-routeManagement tbody input:checked').count(), 10);
    // Start the observation window once all five blocked requests have actually arrived.
    await waitUntil(()=>inventoryRequests.length>=5);
    await new Promise(resolve=>setTimeout(resolve,1700));
    assert.equal(inventoryRequests.length,5,'five loading tabs fill the queue; the sixth waits');
    releaseFirst();
    await waitUntil(()=>inventoryRequests.length===10);
    await page.getByText('Opened 10 pages.',{exact:true}).waitFor();
    const alignment=await page.locator('.aes-page-queue-status').evaluate(status=>{
        const text=status.getBoundingClientRect(),button=status.previousElementSibling!.getBoundingClientRect();
        return Math.abs((text.top+text.bottom)/2-(button.top+button.bottom)/2);
    });
    assert.ok(alignment<=1,'batch status is vertically centered with its button');
    const pageDispatches=await worker.evaluate(()=>globalThis.auditPageDispatches);
    assert.equal(pageDispatches.length,10);
    for(let i=1;i<pageDispatches.length;i++) assert.ok(pageDispatches[i].time-pageDispatches[i-1].time>=55,
        'page dispatches are paced: '+JSON.stringify({pageDispatches,inventoryRequests}));
    assert.equal(inventoryRequests.length,10);
    const inventoryPages=context.pages().filter(p=>p.url().includes('/app/com/inventory/'));
    await Promise.all(inventoryPages.slice(0,2).map(p=>p.locator('#aes-table-analysis').waitFor()));
    await expect(inventoryPages[0].locator('input[name="priceY"]')).toHaveValue('110');
    // One AES submission and one native submission must share the navigation queue.
    await inventoryPages[0].locator('#aes-btn-invPricing-apply-new-prices').click();
    await inventoryPages[1].locator('[name="submit-prices"]').click();
    await waitUntil(()=>priceRequests.length===2);
    await waitUntil(()=>priceDispatches.length===2);
    priceDispatches.sort((a,b)=>a.time-b.time);
    assert.equal(new Set(priceDispatches.map(event=>event.url)).size,2);
    const permits=await worker.evaluate(async()=>(await chrome.storage.session.get<import('../support/fixtures.cts').FixtureData>('aesPageQueueV1')).aesPageQueueV1.jobs
        .map(({kind,url,started}: {kind: string; url: string; started: number})=>({kind,url,started})));
    const timing={permits,pageDispatches,priceDispatches,inventoryRequests,priceRequests};
    t.diagnostic('Queue timing (permit / dispatch / server receipt): '+JSON.stringify(timing));
    const pricePermits=permits.filter((job: { kind: string; })=>job.kind==='price');
    assert.equal(pricePermits.length,2);
    for(const event of priceDispatches){
        const permit=pricePermits.find((job: VMValue)=>job.url===event.url);
        assert.ok(permit && event.time>=permit.started,'submission follows its permit: '+JSON.stringify(timing));
    }
    assert.ok(priceDispatches[0].time-pageDispatches.at(-1)!.time>=55,'price submission shares navigation spacing: '+JSON.stringify(timing));
    assert.ok(priceDispatches[1].time-priceDispatches[0].time>=55,'both price entry points share the same queue: '+JSON.stringify(timing));
    // tabs.create pages cannot reliably close themselves with window.close().
    await worker.evaluate(async()=>{
        const {settings}=await chrome.storage.local.get<import('../support/fixtures.cts').FixtureData>('settings');
        settings.invPricing.autoClose='1';settings.invPricing.autoPriceUpdate=0;
        await chrome.storage.local.set({settings,paine42AAABBBrouteAnalysis:{key:'paine42AAABBBrouteAnalysis',date:{'20260908':{
            data:{},pricingUpdated:0,pricingUpdatePending:{targetPrices:{Y:100},updateTime:'00:00'}
        }}}});
    });
    const nextPage=context.waitForEvent('page');
    await worker.evaluate(()=>chrome.tabs.create({url:'https://paine.airlinesim.aero/app/com/inventory/AAABBB',active:false}));
    const closing=await nextPage;
    if(!closing.isClosed()) await closing.waitForEvent('close');
    const confirmedRecord=await worker.evaluate(async()=>(await chrome.storage.local.get<import('../support/fixtures.cts').FixtureData>('paine42AAABBBrouteAnalysis')).paine42AAABBBrouteAnalysis);
    assert.equal(confirmedRecord.date['20260908'].pricingUpdated,1);
    assert.equal(confirmedRecord.date['20260908'].pricingUpdatePending,undefined);
    assert.deepEqual(errors, []);
    // A manually opened flight tab closes only after its financial record is saved.
    await worker.evaluate(async()=>{
        const {settings}=await chrome.storage.local.get<import('../support/fixtures.cts').FixtureData>('settings');
        settings.flightInfo={autoClose:'1'};await chrome.storage.local.set({settings});
    });
    const flightPage=await context.newPage();
    const flightClosed=flightPage.waitForEvent('close');
    await flightPage.goto('https://paine.airlinesim.aero/action/info/flight?id=42').catch(error=>{if(!flightPage.isClosed())throw error;});
    await flightClosed;
    assert.equal(await worker.evaluate(async()=>(await chrome.storage.local.get<import('../support/fixtures.cts').FixtureData>('paineflightInfo42')).paineflightInfo42.money.CM5.Total),100);
    // An HTTP 200 game error page must pause future operations from other tabs.
    const rejected=await context.newPage();
    await rejected.goto('https://paine.airlinesim.aero/app/com/inventory/RATE-LIMIT');
    assert.equal(await worker.evaluate(async()=>{
        for(let i=0;i<100;i++){
            const state=(await chrome.storage.session.get<import('../support/fixtures.cts').FixtureData>('aesPageQueueV1')).aesPageQueueV1;
            if(state.next>Date.now()+3000)return true;
            await new Promise(resolve=>setTimeout(resolve,20));
        }
        return false;
    }),true,'standalone Unexpected Error triggers a shared cooldown');
    const firstCooldown=await worker.evaluate(async()=>(await chrome.storage.session.get<import('../support/fixtures.cts').FixtureData>('aesPageQueueV1')).aesPageQueueV1.cooldownUntil);
    await rejected.reload();
    const repeatedCooldown=await worker.evaluate(async()=>(await chrome.storage.session.get<import('../support/fixtures.cts').FixtureData>('aesPageQueueV1')).aesPageQueueV1);
    assert.equal(repeatedCooldown.backoff,5000,'refreshing the error page must not multiply the backoff');
    assert.equal(repeatedCooldown.cooldownUntil,firstCooldown);
    // Keep the pause deterministic under slow CI before advancing it below.
    await worker.evaluate(async()=>{
        const {aesPageQueueV1:state}=await chrome.storage.session.get<import('../support/fixtures.cts').FixtureData>('aesPageQueueV1');
        state.cooldownUntil=state.next=Date.now()+30000;
        await chrome.storage.session.set({aesPageQueueV1:state});
    });
    await inventoryPages[2].locator('[name="submit-prices"]').click();
    await inventoryPages[2].locator('#aes-price-queue-status').filter({hasText:'Server cooldown until'}).waitFor();
    assert.equal(priceRequests.length,2,'prices must remain queued during the pause');
    const beforePause=inventoryRequests.length;
    await page.getByRole('button',{name:'Open inventory (max 10)',exact:true}).click();
    await new Promise(resolve=>setTimeout(resolve,1700));
    assert.equal(inventoryRequests.length,beforePause,'another tab cannot dispatch during the shared cooldown');
    assert.ok(await worker.evaluate(async()=>(await chrome.storage.session.get<import('../support/fixtures.cts').FixtureData>('aesPageQueueV1')).aesPageQueueV1.jobs.some((j: { state: string; })=>j.state==='queued')));
    // Advance the persisted deadline without waiting a real minute in the test.
    await worker.evaluate(async()=>{
        const {aesPageQueueV1:state}=await chrome.storage.session.get<import('../support/fixtures.cts').FixtureData>('aesPageQueueV1');
        state.cooldownUntil=state.next=Date.now()+700;
        await chrome.storage.session.set({aesPageQueueV1:state});
        for(const job of state.jobs.filter((j: VMValue)=>j.state==='queued')){
            await chrome.tabs.sendMessage(job.source,{type:'AES_PAGE_QUEUE_READY',id:job.id,notBefore:state.next,cooldownUntil:state.cooldownUntil},{documentId:job.document});
        }
    });
    await waitUntil(()=>priceRequests.length===3);
    assert.equal(priceRequests.length,3,'queued prices resume automatically after the cooldown');
});
