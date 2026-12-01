import type { BrowserContext } from '@playwright/test';
const {test} = require('node:test') as typeof import('node:test');
const assert: typeof import('node:assert/strict') = require('node:assert/strict');
const {chromium,expect} = require('@playwright/test') as typeof import('@playwright/test');
const {mkdtemp,rm,stat} = require('node:fs/promises') as typeof import('node:fs/promises');
const {tmpdir} = require('node:os') as typeof import('node:os');
const {join,resolve} = require('node:path') as typeof import('node:path');

test('a backup larger than one Chrome message round-trips through both options-page restore modes', {timeout:120000}, async t => {
    const profile = await mkdtemp(join(tmpdir(),'aes-large-backup-'));
    let context: BrowserContext | undefined;
    t.after(async () => {await context?.close(); await rm(profile,{recursive:true,force:true});});
    const extension = resolve('build/extension');
    context = await chromium.launchPersistentContext(join(profile,'chrome'), {channel:'chromium',headless:true,
        args:['--load-extension='+extension,'--disable-extensions-except='+extension,'--host-resolver-rules=MAP * ~NOTFOUND']});
    const worker = context.serviceWorkers()[0] || await context.waitForEvent('serviceworker');
    await expect.poll(()=>worker.evaluate(async()=>!!(await chrome.storage.local.get('settings')).settings)).toBe(true);
    await worker.evaluate(async()=>{
        const block = 'x'.repeat(4*1024*1024);
        for(let i=0;i<17;i++) await chrome.storage.local.set({['sample'+i]:block+i});
    });
    const page = await context.newPage();
    const url = new URL('options.html',worker.url()).href;
    await page.goto(url);
    const download = page.waitForEvent('download');
    await page.locator('#aes-backup-btn').click();
    const file = join(profile,'export.json');
    await (await download).saveAs(file);
    assert.ok((await stat(file)).size>64*1024*1024);
    for(const mode of ['merge','replace']) {
        await worker.evaluate(async()=>{await chrome.storage.local.clear(); await chrome.storage.local.set({sentinel:true});});
        await page.goto(url);
        await page.locator('#aes-restore-mode').selectOption(mode);
        await page.locator('#aes-restore-file').setInputFiles(file);
        await page.locator('#aes-restore-btn').click();
        await expect(page.locator('#aes-status-message')).toContainText('successfully',{timeout:60000});
        const result = await worker.evaluate(async()=>{
            let valid = 0;
            for(let i=0;i<17;i++) {
                const key = 'sample'+i;
                if ((await chrome.storage.local.get(key))[key] === 'x'.repeat(4*1024*1024)+i) valid++;
            }
            return {valid, sentinel:!!(await chrome.storage.local.get('sentinel')).sentinel};
        });
        assert.deepEqual(result,{valid:17,sentinel:mode==='merge'});
    }
});
