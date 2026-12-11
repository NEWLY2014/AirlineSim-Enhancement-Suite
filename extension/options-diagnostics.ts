// Run even when the regular Options UI cannot finish reading settings.
(() => {
    async function check<T>(task: () => Promise<T>) {
        let timer: number | undefined;
        try {
            return await Promise.race([task(), new Promise<'timeout'>(resolve => {
                timer = window.setTimeout(() => resolve('timeout'), 3000);
            })]);
        } catch {
            return 'unavailable' as const;
        } finally {
            clearTimeout(timer);
        }
    }

    async function inspectTab(tab: chrome.tabs.Tab) {
        const url = new URL(tab.url!);
        const page = /^\/app\/enterprise\/dashboard(?:[;/]|$)/.test(url.pathname) ? 'dashboard'
            : /^\/(app|action|ui|distribution-system)(\/|$)/.exec(url.pathname)?.[1] || 'other';
        const [siteAccess, startup] = await Promise.all([
            check(() => chrome.permissions.contains({origins: [url.origin + '/*']})),
            check(async () => await chrome.tabs.sendMessage(tab.id!, {type: 'AES_STARTUP_STATUS'}, {frameId: 0}) as AESModel.StartupStatus || 'no-reply'),
        ]);
        return {tab:tab.id, world: url.hostname, page, discarded: tab.discarded, siteAccess, startup};
    }

    async function collect() {
        const manifest = chrome.runtime.getManifest();
        const [storageRead, popupResources, gameTabs, allGameWorldsGranted, history] = await Promise.all([
            check(async () => { await chrome.storage.local.get('aesLanguage'); return 'ok'; }),
            check(async () => Promise.all(['popup.html', 'popup.js'].map(async file => {
                const response = await fetch(chrome.runtime.getURL(file));
                return {file, readable: response.ok && (await response.text()).length > 0};
            }))),
            check(async () => chrome.tabs.query({url: 'https://*.airlinesim.aero/*'})),
            check(() => chrome.permissions.contains({origins: ['https://*.airlinesim.aero/*']})),
            check(() => AESStartupHistory.read()),
        ]);
        const accessibleGameTabs = Array.isArray(gameTabs)
            ? await Promise.all(gameTabs.filter(tab => tab.id !== undefined && tab.url).map(inspectTab)) : gameTabs;
        return JSON.stringify({time: new Date().toISOString(), version: manifest.version_name, build: manifest.version,
            browser: navigator.userAgent, storageRead, popupResources, allGameWorldsGranted, accessibleGameTabs, history}, null, 2);
    }

    const button = document.querySelector<HTMLButtonElement>('#aes-copy-startup')!;
    const field = document.querySelector<HTMLTextAreaElement>('#aes-startup-report')!;
    const status = document.querySelector<HTMLElement>('#aes-copy-result')!;
    const label = (message: string) => typeof AESI18n === 'undefined' ? message : AESI18n.t(message);
    button.addEventListener('click', async () => {
        button.disabled = true;
        status.textContent = label('Loading...');
        try {
            field.value = await collect();
            field.hidden = false;
            await navigator.clipboard.writeText(field.value);
            status.textContent = label('Diagnostics copied.');
        } catch {
            status.textContent = label('Copy the diagnostics below.');
            field.focus();
            field.select();
        } finally {
            button.disabled = false;
        }
    });
})();
