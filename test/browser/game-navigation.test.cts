import type { BrowserContext } from '@playwright/test';

const { test } = require('node:test') as typeof import('node:test');
const { chromium, expect } = require('@playwright/test') as typeof import('@playwright/test');
const { mkdtemp, rm } = require('node:fs/promises') as typeof import('node:fs/promises');
const { tmpdir } = require('node:os') as typeof import('node:os');
const { join, resolve } = require('node:path') as typeof import('node:path');

test('shared tools start on the React entry routes and schedule tools match the selected tab', async t => {
    const profile = await mkdtemp(join(tmpdir(), 'aes-trips-'));
    const extension = resolve('build/extension');
    let context: BrowserContext | undefined;
    t.after(async () => {
        await context?.close();
        await rm(profile, { recursive: true, force: true });
    });
    context = await chromium.launchPersistentContext(profile, {
        channel: 'chromium', headless: true,
        args: ['--disable-extensions-except=' + extension, '--load-extension=' + extension,
            '--host-resolver-rules=MAP * ~NOTFOUND', '--no-proxy-server'],
    });
    const worker = context.serviceWorkers()[0] || await context.waitForEvent('serviceworker');
    await worker.evaluate(() => chrome.storage.local.set({
        aesLanguage: 'en', aesReleaseNotesSeenVersion: chrome.runtime.getManifest().version_name,
    }));
    const host = 'https://yeager.airlinesim.aero';
    await context.route(host + '/ui**', route => route.fulfill({
        contentType: 'text/html',
        body: '<!doctype html><html lang="de" data-generation="gen3"><body><div id="root"></div></body></html>',
    }));
    const page = await context.newPage();
    for (const path of ['/ui', '/ui?lang=de', '/ui/distribution-system/trips']) {
        await page.goto(host + path);
        await expect(page.locator('#aes-about-dialog')).toBeAttached();
        // The React shell mounts its enterprise selector and main menu after loading.
        await page.locator('#root').evaluate(root => {
            root.innerHTML = '<div><div><button aria-haspopup="menu">Example Air</button><div role="menubar"></div></div></div>';
        });
        await page.getByRole('button', { name: 'AES', exact: true }).click();
        await page.getByRole('button', { name: 'About AES' }).click();
        await expect(page.locator('#aes-about-dialog')).toBeVisible();
    }
    await expect.poll(() => worker.evaluate(async () =>
        (await chrome.storage.local.get('aesGameLanguage')).aesGameLanguage)).toBe('de');
    await expect(page.locator('#aes-startup-error')).toHaveCount(0);

    const { enterprise } = require('../support/read-pages.cts') as import('../support/read-pages.cts').API;
    await context.route(host + '/app/info/enterprises/**', route => route.fulfill({
        contentType: 'text/html',
        body: '<div id="header"><div><button aria-haspopup="menu"><span class="_name_example">My Airline</span></button><div role="menubar"></div></div></div>' +
            enterprise(new URL(route.request().url()).searchParams.get('tab')),
    }));
    await page.goto(host + '/app/info/enterprises/99?tab=3&view=all');
    await expect(page.locator('#aes-extractSchedule-btn')).toBeVisible();
    await page.goto(host + '/app/info/enterprises/99?tab=2&view=all');
    await expect(page.locator('#aes-panel-airline-competitive-monitoring')).toBeAttached();
    await expect(page.locator('#aes-extractSchedule-btn')).toHaveCount(0);
});
