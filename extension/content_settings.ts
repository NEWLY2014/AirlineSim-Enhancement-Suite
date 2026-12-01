"use strict";
(() => {
//MAIN
var settings: Record<string, unknown>;
let settingsArea: JQuery;
let rememberPricingDraft=()=>{};
let pricingClipboard: {cabin: string; mode: 'steps' | 'curve'; minPrice: number; maxPrice: number;
    steps?: AESModel.PricingStep[]; points?: AESModel.PricingPoint[]} | undefined;
let pricingModeDraft:'steps' | 'curve' | undefined;
const pricingDrafts:Partial<Record<AESModel.Cabin,AESModel.PricingRecommendation>>={};
AES.runContentScript("content_settings", function() {
    chrome.storage.local.get(['settings'], function(result) {
        if (chrome.runtime.lastError) {
            AES.reportContentScriptError('content_settings', new Error(chrome.runtime.lastError.message));
            return;
        }
        settings = AES.isRecord(result.settings) ? result.settings : {};
        waitForSettingsPage();
    });
}, { waitForAirlineName: false });

function waitForSettingsPage() {
    AES.waitForElement(() => AES.getPageContainer(), displaySettings, {
        scriptName: "content_settings",
        errorMessage: "Settings insertion target page content container was not found"
    });
}

function bindTabKeys(list: JQuery) {
    list.on('keydown.aesSettings', '[role="tab"]', function(event) {
        if (!['ArrowLeft','ArrowRight','Home','End'].includes(event.key || '')) return;
        const tabs=list.find('[role="tab"]').toArray();
        const index=tabs.indexOf(this);
        const next=event.key==='Home' ? 0 : event.key==='End' ? tabs.length-1 : (index+(event.key==='ArrowRight' ? 1 : -1)+tabs.length)%tabs.length;
        event.preventDefault();tabs.forEach(tab=>tab.setAttribute('tabindex','-1'));tabs[next]?.setAttribute('tabindex','0');tabs[next]?.focus();
    });
}

function displaySettings() {
    const main=$(AES.getPageContainer() || []);
    const nativeTabs=main.find('.nav-tabs').filter((_,el)=>!!el.parentElement?.querySelector(':scope > .tab-content')).first();
    const nativeContent=nativeTabs.parent().children('.tab-content').first();
    const nativeItems=nativeTabs.children('li').toArray();
    const selected=nativeItems.find(item=>item.classList.contains('active'));
    const restore: Array<()=>void>=[];
    const remember=(element:Element,attributes:string[])=>{
        const values=attributes.map(name=>[name,element.getAttribute(name)] as const);
        restore.push(()=>values.forEach(([name,value])=>value===null ? element.removeAttribute(name) : element.setAttribute(name,value)));
    };
    const root=$('<section id="aes-settings-root" class="aes-settings-panel" role="tabpanel" aria-labelledby="aes-settings-tab" hidden></section>');
    const top=$(AESI18n.html('<li id="aes-settings-tab-item"><a id="aes-settings-tab" href="#aes-settings-root" role="tab" aria-controls="aes-settings-root" aria-selected="false" tabindex="-1">AES Settings</a></li>'));
    const tabs=nativeTabs.length ? nativeTabs : $('<ul class="nav nav-tabs"></ul>').appendTo(main[0]);
    remember(tabs[0],['role','aria-label']);tabs.attr({'role':'tablist','aria-label':AESI18n.t('Settings')});
    for(const item of nativeItems){
        remember(item,['class']);
        const link=item.querySelector('a');if(!link)continue;
        remember(link,['role','aria-selected','tabindex','id','aria-controls']);
        link.setAttribute('role','tab');link.setAttribute('aria-selected',String(item===selected));link.setAttribute('tabindex',item===selected ? '0' : '-1');
    }
    if(nativeContent.length) {
        remember(nativeContent[0],['hidden','class','id','role','aria-labelledby']);
        nativeContent.addClass('aes-settings-native-panel');
        const nativeLink=selected?.querySelector('a');
        if(nativeLink){
            nativeLink.id ||= 'aes-native-settings-tab';
            nativeContent.attr({id:nativeContent.attr('id') || 'aes-native-settings-panel',role:'tabpanel','aria-labelledby':nativeLink.id});
            nativeLink.setAttribute('aria-controls',nativeContent.attr('id')!);
        }
    }
    root.attr('lang', AESI18n.locale());
    tabs.append(top);tabs.after(root);
    // Different lang attributes can select different font metrics. Keep the native tab row stable.
    const nativeAnchors = nativeItems.flatMap(item => Array.from(item.querySelectorAll('a')));
    const alignTabHeight = () => {
        const height = Math.max(0,...nativeAnchors.map(link => link.getBoundingClientRect().height));
        if (height) top.find('a').css({'min-height':height+'px','box-sizing':'border-box'});
    };
    alignTabHeight();
    const tabSizeObserver = typeof ResizeObserver === 'function' ? new ResizeObserver(alignTabHeight) : undefined;
    nativeAnchors.forEach(link => tabSizeObserver?.observe(link));
    const activate=(showAES:boolean)=>{
        root.prop('hidden',!showAES);
        if(nativeContent.length) nativeContent.prop('hidden',showAES);
        nativeItems.forEach(item=>{
            const active=!showAES && item===selected;item.classList.toggle('active',active);
            $(item).children('a').attr({'aria-selected':String(active),tabindex:active ? '0' : '-1'});
        });
        top.toggleClass('active',showAES).find('a').attr({'aria-selected':String(showAES),tabindex:showAES ? '0' : '-1'});
    };
    top.find('a').on('click',event=>{event.preventDefault();activate(true);});
    // The loaded native tab can be restored locally without discarding its form draft.
    // Other native links retain their original server navigation and modifier-click behavior.
    if(selected) $(selected).children('a').on('click.aesSettings',event=>{
        if(!root.prop('hidden') && !event.ctrlKey && !event.metaKey && !event.shiftKey && !event.altKey){event.preventDefault();activate(false);}
    });
    tabs.on('keydown.aesSettings','[role="tab"]',function(event){if(event.key===' '){event.preventDefault();this.click();}});
    bindTabKeys(tabs);
    const toolbar=$('<div class="aes-settings-toolbar"></div>');
    const groups=$(AESI18n.html('<div class="aes-settings-groups" role="tablist" aria-label="AES settings sections"></div>'));
    const backup=$(AESI18n.html('<button type="button" class="btn btn-default">Backup &amp; Restore</button>'));
    const feedback=$('<span role="status" class="aes-settings-feedback"></span>');
    backup.on('click',()=>chrome.runtime.sendMessage({type:'AES_OPEN_OPTIONS'},response=>{
        if(chrome.runtime.lastError || !response?.ok) feedback.text(AESI18n.t('Unable to open Backup & Restore. Open AES extension options from Chrome.'));
    }));
    toolbar.append(groups,backup);root.append(toolbar,feedback);
    const panels: JQuery[]=[],buttons: JQuery[]=[];
    const names=['General Settings','Inventory Pricing','Flight Info'];
    names.forEach((name,index)=>{
        const button=$('<button type="button" role="tab" class="aes-settings-group-tab"></button>').attr({id:'aes-settings-group-'+index,'aria-controls':'aes-settings-section-'+index}).text(AESI18n.t(name));
        const panel=$('<div role="tabpanel"></div>').attr({id:'aes-settings-section-'+index,'aria-labelledby':'aes-settings-group-'+index});
        groups.append(button);root.append(panel);panels.push(panel);buttons.push(button);
        settingsArea=panel;
        if(name==='General Settings') {
            panel.append($('<h3></h3>').text(AESI18n.t('General Settings')), $('<div class="as-panel"></div>').append(AESI18n.selector()));
        } else if(name==='Inventory Pricing') displayInvPricingSettings();else displayFlightInfoSettings();
        button.on('click',()=>{
            showGroup(index);
            AES.updateSettings(current=>{current.settingsSection=name;},updated=>{settings=updated;});
        });
    });
    function showGroup(index:number){
        panels.forEach((panel,i)=>panel.prop('hidden',i!==index));
        buttons.forEach((button,i)=>button.attr({'aria-selected':String(i===index),tabindex:i===index ? '0' : '-1'}).toggleClass('active',i===index));
    }
    bindTabKeys(groups);
    showGroup(Math.max(0,names.indexOf(String(settings.settingsSection || ''))));
    activate(!nativeTabs.length);
    AES.setElementLanguage([root[0],top[0]]);
    const observer = new MutationObserver(() => {
        if (root[0].isConnected && top[0].isConnected && (!nativeContent.length || nativeContent[0].isConnected)) return;
        observer.disconnect();
        if (!AES.isContextActive()) return;
        rememberPricingDraft();
        rememberPricingDraft = () => {};
        tabSizeObserver?.disconnect();
        tabs.off('.aesSettings');$(nativeItems).find('a').off('.aesSettings');
        root.remove();top.remove();restore.forEach(action=>action());
        if(!nativeTabs.length) tabs.remove();
        waitForSettingsPage();
    });
    observer.observe(document.documentElement, { childList: true, subtree: true });
}
//FLight Info
function displayFlightInfoSettings() {
    let input = $<HTMLInputElement>('<input type="checkbox">');
    if (AES.isEnabledSetting(getSettingsSection(settings, "flightInfo").autoClose)) {
        input.prop('checked', true);
    }
    $(input).click(function() {
        let autoClose = this.checked ? 1 : 0;
        AES.updateSettings(function(currentSettings) {
            getSettingsSection(currentSettings, "flightInfo").autoClose = autoClose;
        }, function(updatedSettings) {
            settings = updatedSettings;
        });
    });
    let span = $('<span></span>').text(AESI18n.t('Automatically close flight information page after extracting financial information.'));
    let label = $('<label></label>').append(input, span);
    let checkboxDiv = $('<div class="checkbox"></div>').append(label);
    let panelDiv = $('<div class="as-panel"></div>').append(checkboxDiv);
    let h3 = $(AESI18n.html('<h3>Flight Information</h3>'));
    let mainDiv = settingsArea;
    mainDiv.empty();
    mainDiv.append(h3, panelDiv);
}
//Pricing
function displayInvPricingSettings() {
    let mainDiv = settingsArea;
    mainDiv.empty();
    mainDiv.append(
        AESI18n.html(`
    <h3>Inventory Pricing</h3>
    <div class="as-panel aes-pricing-automation">
      <div class="checkbox">
        <label>
          <input id="aes-input-inventory-automateSnapshotSave" type="checkbox">
          Automatically save analysis data when opening inventory page.
        </label>
        <br>
        <label>
          <input id="aes-input-automateInvPricing" type="checkbox">
          Automatically update price if there is any recommendation.
        </label>
        <br>
        <label>
          <input id="aes-input-inventory-automateCloseTab" type="checkbox">
          Automatically close inventory page if price or analysis is saved today (use when mass updating pricing/saving analysis)
        </label>
        <br>
        <label>
          <input id="aes-input-inventory-showReferenceRecommendation" type="checkbox">
          Show reference recommendation when current price has no flight results yet.
        </label>
      </div>
    </div>
    <div class="aes-pricing-global as-panel">
      <div class="form-group" id="aes-pricing-mode-field">
        <label for="aes-pricing-mode">Pricing mode</label>
        <select id="aes-pricing-mode" class="form-control"><option value="steps">Step rules</option><option value="curve">Control-point pricing</option></select>
        <p class="aes-pricing-hint">Pricing mode applies to all compartments.</p>
      </div>
    </div>
    <div class="aes-pricing-controls">
      <div class="form-group">
        <label class="control-label" for="aes-select-invPricing-cmp">
          <span>Compartment Recommendation Settings</span>
        </label>
        <select class="form-control" id="aes-select-invPricing-cmp">
          <option value="Y" selected="selected">Economy</option>
          <option value="C">Business</option>
          <option value="F">First</option>
          <option value="Cargo">Freight</option>
        </select>
      </div>

    </div>
    <div id="aes-div-recSettings">
    </div>

    `)
    );

    pricingModeDraft ??= AESPricingCurve.mode(getSettingsSection(settings,'invPricing'));
    $('#aes-pricing-mode').val(pricingModeDraft);
    invPricingAutoPricingHandle();
    invPricingRecStepHandle();
    $("#aes-select-invPricing-cmp").change(function() {
        invPricingRecStepHandle();
    });
}
//Pricing sub functions
function invPricingAutoPricingHandle() {
    //Set autoprice toggle
    if (AES.isEnabledSetting(getSettingsSection(settings, "invPricing").autoAnalysisSave)) {
        $("#aes-input-inventory-automateSnapshotSave").prop("checked", true);
    }
    if (AES.isEnabledSetting(getSettingsSection(settings, "invPricing").autoPriceUpdate)) {
        $("#aes-input-automateInvPricing").prop("checked", true);
    }
    if (AES.isEnabledSetting(getSettingsSection(settings, "invPricing").autoClose)) {
        $("#aes-input-inventory-automateCloseTab").prop("checked", true);
    }
    if (AES.isEnabledSetting(getSettingsSection(settings, "invPricing").showReferenceRecommendation)) {
        $("#aes-input-inventory-showReferenceRecommendation").prop("checked", true);
    }
    //Add click event to auto price
    $<HTMLInputElement>("#aes-input-inventory-automateSnapshotSave").click(function() {
        let autoAnalysisSave = this.checked ? 1 : 0;
        AES.updateSettings(function(currentSettings) {
            getSettingsSection(currentSettings, "invPricing").autoAnalysisSave = autoAnalysisSave;
        }, function(updatedSettings) {
            settings = updatedSettings;
        });
    });
    $<HTMLInputElement>("#aes-input-automateInvPricing").click(function() {
        let autoPriceUpdate = this.checked ? 1 : 0;
        AES.updateSettings(function(currentSettings) {
            getSettingsSection(currentSettings, "invPricing").autoPriceUpdate = autoPriceUpdate;
        }, function(updatedSettings) {
            settings = updatedSettings;
        });
    });
    $<HTMLInputElement>("#aes-input-inventory-automateCloseTab").click(function() {
        let autoClose = this.checked ? 1 : 0;
        AES.updateSettings(function(currentSettings) {
            getSettingsSection(currentSettings, "invPricing").autoClose = autoClose;
        }, function(updatedSettings) {
            settings = updatedSettings;
        });
    });
    $<HTMLInputElement>("#aes-input-inventory-showReferenceRecommendation").click(function() {
        let showReferenceRecommendation = this.checked ? 1 : 0;
        AES.updateSettings(function(currentSettings) {
            getSettingsSection(currentSettings, "invPricing").showReferenceRecommendation = showReferenceRecommendation;
        }, function(updatedSettings) {
            settings = updatedSettings;
        });
    });


}

function invPricingRecStepHandle() {
    rememberPricingDraft();
    const selectedCabin = $("#aes-select-invPricing-cmp").val();
    if (selectedCabin !== "Y" && selectedCabin !== "C" && selectedCabin !== "F" && selectedCabin !== "Cargo") return;
    const cmp = selectedCabin;
    $('#aes-div-recSettings').empty();
    let divRow = $('<div class="aes-pricing-workspace as-panel"></div>');
    let divLeft = $('<div class="aes-pricing-rules"></div>');
    let divRight = $('<div class="aes-pricing-preview"></div>');
    const footer=$('<div class="aes-pricing-footer as-panel"></div>');
    let tableDiv = $('<div class="as-table-well"></div>')
    let table = $('<table id="aes-table-invPricing" class="table table-bordered table-striped table-hover"></table>');
    //Table head
    let thead = $('<thead></thead>');
    let headRow = $('<tr></tr>');
    headRow.append(AESI18n.html('<th>Name</th><th>From (Load %)</th><th>To (Load %)</th><th>Change (pp)</th><th></th>'));
    thead.append(headRow);
    //table body
    let tbody = $('<tbody></tbody>');
    getSettingsRecommendation(cmp).steps.forEach(function(value) {
        let row = $('<tr></tr>');
        row.append($('<td></td>').append($('<input type="text" class="form-control">').val(value.name)));
        for (const number of [value.min, value.max, value.step]) {
            row.append($('<td></td>').append($('<div class="input-group"></div>').append(
                $('<input type="text" class="form-control number" style="min-width: 50px;">').val(number),
                $('<span class="input-group-addon">%</span>')
            )));
        }
        row.append(AESI18n.html('<td><button type="button" class="btn btn-default aes-a-invPricing-delete-row" aria-label="Delete row"><span aria-hidden="true">×</span></button></td>'));
        tbody.append(row);
    });
    //Table foot
    let tfoot = $('<tfoot></tfoot>');
    let footRow = $('<tr></tr>');
    footRow.append(AESI18n.html('<td colspan="8"><span>  </span><button id="aes-button-invPricing-add-row" class="btn btn-default">Add Row</button></td>'));
    tfoot.append(footRow);

    table.append(thead, tbody, tfoot);
    tableDiv.append(table);
    const original=getSettingsRecommendation(cmp);
    const mode=$('#aes-pricing-mode');
    const curve=$('<div class="aes-curve-editor"></div>');
    const curvePreview=$('<div></div>'),stepPreview=$('<div class="aes-step-preview"></div>');
    const previewTitle=$('<h4></h4>').text(AESI18n.t('Pricing curve preview'));
    const units=$('<p class="aes-pricing-hint"></p>').text(AESI18n.t('Change (default-price percentage points)'));
    const stepStatus=$('<p class="warning" role="status"></p>');
    const explanation=$('<p class="aes-pricing-hint"></p>');
    const stepChart=AESPricingPreview.mount(stepPreview);
    stepPreview.append(stepStatus);
    const editor=AESCurveEditor.mount(curve,original.points,curvePreview);
    const rulesTitle=$('<h4></h4>');
    function updateSteps() {
        const steps=readDraft().steps;
        stepStatus.text(stepChart.steps(steps) ? '' : AESI18n.t('Complete consecutive integer ranges from 0 to 100 to preview step rules.'));
    }
    const showMode=()=>{
        const isCurve=mode.val()==='curve';
        paste.prop('disabled',!pricingClipboard || pricingClipboard.mode!==mode.val());
        tableDiv.prop('hidden',isCurve);curve.prop('hidden',!isCurve);
        curvePreview.prop('hidden',!isCurve);stepPreview.prop('hidden',isCurve);
        rulesTitle.text(AESI18n.t(isCurve ? 'Control-point pricing' : 'Step rules'));
        explanation.text(AESI18n.t(isCurve ? 'Adjustments use the default price. Only the final ticket price is rounded.' : 'Step rules use rounded load percentages. The first matching rule applies at shared boundaries.'));
        if(!isCurve)updateSteps();
    };
    mode.off('change.aesPricing').on('change.aesPricing',()=>{pricingModeDraft=mode.val()==='curve'?'curve':'steps';showMode();});
    divLeft.append(rulesTitle,tableDiv,curve);
    divRight.append(previewTitle,units,stepPreview,curvePreview,explanation);
    divRow.append(divLeft,divRight);
    const copy=$('<button type="button" id="aes-pricing-copy" class="btn btn-default"></button>').text(AESI18n.t('Copy configuration'));
    const paste=$('<button type="button" id="aes-pricing-paste" class="btn btn-default"></button>').text(AESI18n.t('Paste configuration')).prop('disabled',!pricingClipboard || pricingClipboard.mode!==mode.val());
    const transferStatus=$('<span id="aes-pricing-copy-status" role="status"></span>');
    const copiedText=()=>pricingClipboard ? AESI18n.t('Copied {0} configuration.',{'0':pricingClipboard.cabin}) : '';
    transferStatus.text(copiedText());
    copy.on('click',()=>{
        const draft=readDraft();
        const selectedMode=mode.val()==='curve'?'curve':'steps';
        pricingClipboard={cabin:$('#aes-select-invPricing-cmp option:selected').text(),mode:selectedMode,
            minPrice:draft.minPrice,maxPrice:draft.maxPrice,
            ...(selectedMode==='curve' ? {points:draft.points?.map(point=>({...point}))} : {steps:draft.steps.map(step=>({...step}))})};
        paste.prop('disabled',false);transferStatus.text(copiedText());
    });
    paste.on('click',()=>{
        if(!pricingClipboard || pricingClipboard.mode!==mode.val())return;
        const draft=readDraft();
        draft.minPrice=pricingClipboard.minPrice;draft.maxPrice=pricingClipboard.maxPrice;
        if(pricingClipboard.mode==='curve')draft.points=pricingClipboard.points?.map(point=>({...point}));
        else draft.steps=pricingClipboard.steps!.map(step=>({...step}));
        pricingDrafts[cmp]=draft;
        // Do not let rebuilding capture and overwrite the target's old form.
        rememberPricingDraft=()=>{};
        invPricingRecStepHandle();
        $('#aes-pricing-copy-status').text(AESI18n.t('Configuration pasted. Click Save to apply.'));
        $('#aes-pricing-paste').trigger('focus');
    });
    $('#aes-div-recSettings').append($('<div class="aes-pricing-copy-controls"></div>').append(copy,paste,transferStatus),divRow,footer);

    $("#aes-table-invPricing").on("click", ".aes-a-invPricing-delete-row", function() {
        $(this).closest("tr").remove();updateSteps();
    });

    $("#aes-button-invPricing-add-row").click(function() {
        let row = $('<tr></tr>');
        row.append('<td><input type="text" class="form-control"></td>');
        row.append('<td><div class="input-group"><input type="text" class="form-control number" style="min-width: 50px;"><span class="input-group-addon">%</span></div></td>');
        row.append('<td><div class="input-group"><input type="text" class="form-control number" style="min-width: 50px;"><span class="input-group-addon">%</span></div></td>');
        row.append('<td><div class="input-group"><input type="text" class="form-control number" style="min-width: 50px;"><span class="input-group-addon">%</span></div></td>');
        row.append(AESI18n.html('<td><button type="button" class="btn btn-default aes-a-invPricing-delete-row" aria-label="Delete row"><span aria-hidden="true">×</span></button></td>'));
        $('#aes-table-invPricing tbody').append(row);labelStepInputs();updateSteps();
    });

    const bounds=$('<fieldset id="aes-fieldset-invPricing"></fieldset>');
    bounds.append($('<legend></legend>').text(AESI18n.t('Min Max Price')));
    const fields=$('<div class="aes-price-bounds"></div>');
    for(const [key,title,value] of [
        ['min','Minimum Price (% compared to default price)',original.minPrice],
        ['max','Maximum Price (% compared to default price)',original.maxPrice]
    ] as const) {
        const id='aes-input-invPricing-'+key+'-price';
        const label=$('<label></label>').attr('for',id).text(AESI18n.t(title));
        const input=$('<input type="number" min="0" max="200" step="1" class="form-control number">').attr('id',id).val(value);
        fields.append($('<div class="form-group"></div>').append(label,$('<div class="input-group"></div>').append(input,$('<span class="input-group-addon">%</span>'))));
    }
    bounds.append(fields);footer.append(bounds);
    const actions=$('<div class="aes-pricing-actions as-panel"></div>').append($('<button type="button" id="aes-btn-invPricing-save" class="btn btn-primary" aria-describedby="aes-pricing-save-scope"></button>').text(AESI18n.t('Save pricing settings')));
    const scope=$('<p id="aes-pricing-save-scope" class="aes-pricing-hint"></p>').text(AESI18n.t('Saves the pricing mode and the rules and price limits for the selected cabin.'));
    const saveStatus=$('<div class="aes-pricing-save-status" role="status"></div>');
    actions.append($('<div></div>').append(scope,saveStatus));$('#aes-div-recSettings').append(actions);
    function readDraft() {
        let newSteps: AESModel.PricingStep[] = [];
        let newCmpSettings: AESModel.PricingRecommendation = {
            mode: mode.val() === 'curve' ? 'curve' : 'steps',
            points: editor.raw(),
            maxPrice: Number(String(fields.find('input[id="aes-input-invPricing-max-price"]').val() ?? "").trim() || NaN),
            minPrice: Number(String(fields.find('input[id="aes-input-invPricing-min-price"]').val() ?? "").trim() || NaN),
            steps: newSteps
        }
        table.find("tbody tr").each(function() {
            newSteps.push({
                max: Number(String($(this).find("input:eq(2)").val() ?? "").trim() || NaN),
                min: Number(String($(this).find("input:eq(1)").val() ?? "").trim() || NaN),
                name: String($(this).find("input:eq(0)").val() ?? ""),
                step: Number(String($(this).find("input:eq(3)").val() ?? "").trim() || NaN),
            });
        });

        //Sort Steps:
        newSteps.sort(function(a, b) {
            return a.min - b.min;
        });

        return newCmpSettings;
    }
    rememberPricingDraft=()=>{pricingDrafts[cmp]=readDraft();};
    function labelStepInputs() {
        table.find('tbody tr').each(function(){
            $(this).find('input').each(function(i){$(this).attr('aria-label',AESI18n.t(['Name','From (Load %)','To (Load %)','Change (default-price percentage points)'][i]));});
        });
    }
    labelStepInputs();
    table.on('input change','input',updateSteps);
    showMode();
    //Click save button
    $("#aes-btn-invPricing-save").click(function() {
        //Feedback
        $("#aes-span-invPricing").remove();
        let span = $(AESI18n.html('<span id="aes-span-invPricing" class="warning">Updating...</span>'));
        saveStatus.append(span);

        const newCmpSettings=readDraft();
        if(newCmpSettings.mode==='curve')newCmpSettings.steps=original.steps;
        newCmpSettings.points=editor.read() || (newCmpSettings.mode==='steps' ? original.points : undefined);
        //Validate Steps
        if (newCmpSettings.mode === 'curve' && !newCmpSettings.points) {
            span.removeClass().addClass('bad').text(AESI18n.t('Use distinct loads from 0 to 100, with both endpoints and finite adjustments.'));
            return;
        }
        if (validInvPriSteps(newCmpSettings)) {
            const selectedMode=newCmpSettings.mode!;
            delete newCmpSettings.mode;
            AES.updateSettings(function(currentSettings) {
                const inventory=getSettingsSection(currentSettings, 'invPricing');
                inventory.mode=selectedMode;
                const recommendations=getSettingsSection(inventory, 'recommendation');
                recommendations[cmp]=newCmpSettings;
                for(const cabin of ['Y','C','F','Cargo']) {
                    const rec=getSettingsSection(recommendations,cabin);
                    delete rec.mode;
                    if(selectedMode==='curve' && rec.points===undefined)rec.points=AESPricingCurve.defaults();
                }
            }, function(updatedSettings) {
                settings = updatedSettings;
                $("#aes-span-invPricing").removeClass().addClass("good").text(AESI18n.t("Inventory pricing settings for {0} saved!", {"0": cmp}))
            });
        }
    });
}

function validInvPriSteps(newCmpSettings: AESModel.PricingRecommendation) {
    let steps = newCmpSettings.steps;
    //Check min max price
    if (!Number.isInteger(newCmpSettings.minPrice)) {
        $("#aes-span-invPricing").removeClass().addClass("bad").text(AESI18n.t('Save Failed! Min Price is not an integer!'));
        return 0;
    } else {
        if (!(newCmpSettings.minPrice >= 0 && newCmpSettings.minPrice <= 200)) {
            $("#aes-span-invPricing").removeClass().addClass("bad").text(AESI18n.t('Save Failed! Min Price must be between 0% and 200%!'));
            return 0;
        }
    }
    if (!Number.isInteger(newCmpSettings.maxPrice)) {
        $("#aes-span-invPricing").removeClass().addClass("bad").text(AESI18n.t('Save Failed! Max Price is not an integer!'));
        return 0;
    } else {
        if (!(newCmpSettings.maxPrice >= 0 && newCmpSettings.maxPrice <= 200)) {
            $("#aes-span-invPricing").removeClass().addClass("bad").text(AESI18n.t('Save Failed! Max Price must be between 0% and 200%!'));
            return 0;
        }
    }
    if (newCmpSettings.minPrice >= newCmpSettings.maxPrice) {
        $("#aes-span-invPricing").removeClass().addClass("bad").text(AESI18n.t('Save Failed! Min Price must be lower than Max Price!'));
        return 0;
    }

    if (newCmpSettings.mode === 'curve') return AESPricingCurve.points(newCmpSettings.points) ? 1 : 0;
    //Check steps
    for (let i = 0; i < steps.length; i++) {
        //Check if integer
        if (!Number.isInteger(steps[i].min)) {
            $("#aes-span-invPricing").removeClass().addClass("bad").text(AESI18n.t("Save Failed! For row with name \"{0}\" From value is not an integer!", {"0": steps[i].name}));
            return 0;
        }
        if (!Number.isInteger(steps[i].max)) {
            $("#aes-span-invPricing").removeClass().addClass("bad").text(AESI18n.t("Save Failed! For row with name \"{0}\" To value is not an integer!", {"0": steps[i].name}));
            return 0;
        }
        if (!Number.isInteger(steps[i].step)) {
            $("#aes-span-invPricing").removeClass().addClass("bad").text(AESI18n.t("Save Failed! For row with name \"{0}\" Price Change value is not an integer!", {"0": steps[i].name}));
            return 0;
        }
        //Check if min and max correct
        if (steps[i].min >= steps[i].max) {
            $("#aes-span-invPricing").removeClass().addClass("bad").text(AESI18n.t("Save Failed! For row with name \"{0}\" From value can not be equal or larger than To!", {"0": steps[i].name}));
            return 0;
        }

        //Check if min same as previous max
        if (i) {
            //not first rows
            if (steps[i].min != steps[i - 1].max) {
                $("#aes-span-invPricing").removeClass().addClass("bad").text(AESI18n.t("Save Failed! For row with name \"{0}\" From value must be equal to To value of row with name \"{1}\" !", {"0": steps[i].name, "1": steps[i - 1].name}));
                return 0;
            }
        } else {
            if (steps[i].min != 0) {
                $("#aes-span-invPricing").removeClass().addClass("bad").text(AESI18n.t("Save Failed! For row with name \"{0}\" From value must start at 0%!", {"0": steps[i].name}));
                return 0;
            }
        }
        if (i == (steps.length - 1)) {
            //Last row
            if (steps[i].max != 100) {
                $("#aes-span-invPricing").removeClass().addClass("bad").text(AESI18n.t("Save Failed! For row with name \"{0}\" To value must end at 100%!", {"0": steps[i].name}));
                return 0;
            }
        }
    }
    return 1;
}


function getSettingsSection(target: Record<string, unknown>, key: string): Record<string, unknown> {
    const existing = target[key];
    if (AES.isRecord(existing)) return existing;
    const section: Record<string, unknown> = {};
    target[key] = section;
    return section;
}

function getSettingsRecommendation(cabin: AESModel.Cabin): AESModel.PricingRecommendation {
    if (pricingDrafts[cabin]) return pricingDrafts[cabin]!;
    const value = getSettingsSection(getSettingsSection(settings, "invPricing"), "recommendation")[cabin];
    if (isSettingsRecommendation(value)) return value;
    // Rendering a missing compartment must not overwrite any stored preference.
    return { minPrice: 60, maxPrice: 200, steps: [] };
}

function isSettingsRecommendation(value: unknown): value is AESModel.PricingRecommendation {
    return AES.isRecord(value) && typeof value.minPrice === "number" && typeof value.maxPrice === "number" &&
        Array.isArray(value.steps) && value.steps.every((step: unknown) => AES.isRecord(step) &&
            typeof step.name === "string" && typeof step.min === "number" && typeof step.max === "number" && typeof step.step === "number");
}

})();
