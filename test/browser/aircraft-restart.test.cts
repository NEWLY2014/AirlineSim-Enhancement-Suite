import type { BrowserContext, Page } from '@playwright/test';

const { test } = require('node:test') as typeof import('node:test');
const { chromium, expect } = require('@playwright/test') as typeof import('@playwright/test');
const { mkdtemp, rm } = require('node:fs/promises') as typeof import('node:fs/promises');
const { tmpdir } = require('node:os') as typeof import('node:os');
const { join, resolve } = require('node:path') as typeof import('node:path');
const { frontend } = require('../support/read-pages.cts') as import('../support/read-pages.cts').API;

const host = 'https://yeager.airlinesim.aero';
const fleet = '/app/fleets/53?6';
const flights = '/app/fleets/aircraft/3974/1?7';
const plan = '/app/fleets/aircraft/3974/0?8';
const header = '<div id="header"><div><button aria-haspopup="menu"><span class="_name_airline">Example Air</span></button><div role="menubar"></div></div></div>';
const pages = new Map([
    ['/fixture', '<main>Fixture</main>'],
    [fleet, '<div class="as-page-fleet-management"><h1>Fleet</h1><h2>Main</h2><table><thead><tr><th>Select</th><th>Registration</th><th>Aircraft model</th></tr></thead><tbody><tr><td></td><td><span>EX-1</span></td><td><a>A320</a></td><td><a title="Flights" href="aircraft/3974/1">Flights</a></td></tr></tbody></table></div>'],
    [flights, '<h1><span>EX-1</span> / <span>A320</span></h1><div class="as-table-well"><table id="aircraft-flight-instances-table"><thead><tr><th>Flight</th><th>Details</th></tr></thead><tbody><tr><td></td><td>EX 12</td><td><span>AAA</span></td><td></td><td><span>BBB</span></td><td></td><td class="flightStatusPanel">finished</td><td><a href="/action/info/flight?id=12">Details</a></td></tr></tbody></table></div>'],
    [plan, '<h1>Aircraft: EX-1 / A320</h1><h3>Assign a new flight</h3><div class="as-panel"><form><select name="existingNumber:numbers:numbers_body:input"></select></form></div><div class="visual-flight-plan"></div>'],
]);

test('fleet profit, flight extraction and planner survive a Chromium restart with the same profile', {timeout: 60000}, async t => {
    const profile = await mkdtemp(join(tmpdir(), 'aes-aircraft-restart-'));
    const extension = resolve('build/extension');
    let context: BrowserContext | undefined;
    t.after(async () => { await context?.close(); await rm(profile, {recursive: true, force: true}); });

    for (const restart of [false, true]) {
        context = await chromium.launchPersistentContext(profile, { channel: 'chromium', headless: true, args: [
            '--disable-extensions-except=' + extension, '--load-extension=' + extension,
            '--host-resolver-rules=MAP * ~NOTFOUND', '--no-proxy-server',
        ] });
        let delayedHeader = false;
        await context.route('**/*', route => {
            const url = new URL(route.request().url());
            const body = pages.get(url.pathname + url.search);
            if (url.origin !== host || !body || route.request().method() !== 'GET') return route.abort();
            return route.fulfill({ contentType: 'text/html', body: delayedHeader ? body : frontend() + header + body });
        });
        const worker = context.serviceWorkers()[0] || await context.waitForEvent('serviceworker');
        if (!restart) {
            await worker.evaluate(async () => {
                await chrome.storage.local.set({
                    aesReleaseNotesSeenVersion: chrome.runtime.getManifest().version_name,
                    yeagerflightInfo12: {flightId: 12, money: {CM5: {Total: 731}}, date: '20260908', time: '00:00 UTC'},
                });
            });
        }
        const page = await context.newPage();
        page.on('console', msg => { if (msg.type() === 'error') t.diagnostic(msg.text()); });
        page.on('pageerror', error => t.diagnostic(error.message));
        for (const full of restart ? [false, true] : [false]) {
            if (full) {
                await page.goto(host + '/fixture');
                await fillGameStorage(page);
            }
            for (const late of restart ? [false, true] : [false]) {
                delayedHeader = late;
                for (const path of [flights, fleet, plan]) {
                    await page.goto(host + path);
                    if (late) {
                        await page.locator('#aes-about-dialog').waitFor({state: 'attached'});
                        await page.evaluate(async markup => {
                            await new Promise(resolve => setTimeout(resolve, 150));
                            document.body.insertAdjacentHTML('afterbegin', markup);
                        }, frontend() + header);
                    }
                    const scenario = `restart=${restart}, full=${full}, delayed header=${late}, ${path}`;
                    if (path === flights) {
                        try {
                            await expect(page.locator('.aes-aircraft-flights-extract-btn'), scenario).toHaveCount(2);
                        } catch (error) {
                            t.diagnostic(await page.locator('body').innerText());
                            throw error;
                        }
                        await expect(page.locator('#aircraft-flight-instances-table .aes-aircraft-flights-extra-cell').first(), scenario).toContainText('731');
                    } else if (path === fleet) {
                        await expect(page.locator('.aes-fleet-extra-cell .good').last(), scenario).toHaveText('731');
                    } else {
                        await expect(page.getByRole('button', {name: 'Extract template'}), scenario).toBeEnabled();
                    }
                }
            }
        }
        await context.close();
        context = undefined;
    }
});


async function fillGameStorage(page: Page) {
    await page.evaluate(() => {
        localStorage.clear();
        let value = '';
        for (let size = 1024 * 1024; size >= 1; size = Math.floor(size / 2)) {
            const chunk = 'x'.repeat(size);
            for (;;) {
                try {
                    localStorage.setItem('game-cache', value + chunk);
                    value += chunk;
                } catch (error) {
                    if (!(error instanceof DOMException) || error.name !== 'QuotaExceededError') throw error;
                    break;
                }
            }
        }
        try { localStorage.setItem('yeager_airlinesData', '{}'); }
        catch (error) { if (error instanceof DOMException && error.name === 'QuotaExceededError') return; throw error; }
        throw new Error('Test origin did not reach its storage quota');
    });
}
