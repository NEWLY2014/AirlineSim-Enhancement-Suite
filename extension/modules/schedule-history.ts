/** Daily entries and captures share immutable flight tables. Older entries carry their table inline. */
namespace AESScheduleHistory {
    type Fields = Record<string, unknown>;
    const record = (value: unknown): value is Fields => !!value && typeof value === 'object' && !Array.isArray(value);

    export function table(history: Fields, entry: Fields): unknown {
        return entry.schedule ?? (record(history.tables) && typeof entry.tableId === 'string' ? history.tables[entry.tableId] : undefined);
    }

    // Keep exported JSON readable by releases that predate table references.
    export function forExport(value: unknown): unknown {
        if (!record(value) || value.type !== 'schedule' || !record(value.tables)) return value;
        const result = {...value};
        for (const field of ['date', 'captures']) {
            if (!record(value[field])) continue;
            result[field] = Object.fromEntries(Object.entries(value[field]).map(([key, entry]) => {
                if (!record(entry) || typeof entry.tableId !== 'string') return [key, entry];
                const {tableId, ...snapshot} = entry;
                const schedule = table(value, entry);
                if (!Array.isArray(schedule)) throw new Error('Invalid backup file format');
                return [key, {...snapshot, schedule}];
            }));
        }
        delete result.tables;
        return result;
    }

    export async function compact(value: unknown): Promise<unknown> {
        if (!record(value) || value.type !== 'schedule') return value;
        const result = {...value};
        const tables = record(value.tables) ? {...value.tables} : {};
        for (const field of ['date', 'captures']) {
            if (!record(value[field])) continue;
            const snapshots = {...value[field]};
            for (const [key, entry] of Object.entries(snapshots)) {
                if (!record(entry)) continue;
                if (Array.isArray(entry.schedule)) {
                    const {schedule, ...metadata} = entry;
                    const tableId = await aesContentHash(JSON.stringify(schedule));
                    tables[tableId] = schedule;
                    snapshots[key] = {...metadata, tableId};
                } else if (typeof entry.tableId === 'string' && !Array.isArray(tables[entry.tableId])) {
                    throw new Error('Invalid backup file format');
                }
            }
            result[field] = snapshots;
        }
        if (Object.keys(tables).length) result.tables = tables;
        return result;
    }

    export function discardUnusedTables(history: Fields) {
        if (!record(history.tables)) return;
        const used = new Set<unknown>();
        for (const field of ['date', 'captures']) {
            if (record(history[field])) for (const entry of Object.values(history[field])) {
                if (record(entry)) used.add(entry.tableId);
            }
        }
        history.tables = Object.fromEntries(Object.entries(history.tables).filter(([id]) => used.has(id)));
    }
}
