"use strict";
(() => {
//MAIN
//Global vars
let fleetBaseline: unknown;
let aircraftData: AESModel.FleetPageAircraft[] = [];
let server: string, aircraftFleetKey: string, aircraftFleetStorageData: AESModel.FleetRecord;
let airline: AESModel.Airline, date: ReturnType<typeof AES.getServerDate>, currentFleet: string;
var fltmngFilterActive = false;
let fltmngTableObserver: MutationObserver | null = null;
let extracting = false;
const fleetFilterValues: Record<string, string> = {};
const FLEET_MANAGEMENT_SCRIPT_ENABLED = AES.runContentScript("content_fleetManagement", function() {
    AES.waitForElement(() => $('.as-page-fleet-management h1').first(), function() {
        fltmng_mountExtractionControls();
        AES.waitForElement(fltmng_getFleetManagementReadyTarget, initializeFleetManagement, {
            scriptName: 'content_fleetManagement',
            onTimeout: () => fltmng_extractionFailed(new Error(AESI18n.t('Fleet table not found. Wait for the aircraft list to load, then retry.')))
        });
    }, {
        scriptName: "content_fleetManagement",
        onTimeout: function() {
            if (fltmng_fleetManagementPageOpen()) {
                throw new Error(AESI18n.t("Fleet management insertion target .as-page-fleet-management > h1 was not found"));
            }
        }
    });
});

function initializeFleetManagement() {
    try {
        if (extracting || !AES.isPageOwner()) return;
        if (!fltmng_getFleetManagementReadyTarget()) {
            fltmng_extractionFailed(new Error(AESI18n.t('Fleet table not found. Wait for the aircraft list to load, then retry.')));
            return;
        }
        extracting = true;
        fltmngTableObserver?.disconnect();
        $('#aes-fleet-extract').prop('disabled', true);
        $('#aes-fleet-extract-status').removeClass('bad good').text(AESI18n.t('Updating...'));
        // Re-extraction must read the native column indexes, not AES's inserted cells.
        fltmng_getTable().find('.aes-fleet-extra-header, .aes-fleet-extra-cell').remove();
        aircraftData = [];
        let currentAirline = AES.getCurrentAirline();
        airline = currentAirline && currentAirline.id ? currentAirline : AES.getAirline();
        server = AES.getServerName();
        date = AES.getServerDate()

        fltmng_getData();
        //Async start
        fltmng_getStorageData();
    } catch (error) { fltmng_extractionFailed(error); }
}

function fltmng_mountExtractionControls() {
    if ($('#aes-fleet-management-root').length) return;
    const root=$('<section id="aes-fleet-management-root" class="as-panel" aria-labelledby="aes-fleet-title"></section>').append(fltmng_extractionControls());
    AES.markOwnedElements(root);
    $('.as-page-fleet-management h1').first().after(root);
}

function fltmng_extractionControls() {
    const button=$('<button type="button" id="aes-fleet-extract" class="btn btn-default"></button>').text(AESI18n.t('Extract fleet data'));
    button.on('click', () => AES.tryRun('content_fleetManagement', initializeFleetManagement));
    return $('<div class="aes-fleet-toolbar"></div>').append(
        $('<div class="aes-fleet-heading"></div>').append(
            $('<h3 id="aes-fleet-title"></h3>').text(AESI18n.t('AES Fleet Management')),
            $('<div id="aes-fleet-extract-status" role="status" aria-live="polite"></div>')),
        button);
}

function fltmng_extractionFailed(error: unknown) {
    extracting = false;
    $('#aes-fleet-extract').prop('disabled', false);
    $('#aes-fleet-extract-status').addClass('bad').text(AESI18n.t('Fleet extraction failed. {0}', {0: String(error instanceof Error ? error.message : error)}));
    AES.reportContentScriptError('content_fleetManagement', error);
    fltmng_watchFleetTable();
}

function fltmng_getTable() {
    const tables=$('.as-page-fleet-management table').filter((_,table) => !$(table).closest('#aes-fleet-management-root').length);
    const identified=tables.filter((_,table) => !!$(table).find('input[name="aircraftsContainer"], a[href*="aircraft/"]').length);
    return identified.length ? identified.first() : $('.as-page-fleet-management .col-md-9 .as-panel table').first();
}

if (FLEET_MANAGEMENT_SCRIPT_ENABLED) {
    AES.whenPageOwnershipLost(function() {
        if (fltmngTableObserver) {
            fltmngTableObserver.disconnect();
            fltmngTableObserver = null;
        }
        $('[data-aes-owner="' + chrome.runtime.id + '"][data-aes-version="' + AES.getVersion() + '"]').remove();
        $('.aes-fleet-extra-header, .aes-fleet-extra-cell').remove();
    });
}

function fltmng_fleetManagementPageOpen() {
    let a = $('.as-page-fleet-management');
    if (a.length) {
        return true;
    } else {
        return false;
    }
}

function fltmng_getFleetManagementReadyTarget() {
    return $('.as-page-fleet-management h1').length && fltmng_getTable().find('tbody tr').length;
}

function fltmng_getData() {

    //Aircraft
    let table = fltmng_getTable();
    currentFleet = fltmng_normalizeFleetName(table.parents().filter((_,el) => !!$(el).children('h2').length).first().children('h2').first().text());
    if (!currentFleet) throw new Error(AESI18n.t('Fleet name not found. Reload the fleet page and retry.'));
    $<HTMLTableRowElement>('tbody tr', table).each(function() {
        let aircraftId = fltmng_getAircraftIdFromRow(this);
        let registration = $('td:eq(1) > span:eq(0)', this).text();

        // Empty fleets still contain a placeholder <tr>. Do not turn that
        // message row into an aircraft with an empty registration and no ID.
        if (!fltmng_hasAircraftIdentity({
            aircraftId: aircraftId,
            registration: registration
        })) {
            return;
        }

        let data: AESModel.FleetPageAircraft = {
            registration: registration,
            nickname: fltmng_getNickname($('td:eq(1) > div:eq(0)', this).text()),
            equipment: $('td:eq(2) > a:eq(0)', this).text(),
            age: fltmng_getAge($('td:eq(4) > span:eq(0)', this).text()),
            maintenance: fltmng_getMaintenance($('td:eq(4) > div > span:eq(1)', this).text()),
            aircraftId: aircraftId,
            note: fltmng_getNickname($('td:eq(7) > span > span', this).text()),
            fleet: currentFleet,
            delivered: fltmng_isDelivered(this),
            owned: fltmng_isOwned(this),
            seatY: fltmng_getSeatValue($('td:eq(5) > span:eq(0)', this).text()),
            seatC: fltmng_getSeatValue($('td:eq(5) > span:eq(1)', this).text()),
            seatF: fltmng_getSeatValue($('td:eq(5) > span:eq(2)', this).text()),
            seatConfig: fltmng_getSeatConfig(this),
            totalSeats: fltmng_getTotalSeats(this),
            pureCargo: fltmng_isPureCargo(this),
            pilotAssigned: fltmng_hasPilots(this),
            pilotAssignedLabel: fltmng_hasPilots(this) ? 'Yes' : 'No',
            scheduleState: fltmng_getScheduleState(this),
            scheduleStateLabel: fltmng_getScheduleStateLabel(this),
            date: date.date,
            time: date.time,
            row: this
        }
        aircraftData.push(data);
    });
}

function fltmng_getNickname(value: string) {
    if (value == '...') {
        return ''
    } else {
        return value;
    }
}

function fltmng_normalizeFleetName(value: string | null | undefined) {
    return (value || '').trim();
}

function fltmng_hasAircraftIdentity(aircraft: AESModel.AircraftIdentity | null | undefined) {
    return !!(aircraft && (
        aircraft.aircraftId ||
        String(aircraft.registration || '').trim()
    ));
}

function fltmng_getAge(value: string) {
    if (value.includes('UTC')) {
        return 0;
    } else {
        value = value.replace(/[a-z]/gi, '');
        value = value.replace(',', '.');
        return parseFloat(value);
    }
}

function fltmng_getMaintenance(value: string) {
    value = value.replace(/%/g, '');
    value = value.replace(',', '.');
    return parseFloat(value);
}

function fltmng_getAircraftId(value: string | null | undefined) {
    if (value) {
        let match = String(value).match(/(?:\/app\/fleets\/|\.\.\/)*aircraft\/(\d+)(?:\/|[?#]|$)/);
        if (match) {
            return parseInt(match[1], 10);
        }

        const parts = value.split('/');
        let parsed = parseInt(parts[parts.length - 2], 10);
        if (!isNaN(parsed)) {
            return parsed;
        }
    }
}

function fltmng_getAircraftIdFromRow(row: HTMLTableRowElement) {
    let aircraftId = fltmng_getAircraftId(fltmng_getAircraftPageLink(row));
    if (aircraftId) {
        return aircraftId;
    }

    let hrefs = $(row).find('a[href*="aircraft/"]').map(function() {
        return $(this).attr('href');
    }).get();
    for (let i = 0; i < hrefs.length; i++) {
        aircraftId = fltmng_getAircraftId(hrefs[i]);
        if (aircraftId) {
            return aircraftId;
        }
    }

    let htmlMatch = ($(row).html() || '').match(/(?:\/app\/fleets\/|\.\.\/)*aircraft\/(\d+)(?:\/|[?#]|$)/);
    if (htmlMatch) {
        return parseInt(htmlMatch[1], 10);
    }

    return null;
}

function fltmng_getAircraftPageLink(row: HTMLTableRowElement) {
    return $('a[href*="aircraft/"][title="Flights"]', row).attr('href') ||
        $('a[href*="aircraft/"][title="Flight Planning"]', row).attr('href') ||
        $('a[href*="aircraft/"][href*="/1"]', row).attr('href') ||
        $('a[href*="aircraft/"][href*="/0"]', row).attr('href') ||
        $('a[href*="aircraft/"]', row).first().attr('href');
}

function fltmng_isDelivered(row: HTMLTableRowElement) {
    return $('td:eq(4)', row).text().indexOf('Delivery:') == -1;
}

function fltmng_getSeatValue(value: string) {
    let parsed = parseInt(value, 10);
    return isNaN(parsed) ? 0 : parsed;
}

function fltmng_getSeatConfig(row: HTMLTableRowElement) {
    return [
        fltmng_getSeatValue($('td:eq(5) > span:eq(0)', row).text()),
        fltmng_getSeatValue($('td:eq(5) > span:eq(1)', row).text()),
        fltmng_getSeatValue($('td:eq(5) > span:eq(2)', row).text())
    ].join('/');
}

function fltmng_getTotalSeats(row: HTMLTableRowElement) {
    return fltmng_getSeatValue($('td:eq(5) > span:eq(0)', row).text()) +
        fltmng_getSeatValue($('td:eq(5) > span:eq(1)', row).text()) +
        fltmng_getSeatValue($('td:eq(5) > span:eq(2)', row).text());
}

function fltmng_isPureCargo(row: HTMLTableRowElement) {
    return fltmng_getTotalSeats(row) === 0;
}

function fltmng_hasPilots(row: HTMLTableRowElement) {
    return $('td:eq(5) .subrow', row).text().trim().toLowerCase() == 'yes';
}

function fltmng_isOwned(row: HTMLTableRowElement) {
    let owned = '';
    $('.btn-group-contract .dropdown-menu li div', row).each(function() {
        let text = $(this).text().replace(/\s+/g, ' ').trim();
        if (text.indexOf('Owned:') == 0) {
            owned = $('span:last', this).text().trim();
            return false;
        }
    });
    return owned == 'yes';
}

function fltmng_getScheduleState(row: HTMLTableRowElement) {
    let flightPlanningBtn = $('a[title="Flight Planning"]', row);
    if (!flightPlanningBtn.length) {
        return fltmng_isDelivered(row) ? 'empty' : 'undelivered';
    }
    if (flightPlanningBtn.hasClass('btn-danger')) {
        return 'conflict';
    }
    if (flightPlanningBtn.hasClass('btn-warning')) {
        return 'pending';
    }
    if (flightPlanningBtn.hasClass('btn-success')) {
        return 'active';
    }
    return 'empty';
}

function fltmng_getScheduleStateLabel(row: HTMLTableRowElement) {
    switch (fltmng_getScheduleState(row)) {
        case 'active':
            return 'Active';
        case 'pending':
            return 'Locked';
        case 'conflict':
            return 'Conflict';
        case 'undelivered':
            return 'Undelivered';
        default:
            return 'Empty';
    }
}

function fltmng_getStorageData() {
    let keys: string[] = [];
    aircraftData.forEach(function(value) {
        if (!value.aircraftId) {
            return;
        }
        let key = server + 'aircraftFlights' + value.aircraftId;
        keys.push(key);
    });
    chrome.storage.local.get(keys, function(result) {
        if (!fltmng_storageCallbackSucceeded()) return;
        try {
            for (let aircraftFlightData in result) {
                const summary: unknown = result[aircraftFlightData];
                if (!AES.isRecord(summary) || !AES.isAircraftProfit(summary)) {
                    continue;
                }
                for (let i = 0; i < aircraftData.length; i++) {
                    if (aircraftData[i].aircraftId == summary.aircraftId) {
                        aircraftData[i].profit = {
                            date: summary.date,
                            finishedFlights: summary.finishedFlights,
                            hubDetected: summary.hubDetected,
                            hubEffective: summary.hubEffective,
                            hubOverride: summary.hubOverride,
                            profit: summary.profit,
                            profitFlights: summary.profitFlights,
                            time: summary.time,
                            totalFlights: summary.totalFlights,
                        };
                        aircraftData[i].hubOverride = summary.hubOverride || aircraftData[i].hubOverride || '';
                        aircraftData[i].hubEffective = summary.hubEffective || aircraftData[i].hubEffective || summary.hubDetected || '';
                        aircraftData[i].hubDetected = summary.hubDetected || aircraftData[i].hubDetected || '';
                    }
                }
            }
            //Async
            fltmng_getAircraftStorageFleetData();
        } catch (error) { fltmng_extractionFailed(error); }
    });
}


function fltmng_getAircraftStorageFleetData() {
    aircraftFleetKey = server + airline.id + 'aircraftFleet';
    chrome.storage.local.get([aircraftFleetKey], function(result) {
        if (!fltmng_storageCallbackSucceeded()) return;
        try {
            fltmng_updateAircraftFleetStorageData(AES.readFleetRecord(result[aircraftFleetKey]));

            fltmng_saveData();
        } catch (error) { fltmng_extractionFailed(error); }
    });
}

function fltmng_updateAircraftFleetStorageData(data: AESModel.FleetRecord | null) {
    fleetBaseline = AES.cloneData(data) ?? undefined;
    aircraftFleetStorageData = {
        ...data,
        server: server,
        type: 'aircraftFleet',
        airline: airline,
        fleet: []
    }
    let newfleet: AESModel.FleetAircraft[] = [];
    //Push all new aircrafts
    aircraftData.forEach(function(newvalue) {
        let storedAircraft = fltmng_getStoredAircraft(data, newvalue);
        newfleet.push(Object.assign({}, storedAircraft || {}, {
            age: newvalue.age,
            aircraftId: newvalue.aircraftId || (storedAircraft && storedAircraft.aircraftId ? storedAircraft.aircraftId : null),
            date: newvalue.date,
            delivered: newvalue.delivered,
            equipment: newvalue.equipment,
            fleet: newvalue.fleet,
            hubDetected: newvalue.hubDetected || (storedAircraft && storedAircraft.hubDetected ? storedAircraft.hubDetected : ''),
            hubEffective: storedAircraft && storedAircraft.hubOverride ? storedAircraft.hubOverride : (newvalue.hubEffective || newvalue.hubDetected || (storedAircraft && storedAircraft.hubEffective ? storedAircraft.hubEffective : '')),
            hubOverride: newvalue.hubOverride || (storedAircraft && storedAircraft.hubOverride ? storedAircraft.hubOverride : ''),
            maintenance: newvalue.maintenance,
            nickname: newvalue.nickname,
            note: newvalue.note,
            owned: newvalue.owned,
            pilotAssigned: newvalue.pilotAssigned,
            pilotAssignedLabel: newvalue.pilotAssignedLabel,
            pureCargo: newvalue.pureCargo,
            registration: newvalue.registration,
            scheduleState: newvalue.scheduleState,
            scheduleStateLabel: newvalue.scheduleStateLabel,
            seatC: newvalue.seatC,
            seatConfig: newvalue.seatConfig,
            seatF: newvalue.seatF,
            seatY: newvalue.seatY,
            totalSeats: newvalue.totalSeats,
            time: newvalue.time
        }));
    });

    if (data && Array.isArray(data.fleet)) {
        //Push old aircrafts from other fleets. Aircraft missing from the
        //current fleet page has moved or been removed and should not linger.
        data.fleet.forEach(function(value) {
            // Remove placeholder rows saved by older versions. Real
            // undelivered aircraft have a registration even before an ID is
            // assigned, so they remain intact.
            if (!fltmng_hasAircraftIdentity(value)) {
                return;
            }

            let found = 0;
            newfleet.forEach(function(newValue) {
                if (fltmng_isSameAircraft(value, newValue)) {
                    found = 1;
                }
            });
            if (!found && fltmng_normalizeFleetName(value.fleet) != currentFleet) {
                newfleet.push(value);
            }
        });
    }
    //Attach new fleet
    aircraftFleetStorageData.fleet = newfleet;
}

function fltmng_getStoredAircraft(data: AESModel.FleetRecord | null, aircraftId: AESModel.AircraftIdentity) {
    if (!data || !Array.isArray(data.fleet)) {
        return null;
    }

    for (let i = 0; i < data.fleet.length; i++) {
        if (fltmng_isSameAircraft(data.fleet[i], aircraftId)) {
            return data.fleet[i];
        }
    }

    return null;
}

function fltmng_isSameAircraft(storedAircraft: AESModel.AircraftIdentity | null, aircraft: AESModel.AircraftIdentity | string | number | null) {
    if (!storedAircraft || !aircraft) {
        return false;
    }

    let storedId = storedAircraft.aircraftId || null;
    let aircraftId = typeof aircraft === 'object' ? (aircraft.aircraftId || null) : aircraft;
    if (storedId && aircraftId && String(storedId) === String(aircraftId)) {
        return true;
    }

    let storedRegistration = (storedAircraft.registration || '').trim();
    let aircraftRegistration = typeof aircraft === 'object' ? ((aircraft.registration || '').trim()) : '';
    if (storedRegistration && aircraftRegistration && storedRegistration === aircraftRegistration) {
        return true;
    }

    return false;
}

function fltmng_saveData() {
    //Remove profit
    void AES.patchRecord(aircraftFleetKey, fleetBaseline, aircraftFleetStorageData).then(value => {
        const updated = AES.readFleetRecord(value);
        if (updated) {aircraftFleetStorageData=updated;fleetBaseline=AES.cloneData(updated);}
        extracting = false;
        if (AES.isPageOwner()) fltmng_display();
    }).catch(error => {
        if (!AES.isPageOwner()) return;
        fltmng_displayAircraftProfit();
        fltmng_extractionFailed(error);
    });
}

function fltmng_display() {
    const filtersOpen=$('.aes-fleet-filters').prop('open') === true;
    const helpOpen=$('.aes-fleet-help').prop('open') === true;
    const focusedId=$('#aes-fleet-management-root').find(':focus').attr('id');
    $('#aes-fleet-management-root').remove();
    fltmng_displayAircraftProfit();

    const controls=fltmng_extractionControls();
    controls.find('#aes-fleet-extract-status').append(fltmng_displayNewUpdates());
    const help=$('<details class="aes-fleet-help"></details>').prop('open',helpOpen).append(
        $('<summary></summary>').text(AESI18n.t('Details')),
        $('<p></p>').text(AESI18n.t('Aircraft on this fleet page are saved automatically. Use Extract fleet data to refresh them manually.')));
    if (aircraftData.some(value=>!value.aircraftId)) help.append($('<p></p>').text(AESI18n.t('Undelivered aircraft are stored by registration and will be merged once AirlineSim assigns an aircraft ID.')));
    const metadata=$('<div class="aes-fleet-metadata"></div>').append(
        $('<span class="aes-fleet-saved-count"></span>').text(fltmng_displaySavedAircrafts()),help);
    const filters=fltmng_buildFilterPanel().prop('open',filtersOpen);
    let div = $('<section id="aes-fleet-management-root" class="as-panel" aria-labelledby="aes-fleet-title"></section>').append(controls,metadata,filters);
    AES.markOwnedElements(div);
    let insertionTarget = $('.as-page-fleet-management h1').first();
    if (!insertionTarget.length) {
        throw new Error(AESI18n.t("Fleet management insertion target .as-page-fleet-management > h1 was not found"));
    }
    insertionTarget.after(div);
    if (focusedId) div.find('[id]').filter((_,el)=>el.id===focusedId).trigger('focus');
    fltmng_bindNativeSelectionLinks();
    fltmng_watchFleetTable();
}

function fltmng_displayAircraftProfit() {
    let table = fltmng_getTable();
    if (!table.length) {
        return;
    }

    fltmng_syncTableRows(table);
    $('.aes-fleet-extra-header', table).remove();
    $('.aes-fleet-extra-cell', table).remove();
    table.addClass('aes-fleet-table');
    //Head
    $('thead tr:eq(0) th:eq(2)', table).html(
        ($('thead tr:eq(0) th:eq(2)', table).html() || '').replace('Aircraft model', AESI18n.t('Model'))
    );
    $('thead tr:eq(0) th:eq(2)', table).after(
        $(AESI18n.html('<th rowspan="2" class="aes-fleet-extra-header">HUB</th>'))
    );
    $('thead tr:eq(0)', table).append(
        $(AESI18n.html('<th rowspan="2" class="aes-fleet-extra-header">Profit/Loss</th>')),
        $(AESI18n.html('<th rowspan="2" class="aes-fleet-extra-header">Extract date</th>'))
    );
    //Body
    $<HTMLTableRowElement>('tbody tr', table).each(function() {
        let id = fltmng_getAircraftIdFromRow(this);

        let profit = 0, date: string | undefined, time: string | undefined;
        if (id) {
            aircraftData.forEach(function(value) {
                if (value.aircraftId == id) {
                    if (value.profit) {
                        if (value.profit.profitFlights) {
                            profit = value.profit.profit;
                            date = value.profit.date;
                            time = value.profit.time;
                        }
                    }
                }
            });
        }
        $('td:eq(2)', this).after(
            $('<td class="aes-fleet-extra-cell"></td>').text(fltmng_getAircraftHubDisplay(id))
        );
        if (date) {
            $(this).append(
                $('<td class="aes-fleet-extra-cell"></td>').html(AES.formatCurrency(profit, 'right')),
                $('<td class="aes-fleet-extra-cell"></td>').append(document.createTextNode(AES.formatDateString(date) || ''), $('<br>'), document.createTextNode(time || ''))
            );
        } else {
            $(this).append(
                '<td class="aes-fleet-extra-cell text-center">--</td>',
                '<td class="aes-fleet-extra-cell text-center">--</td>'
            );
        }
    });
    AES.markOwnedElements($('.aes-fleet-extra-header, .aes-fleet-extra-cell', table));
}

function fltmng_syncTableRows(table: JQuery) {
    $<HTMLTableRowElement>('tbody tr', table).each(function() {
        let row = this;
        let aircraftId = fltmng_getAircraftIdFromRow(row);
        let registration = $('td:eq(1) > span:eq(0)', row).text().trim();

        aircraftData.forEach(function(value) {
            if (
                (aircraftId && value.aircraftId && String(value.aircraftId) === String(aircraftId)) ||
                (!aircraftId && registration && value.registration === registration)
            ) {
                value.row = row;
            }
        });
    });
}

function fltmng_watchFleetTable() {
    let panel = document.querySelector('.as-page-fleet-management');
    if (!panel) {
        return;
    }

    if (fltmngTableObserver) {
        fltmngTableObserver.disconnect();
    }

    fltmngTableObserver = new MutationObserver(function(mutations) {
        let shouldRefresh = mutations.some(function(mutation) {
            if ($(mutation.target).closest('#aes-fleet-management-root').length) return false;
            return Array.from(mutation.addedNodes).some(fltmng_isFleetTableNode) ||
                Array.from(mutation.removedNodes).some(fltmng_isFleetTableNode);
        });

        if (!shouldRefresh) {
            return;
        }

        AES.tryRun('content_fleetManagement', initializeFleetManagement);
    });

    fltmngTableObserver.observe(panel, {
        childList: true,
        subtree: true
    });
}

function fltmng_isFleetTableNode(node: Node) {
    if (!(node instanceof Element)) {
        return false;
    }

    let tag = node.tagName;
    return ['TABLE','THEAD','TBODY','TR','TD','TH'].includes(tag) || !!node.querySelector('table');
}

function fltmng_getResolvedHub(aircraft: AESModel.FleetAircraft | AESModel.FleetPageAircraft | null) {
    if (!aircraft) {
        return '';
    }

    if (aircraft.hubOverride) {
        return aircraft.hubOverride;
    }
    if (aircraft.hubEffective) {
        return aircraft.hubEffective;
    }
    if (aircraft.hubDetected) {
        return aircraft.hubDetected;
    }
    if (AES.isAircraftProfit(aircraft.profit)) {
        return aircraft.profit.hubOverride || aircraft.profit.hubEffective || aircraft.profit.hubDetected || '';
    }

    return '';
}

function fltmng_getAircraftHubDisplay(aircraftId: number | null) {
    if (!aircraftId) {
        return '--';
    }

    if (aircraftFleetStorageData && Array.isArray(aircraftFleetStorageData.fleet)) {
        for (let i = 0; i < aircraftFleetStorageData.fleet.length; i++) {
            if (aircraftFleetStorageData.fleet[i].aircraftId == aircraftId) {
                let resolvedHub = fltmng_getResolvedHub(aircraftFleetStorageData.fleet[i]);
                if (resolvedHub) {
                    return resolvedHub;
                }
                break;
            }
        }
    }

    for (let i = 0; i < aircraftData.length; i++) {
        if (aircraftData[i].aircraftId == aircraftId) {
            return fltmng_getResolvedHub(aircraftData[i]) || '--';
        }
    }

    return '--';
}

function fltmng_displaySavedAircrafts() {
    return AESI18n.t('Currently {0} aircrafts stored in memory.', {0:aircraftFleetStorageData.fleet.length});
}

function fltmng_displayNewUpdates() {
    let span = $('<span></span>').text(AESI18n.t("Updated aircraft data for {0} from {1}", {"0": aircraftData.length, "1": currentFleet}));
    return span;
}

function fltmng_buildFilterPanel() {
    let equipmentSelect = fltmng_buildFilterSelect('All models', fltmng_getUniqueAircraftValues('equipment'));
    let hubSelect = fltmng_buildFilterSelect('All HUBs', fltmng_getUniqueAircraftHubValues());
    let seatConfigSelect = fltmng_buildFilterSelect('All seat configs', fltmng_getUniqueAircraftValues('seatConfig'));
    let deliverySelect = fltmng_buildFilterSelect('All delivery states', [
        { value: 'delivered', label: AESI18n.t('Delivered') },
        { value: 'undelivered', label: AESI18n.t('Undelivered') }
    ]);
    let ownershipSelect = fltmng_buildFilterSelect('All ownership', [
        { value: 'owned', label: AESI18n.t('Owned') },
        { value: 'leased', label: AESI18n.t('Leased') }
    ]);
    let scheduleSelect = fltmng_buildFilterSelect('All schedules', [
        { value: 'active', label: AESI18n.t('Active') },
        { value: 'empty', label: AESI18n.t('Empty') },
        { value: 'pending', label: AESI18n.t('Locked') },
        { value: 'conflict', label: AESI18n.t('Conflict') },
        { value: 'undelivered', label: AESI18n.t('Undelivered') }
    ]);
    let resetBtn = $('<button type="button" class="btn btn-default"></button>').text(AESI18n.t('Reset filters'));
    let status = $('<span class="aes-fleet-filter-count" role="status"></span>');
    const selects={equipment:equipmentSelect,hub:hubSelect,seats:seatConfigSelect,delivery:deliverySelect,ownership:ownershipSelect,schedule:scheduleSelect};
    for (const [key,select] of Object.entries(selects)) {
        const value=fleetFilterValues[key] || '';
        select.val(select.find('option').toArray().some(option=>(option as HTMLOptionElement).value===value) ? value : '');
    }

    let form = $('<div class="aes-fleet-filter-grid"></div>').append(
        fltmng_wrapFilterControl('Model', equipmentSelect),
        fltmng_wrapFilterControl('HUB', hubSelect),
        fltmng_wrapFilterControl('Seats (Y/C/F)', seatConfigSelect),
        fltmng_wrapFilterControl('Delivery', deliverySelect),
        fltmng_wrapFilterControl('Ownership', ownershipSelect),
        fltmng_wrapFilterControl('Schedule', scheduleSelect)
    );

    [equipmentSelect, hubSelect, seatConfigSelect, deliverySelect, ownershipSelect, scheduleSelect].forEach(function(select) {
        select.change(applyFilters);
    });
    resetBtn.click(function() {
        equipmentSelect.val('');
        hubSelect.val('');
        seatConfigSelect.val('');
        deliverySelect.val('');
        ownershipSelect.val('');
        scheduleSelect.val('');
        applyFilters();
    });

    applyFilters();
    return $('<details class="aes-fleet-filters"></details>').append(
        $('<summary></summary>').append($('<span></span>').text(AESI18n.t('Filters')),status),
        form,$('<div class="aes-fleet-filter-actions"></div>').append(resetBtn)
    );

    function applyFilters() {
        for (const [key,select] of Object.entries(selects)) fleetFilterValues[key]=String(select.val() || '');
        let visibleCount = 0;
        let selectionStateChanged = false;
        let refreshCheckbox: HTMLInputElement | null = null;
        aircraftData.forEach(function(value) {
            let visible =
                (!equipmentSelect.val() || value.equipment == equipmentSelect.val()) &&
                (!hubSelect.val() || fltmng_getResolvedHub(value) == hubSelect.val()) &&
                (!seatConfigSelect.val() || value.seatConfig == seatConfigSelect.val()) &&
                (!deliverySelect.val() || (deliverySelect.val() == 'delivered' ? value.delivered : !value.delivered)) &&
                (!ownershipSelect.val() || (ownershipSelect.val() == 'owned' ? value.owned : !value.owned)) &&
                (!scheduleSelect.val() || value.scheduleState == scheduleSelect.val());

            $(value.row).toggle(visible);
            if (!visible) {
                let rowCheckbox = $<HTMLInputElement>('input[type="checkbox"][name="aircraftsContainer"]', value.row).get(0);
                if (rowCheckbox && rowCheckbox.checked) {
                    rowCheckbox.checked = false;
                    selectionStateChanged = true;
                    refreshCheckbox = refreshCheckbox || rowCheckbox;
                }
            }
            if (visible) {
                visibleCount++;
            }
        });
        fltmngFilterActive = !!(equipmentSelect.val() || hubSelect.val() || seatConfigSelect.val() || deliverySelect.val() || ownershipSelect.val() || scheduleSelect.val());
        status.text(AESI18n.t("Showing {0} of {1} aircraft{2}", {"0": visibleCount, "1": aircraftData.length, "2": (fltmngFilterActive ? AESI18n.t('. Selection links apply to visible aircraft only.') : '')}));
        if (selectionStateChanged) {
            fltmng_refreshNativeSelectionState(refreshCheckbox);
        }
    }
}

function fltmng_refreshNativeSelectionState(checkbox: Element | null | undefined) {
    let target = checkbox || document.querySelector('.as-page-fleet-management input[type="checkbox"][name="aircraftsContainer"]');
    if (!target) {
        return;
    }

    target.dispatchEvent(new Event('change', {
        bubbles: true
    }));
}

function fltmng_bindNativeSelectionLinks() {
    let selectionLinks = document.querySelectorAll<HTMLAnchorElement>(
        '.as-page-fleet-management a[href*="select~all"], ' +
        '.as-page-fleet-management a[href*="select~none"], ' +
        '.as-page-fleet-management a[href*="select~inverse"]'
    );

    selectionLinks.forEach(function(link) {
        if (link.dataset.aesFleetSelectionBound === '1') {
            return;
        }

        link.dataset.aesFleetSelectionBound = '1';
        link.addEventListener('click', function(event) {
            if (!AES.isPageOwner() || !fltmngFilterActive) {
                return;
            }

            let fleetTable = fltmng_getTable();
            if (!fleetTable.length) {
                return;
            }

            let href = String(link.getAttribute('href') || '');
            let action = '';
            if (href.indexOf('select~all') != -1) {
                action = 'all';
            } else if (href.indexOf('select~none') != -1) {
                action = 'none';
            } else if (href.indexOf('select~inverse') != -1) {
                action = 'invert';
            }

            if (!action) {
                return;
            }

            event.preventDefault();
            event.stopPropagation();
            event.stopImmediatePropagation();

            let visibleCheckboxes = $('tbody tr:visible input[type="checkbox"][name="aircraftsContainer"]', fleetTable);
            let refreshCheckbox = visibleCheckboxes.get(0) || document.querySelector('.as-page-fleet-management input[type="checkbox"][name="aircraftsContainer"]');
            switch (action) {
                case 'all':
                    visibleCheckboxes.prop('checked', true);
                    break;
                case 'none':
                    visibleCheckboxes.prop('checked', false);
                    break;
                case 'invert':
                    visibleCheckboxes.each(function() {
                        $(this).prop('checked', !$(this).prop('checked'));
                    });
                    break;
                default:
                    break;
            }

            fltmng_refreshNativeSelectionState(refreshCheckbox);
        }, true);
    });
}

function fltmng_wrapFilterControl(label: string, control: JQuery) {
    const id='aes-fleet-filter-'+label.toLowerCase().replace(/[^a-z0-9]+/g,'-');
    control.attr('id',id);
    return $('<div class="aes-fleet-filter-field"></div>').append(
        $('<label></label>').attr('for',id).text(AESI18n.t(label)),
        control
    );
}

function fltmng_buildFilterSelect(placeholder: string, values: Array<string | { value: string; label: string }>) {
    let select = $('<select class="form-control"></select>').append(
        $('<option value=""></option>').text(AESI18n.t(placeholder))
    );
    values.forEach(function(value) {
        if (typeof value == 'string') {
            select.append($('<option></option>').val(value).text(value));
        } else {
            select.append($('<option></option>').val(value.value).text(value.label));
        }
    });
    return select;
}

function fltmng_getUniqueAircraftValues(key: 'equipment' | 'seatConfig') {
    let values = aircraftData.map(function(value) {
        return value[key];
    }).filter(function(value) {
        return value !== undefined && value !== null && value !== '';
    });

    values = values.filter(function(value, index) {
        return values.indexOf(value) == index;
    });
    values.sort();
    return values;
}

function fltmng_getUniqueAircraftHubValues() {
    let values = aircraftData.map(function(value) {
        return fltmng_getResolvedHub(value);
    }).filter(function(value) {
        return value !== undefined && value !== null && value !== '';
    });

    values = values.filter(function(value, index) {
        return values.indexOf(value) == index;
    });
    values.sort();
    return values;
}

function fltmng_storageCallbackSucceeded() {
    const error = chrome.runtime.lastError;
    if (!AES.isPageOwner()) return false;
    if (error) {
        fltmng_extractionFailed(new Error(error.message));
        return false;
    }
    return true;
}
})();
