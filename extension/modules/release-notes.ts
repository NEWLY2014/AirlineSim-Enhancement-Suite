const AES_RELEASE_NOTES_STORAGE_KEY = "aesReleaseNotesSeenVersion"
const AES_RELEASE_NOTES: Record<string, AESModel.ReleaseNotes | undefined> = {
    "0.9.7-beta": {
        "title": "Release Notes",
        "releaseDate": "2026-12-13",
        "summary": "AES can now recover a missing Dashboard without reloading the game.",
        "sections": [
            {
                "title": "Fixed",
                "items": [
                    "If the Dashboard fails to start while the AES menu is working, AES tries a backup copy once. Your open game page stays in place.",
                    "Changing airlines stops pending price, salary, planning and data updates. After an interrupted salary batch, check the current salaries before clicking Apply again.",
                    "AES retries a stalled page data read once and preserves saved data if the read fails."
                ]
            },
            {
                "title": "Changed",
                "items": [
                    "Copy diagnostics in Options now includes Dashboard recovery history, feature startup stages and read retries. If a feature disappears, copy the report before reinstalling AES."
                ]
            }
        ]
    },
    "0.9.6": {
        "title": "Release Notes",
        "releaseDate": "2026-12-11",
        "summary": "AES now recovers Dashboard and navigation controls after the game redraws them.",
        "sections": [
            {
                "title": "Fixed",
                "items": [
                    "The Dashboard restores its feature selector after a partial redraw and retries a failed or stalled settings read once.",
                    "Opening the Dashboard preserves changes saved in another tab and uses the current airline if you switch enterprises while settings are loading.",
                    "The AES menu remains reachable when the navigation bar clips its button. Redrawn menus recover their click and keyboard controls."
                ]
            },
            {
                "title": "Changed",
                "items": [
                    "Copy diagnostics in Options to see how far the Dashboard and toolbar popup started and whether the current menu controls belong to AES. Copied errors omit URL session parameters."
                ]
            }
        ]
    },
    "0.9.5": {
        "title": "Release Notes",
        "releaseDate": "2026-12-09",
        "summary": "If the AES menu disappears, you can now copy a startup report from Options.",
        "sections": [
            {
                "title": "Changed",
                "items": [
                    "Keep the affected Dashboard open and select Copy diagnostics in AES Options before reinstalling. The report includes recent startup events and stays on your device until you share it."
                ]
            },
            {
                "title": "Fixed",
                "items": [
                    "AES now detects a navigation bar that becomes available when the game updates an existing page element."
                ]
            }
        ]
    },
    "0.9.4": {
        "title": "Release Notes",
        "releaseDate": "2026-12-03",
        "summary": "AES now works with AirlineSim 6.14’s Gen-3 navigation and Distribution System search.",
        "sections": [
            {
                "title": "Changed",
                "items": [
                    "Open AES from the Gen-3 navigation bar, including on the Distribution System search page. The menu adapts to smaller screens and closes when you use the game’s search shortcut.",
                    "To reopen these notes, click the AES version directly below the AirlineSim version in the main menu. Opening the game’s release notes leaves the AES link in place.",
                    "AES dialogs follow the game theme. Schedule comparisons and release notes now fit narrow screens.",
                    "Click the AES icon in Chrome’s toolbar to check whether AES is connected to the current game tab and whether its menu has loaded.",
                    "Identical schedule captures now take up less space. All capture dates remain available for comparison and are included in backups."
                ]
            },
            {
                "title": "Fixed",
                "items": [
                    "AES recognizes the active airline when a custom logo replaces its code or its name links to the Dashboard.",
                    "Salary adjustments are checked against the staff overview. AES reports rejected changes and stops the batch if you switch airlines.",
                    "Backups stay consistent while other tabs save changes, and large restores are checked for missing data. An older tab can no longer delete a newer flight plan template or a restored record."
                ]
            }
        ]
    },
    "0.9.3": {
        "title": "Release Notes",
        "releaseDate": "2026-11-28",
        "summary": "This update restores fleet and aircraft tools after a browser restart and supports the updated ASX salary page.",
        "sections": [
            {
                "title": "Changed",
                "items": [
                    "Leave AS Route Map links to ASX on the Dashboard and airline Overview pages."
                ]
            },
            {
                "title": "Fixed",
                "items": [
                    "Restore saved profits, flight extraction buttons and Flight Planner Assist after a browser restart, including when airline details load late or the game’s local storage is full.",
                    "Use the country average for salary adjustments when ASX also shows a proposed salary. Stop the batch if the country average is missing.",
                    "Keep cached fleet and flight profits and flight extraction controls visible when an automatic save fails. Flight Planner Assist can still open if saving the detected hub fails.",
                    "Space queued salary updates from the time each request is sent."
                ]
            }
        ]
    },
    "0.9.2": {
        "title": "Release Notes",
        "releaseDate": "2026-11-19",
        "summary": "Open the redesigned AS Route Map for the airline you are viewing.",
        "sections": [
            {
                "title": "Added",
                "items": [
                    "Open your airline’s map from Flight Map in the Dashboard company details.",
                    "Open another airline’s map from Route Network on its Overview page."
                ]
            },
            {
                "title": "Changed",
                "items": [
                    "When ASX is installed, AES replaces its legacy map links with one entry. The Dashboard link aligns with the company name.",
                    "The release history now groups the changes introduced in 0.9.0 under its stable release notes."
                ]
            }
        ]
    },
    "0.9.1": {
        "title": "Release Notes",
        "releaseDate": "2026-11-17",
        "summary": "Reliability fixes since 0.9.0: shorter rate-limit pauses, safer concurrent saves, recoverable backups and consistent automatic tab closing.",
        "sections": [
            {
                "title": "Fixed",
                "items": [
                    "Route all extension-local storage mutations through one background transaction queue, including defaults, logs, preferences, flight summaries, salary records and backup operations. Preserve concurrent log entries and reject conflicting stale record edits.",
                    "Keep backup replacement, verification and cleanup in one transaction. Retain interrupted-restore recovery data across worker restarts and block normal writes until recovery completes.",
                    "Use one document-verified background auto-close flow for Inventory and FlightInfo, including manually opened tabs. Keep close errors separate from successful saves and recheck navigation before closing.",
                    "Interpret legacy string switches consistently in Settings, Inventory history, flight auto-close and schedule collection.",
                    "Reject stale Inventory writes before they can replace another page’s pricing confirmation or pending submission; serialize saves in the background.",
                    "Complete competitor schedule automation by patching its flag without overwriting history collected by another page.",
                    "Treat simultaneous rate-limit responses as one cooldown instead of multiplying the delay for every page. Preserve Retry-After and back off again only after requests resume and hit another error.",
                    "Start default rate-limit pauses at five seconds, increasing to 10, 20 and at most 30 seconds on subsequent limiting episodes. Honor longer server-provided Retry-After deadlines.",
                    "Show the server cooldown deadline on waiting Inventory price submissions and resume them automatically when the pause expires."
                ]
            }
        ]
    },
    "0.9.0": {
        "title": "Release Notes",
        "releaseDate": "2026-11-14",
        "summary": "All changes since the previous stable release, 0.8.13: multilingual AES, pricing curves, schedule comparisons, reliable scheduling, faster queued operations and improved data recovery.",
        "sections": [
            {
                "title": "Added",
                "items": [
                    "Copy and paste pricing configurations between compartments, including the current mode’s rules, price limits and unsaved edits. Preserve the target compartment’s inactive rules. Keep the global pricing mode unchanged and require Save to apply pasted settings.",
                    "Show independent, localized startup failure notices with reload and diagnostic-copy actions, including when shared components cannot load. Omit URL query strings and fragments from diagnostics and provide a manual-copy fallback.",
                    "Support all nine game languages (German, English, Spanish, French, Hungarian, Dutch, Polish, Traditional Chinese and Japanese), following the game language by default with an AES override in General Settings.",
                    "Add control-point pricing with linear interpolation, fractional load percentages and rounding only at the final ticket price. One global pricing mode applies to all cabins, with separate cabin rules and price bounds.",
                    "Add interactive previews for both step rules and control-point pricing, with pointer and keyboard inspection of load and price adjustments. Default control points match the default step-rule boundary values.",
                    "Retain multiple competitor schedule captures until manually deleted and compare selected captures in a searchable dialog, including flight additions, removals and operating-pattern changes.",
                    "Collect read-only airline, flight and schedule data through requests from the current game page without opening collection tabs."
                ]
            },
            {
                "title": "Changed",
                "items": [
                    "Run up to five shared queue operations concurrently, with randomized 55–65 ms dispatch gaps, same-target serialization and server-error cooldowns. Support up to 10 Dashboard selections per batch.",
                    "Apply salary changes through the game's native submit buttons, with up to five independent positions running concurrently through the shared queue. Let the game enforce salary limits; stop remaining submissions after an error without retrying writes.",
                    "Honor reduced-motion preferences when dismissing notifications and highlighting menu actions, retaining the original reading time.",
                    "Declare AES language on owned UI and notifications while retaining explicit source-language text and the game document language; keep the Settings tab row aligned with native font metrics.",
                    "Announce notification outcomes through shared, persistent status and error regions without repeating rapid intermediate messages.",
                    "Cache schedule-diff counts and search text, reuse filtered pages, and cancel superseded searches while yielding during large scans.",
                    "Load backup-page metadata without transferring full histories and serialize exports record by record in a dedicated worker while preserving backup contents.",
                    "Use keyboard-accessible native disclosure buttons with linked expanded state for Dashboard controls.",
                    "Ignore unrelated inventory DOM changes and cache native-table signatures while retaining submission checks.",
                    "React directly to page/table mutations, serialize hub-data saves, and remove notifications when their animation finishes instead of waiting an assumed rendering delay.",
                    "Wake page-operation queues with document-specific notifications and persisted permit claims instead of frequent polling, retaining dispatch spacing and missed-notification recovery. Handle already-ready notifications without a zero-delay timer and recover missed notifications before the waiting lease expires.",
                    "Replace planner and read-collection state/cancellation polling with DOM, server-response and lifecycle events; resume ready scheduling jobs without a fixed startup delay.",
                    "Yield bulk schedule parsing and comparison through browser task scheduling at background priority, with compatibility fallbacks, to keep page input and rendering responsive.",
                    "Integrate AES Settings alongside the game's General Settings and Game Settings. Add a General Settings section for language and reorganize pricing controls with global mode above cabin-specific settings.",
                    "Queue inventory price submissions with navigation and recheck pending state and edited prices before submitting.",
                    "Keep large schedule extraction, saving and comparisons responsive; support cancelling long comparisons and sorting large result sets without blocking the page.",
                    "Refresh dashboard, competitor, enterprise and flight-profit summaries after collection. Keep progress in existing status areas and change the green schedule-saved confirmation to a normal timestamp after five seconds.",
                    "Give settings tabs a distinct tab appearance, keep pricing checkboxes in one column, contain percentage suffixes within their unit boxes, keep price bounds together, and scale preview typography consistently.",
                    "Give pricing settings a separate Save action that explicitly covers both pricing rules and price limits.",
                    "Simplify fleet management with a compact extraction toolbar, manual Extract fleet data action and collapsible details and filters."
                ]
            },
            {
                "title": "Fixed",
                "items": [
                "Accept legacy automatic-close settings after confirmed Inventory price updates, and avoid reporting cancelled tab closes as pricing or page-change errors. Preserve actual Chrome failure details.",
                    "Show the no-history message for personnel salary records without a valid confirmed date instead of displaying NaN days ago.",
                    "Use click-to-expand for the AES Header menu when the game navigation is collapsed, matching native narrow-screen controls; retain hover behavior for expanded mouse navigation.",
                    "Save verified empty airline schedules, retain earlier captures and show all removed flights in schedule comparisons; complete competitor collection even when no flights are scheduled.",
                    "Migrate legacy Dashboard delta labels to translated plain text while preserving column order, visibility, filters and custom labels.",
                    "Display Inventory load percentages as whole numbers while retaining full precision for pricing calculations.",
                    "Vertically align Dashboard batch-opening status text with action buttons and retain wrapping for narrow layouts.",
                    "Close Inventory tabs through the extension background after confirmed saves, including when no valid analysis remains; retain pages with unconfirmed prices and verify the requesting document before closing.",
                    "Avoid rejecting correct arrival settings when background-tab timer throttling delays the planner's stability check. Validate the initial state immediately and revalidate before submission.",
                    "Recover complete flight names from other blocks when short departure blocks omit the airline code, and include the airline code in scheduling status messages for existing numeric-only templates.",
                    "Wait for the server response to finish updating the planner after each day-selection, fixed-arrival or arrival-time change. Retry complete arrival settings after confirmed resets; stop on failed or missing responses before making another change or submitting.",
                    "Restore access to earlier release notes from beta versions by correctly comparing prerelease version numbers.",
                    "Preserve each source service day’s fixed-arrival setting when shifting schedules. Leave automatic arrivals unfixed and avoid forcing their times to match the source aircraft.",
                    "Reconcile fixed arrival times after planner refreshes and require stable template-matching arrival settings before submitting a schedule or an arrival correction. Stop without submitting if the planner keeps resetting these controls.",
                    "Locate inventory price submission buttons by the price inputs’ actual form ownership, including buttons outside the pricing panel and externally associated controls; retain queued-submission validation.",
                    "Validate planner dates, departure/arrival times and arrival-day offsets before submission. Confirm cyclic schedules by service days and actively correct target flight arrival times to match the template.",
                    "Record hubs from flight-plan pages and propagate them to fleet data; preserve hub names/counts, aircraft registration data and record metadata during refreshes.",
                    "Serialize shared-record and settings updates to prevent concurrent writes from overwriting each other. Recover record saves when a background message port disconnects and report storage failures accurately.",
                    "Preserve competitor history during legacy migration, include route-analysis records in pricing backups, and journal replacement restores so interrupted restores can recover.",
                    "Persist scheduling ownership across worker restarts and prevent stale or competing pages from changing the same scheduling job.",
                    "Parse financial values with explicit positive signs, preserve zero-profit results in dashboard averages.",
                    "Complete translations for dynamic messages and validation feedback; show the language-change reload notice in the newly selected language.",
                    "Make table sorting keyboard-accessible, isolate modal focus, restore focus after closing schedule comparisons, follow game theme colors, and keep release-note headings independent of host-page styling.",
                    "Render stored and external text safely without interpreting it as HTML; retain active-history pruning for expired analysis snapshots.",
                    "Show persistent salary progress, completion and partial-failure counts; record the last salary update only after the entire batch succeeds. Keep earlier form responses from navigating away before the batch finishes.",
                    "Close Inventory pages when price limits or curve rounding leave prices unchanged, waiting for requested snapshot saves. Show confirmed pricing completion after navigation even when no valid analysis actions remain.",
                    "Wait for page loads and salary responses before releasing shared queue slots, preserving loading state across worker restarts. Pause automatic requests on HTTP 429, server errors and Unexpected Error pages, honor Retry-After and increase cooldowns after repeated failures.",
                    "Resume queued page opening and navigation when Chrome temporarily locks the tab strip during a drag, preserving ordering, cancellation and dispatch spacing without replaying successful operations.",
                    "Recover interrupted fleet saves, refresh data when fleet tables change, preserve filters and existing aircraft metadata, and retain undelivered aircraft until their aircraft IDs become available.",
                    "Remove dark gaps around the fleet panel and keep Details in place when expanded or collapsed."
                ]
            },
            {
                "title": "Development",
                "items": [
                    "Split the user and developer manuals from the README and organize documentation by audience and purpose.",
                    "Migrate extension runtime, build and release tools, tests, audit launchers and examples to strict TypeScript with Node 24 type dependencies. Package compiled JavaScript and upgrade to the full jQuery 4.0 build.",
                    "Consolidate page data rules, financial parsing and stable sorting helpers.",
                    "Add unit, isolated Chromium extension and localization-coverage regression checks, and validate builds and packages in CI and release workflows."
                ]
            },
            {
                "title": "Security",
                "items": [
                    "Update the transitive development dependencies source-map-js and undici to address reported security vulnerabilities."
                ]
            }
        ]
    },
    "0.8.13": {
        "title": "Release Notes",
        "releaseDate": "2026-09-08",
        "summary": "Release Notes styling and legacy navigation fixes.",
        "sections": [
            {
                "title": "Fixed",
                "items": [
                    "Remove host-page heading backgrounds, borders and shadows from the Release Notes dialog.",
                    "Restore the native legacy UI appearance of the AES navigation menu while keeping modern navigation styles scoped to the new UI.",
                    "Restore hover-to-open and mouse-leave-to-close behavior for the AES menu in the legacy UI."
                ]
            }
        ]
    },
    "0.8.12": {
        "title": "Release Notes",
        "releaseDate": "2026-09-08",
        "summary": "Compatibility with AirlineSim’s updated interface.",
        "sections": [
            {
                "title": "Changed",
                "items": [
                    "AES navigation now follows the game's menu theme, spacing and hover styles while preserving the original menu items and icons."
                ]
            },
            {
                "title": "Fixed",
                "items": [
                    "Restored AES Settings, Competitor Monitoring and Personnel Management access on Paine's updated interface.",
                    "Wait for the current airline header to load before initializing page tools, and distinguish the controlled airline from viewed competitors.",
                    "Updated flight information, notifications and dialog placement for the new page layout, while retaining legacy UI support."
                ]
            }
        ]
    },
    "0.8.11": {
        title: "Release Notes",
        releaseDate: "2026-09-01",
        summary: "Thanks for keeping AES up to date.",
        sections: [
            {
                title: "Changed",
                items: [
                    "Improved Dashboard performance when selecting or hiding rows in large tables, including faster Aircraft Profitability summary updates.",
                    "Refined Inventory Pricing boundary adjustments so load-based recommendations are used when they bring the price within the configured limits; otherwise the price returns to the nearest limit."
                ]
            },
            {
                title: "Fixed",
                items: [
                    "Fixed Inventory Pricing so a submitted adjustment is marked as completed only after the game confirms that all submitted prices took effect."
                ]
            }
        ]
    },
    "0.8.10": {
        title: "Release Notes",
        releaseDate: "2026-08-06",
        summary: "Thanks for keeping AES up to date.",
        sections: [
            {
                title: "Fixed",
                items: [
                    "Fixed Competitor Monitoring loading for installations with missing Dashboard settings, malformed saved column definitions, stale controlled-airline lookup data, or incomplete historical schedule records."
                ]
            }
        ]
    },
    "0.8.9": {
        title: "Release Notes",
        releaseDate: "2026-08-03",
        summary: "Thanks for keeping AES up to date.",
        sections: [
            {
                title: "Fixed",
                items: [
                    "Fixed Competitor Monitoring on the Dashboard so saved competitors load for the selected controlled airline and missing or stale competitor indexes are rebuilt automatically."
                ]
            }
        ]
    },
    "0.8.8": {
        title: "Release Notes",
        releaseDate: "2026-07-26",
        summary: "Thanks for keeping AES up to date.",
        sections: [
            {
                title: "Changed",
                items: [
                    "AES server dates now use frontendSettings.server.time as their sole UTC source, independent of the Footer time display preference.",
                    "Aircraft Flights HUB detection now prefers each aircraft's complete Flight Plan rotation, while retaining Flights history as a fallback and preserving manual overrides.",
                    "Release Notes can now browse earlier AES versions one page at a time with Previous and Next navigation."
                ]
            },
            {
                title: "Fixed",
                items: [
                    "Fixed Flight Plan Assistant schedule shifting for flights with intermediate stops, including later segments that depart after midnight.",
                    "Fixed missing Flights table border segments when AES and another extension both insert columns."
                ]
            }
        ]
    },
    "0.8.7": {
        title: "Release Notes",
        releaseDate: "2026-07-08",
        summary: "Thanks for keeping AES up to date.",
        sections: [
            {
                title: "Changed",
                items: [
                    "Aircraft Flights controls and messages now use extract terminology, keep the extraction buttons right-aligned, and show the sequence check inside the main summary table above the data save time."
                ]
            },
            {
                title: "Fixed",
                items: [
                    "Fixed Fleet Management so empty fleet placeholder rows are no longer saved as aircraft.",
                    "Old blank fleet placeholder records are cleaned up while undelivered aircraft with registrations remain preserved."
                ]
            }
        ]
    },
    "0.8.6": {
        title: "Release Notes",
        releaseDate: "2026-06-20",
        summary: "Thanks for keeping AES up to date.",
        sections: [
            {
                title: "Changed",
                items: [
                    "Refreshed the Import/Export page with a consistent AES panel style, improved data summary cards, unified status messages, and responsive layout."
                ]
            },
            {
                title: "Fixed",
                items: [
                    "Fixed Aircraft Flights download controls so the flight data buttons stay visible, show progress, and can be used again after a download run finishes.",
                    "Improved bulk flight data downloads by opening flight information tabs through the extension background worker and reporting blocked or failed tab opens instead of failing silently."
                ]
            }
        ]
    },
    "0.8.5": {
        title: "Release Notes",
        releaseDate: "2026-06-13",
        summary: "Thanks for keeping AES up to date.",
        sections: [
            {
                title: "Added",
                items: [
                    "Added an Aircraft Flights sequence check that reports invalid aircraft rotations, ignores cancelled flights, and highlights rows involved in sequence issues."
                ]
            },
            {
                title: "Changed",
                items: [
                    "Improved Personnel Management controls with clearer salary inputs, native AES notifications, disabled apply actions while updates are running, and visible last-update status.",
                    "AES notifications now fade out before being removed."
                ]
            },
            {
                title: "Fixed",
                items: [
                    "Fixed content scripts that could initialize before their target page elements existed on asynchronously rendered AirlineSim pages.",
                    "Fixed Personnel Management salary updates so AES can find salary tables across multi-row header layouts, fall back to the native salary form column when needed, and stop automatic retries after failures.",
                    "Fixed Aircraft Flights HUB override handling so entered airport codes are normalized to three characters."
                ]
            }
        ]
    },
    "0.8.4": {
        title: "Release Notes",
        releaseDate: "2026-06-07",
        summary: "Thanks for keeping AES up to date.",
        sections: [
            {
                title: "Added",
                items: [
                    "Added in-page AES error notifications for content scripts that fail while inserting or updating AirlineSim pages, so affected modules now report visible errors instead of failing silently.",
                    "Added daily AES diagnostic logs and Options-page log file management for downloading or clearing per-day logs."
                ]
            },
            {
                title: "Changed",
                items: [
                    "Improved Dashboard table selection actions so hiding checked rows and reading selected rows avoid scanning every visible row on large tables."
                ]
            },
            {
                title: "Fixed",
                items: [
                    "Fixed Flight Plan Assistant so the selected offset day remains selected after automated scheduling completes.",
                    "Fixed server date detection to avoid fragile footer selectors and improve compatibility with updated AirlineSim footer layouts.",
                    "Fixed server date detection when AirlineSim renders an empty footer first by falling back to frontendSettings.server.time.",
                    "Fixed Aircraft Flights initialization so malformed non-flight rows no longer prevent the AES Aircraft Flights panel from rendering."
                ]
            }
        ]
    },
    "0.8.3": {
        title: "Release Notes",
        releaseDate: "2026-05-21",
        summary: "Thanks for keeping AES up to date.",
        sections: [
            {
                title: "Fixed",
                items: [
                    "Fixed Route Management Dashboard loading for upgraded users whose saved Dashboard settings were missing column definitions, which could show Unable to load route management data even after schedule extraction.",
                    "Hardened Route Management settings migration, reload, column saving, filter saving, and route analysis rendering so incomplete stored data no longer breaks the main table."
                ]
            }
        ]
    },
    "0.8.2": {
        title: "Release Notes",
        releaseDate: "2026-05-20",
        summary: "Thanks for keeping AES up to date.",
        sections: [
            {
                title: "Changed",
                items: [
                    "Inventory Pricing now treats recommendation boundaries as hard limits, so prices below the minimum or above the maximum are adjusted even when current-price flight results are not available yet."
                ]
            },
            {
                title: "Fixed",
                items: [
                    "Fixed Route Management Dashboard reload so it re-reads stored schedule data and fails with a visible message instead of leaving the table area blank when stored data is incomplete."
                ]
            }
        ]
    },
    "0.8.1": {
        title: "Release Notes",
        releaseDate: "2026-05-20",
        summary: "Thanks for keeping AES up to date.",
        sections: [
            {
                title: "Fixed",
                items: [
                    "Fixed Aircraft Profitability on the Dashboard so invalid or mismatched fleet storage no longer leaves the tab stuck on loading. Issue #32.",
                    "Hardened Dashboard initialization, Route Management, and Competitor Monitoring against incomplete stored data so tabs fail gracefully instead of staying in a loading state.",
                    "Hardened Flights and Fleet Management storage merging so malformed saved flight records no longer interrupt aircraft profit and HUB summaries.",
                    "Fixed Personnel Management salary adjustment for older settings data that did not include salary preferences, which could leave the control stuck on adjusting."
                ]
            }
        ]
    },
    "0.8.0": {
        title: "Release Notes",
        releaseDate: "2026-05-18",
        summary: "Thanks for keeping AES up to date.",
        sections: [
            {
                title: "Added",
                items: [
                    "Added the Flight Plan Assistant for individual aircraft Flight Plan pages, including template extraction, saved-template deletion, compact 1-6 offset-day controls, assisted 7-plane-7-day scheduling from existing flight numbers, and timing extraction for short or overnight visual plan blocks.",
                    "Added page ownership arbitration so newer AES versions can take priority when multiple AES builds are enabled on the same AirlineSim page."
                ]
            },
            {
                title: "Fixed",
                items: [
                    "Fixed Personnel Management salary adjustment so negative values and immediate apply actions use the current form value reliably.",
                    "Fixed Personnel Management salary updates so AES updates the visible salary inputs first, then submits through the native page controls without getting stuck at adjusting.",
                    "Fixed Personnel Management salary detection so it remains compatible with pages modified by ASX or similar tools that may affect column layout.",
                    "Fixed Inventory Pricing so AES does not inject validation messages into AirlineSim's own error pages when an Inventory request unexpectedly returns an error view.",
                    "Fixed the AES footer version link placement for AirlineSim's updated footer structure, including alignment next to the game version and preventing AES clicks from also opening AirlineSim release notes."
                ]
            }
        ]
    },
    "0.7.8": {
        title: "Release Notes",
        releaseDate: "2026-04-18",
        summary: "Thanks for keeping AES up to date.",
        sections: [
            {
                title: "Added",
                items: [
                    "Release notes now open automatically after an update and can be reopened from the footer version link.",
                    "Grouped inventory tables are now supported, and reference recommendations can be enabled explicitly for routes whose current price has no flight results yet."
                ]
            },
            {
                title: "Changed",
                items: [
                    "The release notes dialog now adapts to dark, classic, and light AirlineSim themes and shows the release date next to the AES version.",
                    "Inventory Pricing now separates executable recommendations from optional reference recommendations, and recommendation prices are shown inline."
                ]
            },
            {
                title: "Fixed",
                items: [
                    "Inventory Pricing settings now persist reliably across pages instead of being overwritten by stale settings snapshots.",
                    "Inventory analysis now reloads automatically after toggling Group by flight, and grouped-mode fallback analysis no longer shows invalid zero prices."
                ]
            }
        ]
    },
    "0.7.7": {
        title: "Release Notes",
        releaseDate: "2026-04-13",
        summary: "Thanks for keeping AES up to date.",
        sections: [
            {
                title: "Changed",
                items: [
                    "Dashboard loading, filtering, and schedule table behavior were refined so each tab restores more cleanly and large datasets feel steadier while data loads.",
                    "The Flights page HUB override controls now sit more naturally within the native aircraft Flights page."
                ]
            },
            {
                title: "Fixed",
                items: [
                    "Dashboard tab initialization, filter normalization, and competitor schedule rendering issues that could leave tabs blank or throw runtime errors were fixed.",
                    "Dashboard sorting, zero-value rendering, and Aircraft Profitability row actions were corrected so formatted numbers sort correctly and undelivered aircraft can still be managed safely.",
                    "Fleet Management filtering and native selection link integration were fixed so all / none / invert works with AES filters and native table refreshes no longer break AES-added columns."
                ]
            }
        ]
    }
}

// Historical entries are kept in the same display format as current release notes.
Object.assign(AES_RELEASE_NOTES, {
    "0.7.6": {
        "title": "Release Notes",
        "releaseDate": "2026-04-12",
        "summary": "Thanks for keeping AES up to date.",
        "sections": [
            {
                "title": "Added",
                "items": [
                    "Added richer Fleet Management extraction for delivery status, ownership, pilot assignment, seat configuration, and schedule state.",
                    "Added automatic aircraft HUB detection from the Flights page, plus HUB override controls and Fleet Management HUB filtering.",
                    "Added new Aircraft Profitability columns for delivery status, ownership, pilot assignment, seat totals, pure cargo status, seat configuration, schedule state, and HUB."
                ]
            },
            {
                "title": "Changed",
                "items": [
                    "Refined the aircraft Flights page tools so the AES controls sit more naturally inside the original page layout and use notifications for status feedback.",
                    "Updated Fleet Management terminology from Equipment to Model, added a HUB column, and aligned new table headers with the native fleet table styling.",
                    "Renamed Aircraft Profitability schedule labels to Active, Locked, Conflict, and Empty, with matching status colors."
                ]
            },
            {
                "title": "Fixed",
                "items": [
                    "Fixed Fleet Management extraction on live pages where aircraft links use relative paths, restoring aircraft ID capture and downstream fleet persistence.",
                    "Fixed Fleet Management and Dashboard handling for undelivered aircraft so they can be stored by registration before an aircraft ID exists and still display the correct Delivered status.",
                    "Fixed HUB synchronization so data extracted on the Flights page is available in Fleet Management and Aircraft Profitability.",
                    "Fixed the Flights page notifications so they auto-dismiss again after a short delay.",
                    "Fixed Fleet and Flights table presentation issues, including undelivered aircraft profit/date alignment, header centering, and missing border artifacts."
                ]
            }
        ]
    },
    "0.7.5": {
        "title": "Release Notes",
        "releaseDate": "2026-04-10",
        "summary": "Thanks for keeping AES up to date.",
        "sections": [
            {
                "title": "Added",
                "items": [
                    "Added Dashboard filters for Competitor Monitoring, including substring matching for text fields.",
                    "Added additional Competitor Monitoring facts and figures extraction for operated flights, seats offered, seat kilometer offered, units offered, and freight kilometer offered.",
                    "Added local release and Chrome Web Store preparation materials, including a packaging script, privacy policy, and store listing draft."
                ]
            },
            {
                "title": "Changed",
                "items": [
                    "Refactored Dashboard tables to share one rendering and control architecture across Route Management, Competitor Monitoring, and Aircraft Profitability.",
                    "Moved Competitor Monitoring row actions into the shared Dashboard action toolbar and aligned Dashboard action button order across Route Management and Aircraft Profitability.",
                    "Improved Dashboard filtering and aggregate behavior so filters, column toggles, and Aircraft Profitability averages stay in sync with the visible table state."
                ]
            },
            {
                "title": "Removed",
                "items": [
                    "Removed an unused extension permission to reduce Chrome Web Store review scope."
                ]
            },
            {
                "title": "Fixed",
                "items": [
                    "Fixed Dashboard column chooser panels so Competitor Monitoring and Aircraft Profitability stay open while multiple columns are toggled.",
                    "Fixed Competitor Monitoring controls so the filter panel also appears when no competitors are currently tracked.",
                    "Improved Dashboard Competitor Monitoring loading by indexing tracked competitors per controlled airline and loading only their schedule data.",
                    "Fixed Fleet Management so updating aircraft data no longer creates a phantom aircraft entry when the default fleet is empty. #29",
                    "Fixed reported Inventory and Dashboard runtime errors caused by missing page elements or unavailable storage references. #4 #5 #6",
                    "Fixed Aircraft Profitability age aggregation so age is averaged in the summary row instead of summed. #9",
                    "Fixed source archive hygiene so development-only repository files are excluded from generated archives.",
                    "Fixed Manifest V3 compliance issues by removing remote stylesheets from extension pages and replacing deprecated ShowPageAction usage.",
                    "Fixed Competitor Monitoring so each controlled airline has its own competitor list instead of sharing one server-wide list.",
                    "Fixed old data cleanup so storage dates in YYYYMMDD format are parsed correctly and recent history is not removed by mistake.",
                    "Fixed settings initialization so existing users receive newly added default settings after an update.",
                    "Fixed airline detection to avoid storing data under an empty airline key when the current page lacks expected airline details.",
                    "Fixed notifications initialization so pages without the expected navbar container no longer fail when creating the notification panel."
                ]
            }
        ]
    },
    "0.7.4": {
        "title": "Release Notes",
        "releaseDate": "2026-03-06",
        "summary": "Thanks for keeping AES up to date.",
        "sections": [
            {
                "title": "Fixed",
                "items": [
                    "Fixed an issue that might cause price boundaries to be inactive when the price is beyond the set maximum or below the set minimum."
                ]
            }
        ]
    },
    "0.7.3": {
        "title": "Release Notes",
        "releaseDate": "2025-11-01",
        "summary": "Thanks for keeping AES up to date.",
        "sections": [
            {
                "title": "Changed",
                "items": [
                    "The formula used to calculate load indices is reworked. #27"
                ]
            },
            {
                "title": "Fixed",
                "items": [
                    "History data comparison on Inventory pages:",
                    "\"Now\" data can now correctly compare to the data from the latest analysis date.",
                    "The latest analysis date can now correctly display its comparison versus the earlier date.",
                    "Percentage changes can now display with the correct sign. #28",
                    "Columns can now match correctly when having \"Show 'now' column\" ticked.",
                    "Internal: Minor spelling mistakes"
                ]
            }
        ]
    },
    "0.7.2": {
        "title": "Release Notes",
        "releaseDate": "2025-08-21",
        "summary": "Thanks for keeping AES up to date.",
        "sections": [
            {
                "title": "Added",
                "items": [
                    "ORS scores are now displayed as numbers. Thanks Baymax2009 for the contribution. #26"
                ]
            },
            {
                "title": "Fixed",
                "items": [
                    "Configuration backup can now be created with the correct extension version."
                ]
            },
            {
                "title": "Removed",
                "items": [
                    "Internal: Obsolete test modules"
                ]
            }
        ]
    },
    "0.7.1": {
        "title": "Release Notes",
        "releaseDate": "2025-06-21",
        "summary": "Thanks for keeping AES up to date.",
        "sections": [
            {
                "title": "Added",
                "items": [
                    "Import/export functionality of options. Thanks malshoff for the contribution. #23"
                ]
            },
            {
                "title": "Changed",
                "items": [
                    "Internal: Flight extraction function splitted from main code. Thanks Baymax2009 for the contribution. #24",
                    "A-B-C stopover flights will no longer be counted into flight frequency of A-C."
                ]
            },
            {
                "title": "Fixed",
                "items": [
                    "Flights with stopover will only be parsed as separate legs. #14",
                    "Stopover flights and \"active in future\" pax flights will no longer be considered as cargo flights.",
                    "Flight info will be correctly extracted on free game worlds. #13"
                ]
            }
        ]
    },
    "0.7.0": {
        "title": "Release Notes",
        "releaseDate": "2025-05-24",
        "summary": "Thanks for keeping AES up to date.",
        "sections": [
            {
                "title": "Fixed",
                "items": [
                    "Open new tabs for route management can now correctly open 6 tabs."
                ]
            },
            {
                "title": "Changed",
                "items": [
                    "Personnel management: All salary adjustments can now be correctly saved with only one refresh."
                ]
            }
        ]
    },
    "0.7.0d": {
        "title": "Release Notes",
        "releaseDate": "2025-05-10",
        "summary": "Thanks for keeping AES up to date.",
        "sections": [
            {
                "title": "Changed",
                "items": [
                    "Empty aircraft categories are now hidden without breaking layout. #8",
                    "Updated the dropdown menu.#7",
                    "Rev for minor versions can now be displayed on the Chrome extension management page. #12"
                ]
            }
        ]
    },
    "0.7.0c": {
        "title": "Release Notes",
        "releaseDate": "2025-05-10",
        "summary": "Thanks for keeping AES up to date.",
        "sections": [
            {
                "title": "Changed",
                "items": [
                    "An interval for page opening has been added for extracting flight data. #3"
                ]
            },
            {
                "title": "Fixed",
                "items": [
                    "Undelivered aircraft now have their age parsed as 0. #10"
                ]
            }
        ]
    },
    "0.7.0b": {
        "title": "Release Notes",
        "releaseDate": "2025-05-05",
        "summary": "Thanks for keeping AES up to date.",
        "sections": [
            {
                "title": "Changed",
                "items": [
                    "Internal: getAirline() function reworked.",
                    "Internal: Data structure of Competitor Monitoring reworked."
                ]
            },
            {
                "title": "Fixed",
                "items": [
                    "Competitor monitoring can now correctly fetch schedules and display the info of schedules on the dashboard. #2",
                    "Internal: Various Misspellings corrected.",
                    "Internal: Airline Info can be correctly stored under fleet management and personnel management page."
                ]
            }
        ]
    },
    "0.7.0a": {
        "title": "Release Notes",
        "releaseDate": "2025-05-04",
        "summary": "Thanks for keeping AES up to date.",
        "sections": [
            {
                "title": "Changed",
                "items": [
                    "Redesigned the data storage structure. Now, airline data is stored based on airline ID, which prevents issues of mixed information from airlines with the same name or code. However, it requires switching to the corresponding airline from the switch tab before using the tool for each airline.",
                    "Internal: Enhanced code reusability."
                ]
            },
            {
                "title": "Fixed",
                "items": [
                    "Personnel salary update date can now be correctly displayed. #97",
                    "Internal: Many misspellings corrected."
                ]
            }
        ]
    },
    "0.6.9": {
        "title": "Release Notes",
        "releaseDate": "2025-05-04",
        "summary": "Thanks for keeping AES up to date.",
        "sections": [
            {
                "title": "Added",
                "items": [
                    "Added a double dash to indicate “no data” in the “Flights”-table in the aircraft’s “Flights” tab #65",
                    "Added the \"Select first 6\" function to the aircraft profitability page on the dashboard."
                ]
            },
            {
                "title": "Changed",
                "items": [
                    "Set the maximum number of concurrently opened tabs to 6 to address the server’s ‘Too Many Requests’ limitation.",
                    "Rearranged the order of the buttons for the aircraft profitability page on the dashboard."
                ]
            },
            {
                "title": "Fixed",
                "items": [
                    "Fixed an issue where an error was thrown when trying to get flight data #65",
                    "Fixed a visual issue with “Flights”-table when viewing aircraft flights #65",
                    "In historical data of inventory, the past dates are now correctly determined. #93",
                    "Conflict with XTH tools on salary adjustment resolved.",
                    "Button text beautification",
                    "Internal: Fixed the definition of three variables in the Route Management function.",
                    "Internal: Two misspellings fixed.",
                    "Internal: Integer parsing function reworked."
                ]
            }
        ]
    },
    "0.6.8": {
        "title": "Release Notes",
        "releaseDate": "2024-06-09",
        "summary": "Thanks for keeping AES up to date.",
        "sections": [
            {
                "title": "Added",
                "items": [
                    "Added AES.getDate() helper function #26",
                    "Format large numbers according to your localisation settings #11",
                    "Improved legibility of status text in dark mode #13",
                    "Added a menu with helpful links related to AES #32",
                    "Added an about screen with some basic info related to AES #33",
                    "Added code validation in places as to prevent future UI changes breaking data",
                    "Added CSS to hide empty aircraft manufacturing categories"
                ]
            },
            {
                "title": "Changed",
                "items": [
                    "Updated the AUTHORS file #21",
                    "Ported some parts from jQuery to vanilla JavaScript",
                    "Changed AES table styling to take up less horizontal space in some cases #14",
                    "Changed the inventory page styling to make it easier to read #25"
                ]
            },
            {
                "title": "Fixed",
                "items": [
                    "Fixed an issue where inventory pages wouldn’t close automatically #17",
                    "Fixed an issue where the route management schedule couldn’t be updated #16",
                    "Fixed an issue where no new data was written from the inventory pages #25"
                ]
            },
            {
                "title": "Removed",
                "items": [
                    "Removed duplicate helper functions #28"
                ]
            }
        ]
    },
    "0.6.7": {
        "title": "Release Notes",
        "releaseDate": "2024-05-05",
        "summary": "Thanks for keeping AES up to date.",
        "sections": [
            {
                "title": "Added",
                "items": [
                    "All currency values are now formatted according to the user’s localisation settings (ie. 3,000 AS$ / 3.000 AS$)",
                    "Added a .editorconfig-file"
                ]
            },
            {
                "title": "Fixed",
                "items": [
                    "Fixed an issue where schedule extraction was shown as \"NaN days ago\" on the dashboard"
                ]
            }
        ]
    },
    "0.6.6": {
        "title": "Release Notes",
        "releaseDate": "2024-05-04",
        "summary": "Thanks for keeping AES up to date.",
        "sections": [
            {
                "title": "Fixed",
                "items": [
                    "Fixed an issue where the wrong UI element was queried for the server date"
                ]
            }
        ]
    },
    "0.6.4": {
        "title": "Release Notes",
        "releaseDate": "2020-07-01",
        "summary": "Thanks for keeping AES up to date.",
        "sections": [
            {
                "title": "Added",
                "items": [
                    "Aircraft Profitability - you can browse your fleet and see its profit",
                    "profit column is also added to Fleet Management page",
                    "each aircraft page has a summary of its profits"
                ]
            }
        ]
    },
    "0.6.2": {
        "title": "Release Notes",
        "releaseDate": "2020-06-24",
        "summary": "Thanks for keeping AES up to date.",
        "sections": [
            {
                "title": "Fixed",
                "items": [
                    "Personnel Management module will no longer get stuck in a loop when trying to set an amount higher/lower than is allowed by AirlineSim backend.",
                    "Inventory Pricing module will not load if incorrect inventory settings are selected and will display error message for wrong settings. Required to load Inventory Pricing module:",
                    "All Flight Numbers tab selected",
                    "Apply settings to airport pair checked",
                    "Apply settings to flight numbers checked",
                    "Apply settings to return airport pair unchecked",
                    "Apply settings to return flight numbers unchecked",
                    "Service classes all checked",
                    "Flight status inflight and finished checked",
                    "Load minimum to 0% and max to 100%Flight status inflight and finished checked",
                    "Group by flight unchecked",
                    "Inventory Pricing module history table would go out of the page bounds if there are many dates, now the table remains within the page with horizontal scroll bar.",
                    "Inventory Pricing module history table now shows the most recent 5 or 10 dates if the option is selected instead of the oldest."
                ]
            }
        ]
    },
    "0.6.1": {
        "title": "Release Notes",
        "releaseDate": "2020-06-22",
        "summary": "Thanks for keeping AES up to date.",
        "sections": [
            {
                "title": "Added",
                "items": [
                    "Competitor Monitoring - allows tracking other airlines"
                ]
            }
        ]
    },
    "0.5.4": {
        "title": "Release Notes",
        "releaseDate": "2020-05-13",
        "summary": "Thanks for keeping AES up to date.",
        "sections": [
            {
                "title": "Fixed",
                "items": [
                    "Personnel Management - clicking apply salary no longer fires any excess employees."
                ]
            }
        ]
    },
    "0.5.3": {
        "title": "Release Notes",
        "releaseDate": "2020-05-12",
        "summary": "Thanks for keeping AES up to date.",
        "sections": [
            {
                "title": "Added",
                "items": [
                    "Personnel Management Module - allows to quickly change salary of your employees."
                ]
            },
            {
                "title": "Changed",
                "items": [
                    "Route Management Dashboard - select first 50 changed to select first 10.",
                    "Route Management Dashboard - open inventory button changes to max 10.",
                    "Route Management Dashboard - added inventory button next to each row to open inventory page.",
                    "General Dashboard - displays info on last personnel salary change date."
                ]
            },
            {
                "title": "Fixed",
                "items": [
                    "Inventory Pricing and Analysis not working with German language (thanks to @derMaster1"
                ]
            }
        ]
    },
    "0.5.2": {
        "title": "Release Notes",
        "releaseDate": "2020-05-09",
        "summary": "Thanks for keeping AES up to date.",
        "sections": [
            {
                "title": "Milestone",
                "items": [
                    "First release."
                ]
            }
        ]
    }
} satisfies Record<string, AESModel.ReleaseNotes>)

class ReleaseNotesDialog {
    #container
    #badge = document.createElement("span")
    #body = document.createElement("div")
    #closeButton
    #confirmButton
    #currentIndex
    #nextButton
    #pageIndicator
    #previousButton
    #sections = document.createElement("div")
    #title = document.createElement("h3")
    #versionLabel = document.createElement("p")
    #versions

    constructor(version: string) {
        this.#versions = Object.keys(AES_RELEASE_NOTES)
            .filter(function(candidate) {
                return AES.compareVersions(candidate, version) <= 0
            })
            .sort(function(a, b) {
                return AES.compareVersions(b, a)
            })
        this.#currentIndex = Math.max(0, this.#versions.indexOf(version))
        this.#closeButton = this.#createCloseButton()
        this.#confirmButton = this.#createConfirmButton()
        this.#previousButton = this.#createPageButton("Previous", "Previous release")
        this.#nextButton = this.#createPageButton("Next", "Next release")
        this.#pageIndicator = document.createElement("span")
        this.#pageIndicator.className = "aes-release-notes-page-indicator"
        this.#container = this.#createContainer()
        document.body.append(this.#container)
        AES.setElementLanguage([this.#container])
        document.body.classList.add("modal-open")
        this.#bindEvents()
        this.#renderPage()
        this.#container.showModal()
    }

    #createContainer() {
        const container = document.createElement("dialog")
        container.id = "aes-release-notes-dialog"
        container.className = "bootstrap modal fade in"
        this.#title.id = "aes-release-notes-title"
        container.setAttribute("aria-labelledby", this.#title.id)
        container.classList.add("aes-release-notes-theme-" + AES.getGameTheme())

        const dialog = document.createElement("div")
        dialog.className = "modal-dialog modal-lg"

        const content = document.createElement("div")
        content.className = "modal-content"

        const header = document.createElement("div")
        header.className = "modal-header aes-release-notes-header"
        const hero = document.createElement("div")
        hero.className = "aes-release-notes-hero"
        const heroBrand = document.createElement("div")
        heroBrand.className = "aes-release-notes-brand"
        const logo = document.createElement("img")
        logo.className = "aes-release-notes-logo"
        logo.src = chrome.runtime.getURL("images/AES-logo-128.png")
        logo.alt = ""
        const titleWrap = document.createElement("div")
        titleWrap.className = "aes-release-notes-title-wrap"
        this.#title.className = "modal-title"
        this.#versionLabel.className = "aes-release-notes-version"
        this.#badge.className = "aes-release-notes-badge"
        const productLabel = document.createElement("p")
        productLabel.className = "aes-release-notes-product"
        productLabel.textContent = "AirlineSim Enhancement Suite"

        titleWrap.append(productLabel, this.#title, this.#versionLabel, this.#badge)
        heroBrand.append(logo, titleWrap)
        hero.append(this.#closeButton, heroBrand)
        header.append(hero)

        this.#body.className = "modal-body aes-release-notes-body"
        this.#sections.className = "aes-release-notes-sections"
        this.#body.append(this.#sections)

        const footer = document.createElement("div")
        footer.className = "modal-footer aes-release-notes-footer"

        const changelogLink = document.createElement("a")
        changelogLink.className = "btn btn-default aes-release-notes-link"
        changelogLink.href = "https://github.com/NEWLY2014/AirlineSim-Enhancement-Suite/blob/main/CHANGELOG.md"
        changelogLink.target = "_blank"
        changelogLink.rel = "noopener noreferrer"
        changelogLink.textContent = AESI18n.t("View full changelog")

        const pagination = document.createElement("div")
        pagination.className = "aes-release-notes-pagination"
        pagination.append(this.#previousButton, this.#pageIndicator, this.#nextButton)

        footer.append(changelogLink, pagination, this.#confirmButton)
        content.append(header, this.#body, footer)
        dialog.append(content)
        container.append(dialog)

        return container
    }

    #createCloseButton() {
        const button = document.createElement("button")
        button.setAttribute("type", "button")
        button.className = "close aes-release-notes-close"
        button.setAttribute("aria-label", AESI18n.t("Close"))
        button.innerHTML = "&times;"
        return button
    }

    #createConfirmButton() {
        const button = document.createElement("button")
        button.type = "button"
        button.className = "btn btn-primary aes-release-notes-confirm"
        button.textContent = AESI18n.t("Got it")
        return button
    }

    #createPageButton(text: string, ariaLabel: string) {
        const button = document.createElement("button")
        button.type = "button"
        button.className = "btn btn-default aes-release-notes-page-button"
        button.textContent = AESI18n.t(text)
        button.setAttribute("aria-label", AESI18n.t(ariaLabel))
        return button
    }

    #renderPage() {
        const version = this.#versions[this.#currentIndex]
        const notes = AES_RELEASE_NOTES[version]
        if (!notes) {
            return
        }

        const isLatestRelease = this.#currentIndex === 0
        this.#badge.textContent = isLatestRelease ? AESI18n.t("Latest release") : AESI18n.t("Release history")
        this.#title.textContent = isLatestRelease
            ? AESI18n.t("What's new in v{0}", {0:version})
            : AESI18n.t("Release notes for v{0}", {0:version})
        this.#versionLabel.textContent = AESI18n.t("Released {0}", {0:notes.releaseDate})
        this.#sections.replaceChildren()

        notes.sections.forEach((section) => {
            const card = document.createElement("section")
            card.className = "aes-release-notes-card"
            card.lang = "en"
            const sectionTitle = document.createElement("h4")
            sectionTitle.className = "aes-release-notes-card-title"
            sectionTitle.textContent = section.title

            const list = document.createElement("ul")
            list.className = "aes-release-notes-list"
            section.items.forEach(function(item) {
                const listItem = document.createElement("li")
                listItem.textContent = item
                list.append(listItem)
            })

            card.append(sectionTitle, list)
            this.#sections.append(card)
        })

        this.#previousButton.disabled = this.#currentIndex >= this.#versions.length - 1
        this.#nextButton.disabled = this.#currentIndex === 0
        this.#pageIndicator.textContent = "v" + version
        this.#pageIndicator.setAttribute("aria-label", AESI18n.t("Showing release notes for version {0}", {0:version}))
        this.#body.scrollTop = 0
    }

    #showPreviousPage() {
        if (this.#currentIndex >= this.#versions.length - 1) {
            return
        }
        this.#currentIndex++
        this.#renderPage()
    }

    #showNextPage() {
        if (this.#currentIndex <= 0) {
            return
        }
        this.#currentIndex--
        this.#renderPage()
    }

    #bindEvents() {
        const dismiss = this.dismiss.bind(this)
        this.#closeButton.addEventListener("click", dismiss)
        this.#confirmButton.addEventListener("click", dismiss)
        this.#container.addEventListener("click", event => { if (event.target === this.#container) dismiss() })
        this.#container.addEventListener("cancel", event => { event.preventDefault(); dismiss() })
        this.#previousButton.addEventListener("click", this.#showPreviousPage.bind(this))
        this.#nextButton.addEventListener("click", this.#showNextPage.bind(this))
        document.addEventListener("keydown", this.#onKeydown)
    }

    #onKeydown = (event: KeyboardEvent) => {
        if (event.key === "Escape") {
            event.preventDefault()
            this.dismiss()
        } else if (event.key === "ArrowLeft") {
            this.#showPreviousPage()
        } else if (event.key === "ArrowRight") {
            this.#showNextPage()
        }
    }

    dismiss() {
        document.removeEventListener("keydown", this.#onKeydown)
        if (this.#container.open) this.#container.close()
        this.#container.remove()
        document.body.classList.remove("modal-open")
    }
}

let releaseNotesShown = false

function maybeShowReleaseNotes() {
    if (window.top !== window.self) {
        return
    }

    const manifest = chrome.runtime.getManifest()
    const version = manifest.version_name || manifest.version
    const notes = AES_RELEASE_NOTES[version]

    if (!notes) {
        return
    }

    chrome.storage.local.get([AES_RELEASE_NOTES_STORAGE_KEY], function(result) {
        if (chrome.runtime.lastError) {
            AES.reportContentScriptError('module:release-notes', new Error(chrome.runtime.lastError.message));
            return
        }
        if (result[AES_RELEASE_NOTES_STORAGE_KEY] === version) {
            releaseNotesShown = true
        } else if (!releaseNotesShown) {
            showReleaseNotesDialog(version)
        }
    })
}

function showReleaseNotesDialog(version: string) {
    if (!AES.isContextActive()) {
        return
    }
    if (document.getElementById("aes-release-notes-dialog")) {
        return
    }

    new ReleaseNotesDialog(version)
    if (!releaseNotesShown) {
        releaseNotesShown = true
        void AESPersistence.set({ [AES_RELEASE_NOTES_STORAGE_KEY]: version }).catch(error => {
            releaseNotesShown = false
            console.error('[AES] Unable to save release notes state', error)
        })
    }
}

function addReleaseNotesFooterLink() {
    if (!AES.isContextActive()) {
        return false
    }

    const manifest = chrome.runtime.getManifest()
    const version = manifest.version_name || manifest.version
    const notes = AES_RELEASE_NOTES[version]
    if (!notes) {
        return false
    }

    const footer = document.querySelector("#footer, nav.as-navbar-bottom")
    if (!footer) {
        return false
    }

    const gameVersionAnchor = findGameVersionAnchor(footer)
    if (!gameVersionAnchor) {
        return false
    }

    let wrapper = document.getElementById("aes-footer-version")
    if (!wrapper) {
        wrapper = createVersionLink(version, gameVersionAnchor.wrapperTag)
        wrapper.id = "aes-footer-version"
    }

    AES.setElementLanguage(wrapper)

    return placeFooterVersionLink(wrapper, gameVersionAnchor)
}

function createVersionLink(version: string, wrapperTag: "div" | "span" = "span") {
    const wrapper = document.createElement(wrapperTag)
    wrapper.className = "as-footer-line-element aes-footer-version-element"

    const link = document.createElement("a")
    link.href = "#"
    link.className = "aes-footer-version-link"
    link.textContent = "AES: v" + version
    link.addEventListener("click", function(event) {
        event.preventDefault()
        event.stopPropagation()
        if (event.stopImmediatePropagation) {
            event.stopImmediatePropagation()
        }
        showReleaseNotesDialog(version)
    })
    wrapper.addEventListener("click", function(event) {
        event.stopPropagation()
    })

    wrapper.append(link)
    return wrapper
}

function findGameVersionAnchor(footer: Element): AESModel.FooterVersionAnchor | null {
    const explicitVersion = footer.querySelector("#version")
    if (explicitVersion) {
        return createElementVersionAnchor(explicitVersion)
    }

    const settings = AES.getFrontendSettings()
    const currentVersion = typeof settings.currentVersionNumber === "string" ? settings.currentVersionNumber : undefined
    const versionCandidates = Array.from(footer.querySelectorAll("[data-version], .version, .as-footer-line-element, span, div"))
        .filter(function(element) {
            return element.id !== "aes-footer-version" && !element.closest("#aes-footer-version")
        })

    const dataVersionCandidate = versionCandidates.find(function(element) {
        const dataVersion = element.getAttribute("data-version")
        return dataVersion && (!currentVersion || dataVersion === currentVersion)
    })
    if (dataVersionCandidate) {
        return createElementVersionAnchor(dataVersionCandidate)
    }

    const ownTextCandidate = versionCandidates.find(function(element) {
        return isGameVersionText(getOwnText(element), currentVersion)
    })
    if (ownTextCandidate) {
        return createElementVersionAnchor(ownTextCandidate)
    }

    const textNodeAnchor = findGameVersionTextNodeAnchor(footer, currentVersion)
    return textNodeAnchor || null
}

function createElementVersionAnchor(element: Element): AESModel.FooterVersionAnchor | null {
    if (!element.parentNode) return null
    return {
        parent: element.parentNode,
        beforeNode: element,
        wrapperTag: element.tagName === "DIV" ? "div" : "span"
    }
}

function findGameVersionTextNodeAnchor(footer: Element, currentVersion?: string): AESModel.FooterVersionAnchor | null {
    const walker = document.createTreeWalker(footer, NodeFilter.SHOW_TEXT, {
        acceptNode: function(node) {
            if (!node.nodeValue || !node.nodeValue.trim()) {
                return NodeFilter.FILTER_REJECT
            }
            if (node.parentElement && node.parentElement.closest("#aes-footer-version")) {
                return NodeFilter.FILTER_REJECT
            }
            return getGameVersionTokenIndex(node.nodeValue, currentVersion) >= 0
                ? NodeFilter.FILTER_ACCEPT
                : NodeFilter.FILTER_REJECT
        }
    })

    const textNode = walker.nextNode()
    if (!(textNode instanceof Text) || !textNode.parentNode) {
        return null
    }

    const tokenIndex = getGameVersionTokenIndex(textNode.nodeValue, currentVersion)
    const versionTextNode = tokenIndex > 0 ? textNode.splitText(tokenIndex) : textNode
    const versionContainer = findClosestGameVersionContainer(versionTextNode.parentElement, currentVersion)
    if (versionContainer) {
        return createElementVersionAnchor(versionContainer)
    }

    if (!versionTextNode.parentNode) return null
    return {
        parent: versionTextNode.parentNode,
        beforeNode: versionTextNode,
        wrapperTag: "span"
    }
}

function getOwnText(element: Element) {
    return Array.from(element.childNodes)
        .filter(function(node) {
            return node.nodeType === Node.TEXT_NODE
        })
        .map(function(node) {
            return node.nodeValue
        })
        .join(" ")
        .trim()
}

function findClosestGameVersionContainer(element: Element | null, currentVersion?: string): Element | null {
    while (element && !element.matches("#footer, nav.as-navbar-bottom")) {
        const dataVersion = element.getAttribute("data-version")
        if (dataVersion && (!currentVersion || dataVersion === currentVersion)) {
            return element
        }
        if (element.id === "version" || element.classList.contains("version")) {
            return element
        }
        if (isGameVersionText(getOwnText(element), currentVersion)) {
            return element
        }
        element = element.parentElement
    }
    return null
}

function isGameVersionText(text: string | null, currentVersion?: string) {
    if (!text) {
        return false
    }

    const normalizedText = text.trim()
    if (currentVersion) {
        return normalizedText === currentVersion || normalizedText === "v" + currentVersion
    }

    return /^v?\d+\.\d+\.\d+$/.test(normalizedText)
}

function getGameVersionTokenIndex(text: string | null, currentVersion?: string): number {
    if (!text) {
        return -1
    }

    if (currentVersion) {
        const versionWithPrefix = "v" + currentVersion
        const prefixedIndex = text.indexOf(versionWithPrefix)
        if (prefixedIndex >= 0) {
            return prefixedIndex
        }
        return text.indexOf(currentVersion)
    }

    const match = text.match(/v?\d+\.\d+\.\d+/)
    return match?.index ?? -1
}

function placeFooterVersionLink(wrapper: HTMLElement, gameVersionAnchor: AESModel.FooterVersionAnchor) {
    if (wrapper.parentNode !== gameVersionAnchor.parent || wrapper.nextSibling !== gameVersionAnchor.beforeNode) {
        gameVersionAnchor.parent.insertBefore(wrapper, gameVersionAnchor.beforeNode)
    }
    return true
}

// Gen-3 mounts the main menu in a portal each time the drawer opens.
const gameDrawerSelector = '[role="dialog"][data-swipe-direction]'

function addDrawerVersionLink(drawer: Element) {
    // AS may wrap its version text in an unread indicator.
    const nativeButton = Array.from(drawer.querySelectorAll<HTMLButtonElement>('button:not(.aes-drawer-version)'))
        .reverse().find(button => /^v\d+\.\d+\.\d+(?:[-+][\w.+-]+)?$/.test(button.textContent.trim()))
    if (!nativeButton) return
    const version = AES.getVersion()
    if (!AES_RELEASE_NOTES[version]) return

    // React can replace just the AS button while retaining its parent.
    const existing = drawer.querySelector<HTMLButtonElement>('.aes-drawer-version')
    if (existing && nativeButton.nextElementSibling === existing) return
    existing?.remove()
    const button = document.createElement('button')
    button.type = 'button'
    button.className = nativeButton.className
    button.classList.add('aes-drawer-version')
    button.textContent = 'AES: v' + version
    button.addEventListener('click', event => {
        event.stopPropagation()
        showReleaseNotesDialog(version)
    })
    AES.setElementLanguage(button)
    nativeButton.after(button)
}

function watchGameDrawerVersion() {
    document.querySelectorAll(gameDrawerSelector).forEach(addDrawerVersionLink)
    const observer = new MutationObserver(records => {
        if (!AES.isContextActive()) {
            observer.disconnect()
            return
        }
        const drawers = new Set<Element>()
        for (const record of records) {
            const parent = record.target instanceof Element ? record.target : record.target.parentElement
            const drawer = parent?.closest(gameDrawerSelector)
            if (drawer) {
                drawers.add(drawer)
                continue
            }
            for (const node of record.addedNodes) {
                if (!(node instanceof Element)) continue
                if (node.matches(gameDrawerSelector)) drawers.add(node)
                else node.querySelectorAll(gameDrawerSelector).forEach(item => drawers.add(item))
            }
        }
        drawers.forEach(addDrawerVersionLink)
    })
    observer.observe(document.body, {childList: true, subtree: true, characterData: true})
}

function watchReleaseNotesFooterLink() {
    if (addReleaseNotesFooterLink() || document.querySelector('#header, html[data-generation="gen3"]') || AES.getGameMenubar()) {
        return
    }

    const observer = new MutationObserver(function() {
        if (addReleaseNotesFooterLink() || document.querySelector('#header, html[data-generation="gen3"]') || AES.getGameMenubar()) {
            observer.disconnect()
        }
    })
    observer.observe(document.body, { childList: true, subtree: true })
}

AES.runContentScript("module:release-notes", function() {
    watchReleaseNotesFooterLink()
    watchGameDrawerVersion()
    maybeShowReleaseNotes()
}, { ready: false });
