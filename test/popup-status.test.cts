import type { TestContext } from 'node:test';

const { test } = require('node:test') as typeof import('node:test');
const assert: typeof import('node:assert/strict') = require('node:assert/strict');
const { browser, source } = require('./support/browser.cts') as import('./support/browser.cts').API;

const version = '1.2.3 beta';
const connected = {
    version, sharedComponentsAvailable: true, storageInterfaceAvailable: true,
    preferenceReadStatus: 'ready', failureCode: null, menuMounted: true, serverErrorDocument: false,
};
const noReply = 'No reply from this tab. Open your airline’s Dashboard, check AES site access and reload the page.';
const flush = () => new Promise<void>(resolve => setImmediate(resolve));

function openPopup(t: TestContext, respond: () => Promise<unknown>, path = '/app/enterprise/dashboard') {
    const p = browser(t, { html: source('popup.html'), helpers: false, data: {aesLanguage: 'en'} });
    p.w.chrome.runtime.getManifest = () => ({version: '1.2.3', version_name: version});
    const probes: Array<{tabId: number; type: string; frameId: number}> = [];
    let queries = 0;
    Object.assign(p.w.chrome, {tabs: {
        async query() {
            queries++;
            return [{id: 17, url: 'https://paine.airlinesim.aero' + path}];
        },
        sendMessage(tabId: number, message: {type: string}, options: {frameId: number}) {
            probes.push({tabId, type: message.type, frameId: options.frameId});
            return respond();
        },
    }});
    const timers = new Map<number, {callback: () => void; delay: number}>();
    let nextId = 0;
    p.w.setTimeout = (callback, delay = 0) => {
        timers.set(++nextId, {callback, delay});
        return nextId;
    };
    p.w.clearTimeout = id => { if (id !== undefined) timers.delete(id); };
    p.load('popup.js');
    return {
        status: () => p.w.document.getElementById('aes-page-status')!.textContent,
        queries: () => queries,
        probes, timers,
        fireTimer() {
            assert.equal(timers.size, 1, 'only the active popup deadline should remain');
            const [id, timer] = [...timers][0];
            timers.delete(id);
            timer.callback();
            return timer.delay;
        },
    };
}

test('popup shows a pending language read, asks the same tab again, and displays its timeout code', async t => {
    const replies = ['pending', 'timeout'];
    const popup = openPopup(t, async () => ({...connected, preferenceReadStatus: replies.shift()}));
    const probe = {tabId: 17, type: 'AES_STARTUP_STATUS', frameId: 0};
    await flush();
    assert.equal(popup.status(), 'AES is waiting for its saved language.');
    assert.deepEqual(popup.probes, [probe]);
    assert.ok(popup.fireTimer() >= 3000, 'allow the game page’s language read deadline to elapse');
    await flush();
    assert.equal(popup.status(), 'AES is connected. The saved language could not be read (AES_LANGUAGE_TIMEOUT).');
    assert.equal(popup.queries(), 1);
    assert.deepEqual(popup.probes, [probe, probe]);
    assert.equal(popup.timers.size, 0);
});

for (const {name, reply, expected} of [
    {name: 'a language read error', reply: {...connected, preferenceReadStatus: 'error'},
        expected: 'AES is connected. The saved language could not be read (AES_LANGUAGE_READ_ERROR).'},
    {name: 'a mismatched page version', reply: {...connected, version: '1.2.2'},
        expected: 'Page startup reported AES_VERSION_MISMATCH.'},
    {name: 'a page failure during a pending read', reply: {...connected, preferenceReadStatus: 'pending', failureCode: 'AES_STARTUP_SHARED'},
        expected: 'Page startup reported AES_STARTUP_SHARED.'},
    {name: 'an empty tab reply', reply: undefined, expected: noReply},
]) {
    test('popup reports ' + name, async t => {
        const popup = openPopup(t, async () => reply);
        await flush();
        assert.equal(popup.status(), expected);
        assert.equal(popup.probes.length, 1);
        assert.equal(popup.timers.size, 0);
    });
}

test('popup reports no reply when the tab messaging promise never settles before its deadline', async t => {
    let resolve!: (value: unknown) => void;
    const promise = new Promise<unknown>(accept => { resolve = accept; });
    const popup = openPopup(t, () => promise);
    await flush();
    assert.equal(popup.status(), 'Loading...');
    assert.ok(popup.fireTimer() > 0);
    await flush();
    assert.equal(popup.status(), noReply);
    resolve(connected);
    await flush();
    assert.equal(popup.status(), noReply);
    assert.equal(popup.probes.length, 1);
    assert.equal(popup.timers.size, 0);
});

test('popup reports the mounted menu on the v6.14 DS search route', async t => {
    const popup = openPopup(t, async () => connected, '/distribution-system/trips');
    await flush();
    assert.equal(popup.status(), 'Connected. The AES menu is present.');
    assert.equal(popup.probes.length, 1);
});
