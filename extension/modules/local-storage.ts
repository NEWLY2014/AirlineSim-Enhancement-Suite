/** The options page and background worker share one extension-origin Web Lock. */
class AESStorage {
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
        return navigator.locks.request('aes-local-storage', async () => {
            if (!allowRecovery && (await this.get('aesRestoreRecoveryV1')).aesRestoreRecoveryV1 !== undefined) {
                throw new Error('Recover the previous interrupted restore before trying again.');
            }
            return action();
        });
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

namespace AESBackup {
    const record = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
    export const recoveryKey = 'aesRestoreRecoveryV1';
    const comparable = (value: unknown): string => JSON.stringify(value, (_key, item: unknown) =>
        record(item) ? Object.fromEntries(Object.keys(item).sort().map(key => [key,item[key]])) : item);
    const validateBackup = (data: unknown): Record<string, unknown> => {
        if (!record(data)) throw new Error('Invalid backup file format');
        if (Object.hasOwn(data,recoveryKey)) throw new Error('Backup contains a reserved recovery key.');
        return data;
    };
    export async function writeReplacement(data: Record<string, unknown>) {
        validateBackup(data);
        await AESStorage.set(data);
        for (const [key, value] of Object.entries(data)) {
            const written = await AESStorage.get(key);
            if (comparable(written[key]) !== comparable(value)) throw new Error('Restored data could not be verified.');
        }
        const storage = chrome.storage.local;
        const keys = storage.getKeys ? await storage.getKeys() : Object.keys(await AESStorage.get(null));
        await AESStorage.remove(keys.filter(key => key !== recoveryKey && !Object.hasOwn(data,key)));
        await AESStorage.remove(recoveryKey);
    }

    export async function restore(op: 'merge' | 'replace', raw: unknown) {
        const data = {...validateBackup(raw)};
        for (const [key, value] of Object.entries(data)) data[key] = await AESScheduleHistory.compact(value);
        if (op === 'replace') {
            if (!Object.keys(data).length) throw new Error('Invalid backup file format');
            const previous = await AESStorage.get(null);
            await AESStorage.set({[recoveryKey]:{previous,created:new Date().toISOString()}});
            await writeReplacement(data);
            return;
        }
        const existing = await AESStorage.get(Object.keys(data));
        const merged = {...data};
        for (const [key, incoming] of Object.entries(data)) {
            const current = existing[key];
            if (!record(current) || !record(incoming)) continue;
            const value = {...incoming};
            // Preserve local history on a date or capture collision. Settings in the file take precedence.
            for (const field of ['date','captures','tab0','tab2','tables']) {
                if (record(current[field]) && (incoming[field] === undefined || record(incoming[field]))) value[field] = {...incoming[field], ...current[field]};
            }
            merged[key] = value;
        }
        await AESStorage.set(merged);
    }
}
