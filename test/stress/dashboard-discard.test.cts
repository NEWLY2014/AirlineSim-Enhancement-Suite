import type { ChildProcess } from 'node:child_process';
const {test} = require('node:test') as typeof import('node:test');
const {chromium,expect} = require('@playwright/test') as typeof import('@playwright/test');
const {execFileSync,spawn} = require('node:child_process') as typeof import('node:child_process');
const {mkdtemp,cp,appendFile,readFile,rm} = require('node:fs/promises') as typeof import('node:fs/promises');
const {createServer} = require('node:https') as typeof import('node:https');
const {tmpdir} = require('node:os') as typeof import('node:os');
const {join,resolve} = require('node:path') as typeof import('node:path');
const {once} = require('node:events') as typeof import('node:events');

// Use an unattached Chromium process. A debugger can affect tab discard.
test('discard and reactivate the same Dashboard without reinstalling', {timeout:180000}, async t => {
    const dir = await mkdtemp(join(tmpdir(),'aes-discard-'));
    const ext = join(dir,'extension');
    let browser: ChildProcess | undefined;
    const key = join(dir,'key.pem'), cert = join(dir,'cert.pem');
    t.after(async () => {
        if (browser?.pid && browser.exitCode===null && !browser.signalCode) {
            const stopped = once(browser,'exit');
            browser.kill();
            await stopped;
        }
        await rm(dir,{recursive:true,force:true,maxRetries:3});
    });
    await cp(resolve('build/extension'),ext,{recursive:true});
    execFileSync('openssl',['req','-x509','-newkey','rsa:2048','-nodes','-keyout',key,'-out',cert,'-days','1','-subj','/CN=paradise.airlinesim.aero'],{stdio:'ignore'});
    const world = 'https://paradise.airlinesim.aero';
    const cycles = Number(process.env.AES_CYCLES || 50);
    expect(Number.isInteger(cycles) && cycles > 0 && cycles <= 100).toBe(true);
    let complete!: (value:string)=>void;
    const result = new Promise<string>(resolve=>{complete=resolve;});
    const server = createServer({key:await readFile(key),cert:await readFile(cert)},(req,res)=>{
        res.setHeader('Cache-Control','no-store');
        if (req.url?.startsWith('/result/')) {
            complete(req.url);
            res.end('ok');
            return;
        }
        res.setHeader('Content-Type','text/html');
        res.end('<script>window.frontendSettings = {"fixedEnterpriseId":42,"server":{"time":"2026-12-12T16:00:00Z"}};</script>'+
            '<div id="header"><div><button><span class="_name_test">Test Air</span></button><div role="menubar"></div></div></div>'+
            '<main id="enterprise-dashboard"></main>');
    });
    t.after(()=>{server.closeAllConnections();server.close();});
    await new Promise<void>(resolve=>server.listen(0,'127.0.0.1',resolve));
    const port = (server.address() as import('node:net').AddressInfo).port;
    // A private copy drives tabs from its own extension page. No test code ships.
    await appendFile(join(ext,'background.js'), `
chrome.runtime.onInstalled.addListener(()=>chrome.tabs.create({url:chrome.runtime.getURL('options.html')}));
`);
    await appendFile(join(ext,'options.js'), `
;(async () => {
    const world = '${world}';
    const controller = await chrome.tabs.getCurrent();
    const seen = new Set();
    const target = await chrome.tabs.create({url:world+'/app/enterprise/dashboard',active:true});
    for (let i=0; i<=${cycles}; i++) {
        let ready = false;
        for (let j=0; j<100; j++) {
            await new Promise(resolve=>setTimeout(resolve,100));
            const status = await chrome.tabs.sendMessage(target.id,{type:'AES_STARTUP_STATUS'}).catch(()=>null);
            if (!status?.dashboardSelectorPresent || !status.menuMounted || status.dashboardPhase!=='mounted') continue;
            const start = status.recent.find(e=>e.stage==='script-start')?.at;
            if (!start || seen.has(start)) continue;
            seen.add(start);
            ready = true;
            break;
        }
        if (!ready) throw Error('unmounted-'+i);
        if (i===${cycles}) break;
        await chrome.tabs.update(controller.id,{active:true});
        const tab = await chrome.tabs.discard(target.id);
        if (!tab.discarded) throw Error('discard-'+i);
        await new Promise(resolve=>setTimeout(resolve,100));
        await chrome.tabs.update(target.id,{active:true});
    }
    await fetch(world+'/result/success-'+seen.size);
})().catch(e=>fetch('${world}/result/error-'+encodeURIComponent(e.message)));
`);
    browser = spawn(chromium.executablePath(),['--headless','--no-first-run','--no-default-browser-check',
        '--user-data-dir='+join(dir,'profile'),'--disable-extensions-except='+ext,'--load-extension='+ext,
        '--host-resolver-rules=MAP * 127.0.0.1:'+port,'--no-proxy-server','--ignore-certificate-errors','about:blank'],{stdio:'ignore'});
    browser.once('exit',(code,signal)=>complete('exit '+(signal||code)));
    browser.once('error',error=>complete(error.message));
    expect(await result).toBe('/result/success-'+(cycles+1));
    t.diagnostic('Restored Dashboard documents: '+cycles);
});
