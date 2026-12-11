(() => {
    function record(...args: Parameters<typeof AESStartupHistory.append>) {
        void AESStartupHistory.append(...args).catch(() => {});
    }
    const dashboard = /^https:\/\/([a-z0-9.-]+\.airlinesim\.aero)\/app\/enterprise\/dashboard(?:[/?#;]|$)/i;
    chrome.runtime.onStartup.addListener(() => record('changes','browser-startup'));
    chrome.runtime.onInstalled.addListener(info => record('changes', 'extension-' + info.reason, {detail:info.previousVersion}));
    function permissionChange(event: string, change: chrome.permissions.Permissions) {
        if (change.origins?.some(origin => origin.includes('airlinesim.aero'))) record('changes', event);
    }
    chrome.permissions.onAdded.addListener(change => permissionChange('game-permission-added', change));
    chrome.permissions.onRemoved.addListener(change => permissionChange('game-permission-removed', change));
    chrome.tabs.onUpdated.addListener((tab, change, info) => {
        if (change.status !== 'complete') return;
        const match = dashboard.exec(info.url || '');
        if (!match) return;
        const fields = {tab, world:match[1]};
        record('activity', 'dashboard-load-complete', fields);
        // A second observer can leave evidence even if content scripts never start.
        let timer: ReturnType<typeof setTimeout> | undefined;
        const timeout = new Promise<string>(resolve => { timer = setTimeout(() => resolve('probe-timeout'), 3000); });
        const probe = chrome.tabs.sendMessage(tab, {type:'AES_HISTORY_PING'}, {frameId:0})
            .then(reply => reply === true ? 'probe-answered' : 'probe-empty',
                () => 'probe-unreachable');
        void Promise.race([probe, timeout]).then(event => {
            clearTimeout(timer);
            record(event === 'probe-answered' ? 'activity' : 'changes', event, fields);
        });
    });
    const stages = new Set(['script-start','reload','navigate','back_forward','discard-reload','bfcache-restore',
        'dashboard-waiting-context','dashboard-reading-settings','dashboard-settings-failed','dashboard-mounted',
        'menu-mounted','menu-missing','checks-passed','failure-shared','failure-storage','failure-target','failure-init','failure-updated']);
    chrome.runtime.onMessage.addListener((msg, sender, reply) => {
        if (msg?.type !== 'AES_STARTUP_EVENT' || sender.id !== chrome.runtime.id || sender.frameId !== 0 ||
            !stages.has(msg.stage) || !Number.isFinite(msg.at)) return;
        const match = dashboard.exec(sender.url || '');
        if (!match || sender.tab?.id === undefined) return;
        const fields = {world:match[1], tab:sender.tab.id, document:sender.documentId, observedAt:msg.at,
            detail: msg.stage.startsWith('failure-') && typeof msg.module === 'string' && /^[a-zA-Z0-9_:/.-]{1,80}$/.test(msg.module) ? msg.module : undefined};
        void AESStartupHistory.append(msg.stage.startsWith('failure-') || msg.stage === 'dashboard-settings-failed' ? 'changes' : 'activity', msg.stage, fields)
            .then(() => reply(true), () => reply(false));
        return true;
    });
})();
