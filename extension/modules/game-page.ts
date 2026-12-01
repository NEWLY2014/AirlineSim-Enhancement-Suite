/** Identify a whole error document without treating ordinary game content as an outage. */
namespace AESGamePage {
    const signature = /^(?:(?:an )?unexpected error(?: (?:has )?occurred)?|(?:(?:http )?429[\s:–—-]+)?too many requests|访问(?:频率)?过[高快]|請求過於頻繁|请求过于频繁)[.!。！]?$/i;
    const normalize = (text: string) => text.trim().replace(/\s+/g, ' ');

    export function isErrorDocument(doc: Document): boolean {
        // A proxy or a localized game server can return an entirely different error template.
        // Parsed AJAX responses have no window; their caller checks Response.status instead.
        const navigation = doc.defaultView?.performance.getEntriesByType?.('navigation')[0] as PerformanceNavigationTiming | undefined;
        if (navigation && (navigation.responseStatus === 429 || navigation.responseStatus >= 500)) return true;
        const title = normalize(doc.title).replace(/^AirlineSim\s*[-–—|:]\s*|\s*[-–—|:]\s*AirlineSim$/gi, '');
        if (signature.test(title)) return true;
        const main = doc.querySelector('main, [role="main"]');
        const heading = main?.querySelector('h1') || doc.querySelector('h1');
        return signature.test(normalize(heading?.textContent || ''));
    }

    /** A 200 response can also report the failure of just the requested action. */
    export function hasResponseError(doc: Document): boolean {
        if (isErrorDocument(doc)) return true;
        return Array.from(doc.querySelectorAll('h2,h3,.feedbackPanelERROR,.errorBox')).some(node => {
            const message = normalize(node.textContent || '');
            if (node.matches('h2,h3')) return signature.test(message);
            return /unexpected error|too many requests|访问(?:频率)?过[高快]|請求過於頻繁|请求过于频繁/i.test(message);
        });
    }
}
