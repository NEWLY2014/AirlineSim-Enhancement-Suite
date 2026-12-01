/** One transaction queue for background read/merge/write operations. */
class AESStorage {
    private static pending: Array<() => void> = [];
    private static busy = false;
    private static enqueue(action: (finish: () => void) => void) {
        this.pending.push(() => action(() => {this.busy=false;this.drain();}));
        this.drain();
    }
    static get(keys: string | string[] | null): Promise<Record<string, unknown>> {
        return new Promise((resolve,reject) => chrome.storage.local.get(keys, data => {
            if (chrome.runtime.lastError) reject(new Error(chrome.runtime.lastError.message)); else resolve(data);
        }));
    }
    // Call these primitives only inside run(): keep the whole read/modify/write transaction together.
    static set(values: Record<string, unknown>): Promise<void> {
        return new Promise((resolve,reject) => chrome.storage.local.set(values, () => {
            if (chrome.runtime.lastError) reject(new Error(chrome.runtime.lastError.message)); else resolve();
        }));
    }
    static remove(keys: string | string[]): Promise<void> {
        return new Promise((resolve,reject) => chrome.storage.local.remove(keys, () => {
            if (chrome.runtime.lastError) reject(new Error(chrome.runtime.lastError.message)); else resolve();
        }));
    }
    static clear(): Promise<void> {
        return new Promise((resolve,reject) => chrome.storage.local.clear(() => {
            if (chrome.runtime.lastError) reject(new Error(chrome.runtime.lastError.message)); else resolve();
        }));
    }
    static run<T>(action: () => Promise<T>, allowRecovery = false): Promise<T> {
        return new Promise<T>((resolve,reject) => this.enqueue(finish => {
            let result: Promise<T>;
            try {result=(async () => {
                if (!allowRecovery && (await this.get('aesRestoreRecoveryV1')).aesRestoreRecoveryV1 !== undefined) {
                    throw new Error('Recover the previous interrupted restore before trying again.');
                }
                return action();
            })();} catch(error) {result=Promise.reject(error);}
            void result.then(resolve,reject).finally(finish);
        }));
    }
    private static drain() {
        if (this.busy || !this.pending.length) return;
        this.busy=true;
        this.pending.shift()!();
    }
    static merge(before: unknown, after: unknown, current: unknown): unknown {
        const equal = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
        const record = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
        if (current === undefined && (before === undefined || (Array.isArray(before) && !before.length))) return after;
        if (equal(before, after)) return current;
        if (equal(current, before) || equal(current, after)) return after;
        if (record(after) && (before === undefined || record(before)) && record(current)) {
            const result = {...current};
            for (const key of new Set([...Object.keys(before || {}), ...Object.keys(after)])) {
                if (['__proto__','constructor','prototype'].includes(key)) throw new Error('Invalid record field.');
                const value = this.merge(before?.[key], after[key], current[key]);
                if (value === undefined) delete result[key]; else result[key] = value;
            }
            return result;
        }
        if (Array.isArray(before) && Array.isArray(after) && Array.isArray(current)) {
            if ([...before,...after,...current].every(v => typeof v === 'string')) {
                const removed = before.filter(v => !after.includes(v));
                return [...new Set([...current.filter(v => !removed.includes(v)), ...after.filter(v => !before.includes(v))])];
            }
            const keyed = (values: unknown[]): values is Array<Record<string, unknown>> => values.every(v => record(v) && v.aircraftId != null) && new Set(values.map(v => String((v as Record<string,unknown>).aircraftId))).size === values.length;
            if (keyed(before) && keyed(after) && keyed(current)) {
                const index = (values: Array<Record<string,unknown>>) => Object.fromEntries(values.map(v => [String(v.aircraftId), v]));
                return Object.values(this.merge(index(before), index(after), index(current)) as Record<string,unknown>);
            }
        }
        throw new Error('This record changed in another page. Refresh before retrying.');
    }
}
/** Background-only mutations. Keep read/compare/write in one worker queue. */
(() => {
    const record = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object' && !Array.isArray(value);
    const getLocal = AESStorage.get;
    const setLocal = AESStorage.set;
    const removeLocal = AESStorage.remove;
    chrome.runtime.onMessage.addListener((message: unknown, sender, reply) => {
        if (!record(message) || message.type !== 'AES_PRUNE_HISTORY') return false;
        if (sender.id !== chrome.runtime.id || sender.url !== 'chrome-extension://' + chrome.runtime.id + '/options.html') {
            reply({ok:false,error:'Open AES options to clean history.'});return false;
        }
        void AESStorage.run(async () => {
            const stored = await new Promise<Record<string,unknown>>((resolve,reject) => chrome.storage.local.get(null, data => {
                if (chrome.runtime.lastError) reject(new Error(chrome.runtime.lastError.message));else resolve(data);
            }));
            const cutoff = new Date();cutoff.setDate(cutoff.getDate()-30);
            const old = (value: unknown) => {
                if (typeof value !== 'string' && typeof value !== 'number') return false;
                const text=String(value);
                const date=/^\d{8}$/.test(text) ? new Date(Number(text.slice(0,4)),Number(text.slice(4,6))-1,Number(text.slice(6,8))) : new Date(text);
                if (/^\d{8}$/.test(text) && (date.getFullYear()!==Number(text.slice(0,4)) || date.getMonth()+1!==Number(text.slice(4,6)) || date.getDate()!==Number(text.slice(6,8)))) return false;
                return Number.isFinite(date.getTime()) && date.getTime()<cutoff.getTime();
            };
            const updates: Record<string,unknown> = {}, removals: string[] = [];
            let snapshots=0;
            for (const [key,item] of Object.entries(stored)) {
                if (key==='settings' || key==='aesRestoreRecoveryV1' || !record(item)) continue;
                if (key.startsWith('aesLog_') || item.type==='log') {
                    if (old(item.date || key.slice(7))) removals.push(key);
                    continue;
                }
                const next={...item};let changed=false;
                for (const field of ['date','tab0','tab2','captures']) {
                    if (!record(item[field])) continue;
                    const entries=Object.entries(item[field]);
                    const kept=entries.filter(([date,snapshot]) => !old(field==='captures' && record(snapshot) ? snapshot.date || snapshot.capturedAt : date));
                    if (kept.length !== entries.length) {next[field]=Object.fromEntries(kept);snapshots+=entries.length-kept.length;changed=true;}
                }
                const hasCaptures=record(next.captures) && Object.keys(next.captures).length>0;
                if (record(next.date) && !Object.keys(next.date).length && !hasCaptures) removals.push(key);
                else if (!item.date && old(item.updateTime) && !hasCaptures) removals.push(key);
                else if (changed) {
                    if (item.type === 'schedule') AESScheduleHistory.discardUnusedTables(next);
                    updates[key]=next;
                }
            }
            if (Object.keys(updates).length) await setLocal(updates);
            if (removals.length) await removeLocal(removals);
            return {ok:true,records:removals.length,snapshots};
        }).then(reply,error=>reply({ok:false,error:String(error)}));
        return true;
    });
    chrome.runtime.onMessage.addListener((message: unknown, sender, reply) => {
        if (!record(message) || (message.type !== 'AES_REMOVE_FLEET_AIRCRAFT' && message.type !== 'AES_SETTINGS_CAS' && message.type !== 'AES_FLIGHT_PLAN_JOB' && message.type !== 'AES_RECORD_PATCH')) return false;
        if (sender.id !== chrome.runtime.id || sender.frameId !== 0 || !sender.tab?.id || !sender.documentId ||
            !sender.url || !/^https:\/\/[^/]+\.airlinesim\.aero\//.test(sender.url)) {
            reply({ok:false, error:'A top-level AirlineSim page is required.'}); return false;
        }
        void AESStorage.run(() => new Promise<unknown>(resolve => {
            const respond = resolve;
            if (message.type === 'AES_REMOVE_FLEET_AIRCRAFT') {
                void (async () => {
                    const url = new URL(sender.url!);
                    if (url.pathname !== '/app/enterprise/dashboard' || !/^\d+$/.test(String(message.ownerId)) ||
                        !Array.isArray(message.aircraftIds) || !message.aircraftIds.every(id => /^\d+$/.test(id)) ||
                        !Array.isArray(message.registrations)) throw new Error('Invalid record scope.');
                    const ids = new Set(message.aircraftIds);
                    const registrations = new Set(message.registrations);
                    const server = url.hostname.split('.')[0];
                    const key = server + message.ownerId + 'aircraftFleet';
                    const current = (await getLocal(key))[key];
                    if (!record(current) || !Array.isArray(current.fleet)) throw new Error('Invalid record scope.');
                    const removed: string[] = [];
                    const fleet = current.fleet.filter(aircraft => {
                        if (!record(aircraft)) return true;
                        if (!aircraft.aircraftId) return !registrations.has(aircraft.registration);
                        if (!ids.has(String(aircraft.aircraftId))) return true;
                        removed.push(server + 'aircraftFlights' + aircraft.aircraftId);
                        return false;
                    });
                    await setLocal({[key]:{...current, fleet}});
                    if (removed.length) await removeLocal(removed);
                    return {ok:true};
                })().then(respond, error => respond({ok:false,error:String(error)}));
                return;
            }
            if (message.type === 'AES_RECORD_PATCH') {
                void (async () => {
                    const prefix = new URL(sender.url!).hostname.split('.')[0];
                    const key = message.key;
                    if (typeof key !== 'string' || !key.startsWith(prefix) || !/^(?:\d+(?:_\d+)?competitorMonitoring|\d+competitorMonitoringIndex|\d+aircraftFleet|aircraftFlights\d+|flightInfo\d+|\d+personnelManagement|\d+aircraftFlightPlanHub\d+|\d+[A-Z]{6}routeAnalysis)$/.test(key.slice(prefix.length))) throw new Error('Invalid record scope.');
                    const current = (await getLocal(key))[key];
                    const inventory = key.endsWith('routeAnalysis');
                    if (inventory && (!/^\/app\/com\/inventory\//.test(new URL(sender.url!).pathname) ||
                        (JSON.stringify(current) !== JSON.stringify(message.before) && JSON.stringify(current) !== JSON.stringify(message.after)))) {
                        throw new Error('This record changed in another page. Refresh before retrying.');
                    }
                    const value = inventory ? message.after : AESStorage.merge(message.before, message.after, current);
                    if (value === undefined) throw new Error('Cannot remove this record.');
                    await setLocal({[key]: value});
                    return {ok:true, value};
                })().then(respond, error => respond({ok:false,error:String(error instanceof Error ? error.message : error)}));
                return;
            }
            if (message.type === 'AES_SETTINGS_CAS') {
                if (!record(message.next)) { respond({ok:false,error:'Invalid settings.'}); return; }
                void (async () => {
                    const result = await getLocal('settings');
                    const current = record(result.settings) ? result.settings : {};
                    if (JSON.stringify(current) !== message.expected) return {ok:true,conflict:true};
                    await setLocal({settings:message.next});
                    return {ok:true};
                })().then(respond,error=>respond({ok:false,error:String(error)}));
                return;
            }
            void (async () => {
                const url = new URL(sender.url!);
                const aircraft = url.pathname.match(/^\/app\/fleets\/aircraft\/(\d+)\/0(?:[;/]|$)/)?.[1];
                const prefix = url.hostname.split('.')[0];
                const key = message.key;
                if (!aircraft || typeof key !== 'string' || !key.startsWith(prefix) ||
                    !/^\d+flightPlanSchedulingJob$/.test(key.slice(prefix.length))) throw new Error('Invalid scheduling scope.');
                const ownerKey = 'aesJobOwner:' + key;
                const raw = (await getLocal(key))[key];
                const current = record(raw) ? raw : null;
                const owner = (await chrome.storage.session.get(ownerKey))[ownerKey];
                const active = raw != null && (!current || !['done','error'].includes(String(current.status)));
                if (message.op === 'create' || message.op === 'claim') {
                    if (message.op === 'create' && active) throw new Error('Another scheduling job exists. Open its aircraft to resume or stop it.');
                    if (message.op === 'claim' && current?.targetAircraftId != null && String(current.targetAircraftId) !== aircraft) throw new Error('Open the target aircraft to manage this job.');
                    if (record(owner) && owner.tab !== sender.tab!.id && raw != null) {
                        let live = false;
                        try { await chrome.tabs.get(Number(owner.tab)); live = true; } catch { /* Closed tab: explicit recovery is allowed. */ }
                        if (live) throw new Error('Scheduling is controlled by another tab.');
                    }
                    const token = crypto.randomUUID();
                    if (message.op === 'create') {
                        if (!record(message.job) || String(message.job.targetAircraftId) !== aircraft) throw new Error('Invalid target aircraft.');
                        await setLocal({[key]:{...message.job, _aesJobId:token}});
                    }
                    await chrome.storage.session.set({[ownerKey]:{token, tab:sender.tab!.id, document:sender.documentId,
                        jobId:message.op === 'create' ? token : current?._aesJobId ?? null}});
                    return {ok:true,token};
                }
                if (!record(owner) || owner.token !== message.token || owner.tab !== sender.tab!.id || owner.document !== sender.documentId ||
                    owner.jobId !== (current?._aesJobId ?? null)) throw new Error('Scheduling ownership changed. Reload the target page.');
                if (message.op === 'save') {
                    if (!record(message.job) || String(message.job.targetAircraftId) !== aircraft) throw new Error('Invalid target aircraft.');
                    await setLocal({[key]:{...message.job,_aesJobId:owner.jobId}});
                } else if (message.op === 'clear') {
                    await removeLocal(key);
                    await chrome.storage.session.remove(ownerKey);
                } else if (message.op !== 'check') throw new Error('Unsupported job operation.');
                return {ok:true};
            })().then(respond, error => respond({ok:false,error:error instanceof Error ? error.message : String(error)}));
        })).then(reply, error => reply({ok:false,error:String(error instanceof Error ? error.message : error)}));
        return true;
    });
})();

/** Scoped scalar writes, log append and whole backup transactions share the same queue. */
(() => {
    const record = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
    const recoveryKey = 'aesRestoreRecoveryV1';
    const comparable = (value: unknown): string => JSON.stringify(value, (_key, item: unknown) =>
        record(item) ? Object.fromEntries(Object.keys(item).sort().map(key => [key,item[key]])) : item);
    const validateBackup = (data: unknown): Record<string, unknown> => {
        if (!record(data)) throw new Error('Invalid backup file format');
        if (Object.hasOwn(data,recoveryKey)) throw new Error('Backup contains a reserved recovery key.');
        return data;
    };
    async function writeReplacement(data: Record<string, unknown>) {
        await AESStorage.set(data);
        const written = await AESStorage.get(null);
        if (Object.entries(data).some(([key,value]) => comparable(written[key]) !== comparable(value))) {
            throw new Error('Restored data could not be verified.');
        }
        await AESStorage.remove(Object.keys(written).filter(key => key !== recoveryKey && !Object.hasOwn(data,key)));
        await AESStorage.remove(recoveryKey);
    }
    chrome.runtime.onMessage.addListener((message: unknown,sender,reply) => {
        if (!record(message) || !['AES_STORAGE_MUTATE','AES_OPTIONS_STORAGE','AES_APPEND_LOG'].includes(String(message.type))) return false;
        const options = sender.id === chrome.runtime.id && sender.url === 'chrome-extension://' + chrome.runtime.id + '/options.html';
        const game = sender.id === chrome.runtime.id && sender.frameId === 0 && !!sender.documentId && typeof sender.tab?.id === 'number' &&
            !!sender.url && /^https:\/\/[^/:]+\.airlinesim\.aero\/(?:(?:app|action)\/|ui(?:[\/?#]|$))/.test(sender.url);
        const popup = sender.id === chrome.runtime.id && sender.url === 'chrome-extension://' + chrome.runtime.id + '/popup.html';
        if ((!game && !options && !popup) || (message.type === 'AES_OPTIONS_STORAGE' && !options)) {
            reply({ok:false,error:'Invalid storage scope.'}); return false;
        }
        void AESStorage.run(async () => {
            if (message.type === 'AES_OPTIONS_STORAGE') {
                if (message.op === 'recover') {
                    const journal = (await AESStorage.get(recoveryKey))[recoveryKey];
                    if (!record(journal) || !record(journal.previous)) throw new Error('Storage unavailable.');
                    await writeReplacement(validateBackup(journal.previous));
                } else if (message.op === 'clear') {
                    await AESStorage.clear();
                } else {
                    if ((await AESStorage.get(recoveryKey))[recoveryKey] !== undefined) throw new Error('Recover the previous interrupted restore before trying again.');
                    if (message.op === 'clearLogs') {
                        const stored = await AESStorage.get(null);
                        await AESStorage.remove(Object.keys(stored).filter(key => /^aesLog_\d{8}$/.test(key) || record(stored[key]) && stored[key].type === 'log'));
                    } else if (message.op === 'merge') {
                        await AESStorage.set(validateBackup(message.data));
                    } else if (message.op === 'replace') {
                        const data = validateBackup(message.data);
                        const previous = await AESStorage.get(null);
                        await AESStorage.set({[recoveryKey]:{previous,created:new Date().toISOString()}});
                        await writeReplacement(data);
                    } else throw new Error('Invalid storage operation.');
                }
            } else if (message.type === 'AES_APPEND_LOG') {
                if (!/^aesLog_\d{8}$/.test(String(message.key)) || !record(message.entry)) throw new Error('Invalid log entry.');
                const key = String(message.key), raw = (await AESStorage.get(key))[key];
                const old = record(raw) ? raw : {};
                const entries = Array.isArray(old.entries) ? old.entries : [];
                await AESStorage.set({[key]:{...old,type:'log',date:key.slice(7),updateTime:message.entry.time,entries:[...entries,message.entry].slice(-300)}});
            } else {
                const values = message.values, keys = message.op === 'set' && record(values) ? Object.keys(values) : message.keys;
                const prefix = game ? new URL(sender.url!).hostname.split('.')[0] : '';
                if (!Array.isArray(keys) || !keys.length || !keys.every(key => typeof key === 'string' &&
                    (['aesLanguage','aesGameLanguage','aesReleaseNotesSeenVersion'].includes(key) ||
                     (game && /^\/app\/fleets\/aircraft\/\d+\/0(?:[;/]|$)/.test(new URL(sender.url!).pathname) && key.startsWith(prefix) &&
                     /^\d+(?:flightPlanTemplate|flightPlanAssistantOffsetDays|aircraftFlightPlanHub\d+)$/.test(key.slice(prefix.length)))))) throw new Error('Invalid record scope.');
                if (message.op === 'set' && record(values)) await AESStorage.set(values);
                else if (message.op === 'remove') {
                    if (record(message.expected)) {
                        const current = await AESStorage.get(keys as string[]);
                        if (keys.some(key => JSON.stringify(current[key]) !== JSON.stringify((message.expected as Record<string,unknown>)[key]))) {
                            throw new Error('This record changed in another page. Refresh before retrying.');
                        }
                    }
                    await AESStorage.remove(keys as string[]);
                }
                else throw new Error('Invalid storage operation.');
            }
            return {ok:true};
        }, message.type === 'AES_OPTIONS_STORAGE').then(reply,error=>reply({ok:false,error:error instanceof Error ? error.message : String(error)}));
        return true;
    });
})();
