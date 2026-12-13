import type { BrowserContext, Page } from '@playwright/test';
const {test} = require('node:test') as typeof import('node:test');
const {chromium,expect} = require('@playwright/test') as typeof import('@playwright/test');
const {mkdtemp,rm} = require('node:fs/promises') as typeof import('node:fs/promises');
const {tmpdir} = require('node:os') as typeof import('node:os');
const {join,resolve} = require('node:path') as typeof import('node:path');

const url = 'https://paradise.airlinesim.aero/app/enterprise/dashboard';
const body = '<script>window.frontendSettings = {"fixedEnterpriseId":42,"server":{"time":"2026-12-12T16:00:00Z"}};</script>' +
    '<div id="header"><div><button><span class="_name_test">Test Air</span></button><div role="menubar"></div></div></div>' +
    '<main id="enterprise-dashboard"></main>';
const cycles = Number(process.env.AES_CYCLES || 50);
const extension = resolve('build/extension');

test('Dashboard survives repeated process starts, worker stops and concurrent visits', {timeout:1800000}, async t => {
    expect(Number.isInteger(cycles) && cycles > 0 && cycles <= 100).toBe(true);
    const profile = await mkdtemp(join(tmpdir(),'aes-lifecycle-'));
    let context: BrowserContext | undefined;
    t.after(async () => {
        await context?.close();
        await rm(profile,{recursive:true,force:true});
    });
    const counts = {launches:0,visits:0,workerStops:0,concurrent:0};
    const writes: string[] = [];
    async function verify(page:Page) {
        await expect(page.locator('#aes-select-dashboard-main')).toBeVisible();
        await expect(page.locator('#aes-dashboard-root')).toHaveCount(1);
        await expect(page.locator('#aes-menu')).toHaveCount(1);
        await expect(page.locator('#aes-startup-error')).toHaveCount(0);
    }
    for (let i=0; i<cycles; i++) {
        context = await chromium.launchPersistentContext(profile, {
            channel:'chromium',headless:true,args:['--disable-extensions-except='+extension,'--load-extension='+extension,
                '--host-resolver-rules=MAP * ~NOTFOUND','--no-proxy-server']
        });
        counts.launches++;
        await context.route('https://paradise.airlinesim.aero/**',route=>{
            if (route.request().method() !== 'GET') writes.push(route.request().method());
            return route.fulfill({contentType:'text/html',body});
        });
        const worker = context.serviceWorkers()[0] || await context.waitForEvent('serviceworker');
        await worker.evaluate(()=>chrome.storage.local.set({aesLanguage:'en',aesReleaseNotesSeenVersion:chrome.runtime.getManifest().version_name}));
        const page = context.pages()[0];
        const session = await context.newCDPSession(page);
        await session.send("ServiceWorker.enable");
        for (let j=0; j<10; j++) {
            if (j===2 || j===7) {
                await session.send('ServiceWorker.stopAllWorkers');
                counts.workerStops++;
            }
            await page.goto(url+'?visit='+j);
            await verify(page);
            counts.visits++;
        }
        await session.detach();
        if (i===cycles-1) {
            const tabs = await Promise.all(Array.from({length:20},()=>context!.newPage()));
            await Promise.all(tabs.map(async (tab,index)=>{
                await tab.goto(url+'?tab='+index);
                await verify(tab);
                counts.concurrent++;
            }));
        }
        await context.close();
        context = undefined;
        t.diagnostic(JSON.stringify(counts));
    }
    expect(writes).toEqual([]);
});
