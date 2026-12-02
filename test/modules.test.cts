const { test } = (require('node:test') as typeof import('node:test'));
const assert: typeof import('node:assert/strict') = require('node:assert/strict');
const { browser, until, snapshot } = (require('./support/browser.cts') as import('./support/browser.cts').API);
const frontend = '<script>window.frontendSettings = {"theme":"light","server":{"time":"2026-09-08T00:43:12Z"}};</script>';

test('release dialog follows theme, paginates and records the displayed version on opening', async t => {
    const p = browser(t, { html: frontend + '<footer id="footer"><span id="version">v1.2.3</span></footer>' });
    p.load('modules/release-notes.js');
    const dialog = p.w.document.querySelector<HTMLDialogElement>('#aes-release-notes-dialog');
    assert.ok(dialog!.classList.contains('aes-release-notes-theme-light'));
    assert.equal(dialog!.tagName, 'DIALOG');
    assert.equal(dialog!.open, true);
    assert.equal(dialog!.getAttribute('aria-labelledby'), dialog!.querySelector<HTMLElement>('.modal-title')!.id);
    assert.match(dialog!.querySelector<HTMLElement>('.modal-title')!.textContent, /0\.8\.13/);
    await until(() => p.saved.aesReleaseNotesSeenVersion === '0.8.13');
    const [previous, next] = dialog!.querySelectorAll<HTMLButtonElement>('.aes-release-notes-page-button');
    assert.equal(next.disabled, true);
    previous.click();
    assert.match(dialog!.querySelector<HTMLElement>('.modal-title')!.textContent, /0\.8\.12/);
    next.click();
    assert.match(dialog!.querySelector<HTMLElement>('.modal-title')!.textContent, /0\.8\.13/);
    p.w.document.dispatchEvent(new p.w.KeyboardEvent('keydown', { key: 'Escape' }));
    await until(()=>p.saved.aesReleaseNotesSeenVersion === '0.8.13');
    assert.equal(p.saved.aesReleaseNotesSeenVersion, '0.8.13');
    assert.equal(dialog!.isConnected, false);
    assert.equal(p.w.document.body.classList.contains('modal-open'), false);
    assert.equal(p.w.document.querySelector<HTMLElement>('#aes-footer-version')!.nextElementSibling!.id, 'version');
    p.w.document.querySelector<HTMLElement>('.aes-footer-version-link')!.click();
    assert.ok(p.w.document.querySelector<HTMLElement>('#aes-release-notes-dialog'));
});

test('release footer finds explicit elements and plain version text without duplicate links', t => {
    for (const html of ['<nav class="as-navbar-bottom"><div data-version="1.2.3">1.2.3</div></nav>',
        '<footer id="footer">Game version v1.2.3</footer>']) {
        const p = browser(t, { html, data: { aesReleaseNotesSeenVersion: '0.8.13' } });
        p.load('modules/release-notes.js');
        assert.equal(p.w.document.querySelector<HTMLElement>('#aes-release-notes-dialog'), null);
        assert.ok(p.w.document.querySelector<HTMLElement>('#aes-footer-version'));
        p.run('addReleaseNotesFooterLink()');
        assert.equal(p.w.document.querySelectorAll<HTMLElement>('#aes-footer-version').length, 1);
    }
});

test('Gen-3 inserts the AES version next to the native drawer button after a delayed render', async t => {
    const p = browser(t, {html: '<div id="header"></div>', data: {aesReleaseNotesSeenVersion: '0.8.13'}});
    p.load('modules/release-notes.js');
    const doc = p.w.document;
    const portal = doc.createElement('div');
    portal.innerHTML = '<div role="dialog" data-swipe-direction="right"><button>v1.2.3</button><div><button><div data-variant="warning" aria-hidden="true"></div></button></div></div>';
    doc.body.append(portal);
    const badge = portal.querySelector('[data-variant]')!;
    badge.append('v6.14.1-snapshot.9604');
    const button = badge.parentElement!;
    await until(() => !!button.nextElementSibling);
    assert.equal(button.nextElementSibling!.textContent, 'AES: v0.8.13');
    assert.equal(portal.querySelectorAll('.aes-drawer-version').length, 1);
    portal.remove();
    const replacement = portal.cloneNode(true) as HTMLElement;
    replacement.querySelector('.aes-drawer-version')!.remove();
    doc.body.append(replacement);
    await until(() => !!replacement.querySelector('button + .aes-drawer-version'));
    replacement.querySelector<HTMLElement>('.aes-drawer-version')!.click();
    assert.ok(doc.querySelector<HTMLDialogElement>('#aes-release-notes-dialog')?.open);
});

test('Paradise stable version is plain text, with an independent AES button directly below it', async t => {
    const p = browser(t, {html: '<div id="header"></div>', data: {aesReleaseNotesSeenVersion: '0.8.13'}});
    p.load('modules/release-notes.js');
    const doc = p.w.document;
    const drawer = doc.createElement('div');
    drawer.setAttribute('role', 'dialog');
    drawer.dataset.swipeDirection = 'right';
    drawer.innerHTML = '<div><button type="button" class="_item_elg3y_35">v6.14.1</button></div>';
    doc.body.append(drawer);
    const native = drawer.querySelector('button')!;
    let nativeClicks = 0;
    native.onclick = () => nativeClicks++;
    await until(() => !!native.nextElementSibling);
    const aes = native.nextElementSibling as HTMLButtonElement;
    assert.equal(aes.textContent, 'AES: v0.8.13');
    assert.ok(aes.classList.contains(native.className));
    assert.equal(aes.childElementCount, 0);
    native.click();
    assert.equal(nativeClicks, 1);
    assert.equal(doc.querySelector('#aes-release-notes-dialog'), null);
    aes.click();
    assert.ok(doc.querySelector<HTMLDialogElement>('#aes-release-notes-dialog')?.open);
    assert.equal(nativeClicks, 1);
});

test('an AES update opens its notes once and leaves a plain version button beside the AS indicator', async t => {
    const html = '<div role="dialog" data-swipe-direction="right"><button><span data-active>v6.14.1</span></button></div>';
    const first = browser(t, {html, data: {aesReleaseNotesSeenVersion: '0.8.12'}});
    first.load('modules/release-notes.js');
    assert.ok(first.w.document.querySelector('#aes-release-notes-dialog[open]'));
    await until(() => first.saved.aesReleaseNotesSeenVersion === '0.8.13');
    const next = browser(t, {html, data: first.saved});
    next.load('modules/release-notes.js');
    const doc = next.w.document;
    assert.equal(doc.querySelector('#aes-release-notes-dialog'), null);
    const as = doc.querySelector('[data-active]')!.parentElement!;
    const aes = as.nextElementSibling as HTMLButtonElement;
    assert.equal(aes.textContent, 'AES: v0.8.13');
    assert.equal(aes.childElementCount, 0);
    aes.click();
    assert.ok(doc.querySelector('#aes-release-notes-dialog[open]'));
    assert.ok(as.querySelector('[data-active]'));
});

const orsHtml = `<div class="ors-result"><div class="as-panel"><div class="as-table-well"><table class="table"><tbody>
<tr><th>Route</th><th class="rating">Rating</th></tr>
<tr class="totals"><td>A-B</td><td class="rating"><img title="Rating: 80"></td></tr>
<tr><td>A-C</td><td class="aircraft"><img title="Comfort: -5"></td></tr>
<tr class="totals"><td>A-D</td><td class="rating"><img title="Rating: 65"></td></tr>
</tbody></table></div></div></div><nav class="navigation"><a href="#next">Next</a></nav>`;

test('ORS keeps rating numbers, differences and maximum across navigation', t => {
    const p = browser(t, { html: orsHtml });
    p.w.localStorage.setItem('tmp_ors_maxRating', '90');
    p.load('modules/onlineReservationSystem/onlineReservationSystem.js');
    assert.equal(p.w.localStorage.getItem('tmp_ors_maxRating'), null);
    assert.deepEqual(Array.from(p.w.document.querySelectorAll<HTMLElement>('.aes-text-left'), el => el.textContent), ['80', '-5', '65']);
    assert.deepEqual(Array.from(p.w.document.querySelectorAll<HTMLElement>('.totals .aes-ors-difference'), el => el.textContent), ['10', '25']);
    p.w.document.querySelector<HTMLElement>('.navigation a')!.click();
    assert.equal(p.w.localStorage.getItem('tmp_ors_maxRating'), '90');
});

const flightHtml = frontend + `<div class="bootstrap container-fluid"><h1>Flight</h1><div id="privInf"></div>
<div id="flight-page"><ul><li class="active">Overview</li></ul></div>
<table><tr class="cm"><td>1,000 AS$</td><td>200 AS$</td><td>300 AS$</td><td>1500</td><td>0</td><td>1500</td></tr>
<tr class="cm"><td>-200 AS$</td><td>0</td><td>0</td><td>-200</td><td>-50</td><td>-250</td></tr>${Array.from({length:3},()=>'<tr class="cm">'+Array.from({length:6},()=>'<td>0</td>').join('')+'</tr>').join('')}</table></div>`;

test('flight info saves financial columns under the existing key and renders them', async t => {
    const p = browser(t, { html: flightHtml, path: '/action/info/flight?id=42', data: { settings: { flightInfo: { autoClose: 0 } } } });
    p.load('modules/notification.js');
    p.load('modules/notifications.js');
    p.load('modules/flightInfo/flightInfo.js');
    await until(() => p.w.document.querySelector<HTMLTableElement>('.aes-table'));
    assert.deepEqual(p.saved.paineflightInfo42, { server: 'paine', flightId: 42, type: 'flightInfo', date: '20260908', time: '00:43 UTC',
        money: { CM1: { Y: 1000, C: 200, F: 300, PAX: 1500, Cargo: 0, Total: 1500 },
            CM2: { Y: -200, C: 0, F: 0, PAX: -200, Cargo: -50, Total: -250 },
            ...Object.fromEntries(['CM3','CM4','CM5'].map(key=>[key,{Y:0,C:0,F:0,PAX:0,Cargo:0,Total:0}])) } });
    assert.equal(p.w.document.querySelectorAll<HTMLTableRowElement>('.aes-table tbody tr').length, 5);
    assert.equal(p.errors.length, 0);
});

test('private flight information starts when the financial tab becomes active',async t=>{
    const html=flightHtml.replace('<li class="active">Overview</li>','<li>Overview</li><li class="active">Other tab</li>');
    const p=browser(t,{html,path:'/action/info/flight?id=42'});
    p.load('modules/notification.js');p.load('modules/notifications.js');p.load('modules/flightInfo/flightInfo.js');
    const tabs=p.w.document.querySelectorAll('#flight-page li');
    assert.equal(Object.hasOwn(p.saved,'paineflightInfo42'),false);
    tabs[1].classList.remove('active');tabs[0].classList.add('active');
    await until(()=>p.w.document.querySelector('.aes-table'));
    assert.equal(p.saved.paineflightInfo42.money.CM2.Total,-250);
    assert.equal(p.errors.length,0);
});

const inventoryHtml = `<div class="col-md-10"><div><div class="as-panel"></div><div class="as-panel">
<ul><li class="active">All Flight Numbers</li></ul><div><div><div>
<fieldset></fieldset><fieldset></fieldset><fieldset><div>
<input type="checkbox" checked><input type="checkbox" checked><input type="checkbox"><input type="checkbox">
</div></fieldset></div><div><div class="layout-col-md-3">
<fieldset><label>Economy<input type="checkbox" checked></label><label>Business<input type="checkbox" checked></label></fieldset>
<fieldset><label>First<input type="checkbox"></label><label>Second<input type="checkbox" checked></label><label>Third<input type="checkbox" checked></label></fieldset>
<fieldset><div><label>Min</label><select><option selected>0</option></select></div><div><label>Max</label><select><option selected>100</option></select></div></fieldset>
</div></div></div></div></div></div></div>`;

test('inventory validation retains selection rules and reports missing controls', t => {
    const p = browser(t, { html: inventoryHtml });
    p.load('modules/inventory/validation.js');
    let result = snapshot(p.run('new Validation()'));
    assert.equal(result.valid, true);
    assert.deepEqual(result.errors, []);
    p.w.document.querySelector<HTMLInputElement>('input')!.checked = false;
    result = snapshot(p.run('new Validation()'));
    assert.equal(result.valid, false);
    assert.ok(result.errors.some((message: string|string[]) => message.includes('Airport Pair')));
    p.w.document.body.replaceChildren();
    result = snapshot(p.run('new Validation()'));
    assert.equal(result.valid, false);
    assert.ok(result.errors.some((message: string|string[]) => message.includes('layout might have changed')));
});

test('Escape closes the release dialog while its acknowledgement is pending', t => {
    const p = browser(t, { html: frontend });
    p.run('AESPersistence.set = () => new Promise(() => {})');
    p.load('modules/release-notes.js');
    assert.ok(p.w.document.querySelector('#aes-release-notes-dialog[open]'));
    p.w.document.dispatchEvent(new p.w.KeyboardEvent('keydown', {key:'Escape'}));
    assert.equal(p.w.document.getElementById('aes-release-notes-dialog'), null);
});

test('dismissed release dialog removes its keyboard handlers', async t => {
    const p = browser(t, { html: frontend });
    p.load('modules/release-notes.js');
    assert.ok(p.w.document.querySelector<HTMLElement>('#aes-release-notes-dialog'));
    p.w.document.querySelector<HTMLButtonElement>('.aes-release-notes-close')!.click();
    await until(() => p.saved.aesReleaseNotesSeenVersion === '0.8.13');
    const writes = p.calls.length;
    p.w.document.dispatchEvent(new p.w.KeyboardEvent('keydown', { key: 'Escape' }));
    assert.equal(p.calls.length, writes);
    assert.equal(p.saved.aesReleaseNotesSeenVersion, '0.8.13');
    assert.equal(p.w.document.querySelector<HTMLElement>('#aes-release-notes-dialog'), null);
});

test('ORS ignores a corrupt saved maximum instead of displaying NaN', t => {
    const p = browser(t, { html: orsHtml });
    p.w.localStorage.setItem('tmp_ors_maxRating', 'corrupt');
    p.load('modules/onlineReservationSystem/onlineReservationSystem.js');
    assert.deepEqual(Array.from(p.w.document.querySelectorAll<HTMLElement>('.totals .aes-ors-difference'), el => el.textContent), ['0', '15']);
});

test('flight info rejects invalid IDs and reports save failures', async t => {
    for (const id of ['', '-1', '42oops', '9007199254740992']) {
        const p = browser(t, { html: flightHtml, path: `/action/info/flight?id=${id}` });
        p.load('modules/notification.js');
        p.load('modules/notifications.js');
        p.load('modules/flightInfo/flightInfo.js');
        await until(() => p.errors.length > 0);
        assert.equal(Object.keys(p.saved).some(key => key.includes('flightInfo')), false);
    }
    const p = browser(t, { html: flightHtml, path: '/action/info/flight?id=42' });
    p.failures.set = 'Storage unavailable';
    p.load('modules/notification.js');
    p.load('modules/notifications.js');
    p.load('modules/flightInfo/flightInfo.js');
    await until(() => p.errors.length > 0);
    assert.equal(p.saved.paineflightInfo42, undefined);
    assert.ok(p.w.document.querySelector<HTMLElement>('.feedbackPanelERROR'));
});

test('flight info rejects incomplete financial data without overwriting saved data', async t => {
    const p = browser(t, { html: flightHtml.replace('<td>-250</td>', ''), path: '/action/info/flight?id=42',data:{paineflightInfo42:{keep:true}} });
    p.load('modules/notification.js');
    p.load('modules/notifications.js');
    p.load('modules/flightInfo/flightInfo.js');
    await until(() => p.errors.length);
    assert.equal(p.w.document.querySelector<HTMLTableElement>('.aes-table'),null);
    assert.deepEqual(p.saved.paineflightInfo42,{keep:true});
});

test('flight info saves and renders profitable flights with explicit positive signs',async t=>{
    const html=flightHtml.replaceAll('1,000 AS$','+1,000 AS$').replaceAll('<td>1500</td>','<td>+1,500 AS$</td>');
    const p=browser(t,{html,path:'/action/info/flight?id=42',data:{settings:{flightInfo:{autoClose:0}}}});
    p.load('modules/notification.js');p.load('modules/notifications.js');p.load('modules/flightInfo/flightInfo.js');
    await until(()=>p.w.document.querySelector<HTMLTableElement>('.aes-table'));
    assert.equal(p.saved.paineflightInfo42.money.CM1.Y,1000);
    assert.equal(p.saved.paineflightInfo42.money.CM1.Total,1500);
    assert.equal(p.saved.paineflightInfo42.money.CM2.Total,-250);
    assert.equal(p.errors.length,0);
});

for(const outcome of ['success','disabled','page-changed','close-error','save-error'])test(`flight auto-close follows confirmed save and separates ${outcome}`,async t=>{
    const p=browser(t,{html:flightHtml,path:'/action/info/flight?id=42',data:{settings:{flightInfo:{autoClose:'1'}}}});
    const send=p.w.chrome.runtime.sendMessage;let closes=0;
    p.w.chrome.runtime.sendMessage=(message,reply)=>{
        if(message.type==='AES_CLOSE_TAB') {
            closes++;assert.equal(message.kind,'flightInfo');assert.ok(p.saved.paineflightInfo42);
            reply(outcome==='success' ? {ok:true} : outcome==='close-error' ? {ok:false,error:'Tab strip is locked'} : {ok:false,reason:outcome});
            return;
        }
        send!(message,reply);
    };
    if(outcome==='save-error')p.failures.set='Disk full';
    p.load('modules/notification.js');p.load('modules/notifications.js');p.load('modules/flightInfo/flightInfo.js');
    await until(()=>p.w.document.querySelector('.aes-table'));
    assert.equal(closes,outcome==='save-error' ? 0 : 1);
    if(outcome==='save-error') assert.equal(p.saved.paineflightInfo42,undefined);
    else assert.ok(p.saved.paineflightInfo42);
    if(outcome==='close-error') {
        assert.match(String(p.errors.flat().join(' ')),/Tab strip is locked/);
        assert.doesNotMatch(p.w.document.body.textContent || '',/Flight information save failed/);
    } else if(outcome!=='save-error')assert.equal(p.errors.length,0);
});
