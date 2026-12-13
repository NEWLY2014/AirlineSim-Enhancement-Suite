# Chrome Web Store — AirlineSim Enhancement Suite

AES adds browser-side tools for managing airlines in AirlineSim. The [store listing](docs/store/chrome-web-store-listing.md) contains the public description, category, links, and screenshot suggestions.

## Permission justifications

| Manifest entry | Justification |
| --- | --- |
| `declarativeContent` | Makes the AES toolbar action available on AirlineSim pages so players can check extension status and open AES settings. |
| `storage` | Saves AES settings and gameplay records locally, including schedules, pricing history, fleet data, competitor monitoring data, and aircraft profitability data. |
| `unlimitedStorage` | Allows long-running airlines to retain schedule, inventory, competitor, and aircraft flight histories that can exceed the default local storage quota. |
| `host_permissions` entry `https://*.airlinesim.aero/` | Grants access to AirlineSim game worlds so AES can enhance game pages, run the requested airline management actions, and identify the active game page for toolbar diagnostics, and check accessible AirlineSim tabs when a player copies a diagnostic report in Options. |

The report is generated locally and copied at the player’s request. It includes browser and extension versions, game world hostnames, page categories, live page feature stages and local read status, retry and timeout counts, Dashboard initialization phase and presence of the native Dashboard, AES panel and feature selector, startup checks and bounded local IndexedDB history (Dashboard loads, initialization stages, missing entry checks and local recovery outcomes, script and menu startup, menu control ownership and layout, popup startup stages and whether the popup opened in the toolbar or as a page, browser startup, extension updates, permission events and failures). Timestamps and browser-assigned tab/document identifiers correlate events across those checks. It omits full page URLs, tab titles and stored game data.

Source of declared permissions is the [extension manifest](extension/manifest.json).

## Privacy and release references

- [Privacy policy](PRIVACY.md)
- [Store data-use answers](docs/store/chrome-web-store-listing.md#data-usage-disclosure)
- [Version history](CHANGELOG.md)
- [Chrome Web Store submission workflow](docs/development/release-automation.md)
