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
        body: '<!doctype html><html lang="de" data-theme="dark"><style>[role=menubar]{display:flex;align-items:center}.fixture-trigger{display:flex;align-items:center;gap:3px;padding:6px 10px}.fixture-icon{width:16px;height:16px}@media(max-width:900px){[role=menubar]{position:fixed;inset:auto 0 0;height:56px;align-items:stretch}.fixture-trigger{flex:1 1 0;flex-direction:column;justify-content:center}}.native-version{display:flex;align-items:center;width:100%;padding:3px 16px}.native-chip{display:flex;gap:3px;font:inherit}</style><body><div id="root"></div></body></html>',
    }));
    const page = await context.newPage();
    for (const path of ['/ui', '/ui?lang=de', '/distribution-system/trips?origin=FRA']) {
        await page.goto(host + path);
        await expect(page.locator('#aes-about-dialog')).toBeAttached();
        // The React shell mounts its enterprise selector and main menu after loading.
        await page.locator('#root').evaluate((root, markup) => { root.innerHTML = markup; }, header);
        await page.getByRole('menuitem', { name: 'AES', exact: true }).click();
        await page.getByRole('menuitem', { name: 'About AES' }).click();
        await expect(page.locator('#aes-about-dialog')).toBeVisible();
    }
    await page.locator('#aes-about-dialog button').click();
    const toggle = page.getByRole('menuitem', {name:'AES', exact:true});
    const menu = page.locator('#aes-menu-items');
    const dialog = page.locator('#aes-release-notes-dialog');
    const drawer = page.locator('[role="dialog"][data-swipe-direction]');
    const versionButton = drawer.getByRole('button', { name: /^AES: v/ });
    const asButton = drawer.locator('button:not(.aes-drawer-version)');
    const clipping = await page.addStyleTag({content:'[role=menubar]{width:100px;overflow:hidden} [role=menubar]>button{min-width:90px}'});
    const fallback = page.locator('#aes-overflow-toggle');
    for (const key of ['Enter', 'Space']) {
        await fallback.press(key);
        await expect(menu.getByRole('menuitem').first()).toBeFocused();
        await page.keyboard.press('Escape');
        await expect(fallback).toBeFocused();
    }
    const headerMarkup = await page.getByRole('menubar').evaluate(bar => {
        const markup = bar.outerHTML;
        const placeholder = document.createElement('div');
        placeholder.id = 'fixture-menubar-placeholder';
        bar.replaceWith(placeholder);
        return markup;
    });
    await expect(fallback).toHaveCount(0);
    await page.locator('#fixture-menubar-placeholder').evaluate((placeholder, markup) => {
        placeholder.outerHTML = markup;
    }, headerMarkup);
    await fallback.click();
    await menu.getByRole('menuitem', {name:'About AES'}).click();
    await expect(page.locator('#aes-about-dialog')).toBeVisible();
    await page.locator('#aes-about-dialog button').click();
    await clipping.evaluate(style => style.parentNode?.removeChild(style));
    await expect(fallback).toHaveCount(0);
    // Cloning a React header preserves IDs and layout, but discards event listeners.
    await page.getByRole('menubar').evaluate(bar => bar.replaceWith(bar.cloneNode(true)));
    await toggle.click();
    await expect(menu).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(menu).toBeHidden();
    for (const width of [1280, 1200, 901, 900, 375, 320]) {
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
            if (width <= 900) {
                const popup = await menu.boundingBox();
                const bar = await page.getByRole('menubar').boundingBox();
                expect(popup!.y + popup!.height).toBeCloseTo(bar!.y, 0);
            }
            await page.keyboard.press('Control+k');
            await expect(menu).toBeHidden();
            await expect(menu.getByText(/Release notes for v/)).toHaveCount(0);
            const fleet = await page.getByRole('menuitem', {name:/Fleet/}).boundingBox();
            const database = await page.getByRole('menuitem', {name:/Database/}).boundingBox();
            const aes = await toggle.boundingBox();
            expect(aes!.x - database!.x - database!.width).toBeCloseTo(database!.x - fleet!.x - fleet!.width, 0);
            expect(aes!.height).toBeCloseTo(database!.height, 0);
            await page.evaluate(stable => {
                const panel = document.createElement('div');
                panel.setAttribute('role', 'dialog');
                panel.dataset.swipeDirection = 'right';
                panel.innerHTML = '<button type="button" class="native-version"><div aria-hidden="true" class="native-chip" data-variant="warning" data-size="sm"><div data-active="true"></div>v6.14.1-snapshot.9604</div></button>';
                if (stable) panel.querySelector('button')!.textContent = 'v6.14.1';
                panel.querySelector('button')!.onclick = () => panel.dataset.nativeClicks = '1';
                document.body.append(panel);
            }, theme === 'classic');
            await expect(versionButton).toHaveCount(1);
            const native = await asButton.boundingBox();
            const inserted = await versionButton.boundingBox();
            expect(inserted!.y).toBeCloseTo(native!.y + native!.height, 1);
            expect(inserted!.height).toBeCloseTo(native!.height, 1);
            expect(inserted!.x).toBe(native!.x);
            await expect(versionButton.locator('*')).toHaveCount(0);
            await versionButton.click();
            expect(await drawer.getAttribute('data-native-clicks')).toBeNull();
            await expect(dialog).toBeVisible();
            if (theme !== 'classic') await expect(asButton.locator('[data-active]')).toHaveCount(1);
            await expect(dialog).toHaveClass(new RegExp('aes-release-notes-theme-' + theme));
            await expect(dialog.locator('.modal-content')).toHaveCSS('background-color',
                theme === 'dark' ? 'rgb(79, 82, 86)' : 'rgb(247, 245, 239)');
            await page.evaluate(() => document.documentElement.style.setProperty('--modal-color-background', 'rgb(12, 34, 56)'));
            await expect(dialog.locator('.modal-content')).toHaveCSS('background-color', 'rgb(12, 34, 56)');
            const pagination = dialog.locator('.aes-release-notes-pagination');
            expect(await pagination.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
            await page.evaluate(() => document.documentElement.style.removeProperty('--modal-color-background'));
            await page.keyboard.press('Escape');
            await expect(dialog).toHaveCount(0);
            await asButton.click();
            await expect(drawer).toHaveAttribute('data-native-clicks', '1');
            await drawer.evaluate(el => el.remove());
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
