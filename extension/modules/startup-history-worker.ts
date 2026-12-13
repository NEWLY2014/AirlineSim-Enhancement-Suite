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
    const phases = new Set(['not-started','waiting-context','reading-settings','settings-failed','mounted','error-page']);
    async function probe(tab: number) {
        let timer: ReturnType<typeof setTimeout> | undefined;
        try {
            const timeout = new Promise<string>(resolve => { timer = setTimeout(() => resolve('probe-timeout'), 3000); });
            const ping = chrome.tabs.sendMessage(tab, {type:'AES_HISTORY_PING'}, {frameId:0}).then(reply => {
                if (reply?.phase === 'other-page') return 'other-page';
                return phases.has(reply?.phase) ? String(reply.phase) : 'probe-empty';
            }, () => 'probe-unreachable');
            return await Promise.race([ping,timeout]);
        } finally { clearTimeout(timer); }
    }
    // Supersede a pending check when a tab navigates or closes.
    const checking = new Map<number, symbol>();
    chrome.tabs.onRemoved.addListener(tab => { checking.delete(tab); });
    chrome.tabs.onUpdated.addListener((tab, change, info) => {
        if (change.status === 'loading' || change.url) checking.delete(tab);
        if (change.status !== 'complete') return;
        const match = dashboard.exec(info.url || '');
        if (!match) return;
        const fields = {tab, world:match[1]};
        record('activity', 'dashboard-load-complete', fields);
        const token = Symbol();
        checking.set(tab, token);
        void (async () => {
            for (let attempt = 0; attempt < 2; attempt++) {
                const phase = await probe(tab);
                if (checking.get(tab) !== token || phase === 'other-page') return;
                const answered = phases.has(phase);
                if (answered) record('activity','probe-answered',{...fields,detail:phase});
                if (answered && phase !== 'not-started') return;
                if (attempt) {
                    record('changes', answered ? 'dashboard-entry-missing' : phase, fields);
                    return;
                }
                record('activity','probe-retry',{...fields,detail:phase});
                await new Promise(resolve => setTimeout(resolve, 2000));
                if (checking.get(tab) !== token) return;
            }
        })().finally(() => { if (checking.get(tab) === token) checking.delete(tab); });
    });
    const recoveryStages = new Set(['dashboard-entry-absent','dashboard-recovery-unavailable','dashboard-recovery-blocked',
        'dashboard-recovery-start','dashboard-recovery-mounted','dashboard-recovery-failed']);
    const stages = new Set([...recoveryStages,'script-start','reload','navigate','back_forward','discard-reload','bfcache-restore',
        'dashboard-waiting-context','dashboard-reading-settings','dashboard-settings-failed','dashboard-mounted',
        'menu-mounted','menu-missing','checks-passed','failure-shared','failure-storage','failure-target','failure-init','failure-updated']);
    chrome.runtime.onMessage.addListener((msg, sender, reply) => {
        if (msg?.type !== 'AES_STARTUP_EVENT' || sender.id !== chrome.runtime.id || sender.frameId !== 0 ||
            !stages.has(msg.stage) || !Number.isFinite(msg.at)) return;
        const match = dashboard.exec(sender.url || '');
        if (!match || sender.tab?.id === undefined) return;
        const fields = {world:match[1], tab:sender.tab.id, document:sender.documentId, observedAt:msg.at,
            detail: msg.stage.startsWith('failure-') && typeof msg.module === 'string' && /^[a-zA-Z0-9_:/.-]{1,80}$/.test(msg.module) ? msg.module : undefined};
        void AESStartupHistory.append(recoveryStages.has(msg.stage) || msg.stage.startsWith('failure-') || msg.stage === 'dashboard-settings-failed' ? 'changes' : 'activity', msg.stage, fields)
            .then(() => reply(true), () => reply(false));
        return true;
    });
})();
