// A fresh lock manager per simulated extension profile, shared by its options page and worker.
function storageLocks() {
    let pending = Promise.resolve();
    return {request<T>(_name: string, action: () => Promise<T>) {
        const result = pending.then(action);
        pending = result.then(() => {}, () => {});
        return result;
    }};
}
module.exports = {storageLocks};
export type API = {storageLocks: typeof storageLocks};
