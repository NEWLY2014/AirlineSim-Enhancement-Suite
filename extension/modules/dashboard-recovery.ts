// The build places the compiled Dashboard and its private dependencies inside
// this function. Only the Dashboard registration receives a fallback copy.
declare function startBundledDashboard(): void;
if (typeof AESStartup !== 'undefined') AESStartup.registerDashboardRecovery(startBundledDashboard);
