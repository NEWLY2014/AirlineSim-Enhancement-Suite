// The popup can report on a tab even when Chrome did not inject AES into it.
(() => {
    const surface = chrome.extension?.getViews?.({type:'popup'}).includes(window) ? 'toolbar' : 'page';
    function record(event: 'popup-script-start' | 'popup-controls-ready' | 'popup-status-ready') {
        if (typeof AESStartupHistory !== 'undefined') {
            void AESStartupHistory.append('activity', event, {detail:surface}).catch(() => {});
        }
    }
    record('popup-script-start');
    const manifest = chrome.runtime.getManifest();
    const version = manifest.version_name || manifest.version;
    document.getElementById('aes-openOptions-btn')?.addEventListener('click', () => chrome.runtime.openOptionsPage());

    async function probe(tabId: number): Promise<AESModel.StartupStatus | undefined> {
        let timeout: number | undefined;
        try {
            return await Promise.race([
                chrome.tabs.sendMessage(tabId, {type: 'AES_STARTUP_STATUS'}, {frameId: 0}),
                new Promise<undefined>(resolve => { timeout = window.setTimeout(resolve, 2000); }),
            ]);
        } finally {
            window.clearTimeout(timeout);
        }
    }

    async function pageStatus(status: HTMLElement): Promise<string> {
        const unreachable = 'No reply from this tab. Open your airline’s Dashboard, check AES site access and reload the page.';
        try {
            const [tab] = await chrome.tabs.query({active: true, currentWindow: true});
            if (tab?.id === undefined) return AESI18n.t(unreachable);
            if (tab.url && !/^https:\/\/(?:[\w-]+\.)*airlinesim\.aero\/(?:(?:app|action|distribution-system)\/|ui(?:[\/?#]|$))/i.test(tab.url)) {
                return AESI18n.t('Open your airline’s Dashboard to check AES.');
            }
            let reply = await probe(tab.id);
            const pending = 'AES is waiting for its saved language.';
            if (reply?.preferenceReadStatus === 'pending' && !reply.failureCode) {
                status.textContent = AESI18n.t(pending);
                // Allow the content script’s language read deadline to elapse, then ask the same tab.
                await new Promise(resolve => window.setTimeout(resolve, 3100));
                reply = await probe(tab.id);
            }
            if (!reply) return AESI18n.t(unreachable);
            if (reply.version !== version) return AESI18n.t('Page startup reported {0}.', {0: 'AES_VERSION_MISMATCH'});
            if (reply.serverErrorDocument) return AESI18n.t('AirlineSim returned an error page. AES is waiting for a game page.');
            if (reply.failureCode) return AESI18n.t('Page startup reported {0}.', {0: reply.failureCode});
            if (!reply.sharedComponentsAvailable || !reply.storageInterfaceAvailable) {
                return AESI18n.t('The page script is connected, but some AES components are unavailable.');
            }
            if (reply.preferenceReadStatus === 'timeout' || reply.preferenceReadStatus === 'error') {
                const code = reply.preferenceReadStatus === 'timeout' ? 'AES_LANGUAGE_TIMEOUT' : 'AES_LANGUAGE_READ_ERROR';
                return AESI18n.t('AES is connected. The saved language could not be read ({0}).', {0: code});
            }
            if (reply.preferenceReadStatus === 'pending') return AESI18n.t(pending);
            return reply.menuMounted ? AESI18n.t('Connected. The AES menu is present.')
                : AESI18n.t('Connected. The page has no AES menu yet.');
        } catch {
            return AESI18n.t(unreachable);
        }
    }

    AESI18n.whenReady(async () => {
        AESI18n.localize(document.body);
        document.getElementById('aes-version')!.textContent = AESI18n.t('Version {0}', {0: version});
        const status = document.getElementById('aes-page-status')!;
        record('popup-controls-ready');
        status.textContent = await pageStatus(status);
        record('popup-status-ready');
    });
})();
