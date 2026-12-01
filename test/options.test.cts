import type { BrowserPage,Cleanup,FixtureData,VMValue } from './support/fixtures.cts';
const { test } = (require('node:test') as typeof import('node:test'));
const assert: typeof import('node:assert/strict') = require('node:assert/strict');
const { browser, until, source } = (require('./support/browser.cts') as import('./support/browser.cts').API);

async function options(t: Cleanup, data: FixtureData) {
    const p = browser(t, { html: source('options.html'), helpers: false, data });
    p.sender.url='chrome-extension://aes-test/options.html';
    const downloads: VMValue[] = [];
    p.w.Blob = Blob;
    p.w.URL.createObjectURL = (blob: VMValue) => { downloads.push(blob); return 'blob:aes-test'; };
    p.w.URL.revokeObjectURL = () => {};
    p.w.HTMLAnchorElement.prototype.click = function() {};
    p.load('options.js');
    await until(() => p.w.document.querySelector<HTMLSelectElement>('#aes-log-file-select')!.options.length > 0);
    return { ...p, downloads };
}
function selectBackup(p: BrowserPage, text: string, mode: VMValue) {
    const input = p.w.document.querySelector<HTMLElement>('#aes-restore-file');
    Object.defineProperty(input, 'files', { configurable: true, value: [new p.w.File([text], 'backup.json', { type: 'application/json' })] });
    p.w.document.querySelector<HTMLInputElement>('#aes-restore-mode')!.value = mode;
    p.run('restoreData()');
}

test('backup filters preserve complete records and metadata without changing storage', async t => {
    const data: Record<string, VMValue> = { settings: { custom: false }, s: { type: 'schedule', date: { '20260908': {} } },
        p: { type: 'pricing', unknownField: [1, 2] }, xflightInfo42: { money: {} },
        aesLog_20260908: { type: 'log', entries: [{ message: 'hello' }] } };
    const p = await options(t, data);
    for (const [type, keys] of [['all', Object.keys(data)], ['settings', ['settings']], ['schedule', ['s']],
        ['pricing', ['p']], ['flightInfo', ['xflightInfo42']], ['logs', ['aesLog_20260908']]] as [string, string[]][]) {
        p.w.document.querySelector<HTMLInputElement>('#aes-backup-type')!.value = type;
        const before=p.downloads.length;
        p.w.document.querySelector<HTMLButtonElement>('#aes-backup-btn')!.click();
        await until(()=>p.downloads.length>before);
        const backup = JSON.parse(await p.downloads.at(-1).text());
        assert.equal(backup.metadata.type, type);
        assert.equal(backup.metadata.version, '0.8.13');
        assert.equal(backup.metadata.itemCount, keys.length);
        assert.deepEqual(backup.data, Object.fromEntries(keys.map((key: string|number) => [key, data[key]])));
    }
    assert.deepEqual(p.saved, data);
});

test('restore merge retains unrelated keys; replace journals before writing and removes obsolete keys', async t => {
    const p = await options(t, { keep: { original: true }, settings: { old: true } });
    const backup = { metadata: { itemCount: 1 }, data: { settings: { custom: false } } };
    selectBackup(p, JSON.stringify(backup), 'merge');
    await until(() => p.calls.length === 1);
    assert.deepEqual(p.saved, { keep: { original: true }, ...backup.data });
    assert.deepEqual(p.calls.map(c => c.operation), ['set']);
    p.calls.length = 0;
    selectBackup(p, JSON.stringify(backup), 'replace');
    await until(() => p.calls.filter((c: { operation: string; })=>c.operation==='remove').length === 2);
    assert.deepEqual(p.calls.map(c => c.operation), ['set', 'set', 'remove', 'remove']);
    assert.deepEqual(p.saved, backup.data);
});

test('invalid JSON and missing envelope never change stored data', async t => {
    const p = await options(t, { keep: 42 });
    for (const text of ['{broken', '{}']) {
        selectBackup(p, text, 'replace');
        await until(() => p.w.document.querySelector<HTMLElement>('#aes-status-message')!.classList.contains('status-error'));
        assert.deepEqual(p.saved, { keep: 42 });
        assert.equal(p.calls.length, 0);
    }
});

test('log listing, individual export and log-only clearing preserve other records', async t => {
    const p = await options(t, { settings: { keep: true }, aesLog_20260907: { date: '20260907', entries: [{ message: 'old' }] },
        aesLog_20260908: { type: 'log', date: '20260908', entries: [{ message: 'new' }, {}] } });
    const select = p.w.document.querySelector<HTMLSelectElement>('#aes-log-file-select');
    assert.deepEqual(Array.from(select!.options, o => o.value), ['aesLog_20260908', 'aesLog_20260907']);
    p.w.document.querySelector<HTMLButtonElement>('#aes-download-log-btn')!.click();
    await until(()=>p.downloads.length>0);
    const download = JSON.parse(await p.downloads[0].text());
    assert.deepEqual(Object.keys(download.data), ['aesLog_20260908']);
    assert.equal(download.metadata.date, '20260908');
    p.run('clearLogData()');
    await until(()=>p.w.document.querySelector<HTMLButtonElement>('#aes-download-log-btn')!.disabled);
    assert.deepEqual(p.saved, { settings: { keep: true } });
    assert.equal(p.w.document.querySelector<HTMLButtonElement>('#aes-download-log-btn')!.disabled, true);
});

test('old-data cleanup preserves settings, recent dates and unrecognized date keys', async t => {
    const today = new Date().toISOString();
    const p = await options(t, { settings: { date: { '20000101': {} } }, old: { type: 'schedule', date: { '20000101': {} } },
        mixed: { date: { '20000101': {}, [today]: {} } }, unknown: { date: { 'not-a-date': {} } },
        aesLog_20000101: { type: 'log', date: '20000101' }, recent: { updateTime: today } });
    p.run('clearOldData()');
    await new Promise(resolve=>setImmediate(resolve));
    assert.deepEqual(Object.keys(p.saved).sort(), ['mixed', 'recent', 'settings', 'unknown']);
    assert.deepEqual(p.saved.mixed.date,{[today]:{}});
});

test('malformed backup envelopes are rejected before replacement can clear data', async t => {
    const p = await options(t, { keep: 42 });
    for (const value of [null, [], { metadata: {}, data: [] }, { metadata: [], data: {} },
        { metadata: {}, data: 'broken' }, { metadata: true, data: { settings: {} } }]) {
        selectBackup(p, JSON.stringify(value), 'replace');
        await until(() => p.w.document.querySelector<HTMLElement>('#aes-status-message')!.classList.contains('status-error'));
        assert.deepEqual(p.saved, { keep: 42 });
        assert.equal(p.calls.length, 0);
    }
});

test('restore and backup show storage errors and stop dependent operations', async t => {
    const p = await options(t, { keep: 42 });
    const backup = JSON.stringify({ metadata: {}, data: { replacement: true } });
    p.failures.get = 'Read failed';
    selectBackup(p, backup, 'replace');
    await until(() => p.w.document.querySelector<HTMLElement>('#aes-status-message')!.textContent.includes('Read failed'));
    assert.deepEqual(p.calls, []);
    assert.deepEqual(p.saved, { keep: 42 });
    delete p.failures.get;
    p.failures.set = 'Write failed';
    selectBackup(p, backup, 'merge');
    await until(() => p.w.document.querySelector<HTMLElement>('#aes-status-message')!.textContent.includes('Write failed'));
    assert.deepEqual(p.saved, { keep: 42 });
    p.failures.get = 'Read failed';
    p.run('createBackup()');
    assert.equal(p.downloads.length, 0);
    await until(()=>p.w.document.querySelector<HTMLElement>('#aes-status-message')!.textContent.includes('Read failed'));
    assert.match(p.w.document.querySelector<HTMLElement>('#aes-status-message')!.textContent, /Read failed/);
});

test('unreadable files report errors without changing storage', async t => {
    const p = await options(t, { keep: 42 });
    p.w.FileReader = class {
        onerror?: () => void;
        error = { message: 'Unreadable file' };
        readAsText() { this.onerror!(); }
    };
    selectBackup(p, '', 'replace');
    assert.match(p.w.document.querySelector<HTMLElement>('#aes-status-message')!.textContent, /Unreadable file/);
    assert.equal(p.calls.length, 0);
});

test('malformed stored entries can be listed and unknown date layouts are retained', async t => {
    const p = await options(t, { settings: {}, aesLog_20260908: null, unknown: { date: true, updateTime: '2000-01-01' },
        unexpected: { date: ['20260908'] }, primitive: 42 });
    assert.equal(p.w.document.querySelector<HTMLSelectElement>('#aes-log-file-select')!.options.length, 1);
    p.run('clearOldData()');
    await new Promise(resolve=>setImmediate(resolve));
    assert.ok('unknown' in p.saved);
    assert.ok('unexpected' in p.saved);
    assert.ok('primitive' in p.saved);
});

test('error status cancels a pending success-message timer', async t => {
    const p = await options(t, {});
    const timers = new Map();
    let id = 0;
    p.w.setTimeout = (fn: (...args: VMValue[]) => VMValue, delay: number = 0) => { timers.set(++id, { fn, delay }); return id; };
    p.w.clearTimeout = (timer: VMValue) => timers.delete(timer);
    p.run('showStatusMessage("Done", "success")');
    assert.equal(timers.size, 1);
    p.run('showStatusMessage("Failed", "error")');
    assert.equal(timers.size, 0);
    assert.match(p.w.document.querySelector<HTMLElement>('#aes-status-message')!.className, /status-error/);
});

test('history cleanup prunes competitor dates without removing tracking metadata',async t=>{
    const date=new Date().toISOString();
    const p=await options(t,{competitor:{tracking:1,extra:'keep',tab0:{20000101:{old:true},[date]:{pax:100}},tab2:{20000102:{old:true}}}});
    p.run('clearOldData()');
    await new Promise(resolve=>setImmediate(resolve));
    assert.deepEqual(p.saved.competitor,{tracking:1,extra:'keep',tab0:{[date]:{pax:100}},tab2:{}});
});

test('manual cleanup removes expired captures and retains recent full snapshots',async t=>{
    const p=await options(t,{schedule:{type:'schedule',date:{20000101:{}},captures:{old:{date:'20000101',schedule:[]},recent:{date:new Date().toISOString(),schedule:[{keep:true}]}}}});
    p.run('clearOldData()');await new Promise(resolve=>setImmediate(resolve));
    assert.deepEqual(Object.keys(p.saved.schedule.captures),['recent']);
    assert.deepEqual(p.saved.schedule.captures.recent.schedule,[{keep:true}]);
});

test('backup outcomes and errors use separate persistent announcement regions',async t=>{
    const p=await options(t,{});
    p.run('showStatusMessage("Backup saved", "success")');
    assert.equal(p.w.document.querySelector<HTMLElement>('[role="status"]')!.textContent,'Backup saved');
    assert.equal(p.w.document.querySelector<HTMLElement>('[role="alert"]')!.textContent,'');
    p.run('showStatusMessage("Restore failed", "error")');
    assert.equal(p.w.document.querySelector<HTMLElement>('[role="status"]')!.textContent,'');
    assert.equal(p.w.document.querySelector<HTMLElement>('[role="alert"]')!.textContent,'Restore failed');
});

test('options startup retains metadata only and export reads current complete records',async t=>{
    const record={type:'schedule',date:{20260908:{schedule:Array.from({length:100},()=>({flight:'WN 1'}))}},extra:'preserve'};
    const p=await options(t,{history:record});
    assert.equal(p.run('allStorageData.history.date'),undefined);
    assert.equal(p.run('allStorageData.history.extra'),undefined);
    assert.ok(p.run('allStorageData.history.summaryBytes')>0);
    p.saved.history.extra='updated since opening';
    p.w.document.querySelector<HTMLButtonElement>('#aes-backup-btn')!.click();await until(()=>p.downloads.length===1);
    assert.deepEqual(JSON.parse(await p.downloads[0].text()).data.history,p.saved.history);
});

test('worker export failure restores the button without downloading an incomplete backup',async t=>{
    const p=await options(t,{settings:{keep:true}});
    let terminated=false;
    p.w.Worker=class {onmessage!: (event: {data: unknown}) => void;postMessage(){queueMicrotask(()=>this.onmessage({data:{ok:false,error:'serialization failed'}}))}terminate(){terminated=true}};
    const button=p.w.document.querySelector<HTMLButtonElement>('#aes-backup-btn');button!.click();
    await until(()=>p.w.document.querySelector<HTMLElement>('#aes-status-message')!.textContent.includes('serialization failed'));
    assert.equal(p.downloads.length,0);assert.equal(button!.disabled,false);assert.equal(terminated,true);
});

test('replacement rejects inconsistent counts, changed records and empty payloads before saving',async t=>{
    const p=await options(t,{keep:42});
    for (const backup of [
        {metadata:{itemCount:3},data:{}},
        {metadata:{itemCount:0},data:{}},
        {metadata:{itemCount:1,sha256:{keep:'incorrect'}},data:{keep:1}}
    ]) {
        selectBackup(p,JSON.stringify(backup),'replace');
        await until(()=>p.w.document.querySelector('#aes-status-message')!.classList.contains('status-error'));
        assert.deepEqual(p.saved,{keep:42});
        assert.equal(p.calls.length,0);
    }
});

test('default merge preserves newer local dates and accepts legacy inline schedules',async t=>{
    const p=await options(t,{s:{type:'schedule',date:{B:{schedule:[]}}}});
    selectBackup(p,JSON.stringify({metadata:{},data:{s:{type:'schedule',date:{A:{schedule:[]}}}}}),'merge');
    await until(()=>p.saved.s.date.A);
    assert.deepEqual(p.saved.s.date.B,{schedule:[]});
    assert.deepEqual(p.saved.s.tables[p.saved.s.date.A.tableId],[]);
});

test('export reads one consistent version while the worker has a queued restore',async t=>{
    const p=await options(t,{a:'old',b:'old'});
    const get=p.w.chrome.storage.local.get.bind(p.w.chrome.storage.local);
    let resume: (()=>void) | undefined;
    p.w.chrome.storage.local.get=(keys,callback)=>{
        if(keys==='b' && !callback) return new Promise(resolve=>{resume=()=>resolve(get(keys));});
        return get(keys,callback);
    };
    const exporting=p.run('createBackup()');
    await until(()=>resume);
    const writing=new Promise(resolve=>p.dispatch({type:'AES_OPTIONS_STORAGE',op:'merge',data:{a:'new',b:'new'}},p.sender,resolve));
    resume!();
    await Promise.all([exporting,writing]);
    assert.deepEqual(JSON.parse(await p.downloads[0].text()).data,{a:'old',b:'old'});
    assert.deepEqual(p.saved,{a:'new',b:'new'});
});

test('an interrupted restore cannot export its intermediate state as a good backup',async t=>{
    const p=await options(t,{a:'partial',aesRestoreRecoveryV1:{previous:{a:'original'}}});
    await p.run('createBackup()');
    assert.equal(p.downloads.length,0);
    assert.match(p.w.document.querySelector('#aes-status-message')!.textContent!,/interrupted restore/);
});

test('compact schedules export readable legacy snapshots and drop unreferenced tables on pruning',async t=>{
    const today=new Date().toISOString().slice(0,10).replace(/-/g,'');
    const schedule={type:'schedule',date:{20000101:{tableId:'old'},[today]:{tableId:'live'}},
        captures:{a:{date:today,tableId:'live'}},tables:{old:[{v:0}],live:[{v:1}]}};
    const p=await options(t,{s:schedule});
    await p.run('createBackup()');
    const backup=JSON.parse(await p.downloads[0].text());
    assert.deepEqual(backup.data.s.date[today].schedule,[{v:1}]);
    assert.deepEqual(backup.data.s.captures.a.schedule,[{v:1}]);
    assert.equal(backup.data.s.tables,undefined);
    assert.match(backup.metadata.sha256.s,/^[a-f0-9]{64}$/);
    p.run('clearOldData()');
    await until(()=>!p.saved.s.date['20000101']);
    assert.deepEqual(p.saved.s.tables,{live:[{v:1}]});
});
