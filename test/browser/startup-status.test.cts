import type { BrowserContext, Page } from '@playwright/test';

const { test } = require('node:test') as typeof import('node:test');
const { chromium, expect } = require('@playwright/test') as typeof import('@playwright/test');
const { mkdtemp, rm } = require('node:fs/promises') as typeof import('node:fs/promises');
const { tmpdir } = require('node:os') as typeof import('node:os');
const { join, resolve } = require('node:path') as typeof import('node:path');

test('the toolbar reports the active game tab independently of the header, including a tab opened before installation', async t => {
    const profile = await mkdtemp(join(tmpdir(), 'aes-startup-status-'));
    let context: BrowserContext | undefined;
    t.after(async () => {
        await context?.close();
        await rm(profile, { recursive: true, force: true });
    });
    context = await chromium.launchPersistentContext(profile, {
        channel: 'chromium', headless: true, ignoreDefaultArgs: ['--disable-extensions'],
        args: ['--enable-unsafe-extension-debugging', '--host-resolver-rules=MAP * ~NOTFOUND', '--no-proxy-server'],
    });
    const url = 'https://paine.airlinesim.aero/app/enterprise/dashboard;jsessionid=private-test-session';
    let statusCode = 200;
    let html = '<html lang="en"><div id="header"><div></div></div><main id="enterprise-dashboard"></main></html>';
    await context.route(url, route => route.fulfill({
        contentType: 'text/html', status: statusCode, body: html,
    }));
    const game = context.pages()[0];
    await game.goto(url);
    const manager = await context.newPage();
    await manager.goto('chrome://extensions/');
    await manager.evaluate(() => (chrome as typeof chrome & {
        developerPrivate: {updateProfileConfiguration: (options: {inDeveloperMode: boolean}) => Promise<void>};
    }).developerPrivate.updateProfileConfiguration({inDeveloperMode: true}));
    await manager.close();
    await game.bringToFront();
    const protocol = await context.browser()!.newBrowserCDPSession();
    const extension = await protocol.send('Extensions.loadUnpacked', {path: resolve('build/extension')});
    const worker = context.serviceWorkers()[0] || await context.waitForEvent('serviceworker');
    const popupPath = await worker.evaluate(() => chrome.runtime.getManifest().action!.default_popup!);
    expect(popupPath).toBe('popup.html');
    await worker.evaluate(() => chrome.storage.local.set({aesLanguage: 'en', aesReleaseNotesSeenVersion: chrome.runtime.getManifest().version_name}));
    const popupUrl = 'chrome-extension://' + extension.id + '/' + popupPath;

    // Leave the game selected, as it is when the toolbar opens its popup.
    async function openPopup(): Promise<Page> {
        const next = context!.waitForEvent('page');
        await worker.evaluate(url => chrome.tabs.create({url, active: false}), popupUrl);
        return next;
    }
    async function optionsReport() {
        const options = await context!.newPage();
        await options.goto('chrome-extension://' + extension.id + '/options.html');
        await options.locator('#aes-copy-startup').click();
        const report = options.locator('#aes-startup-report');
        await expect(report).toHaveValue(/accessibleGameTabs/);
        const result = JSON.parse(await report.inputValue());
        await options.close();
        await game.bringToFront();
        return result;
    }
    const disconnected = await optionsReport();
    expect(JSON.stringify(disconnected)).not.toContain('private-test-session');
    expect(disconnected.storageRead).toBe('ok');
    expect(disconnected.popupResources.every((file: {readable: boolean}) => file.readable)).toBe(true);
    expect(disconnected.accessibleGameTabs).toMatchObject([{world:'paine.airlinesim.aero', page:'dashboard', siteAccess:true, startup:'unavailable'}]);
    let popup = await openPopup();
    await expect(popup.locator('#aes-page-status')).toContainText('No reply from this tab');
    await expect(popup.locator('#aes-version')).toContainText(await worker.evaluate(() => chrome.runtime.getManifest().version_name!));
    await popup.close();

    await game.reload();
    await game.locator('#aes-about-dialog').waitFor({state: 'attached'});
    popup = await openPopup();
    await expect(popup.locator('#aes-page-status')).toContainText('no AES menu yet');
    await popup.close();

    await game.locator('#header > div').evaluate(bar => bar.setAttribute('role', 'menubar'));
    await expect(game.locator('#aes-menu')).toHaveCount(1);
    popup = await openPopup();
    await expect(popup.locator('#aes-page-status')).toHaveText('Connected. The AES menu is present.');
    await popup.close();

    const recovered = await optionsReport();
    expect(recovered.accessibleGameTabs[0].startup).toMatchObject({menuMounted:true, menuOwnedByCurrentInstance:true, menuTriggerHasLayout:true, menubarPresent:true, dashboardPhase:'waiting-context', dashboardTargetPresent:true, dashboardPanelPresent:false, dashboardSelectorPresent:false});
    const tabId = recovered.accessibleGameTabs[0].tab;
    type HistoryEntry = {tab?:number; document?:string; event:string};
    const history = recovered.history as HistoryEntry[];
    const started = history.find(entry => entry.tab === tabId && entry.event === 'script-start');
    expect(started?.document).toBeTruthy();
    expect(history.some(entry => entry.tab === tabId && entry.event === 'dashboard-load-complete')).toBe(true);
    const stages = history.filter(entry => entry.document === started!.document).map(entry => entry.event);
    expect(stages).toContain('dashboard-waiting-context');
    expect(stages.indexOf('menu-missing')).toBeGreaterThanOrEqual(0);
    expect(stages.indexOf('menu-mounted')).toBeGreaterThan(stages.indexOf('menu-missing'));
    expect(history.some(entry => entry.event === 'popup-script-start')).toBe(true);
    expect(history.some(entry => entry.tab === tabId && entry.event === 'probe-answered')).toBe(true);
    // The reported session had six distinct Dashboard documents with shared startup only.
    html = '<script>window.frontendSettings = {"fixedEnterpriseId":42,"server":{"time":"2026-12-12T16:00:00Z"}};</script>' +
        '<div id="header"><div><button><span class="_name_test">Test Air</span></button><div role="menubar"></div></div></div>' +
        '<main id="enterprise-dashboard"></main>';
    for (let visit = 0; visit < 6; visit++) {
        await game.reload();
        await expect(game.locator('#aes-select-dashboard-main')).toBeVisible();
        await expect(game.locator('#aes-dashboard-root')).toHaveCount(1);
    }
    const mounted = await optionsReport();
    expect(mounted.accessibleGameTabs[0].startup).toMatchObject({dashboardPhase:'mounted', dashboardSelectorPresent:true});
    const documents = (mounted.history as HistoryEntry[]).filter(entry => entry.tab === tabId && entry.event === 'dashboard-mounted');
    expect(new Set(documents.map(entry => entry.document)).size).toBe(6);

    const settingsUrl = 'https://paine.airlinesim.aero/app/enterprise/settings';
    await context.route(settingsUrl, route => route.fulfill({
        contentType:'text/html', body:'<div class="bootstrap container-fluid"><h1>Settings</h1></div>'
    }));
    await game.goto(settingsUrl);
    await expect(game.locator('#aes-settings-root')).toHaveCount(1);
    const settings = await optionsReport();
    expect(settings.accessibleGameTabs[0].startup).toMatchObject({
        features:{content_settings:{stage:'target-ready', lastRead:'ok', retries:0, timeouts:0}}
    });
    await game.goto(url);

    html = '<title>AirlineSim — Unexpected Error</title><h1>Unexpected Error</h1>';
    await game.reload();
    popup = await openPopup();
    await expect(popup.locator('#aes-page-status')).toContainText('AirlineSim returned an error page');
    await expect(game.locator('#aes-menu')).toHaveCount(0);
    await popup.close();

    // Both error documents have ordinary header markup; the navigation status identifies the failure.
    html = '<html lang="fr"><title>Service momentanément indisponible</title><div id="header"><div role="menubar"></div></div></html>';
    for (statusCode of [429, 503]) {
        await game.reload();
        popup = await openPopup();
        await expect(popup.locator('#aes-page-status')).toContainText('AirlineSim returned an error page');
        await expect(game.locator('#aes-menu')).toHaveCount(0);
        await popup.close();
    }
});
