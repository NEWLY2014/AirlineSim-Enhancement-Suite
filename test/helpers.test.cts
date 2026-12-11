import type { VMValue } from './support/fixtures.cts';

const { test } = (require('node:test') as typeof import('node:test'));
const assert: typeof import('node:assert/strict') = require('node:assert/strict');
const { readFileSync } = (require('node:fs') as typeof import('node:fs'));
const { runInContext } = (require('node:vm') as typeof import('node:vm'));
const { JSDOM } = (require('jsdom') as typeof import('jsdom'));
const {coordinator,sender} = (require('./support/coordinator.cts') as import('./support/coordinator.cts').API);
const source = (file: string) => readFileSync(`${__dirname}/../build/extension/${file}`, 'utf8');
const header = `<div id="header"><div><button aria-haspopup="menu"><div><span class="_code_newhash_19">AES</span></div><div><span class="_name_newhash_46">AES Airlines</span><span>10,000,000 AS$</span></div></button><div role="menubar"><button role="menuitem">Airline</button></div></div></div>`;
const gen3Header = readFileSync(`${__dirname}/fixtures/gen3-enterprise-header.html`, 'utf8');
const settings = `<script>window.frontendSettings = {"fixedEnterpriseId":13150,"theme":"dark","server":{"time":"2026-09-08T00:43:12.858Z"}};</script>`;
const overview = `<div class="bootstrap container-fluid"><h1>Enterprises</h1><div><h2><span>Acacia Air</span></h2><div class="as-panel"><ul class="nav-tabs"><li class="tab0 active"><a href="./12685?tab=0">Overview</a></li><li><a href="./12685?tab=2">Facts and Figures</a></li></ul><div class="as-table-well"><table><tbody><tr><td>Name</td><td>Acacia Air</td></tr><tr><td>Code</td><td>YY</td></tr></tbody></table></div></div></div></div>`;
function page(html: string, path = '/app/info/enterprises/12685?tab=0') {
    const dom = new JSDOM(html, { url: `https://paine.airlinesim.aero${path}`, runScripts: 'outside-only', pretendToBeVisual: true });
    const w = dom.window as unknown as import('./support/fixtures.cts').TestWindow;
    const close = (require('./support/browser.cts') as import('./support/browser.cts').API).documentTeardown(w);
    const saved: Record<string, VMValue> = {settings:{invPricing:{recommendation:{Y:{steps:[],minPrice:50,maxPrice:200}}}}};
    Object.defineProperty(w.navigator, 'userAgent', {value:'Chrome/152.0'});
    const evaluate = (code: string) => runInContext(code, dom.getInternalVMContext());
    w.chrome = { runtime: { id: 'aes-test', getManifest: () => ({ version:'0.8.12', version_name:'0.8.12' }), getURL: p => p }, storage: { local: {
        clear() {}, remove() {},
        get(keys, callback) { const value = { ...saved }; if (callback) callback(value); else return Promise.resolve(value); },
        set(value, callback) { Object.assign(saved, value); if (callback) callback(); else return Promise.resolve(); }
    } } };
    const dispatch=coordinator(w.chrome), identity=sender(w.location.href);
    w.chrome.runtime.sendMessage=(message,reply)=>dispatch(message,identity,reply);
    evaluate(source('js/vendor/jquery-4.0.0.min.js'));
    evaluate(source('helpers.js') + '\nwindow.TestAES = AES; window.AES = AES;');
    evaluate(source('modules/read-only.js'));
    return { dom, w, aes: w.TestAES, saved, load: (file: string) => evaluate(source(file)), close };
}
const pause = (ms: number|undefined) => new Promise(resolve => setTimeout(resolve, ms));

test('long-task yielding uses the scheduler and retains a timer fallback',async()=>{
    const p=page(settings+header);
    try {
        let tasks=0;
        p.w.scheduler={postTask:async(callback: () => void,options: { priority: unknown; })=>{assert.equal(options.priority,'background');tasks++;callback()}};
        await p.aes.yieldToPage();assert.equal(tasks,1);
        let yields=0;
        p.w.scheduler={yield:async()=>{yields++}};
        await p.aes.yieldToPage();assert.equal(yields,1);
        delete p.w.scheduler;
        let ran=false;
        p.w.setTimeout(()=>ran=true,0);
        await p.aes.yieldToPage();assert.equal(ran,true);
    }finally{p.close();}
});

test('version ordering includes numbered betas without changing legacy ordering', () => {
    const p = page(settings + header);
    try {
        const ordered = ['0.6.4', '0.7.0a', '0.7.0d', '0.7.0', '0.8.13',
            '0.9.0-alpha', '0.9.0-beta', '0.9.0-beta.2', '0.9.0-beta.10', '0.9.0-rc.1', '0.9.0', '0.9.1'];
        for (let i = 0; i < ordered.length; i++) {
            for (let j = 0; j < ordered.length; j++) {
                assert.equal(p.aes.compareVersions(ordered[i], ordered[j]), Math.sign(i - j), `${ordered[i]} vs ${ordered[j]}`);
            }
        }
    } finally { p.close(); }
});

test('stable release notes page through consolidated history and back to the current release', () => {
    const p = page(settings + header);
    try {
        p.aes.runContentScript = () => {};
        p.w.HTMLDialogElement.prototype.showModal = function() { this.open = true; };
        p.w.HTMLDialogElement.prototype.close = function() { this.open = false; };
        p.load('modules/release-notes.js');
        runInContext("new ReleaseNotesDialog('0.9.3')", p.dom.getInternalVMContext());
        assert.equal(runInContext("Object.keys(AES_RELEASE_NOTES).some(version => version.startsWith('0.9.0-'))", p.dom.getInternalVMContext()), false);
        const d = p.w.document;
        const previous = d.querySelector<HTMLElement>('[aria-label="Previous release"]');
        const next = d.querySelector<HTMLButtonElement>('[aria-label="Next release"]');
        const version = () => d.querySelector<HTMLElement>('.aes-release-notes-page-indicator')!.textContent;
        assert.equal(version(), 'v0.9.3');
        assert.equal(next!.disabled, true);
        previous!.click();
        assert.equal(version(), 'v0.9.2');
        previous!.click();
        assert.equal(version(), 'v0.9.1');
        previous!.click();
        assert.equal(version(), 'v0.9.0');
        previous!.click();
        assert.equal(version(), 'v0.8.13');
        assert.ok(d.querySelector<HTMLElement>('.aes-release-notes-sections')!.textContent.length > 0);
        previous!.click();
        assert.equal(version(), 'v0.8.12');
        next!.click(); next!.click(); next!.click(); next!.click(); next!.click();
        assert.equal(version(), 'v0.9.3');
    } finally { p.close(); }
});

test('stable release dialog includes the complete Changelog since the previous stable version', () => {
    const p = page(settings + header);
    try {
        p.aes.runContentScript = () => {};
        p.w.HTMLDialogElement.prototype.showModal = function() { this.open = true; };
        p.w.HTMLDialogElement.prototype.close = function() { this.open = false; };
        p.load('modules/release-notes.js');
        runInContext("new ReleaseNotesDialog('0.9.0')", p.dom.getInternalVMContext());
        const d = p.w.document;
        const changelog = readFileSync(`${__dirname}/../CHANGELOG.md`, 'utf8');
        assert.doesNotMatch(changelog, /^## \[0\.9\.0-/m);
        const stable = changelog.split('## [0.9.0] - ')[1].split('\n## ')[0];
        const items = Array.from(stable.matchAll(/^- (.+)$/gm), match => match[1]);
        assert.deepEqual(Array.from(d.querySelectorAll('.aes-release-notes-sections li'), item => item.textContent), items);
        assert.match(d.querySelector('.aes-release-notes-sections')!.textContent!, /all nine game languages/);
        assert.match(d.querySelector('.aes-release-notes-sections')!.textContent!, /partial-failure counts/);
        assert.equal(d.querySelector('.aes-release-notes-page-indicator')!.textContent, 'v0.9.0');
        d.querySelector<HTMLElement>('[aria-label="Previous release"]')!.click();
        assert.equal(d.querySelector('.aes-release-notes-page-indicator')!.textContent, 'v0.8.13');
    } finally { p.close(); }
});

test('new header separates controlled airline from viewed competitor without a cache', () => {
    const p = page(settings + '<div id="header">' + gen3Header + '</div>' + overview);
    assert.equal(p.aes.getCurrentAirline().id, '13150');
    assert.equal(p.aes.getCurrentAirline().displayName, 'AES Airlines');
    assert.equal(p.aes.getCurrentAirline().code, 'AES');
    assert.equal(p.aes.getAirline().id, '12685');
    assert.equal(p.aes.getAirline().displayName, 'Acacia Air');
    assert.equal(p.aes.getAirline().code, 'YY');
    assert.equal(p.aes.getServerDate().date, '20260908');
    assert.equal(p.aes.getServerDate().time, '00:43 UTC');
    p.close();
});
test('Gen-3 custom logo and switcher results preserve the controlled airline', t => {
    const p = page(settings + '<div id="root">' + gen3Header + '</div>' + overview);
    t.after(() => p.close());
    const doc = p.w.document;
    doc.querySelector('[aria-label="Edit brand"]')!.innerHTML = '<img alt="Brand">';
    doc.body.insertAdjacentHTML('afterbegin','<div role="menu"><a href="/app/enterprise/dashboard?select=999">Other Air</a></div>');
    p.w.localStorage.setItem('paine_airlinesData', JSON.stringify({AES_Airlines:{id:'13150',code:'AES'}}));
    assert.equal(p.aes.getCurrentAirline().name, 'AES_Airlines');
    assert.equal(p.aes.getCurrentAirline().code, 'AES');
    assert.equal(p.aes.getCurrentAirline().id, '13150');
    p.w.localStorage.setItem('paine_airlinesData', JSON.stringify({AES_Airlines:{id:'999',code:'OLD'}}));
    assert.equal(p.aes.getCurrentAirline().code, '');
    assert.equal(p.aes.getCurrentAirline().code, '');
    doc.querySelector('._info_fixture')!.innerHTML = '<span class="_nameEmpty_fixture">no airline selected</span>';
    assert.equal(p.aes.getCurrentAirline().displayName, '');
});
test('operational pages use current airline, never title or unrelated links', () => {
    const p = page(settings + header + '<title>Inventory</title><a href="/app/info/enterprises/999">Other airline</a>', '/app/com/inventory/123');
    assert.equal(p.aes.getAirline().name, 'AES_Airlines');
    assert.equal(p.aes.getAirline().id, '13150');
    p.close();
});
test('legacy navigation and header-based container discovery remain supported', () => {
    const p = page(`<nav class="as-navbar-main"><ul class="navbar-nav"><li class="dropdown"><a class="name"><span>Legacy Air</span></a><ul class="dropdown-menu"><li><a href="/app/enterprise/dashboard?select=42"><span>Legacy Air</span></a></li></ul></li></ul></nav><div class="container-fluid"></div><div class="container-fluid"><h1>Settings</h1></div>`, '/app/enterprise/settings');
    assert.equal(p.aes.getCurrentAirline().id, '42');
    assert.equal(p.aes.getAirline().name, 'Legacy_Air');
    assert.ok((p.aes.getPageContainer() as HTMLElement).querySelector<HTMLElement>('h1'));
    p.close();
});
test('new header hydration delays content initialization and runs it only once', async () => {
    const p = page(settings + '<div id="header"></div>');
    let starts = 0;
    p.aes.runContentScript('content:test', () => { starts++; assert.equal(p.aes.getCurrentAirline().name, 'AES_Airlines'); }, { ready:false });
    assert.equal(starts, 0);
    p.w.document.getElementById('header')!.outerHTML = header;
    await pause(180);
    assert.equal(starts, 1);
    p.w.document.body.append(p.w.document.createElement('div'));
    await pause(150);
    assert.equal(starts, 1);
    p.close();
});
test('settings renders once in the single new content container', async () => {
    const p = page(settings + header + '<div class="bootstrap container-fluid"><h1>Settings</h1></div>', '/app/enterprise/settings');
    p.load('content_settings.js');
    await pause(50);
    assert.deepEqual(Object.keys(p.aes._reportedErrors || {}), []);
    assert.equal(p.w.document.querySelectorAll<HTMLElement>('#aes-settings-root').length, 1);
    assert.ok(p.w.document.querySelector<HTMLElement>('#aes-settings-root')!.textContent.includes('Inventory Pricing'));
    p.close();
});
test('competitor panel mounts in the new layout with correct owner data', async () => {
    const p = page(settings + header + overview);
    p.load('content_enterpriseOverview.js');
    await pause(50);
    assert.equal(p.w.document.querySelectorAll<HTMLElement>('#aes-panel-airline-competitive-monitoring').length, 1);
    assert.equal(p.aes._competitorPageData.ownerId, '13150');
    assert.equal(p.aes._competitorPageData.id, '12685');
    assert.equal(p.aes._competitorPageData.key, 'paine13150_12685competitorMonitoring');
    p.close();
});
test('menu works without Bootstrap JS, remounts after React replacement', async () => {
    const p = page(settings + header + overview);
    p.load('modules/aes-menu.js');
    p.load('modules/about-dialog.js');
    const d = p.w.document;
    const button = d.querySelector<HTMLButtonElement>('#aes-menu > button');
    assert.equal(d.querySelector<HTMLElement>('#aes-menu')!.parentElement!.getAttribute('role'), 'menubar');
    const native = d.querySelector<HTMLElement>('[role="menubar"] > [role="menuitem"]')!;
    native.dispatchEvent(new p.w.KeyboardEvent('keydown', {key:'ArrowRight', bubbles:true}));
    assert.equal(d.activeElement, button);
    button!.dispatchEvent(new p.w.KeyboardEvent('keydown', {key:'ArrowDown', bubbles:true}));
    assert.equal(d.activeElement, d.querySelector('#aes-menu-items [role="menuitem"]'));
    d.dispatchEvent(new p.w.KeyboardEvent('keydown', {key:'Escape'}));
    button!.click();
    assert.equal(button!.getAttribute('aria-expanded'), 'true');
    assert.equal(d.querySelector<HTMLElement>('#aes-menu-items')!.hidden, false);
    d.dispatchEvent(new p.w.KeyboardEvent('keydown', { key:'Escape' }));
    assert.equal(button!.getAttribute('aria-expanded'), 'false');
    button!.click();
    d.body.click();
    assert.equal(d.querySelector<HTMLElement>('#aes-menu-items')!.hidden, true);
    let shown = false;
    d.querySelector<HTMLDialogElement>('#aes-about-dialog')!.showModal = () => { shown = true; };
    d.querySelector<HTMLButtonElement>('#aes-menu-items button')!.click();
    assert.ok(shown);
    assert.equal(d.querySelector<HTMLElement>('#aes-about-dialog')!.tagName, 'DIALOG');
    d.getElementById('header')!.outerHTML = header;
    await pause(250);
    assert.equal(d.querySelectorAll<HTMLElement>('#aes-menu').length, 1);
    p.close();
});
test('menu starts when the existing header becomes a navigation target through attributes alone', async t => {
    const p = page('<div id="header"><div></div></div>');
    t.after(p.close);
    p.load('modules/aes-menu.js');
    const doc = p.w.document;
    const bar = doc.querySelector('#header > div')!;
    await pause(20);
    assert.equal(doc.getElementById('aes-menu'), null);
    bar.setAttribute('role', 'menubar');
    await Promise.resolve();
    const button = bar.querySelector<HTMLButtonElement>('#aes-menu > button');
    assert.ok(button);
    button.click();
    assert.equal(button.getAttribute('aria-expanded'), 'true');
    assert.equal(doc.querySelectorAll('#aes-menu').length, 1);
});

test('a new menu instance replaces inert markup left by an earlier instance', t => {
    const p = page(settings + header);
    t.after(p.close);
    const doc = p.w.document;
    const bar = doc.querySelector('[role="menubar"]')!;
    bar.insertAdjacentHTML('beforeend', '<div id="aes-menu"><button>AES</button></div>');
    const stale = doc.getElementById('aes-menu')!;
    p.load('modules/aes-menu.js');
    assert.equal(stale.isConnected, false);
    const toggle = bar.querySelector<HTMLButtonElement>('#aes-menu > button')!;
    toggle.click();
    assert.equal(toggle.getAttribute('aria-expanded'), 'true');
    assert.equal(doc.querySelectorAll('#aes-menu').length, 1);
});

test('menu remains valid inside legacy navbar lists', () => {
    const p = page('<nav class="as-navbar-main"><ul class="navbar-nav"><li>Database</li></ul></nav>');
    p.load('modules/aes-menu.js');
    assert.equal(p.w.document.querySelector<HTMLElement>('#aes-menu')!.tagName, 'LI');
    assert.ok(p.w.document.querySelector<HTMLElement>('#aes-menu')!.classList.contains('dropdown'));
    assert.ok(p.w.document.querySelector<HTMLElement>('#aes-menu-items')!.classList.contains('dropdown-menu'));
    assert.ok(p.w.document.querySelector<HTMLElement>('#aes-menu > a .caret'));
    assert.equal(p.w.document.querySelector<HTMLElement>('#aes-menu .aes-menu-icon'), null);
    const menu = p.w.document.querySelector<HTMLElement>('#aes-menu');
    const toggle = menu!.querySelector<HTMLElement>('a');
    menu!.dispatchEvent(new p.w.MouseEvent('mouseenter'));
    assert.equal(p.w.document.querySelector<HTMLElement>('#aes-menu-items')!.hidden, false);
    assert.equal(toggle!.getAttribute('aria-expanded'), 'true');
    menu!.dispatchEvent(new p.w.MouseEvent('mouseleave'));
    assert.equal(p.w.document.querySelector<HTMLElement>('#aes-menu-items')!.hidden, true);
    assert.equal(toggle!.getAttribute('aria-expanded'), 'false');
    assert.equal(menu!.classList.contains('open'), false);
    p.w.document.querySelector<HTMLElement>('#aes-menu > a')!.click();
    assert.ok(p.w.document.querySelector<HTMLElement>('#aes-menu')!.classList.contains('open'));
    assert.equal(p.w.document.querySelector<HTMLElement>('#aes-menu-items')!.hidden, false);
    p.close();
});
test('the portal menu works in the secondary navbar and follows a late main navbar', async t => {
    const p = page('<nav class="as-navbar-meta"><div id="as-navbar-meta-collapse">' +
        '<ul class="navbar-nav"><li>Database</li><li>Help</li></ul></div></nav>' +
        '<nav class="as-navbar-main"></nav>', '/action/portal/index');
    t.after(p.close);
    p.load('modules/aes-menu.js');
    const d = p.w.document;
    d.querySelector<HTMLElement>('#as-navbar-meta-collapse #aes-menu > a')!.click();
    assert.equal(d.getElementById('aes-menu-items')!.hidden, false);

    d.querySelector('.as-navbar-main')!.innerHTML = '<ul class="navbar-nav"><li>Fleet</li></ul>';
    await Promise.resolve();
    assert.equal(d.querySelectorAll('#aes-menu').length, 1);
    const button = d.querySelector<HTMLElement>('.as-navbar-main #aes-menu > a')!;
    button.click();
    assert.equal(button.getAttribute('aria-expanded'), 'true');
    d.dispatchEvent(new p.w.KeyboardEvent('keydown', { key: 'Escape' }));
    assert.equal(button.getAttribute('aria-expanded'), 'false');
});
test('notifications mount within new scoped game styles', () => {
    const p = page('<div class="bootstrap container-fluid"><h1>Test</h1></div>');
    p.load('modules/notification.js');
    p.load('modules/notifications.js');
    runInContext('new Notifications().add("Test", {duration:0});', p.dom.getInternalVMContext());
    assert.ok(p.w.document.querySelector<HTMLElement>('.bootstrap .feedbackPanel'));
    p.close();
});
test('dashboard waits for the new header and renders with the controlled airline', async () => {
    const p = page(settings + '<div id="header"></div><div class="bootstrap container-fluid"><h1>Dashboard</h1><div id="enterprise-dashboard"></div></div>', '/app/enterprise/dashboard');
    p.load('content_dashboard.js');
    await pause(30);
    assert.equal(p.w.document.querySelector<HTMLElement>('#aes-dashboard-root'), null);
    p.w.document.getElementById('header')!.outerHTML = header;
    await pause(180);
    assert.equal(p.w.document.querySelectorAll<HTMLElement>('#aes-dashboard-root').length, 1);
    assert.equal(p.saved.settings.general.dashboardFilterScopeKey, 'paine:13150');
    assert.deepEqual(Object.keys(p.aes._reportedErrors || {}), []);
    p.close();
});

test('waitForElement preserves selector, collection and legacy scalar readiness', t => {
    const p = page('<div id="ready"></div>');
    t.after(p.close);
    const element = p.w.document.getElementById('ready');
    for (const value of [element, [element], p.w.document.querySelectorAll<HTMLElement>('#ready'), p.w.$('#ready'), true, 1, 'AES Airlines']) {
        let received;
        p.aes.waitForElement(() => value, (target: VMValue) => { received = target; });
        assert.equal(received, value);
    }
    for (const value of [false, 0, '', null, undefined, [], p.w.$('.missing')]) {
        let called = false;
        const waiter = p.aes.waitForElement(() => value, () => { called = true; });
        assert.equal(called, false);
        waiter.disconnect();
    }
    let received;
    p.aes.waitForElement(['.missing', '#ready'], (value: VMValue) => { received = value; });
    assert.equal(received, element);
});

test('frontend settings retain theme and validate airline and clock fields', t => {
    const p = page(settings + header);
    t.after(p.close);
    assert.equal(p.aes.getFrontendSettings().theme, 'dark');
    p.w.frontendSettings = { fixedEnterpriseId: {}, theme: 'light', server: { time: [] }, extra: 42 };
    const parsed = p.aes.getFrontendSettings();
    assert.equal(parsed.fixedEnterpriseId, undefined);
    assert.equal(parsed.server, undefined);
    assert.equal(parsed.theme, 'light');
    assert.equal(parsed.extra, 42);
    assert.throws(() => p.aes.getServerDate(), /Unable to read/);
});

test('airline lookup accepts legacy numeric IDs and rejects malformed entries', t => {
    const p = page(header);
    t.after(p.close);
    p.w.localStorage.setItem('paine_airlinesData', JSON.stringify({ AES_Airlines: { id: 42, code: 'AA', extra: true } }));
    assert.equal(p.aes.getCurrentAirline().id, '42');
    assert.equal(JSON.parse(p.w.localStorage.getItem('paine_airlinesData')!).AES_Airlines.extra, true);
    p.w.localStorage.setItem('paine_airlinesData', JSON.stringify({ AES_Airlines: { id: {}, code: [] } }));
    assert.equal(p.aes.getCurrentAirline().id, null);
});

test('notification options retain duration and fade behavior without shadowing the native name', t => {
    const p = page('<div class="bootstrap container-fluid"></div>');
    t.after(p.close);
    const nativeNotification = p.w.Notification;
    p.load('modules/notification.js');
    p.load('modules/notifications.js');
    const timers: {fn: () => void; delay?: number}[] = [];
    p.w.setTimeout = (fn, delay) => { timers.push({ fn, delay }); return timers.length; };
    runInContext('new Notifications().add("Warning", {type:"warning", duration:100, fadeDuration:20});', p.dom.getInternalVMContext());
    const notification = p.w.document.querySelector<HTMLElement>('.feedbackPanelWARNING');
    assert.ok(notification);
    assert.equal(timers[0].delay, 100);
    timers[0].fn();
    assert.equal(notification.classList.contains('aes-notification-exit'), true);
    assert.equal(timers[1].delay, 20);
    timers[1].fn();
    assert.equal(notification.isConnected, false);
    assert.equal(p.w.Notification, nativeNotification);
});

test('date and numeric helpers preserve calculation results', t => {
    const p = page('');
    t.after(p.close);
    assert.equal(p.aes.getDateDiff(['20240301', '20240228']), 2);
    assert.equal(p.aes.getDateDiff(['20240228', '20240301']), -2);
    assert.equal(p.aes.formatDateStringWeek(212024), '21/2024');
    assert.equal(p.aes.cleanInteger('-2,000 AS$'), -2000);
    assert.equal(p.aes.cleanInteger(256), 256);
    assert.equal(p.aes.cleanInteger('Unavailable'), 0);
});

test('overlapping enterprise and schedule scripts initialize together in manifest order', async t => {
    const p = page(settings + header + overview.replace('tab0 active', 'tab3 active') + '<div class="flight-schedule"></div>', '/app/info/enterprises/12685?tab=3');
    t.after(p.close);
    p.load('content_flightSchedule.js');
    p.load('content_enterpriseOverview.js');
    await pause(50);
    assert.deepEqual(Object.keys(p.aes._reportedErrors), []);
    assert.equal(p.w.document.querySelectorAll<HTMLElement>('#aes-panel-schedule').length, 1);
    assert.equal(p.w.document.querySelectorAll<HTMLElement>('#aes-panel-airline-competitive-monitoring').length, 1);
    assert.equal(p.aes._competitorPageData.ownerAirline.id, '13150');
    assert.equal(p.aes._competitorPageData.id, '12685');
});

test('DOM readiness runs on mutation even when timer callbacks cannot run',async()=>{
    const p=page(settings+header);
    try {
        let started=0;
        p.w.setTimeout=()=>1;
        p.aes.waitForElement('.server-ready',()=>started++);
        const target=p.w.document.createElement('div');p.w.document.body.append(target);
        await Promise.resolve();assert.equal(started,0);
        target.className='server-ready';
        await Promise.resolve();assert.equal(started,1);
    }finally{p.close()}
});

test('an orphaned legacy version marker cannot suppress the only installed AES', t => {
    const p = page('<meta id="aes-page-control" data-owner="old-install" data-version="99.0.0">' + settings + header);
    t.after(p.close);
    p.load('modules/aes-menu.js');
    assert.equal(p.w.document.querySelectorAll('#aes-menu').length, 1);
    assert.equal(p.w.document.querySelector('[data-aes-owner]'), null);
});

test('notification removal follows animation completion without a second timer',async()=>{
    const p=page(settings+header);
    try {
        p.load('modules/notification.js');p.load('modules/notifications.js');
        let complete;const finished=new Promise<void>(resolve=>complete=resolve);
        p.w.Element.prototype.getAnimations=()=>[{finished}];
        const timers: {fn: () => void; delay?: number}[]=[];p.w.setTimeout=(fn,delay)=>{timers.push({fn,delay});return timers.length};
        runInContext('new Notifications().add("Warning",{duration:100,fadeDuration:20});',p.dom.getInternalVMContext());
        const element=p.w.document.querySelector<HTMLElement>('.feedbackPanelSUCCESS');
        timers[0].fn();assert.equal(element!.isConnected,true);
        assert.equal(timers.length,1);assert.equal(element!.style.animationDuration,'20ms');
        complete!();await new Promise(resolve=>setImmediate(resolve));assert.equal(element!.isConnected,false);
    }finally{p.close()}
});

test('notifications share separate persistent status and error announcers',async()=>{
    const p=page(settings+header);
    try {
        p.load('modules/notification.js');p.load('modules/notifications.js');
        runInContext('new Notifications().add("Saved",{duration:0});new Notifications().add("Failed",{type:"error",duration:0});',p.dom.getInternalVMContext());
        await pause(20);
        assert.equal(p.w.document.querySelector<HTMLElement>('.aes-announcement[role="status"]')!.textContent,'Saved');
        assert.equal(p.w.document.querySelector<HTMLElement>('.aes-announcement[role="alert"]')!.textContent,'Failed');
        runInContext('new Notifications().add("Saved again",{duration:0});',p.dom.getInternalVMContext());
        await pause(20);assert.equal(p.w.document.querySelectorAll<HTMLElement>('.aes-announcement').length,2);
        assert.equal(p.w.document.querySelector<HTMLElement>('.aes-announcement[role="status"]')!.textContent,'Saved again');
    }finally{p.close()}
});

test('owned regions declare AES language without replacing explicit child languages or game language',()=>{
    const p=page(settings+header);
    try {
        p.w.document.documentElement.lang='de';
        runInContext('AESI18n.locale=()=>"ja";',p.dom.getInternalVMContext());
        const root=p.w.document.createElement('div');root.innerHTML='<span lang="en">English release note</span>';
        p.aes.setElementLanguage(root);assert.equal(root.lang,'ja');assert.equal((root.firstChild as HTMLElement).lang,'en');
        p.aes.setElementLanguage(root.firstChild);assert.equal((root.firstChild as HTMLElement).lang,'en');
        assert.equal(p.w.document.documentElement.lang,'de');
        p.load('modules/notification.js');p.load('modules/notifications.js');
        runInContext('new Notifications().add("Saved",{duration:0});',p.dom.getInternalVMContext());
        assert.equal(p.w.document.querySelector<HTMLElement>('.feedbackPanelSUCCESS')!.lang,'ja');
        assert.equal(p.w.document.querySelector<HTMLElement>('.aes-announcement')!.lang,'ja');
    }finally{p.close()}
});

test('reduced motion retains notification reading time and skips the dismissal animation',()=>{
    const p=page(settings+header);
    try {
        p.load('modules/notification.js');p.load('modules/notifications.js');
        p.w.matchMedia=()=>({matches:true});const timers: {fn: () => void; delay?: number}[]=[];
        p.w.setTimeout=(fn,delay)=>{timers.push({fn,delay});return timers.length};
        runInContext('new Notifications().add("Saved",{duration:5000});',p.dom.getInternalVMContext());
        const element=p.w.document.querySelector<HTMLElement>('.feedbackPanelSUCCESS');
        assert.equal(element!.isConnected,true);assert.equal(timers[0].delay,5000);
        timers[0].fn();assert.equal(element!.isConnected,false);assert.equal(timers.length,1);
    }finally{p.close()}
});

test('airline identity from the live page remains usable when the site cache rejects writes', t => {
    const p = page(settings + header + overview);
    t.after(() => p.close());
    p.w.Storage.prototype.setItem = () => { throw new p.w.DOMException('Quota exceeded', 'QuotaExceededError'); };
    assert.equal(p.aes.getCurrentAirline().id, '13150');
    assert.equal(p.aes.getAirline().id, '12685');
});

test('a slow native target can recover after its startup warning, exactly once', async t => {
    const p = page(settings + header);
    t.after(() => p.close());
    let warnings = 0, starts = 0;
    p.aes.waitForElement('#slow', () => starts++, {timeout:10, onTimeout:() => warnings++});
    await pause(25);
    assert.equal(warnings, 1);
    p.w.document.body.insertAdjacentHTML('beforeend','<main id="slow"></main>');
    await pause(5);
    p.w.document.getElementById('slow')!.remove();
    p.w.document.body.insertAdjacentHTML('beforeend','<main id="slow"></main>');
    await pause(5);
    assert.equal(starts, 1);
});

test('Gen-3 dialogs follow the active theme including changes after hydration', t => {
    const p = page(settings);
    t.after(() => p.close());
    for (const theme of ['light', 'classic', 'dark']) {
        p.w.document.documentElement.dataset.theme = theme;
        assert.equal(p.aes.getGameTheme(), theme);
    }
    delete p.w.document.documentElement.dataset.theme;
    assert.equal(p.aes.getGameTheme(), 'dark');
});

test('DS search mounts shared tools after hydration and header replacement', async t => {
    const {browser, until} = require('./support/browser.cts') as import('./support/browser.cts').API;
    const p = browser(t, {
        path:'/distribution-system/trips',
        html:'<html lang="de" data-theme="light"><body><div id="root"></div></body></html>',
        data:{aesLanguage:'en', aesReleaseNotesSeenVersion:'0.8.13'}
    });
    p.load('modules/aes-menu.js');
    p.load('modules/release-notes.js');
    const d = p.w.document, root = d.getElementById('root')!;
    const toggle = () => d.querySelector<HTMLButtonElement>('#aes-menu .dropdown-toggle')!;
    for (let mount = 0; mount < 2; mount++) {
        root.innerHTML = gen3Header;
        await until(toggle);
        assert.equal(d.querySelectorAll('#aes-menu').length, 1);
        toggle().click();
        const shortcut = new p.w.KeyboardEvent('keydown', {key:'k', ctrlKey:true, bubbles:true, cancelable:true});
        d.dispatchEvent(shortcut);
        assert.equal(shortcut.defaultPrevented, false);
        assert.equal(toggle().getAttribute('aria-expanded'), 'false');
    }
    toggle().click();
    assert.doesNotMatch(d.querySelector('#aes-menu-items')!.textContent, /Release notes/i);
    root.insertAdjacentHTML('afterend', '<div role="dialog" data-swipe-direction="right"><button><div aria-hidden="true" data-variant="warning">v6.14.1</div></button></div>');
    await until(() => d.querySelector('.aes-drawer-version'));
    d.querySelector<HTMLButtonElement>('.aes-drawer-version')!.click();
    assert.ok(d.querySelector('#aes-release-notes-dialog.aes-release-notes-theme-light'));
    assert.equal(p.saved.aesGameLanguage, 'de');
});
