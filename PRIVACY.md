# Privacy Policy

Last updated: 2026-12-09

AirlineSim Enhancement Suite ("AES") is a browser extension for improving the AirlineSim gameplay interface.

## Data Collection

AES does not collect, sell, share, or transmit personal data to the developer or to third parties.

The extension reads information from AirlineSim pages where it is installed and stores derived gameplay data locally in the user's browser by using Chrome extension storage. This may include airline settings, route and schedule data, inventory pricing history, personnel management status, competitor monitoring data, and aircraft profitability data.

## Local Storage

AES stores gameplay data on the user's device through `chrome.storage.local`. This data is used to provide extension features such as dashboards, history comparison, filtering, backup and restore, and reminders inside AirlineSim pages.

Users can remove stored AES data from the extension options page.

AES keeps a separate, local IndexedDB startup history of the latest 256 activity events and 64 lifecycle, permission-change or failure events. Entries may include times, extension build, Dashboard world hostname, browser tab and document identifiers, and startup stage, Dashboard probe phase, missing entry and recovery outcomes, or failing AES module. The history survives browser restarts and is separate from gameplay backups. Selecting **Copy diagnostics** includes it in a local report. The player decides whether to share that report. Uninstalling AES removes the history.

When copying diagnostics, AES also checks open game pages for expected features, startup stages, the latest local read status and counts of retries and timeouts. These per-page counters stay in memory until the document is discarded. They include no storage keys or gameplay values.

## Backup and Restore

If a user chooses to create a backup, AES exports selected local extension data into a file controlled by the user. If a user restores a backup, AES imports the selected file back into local extension storage.

## Network Access

AES runs only on `https://*.airlinesim.aero/*` pages. It does not send stored data to external servers. Links in the AES menu may open external support or documentation pages only when the user clicks them.

## Contact

For questions or issues, use the project repository:

https://github.com/NEWLY2014/AirlineSim-Enhancement-Suite
