"use strict";
(() => {
//MAIN
var settings: Record<string, unknown>;
var compData: AESModel.CompetitorRecord | undefined;
let storedCompetitor: unknown;
var server: string;
var airline: AESModel.Airline;
var date: { date: string; time: string };
let extracting = false;
const scheduleHref = location.href;
let ownerId: string | undefined;
function pageCurrent() {
    return AES.isContextActive() && location.href === scheduleHref &&
        (!ownerId || AES.getCurrentAirline().id === ownerId);
}
// Enterprise tabs share the same pathname; Wicket can add query parameters on either side of tab.
if (new URL(location.href).searchParams.get('tab') !== '3') return;
AES.runContentScript("content_flightSchedule", function() {
    AES.waitForElement(function() {
        const target = document.querySelector('.flight-schedule') || AESRead.emptyScheduleNotice(document);
        return target && AES.hasServerTime();
    }, async function() {
        server = AES.getServerName();
        airline = AES.getAirline();
        date = AES.getServerDate();
        ownerId = AES.getCurrentAirline().id || undefined;
        const result = await AES.readPageData('content_flightSchedule', ['settings']);
        if (pageCurrent()) initializeFlightSchedule(result);
    }, {
        scriptName: "content_flightSchedule",
        errorMessage: "Flight schedule insertion target .flight-schedule was not found"
    });
});

//FUNCTIONS
function initializeFlightSchedule(result: Record<string, unknown>) {
    settings = AES.isRecord(result.settings) ? result.settings : {};
    let label = $('<h3 id="aes-schedule-heading"></h3>').text(AESI18n.t('AES Schedule'));
    let btn = $(AESI18n.html('<button class="btn btn-default" id="aes-extractSchedule-btn"></button>')).text(AESI18n.t('Extract Schedule'));
    let panel = $('<div id="aes-panel-schedule" class="as-panel"></div>').append(btn);
    AES.setElementLanguage([label[0], panel[0]]);
    //Main DIv
    const target = document.querySelector('.flight-schedule') || AESRead.emptyScheduleNotice(document)?.parentElement;
    if (!target) {
        throw new Error(AESI18n.t("Flight schedule insertion target .flight-schedule was not found"));
    }
    $(target).prepend(label, panel);

    //Extract Schedule
    btn.click(function() {
        extractSchedule();
    });

    //Automation
    if (AES.isRecord(settings.schedule) && AES.isEnabledSetting(settings.schedule.autoExtract)) {
        AES.updateSettings(function(currentSettings) {
            const scheduleSettings = AES.isRecord(currentSettings.schedule) ? currentSettings.schedule : {};
            scheduleSettings.autoExtract = 0;
            currentSettings.schedule = scheduleSettings;
        }, function(updatedSettings) {
            settings = updatedSettings;
            btn.click();
        });
    } else {
        // Manual schedule extraction works on public enterprise pages too.
        // Owner-scoped competitor automation can start once a controlled airline is known.
        AES.waitForElement(() => AES.hasCurrentAirlineContext(false), () => checkCompetitorAutomation(btn),
            {scriptName: "content_flightSchedule", timeout: 0});
    }
}

async function checkCompetitorAutomation(btn: JQuery) {
    if (!btn[0].isConnected) return;
    if (!pageCurrent()) return;
    const ownerAirline = AES.getCurrentAirline();
    ownerId = ownerAirline.id || undefined;
    const key = AES.getCompetitorMonitoringKey(server, ownerAirline.id, airline.id);
    const legacyKey = AES.getCompetitorMonitoringKey(server, null, airline.id);
    const compMonitoringData = await AES.readPageData('content_flightSchedule', [key, legacyKey]);
    if (!pageCurrent() || !btn[0].isConnected) return;
    storedCompetitor = AES.cloneData(compMonitoringData[key]);
    compData = AES.getCompetitorPageData(compMonitoringData[key] || compMonitoringData[legacyKey], server, ownerAirline, airline);
    if (AES.isEnabledSetting(compData.autoExtract)) btn.click();
}

async function extractSchedule() {
    if (extracting || !pageCurrent()) return;
    extracting = true;
    // Update UI
    $('#aes-schedule-status').remove();
    let span = $('<span id="aes-schedule-status" class="warning"></span>').text(AESI18n.t('Extracting...'));
    $('#aes-panel-schedule').append(span);
    const button = $('#aes-extractSchedule-btn').prop('disabled', true);
    const fail = (message: string) => {
        span.removeClass().addClass('bad').text(message);
        button.prop('disabled', false);
    };

    // Let the status paint first, then bound each parsing turn by time and row count.
    let scheduleChanged = false;
    const observer = new MutationObserver(changes => {
        if (changes.some(change => {
            const target = change.target instanceof Element ? change.target : change.target.parentElement;
            return !target?.closest('#aes-panel-schedule, #aes-schedule-heading');
        })) scheduleChanged = true;
    });
    const containers = Array.from(document.querySelectorAll('.flight-schedule'));
    const emptyPane = AESRead.emptyScheduleNotice(document)?.parentElement;
    if (emptyPane) containers.push(emptyPane);
    for (const container of containers) {
        observer.observe(container, {subtree:true, childList:true, characterData:true, attributes:true});
    }
    const yieldToPage = async () => {
        await AES.yieldToPage();
        if (!pageCurrent()) throw new Error(AESI18n.t("The page changed."));
        if (scheduleChanged) throw new Error(AESI18n.t("Schedule changed during extraction. Please try again."));
    };
    try {
        await yieldToPage();
        const schedule = await AESRead.parseSchedule(document, message => span.text(message), () => {
            if (scheduleChanged) throw new Error(AESI18n.t("Schedule changed during extraction. Please try again."));
            return AES.isContextActive() && location.href === scheduleHref;
        });
        span.text(AESI18n.t("Saving {0} routes...", {"0": schedule.length.toLocaleString()}));
        await yieldToPage();
        await AESRead.save({type:'AES_SAVE_SCHEDULE',airline,
            snapshot:{date:date.date,updateTime:date.time,schedule}}, pageCurrent);
        if (!pageCurrent()) return;
        const competitor = compData;
        const automatedCompetitorSave = AES.isEnabledSetting(competitor?.autoExtract);
        if (competitor && AES.isEnabledSetting(competitor.autoExtract)) {
            // The overview can migrate this same legacy record while the schedule is being parsed.
            const baseline = storedCompetitor ?? (await AES.readPageData('content_flightSchedule', [competitor.key]))[competitor.key];
            if (!pageCurrent()) return;
            const current = AES.isRecord(baseline) ? baseline : competitor;
            await AES.patchRecord(competitor.key, baseline, {...current, autoExtract:0});
            if (!pageCurrent()) return;
            competitor.autoExtract = 0;
        }
        span.removeClass().addClass('good').text(AESI18n.t('Schedule extracted!'));
        button.remove();
        if (competitor && automatedCompetitorSave) {
            void AES.queuePage('./' + airline.id + '?tab=0', 'navigate', pageCurrent).catch(error => AES.reportContentScriptError('page_queue', error));
        }
    } catch (error) {
        if (pageCurrent()) fail(error instanceof Error ? error.message : String(error));
    } finally {
        observer.disconnect();
        extracting = false;
    }
}

})();
