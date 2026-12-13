
const { test } = (require('node:test') as typeof import('node:test'));
const assert: typeof import('node:assert/strict') = require('node:assert/strict');
const { readFileSync, readdirSync, statSync } = (require('node:fs') as typeof import('node:fs'));
const { join } = (require('node:path') as typeof import('node:path'));
const { Script } = (require('node:vm') as typeof import('node:vm'));
const { JSDOM } = (require('jsdom') as typeof import('jsdom'));
const root = join(__dirname, '..', 'build', 'extension');
const read = (path: string) => readFileSync(join(root, path), 'utf8');

test('first-party tooling, tests and examples contain no JavaScript sources', () => {
    const project = join(__dirname, '..');
    function visit(directory: string): void {
        for (const entry of readdirSync(directory, { withFileTypes: true })) {
            const path = join(directory, entry.name);
            if (entry.isDirectory()) visit(path);
            else assert.ok(!/\.[cm]?js$/.test(entry.name), path);
        }
    }
    for (const directory of ['scripts', '.github/scripts', 'test', 'docs/examples', 'docs/archive']) {
        visit(join(project, directory));
    }
});

test('built manifest and HTML reference existing assets and classic JavaScript', () => {
    const manifest = JSON.parse(read('manifest.json'));
    const sourceManifest = JSON.parse(readFileSync(join(__dirname, '..', 'extension', 'manifest.json'), 'utf8'));
    assert.deepEqual({...manifest, content_scripts:sourceManifest.content_scripts}, sourceManifest);
    assert.deepEqual(manifest.content_scripts[0], sourceManifest.content_scripts[0]);
    const scripts = [manifest.background.service_worker, 'modules/page-queue.js'];
    const assets = [...Object.values(manifest.icons), manifest.options_page];
    for (const group of manifest.content_scripts) {
        scripts.push(...group.js || []);
        assets.push(...group.css || []);
    }
    for (const html of ['options.html', 'popup.html']) {
        const dom = new JSDOM(read(html));
        scripts.push(...Array.from(dom.window.document.querySelectorAll<HTMLElement>('script[src]'), el => el.getAttribute('src')));
        assets.push(...Array.from(dom.window.document.querySelectorAll<HTMLElement>('link[href]'), el => el.getAttribute('href')));
        dom.window.close();
    }
    for (const script of new Set(scripts)) {
        assert.doesNotThrow(() => new Script(read(script), { filename: script }));
        if (!script.startsWith('js/vendor/')) assert.ok(statSync(join(__dirname, '..', 'extension', script.replace(/\.js$/, '.ts'))).isFile(), script);
    }
    for (const asset of assets) assert.ok(statSync(join(root, asset)).isFile(), asset);
    assert.equal(read('js/vendor/jquery-4.0.0.min.js'),
        readFileSync(join(__dirname, '..', 'extension', 'js/vendor/jquery-4.0.0.min.js'), 'utf8'));
});

test('built extension excludes TypeScript sources and development artifacts', () => {
    function visit(directory: string) {
        for (const entry of readdirSync(directory, { withFileTypes: true })) {
            if (entry.isDirectory()) visit(join(directory, entry.name));
            else assert.ok(!/\.(?:ts|map|log)$/.test(entry.name) && !entry.name.startsWith('.'), entry.name);
        }
    }
    visit(root);
});


test('runtime sources are TypeScript and vendor JavaScript is unchanged', () => {
    const source = join(__dirname, '..', 'extension');
    function visit(directory: string, prefix = '') {
        for (const entry of readdirSync(directory, { withFileTypes: true })) {
            const path = join(prefix, entry.name);
            if (entry.isDirectory()) visit(join(directory, entry.name), path);
            else if (entry.name.endsWith('.js')) {
                assert.ok(path.startsWith(join('js', 'vendor')), path);
                assert.equal(read(path), readFileSync(join(source, path), 'utf8'), path);
            }
        }
    }
    visit(source);
});

test('each game route has one isolated startup with just its own features', () => {
    const manifest: chrome.runtime.ManifestV3 = JSON.parse(read('manifest.json'));
    const matches = (pattern: string, path: string) => {
        const route = pattern.replace('https://*.airlinesim.aero', '');
        return new RegExp('^' + route.replaceAll('?', '\\?').replaceAll('*', '.*') + '$').test(path);
    };
    const aircraft = ['content_aircraftFlights.js', 'content_aircraftFlightPlan.js'];
    const cases: Record<string,string[]> = {
        '/app/enterprise/dashboard;jsessionid=test': ['content_dashboard.js','modules/dashboard-recovery.js'],
        '/app/enterprise/settings': ['content_settings.js'],
        '/app/com/inventory/AAABBB': ['modules/inventory/validation.js','content_inventory.js'],
        '/app/info/enterprises/42?tab=3': ['content_flightSchedule.js','content_enterpriseOverview.js'],
        '/action/enterprise/staffOverview': ['content_personnelManagement.js'],
        '/action/info/flight?id=1': ['modules/flightInfo/flightInfo.js'],
        '/app/info/ors': ['modules/onlineReservationSystem/onlineReservationSystem.js'],
        '/app/fleets/5': ['content_fleetManagement.js'],
        '/app/fleets/aircraft/23/0?next=/1': aircraft,
        '/app/fleets/aircraft/23/1?tab=4': aircraft,
        '/app/fleets/aircraft/23/2': aircraft,
        '/ui?lang=de': [], '/distribution-system/trips': [], '/app/other': []
    };
    for (const [path, files] of Object.entries(cases)) {
        const groups = manifest.content_scripts!.filter(group => group.world !== 'MAIN' &&
            group.matches!.some(pattern => matches(pattern,path)) &&
            !group.exclude_matches?.some(pattern => matches(pattern,path)));
        assert.equal(groups.length, 1, path);
        const scripts = groups[0].js!;
        assert.equal(scripts[0], 'modules/startup-diagnostics.js');
        assert.deepEqual(groups[0].css, ['css/content.css']);
        const entries = scripts.slice(scripts.indexOf('modules/notifications.js') + 1);
        assert.deepEqual(entries, files[0] === 'content_dashboard.js' ? files : ['modules/startup-check.js', ...files], path);
        assert.match(read(entries[0]), /AESStartup\.check\(\)/);
    }
});
