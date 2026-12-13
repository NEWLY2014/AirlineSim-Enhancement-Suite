import type { VMValue } from './support/fixtures.cts';
const {test} = require('node:test') as typeof import('node:test');
const assert: typeof import('node:assert/strict') = require('node:assert/strict');
const {runInNewContext} = require('node:vm') as typeof import('node:vm');
const {readFileSync} = require('node:fs') as typeof import('node:fs');
const worker = readFileSync('build/extension/modules/startup-history-worker.js','utf8');
const tick = () => new Promise(resolve => setImmediate(resolve));

function harness(...answers: string[]) {
    const events: string[] = [];
    const noop = {addListener() {}};
    let update!: VMValue, remove!: VMValue, retry: (() => void) | undefined;
    const chrome = {
        runtime:{onStartup:noop,onInstalled:noop,onMessage:noop},
        permissions:{onAdded:noop,onRemoved:noop},
        tabs:{
            onUpdated:{addListener(fn:VMValue){update=fn;}},
            onRemoved:{addListener(fn:VMValue){remove=fn;}},
            async sendMessage() {
                const phase = answers.shift();
                if (!phase) throw new Error('No receiver');
                return {phase};
            }
        }
    };
    runInNewContext(worker, {chrome, clearTimeout(){},
        setTimeout(fn:()=>void, ms:number){if(ms===2000)retry=fn;},
        AESStartupHistory:{async append(_store:string,event:string){events.push(event);}}});
    update(7,{status:'complete'},{url:'https://paine.airlinesim.aero/app/enterprise/dashboard'});
    return {events,close:()=>remove(7),retry:()=>retry?.()};
}

test('worker distinguishes missing entry, transient receiver loss and permanent loss', async () => {
    for (const [first, second, expected] of [
        ['not-started','not-started','dashboard-entry-missing'],
        ['','mounted','probe-answered'], ['','','probe-unreachable']
    ]) {
        const h = harness(first,second);
        await tick();
        assert.equal(h.events.at(-1),'probe-retry');
        h.retry();
        await tick();
        assert.equal(h.events.at(-1),expected);
    }
});

test('a closed tab, slow context and game errors never trigger a missing-entry verdict', async () => {
    for (const phase of ['not-started','waiting-context','error-page']) {
        const h = harness(phase);
        await tick();
        if (phase === 'not-started') h.close();
        const before = [...h.events];
        h.retry();
        await tick();
        assert.deepEqual(h.events,before);
    }
});
