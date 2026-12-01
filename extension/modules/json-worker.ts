/** Serialize one record per message, off the UI thread, retaining Blob parts rather than raw history. */
(() => {
    const scope = globalThis as unknown as {onmessage:(event:MessageEvent)=>void;postMessage:(value:unknown)=>void};
    const parts: BlobPart[] = [];
    const hashes: Record<string,string> = Object.create(null);
    let count = 0;
    scope.onmessage = async event => {
        try {
            const message = event.data;
            if (message.op === 'record') {
                const json = JSON.stringify(AESScheduleHistory.forExport(message.value));
                hashes[message.key] = await aesContentHash(json);
                parts.push(new Blob([(count++ ? ',' : '') + JSON.stringify(message.key) + ':' + json]));
                scope.postMessage({ok:true});
            } else if (message.op === 'finish') {
                scope.postMessage({ok:true,blob:new Blob(['{"metadata":',JSON.stringify({...message.metadata, sha256:hashes}),',"data":{',...parts,'}}'],{type:'application/json'})});
                parts.length = 0;
            }
        } catch(error) {scope.postMessage({ok:false,error:String(error)});}
    };
})();
