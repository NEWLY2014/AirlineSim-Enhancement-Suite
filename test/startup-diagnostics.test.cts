import type { TestContext } from 'node:test';
import type { Listener, MockRuntime } from './support/fixtures.cts';

const {test}=(require('node:test') as typeof import('node:test'));
const assert: typeof import('node:assert/strict') = require('node:assert/strict');
const {readFileSync}=(require('node:fs') as typeof import('node:fs'));
const {JSDOM}=(require('jsdom') as typeof import('jsdom'));
const source=readFileSync('build/extension/modules/startup-diagnostics.js','utf8');
function page(t: TestContext,lang='en',onMessage?: MockRuntime['onMessage']){
 const dom=new JSDOM(`<html lang="${lang}"><body><main>Game</main></body></html>`,{url:'https://paine.airlinesim.aero/app/enterprise/dashboard?secret=hidden#private',runScripts:'outside-only'});
 t.after(()=>dom.window.close());const w=dom.window as unknown as import('./support/fixtures.cts').TestWindow;
 w.chrome={runtime:{id:'aes',getManifest:()=>({version:'0.9.0.10'}),getURL:p=>'chrome-extension://aes/'+p,onMessage},storage:{local:{get(){},set(){},remove(){},clear(){}}}};
 w.eval(source);return w;
}
test('missing helpers render independently, deduplicate and retain dismissal',t=>{
 const w=page(t);w.AESStartup.check();w.AESStartup.check();
 assert.equal(w.document.querySelectorAll<HTMLElement>('#aes-startup-error').length,1);
 assert.match(w.document.body.textContent,/shared components/);
 w.document.querySelectorAll<HTMLButtonElement>('button')[2].click();w.AESStartup.check();
 assert.equal(w.document.querySelector<HTMLElement>('#aes-startup-error'),null);
});
test('diagnostics omit query and fragment and copy only on click',async t=>{
 const w=page(t);let copied;
 Object.defineProperty(w.navigator,'clipboard',{value:{writeText:async (text: string)=>{copied=text;}}});
 w.history.replaceState(null, '', '/app/enterprise/dashboard;jsessionid=pageSession?secret=hidden#private');
 w.AESStartup.report('dashboard',new w.Error('Failed https://paine.airlinesim.aero/app/test;jsessionid=errorSession?token=secret#fragment'));
 assert.equal(copied,undefined);w.document.querySelectorAll<HTMLButtonElement>('button')[1].click();await Promise.resolve();
 const d=JSON.parse(copied!);assert.equal(d.page,'https://paine.airlinesim.aero/app/enterprise/dashboard');
 assert.doesNotMatch(copied!, /pageSession|errorSession|jsessionid/i);assert.ok(!copied!.includes('secret'));assert.ok(!copied!.includes('fragment'));assert.equal(d.sharedComponentsAvailable,false);
});
test('copy rejection offers a selectable readonly fallback',async t=>{
 const w=page(t,'zh-TW');w.AESStartup.check();
 assert.match(w.document.body.textContent,/共用元件/);
 w.document.querySelectorAll<HTMLButtonElement>('button')[1].click();await Promise.resolve();
 const field=w.document.querySelector<HTMLInputElement>('textarea');assert.ok(field!.readOnly);assert.match(field!.value,/AES_STARTUP_SHARED/);
});

test('copied storage errors retain the failure and database filename without exposing the profile path', async t => {
    const failures = [
        [String.raw`IO error: C:\Users\Private Name\AppData\Local\Google\Chrome\User Data\Default\Local Extension Settings\example\LOCK: Access is denied.`, 'LOCK', 'Access is denied'],
        ['Corruption: not an sstable (footer too short): /Users/private-user/Library/Application Support/Chromium/Default/Local Extension Settings/example/000003.ldb', '000003.ldb', 'not an sstable']
    ];
    for (const [message, file, reason] of failures) {
        const w = page(t);
        let copied = '';
        Object.defineProperty(w.navigator, 'clipboard', {value:{writeText:async (value: string) => { copied = value; }}});
        const error = new w.Error(message);
        w.AESStartup.report('storage', error, w.AESStartup.classify(error));
        w.document.querySelectorAll<HTMLButtonElement>('button')[1].click();
        await Promise.resolve();
        const result = JSON.parse(copied);
        assert.equal(result.code, 'AES_STARTUP_STORAGE');
        assert.equal(result.page, 'https://paine.airlinesim.aero/app/enterprise/dashboard');
        assert.ok(result.error.includes('[profile]/' + file) && result.error.includes(reason));
        assert.doesNotMatch(copied, /private name|private-user|AppData|Application Support|secret=/i);
    }
});
test('all supported languages have independent startup translations',t=>{
 for(const lang of ['de','es','fr','hu','nl','pl','zh-TW','ja']){
 const w=page(t,lang);w.AESStartup.check();assert.ok(!w.document.body.textContent.includes('shared components are unavailable'),lang);
 }
});
test('only extension errors are reported and healthy helpers stay quiet',t=>{
 const w=page(t);const logs:unknown[][]=[];w.AES={writeLog:(...args:unknown[])=>logs.push(args)};w.AESStartup.check();assert.equal(w.document.querySelector<HTMLElement>('#aes-startup-error'),null);
 w.dispatchEvent(new w.ErrorEvent('error',{filename:'https://paine.airlinesim.aero/game.js',message:'game error'}));
 assert.equal(w.document.querySelector<HTMLElement>('#aes-startup-error'),null);
 w.dispatchEvent(new w.ErrorEvent('error',{filename:'chrome-extension://aes/content_dashboard.js',error:new w.Error('boom')}));
 assert.match(w.document.body.textContent,/feature could not start/);
 w.dispatchEvent(new w.ErrorEvent('error',{filename:'chrome-extension://aes/content_dashboard.js',error:new w.Error('boom')}));
 assert.deepEqual(logs,[['error','content_dashboard.js','boom']]);
});
test('recognized failure categories and unavailable storage',t=>{
 const w=page(t);assert.equal(w.AESStartup.classify(new w.Error('Extension context invalidated.')),'updated');
 assert.equal(w.AESStartup.classify('Dashboard insertion target #enterprise-dashboard was not found'),'target');
 w.AES=function(){};Reflect.deleteProperty(w.chrome,'storage');w.AESStartup.check();assert.match(w.document.body.textContent,/saved data/);
});

test('recognizes extension storage backend failures without misclassifying site storage or network errors', t => {
    const w = page(t);
    for (const message of [
        'Corruption: not an sstable (footer too short)',
        'IO error: /example/Local Extension Settings/example/LOCK: Access denied',
        'chrome.storage.local.set: QUOTA_BYTES quota exceeded'
    ]) assert.equal(w.AESStartup.classify(new w.Error(message)), 'storage', message);
    for (const message of [
        'Failed to fetch', 'IO error: request timed out', 'Access is denied',
        "Failed to execute 'setItem' on 'Storage': Setting the value exceeded the quota."
    ]) assert.equal(w.AESStartup.classify(new w.Error(message)), undefined, message);
});

test('returning to a disconnected tab offers a manual reload and preserves the game form', t => {
    for (const event of ['focus', 'pageshow', 'visibilitychange']) {
        const w = page(t);
        w.document.body.innerHTML = '<main><input value="unfinished"></main>';
        Object.defineProperty(w.document, 'visibilityState', {value:'visible'});
        const target = event === 'visibilitychange' ? w.document : w;
        target.dispatchEvent(new w.Event(event));
        assert.equal(w.document.getElementById('aes-startup-error'), null);
        Reflect.deleteProperty(w.chrome, 'runtime');
        target.dispatchEvent(new w.Event(event));
        target.dispatchEvent(new w.Event(event));
        assert.equal(w.document.querySelectorAll('#aes-startup-error').length, 1);
        assert.match(w.document.body.textContent, /Reload this page to reconnect/);
        assert.equal(w.document.querySelector<HTMLInputElement>('input')?.value, 'unfinished');
    }
});

test('an invalidated runtime explains generic API errors from an extension script', t => {
    const w = page(t);
    w.chrome.runtime.getManifest = () => { throw new w.Error('Extension context invalidated.'); };
    w.dispatchEvent(new w.ErrorEvent('error', {
        filename:'chrome-extension://aes/helpers.js',
        error:new w.TypeError("Cannot read properties of undefined (reading 'id')")
    }));
    assert.match(w.document.body.textContent, /Reload this page to reconnect/);
});

test('a disconnected tab replaces an earlier feature error but respects dismissal of the reload notice', t => {
    const w = page(t);
    w.AESStartup.report('fleet', new w.Error('Missing table'), 'target');
    assert.match(w.document.body.textContent, /page area/);
    Reflect.deleteProperty(w.chrome, 'runtime');
    w.dispatchEvent(new w.Event('focus'));
    w.AESStartup.targetReady('fleet');
    assert.equal(w.document.querySelectorAll('#aes-startup-error').length, 1);
    assert.match(w.document.body.textContent, /Reload this page to reconnect/);
    w.document.querySelectorAll<HTMLButtonElement>('button')[2].click();
    w.dispatchEvent(new w.Event('focus'));
    assert.equal(w.document.getElementById('aes-startup-error'), null);
});

test('only the extension popup and options page can request the current startup status', t => {
    let receive!: Listener;
    const w = page(t, 'en', {addListener: fn => { receive = fn; }});
    const popup = {id:'aes', url:'chrome-extension://aes/popup.html'};
    const query = (sender = popup, type = 'AES_STARTUP_STATUS') => {
        let result: unknown;
        receive({type}, sender, reply => { result = structuredClone(reply); });
        return result;
    };
    assert.equal(query({...popup, id:'other'}), undefined);
    assert.equal(query({...popup, url:'chrome-extension://aes/other.html'}), undefined);
    assert.equal(query({...popup, url:'https://paine.airlinesim.aero/app/example'}), undefined);
    assert.equal(query(popup, 'AES_OTHER'), undefined);
    const worker = {...popup, url:'chrome-extension://aes/background.js'};
    assert.equal(query(popup, 'AES_HISTORY_PING'), undefined);
    assert.deepEqual(query(worker, 'AES_HISTORY_PING'), {phase:'not-started'});
    const initial = {
        version:'0.9.0.10', readyState:w.document.readyState, sharedComponentsAvailable:false,
        storageInterfaceAvailable:true, preferenceReadStatus:undefined, serverErrorDocument:false, menuMounted:false, failureCode:null
    };
    // The document URL in this fixture includes a private query and fragment.
    const {recent, ...optionsStatus} = query({...popup, url:'chrome-extension://aes/options.html'}) as Record<string, unknown> & {recent:{stage:string; at:number}[]};
    assert.deepEqual(recent.map(entry => entry.stage), ['script-start']);
    assert.ok(Number.isFinite(recent[0].at));
    assert.deepEqual(optionsStatus, {...initial, features:{content_dashboard:{stage:'not-started', retries:0, timeouts:0}}, dashboardPhase:'not-started', dashboardTargetPresent:false, dashboardPanelPresent:false, dashboardSelectorPresent:false, menuOwnedByCurrentInstance:null, menuTriggerHasLayout:false, menuHasLayout:false, menubarPresent:false});
    assert.deepEqual(query(), initial);
    w.AESStartup.featureStage('content_dashboard', 'target-ready');
    w.AESStartup.featureRead('content_dashboard', 'retrying', true);
    w.AESStartup.featureRead('content_dashboard', 'ok');
    w.AESStartup.featureStage('unknown-private-storage-key', 'failed');
    const recovered = query({...popup, url:'chrome-extension://aes/options.html'}) as {features:unknown};
    assert.deepEqual(recovered.features, {
        content_dashboard:{stage:'target-ready', lastRead:'ok', retries:1, timeouts:1}
    });
    assert.deepEqual(query(), initial);
    w.AESStartup.setDashboardPhase('reading-settings');
    w.AESStartup.setDashboardPhase('settings-failed');
    w.AESStartup.setDashboardPhase('settings-failed');
    assert.deepEqual(query(worker, 'AES_HISTORY_PING'), {phase:'settings-failed'});
    const failedRead = query({...popup, url:'chrome-extension://aes/options.html'}) as {dashboardPhase:string; recent:{stage:string}[]};
    assert.equal(failedRead.dashboardPhase, 'settings-failed');
    assert.deepEqual(failedRead.recent.map(entry => entry.stage), ['script-start','dashboard-reading-settings','dashboard-settings-failed']);
    assert.deepEqual(query(), initial);
    const gamePage = readFileSync('build/extension/modules/game-page.js', 'utf8');
    w.AESGamePage = w.eval(gamePage + '\nAESGamePage');
    assert.deepEqual(query(), initial);
    w.document.title = 'Unexpected Error - AirlineSim';
    assert.deepEqual(query(), {...initial, serverErrorDocument:true});
    w.document.title = 'Dashboard - AirlineSim';
    w.AESStartup.check();
    assert.deepEqual(query(), {...initial, failureCode:'AES_STARTUP_SHARED'});
    const menu = w.document.createElement('div');
    menu.id = 'aes-menu';
    w.document.body.append(menu);
    w.AESStartup.registerMenuProbe((candidate: Element) => candidate === menu);
    const optionsSender = {...popup, url:'chrome-extension://aes/options.html'};
    const optionsMenu = () => (query(optionsSender) as {menuOwnedByCurrentInstance:boolean}).menuOwnedByCurrentInstance;
    assert.equal(optionsMenu(), true);
    menu.replaceWith(menu.cloneNode(true));
    assert.equal(optionsMenu(), false);

    w.AES = function() {};
    w.AESI18n = {preferenceReadStatus:'error'};
    Reflect.deleteProperty(w.chrome, 'storage');
    assert.deepEqual(query(), {...initial, sharedComponentsAvailable:true, storageInterfaceAvailable:false, preferenceReadStatus:'error',
        menuMounted:true, failureCode:'AES_STARTUP_SHARED'});
});
