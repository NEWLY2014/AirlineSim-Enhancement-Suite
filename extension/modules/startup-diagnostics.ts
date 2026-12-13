declare const AES_STARTUP_CATALOG: Record<string,Record<string,string>>;
/** Independent startup UI: must run before jQuery, translations and helpers. */
namespace AESStartup {
    const messages = {
        shared:'AES could not start: shared components are unavailable. Reload the page; if this continues, copy the diagnostics for support.',
        updated:'AES was updated or disconnected. Reload this page to reconnect.',
        storage:'AES could not access saved data. Reload the page and try again.',
        target:'AES could not find the page area required by this feature.',
        init:'An AES feature could not start. Copy the diagnostics for support.'
    };
    type Kind = keyof typeof messages;
    // Bundled separately so a parse failure in helpers cannot disable this UI.

    export const dashboard = /^\/app\/enterprise\/dashboard(?:[;/]|$)/.test(location.pathname);
    // Only allow fixed feature names. Never copy page values, storage keys or errors here.
    const path = location.pathname;
    const enterprise = path.startsWith('/app/info/enterprises/');
    const expected: Record<string, boolean> = {
        content_dashboard: dashboard,
        content_inventory: path.startsWith('/app/com/inventory/'),
        content_enterpriseOverview: enterprise,
        content_flightSchedule: enterprise && new URLSearchParams(location.search).get('tab') === '3',
        content_settings: path.startsWith('/app/enterprise/settings'),
        content_personnelManagement: path.startsWith('/action/enterprise/staffOverview'),
        content_aircraftFlights: /^\/app\/fleets\/aircraft\/[^/]+\/1(?:[;/]|$)/.test(path),
        content_aircraftFlightPlan: /^\/app\/fleets\/aircraft\/[^/]+\/0(?:[;/]|$)/.test(path),
        content_fleetManagement: path.startsWith('/app/fleets') && !path.startsWith('/app/fleets/aircraft/'),
        'module:flight-info': path.startsWith('/action/info/flight'),
        'module:online-reservation-system': path.startsWith('/app/info/ors')
    };
    const features: Record<string, AESModel.FeatureStatus> = Object.create(null);
    for (const name of Object.keys(expected)) {
        if (expected[name]) features[name] = {stage:'not-started', retries:0, timeouts:0};
    }
    export function featureStage(name: string, stage: AESModel.FeatureStatus['stage']) {
        if (features[name]) features[name].stage = stage;
    }
    export function featureRead(name: string, status: NonNullable<AESModel.FeatureStatus['lastRead']>, timeout = false) {
        const feature = features[name];
        if (!feature) return;
        feature.lastRead = status;
        if (status === 'retrying') feature.retries++;
        if (timeout) feature.timeouts++;
    }
    const recent: Array<{stage:string; at:number}> = [];
    function trace(stage: string, module?: string) {
        if (!dashboard) return;
        const entry = {stage, at:Date.now(), ...(module && {module})};
        recent.push(entry);
        if (recent.length > 24) recent.shift();
        try { void chrome.runtime.sendMessage({type:'AES_STARTUP_EVENT', ...entry}).catch(() => {}); }
        catch { /* A disconnected document keeps its in-memory trace. */ }
    }
    let dashboardPhase: AESModel.StartupStatus['dashboardPhase'] = 'not-started';
    let fallback: (() => void) | undefined;
    let recovering = false;
    const initialPath = location.pathname;
    export function dashboardEntryNeeded() {
        return dashboard && location.pathname === initialPath && dashboardPhase === 'not-started';
    }
    export function registerDashboardRecovery(start: () => void) {
        if (dashboardEntryNeeded()) fallback = start;
    }
    function checkDashboardEntry() {
        if (!dashboardEntryNeeded() || recovering || runtimeDisconnected()) return;
        if (typeof AESGamePage !== 'undefined' && AESGamePage.isErrorDocument(document)) return;
        trace('dashboard-entry-absent');
        if (!available() || typeof AESGamePage === 'undefined' || typeof AESI18n === 'undefined' ||
            typeof $ !== 'function' || !storageAvailable()) {
            trace('dashboard-recovery-blocked');
            if (!storageAvailable()) report('storage', new Error('chrome.storage.local is unavailable'), 'storage');
            else report('helpers', new Error('Dashboard dependencies unavailable'), 'shared');
            return;
        }
        const start = fallback;
        fallback = undefined;
        if (!start) {
            trace('dashboard-recovery-unavailable');
            report('content_dashboard', new Error('Dashboard entry unavailable'), 'init');
            return;
        }
        recovering = true;
        trace('dashboard-recovery-start');
        try {
            start();
            if (dashboardEntryNeeded()) throw new Error('Dashboard did not start');
        } catch (error) {
            recovering = false;
            trace('dashboard-recovery-failed');
            report('content_dashboard', error, classify(error) || 'init');
        }
    }
    export function setDashboardPhase(phase: AESModel.DashboardPhase) {
        if (!dashboard || dashboardPhase === phase) return;
        dashboardPhase = phase;
        trace('dashboard-' + phase);
        if (recovering && (phase === 'mounted' || phase === 'settings-failed')) {
            recovering = false;
            trace(phase === 'mounted' ? 'dashboard-recovery-mounted' : 'dashboard-recovery-failed');
            if (phase === 'mounted' && shown === 'init' && failedModule === 'content_dashboard.js') {
                banner?.remove();
                shown = undefined;
            }
        }
    }
    let ownsMenu: ((menu: Element) => boolean) | undefined;
    export function registerMenuProbe(probe: (menu: Element) => boolean) {
        ownsMenu = probe;
    }
    let lastMounted: boolean | undefined;
    export function menuState(mounted: boolean) {
        if (lastMounted === mounted) return;
        lastMounted = mounted;
        trace(mounted ? 'menu-mounted' : 'menu-missing');
    }
    if (dashboard) {
        trace('script-start');
        // One check per document, independent of the worker's lifetime and tab focus.
        window.setTimeout(checkDashboardEntry, 1200);
        const navigation = performance.getEntriesByType?.('navigation')[0] as PerformanceNavigationTiming | undefined;
        if (navigation) trace(navigation.type);
        if ((document as Document & {wasDiscarded?:boolean}).wasDiscarded) trace('discard-reload');
        window.addEventListener('pageshow', event => { if (event.persisted) trace('bfcache-restore'); });
    }
    let shown: Kind | undefined;
    let failedModule: string | undefined;
    let banner: HTMLElement | undefined;
    let waitingModule: string | undefined;
    export function targetReady(module: string) {
        featureStage(module, 'target-ready');
        if (waitingModule !== module) return;
        banner?.remove();
        waitingModule = undefined;
        shown = undefined;
    }
    let version = 'unknown';
    let prefix = '';
    try {
        const manifest = chrome.runtime.getManifest();
        version = manifest.version_name || manifest.version;
        prefix = chrome.runtime.getURL('');
    } catch { /* Keep diagnostics usable after invalidation. */ }
    function language() {
        try { if(typeof AESI18n !== 'undefined')return AESI18n.locale(); } catch { /* Independent fallback. */ }
        const tag=(document.documentElement.lang || 'en').toLowerCase();
        return tag.startsWith('zh')?'zh-TW':tag.split('-')[0];
    }
    function translate(text:string) {return AES_STARTUP_CATALOG[language()]?.[text] || text;}
    function available() {try{return typeof AES !== 'undefined';}catch{return false;}}
    function storageAvailable() {try{return !!chrome.storage?.local;}catch{return false;}}
    function runtimeDisconnected() {
        // This synchronous manifest read needs no service worker. Chromium can
        // remove the API or leave an object that throws after an extension update.
        try { return !globalThis.chrome?.runtime?.getManifest(); } catch { return true; }
    }
    function diagnosticPage(url: URL | Location) {
        // Matrix parameters can contain a session identifier even without a query string.
        return url.origin + url.pathname.replace(/;[^/]*/g, '');
    }
    function sanitize(text:string) {
        // LevelDB errors can contain the OS account name and the full browser profile path.
        const backend = text.match(/\b(IO error|Corruption):/i);
        if (backend && /(?:\b[a-z]:[\\/]|(?:^|[\s"'(])(?:\/[^/]|\\\\))/i.test(text)) {
            const file = text.match(/[/\\](LOCK|CURRENT|MANIFEST-\d+|\d+\.(?:ldb|sst|log))\b/i)?.[1];
            const reason = text.match(/\b(?:access (?:is )?denied|permission denied|not an sstable(?: \(footer too short\))?)/i)?.[0];
            return [backend[1] + ':', file ? '[profile]/' + file : '[profile]', reason].filter(Boolean).join(' ');
        }
        return text.replace(/https?:\/\/[^\s"'<>]+/g,raw=>{
            try{const url=new URL(raw);return diagnosticPage(url);}catch{return '[URL]';}
        }).slice(0,1500);
    }
    export function classify(error:unknown):Kind | undefined {
        const text=error instanceof Error?error.message:String(error);
        if(/extension context invalidated/i.test(text))return 'updated';
        if(/(?:AES|AESI18n|\$|jQuery) is not defined|Cannot access '(?:AES|AESI18n)' before initialization/.test(text))return 'shared';
        const extensionStorage = /\bchrome\.storage\.local\b/i.test(text);
        if (extensionStorage && /unavailable|quota|corruption|IO error/i.test(text)) return 'storage';
        if (/^(?:IO error|Corruption):.*[/\\]Local Extension Settings[/\\]/i.test(text) ||
            /^Corruption: not an sstable\b/i.test(text) ||
            /^IO error:.*[/\\]LOCK\b.*(?:access (?:is )?denied|permission denied)\b/i.test(text)) return 'storage';
        if(/insertion target .*not found|Current airline header did not finish loading/i.test(text))return 'target';
    }
    export function report(module:string,error:unknown,kind:Kind='init') {
        featureStage(module, 'failed');
        if (recovering && module === 'content_dashboard' && kind !== 'target') {
            recovering = false;
            trace('dashboard-recovery-failed');
        }
        if(shown === 'updated')return;
        if (runtimeDisconnected()) kind = 'updated';
        if (shown) {
            if (kind !== 'updated') return;
            banner?.remove();
        }
        shown=kind;
        failedModule=module;
        trace('failure-' + kind, module);
        waitingModule = kind === 'target' ? module : undefined;
        const details=JSON.stringify({version,browser:navigator.userAgent,page:diagnosticPage(location),
            module:sanitize(module),code:'AES_STARTUP_'+kind.toUpperCase(),
            error:sanitize(error instanceof Error?error.message:String(error)),
            sharedComponentsAvailable:available(),storageInterfaceAvailable:storageAvailable()},null,2);
        const render=()=>{
            if(shown !== kind || document.getElementById('aes-startup-error'))return;
            const root=document.createElement('section');root.id='aes-startup-error';root.lang=language();root.setAttribute('role','alert');
            banner = root;
            root.style.cssText='padding:12px;margin:8px;border:1px solid #a94442;background:#f2dede;color:#702b29;font:14px/1.5 system-ui;overflow-wrap:anywhere;';
            const message=document.createElement('div');message.textContent=translate(messages[kind]);root.append(message);
            const button=(label:string,action:()=>void)=>{const b=document.createElement('button');b.type='button';b.textContent=translate(label);b.style.cssText='margin:8px 8px 0 0;font:inherit;';b.addEventListener('click',action);root.append(b);return b;};
            button('Reload page',()=>location.reload());
            button('Copy diagnostics',()=>{void (async()=>{
                try{await navigator.clipboard.writeText(details);status.textContent=translate('Diagnostics copied.');}
                catch{
                    status.textContent=translate('Copy the diagnostics below.');
                    if(root.querySelector('textarea'))return;
                    const field=document.createElement('textarea');field.readOnly=true;field.value=details;
                    field.setAttribute('aria-label',translate('Copy diagnostics'));field.style.cssText='display:block;width:100%;height:160px;box-sizing:border-box;';root.append(field);field.focus();field.select();
                }
            })();});
            button('Dismiss',()=>root.remove());
            const status=document.createElement('span');status.setAttribute('role','status');root.append(status);
            (document.body || document.documentElement).prepend(root);
        };
        if(document.body)render();else document.addEventListener('DOMContentLoaded',render,{once:true});
    }
    export function check() {
        if(!available())report('helpers',new Error('AES is not defined'),'shared');
        else if(!storageAvailable())report('storage',new Error('chrome.storage.local is unavailable'),'storage');
        else trace('checks-passed');
    }
    function checkConnection() {
        if (shown !== 'updated' && runtimeDisconnected()) report('runtime',new Error('Extension context invalidated'),'updated');
    }
    // Keep the toolbar probe independent of helpers, translations and stored settings.
    try {
        chrome.runtime.onMessage?.addListener((message, sender, reply) => {
            if (message?.type === 'AES_HISTORY_PING' && chrome.runtime.id && sender.id === chrome.runtime.id &&
                sender.url === chrome.runtime.getURL('background.js')) {
                const errorPage = typeof AESGamePage !== 'undefined' && AESGamePage.isErrorDocument(document);
                reply({phase: !dashboard ? 'other-page' : errorPage ? 'error-page' : dashboardPhase});
                return;
            }
            if (message?.type !== 'AES_STARTUP_STATUS' || !chrome.runtime.id ||
                sender.id !== chrome.runtime.id) return;
            const fromOptions = sender.url === chrome.runtime.getURL('options.html');
            if (!fromOptions && sender.url !== chrome.runtime.getURL('popup.html')) return;
            const menu = document.getElementById('aes-menu');
            reply({
                version,
                readyState: document.readyState,
                sharedComponentsAvailable: available(),
                storageInterfaceAvailable: storageAvailable(),
                preferenceReadStatus: typeof AESI18n !== 'undefined' ? AESI18n.preferenceReadStatus : undefined,
                serverErrorDocument: typeof AESGamePage !== 'undefined' && AESGamePage.isErrorDocument(document),
                menuMounted: !!menu,
                ...(fromOptions && dashboard && {recent, dashboardPhase,
                    dashboardTargetPresent: !!document.getElementById('enterprise-dashboard'),
                    dashboardPanelPresent: !!document.getElementById('aes-dashboard-root'),
                    dashboardSelectorPresent: !!document.querySelector('#aes-dashboard-root #aes-select-dashboard-main')}),
                ...(fromOptions && {features, menuOwnedByCurrentInstance: menu && ownsMenu ? ownsMenu(menu) : null,
                    menuTriggerHasLayout: !!menu?.firstElementChild?.getClientRects().length,
                    menuHasLayout: !!menu?.getClientRects().length,
                    menubarPresent: !!document.querySelector('[role="menubar"]')}),
                failureCode: shown ? 'AES_STARTUP_' + shown.toUpperCase() : null
            } satisfies AESModel.StartupStatus);
        });
    } catch { /* Existing tabs can still show the reload notice after disconnection. */ }
    window.addEventListener('pageshow',checkConnection);
    window.addEventListener('focus',checkConnection);
    document.addEventListener('visibilitychange',() => {
        if (document.visibilityState === 'visible') checkConnection();
    });
    function reportUncaught(file: string, error: unknown) {
        const sharedFile = file === 'helpers.js' || file.startsWith('js/vendor/jquery-');
        const kind = classify(error) || (sharedFile && (!available() || error instanceof SyntaxError) ? 'shared' : 'init');
        if (!shown && kind === 'init' && !runtimeDisconnected() && available() && typeof AES.writeLog === 'function') {
            // Retain the first uncaught AES error in the existing local log even when no UI has mounted.
            try { AES.writeLog('error', file, sanitize(error instanceof Error ? error.message : String(error))); }
            catch { /* The independent banner also works with partially loaded helpers. */ }
        }
        report(file, error, kind);
    }
    window.addEventListener('error',event=>{
        if(!prefix || !event.filename.startsWith(prefix))return;
        reportUncaught(event.filename.slice(prefix.length), event.error || event.message);
    });
    window.addEventListener('unhandledrejection',event=>{
        const error=event.reason;
        if(!prefix || !(error instanceof Error) || !error.stack?.includes(prefix))return;
        reportUncaught('runtime',error);
    });
}
