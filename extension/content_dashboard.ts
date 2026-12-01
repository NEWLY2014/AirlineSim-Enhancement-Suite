"use strict";
(() => {
//MAIN
//Global vars
let settings: AESModel.DashboardSettings, airline: AESModel.Airline, server: string, todayDate: ReturnType<typeof AES.getServerDate>;
const dashboardControlPanelExpanded: Record<string, boolean> = {};
let routeManagementFilterTimer: number | undefined;
let dashboardRevision = 0;
const nativeDashboardStorage = globalThis.chrome?.storage?.local;
const dashboardRecordBaselines = new Map<string, unknown>();
const dashboardStorage = {
    get(keys: string | string[] | Record<string, unknown> | null, callback: (items: Record<string, unknown>) => void) {
        const revision = dashboardRevision;
        if (!AES.isContextActive()) return;
        nativeDashboardStorage.get(keys, result => {
            if (!dashboardCallbackSucceeded(revision)) return;
            Object.entries(result).forEach(([key,value]) => dashboardRecordBaselines.set(key,AES.cloneData(value)));
            AES.tryRun('content_dashboard', () => callback(result));
        });
    },
    set(values: Record<string, unknown>, callback: () => void) {
        const revision = dashboardRevision;
        if (!AES.isContextActive()) return;
        void Promise.all(Object.entries(values).map(async ([key,value]) => {
            if (/(competitorMonitoring(?:Index)?|aircraftFleet)$/.test(key)) {
                const saved=await AES.patchRecord(key,dashboardRecordBaselines.get(key),value);
                dashboardRecordBaselines.set(key,AES.cloneData(saved));
            } else await nativeDashboardStorage.set({[key]:value});
        })).then(() => {
            if (dashboardCallbackSucceeded(revision)) AES.tryRun('content_dashboard',callback);
        }, error => AES.reportContentScriptError('content_dashboard',error));
    },
    remove(keys: string[], callback: () => void) {
        const revision = dashboardRevision;
        if (!AES.isContextActive()) return;
        nativeDashboardStorage.remove(keys, () => {
            if (dashboardCallbackSucceeded(revision)) AES.tryRun('content_dashboard', callback);
        });
    }
};
function dashboardCallbackSucceeded(revision?: number) {
    const error = chrome.runtime.lastError;
    if (error) {
        AES.reportContentScriptError('content_dashboard', new Error(error.message));
        return false;
    }
    return AES.isContextActive() && (revision === undefined || revision === dashboardRevision);
}
AES.runContentScript("content_dashboard", function() {
    if (!nativeDashboardStorage) {
        throw new Error(AESI18n.t("chrome.storage.local is unavailable"));
    }
    waitForDashboard();
});

function waitForDashboard() {
    AES.waitForElement(function() {
        if (!document.getElementById('enterprise-dashboard') || !AES.hasServerTime()) return false;
        const current = AES.getCurrentAirline();
        // Only legacy dashboards identify the controlled airline through a facts table.
        if (!current.id && !document.querySelector('.as-panel.facts table')) return false;
        const resolved = current.id ? current : AES.getAirline(false);
        if (!resolved?.id) return false;
        airline = resolved;
        return true;
    }, initializeDashboard, {
        scriptName: "content_dashboard",
        errorMessage: "Dashboard insertion target #enterprise-dashboard was not found"
    });
}

function initializeDashboard() {
    const target = document.getElementById('enterprise-dashboard');
    todayDate = AES.getServerDate();
    server = AES.getServerName();
    dashboardStorage.get(['settings'], function(result) {
        AES.tryRun("content_dashboard", function() {
            if (!target?.isConnected) { waitForDashboard(); return; }
            settings = readDashboardSettings(result.settings);
            let settingsInitialized = ensureDashboardSettings();
            let filterScopeChanged = normalizeDashboardFilterScope();

            const initializedSettings = settings;
            displayDashboard();
            const panel = document.getElementById('aes-dashboard-root')!;
            AES.setElementLanguage(panel);
            const observer = new MutationObserver(() => {
                if (panel.isConnected) return;
                observer.disconnect();
                if (!AES.isContextActive()) return;
                dashboardRevision++;
                window.clearTimeout(routeManagementFilterTimer);
                waitForDashboard();
            });
            observer.observe(document.documentElement, { childList: true, subtree: true });
            dashboardHandle();
            $("#aes-select-dashboard-main").change(function() {
                dashboardHandle();
            });
            if (settingsInitialized || filterScopeChanged) {
                updateDashboardSettings(function(currentSettings) {
                    currentSettings.general = initializedSettings.general;
                    currentSettings.routeManagement = currentSettings.routeManagement || AESDashboardDefaults.getDefaultRouteManagementSettings();
                    if (!currentSettings.competitorMonitoring || typeof currentSettings.competitorMonitoring != 'object' || Array.isArray(currentSettings.competitorMonitoring)) {
                        currentSettings.competitorMonitoring = {tableColumns: [], filter: []};
                    }
                    currentSettings.aircraftProfitability = currentSettings.aircraftProfitability || {filter: [], hideColumn: []};
                    currentSettings.general.dashboardFilterScopeKey = initializedSettings.general.dashboardFilterScopeKey;
                    currentSettings.routeManagement.tableColumns = initializedSettings.routeManagement.tableColumns;
                    currentSettings.routeManagement.filter = initializedSettings.routeManagement.filter;
                    currentSettings.competitorMonitoring.tableColumns = initializedSettings.competitorMonitoring.tableColumns;
                    currentSettings.competitorMonitoring.filter = initializedSettings.competitorMonitoring.filter;
                    currentSettings.competitorMonitoring.migrationFlags = initializedSettings.competitorMonitoring.migrationFlags;
                    currentSettings.aircraftProfitability.filter = initializedSettings.aircraftProfitability.filter;
                }, function(updatedSettings) {
                    settings = updatedSettings;
                });
            }
        });
    });
}

function displayDashboard() {
    let mainDiv = $("#enterprise-dashboard");
    if (!mainDiv.length) {
        throw new Error(AESI18n.t("Dashboard insertion target #enterprise-dashboard was not found"));
    }
    $("#aes-dashboard-root").remove();
    mainDiv.before(
        AESI18n.html(`
    <div id="aes-dashboard-root">
    <h3>AirlineSim Enhancement Suite Dashboard</h3>
    <div class="as-panel">
      <div class="form-group">
        <label class="control-label">
          <span for="aes-select-dashboard-main">Show Dashboard</span>
        </label>
        <select class="form-control" id="aes-select-dashboard-main">
          <option value="general" selected="selected">General</option>
          <option value="routeManagement">Route Management</option>
          <option value="competitorMonitoring">Competitor Monitoring</option>
          <option value="aircraftProfitability">Aircraft Profitability</option>
        </select>
      </div>
    </div>
    <div id="aes-div-dashboard">
    </div>
    </div>
    `)
    );
    let normalizedDefaultDashboard = normalizeDashboardTab(settings.general.defaultDashboard);
    if (normalizedDefaultDashboard != settings.general.defaultDashboard) {
        settings.general.defaultDashboard = normalizedDefaultDashboard;
        updateDashboardSettings(function(currentSettings) {
            currentSettings.general.defaultDashboard = normalizedDefaultDashboard;
        }, function(updatedSettings) {
            settings = updatedSettings;
        });
    }
    $("#aes-select-dashboard-main").val(normalizedDefaultDashboard);
}

function dashboardHandle() {
    let value = normalizeDashboardTab($("#aes-select-dashboard-main").val());
    $("#aes-select-dashboard-main").val(value);
    settings.general.defaultDashboard = value;
    updateDashboardSettings(function(currentSettings) {
        currentSettings.general.defaultDashboard = value;
    }, function(updatedSettings) {
        settings = updatedSettings;
    });
    switch (value) {
        case 'general':
            displayGeneral();
            break;
        case 'routeManagement':
            displayRouteManagement();
            break;
        case 'competitorMonitoring':
            displayCompetitorMonitoring();
            break;
        case 'aircraftProfitability':
            displayAircraftProfitability();
            break;
        default:
            displayGeneral();
    }
}

function normalizeDashboardTab(value: unknown) {
    let allowed = ['general', 'routeManagement', 'competitorMonitoring', 'aircraftProfitability'];
    return typeof value === 'string' && allowed.indexOf(value) != -1 ? value : 'general';
}

function ensureDashboardSettings() {
    let changed = false;
    if (!settings.general || typeof settings.general !== 'object') {
        settings.general = {};
        changed = true;
    }
    if (!settings.general.defaultDashboard) {
        settings.general.defaultDashboard = 'general';
        changed = true;
    }
    return changed;
}

function getDashboardFilterScopeKey() {
    let airlineKey = '';
    if (airline) {
        airlineKey = airline.id || airline.code || airline.displayName || airline.name || '';
    }
    return server + ':' + airlineKey;
}

function normalizeDashboardFilterScope() {
    if (!settings || !settings.general) {
        return false;
    }

    let currentScope = getDashboardFilterScopeKey();
    let previousScope = settings.general.dashboardFilterScopeKey;
    let changed = false;

    if (ensureRouteManagementSettings()) {
        changed = true;
    }
    if (ensureCompetitorMonitoringSettings()) {
        changed = true;
    }
    if (!settings.aircraftProfitability) {
        settings.aircraftProfitability = {filter: [], hideColumn: []};
        changed = true;
    }

    if (previousScope && previousScope != currentScope) {
        if (Array.isArray(settings.routeManagement.filter) && settings.routeManagement.filter.length) {
            settings.routeManagement.filter = [];
            changed = true;
        }
        if (Array.isArray(settings.competitorMonitoring.filter) && settings.competitorMonitoring.filter.length) {
            settings.competitorMonitoring.filter = [];
            changed = true;
        }
        if (Array.isArray(settings.aircraftProfitability.filter) && settings.aircraftProfitability.filter.length) {
            settings.aircraftProfitability.filter = [];
            changed = true;
        }
    }

    if (previousScope != currentScope) {
        settings.general.dashboardFilterScopeKey = currentScope;
        changed = true;
    }

    return changed;
}

function buildDashboardControlPanel(title: string, summary: string, content: JQuery, expanded: boolean) {
    let activeDashboard = $("#aes-select-dashboard-main").val() || 'dashboard';
    let panelStateKey = activeDashboard + ':' + title;
    if (dashboardControlPanelExpanded[panelStateKey] !== undefined) {
        expanded = dashboardControlPanelExpanded[panelStateKey];
    }
    let body = $('<div class="aes-dashboard-control-panel-body"></div>').append(content);
    if (!expanded) {
        body.hide();
    }

    let toggle = $('<button type="button" class="aes-dashboard-disclosure"></button>').append(
        $('<span></span>').text(AESI18n.t(title)),
        $('<span class="aes-dashboard-control-summary"></span>').text(summary ? ' ' + summary : '')
    );
    const bodyId = 'aes-disclosure-' + crypto.randomUUID();
    body.attr('id', bodyId);
    toggle.attr({'aria-controls':bodyId, 'aria-expanded':String(expanded)});
    toggle.on('click', function() {
        expanded = !expanded;
        body.toggle(expanded);
        toggle.attr('aria-expanded', String(expanded));
        dashboardControlPanelExpanded[panelStateKey] = expanded;
    });

    let legend = $('<legend></legend>').append(toggle);
    return $('<fieldset class="aes-dashboard-control-panel"></fieldset>').append(legend, body);
}

function buildDashboardColumnsPicker<C extends object>(columns: C[], options: {
    groupField: keyof C; valueField: keyof C; visibleField: keyof C; labelField: keyof C;
    onChange: (column: C, checked: boolean) => void;
}) {
    let groups: Record<string, C[]> = {};
    columns.forEach(function(col) {
        let group = String(col[options.groupField] || 'Columns');
        if (!groups[group]) {
            groups[group] = [];
        }
        groups[group].push(col);
    });

    let content = $('<div class="aes-dashboard-columns"></div>');
    for (let group in groups) {
        let groupDiv = $('<div class="aes-dashboard-column-group"></div>');
        groupDiv.append($('<div class="aes-dashboard-column-group-title"></div>').text(AESI18n.t(group)));
        let grid = $('<div class="aes-dashboard-column-grid"></div>');

        groups[group].forEach(function(col) {
            let input = $('<input type="checkbox">').val(String(col[options.valueField] || ''));
            input.prop('checked', !!col[options.visibleField]);
            input.change(function() {
                options.onChange(col, $(this).prop('checked'));
            });

            grid.append($('<label class="aes-dashboard-column-choice"></label>').append(input, $('<span></span>').text(AESI18n.t(String(col[options.labelField] || '')))));
        });

        groupDiv.append(grid);
        content.append(groupDiv);
    }

    return content;
}

function getDashboardColumnClass(columnPrefix: string, column: AESModel.DashboardColumn) {
    return column.className || column.cellClass || (columnPrefix + column.data);
}

function formatDashboardCell(type: string | undefined, value: AESModel.DashboardScalar | JQuery) {
    if (value === undefined || value === null || value === '') {
        return '';
    }

    switch (type) {
        case 'money': {
            let span = $('<span></span>');
            let text = '';
            if (Number(value) > 0) {
                span.addClass('good');
                text = '+';
            }
            if (Number(value) < 0) {
                span.addClass('bad');
            }
            span.text(AESI18n.t("{0}{1} AS$", {"0": text, "1": new Intl.NumberFormat().format(Number(value))}));
            return span;
        }
        case 'scheduleState': {
            let span = $('<span></span>').text(AESI18n.t(String(value)));
            switch (value) {
                case 'Active':
                    span.addClass('good');
                    break;
                case 'Locked':
                    span.addClass('warning');
                    break;
                case 'Conflict':
                    span.addClass('bad');
                    break;
            }
            return span;
        }
        default:
            return typeof value === 'object' ? value : String(value);
    }
}

function sortDashboardTable(table: JQuery, columnClass: string, number: boolean | number | undefined) {
    AESDashboardTable.sort(table, columnClass, !!number);
}

function buildDashboardTable(options: AESModel.DashboardTableOptions) {
    let tableHtml = $('<table class="table table-bordered table-striped table-hover"></table>');
    if (options.tableId) {
        tableHtml.attr('id', options.tableId);
    }

    let visibleColumns = options.columns.filter(function(column) {
        return column.visible;
    });
    let categoryCounts: Record<string, number> = {};
    visibleColumns.forEach(function(column) {
        let category = column.category || 'Columns';
        if (!categoryCounts[category]) {
            categoryCounts[category] = 0;
        }
        categoryCounts[category]++;
    });

    let categoryCells = [];
    let headerCells: Array<string | JQuery> = [];
    if (options.selectable) {
        let checkbox = $('<input type="checkbox">');
        checkbox.change(function() {
            setVisibleDashboardRowsChecked(tableHtml, $(this).prop('checked'));
        });
        categoryCells.push($('<th rowspan="2"></th>').append(checkbox));
    }

    for (let category in categoryCounts) {
        categoryCells.push($('<th colspan="' + categoryCounts[category] + '"></th>').text(AESI18n.t(category)));
    }

    visibleColumns.forEach(function(column) {
        if (column.sortable) {
            let columnClass = getDashboardColumnClass(options.columnPrefix || '', column);
            let sort = $('<button type="button" class="aes-table-sort"></button>').text(AESI18n.t(column.title));
            sort.click(function() {
                sortDashboardTable(tableHtml, columnClass, column.number);
            });
            headerCells.push($('<th scope="col" aria-sort="none"></th>').attr('data-aes-sort-column',columnClass).append(sort));
        } else {
            headerCells.push($('<th></th>').text(AESI18n.t(column.title)));
        }
    });

    let headRows = [];
    if (Object.keys(categoryCounts).length) {
        headRows.push($('<tr></tr>').append(...categoryCells));
        headRows.push($('<tr></tr>').append(...headerCells));
    } else {
        if (options.selectable) {
            headerCells.unshift($('<th></th>'));
        }
        headRows.push($('<tr></tr>').append(...headerCells));
    }

    let bodyRows: Array<string | JQuery> = [];
    options.data.forEach(function(rowData) {
        let cells = [];
        if (options.selectable) {
            cells.push('<td><input type="checkbox"></td>');
        }
        visibleColumns.forEach(function(column) {
            let value = column.render ? column.render(rowData) : rowData[column.data];
            let td = $('<td></td>').addClass(getDashboardColumnClass(options.columnPrefix || '', column));
            const rendered = column.format ? formatDashboardCell(column.format, value) : value;
            if (column.format === 'scheduleState') td.attr('data-aes-filter-value', String(value ?? ''));
            if (typeof rendered === 'object' && rendered !== null) td.append(rendered);
            else if (['delivered','ownership','pilotAssignedLabel','pureCargo','direction'].includes(column.data)) {
                td.attr('data-aes-filter-value',String(rendered ?? '')).text(AESI18n.t(String(rendered ?? '')));
            } else td.text(String(rendered ?? ''));
            cells.push(td);
        });

        let row = $('<tr></tr>').append(...cells);
        if (options.rowId) {
            const id = options.rowId(rowData);
            if (id != null) row.attr('id', String(id));
        }
        dashboardRows.set(row[0], rowData);
        bodyRows.push(row);
    });

    let thead = $('<thead></thead>').append(...headRows);
    let tbody = $('<tbody></tbody>').append(...bodyRows);
    tableHtml.append(thead, tbody);
    if (options.footer) {
        tableHtml.append(buildDashboardTableFooter(options, visibleColumns));
        footerColumns.set(tableHtml[0], visibleColumns);
        tableHtml.data('aesDashboardColumnPrefix', options.columnPrefix || '');
        updateDashboardTableFooter(tableHtml);
    }

    return {
        table: tableHtml,
        tableWell: $('<div style="overflow-x:auto;" class="as-table-well"></div>').append(tableHtml)
    };
}

function buildDashboardTableFooter(options: AESModel.DashboardTableOptions, visibleColumns: AESModel.DashboardColumn[]) {
    let cells = [];
    if (options.selectable) {
        cells.push(AESI18n.html('<th>Average</th>'));
    }

    visibleColumns.forEach(function(column) {
        if (!column.number || column.id || column.aggregate === false) {
            cells.push('<td></td>');
            return;
        }

        cells.push($('<td></td>'));
    });

    return $('<tfoot></tfoot>').append($('<tr></tr>').append(...cells));
}


function updateDashboardTableFooter(table: JQuery) {
    let columns: AESModel.DashboardColumn[] | undefined = footerColumns.get(table[0]);
    if (!columns) {
        return;
    }

    let rowCells = $('tfoot tr', table).children();
    let offset = rowCells.length - columns.length;

    let aggregates = columns.map(function(column) {
        return column.number && !column.id && column.aggregate !== false ? { total: 0, count: 0 } : null;
    });
    let tableElement = table[0];
    let tbody = tableElement instanceof HTMLTableElement ? tableElement.tBodies[0] : null;

    if (tbody) {
        Array.from(tbody.rows).forEach(function(row) {
            if (!isDashboardRowVisible(row)) {
                return;
            }
            aggregates.forEach(function(aggregate, index) {
                if (!aggregate) {
                    return;
                }
                const raw = dashboardRows.get(row)?.[columns[index].data];
                let value = typeof raw === 'number' ? raw : AESDashboardTable.parseNumber(raw);
                if (!isNaN(value)) {
                    aggregate.total += value;
                    aggregate.count++;
                }
            });
        });
    }

    columns.forEach(function(column, index) {
        let footerCell = rowCells.eq(index + offset);
        let aggregate = aggregates[index];
        if (!aggregate || !aggregate.count) {
            footerCell.empty();
            return;
        }

        let result = aggregate.total / aggregate.count;
        result = Math.round(result * 10) / 10;
        footerCell.empty().append(formatDashboardCell(column.format, result));
    });
}

function applyDashboardTableFilters(table: JQuery, filters: AESModel.DashboardFilter[], columns: AESModel.DashboardColumn[], filterValueField: string, columnPrefix = '') {
    $('tbody tr', table).show();
    $('tbody tr', table).each(function() {
        let row = this;
        filters.forEach(function(filter) {
            let filterCode = filter[filterValueField];
            let column = columns.find(function(column) {
                return column.filterValue == filterCode || column.data == filterCode || column.className == filterCode;
            });
            if (!column) {
                return;
            }

            const filterCell = $(row).find("." + getDashboardColumnClass(columnPrefix || '', column));
            let cell: string | number = filterCell.attr('data-aes-filter-value') ?? filterCell.text();
            let value: string | number = filter.value;
            if (column.number) {
                cell = cell ? AESDashboardTable.parseNumber(cell) : 0;
                value = value ? AESDashboardTable.parseNumber(value) : 0;
            }

            switch (filter.operation) {
                case '=':
                    if (cell != value && filterCell.text() != value) $(row).hide();
                    break;
                case '!=':
                    if (cell == value || filterCell.text() == value) $(row).hide();
                    break;
                case '>':
                    if (cell < value) $(row).hide();
                    break;
                case '<':
                    if (cell > value) $(row).hide();
                    break;
                case 'contains':
                    if (![String(cell), filterCell.text()].some(text => text.toLowerCase().includes(String(value).toLowerCase()))) $(row).hide();
                    break;
            }
        });
    });
    updateDashboardTableFooter(table);
}

function normalizeDashboardFilters(filters: unknown, columns: AESModel.DashboardColumn[], preferredValueField: string, preferredLabelField: string) {
    if (!Array.isArray(filters)) {
        return [];
    }

    return filters.filter(AES.isRecord).map(function(filter) {
        let candidates = [
            filter ? filter[preferredValueField] : undefined,
            filter ? filter.filterValue : undefined,
            filter ? filter.titlecode : undefined,
            filter ? filter.data : undefined,
            filter ? filter.className : undefined
        ].filter(function(value, index, array) {
            return value !== undefined && value !== null && value !== '' && array.indexOf(value) === index;
        });

        let column: AESModel.DashboardColumn | undefined;
        candidates.some(function(candidate) {
            column = columns.find(function(col) {
                return col.filterValue == candidate || col.data == candidate || col.className == candidate;
            });
            return !!column;
        });

        if (!column && filter) {
            let titleCandidates = [
                filter[preferredLabelField],
                filter.title,
                filter.text,
                filter.label
            ].filter(function(value, index, array) {
                return value !== undefined && value !== null && value !== '' && array.indexOf(value) === index;
            });
            titleCandidates.some(function(candidate) {
                column = columns.find(function(col) {
                    return col.title == candidate || col.text == candidate || col.name == candidate;
                });
                return !!column;
            });
        }

        if (!column) {
            return null;
        }

        return {
            [preferredValueField]: column.filterValue || column.data || column.className || '',
            [preferredLabelField]: column.title || column.text || column.name || '',
            operation: String(filter.operation || '='),
            value: String(filter.value ?? '')
        };
    }).filter(function(filter) {
        return filter !== null;
    });
}

function buildDashboardFilterPanel(options: AESModel.DashboardFilterPanelOptions) {
    let rows: JQuery[] = [];
    options.filters = options.filters || [];
    options.filters.forEach(function(filter) {
        rows.push($('<tr></tr>').append(addFilterRow(filter[options.valueField], filter[options.labelField], filter.operation, filter.value)));
    });

    let tbody = $('<tbody></tbody>').append(...rows);
    let columnOptions: Array<string | JQuery> = [];
    options.columns.filter(function(column) {
        return column.filterable !== false;
    }).forEach(function(column) {
        columnOptions.push($('<option></option>').val(column.filterValue || column.data).text(AESI18n.t(column.title)));
    });
    let columnSelect = $('<select class="form-control"></select>').append(...columnOptions);
    let operationSelect = $('<select class="form-control"></select>');
    updateOperationOptions();
    columnSelect.change(updateOperationOptions);
    let input = $('<input type="text" class="form-control" style="min-width: 50px;">');
    let addBtn = $('<button type="button" class="btn btn-default"></button>').text(AESI18n.t('Add'));
    addBtn.click(function() {
        tbody.append($('<tr></tr>').append(addFilterRow(String($('option:selected', columnSelect).val() || ''), $('option:selected', columnSelect).text(), String(operationSelect.val() || ''), String(input.val() || ''))));
        updateSummary();
    });

    let tfoot = $('<tfoot></tfoot>').append($('<tr></tr>').append(
        $('<td></td>').append(columnSelect),
        $('<td class="aes-dashboard-filter-operation"></td>').append(operationSelect),
        $('<td></td>').append(input),
        $('<td></td>').append(addBtn)
    ));
    let table = $('<table class="table table-bordered table-striped table-hover"></table>').append(
        $('<thead></thead>').append(AESI18n.html('<tr><th>Column</th><th class="aes-dashboard-filter-operation">Operation</th><th>Value</th><th></th></tr>')),
        tbody,
        tfoot
    );
    let applyBtn = $(AESI18n.html('<button type="button" class="btn btn-default">Apply filter</button>'));
    let status = $('<span class="aes-dashboard-filter-status"></span>');
    applyBtn.click(function() {
        let filters = serializeFilters();
        updateSummary();
        options.onApply(filters, status);
    });

    let content = $('<div></div>').append(
        $('<div class="as-table-well aes-dashboard-filter-table"></div>').append(table),
        $('<div class="aes-dashboard-control-actions"></div>').append(applyBtn, status)
    );
    let panel = buildDashboardControlPanel('Filters', options.filters.length ? AESI18n.t('{0} active', {0:options.filters.length}) : AESI18n.t('No active filters'), content, false);
    updateSummary();
    return panel;

    function addFilterRow(titleCode: string, title: string, operation: string, value: string) {
        let deleteBtn = $(AESI18n.html('<button type="button" class="btn btn-xs btn-default">Remove</button>'));
        deleteBtn.click(function() {
            $(this).closest("tr").remove();
            updateSummary();
        });
        return [
            $('<td></td>').append(
                $('<input type="hidden">').val(titleCode),
                document.createTextNode(AESI18n.t(title))
            ),
            $('<td class="aes-dashboard-filter-operation"></td>').attr('data-operation', operation).text(AESI18n.t(operation)),
            $('<td></td>').text(value),
            $('<td></td>').append(deleteBtn)
        ];
    }

    function serializeFilters() {
        return $('tbody tr', table).map(function() {
            let cells = $(this).children('td');
            return {
                [options.valueField]: String(cells.eq(0).find('input[type="hidden"]').val() || ''),
                [options.labelField]: options.columns.find(column => (column.filterValue || column.data) === cells.eq(0).find('input').val())?.title || cells.eq(0).text(),
                operation: cells.eq(1).attr('data-operation') || cells.eq(1).text(),
                value: cells.eq(2).text()
            };
        }).toArray();
    }

    function updateSummary() {
        let count = $('tbody tr', table).length;
        $('.aes-dashboard-control-summary', panel).text(count ? AESI18n.t(" {0} active", {"0": count}) : AESI18n.t(' No active filters'));
    }

    function updateOperationOptions() {
        let selectedColumn = options.columns.find(function(column) {
            let value = column.filterValue || column.data;
            return value == columnSelect.val();
        });
        let operations = options.operations;
        if (!operations) {
            operations = selectedColumn && selectedColumn.number ? ['=', '!=', '>', '<'] : ['=', '!=', 'contains'];
        } else if (typeof operations == 'function') {
            operations = operations(selectedColumn);
        }
        let currentOperation = String(operationSelect.val() || '');
        operationSelect.empty().append(operations.map(function(operation) {
            return $('<option></option>').val(operation).text(AESI18n.t(operation));
        }));
        if (operations.indexOf(currentOperation) != -1) {
            operationSelect.val(currentOperation);
        }
    }
}

function buildGeneratedDashboardTableSettings(tableOptionsRule: AESModel.DashboardGeneratedTableOptions, table: JQuery) {
    if (!tableOptionsRule.tableSettings) {
        return '';
    }

    let divCol = [];
    divCol.push($('<div class="col-md-4"></div>').append(buildGeneratedDashboardActions(tableOptionsRule, table)));
    divCol.push($('<div class="col-md-4"></div>').append(buildDashboardFilterPanel({
        filters: tableOptionsRule.filter || [],
        columns: tableOptionsRule.column,
        valueField: 'titlecode',
        labelField: 'title',
        onApply: function(filter, status) {
            status.removeClass('good bad warning').addClass('warning').text(AESI18n.t('Saving...'));
            settings[tableOptionsRule.tableSettingStorage].filter = filter;
            updateDashboardSettings(function(currentSettings) {
                currentSettings[tableOptionsRule.tableSettingStorage].filter = filter;
            }, function(updatedSettings) {
                settings = updatedSettings;
                status.removeClass('good bad warning').addClass('warning').text(AESI18n.t('Filtering...'));
                applyDashboardTableFilters(table, filter, tableOptionsRule.column, 'titlecode', tableOptionsRule.columnPrefix);
                status.removeClass('good bad warning').addClass('good').text(AESI18n.t('Done'));
            });
        }
    })));
    divCol.push($('<div class="col-md-4"></div>').append(buildGeneratedDashboardColumns(tableOptionsRule)));

    return $('<div class="row aes-dashboard-controls"></div>').append(...divCol);
}

function buildGeneratedDashboardActions(tableOptionsRule: AESModel.DashboardGeneratedTableOptions, table: JQuery) {
    let div = $('<div class="btn-group aes-dashboard-control-actions"></div>');
    tableOptionsRule.options.forEach(function(value) {
        let action = buildGeneratedDashboardAction(value, tableOptionsRule, table);
        if (action) {
            div.append(action);
        }
    });
    return buildDashboardControlPanel('Actions', '', div, true);
}

function buildGeneratedDashboardAction(value: string, tableOptionsRule: AESModel.DashboardGeneratedTableOptions, table: JQuery) {
    switch (value) {
        case 'selectFirstTen':
            return $(AESI18n.html('<button type="button" class="btn btn-default">Select first 10</button>')).click(function() {
                setVisibleDashboardRowsChecked(table, true, 10);
            });
        case 'openAircraft':
            return $(AESI18n.html('<button type="button" class="btn btn-default">Open aircraft (max 10)</button>')).click(function() {
                let btn = $(this);
                let urls = getSelectedDashboardRows(table).filter(function(rowData) {
                    return !!rowData.aircraftId;
                }).slice(0, 10).map(function(rowData) {
                    return 'https://' + server + '.airlinesim.aero/app/fleets/aircraft/' + rowData.aircraftId + '/1';
                });
                if (!urls.length) {
                    btn.removeClass('btn-warning').addClass('btn-default').text(AESI18n.t('No delivered aircraft selected')).delay(900).queue(function(next) {
                        $(this).text(AESI18n.t('Open aircraft (max 10)'));
                        next();
                    });
                    return;
                }
                queueDashboardPages(urls, btn[0]);
            });
        case 'reloadTableAircraftProfit':
            return $(AESI18n.html('<button type="button" class="btn btn-default">Reload table</button>')).click(function() {
                displayAircraftProfitability();
            });
        case 'removeAircraft':
            return $(AESI18n.html('<button type="button" class="btn btn-default aes-dashboard-confirm-action">Remove aircraft</button>')).click(function() {
                let btn = $(this);
                let selectedRows = getSelectedDashboardRows(table);
                let aircraftIds = selectedRows.map(function(rowData) {
                    return rowData.aircraftId;
                }).filter(function(id) {
                    return !!id;
                });
                let registrations = selectedRows.map(function(rowData) {
                    return rowData.registration;
                }).filter(function(registration) {
                    return !!registration;
                });
                let aircraftKeys = aircraftIds.map(function(id) {
                    return server + 'aircraftFlights' + id;
                });
                if (!selectedRows.length) {
                    btn.removeClass('btn-warning').addClass('btn-default').text(AESI18n.t('Select aircraft first')).delay(900).queue(function(next) {
                        $(this).text(AESI18n.t('Remove aircraft'));
                        next();
                    });
                    return;
                }
                if (!btn.data('confirm')) {
                    btn.data('confirm', true).removeClass('btn-default').addClass('btn-warning').text(AESI18n.t("Confirm remove {0}", {"0": selectedRows.length}));
                    return;
                }

                let fleetKey = server + airline.id + 'aircraftFleet';
                dashboardStorage.get(fleetKey, function(result) {
                    const rawFleetData = result[fleetKey];
                    if (!AES.isRecord(rawFleetData) || !Array.isArray(rawFleetData.fleet)) return;
                    const storedFleetData = { ...rawFleetData, fleet: rawFleetData.fleet.filter(function(value: unknown) {
                        if (!AES.isFleetAircraft(value)) return true;
                        if (value.aircraftId) {
                            return aircraftIds.map(String).indexOf(String(value.aircraftId)) == -1;
                        }
                        return registrations.indexOf(value.registration) == -1;
                    }) };
                    dashboardStorage.set({ [fleetKey]: storedFleetData }, function() {
                        removeCheckedDashboardRows(table);
                        updateDashboardTableFooter(table);
                        btn.data('confirm', false).removeClass('btn-warning').addClass('btn-default').text(AESI18n.t('Remove aircraft'));
                        dashboardStorage.remove(aircraftKeys, function() {});
                    });
                });
            });
        case 'hideSelected':
            return $(AESI18n.html('<button type="button" class="btn btn-default">Hide checked</button>')).click(function() {
                removeCheckedDashboardRows(table);
                updateDashboardTableFooter(table);
            });
        default:
            return null;
    }
}

function getSelectedDashboardRows(table: JQuery) {
    let selectedRows: AESModel.DashboardRow[] = [];
    forEachDashboardRow(table, function(row) {
        let checkbox = row.querySelector<HTMLInputElement>('input[type="checkbox"]');
        if (isDashboardRowVisible(row) && checkbox && checkbox.checked) {
            let rowData = dashboardRows.get(row);
            if (rowData) {
                selectedRows.push(rowData);
            }
        }
    });
    return selectedRows;
}

function removeCheckedDashboardRows(table: JQuery) {
    let tableElement = table && table[0];
    let tbody = tableElement instanceof HTMLTableElement ? tableElement.tBodies[0] : null;
    if (!tbody) {
        return;
    }

    let rowsToRemove: HTMLTableRowElement[] = [];
    Array.from(tbody.rows).forEach(function(row) {
        let checkbox = row.querySelector<HTMLInputElement>('input[type="checkbox"]');
        if (isDashboardRowVisible(row) && checkbox && checkbox.checked) {
            rowsToRemove.push(row);
        }
    });
    if (!rowsToRemove.length) {
        return;
    }

    let nextSibling = tbody.nextSibling;
    tableElement.removeChild(tbody);
    rowsToRemove.forEach(function(row) {
        row.remove();
    });
    tableElement.insertBefore(tbody, nextSibling);
}

function forEachDashboardRow(table: JQuery, callback: (row: HTMLTableRowElement) => void) {
    let tableElement = table && table[0];
    let tbody = tableElement instanceof HTMLTableElement ? tableElement.tBodies[0] : null;
    if (!tbody) {
        return;
    }
    Array.from(tbody.rows).forEach(callback);
}

function isDashboardRowVisible(row: HTMLTableRowElement) {
    return row.style.display !== 'none' && !row.hidden;
}

function setVisibleDashboardRowsChecked(table: JQuery, checked: boolean, limit?: number) {
    let updated = 0;
    forEachDashboardRow(table, function(row) {
        if (!isDashboardRowVisible(row) || (limit !== undefined && updated >= limit)) {
            return;
        }
        let checkbox = row.querySelector<HTMLInputElement>('input[type="checkbox"]');
        if (checkbox) {
            checkbox.checked = checked;
            updated++;
        }
    });
}

function buildGeneratedDashboardColumns(tableOptionsRule: AESModel.DashboardGeneratedTableOptions) {
    let visibleCount = tableOptionsRule.column.filter(function(col) {
        return col.visible;
    }).length;
    let picker = buildDashboardColumnsPicker(tableOptionsRule.column, {
        groupField: 'category',
        labelField: 'title',
        valueField: 'data',
        visibleField: 'visible',
        onChange: function(col, checked) {
            if (!tableOptionsRule.hideColumn) {
                tableOptionsRule.hideColumn = [];
            }
            let currentColumn = col.data;
            let newHideColumns = tableOptionsRule.hideColumn.filter(function(value) {
                return value != currentColumn;
            });
            if (!checked) {
                newHideColumns.push(currentColumn);
            }

            tableOptionsRule.hideColumn = newHideColumns;
            settings[tableOptionsRule.tableSettingStorage].hideColumn = tableOptionsRule.hideColumn;
            updateDashboardSettings(function(currentSettings) {
                currentSettings[tableOptionsRule.tableSettingStorage].hideColumn = tableOptionsRule.hideColumn;
            }, function(updatedSettings) {
                settings = updatedSettings;
                if (tableOptionsRule.onColumnChange) {
                    tableOptionsRule.onColumnChange();
                }
            });
        }
    });
    return buildDashboardControlPanel('Columns', AESI18n.t('{0} shown', {0:visibleCount}), picker, false);
}

//Route Management Dashboard
function displayRouteManagement() {
    dashboardRevision++;
    if (ensureRouteManagementSettings()) {
        updateDashboardSettings(function(currentSettings) {
            currentSettings.routeManagement = settings.routeManagement;
        }, function(updatedSettings) {
            settings = updatedSettings;
        });
    }

    let mainDiv = $("#aes-div-dashboard");
    //Build layout
    mainDiv.empty();
    let title = $('<h3></h3>').text(AESI18n.t('Route Management'));
    let div = $('<div id="aes-div-dashboard-routeManagement" class="as-panel"></div>');
    mainDiv.append(title, div);
    //Get schedule
    let scheduleKey = server + airline.id + 'schedule';
    dashboardStorage.get([scheduleKey], function(result) {
        let scheduleData = readDashboardSchedule(result[scheduleKey]);
        if (scheduleData) {
            // Table
            generateRouteManagementTable(scheduleData);

            let divRow = $('<div class="row aes-dashboard-controls"></div>').append(
                buildRouteManagementActions(),
                displayRouteManagementFilters(),
                displayRouteManagementColumns(scheduleData)
            );
            div.prepend(divRow);

        } else {
            //no schedule
            div.append("Need schedule info to show this section. Change Dashboard to General -> Schedule -> Extract Schedule.")
        }
    });
}


function setDefaultRouteManagementSettings() {
    settings.routeManagement = AESDashboardDefaults.getDefaultRouteManagementSettings();
}

function ensureRouteManagementSettings() {
    if (!settings.routeManagement || typeof settings.routeManagement !== 'object') {
        setDefaultRouteManagementSettings();
        return true;
    }

    let changed = false;
    const previousSettings = settings.routeManagement;

    if (!Array.isArray(previousSettings.filter)) {
        previousSettings.filter = [];
        changed = true;
    }

    const previousColumns = Array.isArray(previousSettings.tableColumns)
        ? previousSettings.tableColumns.filter(function(column) {
            return column && column.class && column.name;
        })
        : [];

    if (previousColumns.length !== (previousSettings.tableColumns || []).length) {
        changed = true;
    }

    const defaultSettings = AESDashboardDefaults.getDefaultRouteManagementSettings();
    const defaultColumns = defaultSettings.tableColumns;

    if (!previousColumns.length) {
        settings.routeManagement.tableColumns = defaultColumns;
        changed = true;
        return changed;
    }

    const existingColumnsByClass: Record<string, AESModel.DashboardRouteColumn> = {};
    previousColumns.forEach(function(column) {
        existingColumnsByClass[column.class] = column;
    });

    defaultColumns.forEach(function(defaultColumn) {
        const existingColumn = existingColumnsByClass[defaultColumn.class];
        if (!existingColumn) {
            previousColumns.push(defaultColumn);
            changed = true;
            return;
        }

        if (existingColumn.name === defaultColumn.name.replace(/Δ/g, '&Delta;') && existingColumn.name !== defaultColumn.name) {
            existingColumn.name = defaultColumn.name;
            changed = true;
        }

        if (existingColumn.number === undefined) { existingColumn.number = defaultColumn.number; changed = true; }
        if (existingColumn.value === undefined) { existingColumn.value = defaultColumn.value; changed = true; }
        if (existingColumn.show === undefined) {
            existingColumn.show = defaultColumn.show;
            changed = true;
        }
    });

    settings.routeManagement.tableColumns = previousColumns;
    return changed;
}

function buildRouteManagementActions() {
    const actionDefinitions = [
        {
            key: 'selectFirstTen',
            label: AESI18n.t('Select first 10'),
            handler: selectFirstRouteManagementRows
        },
        {
            key: 'hideChecked',
            label: AESI18n.t('Hide checked'),
            handler: hideSelectedRouteManagementRows
        },
        {
            key: 'openInventory',
            label: AESI18n.t('Open inventory (max 10)'),
            handler: openSelectedRouteManagementInventories
        },
        {
            key: 'reloadTable',
            label: AESI18n.t('Reload table'),
            handler: displayRouteManagement
        }
    ];

    let actions = $('<div class="btn-group aes-dashboard-control-actions"></div>');
    actionDefinitions.forEach(function(action) {
        actions.append(
            $('<button type="button" class="btn btn-default"></button>')
                .text(action.label)
                .click(action.handler)
        );
    });

    return $('<div class="col-md-4"></div>').append(
        buildDashboardControlPanel('Actions', '', actions, true)
    );
}

function selectFirstRouteManagementRows() {
    setVisibleDashboardRowsChecked($('#aes-table-routeManagement'), true, 10);
}

function hideSelectedRouteManagementRows() {
    removeCheckedDashboardRows($('#aes-table-routeManagement'));
}

function queueDashboardPages(urls: string[], button?: HTMLElement) {
    if (button instanceof HTMLButtonElement && button.disabled) return;
    if (button instanceof HTMLButtonElement) button.disabled = true;
    const revision = dashboardRevision;
    const progress = $('<span class="aes-page-queue-status" role="status"></span>');
    if (button) { $(button).siblings('.aes-page-queue-status').remove(); progress.insertAfter(button); }
    void (async () => {
        try {
            let opened = 0;
            for (const url of urls) {
                progress.text(AESI18n.t(" Waiting to open {0}/{1}...", {"0": (opened + 1), "1": urls.length}));
                await AES.queuePage(url, 'open', () => AES.isContextActive() && revision === dashboardRevision);
                opened++;
            }
            progress.text(AESI18n.t(" Opened {0} pages.", {"0": opened}));
        } catch (error) {
            progress.text(AESI18n.t(' Page opening stopped.'));
            if (AES.isContextActive()) AES.reportContentScriptError('page_queue', error);
        }
        finally { if (button instanceof HTMLButtonElement) button.disabled = false; }
    })();
}

function openSelectedRouteManagementInventories(event?: JQuery.ClickEvent) {
    const urls = getSelectedDashboardRows($('#aes-table-routeManagement')).slice(0, 10)
        .filter(row => !!row.rowId).map(row => 'https://' + server + '.airlinesim.aero/app/com/inventory/' + row.rowId);
    queueDashboardPages(urls, event?.currentTarget);
}

function routeManagementApplyFilter() {
    settings.routeManagement.filter = normalizeDashboardFilters(settings.routeManagement.filter, getRouteManagementDashboardColumns(), 'filterValue', 'title');
    applyDashboardTableFilters($('#aes-table-routeManagement'), settings.routeManagement.filter, getRouteManagementDashboardColumns(), 'filterValue');
}

function scheduleRouteManagementApplyFilter() {
    if (routeManagementFilterTimer) {
        window.clearTimeout(routeManagementFilterTimer);
    }
    routeManagementFilterTimer = window.setTimeout(function() {
        routeManagementFilterTimer = undefined;
        routeManagementApplyFilter();
    }, 60);
}

function getRouteManagementDashboardColumns() {
    let columns = settings.routeManagement.tableColumns.map(function(col) {
        return {
            category: col.value ? 'Schedule' : 'Analysis',
            title: col.name,
            data: col.value || col.class,
            className: col.class,
            filterValue: col.class,
            number: col.number,
            visible: col.show,
            sortable: 1,
            render: col.value === 'actionInventory' ? (row: AESModel.DashboardRow) =>
                $('<a class="btn btn-xs btn-default"></a>').text(AESI18n.t('Inventory'))
                    .attr('href', '/app/com/inventory/' + encodeURIComponent(String(row.rowId || ''))) : undefined
        };
    });
    return columns;
}

function displayRouteManagementFilters() {
    let normalizedFilters = normalizeDashboardFilters(settings.routeManagement.filter, getRouteManagementDashboardColumns(), 'filterValue', 'title');
    settings.routeManagement.filter = normalizedFilters;
    let div = $('<div class="col-md-4"></div>').append(
        buildDashboardFilterPanel({
            filters: normalizedFilters,
            columns: getRouteManagementDashboardColumns(),
            valueField: 'filterValue',
            labelField: 'title',
            onApply: function(filter, status) {
                status.removeClass('good bad warning').addClass('warning').text(AESI18n.t('Saving...'));
                settings.routeManagement.filter = filter;
                updateDashboardSettings(function(currentSettings) {
                    currentSettings.routeManagement = currentSettings.routeManagement || AESDashboardDefaults.getDefaultRouteManagementSettings();
                    currentSettings.routeManagement.filter = filter;
                }, function(updatedSettings) {
                    settings = updatedSettings;
                    status.removeClass('good bad warning').addClass('warning').text(AESI18n.t('Filtering...'));
                    routeManagementApplyFilter();
                    status.removeClass('good bad warning').addClass('good').text(AESI18n.t('Done'));
                });
            }
        })
    );
    return div;
}

function displayRouteManagementColumns(scheduleData: AESModel.DashboardSchedule) {
    let visibleCount = settings.routeManagement.tableColumns.filter(function(col) {
        return col.show;
    }).length;
    let pickerColumns = settings.routeManagement.tableColumns.map(function(col) {
        return {
            ...col,
            category: col.value ? 'Schedule' : 'Analysis',
            source: col
        };
    });
    let picker = buildDashboardColumnsPicker(pickerColumns, {
        groupField: 'category',
        labelField: 'name',
        valueField: 'class',
        visibleField: 'show',
        onChange: function(col, checked) {
            col.source.show = checked ? 1 : 0;
            const currentColumn = settings.routeManagement.tableColumns.find(column => column.class === col.source.class);
            if (currentColumn) currentColumn.show = checked ? 1 : 0;
            updateDashboardSettings(function(currentSettings) {
                currentSettings.routeManagement = currentSettings.routeManagement || AESDashboardDefaults.getDefaultRouteManagementSettings();
                currentSettings.routeManagement.tableColumns = settings.routeManagement.tableColumns;
            }, function(updatedSettings) {
                settings = updatedSettings;
                generateRouteManagementTable(scheduleData);
            });
        }
    });
    let div = $('<div class="col-md-4"></div>').append(
        buildDashboardControlPanel('Columns', AESI18n.t('{0} shown', {0:visibleCount}), picker, false)
    );
    return div;
}

function generateRouteManagementTable(scheduleData: AESModel.DashboardSchedule) {
    try {
        renderRouteManagementTable(scheduleData);
    } catch (error) {
        console.error('[AES] Unable to render route management dashboard.', error);
        renderRouteManagementMessage('Unable to load route management data. Extract schedule data again from the General dashboard.');
    }
}

function renderRouteManagementTable(scheduleData: AESModel.DashboardSchedule) {
    //Remove table
    $('#aes-div-routeManagement').remove();
    if (!scheduleData || !scheduleData.date) {
        renderRouteManagementMessage('No valid schedule data in memory. Extract schedule data again from the General dashboard.');
        return;
    }
    //Dates
    let dates = [];
    for (let date in scheduleData.date) {
        if (Number.isInteger(parseInt(date))) {
            dates.push(date);
        }
    }
    dates.sort(function(a, b) {
        return Number(b) - Number(a);
    });
    if (!dates.length || !scheduleData.date[dates[0]] || !Array.isArray(scheduleData.date[dates[0]].schedule)) {
        renderRouteManagementMessage('No valid schedule data in memory. Extract schedule data again from the General dashboard.');
        return;
    }
    //LatestSchedule
    let schedule = scheduleData.date[dates[0]].schedule;
    //Generate table rows
    let uniqueOD: string[] = [];
    let data: AESModel.DashboardRow[] = [];
    schedule.forEach(function(od) {
        if (!od || !od.od || !od.origin || !od.destination || !od.flightNumber) {
            return;
        }
        //ODs for analysis
        uniqueOD.push(od.od);
        //Get values flight numbers and total frequency
        let fltNr = 0;
        let paxFreq = 0;
        let cargoFreq = 0;
        for (let flight in od.flightNumber) {
            cargoFreq += Number(od.flightNumber[flight].cargoFreq) || 0;
            paxFreq += Number(od.flightNumber[flight].paxFreq) || 0;
            fltNr++;
        }
        let totalFreq = cargoFreq + paxFreq;
        //hub
        let hub = od.od.slice(0, 3);
        let rowId = od.origin + od.destination;
        data.push({
            rowId: rowId,
            origin: od.origin,
            destination: od.destination,
            odName: od.od,
            direction: od.direction,
            fltNr: fltNr,
            paxFreq: paxFreq,
            cargoFreq: cargoFreq,
            totalFreq: totalFreq,
            hub: hub,
            actionInventory: 'Inventory'
        });
    });
    let table = buildDashboardTable({
        tableId: 'aes-table-routeManagement',
        columns: getRouteManagementDashboardColumns(),
        data: data,
        selectable: true,
        footer: false,
        rowId: function(row) {
            return 'aes-row-' + row.rowId;
        }
    });
    let divTable = $('<div id="aes-div-routeManagement"></div>').append(table.tableWell);
    $('#aes-div-dashboard-routeManagement').append(divTable)
    routeManagementApplyFilter();
    //Analysis columns
    //Get unique ODs
    uniqueOD = [...new Set(uniqueOD)];
    for (let i = 0; i < uniqueOD.length; i++) {
        let origin = uniqueOD[i].substring(0, 3);
        let dest = uniqueOD[i].substring(3, 6);
        let keyOutbound = server + airline.id + origin + dest + 'routeAnalysis';
        let keyInbound = server + airline.id + dest + origin + 'routeAnalysis';
        dashboardStorage.get([keyOutbound], function(outboundData) {
            dashboardStorage.get([keyInbound], function(inboundData) {
                try {
                    let outAnalysis = readDashboardAnalysis(outboundData[keyOutbound]);
                    let inAnalysis = readDashboardAnalysis(inboundData[keyInbound]);
                    let outDates = outAnalysis ? getRouteAnalysisImportantDates(outAnalysis.date) : null;
                    let inDates = inAnalysis ? getRouteAnalysisImportantDates(inAnalysis.date) : null;
                    //Route index
                    let routeIndex: Record<string, number> = {};
                    if (outAnalysis && inAnalysis && outDates && inDates) {
                        let outAnalysisRecord = outDates.analysis && outAnalysis.date ? outAnalysis.date[outDates.analysis] : null;
                        let inAnalysisRecord = inDates.analysis && inAnalysis.date ? inAnalysis.date[inDates.analysis] : null;
                        if (outAnalysisRecord && outAnalysisRecord.data && inAnalysisRecord && inAnalysisRecord.data) {
                            let indexType = ['all', 'pax', 'cargo'];
                            indexType.forEach(function(type) {
                                let outIndex = getRouteAnalysisIndex(outAnalysisRecord.data, type);
                                let inIndex = getRouteAnalysisIndex(inAnalysisRecord.data, type);
                                if (outIndex && inIndex) {
                                    routeIndex[type] = Math.round((outIndex + inIndex) / 2);
                                }
                            });
                        }
                    }
                    //For Outbound
                    updateRouteAnalysisColumns(outAnalysis, outDates, routeIndex);
                    updateRouteAnalysisColumns(inAnalysis, inDates, routeIndex);
                } catch (error) {
                    console.error('[AES] Unable to render route analysis columns.', error);
                }
            });
        });
    }
}

function renderRouteManagementMessage(message: string) {
    $('#aes-div-routeManagement').remove();
    let divTable = $('<div id="aes-div-routeManagement"></div>').append($('<p class="warning"></p>').text(AESI18n.t(message)));
    $('#aes-div-dashboard-routeManagement').append(divTable);
}

function updateRouteAnalysisColumns(data: AESModel.DashboardAnalysis | null, dates: AESModel.DashboardAnalysisDates | null, routeIndex: Partial<Record<string, number>>) {

    if (data && dates && data.date) {
        let rowId = '#aes-row-' + data.origin + data.destination;

        if (dates.analysis && data.date[dates.analysis] && data.date[dates.analysis].data) {
            //Analysis date
            $(rowId + ' .aes-analysisDate').text(AES.formatDateString(dates.analysis) || '');

            //Pricing date
            if (dates.pricing) {
                $(rowId + ' .aes-pricingDate').text(AES.formatDateString(dates.pricing) || '');
            }

            //Pax Load
            $(rowId + ' .aes-paxLoad').empty().append(displayLoad(getRouteAnalysisLoad(data.date[dates.analysis].data, 'pax')));

            //Cargo Load
            $(rowId + ' .aes-cargoLoad').empty().append(displayLoad(getRouteAnalysisLoad(data.date[dates.analysis].data, 'cargo')));

            //All Load
            $(rowId + ' .aes-load').empty().append(displayLoad(getRouteAnalysisLoad(data.date[dates.analysis].data, 'all')));

            //PAX Index
            $(rowId + ' .aes-paxIndex').empty().append(displayIndex(getRouteAnalysisIndex(data.date[dates.analysis].data, 'pax')));

            //Cargo Index
            $(rowId + ' .aes-cargoIndex').empty().append(displayIndex(getRouteAnalysisIndex(data.date[dates.analysis].data, 'cargo')));

            //PAX Index
            $(rowId + ' .aes-index').empty().append(displayIndex(getRouteAnalysisIndex(data.date[dates.analysis].data, 'all')));

            if (dates.analysisOneBefore && data.date[dates.analysisOneBefore] && data.date[dates.analysisOneBefore].data) {
                //Previous analysis date
                $(rowId + ' .aes-analysisPreDate').text(AES.formatDateString(dates.analysisOneBefore) || '');

                //Pax Load Delta
                $(rowId + ' .aes-paxLoadDelta').empty().append(displayRouteAnalysisLoadDelta(data.date[dates.analysis].data, data.date[dates.analysisOneBefore].data, 'pax'));
                //Cargo Load Delta
                $(rowId + ' .aes-cargoLoadDelta').empty().append(displayRouteAnalysisLoadDelta(data.date[dates.analysis].data, data.date[dates.analysisOneBefore].data, 'cargo'));
                //All Load Delta
                $(rowId + ' .aes-loadDelta').empty().append(displayRouteAnalysisLoadDelta(data.date[dates.analysis].data, data.date[dates.analysisOneBefore].data, 'all'));

                //PAX Index Delta
                $(rowId + ' .aes-paxIndexDelta').empty().append(displayRouteAnalysisIndexDelta(data.date[dates.analysis].data, data.date[dates.analysisOneBefore].data, 'pax'));
                //Cargo Index Delta
                $(rowId + ' .aes-cargoIndexDelta').empty().append(displayRouteAnalysisIndexDelta(data.date[dates.analysis].data, data.date[dates.analysisOneBefore].data, 'cargo'));
                //PAX Index Delta
                $(rowId + ' .aes-indexDelta').empty().append(displayRouteAnalysisIndexDelta(data.date[dates.analysis].data, data.date[dates.analysisOneBefore].data, 'all'));
            }

            //Route Index
            if (routeIndex.pax !== undefined && routeIndex.pax !== null) {
                $(rowId + ' .aes-routeIndexPax').empty().append(displayIndex(routeIndex.pax));
            }
            if (routeIndex.cargo !== undefined && routeIndex.cargo !== null) {
                $(rowId + ' .aes-routeIndexCargo').empty().append(displayIndex(routeIndex.cargo));
            }
            if (routeIndex.all !== undefined && routeIndex.all !== null) {
                $(rowId + ' .aes-routeIndex').empty().append(displayIndex(routeIndex.all));
            }
            scheduleRouteManagementApplyFilter();
        }
    }

}

function displayRouteAnalysisLoadDelta(dataCurrent: AESModel.DashboardAnalysis['date'][string]['data'], dataPrevious: AESModel.DashboardAnalysis['date'][string]['data'], type: string) {
    let load = getRouteAnalysisLoad(dataCurrent, type);
    let preLoad = getRouteAnalysisLoad(dataPrevious, type);
    if (load !== undefined && load !== null && preLoad !== undefined && preLoad !== null) {
        let diff = load - preLoad;
        let span = $('<span></span>');
        if (diff > 0) {
            span.addClass('good').text('+' + diff + "%");
            return span;
        }
        if (diff < 0) {
            span.addClass('bad').text(diff + "%");
            return span;
        }
        span.addClass('warning').text(diff + "%");
        return span;
    }
    return $();
}

function displayRouteAnalysisIndexDelta(dataCurrent: AESModel.DashboardAnalysis['date'][string]['data'], dataPrevious: AESModel.DashboardAnalysis['date'][string]['data'], type: string) {
    let index = getRouteAnalysisIndex(dataCurrent, type);
    let preIndex = getRouteAnalysisIndex(dataPrevious, type);
    if (index !== undefined && index !== null && preIndex !== undefined && preIndex !== null) {
        let diff = index - preIndex;
        let span = $('<span></span>');
        if (diff > 0) {
            span.addClass('good').text('+' + diff);
            return span;
        }
        if (diff < 0) {
            span.addClass('bad').text(diff);
            return span;
        }
        span.addClass('warning').text(diff);
        return span;
    }
    return $();
}

function getRouteAnalysisLoad(data: AESModel.DashboardAnalysis['date'][string]['data'], type: string) {
    if (!data) {
        return;
    }
    let cmp: AESModel.Cabin[] = [];
    switch (type) {
        case 'all':
            cmp = ['Y', 'C', 'F', 'Cargo'];
            break;
        case 'pax':
            cmp = ['Y', 'C', 'F'];
            break;
        case 'cargo':
            cmp = ['Cargo'];
            break;
        default:
            // code block
    }
    let cap = 0, bkd = 0;
    cmp.forEach(function(comp) {
        if (data[comp] && data[comp].valid) {
            cap += data[comp].totalCap;
            bkd += data[comp].totalBkd;
        }
    });
    if (cap) {
        return Math.round(bkd / cap * 100);
    }
    if (type == 'pax') {
        return null;
    }
    return 0;
}

function displayLoad(load: number | null | undefined) {
    if (load !== undefined && load !== null) {
        let span = $('<span></span>');
        if (load >= 70) {
            span.addClass('good').text(load + "%");
            return span;
        }
        if (load < 40) {
            span.addClass('bad').text(load + "%");
            return span;
        }
        span.addClass('warning').text(load + "%");
        return span;
    }
    return $();
}

function getRouteAnalysisIndex(data: AESModel.DashboardAnalysis['date'][string]['data'], type: string) {
    if (!data) {
        return;
    }
    let cmp: AESModel.Cabin[] = [];
    let index = 0;
    switch (type) {
        case 'all':
            cmp = ['Y', 'C', 'F', 'Cargo'];
            break;
        case 'pax':
            cmp = ['Y', 'C', 'F'];
            break;
        case 'cargo':
            cmp = ['Cargo'];
            break;
        default:
            cmp = [];
            break;
    }
    if (cmp) {
        //Multi index
        let count = 0;
        cmp.forEach(function(comp) {
            if (data[comp] && data[comp].valid) {
                index += data[comp].index;
                count++;
            }
        });
        if (index) {
            return Math.round(index / count);
        }
    }
}

function getRouteAnalysisImportantDates(dates: AESModel.DashboardAnalysis['date']) {
    //Get latest analysis and pricing date
    let latest = {
        analysis: '',
        pricing: '',
        analysisOneBefore: '',
        pricingOneBefore: ''
    }
    if (!dates) {
        return latest;
    }
    let analysisDates = [];
    let pricingDates = []
    for (let date in dates) {
        if (Number.isInteger(parseInt(date))) {
            if (dates[date].pricingUpdated) {
                pricingDates.push(date);
            }
            analysisDates.push(date);
        }
    }
    analysisDates.reverse();
    pricingDates.reverse();
    if (analysisDates.length) {
        latest.analysis = analysisDates[0];
        if (analysisDates[1]) {
            latest.analysisOneBefore = analysisDates[1];
        }
    }
    if (pricingDates.length) {
        latest.pricing = pricingDates[0];
        if (pricingDates[1]) {
            latest.pricingOneBefore = pricingDates[1];
        }
    }
    return latest;
}

function displayIndex(index: number | null | undefined) {
    if (index == null) return $('<span></span>');
    let span = $('<span></span>');
    if (index >= 90) {
        return span.addClass('good').text(index);
    }
    if (index <= 50) {
        return span.addClass('bad').text(index);
    }
    return span.addClass('warning').text(index);
}

function displayIndexChange(index: number) {
    if (index > 0) {
        return ' (<span class="good">+' + index + '</span>)';
    }
    if (index < 0) {
        return ' (<span class="bad">' + index + '</span>)';
    }
    return ' (<span class="warning">' + index + '</span>)';
}
//Display General
function displayGeneral() {
    dashboardRevision++;
    let mainDiv = $("#aes-div-dashboard");
    mainDiv.empty();

    //Table
    //Head cells
    let th1 = $(AESI18n.html('<th>Area</th>'));
    let th2 = $(AESI18n.html('<th>Status</th>'));
    let th3 = $(AESI18n.html('<th>Action</th>'));
    let headRow = $('<tr></tr>').append(th1, th2, th3);
    let thead = $('<thead></thead>').append(headRow);
    //Body cells
    let tbody = $('<tbody></tbody>');
    generalAddScheduleRow(tbody);
    generalAddPersonnelManagementRow(tbody);


    let table = $('<table class="table table-bordered table-striped table-hover"></table>').append(thead, tbody);
    //Build layout
    let divTable = $('<div class="as-table-well"></div>').append(table);
    let title = $('<h3></h3>').text(AESI18n.t('General'));
    let div = $('<div id="aes-div-dashboard-general" class="as-panel"></div>').append(divTable);
    mainDiv.append(title, div);
}

//Display Competitor Monitoring
function displayCompetitorMonitoring() {
    dashboardRevision++;
    //Div
    let div = $('<div id="aes-div-dashboard-competitorMonitoring" class="as-panel"></div>').append(AESI18n.html('<p class="warning">Loading competitor monitoring data...</p>'));

    //Check Competitor Monitoring Settings
    ensureCompetitorMonitoringSettings();

    //Display airlines table
    displayCompetitorMonitoringAirlinesTable(div);

    let mainDiv = $("#aes-div-dashboard");
    //Build layout
    mainDiv.empty();
    let title = $('<h3></h3>').text(AESI18n.t('Competitor Monitoring'));
    mainDiv.append(title, div);

}

function getLatestDateKeys(data: object | null, limit: number) {
    let latest: string[] = [];
    if (!data || typeof data != 'object') {
        return latest;
    }

    for (let date in data) {
        latest.push(date);
        latest.sort(function(a, b) { return Number(b) - Number(a) });
        if (latest.length > limit) {
            latest.pop();
        }
    }

    return latest;
}

function buildCompetitorRow(value: AESModel.DashboardCompetitor, compAirlinesSchedule: Record<string, AESModel.DashboardSchedule>): AESModel.DashboardRow {
    const getStoredDateRecord = <T>(data: Record<string,T>, date: string): T | null => data && date && data[date] ? data[date] : null;
                let data: AESModel.DashboardRow = {};
                //Airline
                data.airlineId = value.id;
                data.competitorMonitoringKey = value.key;
                //All Tab0 Columns
                let dates = getLatestDateKeys(value.tab0, 2);
                let overviewCurrent = getStoredDateRecord(value.tab0, dates[0]);
                let overviewPrevious = getStoredDateRecord(value.tab0, dates[1]);
                if (overviewCurrent) {
                    data.airlineId = overviewCurrent.id || data.airlineId;
                    data.airlineCode = overviewCurrent.code;
                    data.airlineName = overviewCurrent.displayName;
                    data.overviewDate = AES.formatDateString(dates[0]);
                    data.overviewRating = overviewCurrent.rating;
                    data.overviewTotalPax = overviewCurrent.pax;
                    data.overviewTotalCargo = overviewCurrent.cargo;
                    data.overviewStations = overviewCurrent.stations;
                    data.overviewFleet = overviewCurrent.fleet;
                    data.overviewStaff = overviewCurrent.employees;
                    //If previous date exists
                    if (overviewPrevious) {
                        data.overviewPreDate = AES.formatDateString(dates[1]);
                        data.overviewRatingDelta = getDelta(getRatingNr(data.overviewRating), getRatingNr(overviewPrevious.rating));
                        data.overviewTotalPaxDelta = getDelta(data.overviewTotalPax, overviewPrevious.pax);
                        data.overviewTotalCargoDelta = getDelta(data.overviewTotalCargo, overviewPrevious.cargo);
                        data.overviewStationsDelta = getDelta(data.overviewStations, overviewPrevious.stations);
                        data.overviewFleetDelta = getDelta(data.overviewFleet, overviewPrevious.fleet);
                        data.overviewStaffDelta = getDelta(data.overviewStaff, overviewPrevious.employees);
                    }
                }
                //All Tab2 Columns
                dates = getLatestDateKeys(value.tab2, 2);
                let factsCurrent = getStoredDateRecord(value.tab2, dates[0]);
                let factsPrevious = getStoredDateRecord(value.tab2, dates[1]);
                if (factsCurrent) {
                    data.fafWeek = AES.formatDateStringWeek(String(factsCurrent.week || ''));
                    data.fafAirportsServed = factsCurrent.airportsServed;
                    data.fafOperatedFlights = factsCurrent.operatedFlights;
                    data.fafSeatsOffered = factsCurrent.seatsOffered;
                    data.fafsko = factsCurrent.sko;
                    data.fafCargoOffered = factsCurrent.cargoOffered;
                    data.faffko = factsCurrent.fko;
                    //If previous date exists
                    if (factsPrevious) {
                        data.fafWeekPre = AES.formatDateStringWeek(String(factsPrevious.week || ''));
                        data.fafAirportsServedDelta = getDelta(data.fafAirportsServed, factsPrevious.airportsServed);
                        data.fafOperatedFlightsDelta = getDelta(data.fafOperatedFlights, factsPrevious.operatedFlights);
                        data.fafSeatsOfferedDelta = getDelta(data.fafSeatsOffered, factsPrevious.seatsOffered);
                        data.fafskoDelta = getDelta(data.fafsko, factsPrevious.sko);
                        data.fafCargoOfferedDelta = getDelta(data.fafCargoOffered, factsPrevious.cargoOffered);
                        data.faffkoDelta = getDelta(data.faffko, factsPrevious.fko);
                    }
                }
                //Schedule Columns
                let scheduleData = compAirlinesSchedule[String(data.airlineId)];
                if (scheduleData && scheduleData.date) {
                    dates = getLatestDateKeys(scheduleData.date, 2);
                    let scheduleCurrent = getStoredDateRecord(scheduleData.date, dates[0]);
                    let schedulePrevious = getStoredDateRecord(scheduleData.date, dates[1]);
                    if (scheduleCurrent && Array.isArray(scheduleCurrent.schedule)) {
                        let hubs: Record<string, number> = {};
                        //For display
                        data.scheduleDate = AES.formatDateString(dates[0]);
                        //For table
                        data.scheduleDateUse = dates[0];
                        data.scheduleCargoFreq = 0;
                        data.schedulePAXFreq = 0;
                        data.scheduleFltNr = 0;
                        scheduleCurrent.schedule.forEach(function(schedule) {
                            if (!schedule || !schedule.od || !schedule.flightNumber) {
                                return;
                            }
                            //Hubs
                            let hub = schedule.od.slice(0, 3);
                            if (hubs[hub]) {
                                hubs[hub]++;
                            } else {
                                hubs[hub] = 1;
                            }
                            for (let flight in schedule.flightNumber) {
                                let flightData = schedule.flightNumber[flight];
                                if (!flightData || typeof flightData != 'object') {
                                    continue;
                                }
                                //Cargo Freq
                                data.scheduleCargoFreq = Number(data.scheduleCargoFreq || 0) + (Number(flightData.cargoFreq) || 0);
                                //Pax Freq
                                data.schedulePAXFreq = Number(data.schedulePAXFreq || 0) + (Number(flightData.paxFreq) || 0);
                                //Flight nr
                                data.scheduleFltNr = Number(data.scheduleFltNr || 0) + 1;
                            }
                        });
                        //Total Frequency
                        data.scheduleTotalFreq = data.schedulePAXFreq + data.scheduleCargoFreq;
                        //Hubs
                        let hubArray: Array<[string, number]> = [];
                        for (let hub in hubs) {
                            hubArray.push([hub, hubs[hub]]);
                        }
                        hubArray.sort(function(a, b) {
                            return b[1] - a[1];
                        });
                        data.scheduleHubs = hubArray.map(hub => hub[0] + ' (' + hub[1] + ')').join(', ');

                        //Previous schedule data
                        if (schedulePrevious && Array.isArray(schedulePrevious.schedule)) {
                            data.scheduleDatePre = AES.formatDateString(dates[1]);
                            data.scheduleCargoFreqPre = 0;
                            data.schedulePAXFreqPre = 0;
                            data.scheduleFltNrPre = 0;
                            schedulePrevious.schedule.forEach(function(schedule) {
                                if (!schedule || !schedule.od || !schedule.flightNumber) {
                                    return;
                                }
                                //Hubs
                                let hub = schedule.od.slice(0, 3);
                                if (hubs[hub]) {
                                    hubs[hub]++;
                                } else {
                                    hubs[hub] = 1;
                                }
                                for (let flight in schedule.flightNumber) {
                                    let flightData = schedule.flightNumber[flight];
                                    if (!flightData || typeof flightData != 'object') {
                                        continue;
                                    }
                                    //Cargo Freq
                                    data.scheduleCargoFreqPre = Number(data.scheduleCargoFreqPre || 0) + (Number(flightData.cargoFreq) || 0);
                                    //Pax Freq
                                    data.schedulePAXFreqPre = Number(data.schedulePAXFreqPre || 0) + (Number(flightData.paxFreq) || 0);
                                    //Flight nr
                                    data.scheduleFltNrPre = Number(data.scheduleFltNrPre || 0) + 1;
                                }
                            });
                            //Total Frequency
                            data.scheduleTotalFreqPre = data.schedulePAXFreqPre + data.scheduleCargoFreqPre;
                            //Delta Columns
                            data.scheduleFltNrDelta = getDelta(data.scheduleFltNr, data.scheduleFltNrPre);
                            data.schedulePAXFreqDelta = getDelta(data.schedulePAXFreq, data.schedulePAXFreqPre);
                            data.scheduleCargoFreqDelta = getDelta(data.scheduleCargoFreq, data.scheduleCargoFreqPre);
                            data.scheduleTotalFreqDelta = getDelta(data.scheduleTotalFreq, data.scheduleTotalFreqPre);
                        }
                    }
                }
    return data;
}

function displayCompetitorMonitoringAirlinesTable(div: JQuery) {
    let compAirlines: AESModel.DashboardCompetitor[] = [];
    let compAirlinesSchedule: Record<string, AESModel.DashboardSchedule> = {};
    let indexKey = AES.getCompetitorMonitoringIndexKey(server, airline.id);
    let migrationFlagKey = server + ':' + airline.id + ':ownerIndexV1';
    $('#aes-div-dashboard').off('.aesCompetitorMonitoring');

    let deduplicateCompetitorAirlines = function() {
        let seen: Record<string, boolean> = {};
        compAirlines = compAirlines.filter(function(compAirline) {
            if (!compAirline || !compAirline.id) {
                return false;
            }
            let id = String(compAirline.id);
            if (seen[id]) {
                return false;
            }
            seen[id] = true;
            return true;
        });
    };

    let saveCompetitorMonitoringIndex = function() {
        deduplicateCompetitorAirlines();
        let competitorIds = compAirlines.map(function(compAirline) {
            return String(compAirline.id);
        }).filter(function(id, position, ids) {
            return ids.indexOf(id) == position;
        });
        dashboardStorage.set({ [indexKey]: competitorIds }, function() {});
    };

    let removeCompetitorFromIndex = function(competitorId: string) {
        dashboardStorage.get({ [indexKey]: [] }, function(result) {
            let competitorIds = Array.isArray(result[indexKey]) ? result[indexKey].map(String) : [];
            competitorIds = competitorIds.filter(function(id) {
                return id != String(competitorId);
            });
            dashboardStorage.set({ [indexKey]: competitorIds }, function() {});
        });
    };

    let renderCompetitorMonitoringError = function(message: string, error: unknown) {
        if (error) {
            console.error('[AES] Unable to render competitor monitoring dashboard.', error);
        }
        div.empty().append($('<p class="warning"></p>').text(AESI18n.t(message)));
    };

    let getStoredDateRecord = function<T>(data: Record<string, T>, date: string): T | null {
        return data && date && data[date] ? data[date] : null;
    };

    let loadSchedulesAndDisplayTable = function() {
        deduplicateCompetitorAirlines();
        let scheduleKeys = compAirlines.map(function(compAirline) {
            return server + compAirline.id + 'schedule';
        });

        let displayTable = function(scheduleItems: Record<string, unknown>) {
            try {
                div.empty();
                for (let key in scheduleItems) {
                    const schedule = readDashboardSchedule(scheduleItems[key]);
                    if (schedule && schedule.type === 'schedule' && schedule.server === server) {
                        compAirlinesSchedule[schedule.airline.id] = schedule;
                    }
                }

                let tableData: AESModel.DashboardRow[] = [];
                if (compAirlines.length) {
                    compAirlines.forEach(function myFunction(value) {
                if (!value || !value.id) {
                    return;
                }
                const data = buildCompetitorRow(value,compAirlinesSchedule);
                tableData.push(data);

            });
            }

            let tableColumns = settings.competitorMonitoring.tableColumns.filter(function(col) {
                return col.headGroup != 'Actions';
            }).map(function(col) {
                return {
                    category: col.headGroup,
                    title: col.text,
                    data: col.field,
                    className: 'aes-' + col.field,
                    visible: col.visible,
                    sortable: 1,
                    number: col.number,
                    filterable: col.headGroup != 'Actions'
                };
            });

            if (!compAirlines.length) {
                let divRow = $('<div class="row aes-dashboard-controls"></div>').append(
                    displayCompetitorMonitoringAirlinesTableOptions(),
                    displayCompetitorMonitoringAirlinesTableFilters(null, tableColumns),
                    displayCompetitorMonitoringAirlinesTableColumns()
                );
                div.append(divRow, AESI18n.html('<p><span class="warning">No airlines marked for competitor monitoring. Open airline info page to mark airline for tracking.</span></p>'));
                return;
            }

            let table = buildDashboardTable({
                tableId: 'aes-table-competitorMonitoring',
                columns: tableColumns,
                data: tableData,
                selectable: true,
                footer: false,
                rowId: function(row) {
                    return 'aes-compMon-row-' + row.airlineId;
                }
            });
            settings.competitorMonitoring.filter = normalizeDashboardFilters(settings.competitorMonitoring.filter || [], tableColumns, 'data', 'title');
            applyDashboardTableFilters(table.table, settings.competitorMonitoring.filter || [], tableColumns, 'data');
            let divRow = $('<div class="row aes-dashboard-controls"></div>').append(
                displayCompetitorMonitoringAirlinesTableOptions(table.table, compAirlinesSchedule, div, removeCompetitorFromIndex, tableColumns),
                displayCompetitorMonitoringAirlinesTableFilters(table.table, tableColumns),
                displayCompetitorMonitoringAirlinesTableColumns()
            );
            div.append(divRow, table.tableWell);

            } catch (error) {
                renderCompetitorMonitoringError('Unable to load competitor monitoring data. Refresh the data from competitor airline pages.', error);
            }
        };

        if (scheduleKeys.length) {
            dashboardStorage.get(scheduleKeys, displayTable);
        } else {
            displayTable({});
        }
    };

    let loadFromIndex = function(competitorIds: string[]) {
        competitorIds = competitorIds.map(String).filter(function(id, position, ids) {
            return ids.indexOf(id) == position;
        });
        let competitorKeys = competitorIds.map(function(competitorId: string) {
            return AES.getCompetitorMonitoringKey(server, airline.id, competitorId);
        });

        if (!competitorKeys.length) {
            migrateLegacyCompetitorMonitoringData();
            return;
        }

        dashboardStorage.get(competitorKeys, function(items) {
            competitorKeys.forEach(function(key) {
                let compData = readDashboardCompetitor(items[key]);
                if (compData && compData.type == 'competitorMonitoring' && compData.server == server && compData.ownerId == airline.id && compData.tracking) {
                    compAirlines.push(compData);
                }
            });
            if (compAirlines.length != competitorKeys.length) {
                migrateLegacyCompetitorMonitoringData();
                return;
            }
            saveCompetitorMonitoringIndex();
            loadSchedulesAndDisplayTable();
        });
    };

    function mergeMigratedCompetitor(legacy: unknown, existing: unknown, key: string) {
        const old = AES.isRecord(legacy) ? legacy : {};
        const current = AES.isRecord(existing) ? existing : {};
        return {...old, ...current, key, ownerId:airline.id, ownerAirline:airline,
            tab0:{...(AES.isRecord(old.tab0) ? old.tab0 : {}), ...(AES.isRecord(current.tab0) ? current.tab0 : {})},
            tab2:{...(AES.isRecord(old.tab2) ? old.tab2 : {}), ...(AES.isRecord(current.tab2) ? current.tab2 : {})}};
    }

    let migrateLegacyCompetitorMonitoringData = function() {
        dashboardStorage.get(null, function(items) {
            let legacyKeysToRemove: string[] = [];
            let migratedCompetitorData: Record<string, unknown> = {};

            //Get data
            for (let key in items) {
                let compData = readDashboardCompetitor(items[key]);
                if (compData && compData.server === server) {
                    if (!compData.ownerId && compData.id && airline.id) {
                        const newKey = AES.getCompetitorMonitoringKey(server, airline.id, compData.id);
                        compData = {
                            ...compData,
                            key: newKey,
                            ownerId: airline.id,
                            ownerAirline: airline
                        };
                        migratedCompetitorData[newKey] = mergeMigratedCompetitor(items[key], items[newKey], newKey);
                        compData = readDashboardCompetitor(migratedCompetitorData[newKey])!;
                        if (key != newKey) {
                            legacyKeysToRemove.push(key);
                        }
                    }

                    if (compData.ownerId == airline.id && compData.id && compData.tracking) {
                        const expectedKey = AES.getCompetitorMonitoringKey(server, airline.id, compData.id);
                        if (compData.key != expectedKey) {
                            compData = {
                                ...compData,
                                key: expectedKey
                            };
                            migratedCompetitorData[expectedKey] = mergeMigratedCompetitor(items[key], items[expectedKey], expectedKey);
                            if (key != expectedKey) {
                                legacyKeysToRemove.push(key);
                            }
                        }
                        compAirlines.push(compData);
                    }
                }
            }

            const finishMigration = () => {
            saveCompetitorMonitoringIndex();
            settings.competitorMonitoring.migrationFlags = settings.competitorMonitoring.migrationFlags || {};
            settings.competitorMonitoring.migrationFlags[migrationFlagKey] = 1;
            updateDashboardSettings(function(currentSettings) {
                if (!currentSettings.competitorMonitoring || typeof currentSettings.competitorMonitoring != 'object' || Array.isArray(currentSettings.competitorMonitoring)) {
                    currentSettings.competitorMonitoring = {tableColumns: [], filter: []};
                }
                currentSettings.competitorMonitoring.tableColumns = settings.competitorMonitoring.tableColumns;
                currentSettings.competitorMonitoring.filter = settings.competitorMonitoring.filter;
                currentSettings.competitorMonitoring.migrationFlags = settings.competitorMonitoring.migrationFlags;
            }, function(updatedSettings) {
                settings = updatedSettings;
                ensureCompetitorMonitoringSettings();
                loadSchedulesAndDisplayTable();
            });
            };
            if (Object.keys(migratedCompetitorData).length) {
                dashboardStorage.set(migratedCompetitorData, () => {
                    if (legacyKeysToRemove.length) dashboardStorage.remove(legacyKeysToRemove, finishMigration);
                    else finishMigration();
                });
            } else finishMigration();

        });
    };

    dashboardStorage.get([indexKey], function(result) {
        if (Array.isArray(result[indexKey])) {
            loadFromIndex(result[indexKey]);
        } else {
            migrateLegacyCompetitorMonitoringData();
        }
    });
}

function displayCompetitorMonitoringAirlineScheduleTable(mainDiv: JQuery, scheduleData: AESModel.DashboardSchedule, data: AESModel.DashboardRow) {
    mainDiv.hide();
    //Build schedule rows
    let rows: AESModel.DashboardRow[] = [];
    let table: JQuery | undefined;
    if (data.scheduleDateUse) {
        let columns = [
            {
                category: AESI18n.t('Schedule'),
                title: AESI18n.t('Origin'),
                data: 'schedOrigin',
                className: 'aes-comp-sched-schedOrigin',
                visible: 1,
                sortable: 1,
                number: 0,
	      },
            {
                category: AESI18n.t('Schedule'),
                title: AESI18n.t('Destination'),
                data: 'schedDestination',
                className: 'aes-comp-sched-schedDestination',
                visible: 1,
                sortable: 1,
                number: 0,
	      },
            {
                category: AESI18n.t('Schedule'),
                title: AESI18n.t('Hub'),
                data: 'schedHub',
                className: 'aes-comp-sched-schedHub',
                visible: 1,
                sortable: 1,
                number: 0,
	      },
            {
                category: AESI18n.t('Schedule'),
                title: 'OD',
                data: 'schedOd',
                className: 'aes-comp-sched-schedOd',
                visible: 1,
                sortable: 1,
                number: 0,
	      },
            {
                category: AESI18n.t('Schedule'),
                title: AESI18n.t('Direction'),
                data: 'schedDir',
                className: 'aes-comp-sched-schedDir',
                visible: 1,
                sortable: 1,
                number: 0,
	      },
            {
                category: AESI18n.t('Schedule'),
                title: AESI18n.t('# of flight numbers'),
                data: 'schedFltNr',
                className: 'aes-comp-sched-schedFltNr',
                visible: 1,
                sortable: 1,
                number: 1,
	      },
            {
                category: AESI18n.t('Schedule'),
                title: AESI18n.t('PAX frequency'),
                data: 'schedPaxFreq',
                className: 'aes-comp-sched-schedPaxFreq',
                visible: 1,
                sortable: 1,
                number: 1,
	      },
            {
                category: AESI18n.t('Schedule'),
                title: AESI18n.t('Cargo frequency'),
                data: 'schedCargoFreq',
                className: 'aes-comp-sched-schedCargoFreq',
                visible: 1,
                sortable: 1,
                number: 1,
	      },
            {
                category: AESI18n.t('Schedule'),
                title: AESI18n.t('Total Frequency'),
                data: 'schedTotalFreq',
                className: 'aes-comp-sched-schedTotalFreq',
                visible: 1,
                sortable: 1,
                number: 1,
	      }
	    ];
        scheduleData.date[String(data.scheduleDateUse)].schedule.forEach(function(od) {
            let fltNr = 0;
            let paxFreq = 0;
            let cargoFreq = 0;
            for (let flight in od.flightNumber) {
                cargoFreq += od.flightNumber[flight].cargoFreq,
                    paxFreq += od.flightNumber[flight].paxFreq,
                    fltNr++;
            }
            let totalFreq = cargoFreq + paxFreq;
            //hub
            let hub = od.od.slice(0, 3);
            let cellValue = {
                schedOrigin: od.origin,
                schedDestination: od.destination,
                schedOd: od.od,
                schedDir: od.direction,
                schedFltNr: fltNr,
                schedPaxFreq: paxFreq,
                schedCargoFreq: cargoFreq,
                schedTotalFreq: totalFreq,
                schedHub: hub
            };
            rows.push(cellValue);
        });
        table = buildDashboardTable({
            tableId: 'aes-table-competitorMonitoring-airline-schedule',
            columns: columns,
            data: rows,
            footer: false
        }).table;
    } else {

    }

    //Build layout
    if (!table) {
        table = $('<table id="aes-table-competitorMonitoring-airline-schedule" class="table table-bordered table-striped table-hover"></table>').append(AESI18n.html('<tbody><tr><td><span class="warning">No schedule found</span></td></tr></tbody>'));
    }
    let tableWell = $('<div style="overflow-x:auto;" class="as-table-well"></div>').append(table);
    let button = $(AESI18n.html('<button type="button" class="btn btn-default">Back to overview</button>'));
    let panelDiv = $('<div class="as-panel"></div>').append(button, tableWell);
    let heading = $('<h4></h4>').text(AESI18n.t("{0} {1} schedule", {"0": data.airlineName, "1": data.airlineCode}));
    let div = $('<div id="aes-compMonitor-schedule"></div>').append(heading, panelDiv);
    mainDiv.after(div);
    //Button clicks
    button.click(function() {
        div.remove();
        mainDiv.show();
    });
}

function displayCompetitorMonitoringAirlinesTableColumns() {
    let visibleCount = settings.competitorMonitoring.tableColumns.filter(function(col) {
        return col.headGroup != 'Actions';
    }).filter(function(col) {
        return col.visible;
    }).length;
    let picker = buildDashboardColumnsPicker(settings.competitorMonitoring.tableColumns.filter(function(col) {
        return col.headGroup != 'Actions';
    }), {
        groupField: 'headGroup',
        labelField: 'text',
        valueField: 'field',
        visibleField: 'visible',
        onChange: function(col, checked) {
            col.visible = checked ? 1 : 0;
            const currentColumn = settings.competitorMonitoring.tableColumns.find(column => column.field === col.field);
            if (currentColumn) currentColumn.visible = checked ? 1 : 0;
            updateDashboardSettings(function(currentSettings) {
                currentSettings.competitorMonitoring.tableColumns = settings.competitorMonitoring.tableColumns;
            }, function(updatedSettings) {
                settings = updatedSettings;
                displayCompetitorMonitoring();
            });
        }
    });
    let div = $('<div class="col-md-4"></div>').append(
        buildDashboardControlPanel('Columns', AESI18n.t('{0} shown', {0:visibleCount}), picker, false)
    );
    return div;
}

function displayCompetitorMonitoringAirlinesTableFilters(table: JQuery | null, columns: AESModel.DashboardColumn[]) {
    let normalizedFilters = normalizeDashboardFilters(settings.competitorMonitoring.filter || [], columns, 'data', 'title');
    settings.competitorMonitoring.filter = normalizedFilters;
    let div = $('<div class="col-md-4"></div>').append(buildDashboardFilterPanel({
        filters: normalizedFilters,
        columns: columns,
        valueField: 'data',
        labelField: 'title',
        onApply: function(filter, status) {
            status.removeClass('good bad warning').addClass('warning').text(AESI18n.t('Saving...'));
            settings.competitorMonitoring.filter = filter;
            updateDashboardSettings(function(currentSettings) {
                currentSettings.competitorMonitoring.filter = filter;
            }, function(updatedSettings) {
                settings = updatedSettings;
                if (!table) {
                    status.removeClass('good bad warning').addClass('good').text(AESI18n.t('Saved'));
                    return;
                }
                status.removeClass('good bad warning').addClass('warning').text(AESI18n.t('Filtering...'));
                applyDashboardTableFilters(table, filter, columns, 'data');
                status.removeClass('good bad warning').addClass('good').text(AESI18n.t('Done'));
            });
        }
    }));
    return div;
}

function displayCompetitorMonitoringAirlinesTableOptions(table?: JQuery, compAirlinesSchedule: Record<string, AESModel.DashboardSchedule> = {}, mainDiv: JQuery = $(), removeCompetitorFromIndex: (id: string) => void = () => {}, columns: AESModel.DashboardColumn[] = []) {
    let actions = $('<div class="btn-group aes-dashboard-control-actions"></div>');
    let openAirlineBtn = $(AESI18n.html('<button type="button" class="btn btn-default">Open airline page</button>'));
    let showScheduleBtn = $(AESI18n.html('<button type="button" class="btn btn-default">Show airline schedule</button>'));
    let removeBtn = $(AESI18n.html('<button type="button" class="btn btn-default aes-dashboard-confirm-action">Remove airline</button>'));
    let reloadBtn = $(AESI18n.html('<button type="button" class="btn btn-default">Reload table</button>'));
    const refreshBtn = $(AESI18n.html('<button type="button" class="btn btn-default">Refresh selected data</button>'));
    const actionContent = $('<div></div>').append(actions);
    const feedback = AESRead.feedback(actionContent);
    const changesBtn=$(AESI18n.html('<button type="button" class="btn btn-default" title="Select one airline to compare saved schedules">View changes</button>')).prop('disabled',true);
    actions.append(openAirlineBtn,refreshBtn,showScheduleBtn,changesBtn,removeBtn,reloadBtn);
    table?.on('click.aesScheduleDiff change.aesScheduleDiff', 'input',()=>changesBtn.prop('disabled',getSelectedCompetitorRows(table).length!==1));
    changesBtn.on('click',async()=>{
        if (!table) return;
        const rows=getSelectedCompetitorRows(table);
        if (rows.length!==1) return;
        const current=AESRead.context(), revision=dashboardRevision;
        changesBtn.prop('disabled',true);
        try {
            const key=server+rows[0].airlineId+'schedule';
            const data=await chrome.storage.local.get(key);
            if (current() && revision===dashboardRevision) AESScheduleDiff.open(data[key],String(rows[0].airlineName || rows[0].airlineId),changesBtn[0]);
        } catch(error) {if(current()) feedback.show('Unable to load schedule changes.','bad',String(error));}
        finally {if(current()) changesBtn.prop('disabled',getSelectedCompetitorRows(table).length!==1);}
    });
    refreshBtn.prop('disabled',!table);
    refreshBtn.on('click',async () => {
        if (!table || refreshBtn.prop('disabled')) return;
        const rows=getSelectedCompetitorRows(table);
        if (!rows.length){feedback.show('Select airlines first.','warning');return;}
        const revision=dashboardRevision, context=AESRead.context();
        const current=()=>context() && revision===dashboardRevision;
        const controls = actions.find('button').toArray();
        const disabled = controls.map(control=>$(control).prop('disabled'));
        controls.forEach(control=>$(control).prop('disabled',true));
        let complete=0,failed=0;
        const errors: string[] = [];
        for (const row of rows) {
            if (!current()) break;
            try {
                await AESRead.collectCompetitor({id:String(row.airlineId),name:'',displayName:String(row.airlineName || ''),code:String(row.airlineCode || '')},
                    message=>{if(current())feedback.show((complete+failed+1)+'/'+rows.length+': '+message,'warning');},current);
                await refreshRow(row);
                complete++;
            } catch (error) {failed++;errors.push(String(row.airlineName || row.airlineId)+': '+String(error instanceof Error ? error.message : error));}
        }
        if(current()){
            controls.forEach((control,i)=>$(control).prop('disabled',disabled[i]));
            feedback.show(AESI18n.t('Updated {0}, failed {1}.', {0:complete,1:failed}),failed ? 'warning' : 'good',errors.join('\n'));
            if(!failed) feedback.settle('Data updated just now.',current);
        }
        async function refreshRow(row: AESModel.DashboardRow) {
            const id=String(row.airlineId), key=String(row.competitorMonitoringKey), scheduleKey=server+id+'schedule';
            const stored=await chrome.storage.local.get([key,scheduleKey]);
            if(!current()) return;
            const competitor=readDashboardCompetitor(stored[key]);
            if(!competitor) throw new Error(AESI18n.t("Saved data could not be refreshed. Retry collection."));
            const schedule=readDashboardSchedule(stored[scheduleKey]);
            if(schedule) compAirlinesSchedule[id]=schedule;
            const data=buildCompetitorRow(competitor,compAirlinesSchedule);
            const element=$('#aes-compMon-row-'+id,table);
            if(!element.length) return;
            dashboardRows.set(element[0],data);
            columns.filter(column=>column.visible).forEach(column=>{
                element.children('.'+getDashboardColumnClass('',column)).text(String(data[column.data] ?? ''));
            });
            applyDashboardTableFilters(table!,settings.competitorMonitoring.filter || [],columns,'data');
            const sort = table!.data('aesSort');
            if (sort) AESDashboardTable.sort(table!,sort.columnClass,sort.number,sort.ascending);
        }
    });
    if (!table) {
        openAirlineBtn.prop('disabled', true);
        showScheduleBtn.prop('disabled', true);
        removeBtn.prop('disabled', true);
    }
    let optionsDiv = $('<div class="col-md-4"></div>').append(
        buildDashboardControlPanel('Actions', '', actionContent, true)
    );

    openAirlineBtn.click(function() {
        if (!table) {
            return;
        }
        queueDashboardPages(getSelectedCompetitorRows(table).slice(0, 10).map(row => '/app/info/enterprises/' + row.airlineId), openAirlineBtn[0]);
    });

    showScheduleBtn.click(function() {
        if (!table) {
            return;
        }
        let rows = getSelectedCompetitorRows(table);
        if (!rows.length || !compAirlinesSchedule[String(rows[0].airlineId)]) {
            return;
        }
        displayCompetitorMonitoringAirlineScheduleTable(mainDiv, compAirlinesSchedule[String(rows[0].airlineId)], rows[0]);
    });

    removeBtn.click(function() {
        if (!table) {
            return;
        }
        let btn = $(this);
        let rows = getSelectedCompetitorRows(table);
        if (!rows.length) {
            btn.removeClass('btn-warning').addClass('btn-default').text(AESI18n.t('Select airline first')).delay(900).queue(function(next) {
                $(this).text(AESI18n.t('Remove airline'));
                next();
            });
            return;
        }
        if (!btn.data('confirm')) {
            btn.data('confirm', true).removeClass('btn-default').addClass('btn-warning').text(AESI18n.t("Confirm remove {0}", {"0": rows.length}));
            return;
        }

        let keys = rows.map(function(rowData) {
            return String(rowData.competitorMonitoringKey || '');
        });
        dashboardStorage.get(keys, function(compMonitoringData) {
            let updates: Record<string, unknown> = {};
            rows.forEach(function(rowData) {
                const raw = compMonitoringData[String(rowData.competitorMonitoringKey)];
                let compData = readDashboardCompetitor(raw);
                if (compData) {
                    compData.tracking = 0;
                    updates[compData.key] = {...(AES.isRecord(raw) ? raw : {}), tracking: 0};
                }
            });
            dashboardStorage.set(updates, function() {
                rows.forEach(function(rowData) {
                    $('#aes-compMon-row-' + rowData.airlineId, table).remove();
                    removeCompetitorFromIndex(String(rowData.airlineId));
                });
                btn.data('confirm', false).removeClass('btn-warning').addClass('btn-default').text(AESI18n.t('Remove airline'));
            });
        });
    });

    //Reload table
    reloadBtn.click(function() {
        displayCompetitorMonitoring();
    });

    return optionsDiv;
}

function getSelectedCompetitorRows(table: JQuery) {
    return getSelectedDashboardRows(table);
}


function setDefaultCompetitorMonitoringSettings() {
    let columns = AESDashboardDefaults.getDefaultCompetitorMonitoringColumns();
    settings.competitorMonitoring = {
        tableColumns: columns,
        filter: []
    };
}

function ensureCompetitorMonitoringSettings() {
    let changed = false;
    if (!settings.competitorMonitoring || typeof settings.competitorMonitoring != 'object' || Array.isArray(settings.competitorMonitoring)) {
        setDefaultCompetitorMonitoringSettings();
        return true;
    }

    if (!Array.isArray(settings.competitorMonitoring.filter)) {
        settings.competitorMonitoring.filter = [];
        changed = true;
    }
    if (!settings.competitorMonitoring.migrationFlags || typeof settings.competitorMonitoring.migrationFlags != 'object' || Array.isArray(settings.competitorMonitoring.migrationFlags)) {
        settings.competitorMonitoring.migrationFlags = {};
        changed = true;
    }

    let defaultColumns = AESDashboardDefaults.getDefaultCompetitorMonitoringColumns();
    if (!Array.isArray(settings.competitorMonitoring.tableColumns)) {
        settings.competitorMonitoring.tableColumns = defaultColumns;
        return true;
    }

    let storedColumnCount = settings.competitorMonitoring.tableColumns.length;
    settings.competitorMonitoring.tableColumns = settings.competitorMonitoring.tableColumns.filter(function(column) {
        return column && typeof column == 'object' && typeof column.field == 'string' && column.field &&
            typeof column.text == 'string' && typeof column.headGroup == 'string' && column.headGroup != 'Actions';
    });
    if (settings.competitorMonitoring.tableColumns.length != storedColumnCount) {
        changed = true;
    }

    settings.competitorMonitoring.tableColumns.forEach(function(column) {
        if (column.field == 'faffkoDela') {
            column.field = 'faffkoDelta';
            changed = true;
        }
    });

    defaultColumns.forEach(function(defaultColumn) {
        let existing = settings.competitorMonitoring.tableColumns.find(function(column) {
            return column.field == defaultColumn.field;
        });
        if (!existing) {
            settings.competitorMonitoring.tableColumns.push(defaultColumn);
            changed = true;
        }
        else if (existing.text === defaultColumn.text.replace(/Δ/g, '&Delta;') && existing.text !== defaultColumn.text) {
            existing.text = defaultColumn.text;
            changed = true;
        }
    });
    return changed;
}

function getRatingNr(rating: unknown) {
    switch (rating) {
        case 'AAA':
            return 10;
            break;
        case 'AA':
            return 9;
            break;
        case 'A':
            return 8;
            break;
        case 'BBB':
            return 7;
            break;
        case 'BB':
            return 6;
            break;
        case 'B':
            return 5;
            break;
        case 'CCC':
            return 4;
            break;
        case 'CC':
            return 3;
            break;
        case 'C':
            return 2;
            break;
        case 'D':
            return 1;
            break;
        default:
            return 0;
    }
}

function getDelta(newNr: unknown, oldNr: unknown) {
    const difference = Number(newNr) - Number(oldNr);
    return Number.isFinite(difference) ? difference : '';
};
//Display Aircraft aircraftProfitability
function displayAircraftProfitability() {
    dashboardRevision++;
    if (!settings.aircraftProfitability) {
        settings.aircraftProfitability = {filter: [], hideColumn: []};
    }
    if (!Array.isArray(settings.aircraftProfitability.filter)) {
        settings.aircraftProfitability.filter = [];
    }
    if (!settings.aircraftProfitability.hideColumn) {
        settings.aircraftProfitability.hideColumn = [];
    }
    let mainDiv = $("#aes-div-dashboard");
    mainDiv.empty();
    let title = $('<h3></h3>').text(AESI18n.t('Aircraft Profitability'));
    let div = $('<div class="as-panel"></div>').append(AESI18n.html('<p class="warning">Loading aircraft profitability data...</p>'));
    mainDiv.append(title, div);
    //columns
    let columns = [
        {
            category: AESI18n.t('Aircraft'),
            title: AESI18n.t('Aircraft ID'),
            data: 'aircraftId',
            sortable: 1,
            visible: 1,
            number: 1,
            id: 1
    },
        {
            category: AESI18n.t('Aircraft'),
            title: AESI18n.t('Registration'),
            data: 'registration',
            sortable: 1,
            visible: 1
    },
        {
            category: AESI18n.t('Aircraft'),
            title: AESI18n.t('Model'),
            data: 'equipment',
            sortable: 1,
            visible: 1
    },
        {
            category: AESI18n.t('Aircraft'),
            title: AESI18n.t('Delivered'),
            data: 'delivered',
            sortable: 1,
            visible: 1
    },
        {
            category: AESI18n.t('Aircraft'),
            title: AESI18n.t('Ownership'),
            data: 'ownership',
            sortable: 1,
            visible: 1
    },
        {
            category: AESI18n.t('Aircraft'),
            title: AESI18n.t('Y seats'),
            data: 'seatY',
            sortable: 1,
            visible: 1,
            number: 1
    },
        {
            category: AESI18n.t('Aircraft'),
            title: AESI18n.t('C seats'),
            data: 'seatC',
            sortable: 1,
            visible: 1,
            number: 1
    },
        {
            category: AESI18n.t('Aircraft'),
            title: AESI18n.t('F seats'),
            data: 'seatF',
            sortable: 1,
            visible: 1,
            number: 1
    },
        {
            category: AESI18n.t('Aircraft'),
            title: AESI18n.t('Seat config'),
            data: 'seatConfig',
            sortable: 1,
            visible: 1
    },
        {
            category: AESI18n.t('Aircraft'),
            title: AESI18n.t('Total seats'),
            data: 'totalSeats',
            sortable: 1,
            visible: 1,
            number: 1
    },
        {
            category: AESI18n.t('Aircraft'),
            title: AESI18n.t('Pure cargo'),
            data: 'pureCargo',
            sortable: 1,
            visible: 1
    },
        {
            category: AESI18n.t('Aircraft'),
            title: AESI18n.t('Pilots'),
            data: 'pilotAssignedLabel',
            sortable: 1,
            visible: 1
    },
        {
            category: AESI18n.t('Aircraft'),
            title: AESI18n.t('Schedule'),
            data: 'scheduleStateLabel',
            sortable: 1,
            visible: 1,
            format: 'scheduleState'
    },
        {
            category: AESI18n.t('Aircraft'),
            title: AESI18n.t('HUB'),
            data: 'hubEffective',
            sortable: 1,
            visible: 1
    },
        {
            category: AESI18n.t('Aircraft'),
            title: AESI18n.t('Fleet'),
            data: 'fleet',
            sortable: 1,
            visible: 1
    },
        {
            category: AESI18n.t('Aircraft'),
            title: AESI18n.t('Nickname'),
            data: 'nickname',
            sortable: 1,
            visible: 1
    },
        {
            category: AESI18n.t('Aircraft'),
            title: AESI18n.t('Note'),
            data: 'note',
            sortable: 1,
            visible: 1
    },
        {
            category: AESI18n.t('Aircraft'),
            title: AESI18n.t('Age'),
            data: 'age',
            sortable: 1,
            visible: 1,
            number: 1,
            aggregate: 'average'
    },
        {
            category: AESI18n.t('Aircraft'),
            title: AESI18n.t('Maintenance'),
            data: 'maintenance',
            sortable: 1,
            visible: 1,
            number: 1
    },
        {
            category: AESI18n.t('Aircraft'),
            title: AESI18n.t('Date'),
            data: 'dateAircraft',
            sortable: 1,
            visible: 1
    },
        {
            category: AESI18n.t('Profit'),
            title: AESI18n.t('Total flights'),
            data: 'totalFlights',
            sortable: 1,
            visible: 1,
            number: 1
    },
        {
            category: AESI18n.t('Profit'),
            title: AESI18n.t('Finished flights'),
            data: 'finishedFlights',
            sortable: 1,
            visible: 1,
            number: 1
    },
        {
            category: AESI18n.t('Profit'),
            title: AESI18n.t('Profit/loss flights'),
            data: 'profitFlights',
            sortable: 1,
            visible: 1,
            number: 1
    },
        {
            category: AESI18n.t('Profit'),
            title: AESI18n.t('Profit'),
            data: 'profit',
            sortable: 1,
            visible: 1,
            number: 1,
            format: 'money'
    },
        {
            category: AESI18n.t('Profit'),
            title: AESI18n.t('Profit extract date'),
            data: 'dateProfit',
            sortable: 1,
            visible: 1
    }
  ];
    if (settings.aircraftProfitability.hideColumn.length) {
        columns.forEach(function(column) {
            settings.aircraftProfitability.hideColumn.forEach(function(hideColumn) {
                if (column.data == hideColumn) {
                    column.visible = 0;
                }
            });
        });
    }

    let aircraftFleetKey = server + airline.id + 'aircraftFleet';

    getDashboardAircraftFleetData(aircraftFleetKey, function(aircraftFleetData) {
        try {
            if (!isValidDashboardAircraftFleetData(aircraftFleetData)) {
                renderAircraftProfitabilityMessage('No aircraft data in memory. Open fleet management to extract aircraft data.');
                return;
            }

            let keys: string[] = [];
            aircraftFleetData.fleet.forEach(function(value) {
                if (!value.aircraftId) {
                    return;
                }
                keys.push(server + 'aircraftFlights' + value.aircraftId);
            });
            dashboardStorage.get(keys, function(result) {
                try {
                    for (let aircraftFlightData in result) {
                        const summary: unknown = result[aircraftFlightData];
                        if (!AES.isRecord(summary) || !AES.isAircraftProfit(summary)) continue;
                        for (let i = 0; i < aircraftFleetData.fleet.length; i++) {
                            if (aircraftFleetData.fleet[i].aircraftId == summary.aircraftId) {
                                aircraftFleetData.fleet[i].profit = {
                                    date: summary.date,
                                    finishedFlights: summary.finishedFlights,
                                    hubCounts: summary.hubCounts,
                                    hubDetected: summary.hubDetected,
                                    hubEffective: summary.hubEffective,
                                    hubOverride: summary.hubOverride,
                                    profit: summary.profit,
                                    profitFlights: summary.profitFlights,
                                    time: summary.time,
                                    totalFlights: summary.totalFlights,
                                };
                                aircraftFleetData.fleet[i].hubOverride = aircraftFleetData.fleet[i].hubOverride || summary.hubOverride || '';
                                aircraftFleetData.fleet[i].hubDetected = summary.hubDetected || summary.hubEffective || aircraftFleetData.fleet[i].hubDetected || '';
                                aircraftFleetData.fleet[i].hubEffective = aircraftFleetData.fleet[i].hubOverride || summary.hubEffective || summary.hubDetected || aircraftFleetData.fleet[i].hubDetected || '';
                            }
                        }
                    }

                    let data = prepareAircraftProfitabilityData(aircraftFleetData);
                    settings.aircraftProfitability.filter = normalizeDashboardFilters(settings.aircraftProfitability.filter, columns, 'titlecode', 'title');
                    let tableDiv;
                    if (data.length) {
                        tableDiv = generateTable({
                            column: columns,
                            data: data,
                            columnPrefix: 'aes-aircraftProfit-',
                            tableSettings: 1,
                            options: ['selectFirstTen', 'hideSelected', 'openAircraft', 'reloadTableAircraftProfit', 'removeAircraft'],
                            filter: settings.aircraftProfitability.filter,
                            hideColumn: settings.aircraftProfitability.hideColumn,
                            tableSettingStorage: 'aircraftProfitability',
                            onColumnChange: displayAircraftProfitability,
                            rowId: function(rowData) {
                                if (rowData.aircraftId) {
                                    return 'aircraft-id-' + rowData.aircraftId;
                                }
                                return rowData.registration ? 'aircraft-reg-' + rowData.registration : null;
                            }
                        });
                    } else {
                        tableDiv = $('<p class="warning"></p>').text(AESI18n.t('No aircraft data in memory. Open fleet management to extract aircraft data.'))
                    }
                    renderAircraftProfitabilityPanel(tableDiv);
                } catch (error) {
                    console.error('[AES] Unable to render aircraft profitability dashboard.', error);
                    renderAircraftProfitabilityMessage('Unable to load aircraft profitability data. Extract aircraft data again from Fleet Management.');
                }
            });
        } catch (error) {
            console.error('[AES] Unable to render aircraft profitability dashboard.', error);
            renderAircraftProfitabilityMessage('Unable to load aircraft profitability data. Extract aircraft data again from Fleet Management.');
        }
    });

    function renderAircraftProfitabilityMessage(message: string) {
        renderAircraftProfitabilityPanel($('<p class="warning"></p>').text(AESI18n.t(message)));
    }

    function renderAircraftProfitabilityPanel(tableDiv: JQuery) {
        let div = $('<div class="as-panel"></div>').append(tableDiv);
        let mainDiv = $("#aes-div-dashboard");
        mainDiv.empty();
        let title = $('<h3></h3>').text(AESI18n.t('Aircraft Profitability'));
        mainDiv.append(title, div);
    }

    function getDashboardAircraftFleetData(primaryKey: string, callback: (fleet: AESModel.FleetRecord | null) => void) {
        dashboardStorage.get([primaryKey], function(result) {
            if (isValidDashboardAircraftFleetData(result[primaryKey])) {
                callback(result[primaryKey]);
                return;
            }

            dashboardStorage.get(null, function(allData) {
                callback(findDashboardAircraftFleetFallback(allData, primaryKey));
            });
        });
    }

    function isValidDashboardAircraftFleetData(value: unknown): value is AESModel.FleetRecord {
        return AES.isRecord(value) && Array.isArray(value.fleet) && value.fleet.every(AES.isFleetAircraft);
    }

    function findDashboardAircraftFleetFallback(allData: Record<string, unknown>, primaryKey: string) {
        let candidates: Array<{key: string; value: AESModel.FleetRecord; score: number}> = [];
        Object.keys(allData || {}).forEach(function(key) {
            let value = allData[key];
            if (key === primaryKey || !key.endsWith('aircraftFleet') || !isValidDashboardAircraftFleetData(value)) {
                return;
            }
            if (value.server && value.server !== server) {
                return;
            }

            candidates.push({
                key: key,
                value: value,
                score: getDashboardAircraftFleetMatchScore(value)
            });
        });

        candidates = candidates
            .filter(function(candidate) {
                return candidate.score > 0;
            })
            .sort(function(left, right) {
                if (right.score !== left.score) {
                    return right.score - left.score;
                }
                return right.value.fleet.length - left.value.fleet.length;
            });

        return candidates.length ? candidates[0].value : null;
    }

    function getDashboardAircraftFleetMatchScore(value: AESModel.FleetRecord) {
        let score = 0;
        let valueAirline = AES.isRecord(value.airline) ? value.airline : {};
        if (airline.id && valueAirline.id == airline.id) {
            score += 8;
        }
        if (airline.code && valueAirline.code && valueAirline.code == airline.code) {
            score += 4;
        }
        if (airline.displayName && valueAirline.displayName && valueAirline.displayName == airline.displayName) {
            score += 2;
        }
        if (airline.name && valueAirline.name && valueAirline.name == airline.name) {
            score += 2;
        }
        if (!value.airline && value.server === server && Array.isArray(value.fleet) && value.fleet.length) {
            score += 1;
        }
        return score;
    }

    function prepareAircraftProfitabilityData(storage: AESModel.FleetRecord) {
        let data: AESModel.DashboardRow[] = [];
        storage.fleet.forEach(function(value) {
            let profit: AESModel.DashboardRow = {};
            if (AES.isAircraftProfit(value.profit)) {
                profit.totalFlights = value.profit.totalFlights;
                profit.finishedFlights = value.profit.finishedFlights;
                profit.profitFlights = value.profit.profitFlights;
                profit.profit = value.profit.profit;
                profit.dateProfit = AES.formatDateString(value.profit.date) + ' ' + value.profit.time;
            }
            data.push(flatRecord({
                aircraftId: value.aircraftId,
                delivered: value.delivered === undefined ? '' : (value.delivered ? 'Yes' : 'No'),
                registration: value.registration,
                equipment: value.equipment,
                hubEffective: value.hubOverride || value.hubEffective || value.hubDetected || (AES.isAircraftProfit(value.profit) ? (value.profit.hubOverride || value.profit.hubEffective || value.profit.hubDetected) : '') || '',
                fleet: value.fleet,
                nickname: value.nickname,
                note: value.note,
                ownership: value.owned === undefined ? '' : (value.owned ? 'Owned' : 'Leased'),
                age: value.age,
                maintenance: value.maintenance,
                pilotAssignedLabel: value.pilotAssignedLabel || '',
                pureCargo: value.pureCargo === undefined ? '' : (value.pureCargo ? 'Yes' : 'No'),
                scheduleStateLabel: value.scheduleStateLabel || '',
                seatC: value.seatC,
                seatConfig: value.seatConfig || '',
                seatF: value.seatF,
                seatY: value.seatY,
                totalSeats: value.totalSeats === undefined ? (Number(value.seatY || 0) + Number(value.seatC || 0) + Number(value.seatF || 0)) : value.totalSeats,
                dateAircraft: AES.formatDateString(String(value.date || '')) + ' ' + value.time,
                totalFlights: profit.totalFlights,
                finishedFlights: profit.finishedFlights,
                profitFlights: profit.profitFlights,
                profit: profit.profit,
                dateProfit: profit.dateProfit
            }));
        });
        return data;
    }

}

//Auto table generator
function generateTable(tableOptionsRule: AESModel.DashboardGeneratedTableOptions) {
    let dashboardTable = buildDashboardTable({
        columns: tableOptionsRule.column,
        data: tableOptionsRule.data,
        columnPrefix: tableOptionsRule.columnPrefix,
        selectable: !!tableOptionsRule.tableSettings,
        footer: true,
        rowId: tableOptionsRule.rowId || function(dataValue) {
            let idColumn = tableOptionsRule.column.find(function(column) {
                return column.id;
            });
            return idColumn ? dataValue[idColumn.data] : null;
        }
    });
    applyDashboardTableFilters(dashboardTable.table, tableOptionsRule.filter || [], tableOptionsRule.column, 'titlecode', tableOptionsRule.columnPrefix);
    return $('<div></div>').append(buildGeneratedDashboardTableSettings(tableOptionsRule, dashboardTable.table), dashboardTable.tableWell);
}
//Display general helper functions
function generalAddScheduleRow(tbody: JQuery) {
    let td1 = $('<td></td>').text(AESI18n.t("Schedule"));
    let td2 = $('<td></td>');
    let td3 = $('<td></td>');
    let row = $('<tr></tr>').append(td1, td2, td3);
    tbody.append(row);
    //Get schedule
    let scheduleKey = server + airline.id + 'schedule';
    dashboardStorage.get([scheduleKey], function(result) {
        let scheduleData = readDashboardSchedule(result[scheduleKey]);
        if (scheduleData) {
            let lastUpdate = getDate('schedule', scheduleData.date);
            let diff = AES.getDateDiff([todayDate.date, lastUpdate]);
            let span = $('<span></span>').text(AESI18n.t("Last schedule extract {0} ({1} days ago).", {"0": AES.formatDateString(lastUpdate), "1": diff}));
            if (diff >= 0 && diff < 7) {
                span.addClass('good');
            } else {
                span.addClass('warning');
            }
            td2.append(span);
            generalUpdateScheduleAction(td3);



        } else {
            //no schedule
            td2.html(AESI18n.html('<span class="bad">No Schedule data found. Extract schedule or some AES parts will not work</span>'));
            generalUpdateScheduleAction(td3);
        }
    });
}

function generalUpdateScheduleAction(td3: JQuery) {
    let btn = $(AESI18n.html('<button type="button" class="btn btn-default">Extract schedule data</button>'));
    const statusCell = td3.closest('tr').children('td').eq(1);
    let savedTimer: number | undefined;
    const status = $('<span role="status"></span>');
    btn.on('click', async function() {
        if (btn.prop('disabled') || !AES.isContextActive()) return;
        const revision = dashboardRevision, context = AESRead.context();
        const current = () => context() && revision === dashboardRevision;
        window.clearTimeout(savedTimer);
        statusCell.empty().append(status);
        btn.prop('disabled',true);status.removeClass().addClass('warning').text(AESI18n.t('Fetching schedule...'));
        try {
            await AESRead.collectSchedule(airline, message => {if(current())status.text(message);},current);
            if (current()) {
                status.removeClass().addClass('good').text(AESI18n.t('Schedule saved.'));
                savedTimer = window.setTimeout(() => {
                    if (current() && status[0].isConnected) status.removeClass().text(AESI18n.t('Schedule saved just now.'));
                }, 5000);
            }
        } catch (error) {
            if(current())status.removeClass().addClass('bad').text(String(error instanceof Error ? error.message : error));
        } finally {if(current())btn.prop('disabled',false);}
    });
    td3.append(btn);
}

function generalAddPersonnelManagementRow(tbody: JQuery) {
    let td = [];
    td.push($('<td></td>').text(AESI18n.t("Personnel Management")));
    td.push($('<td></td>'));
    td.push($('<td></td>'));
    let row = $('<tr></tr>').append(...td);
    tbody.append(row);
    //Get Status
    let key = server + airline.id + 'personnelManagement';
    dashboardStorage.get([key], function(result) {
        let personnelManagementData = AES.isRecord(result[key]) ? result[key] : null;
        const lastUpdate = typeof personnelManagementData?.date === 'string' ? personnelManagementData.date : '';
        const formattedDate = /^\d{8}$/.test(lastUpdate) ? AES.formatDateString(lastUpdate) : undefined;
        const parsedDate = new Date(`${formattedDate}T12:00:00Z`);
        const validDate = Number.isFinite(parsedDate.getTime()) && parsedDate.toISOString().slice(0, 10) === formattedDate;
        const diff = validDate ? AES.getDateDiff([todayDate.date, lastUpdate]) : NaN;
        if (Number.isFinite(diff)) {
            let span = $('<span></span>').text(AESI18n.t("Last personnel salary update: {0} ({1} days ago).", {"0": AES.formatDateString(lastUpdate), "1": diff}));
            if (diff >= 0 && diff < 7) {
                span.addClass('good');
            } else {
                span.addClass('warning');
            }
            td[1].append(span);
        } else {
            // Pending-only journals and legacy records may have no confirmed update date.
            td[1].html(AESI18n.html('<span class="bad">No personnel salary update date found.</span>'));
        }
    });

    //Action
    let btn = $(AESI18n.html('<button type="button" class="btn btn-default">Open personnel management</button>'));
    btn.click(function() {
        window.location.assign('/action/enterprise/staffOverview');
    });
    td[2].append(btn);
}
//Display  default
function displayDefault() {
    let mainDiv = $("#aes-div-dashboard");
    mainDiv.empty();
}

//Helper
function getDate(type: string, scheduleData: object) {
    switch (type) {
        case 'schedule':
            //scheduleData must be schedule object with dates as properties
            let dates = [];
            for (let date in scheduleData) {
                if (Number.isInteger(parseInt(date))) {
                    dates.push(date);
                }
            }
            dates.reverse();
            return dates[0];
        default:
            return '';
    }
}

const footerColumns = new WeakMap<HTMLElement, AESModel.DashboardColumn[]>();
const dashboardRows = new WeakMap<HTMLElement, AESModel.DashboardRow>();
function scalar(value: unknown): AESModel.DashboardScalar {
    return value == null || typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean' ? value : undefined;
}
function flatRecord(value: unknown): AESModel.DashboardRow {
    return AES.isRecord(value) ? Object.fromEntries(Object.entries(value).map(([key, value]) => [key, scalar(value)])) : {};
}
function readDashboardSettings(raw: unknown): AESModel.DashboardSettings {
    const value = AES.isRecord(raw) ? raw : {};
    const general = AES.isRecord(value.general) ? value.general : {};
    const route = AES.isRecord(value.routeManagement) ? value.routeManagement : {};
    const competitor = AES.isRecord(value.competitorMonitoring) ? value.competitorMonitoring : {};
    const aircraft = AES.isRecord(value.aircraftProfitability) ? value.aircraftProfitability : {};
    const readFilters = (filters: unknown): AESModel.DashboardFilter[] => Array.isArray(filters) ? filters.filter(AES.isRecord).map(filter => Object.fromEntries(Object.entries(filter).map(([k,v]) => [k, String(v ?? '')]))) : [];
    const routeColumns: AESModel.DashboardRouteColumn[] = Array.isArray(route.tableColumns) ? route.tableColumns.filter(AES.isRecord).filter(col => typeof col.class === 'string' && typeof col.name === 'string').map(col => ({...col, class: String(col.class), name: String(col.name), number: Number(col.number || 0), show: col.show === undefined ? 1 : Number(col.show), value: typeof col.value === 'string' ? col.value : undefined})) : [];
    const compColumns: AESModel.DashboardCompetitorColumn[] = Array.isArray(competitor.tableColumns) ? competitor.tableColumns.filter(AES.isRecord).filter(col => typeof col.field === 'string' && typeof col.text === 'string' && typeof col.headGroup === 'string').map(col => ({...col, field: String(col.field), text: String(col.text), headGroup: String(col.headGroup), visible: Number(col.visible || 0), number: Number(col.number || 0)})) : [];
    return {...value,
        general: {...general, defaultDashboard: normalizeDashboardTab(general.defaultDashboard), dashboardFilterScopeKey: typeof general.dashboardFilterScopeKey === 'string' ? general.dashboardFilterScopeKey : undefined},
        schedule: {...(AES.isRecord(value.schedule) ? value.schedule : {})},
        routeManagement: {...route, tableColumns: routeColumns, filter: readFilters(route.filter)},
        competitorMonitoring: {...competitor, tableColumns: compColumns, filter: readFilters(competitor.filter), migrationFlags: AES.isRecord(competitor.migrationFlags) ? Object.fromEntries(Object.entries(competitor.migrationFlags).filter((entry): entry is [string, number] => typeof entry[1] === 'number')) : {}},
        aircraftProfitability: {...aircraft, filter: readFilters(aircraft.filter), hideColumn: Array.isArray(aircraft.hideColumn) ? aircraft.hideColumn.filter((v): v is string => typeof v === 'string') : []}
    };
}
function updateDashboardSettings(mutator: (settings: AESModel.DashboardSettings) => void, callback?: (settings: AESModel.DashboardSettings) => void) {
    if (!AES.isContextActive()) return;
    const revision = dashboardRevision;
    AES.updateSettings(current => {
        const typed = readDashboardSettings(current);
        mutator(typed);
        Object.assign(current, typed);
    }, updated => {
        if (revision === dashboardRevision) callback?.(readDashboardSettings(updated));
    });
}

function readDashboardSchedule(value: unknown): AESModel.DashboardSchedule | null {
    if (!AES.isRecord(value) || !AES.isRecord(value.date)) return null;
    const date: AESModel.DashboardSchedule['date'] = {};
    for (const [key, snapshot] of Object.entries(value.date)) {
        if (!/^\d{8}$/.test(key) || !AES.isRecord(snapshot) || !Array.isArray(snapshot.schedule)) continue;
        const schedule: AESModel.DashboardSchedule['date'][string]['schedule'] = [];
        for (const route of snapshot.schedule) {
            if (!AES.isRecord(route) || typeof route.origin !== 'string' || typeof route.destination !== 'string' || typeof route.od !== 'string' || !AES.isRecord(route.flightNumber)) continue;
            const flightNumber: AESModel.ScheduleRoute['flightNumber'] = {};
            for (const [nr, frequency] of Object.entries(route.flightNumber)) {
                if (AES.isRecord(frequency)) flightNumber[nr] = {paxFreq: Number(frequency.paxFreq) || 0, cargoFreq: Number(frequency.cargoFreq) || 0, remark: String(frequency.remark || ''), valid: String(frequency.valid || '')};
            }
            schedule.push({origin: route.origin, destination: route.destination, od: route.od, direction: route.direction === 'Inbound' ? 'Inbound' : 'Outbound', flightNumber});
        }
        date[key] = {schedule};
    }
    return {type: typeof value.type === 'string' ? value.type : undefined, server: typeof value.server === 'string' ? value.server : undefined, airline: {id: AES.isRecord(value.airline) ? String(value.airline.id || '') : ''}, date};
}
function readDashboardAnalysis(value: unknown): AESModel.DashboardAnalysis | null {
    if (!AES.isRecord(value) || !AES.isRecord(value.date)) return null;
    const date: AESModel.DashboardAnalysis['date'] = {};
    for (const [key, snapshot] of Object.entries(value.date)) {
        if (!/^\d{8}$/.test(key) || !AES.isRecord(snapshot) || !AES.isRecord(snapshot.data)) continue;
        const data: AESModel.DashboardAnalysis['date'][string]['data'] = {};
        const cabins: AESModel.Cabin[] = ['Y','C','F','Cargo'];
        for (const cabin of cabins) {
            const item = snapshot.data[cabin];
            if (AES.isRecord(item)) data[cabin] = {valid: !!item.valid, totalCap: Number(item.totalCap) || 0, totalBkd: Number(item.totalBkd) || 0, index: Number(item.index) || 0};
        }
        date[key] = {data, pricingUpdated: snapshot.pricingUpdated ? 1 : 0};
    }
    return {origin: String(value.origin || ''), destination: String(value.destination || ''), date};
}
function readDashboardCompetitor(value: unknown): AESModel.DashboardCompetitor | null {
    if (!AES.isRecord(value) || value.type !== 'competitorMonitoring' || !value.id) return null;
    const dates = (raw: unknown): Record<string, AESModel.DashboardRow> => AES.isRecord(raw) ? Object.fromEntries(Object.entries(raw).filter(([key, entry]) => /^\d{8}$/.test(key) && AES.isRecord(entry)).map(([key, entry]) => [key, flatRecord(entry)])) : {};
    return {...value, key: String(value.key || ''), type: value.type, server: String(value.server || ''), id: String(value.id), ownerId: value.ownerId ? String(value.ownerId) : undefined, tracking: value.tracking === true || value.tracking === 1, tab0: dates(value.tab0), tab2: dates(value.tab2)};
}
})();
