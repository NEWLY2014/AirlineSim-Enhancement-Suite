/** Identify a whole error document without treating ordinary game content as an outage. */
namespace AESGamePage {
    const signature = /^(?:(?:an )?unexpected error(?: (?:has )?occurred)?|(?:(?:http )?429[\s:–—-]+)?too many requests|访问(?:频率)?过[高快]|請求過於頻繁|请求过于频繁)[.!。！]?$/i;
    const normalize = (text: string) => text.trim().replace(/\s+/g, ' ');

    export function missingPageMessage(doc: Document): string {
        const title = doc.querySelector('#root [role="status"] > p[class^="_title_"]');
        const message = normalize(title?.textContent || '');
        return /^page not found$/i.test(message) && !doc.querySelector('h1') ? message : '';
    }

    export function navigationStatus(doc: Document) {
        const entry = doc.defaultView?.performance.getEntriesByType?.('navigation')[0] as PerformanceNavigationTiming | undefined;
        return entry?.responseStatus || 0;
    }

    export function isErrorDocument(doc: Document): boolean {
        return navigationStatus(doc) >= 400 || !!missingPageMessage(doc) || isServerErrorDocument(doc);
    }

    export function isServerErrorDocument(doc: Document): boolean {
        const status = navigationStatus(doc);
        if (status >= 400) return status === 429 || status >= 500;
        const title = normalize(doc.title).replace(/^AirlineSim\s*[-–—|:]\s*|\s*[-–—|:]\s*AirlineSim$/gi, '');
        if (signature.test(title)) return true;
        const main = doc.querySelector('main, [role="main"]');
        const heading = main?.querySelector('h1') || doc.querySelector('h1');
        return signature.test(normalize(heading?.textContent || ''));
    }

    /** A 200 response can also report the failure of just the requested action. */
    export function hasResponseError(doc: Document): boolean {
        if (isServerErrorDocument(doc)) return true;
        return Array.from(doc.querySelectorAll('h2,h3,.feedbackPanelERROR,.errorBox')).some(node => {
            const message = normalize(node.textContent || '');
            if (node.matches('h2,h3')) return signature.test(message);
            return /unexpected error|too many requests|访问(?:频率)?过[高快]|請求過於頻繁|请求过于频繁/i.test(message);
        });
    }
}
