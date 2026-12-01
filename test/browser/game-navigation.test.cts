import type { BrowserContext } from '@playwright/test';

const { test } = require('node:test') as typeof import('node:test');
const { chromium, expect } = require('@playwright/test') as typeof import('@playwright/test');
const { mkdtemp, readFile, rm } = require('node:fs/promises') as typeof import('node:fs/promises');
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
    const header = await readFile(join(__dirname, '../fixtures/gen3-enterprise-header.html'), 'utf8');
    await context.route(url => url.origin === host && (url.pathname.startsWith('/ui') || url.pathname.startsWith('/distribution-system/')), route => route.fulfill({
        contentType: 'text/html',
        body: '<!doctype html><html lang="de" data-theme="dark"><body><div id="root"></div></body></html>',
    }));
    const page = await context.newPage();
    for (const path of ['/ui', '/ui?lang=de', '/distribution-system/trips?origin=FRA']) {
        await page.goto(host + path);
        await expect(page.locator('#aes-about-dialog')).toBeAttached();
        // The React shell mounts its enterprise selector and main menu after loading.
        await page.locator('#root').evaluate((root, markup) => { root.innerHTML = markup; }, header);
        await page.getByRole('button', { name: 'AES', exact: true }).click();
        await page.getByRole('button', { name: 'About AES' }).click();
        await expect(page.locator('#aes-about-dialog')).toBeVisible();
    }
    await page.locator('#aes-about-dialog button').click();
    const toggle = page.getByRole('button', {name:'AES', exact:true});
    const menu = page.locator('#aes-menu-items');
    const dialog = page.locator('#aes-release-notes-dialog');
    for (const width of [1280, 375, 320]) {
        await page.setViewportSize({width, height:760});
        for (const theme of ['classic', 'light', 'dark']) {
            await page.evaluate(value => { document.documentElement.dataset.theme = value; }, theme);
            await toggle.click();
            await expect(menu).toBeVisible();
            const fits = await menu.evaluate(node => {
                const rect = node.getBoundingClientRect();
                return rect.width > 0 && rect.height > 0 && rect.left >= 0 && rect.top >= 0 &&
                    rect.right <= innerWidth && rect.bottom <= innerHeight;
            });
            expect(fits).toBe(true);
            await page.keyboard.press('Control+k');
            await expect(menu).toBeHidden();
            await toggle.click();
            await page.getByRole('button', {name:/Release notes for v/}).click();
            await expect(dialog).toBeVisible();
            await expect(dialog).toHaveClass(new RegExp('aes-release-notes-theme-' + theme));
            await expect(dialog.locator('.modal-content')).toHaveCSS('background-color',
                theme === 'dark' ? 'rgb(79, 82, 86)' : 'rgb(247, 245, 239)');
            await page.keyboard.press('Escape');
            await expect(dialog).toHaveCount(0);
        }
    }
    await expect(page.locator('.aes-ors-difference')).toHaveCount(0);
    await expect.poll(() => worker.evaluate(async () =>
        (await chrome.storage.local.get('aesGameLanguage')).aesGameLanguage)).toBe('de');
    await expect(page.locator('#aes-startup-error')).toHaveCount(0);

    const { enterprise } = require('../support/read-pages.cts') as import('../support/read-pages.cts').API;
    await context.route(host + '/app/info/enterprises/**', route => route.fulfill({
        contentType: 'text/html',
        body: '<div id="header">' + header + '</div>' +
            enterprise(new URL(route.request().url()).searchParams.get('tab')),
    }));
    await page.goto(host + '/app/info/enterprises/99?tab=3&view=all');
    await expect(page.locator('#aes-extractSchedule-btn')).toBeVisible();
    await page.goto(host + '/app/info/enterprises/99?tab=2&view=all');
    await expect(page.locator('#aes-panel-airline-competitive-monitoring')).toBeAttached();
    await expect(page.locator('#aes-extractSchedule-btn')).toHaveCount(0);
});
