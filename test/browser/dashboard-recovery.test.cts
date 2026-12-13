import type { BrowserContext } from '@playwright/test';
const {test} = require('node:test') as typeof import('node:test');
const {chromium,expect} = require('@playwright/test') as typeof import('@playwright/test');
const {cp,mkdtemp,readFile,writeFile,rm} = require('node:fs/promises') as typeof import('node:fs/promises');
const {tmpdir} = require('node:os') as typeof import('node:os');
const {join,resolve} = require('node:path') as typeof import('node:path');

const url = 'https://paradise.airlinesim.aero/app/enterprise/dashboard';
const html = '<script>window.frontendSettings = {"fixedEnterpriseId":42,"server":{"time":"2026-12-12T16:00:00Z"}};</script>' +
    '<div id="header"><div><button><span class="_name_test">Test Air</span></button><div role="menubar"></div></div></div>' +
    '<main id="enterprise-dashboard"><form method="post"><input name="draft" value="preserved"></form></main>';
type Entry = {event:string; document?:string; detail?:string};
declare const AESStartupHistory: {read(): Promise<Entry[]>};

test('six missing Dashboard entries after a restart recover once each and leave durable evidence', {timeout:90000}, async t => {
    const dir = await mkdtemp(join(tmpdir(),'aes-recovery-'));
    const ext = join(dir,'extension');
    let context: BrowserContext | undefined;
    t.after(async () => {
        await context?.close();
        await rm(dir,{recursive:true,force:true});
    });
    await cp(resolve('build/extension'),ext,{recursive:true});
    // Alter only a private test copy. Run the real primary on the first visit.
    const file = join(ext,'content_dashboard.js');
    const primary = await readFile(file,'utf8');
    await writeFile(file, `if (location.search === '?throw') throw new Error('test entry failure');
        if (!location.search) {\n${primary}\n}`);
    const writes: string[] = [];
    async function launch() {
        const browser = await chromium.launchPersistentContext(join(dir,'profile'), {
            channel:'chromium',headless:true,args:['--disable-extensions-except='+ext,'--load-extension='+ext,
                '--host-resolver-rules=MAP * ~NOTFOUND','--no-proxy-server']
        });
        context = browser;
        await browser.route('https://paradise.airlinesim.aero/**',route=>{
            if (route.request().method() !== 'GET') writes.push(route.request().method());
            return route.fulfill({contentType:'text/html',body:html});
        });
        const worker = browser.serviceWorkers()[0] || await browser.waitForEvent('serviceworker');
        await worker.evaluate(()=>chrome.storage.local.set({aesLanguage:'en',aesReleaseNotesSeenVersion:chrome.runtime.getManifest().version_name}));
        return {game:browser.pages()[0],worker};
    }
    const first = await launch();
    await first.game.goto(url);
    await expect(first.game.locator('#aes-select-dashboard-main')).toBeVisible();
    await first.game.context().close();
    const {game,worker} = await launch();
    for (let i=0;i<6;i++) {
        await game.goto(url+'?missing='+i);
        await expect(game.locator('#aes-select-dashboard-main')).toBeVisible();
        await expect(game.locator('#aes-dashboard-root')).toHaveCount(1);
        await expect(game.locator('#aes-menu')).toHaveCount(1);
        await expect(game.locator('input[name=draft]')).toHaveValue('preserved');
    }
    await game.goto(url+'?throw');
    await expect(game.locator('#aes-select-dashboard-main')).toBeVisible();
    await expect(game.locator('#aes-startup-error')).toHaveCount(0);
    const history = () => worker.evaluate(async () => (await AESStartupHistory.read()) as Entry[]);
    await expect.poll(async () => (await history()).filter(e=>e.event==='dashboard-recovery-mounted').length).toBe(7);
    const entries = await history();
    const documents = entries.filter(e=>e.event==='dashboard-recovery-mounted').map(e=>e.document);
    expect(new Set(documents).size).toBe(7);
    for (const document of documents) {
        expect(document).toBeTruthy();
        const events = entries.filter(e=>e.document===document).map(e=>e.event);
        for (const name of ['dashboard-entry-absent','dashboard-recovery-start','dashboard-mounted','menu-mounted']) {
            expect(events.filter(event=>event===name)).toHaveLength(1);
        }
    }
    expect(entries.filter(e=>e.event==='dashboard-mounted')).toHaveLength(8);
    expect(JSON.stringify(entries)).not.toContain('?missing');
    expect(writes).toEqual([]);
});
