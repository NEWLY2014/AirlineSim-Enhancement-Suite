// Extension-origin storage is separate from gameplay data and backup imports.
namespace AESStartupHistory {
    const stores = ['activity', 'changes'] as const;
    type Store = typeof stores[number];
    type Entry = {event: string; time: number; build: string; tab?: number; document?: string;
        world?: string; detail?: string; observedAt?: number};
    async function open(): Promise<IDBDatabase> {
        return new Promise((resolve, reject) => {
            const request = indexedDB.open('aes-startup-history', 1);
            request.onupgradeneeded = () => {
                for (const store of stores) request.result.createObjectStore(store, {autoIncrement:true});
            };
            request.onsuccess = () => resolve(request.result);
            request.onerror = () => reject(request.error);
        });
    }
    export async function append(store: Store, event: string, fields: Partial<Entry> = {}) {
        const entry: Entry = {...fields, event, time:Date.now(), build:chrome.runtime.getManifest().version};
        const db = await open();
        try {
            await new Promise<void>((resolve, reject) => {
                const tx = db.transaction(store, 'readwrite');
                const objectStore = tx.objectStore(store);
                const insert = objectStore.add(entry);
                insert.onsuccess = () => {
                    const cutoff = Number(insert.result) - (store === 'activity' ? 256 : 64);
                    if (cutoff > 0) objectStore.delete(IDBKeyRange.upperBound(cutoff));
                };
                tx.oncomplete = () => resolve();
                tx.onabort = () => reject(tx.error);
            });
        } finally { db.close(); }
    }
    export async function read() {
        const db = await open();
        try {
            const tx = db.transaction([...stores]);
            const groups = await Promise.all(stores.map(store => new Promise<Entry[]>((resolve,reject) => {
                const req = tx.objectStore(store).getAll();
                req.onsuccess = () => resolve(req.result);
                req.onerror = () => reject(req.error);
            })));
            return groups.flat().sort((a,b) => a.time - b.time);
        } finally { db.close(); }
    }
}
