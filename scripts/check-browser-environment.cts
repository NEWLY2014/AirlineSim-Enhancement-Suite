const { createServer } = require('node:net') as typeof import('node:net');
const { chromium } = require('@playwright/test') as typeof import('@playwright/test');

async function checkEnvironment() {
    // The HTTPS fixtures use ephemeral loopback ports. Check this before
    // starting either Chromium executable so a blocked runner opens no windows.
    const listener = createServer();
    await new Promise<void>((resolve, reject) => {
        listener.once('error', reject);
        listener.listen(0, '127.0.0.1', () => listener.close(error => error ? reject(error) : resolve()));
    });

    // Extension tests use full Chromium; rendering tests use its headless shell.
    for (const channel of ['chromium', undefined]) {
        const browser = await chromium.launch({ channel, headless: true });
        try {
            const page = await browser.newPage();
            await page.goto('about:blank');
        } finally {
            await browser.close();
        }
    }
}

checkEnvironment().catch((error: unknown) => {
    console.error('Browser environment check failed before the E2E suite started.', error);
    process.exitCode = 1;
});
