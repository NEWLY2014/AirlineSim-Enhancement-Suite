const { cpSync, mkdirSync, readdirSync, rmSync, readFileSync, writeFileSync } = (require('node:fs') as typeof import('node:fs'));
const { dirname, join, relative, sep } = (require('node:path') as typeof import('node:path'));
const { spawnSync } = (require('node:child_process') as typeof import('node:child_process'));

const root = join(__dirname, '..');
const source = join(root, 'extension');
const output = join(root, 'build', 'extension');
rmSync(output, { recursive: true, force: true });
// First-party scripts must pass through TypeScript; only vendored JS is copied.
function validateRuntimeSources(directory: string) {
    for (const entry of readdirSync(directory, { withFileTypes: true })) {
        const path = join(directory, entry.name);
        if (entry.isDirectory()) validateRuntimeSources(path);
        else if (/\.[cm]?js$/.test(entry.name) && !relative(source, path).startsWith(join('js', 'vendor') + sep)) {
            throw new Error('First-party runtime must be TypeScript: ' + relative(source, path));
        }
    }
}
validateRuntimeSources(source);
const compiler = spawnSync(process.execPath, [join(dirname(require.resolve('typescript/package.json')), 'bin', 'tsc'), '-p', join(root, 'tsconfig.json')], { stdio: 'inherit' });
if (compiler.error || compiler.status !== 0) {
    rmSync(output, { recursive: true, force: true });
    if (compiler.error) console.error(compiler.error);
    process.exit(compiler.status || 1);
}
function copyAssets(directory: string) {
    for (const entry of readdirSync(directory, { withFileTypes: true })) {
        if (entry.name.startsWith('.') || /\.(log|map)$/.test(entry.name)) continue;
        const from = join(directory, entry.name);
        const path = relative(source, from);
        if (entry.isDirectory()) copyAssets(from);
        // Copy static assets and vendored JavaScript; runtime scripts are compiler output.
        else if (!/\.[cm]?ts$/.test(entry.name)) {
            const destination = join(output, path);
            mkdirSync(join(destination, '..'), { recursive: true });
            cpSync(from, destination);
        }
    }
}
copyAssets(source);

// Compile local catalogs once; UI pages share the same translation runtime.
const catalogs = Object.fromEntries(readdirSync(join(source, 'locales')).filter(file => file.endsWith('.json')).map(file => [file.slice(0, -5), JSON.parse(readFileSync(join(source, 'locales', file), 'utf8'))]));
writeFileSync(join(output, 'modules/i18n-data.js'), 'const AES_I18N_CATALOG = ' + JSON.stringify(catalogs) + ';\n');

// Bundle pure page dependencies without introducing additional global load ordering.
const pageModules = {
    'modules/schedule-history.js': ['modules/content-hash.js'],
    'modules/local-storage.js': ['modules/schedule-history.js'],
    'modules/storage-coordinator.js': ['modules/local-storage.js'],
    'modules/schedule-diff.js': ['modules/schedule-history.js'],
    'modules/json-worker.js': ['modules/schedule-history.js'],
    'modules/i18n.js': ['modules/game-page.js'],
    'helpers.js': ['modules/storage-client.js', 'modules/i18n-data.js', 'modules/i18n.js'],
    'options.js': ['modules/local-storage.js', 'modules/storage-client.js', 'modules/i18n-data.js', 'modules/i18n.js'],
    'popup.js': ['modules/storage-client.js', 'modules/i18n-data.js', 'modules/i18n.js'],
    'content_dashboard.js': ['modules/dashboard-defaults.js', 'modules/dashboard-table.js', 'modules/schedule-diff.js'],
    'content_inventory.js': ['modules/inventory/curve.js', 'modules/inventory/data.js'],
    'content_settings.js': ['modules/inventory/curve.js', 'modules/inventory/pricing-preview.js', 'modules/inventory/curve-editor.js'],
    'content_aircraftFlightPlan.js': ['modules/flight-plan-rules.js'],
};
for (const [entry, modules] of Object.entries(pageModules)) {
    const files = [...modules, entry];
    writeFileSync(join(output, entry), files.map(file => readFileSync(join(output, file), 'utf8')).join('\n;\n'));
}

// Compile both paths from the same source. The backup has a separate script
// resource and function scope, so a missing or broken primary file cannot
// prevent registration or redeclare the primary script's global bindings.
const recoveryPath = join(output, 'modules/dashboard-recovery.js');
const dashboardSource = readFileSync(join(output, 'content_dashboard.js'), 'utf8');
writeFileSync(recoveryPath, readFileSync(recoveryPath, 'utf8') +
    '\nfunction startBundledDashboard() {\n' + dashboardSource + '\n}\n');

// Emit one isolated-world registration per route. Keep the planner's MAIN-world
// listener independent and load only the feature files used on the current page.
const manifestPath = join(output, 'manifest.json');
const manifest = JSON.parse(readFileSync(manifestPath, 'utf8')) as chrome.runtime.ManifestV3;
const [planner, shared, ...routes] = manifest.content_scripts!;
const commonScripts = shared.js!.slice(0, -1);
const checkFile = shared.js!.at(-1)!;
if (planner.world !== 'MAIN' || checkFile !== 'modules/startup-check.js') {
    throw new Error('Unexpected shared content script order');
}
const features = routes.map(route => {
    const scripts = route.js!;
    // A successful Dashboard startup check must also reach its entry point.
    const prefix = scripts[0] === 'content_dashboard.js' ? commonScripts : shared.js!;
    return {...route, css:shared.css, js:[...prefix, ...scripts]};
});
manifest.content_scripts = [
    planner,
    {...shared, exclude_matches:routes.flatMap(route => route.matches!)},
    ...features
];
writeFileSync(manifestPath, JSON.stringify(manifest, null, 4) + '\n');

// The startup fallback carries its own catalogs and does not depend on helpers.
const startupPath = join(output, 'modules/startup-diagnostics.js');
const startupSource = readFileSync(startupPath, 'utf8');
const startupCatalogs = Object.fromEntries(Object.entries(catalogs).map(([lang, entries]) => [
    lang, Object.fromEntries(Object.entries(entries as Record<string, string>).filter(([key]) => startupSource.includes(JSON.stringify(key).slice(1, -1))))
]));
writeFileSync(startupPath, 'const AES_STARTUP_CATALOG = ' + JSON.stringify(startupCatalogs) + ';\n' + startupSource);
