# AES User Manual

[Project overview](../README.md) · [Documentation index](README.md) · [User manual](user-manual.md) · [Developer manual](developer-manual.md)

Installation and pricing guidance for AirlineSim Enhancement Suite users.

## Installation

Supported platforms: Chromium-based browsers (Chrome, Edge, etc.).

### Recommended: Install from Chrome Web Store

Install AES directly from the [Chrome Web Store](https://chromewebstore.google.com/detail/airlinesim-enhancement-su/hbbgjkgglkddalmgfnhgeinmfkobgdke).

1. Open the [Chrome Web Store listing](https://chromewebstore.google.com/detail/airlinesim-enhancement-su/hbbgjkgglkddalmgfnhgeinmfkobgdke).
2. Click `Add to Chrome`.
3. Confirm the installation in your browser.
4. Open AirlineSim and AES will load automatically on supported pages.

### Manual Installation

If you want to test a local build or install AES manually, use the unpacked extension flow below. This guide is based on [racsofp’s guide](https://forums.airlinesim.aero/t/manual-installation-of-the-ase-airlinesim-enhancement-suite-chrome-extension/24671).

1. Download the current version from the [releases](https://github.com/NEWLY2014/AirlineSim-Enhancement-Suite/releases) page.
   The file you look for has the format `AES-vX.X.X.zip`, where `X` is replaced with numbers.
2. Unzip the archive.
3. Open your browser's extensions page.
    - Chrome: [chrome://extensions](chrome://extensions)
    - Edge: [edge://extensions](edge://extensions)
4. Enable `Developer mode`.
5. Click `Load unpacked`.
6. Select the extracted folder that contains `manifest.json`.

The extension should now be added and ready to use.

### If AES disappears after login

1. On the affected page, check the **AES** menu in the game header. If your build has an AES toolbar popup, open it from the browser's extensions menu and note its version and status. If the page shows an AES notice, choose **Copy diagnostics** before reloading.
2. Open your airline's **Dashboard** in a new tab in the same browser profile. Check both the game header and the AES dashboard selector. If both work there, save any unfinished edits in the original tab and reload it once.
3. If neither control appears in the new tab, check that AES is enabled and has automatic site access to that game world. A private window has a separate extension-access setting. If you have stable, beta or unpacked copies, keep one enabled. Reload the Dashboard after changing access or switching copies.
4. If the menu works but the dashboard selector is missing, open the extension's options and try exporting a backup. Report any error from that screen along with the browser and AES versions, game world, page path and the result from the new tab.

Keep AES installed while checking. Uninstalling clears the extension's locally saved settings and extraction history. If you need to reinstall and backup is working, export your data first.

### Backups and recovery

Use **Create Backup → All Data** in the extension options to save a JSON file outside the browser profile. Keep that file if you plan to reinstall AES. New exports include a checksum for each record. Older AES backups can still be imported.

**Merge** keeps existing history for dates or capture IDs already stored locally and adds missing history from the file. Imported settings take precedence. **Replace** restores the file's contents and removes records absent from it. If a replacement is interrupted, open Options and choose **Recover data from before restore** before making another backup. Recovery needs a readable extension database. If Chrome can no longer read it, an earlier downloaded backup can be imported after reinstalling AES.

## Pricing settings

In AES Settings → Inventory Pricing, choose **Step rules** or **Control-point pricing**
as the global pricing mode for all compartments. Each compartment retains its own
rules and price limits. Existing settings retain step rules until
the new mode is explicitly selected and saved. Edit the load and adjustment points
in the table; the preview updates immediately. The 0% and 100% endpoints stay in
place, interior points can be added or removed, and duplicate loads are rejected.
The initial example curve is editable, not an optimized pricing recommendation.

To reuse a compartment's configuration, click **Copy configuration**, select the
target compartment, then click **Paste configuration**. This copies the rules for the current pricing mode, price limits and any unsaved
edits to those fields. The target compartment’s other rule set is preserved.
Pasting is available only when the current mode matches the copied rules. Review the
preview and click **Save pricing settings** to apply the target compartment's settings. The global
pricing mode is unchanged. The copied configuration is available within the current
Settings page until it is reloaded; it does not use the system clipboard.

Adjustments are **percentage points of the game's default price**, interpolated
linearly using the unrounded capacity-weighted load. For default price `D`, actual
current price `P` and interpolated adjustment `a`, the target is `P + D × a / 100`.
Only the final ticket price is rounded to the nearest integer (positive `.5` rounds
up). The existing percentage limits become integer bounds with `ceil(D × min / 100)`
and `floor(D × max / 100)`; targets are clamped to that range. No-op prices are not
submitted, and an empty integer range produces no recommendation.

Current-price recommendations and old-price references retain their existing
separation and submission safeguards. This mode changes interpolation and rounding;
it does not introduce a new demand model or change which flights are sampled.

Both pricing modes have a live preview beside the rule editor (below it on narrow
screens). Step rules draw horizontal segments with dashed jumps; control points
draw interpolated lines. Invalid or incomplete drafts hide the chart until corrected.
Step-rule loads retain their existing integer rounding and first-match behavior at
shared boundaries. The separate **Save pricing settings** area below the editor and
price limits saves the global pricing mode and the selected compartment’s rules and
limits together. Switching compartments or modes preserves local rule drafts without
applying prices.

## Fleet extraction

For a worked example with two fleets, see [Update your fleet data](https://github.com/NEWLY2014/AirlineSim-Enhancement-Suite/wiki/Update-your-fleet-data).

Open the game's Fleet Management page to save the aircraft in the displayed fleet
automatically. AES refreshes the stored data when the game replaces the aircraft
table. Other fleets remain in storage; visit each fleet you want to update.

The **Extract fleet data** button at the right of the AES Fleet Management toolbar
repeats the extraction manually. The toolbar shows the update status and saved
aircraft count. **Details** expands the explanation of automatic extraction and
undelivered aircraft; **Filters** expands the six filtering controls. The visible
result count stays in the filter heading even when the controls are collapsed.
Refreshing preserves your filters and their expanded/collapsed state.

If extraction fails, the toolbar shows an error and keeps the button available to
retry. Wait for the aircraft list to load before retrying.

## Route analysis walkthrough

Follow [Analyze your first route with AES](https://github.com/NEWLY2014/AirlineSim-Enhancement-Suite/wiki/Analyze-your-first-route-with-AES) to read cabin loads at a specific fare and save a snapshot for comparison. You can find the walkthrough in the [AES player guide](https://github.com/NEWLY2014/AirlineSim-Enhancement-Suite/wiki).

## Privacy

AES stores extension settings and extracted AirlineSim gameplay data locally in the browser. See [the privacy policy](../PRIVACY.md) for details.
