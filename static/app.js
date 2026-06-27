// Application State
let selectedGame = 'dofus'; // default game
let lastResults = [];        // store last fetched results for export
let lastAccountsCount = 1;   // store accounts count for export
let selectedUser = null;     // current selected user (optional)

// Initialize application on load
window.addEventListener('DOMContentLoaded', () => {
    setDefaultDates();

    // Reactive accounts: re-render results immediately when value changes
    const accountsInput = document.getElementById('accounts-count');
    if (accountsInput) {
        accountsInput.addEventListener('input', () => {
            const val = parseInt(accountsInput.value, 10);
            if (!isNaN(val) && val >= 1 && val <= 100 && lastResults.length > 0) {
                reRenderWithAccounts(val);
                // Persist preference
                if (getSelectedUser()) {
                    localStorage.setItem(storageKey('accounts_count'), String(val));
                }
            }
        });
    }
});

/**
 * Sets initial dates on form load: today and today + 7 days
 */
function setDefaultDates() {
    const today = new Date();
    const startInput = document.getElementById('start-date');
    const endInput = document.getElementById('end-date');

    const todayStr = formatDateISO(today);

    const nextWeek = new Date();
    nextWeek.setDate(today.getDate() + 7);
    const nextWeekStr = formatDateISO(nextWeek);

    if (startInput) startInput.value = todayStr;
    if (endInput) endInput.value = nextWeekStr;
}

/**
 * Helper to format Date object into YYYY-MM-DD local timezone string
 */
function formatDateISO(date) {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
}

/**
 * Helper to set start date to today
 */
function setStartDateToday() {
    const today = new Date();
    const startInput = document.getElementById('start-date');
    if (startInput) startInput.value = formatDateISO(today);
}

/**
 * Helper to add N days to the current end date (incremental).
 * If end date is empty, falls back to start date + N days.
 */
function setEndDateDays(days) {
    const endInput = document.getElementById('end-date');
    const startVal = document.getElementById('start-date')?.value;

    let baseVal = endInput ? (endInput.value || startVal) : startVal;
    if (!baseVal) return;

    const baseDate = new Date(baseVal + 'T00:00:00');
    baseDate.setDate(baseDate.getDate() + days);

    if (endInput) endInput.value = formatDateISO(baseDate);
}

/**
 * Helper to set number of accounts
 */
function setAccounts(count) {
    const accountsInput = document.getElementById('accounts-count');
    if (accountsInput) accountsInput.value = count;
}

/**
 * Toggles the selected game tab
 */
function selectGame(game) {
    selectedGame = game;

    const btnDofus = document.getElementById('btn-game-dofus');
    const btnTouch = document.getElementById('btn-game-touch');

    if (game === 'dofus') {
        btnDofus?.classList.add('active');
        btnTouch?.classList.remove('active');
    } else {
        btnTouch?.classList.add('active');
        btnDofus?.classList.remove('active');
    }
}

/**
 * Calculates all dates in local timezone between start and end (inclusive)
 */
function getDatesArray(startDateStr, endDateStr) {
    const dates = [];
    const currentDate = new Date(startDateStr + 'T00:00:00');
    const endDate = new Date(endDateStr + 'T00:00:00');

    let safetyCounter = 0;
    while (currentDate <= endDate && safetyCounter < 366) {
        dates.push(formatDateISO(currentDate));
        currentDate.setDate(currentDate.getDate() + 1);
        safetyCounter++;
    }
    return dates;
}

/**
 * Format date string into a short Spanish label: "Lun 20 Jun"
 */
function formatShortDate(dateStr) {
    const date = new Date(dateStr + 'T00:00:00');
    const dayNames = ['Dom', 'Lun', 'Mar', 'Mie', 'Jue', 'Vie', 'Sab'];
    const monthNames = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'];

    return `${dayNames[date.getDay()]} ${date.getDate()} ${monthNames[date.getMonth()]}`;
}

/**
 * Format date string into tiny format: "20/06"
 */
function formatTinyDate(dateStr) {
    const date = new Date(dateStr + 'T00:00:00');
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    return `${day}/${month}`;
}

/**
 * Starts the planning fetching sequence
 */
async function startPlanning() {
    const startDateStr = document.getElementById('start-date').value;
    const endDateStr = document.getElementById('end-date').value;
    const accountsCount = parseInt(document.getElementById('accounts-count').value, 10) || 1;
    lastAccountsCount = accountsCount;
    // Persist accounts count as user preference if a user is selected
    if (getSelectedUser()) {
        localStorage.setItem(storageKey('accounts_count'), String(accountsCount));
    }

    if (new Date(startDateStr) > new Date(endDateStr)) {
        alert('La fecha de inicio no puede ser posterior a la fecha de fin.');
        return;
    }

    const dates = getDatesArray(startDateStr, endDateStr);
    const totalDays = dates.length;

    // Update Badges
    const accountsBadge = document.getElementById('summary-accounts-badge');
    const dailyBadge = document.getElementById('daily-count-badge');
    if (accountsBadge) accountsBadge.innerText = accountsCount === 1 ? '1 Cuenta' : `${accountsCount} Cuentas`;
    if (dailyBadge) dailyBadge.innerText = `${totalDays} días`;

    // Toggle layout sections visibility
    const loadingSection = document.getElementById('loading-section');
    const summarySection = document.getElementById('summary-section');
    const dailySection = document.getElementById('daily-section');
    const summaryGrid = document.getElementById('summary-grid');
    const dailyListGrid = document.getElementById('daily-list-grid');

    loadingSection?.classList.remove('hidden');
    summarySection?.classList.add('hidden');
    dailySection?.classList.add('hidden');

    // Clear dynamic grids
    if (summaryGrid) summaryGrid.innerHTML = '';
    if (dailyListGrid) dailyListGrid.innerHTML = '';
    lastResults = [];

    // Fetch queue
    let completed = 0;
    const progressStatus = document.getElementById('loading-status');
    const progressBar = document.getElementById('progress-bar');

    if (progressStatus) progressStatus.innerText = `Cargando 0 de ${totalDays} días...`;
    if (progressBar) progressBar.style.width = '0%';

    const results = [];
    // We'll compute resource totals after all results are fetched
    const queue = [...dates];

    // Fetch worker pool (4 parallel)
    const concurrency = 4;
    const workers = [];

    const worker = async () => {
        while (queue.length > 0) {
            const date = queue.shift();
            try {
                // 1. Extraemos el mes y día seleccionados por el usuario
                const [year, month, day] = date.split('-');

                // Si el usuario busca un año común e intenta evaluar un 29 de febrero inexistente, lo saltamos
                if (month === '02' && day === '29' && new Date(year, 1, 29).getMonth() !== 1) {
                    completed++;
                    continue;
                }

                // 2. Modificamos la petición para que el API busque siempre el año bisiesto de origen (2028)
                const targetCacheDate = `2028-${month}-${day}`;

                const response = await fetch(`/api/day?date=${targetCacheDate}`);
                if (!response.ok) {
                    throw new Error(`HTTP ${response.status}`);
                }
                const data = await response.json();

                // 3. Forzamos la fecha devuelta por el API para que use el año que el usuario seleccionó en la UI
                data.date = date;
                results.push(data);
            } catch (err) {
                console.error(`Error fetching date ${date}:`, err);
                results.push({ date: date, error: err.message });
            }
            completed++;
            const pct = Math.round((completed / totalDays) * 100);
            if (progressBar) progressBar.style.width = `${pct}%`;
            if (progressStatus) progressStatus.innerText = `Cargando ${completed} de ${totalDays} días...`;
        }
    };

    for (let i = 0; i < Math.min(concurrency, totalDays); i++) {
        workers.push(worker());
    }

    await Promise.all(workers);

    // Sort results by date
    results.sort((a, b) => (a.date || '').localeCompare(b.date || ''));
    lastResults = results;

    // Compute consolidated totals and monthly breakdown
    const consolidated = aggregateResources(results, accountsCount, selectedGame);
    const byMonth = aggregateResourcesByMonth(results, accountsCount, selectedGame);

    // Decide whether to render the daily list based on the "only consolidated" checkbox
    const onlyConsolidated = document.getElementById('only-consolidated')?.checked;
    if (!onlyConsolidated) {
        renderDailyList(results, accountsCount, selectedGame);
    }

    // If more than one month in range, render monthly grouped summary, otherwise flat consolidated
    if (Object.keys(byMonth).length > 1) {
        renderMonthlySummary(byMonth);
    } else {
        // Single-month or single group: render consolidated
        renderConsolidatedSummary(consolidated);
    }

    // Hide loading, show results
    loadingSection?.classList.add('hidden');
    summarySection?.classList.remove('hidden');
    if (onlyConsolidated) {
        dailySection?.classList.add('hidden');
    } else {
        dailySection?.classList.remove('hidden');
    }
}

/**
 * Renders the consolidated summary shopping list (Ultra-compact variant)
 */
function renderSummary(resourceTotals) {
    // Legacy stub kept for compatibility. Use renderConsolidatedSummary or renderMonthlySummary instead.
    renderConsolidatedSummary(resourceTotals);
}

/**
 * Render a flat consolidated shopping list into `summary-grid`.
 * resourceTotals: { resourceName: { name, qtyPerAccount, totalQty, img, datesOccurred } }
 */
function renderConsolidatedSummary(resourceTotals) {
    const summaryGrid = document.getElementById('summary-grid');
    if (!summaryGrid) return;
    summaryGrid.innerHTML = '';

    const keys = Object.keys(resourceTotals);
    if (keys.length === 0) {
        summaryGrid.innerHTML = `
            <div style="grid-column: 1/-1; text-align: center; color: var(--text-muted); padding: 40px;">
                No se requieren recursos en el periodo y juego seleccionados.
            </div>
        `;
        return;
    }

    keys.forEach(key => {
        const item = resourceTotals[key];
        const rId = item.name.replace(/[^a-zA-Z0-9]/g, '_');
        const isPurchased = isResourcePurchased(rId);
        const checkedAttr = isPurchased ? 'checked' : '';
        const purchasedClass = isPurchased ? 'purchased' : '';

        const datesLabel = (item.datesOccurred || []).join(', ');

        const imgHtml = item.img
            ? `<img src="${item.img}" alt="${item.name}">`
            : `<span style="font-size: 1rem; color: var(--text-muted);">--</span>`;

        const cardHtml = `
            <div class="summary-card ${purchasedClass}" id="summary-card-${rId}" data-resource-name="${item.name}">
                <div class="summary-checkbox-wrapper">
                    <input type="checkbox" id="check-${rId}" onchange="syncFromConsolidated('${item.name.replace(/'/g, "\\'")}')" ${checkedAttr}>
                    <label for="check-${rId}"></label>
                </div>
                <div class="item-img-wrapper">
                    ${imgHtml}
                </div>
                <div class="summary-details">
                    <span class="item-name">${item.name}</span>
                    <span class="item-qty-calc">Por cuenta: <strong>${item.qtyPerAccount}</strong></span>
                    <span class="total-qty-badge">Total: <strong>${item.totalQty}</strong> unidad(es).</span>
                    <span class="item-dates-label">(${datesLabel})</span>
                </div>
            </div>
        `;
        summaryGrid.insertAdjacentHTML('beforeend', cardHtml);
    });
}

/**
 * Render resources grouped by month. `byMonth` shape: { monthLabel: { resourceName: {...} } }
 */
function renderMonthlySummary(byMonth) {
    const summaryGrid = document.getElementById('summary-grid');
    if (!summaryGrid) return;
    summaryGrid.innerHTML = '';

    const months = Object.keys(byMonth).sort();
    months.forEach(month => {
        const monthResources = byMonth[month];
        const headerHtml = `
            <div style="grid-column: 1/-1; font-weight: 700; padding: 8px 12px;">${month}</div>
        `;
        summaryGrid.insertAdjacentHTML('beforeend', headerHtml);

        Object.keys(monthResources).forEach(key => {
            const item = monthResources[key];
            const rId = item.name.replace(/[^a-zA-Z0-9]/g, '_');
            const isPurchased = isResourcePurchased(rId);
            const checkedAttr = isPurchased ? 'checked' : '';
            const purchasedClass = isPurchased ? 'purchased' : '';

            const datesLabel = (item.datesOccurred || []).join(', ');

            const imgHtml = item.img
                ? `<img src="${item.img}" alt="${item.name}">`
                : `<span style="font-size: 1rem; color: var(--text-muted);">--</span>`;

            const cardHtml = `
                <div class="summary-card ${purchasedClass}" id="summary-card-${rId}-${month}" data-resource-name="${item.name}">
                    <div class="summary-checkbox-wrapper">
                        <input type="checkbox" id="check-${rId}-${month}" onchange="syncFromConsolidated('${item.name.replace(/'/g, "\\'")}')" ${checkedAttr}>
                        <label for="check-${rId}-${month}"></label>
                    </div>
                    <div class="item-img-wrapper">
                        ${imgHtml}
                    </div>
                    <div class="summary-details">
                        <span class="item-name">${item.name}</span>
                        <span class="item-qty-calc">Por cuenta: <strong>${item.qtyPerAccount}</strong></span>
                        <span class="total-qty-badge">Total: <strong>${item.totalQty}</strong> unidad(es).</span>
                        <span class="item-dates-label">(${datesLabel})</span>
                    </div>
                </div>
            `;
            summaryGrid.insertAdjacentHTML('beforeend', cardHtml);
        });
    });
}

/**
 * Renders the compact daily list - ADAPTADO MULTILÍNEA Y DISTINCIÓN OFICIO VS MOOBS
 */
function renderDailyList(results, accounts, game) {
    const grid = document.getElementById('daily-list-grid');
    if (!grid) return;

    results.forEach(dayData => {
        const date = dayData.date || '';
        const data = dayData[game];
        const shortDate = formatShortDate(date);

        if (dayData.error) {
            grid.insertAdjacentHTML('beforeend', `
                <div class="daily-row daily-row--error">
                    <span class="daily-row-date">${shortDate}</span>
                    <span class="daily-row-resource" style="color: #f87171;">Error al cargar</span>
                </div>
            `);
            return;
        }

        if (!data) {
            grid.insertAdjacentHTML('beforeend', `
                <div class="daily-row">
                    <span class="daily-row-date">${shortDate}</span>
                    <span class="daily-row-resource" style="color: var(--text-muted);">Sin datos</span>
                </div>
            `);
            return;
        }

        const resourceName = data.resource_name || 'Sin recurso';
        const qty = data.resource_qty || 0;
        const totalQty = qty * accounts;

        let bonusName = data.bonus_name || '';
        let bonusDesc = data.bonus_desc || '';
        let fullBonusDetail = bonusDesc ? `${bonusName}: ${bonusDesc}` : bonusName;

        // LIMPIEZA REGEX: Quita las etiquetas rotas de Ankama {monsterRace,171::grescazadores} -> grescazadores
        fullBonusDetail = fullBonusDetail.replace(/\{[a-zA-Z]+,\d+::([^}]+)\}/g, '$1');

        // SEGREGACIÓN DE EXPERIENCIA: Filtrar falsos positivos de Oficio cuando se refiera a Combates (Moobs)
        let isOficioReal = data.is_oficio_xp;
        let isCombateXp = false;

        const textoMinuscula = fullBonusDetail.toLowerCase();
        if (textoMinuscula.includes('criaturas') || textoMinuscula.includes('monstruos') || textoMinuscula.includes('combate')) {
            isOficioReal = false;
            if (textoMinuscula.includes('experiencia') || textoMinuscula.includes('ganancia') || textoMinuscula.includes('puntos')) {
                isCombateXp = true;
            }
        }

        // Definir clases y colores de insignias dinámicamente
        let xpTag = '';
        let highlightClass = '';

        if (isOficioReal) {
            highlightClass = 'daily-row--highlight';
            xpTag = '<span class="daily-row-xp" style="flex-shrink: 0; background-color: #2563eb;">Oficio</span>';
        } else if (isCombateXp) {
            xpTag = '<span class="daily-row-xp daily-row-xp--combate" style="flex-shrink: 0; background-color: #ea580c;">Moobs</span>';
        }

        const dayId = date.replace(/-/g, '');
        const isDone = isDayDone(dayId);
        const checkedAttr = isDone ? 'checked' : '';
        const doneClass = isDone ? 'daily-row--done' : '';

        let resourceText = '';
        if (resourceName !== 'Sin recurso' && qty > 0) {
            resourceText = `<strong>${totalQty}x</strong> ${resourceName}`;
        } else {
            resourceText = 'Sin ofrenda';
        }

        const imgHtml = data.resource_img
            ? `<img src="${data.resource_img}" alt="${resourceName}" class="daily-row-img">`
            : '';

        // ESTRUCTURA CORREGIDA FLEX MULTILÍNEA: Permite expandir la tarjeta hacia abajo dinámicamente
        grid.insertAdjacentHTML('beforeend', `
            <div class="daily-row ${highlightClass} ${doneClass}" id="daily-row-${dayId}" data-resource-name="${resourceName}" style="min-width: 0; display: flex; align-items: flex-start; gap: 12px; padding: 12px;">
                <div class="daily-row-check-wrapper" style="flex-shrink: 0; margin-top: 2px;">
                    <input type="checkbox" id="dcheck-${dayId}" onchange="syncFromDaily('${resourceName.replace(/'/g, "\\'")}')" ${checkedAttr}>
                    <label for="dcheck-${dayId}"></label>
                </div>
                <div class="daily-row-date" style="flex-shrink: 0; min-width: 75px; font-weight: bold; margin-top: 2px;">${shortDate}</div>
                
                <div class="daily-content-wrapper" style="flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 4px;">
                    <div class="daily-row-resource-info" style="display: flex; align-items: center; gap: 6px; width: 100%;">
                        ${imgHtml}
                        <span class="daily-row-resource-text" style="white-space: normal; font-weight: 600;">${resourceText}</span>
                    </div>
                    <div class="daily-row-bonus" style="display: flex; align-items: flex-start; gap: 8px; width: 100%;">
                        <span class="daily-row-bonus-text" style="white-space: normal; color: var(--text-muted); font-size: 0.85rem; line-height: 1.3; flex: 1;">
                            ${fullBonusDetail}
                        </span>
                        ${xpTag}
                    </div>
                </div>
            </div>
        `);
    });
}

/**
 * Sincronización Bidireccional: Desde la tarjeta consolidada hacia el Diario Diario
 */
function syncFromConsolidated(resourceName, isChecked) {
    const rId = resourceName.replace(/[^a-zA-Z0-9]/g, '_');

    // If caller didn't pass the checked state, infer from any matching checkbox in DOM
    if (typeof isChecked === 'undefined') {
        const possible = document.querySelector(`[id^="check-${rId}"]`);
        isChecked = possible ? possible.checked : false;
    }

    // Update ALL summary cards for this resource (works for both consolidated and monthly views)
    const summaryCards = document.querySelectorAll(`.summary-card[data-resource-name="${resourceName}"]`);
    summaryCards.forEach(card => {
        card.classList.toggle('purchased', isChecked);
        // Sync every checkbox inside this card
        const cb = card.querySelector('input[type="checkbox"]');
        if (cb) cb.checked = isChecked;
    });
    if (isChecked) {
        localStorage.setItem(storageKey(`purchased_${rId}`), 'true');
    } else {
        localStorage.removeItem(storageKey(`purchased_${rId}`));
    }

    // Sync daily rows
    const rows = document.querySelectorAll(`.daily-row[data-resource-name="${resourceName}"]`);
    rows.forEach(row => {
        const checkbox = row.querySelector('.daily-row-check-wrapper input[type="checkbox"]');
        if (checkbox) checkbox.checked = isChecked;
        row.classList.toggle('daily-row--done', isChecked);

        const dayId = row.id.replace('daily-row-', '');
        if (isChecked) {
            localStorage.setItem(storageKey(`done_${dayId}`), 'true');
        } else {
            localStorage.removeItem(storageKey(`done_${dayId}`));
        }
    });
}

/**
 * Sincronización Bidireccional: Desde las filas del Diario hacia la tarjeta Consolidada superior
 */
function syncFromDaily(resourceName) {
    const rows = document.querySelectorAll(`.daily-row[data-resource-name="${resourceName}"]`);

    let anyChecked = false;

    rows.forEach(row => {
        const checkbox = row.querySelector('.daily-row-check-wrapper input[type="checkbox"]');
        const dayId = row.id.replace('daily-row-', '');

        if (checkbox && checkbox.checked) {
            row.classList.add('daily-row--done');
            localStorage.setItem(storageKey(`done_${dayId}`), 'true');
            anyChecked = true;
        } else {
            row.classList.remove('daily-row--done');
            localStorage.removeItem(storageKey(`done_${dayId}`));
        }
    });

    const rId = resourceName.replace(/[^a-zA-Z0-9]/g, '_');

    // Update ALL summary cards for this resource (works for both consolidated and monthly views)
    const summaryCards = document.querySelectorAll(`.summary-card[data-resource-name="${resourceName}"]`);
    summaryCards.forEach(card => {
        card.classList.toggle('purchased', anyChecked);
        const cb = card.querySelector('input[type="checkbox"]');
        if (cb) cb.checked = anyChecked;
    });
    if (anyChecked) {
        localStorage.setItem(storageKey(`purchased_${rId}`), 'true');
    } else {
        localStorage.removeItem(storageKey(`purchased_${rId}`));
    }
}

/**
 * Exports the current planning data to an Excel-compatible CSV file.
 */
function exportToExcel() {
    if (lastResults.length === 0) {
        alert('No hay datos para exportar. Genera una planificación primero.');
        return;
    }

    const accounts = lastAccountsCount;
    const game = selectedGame;
    // New format: Month (Spanish, capitalized) | Day | Resource | Qty per account | Total (X cuentas) | Bonus XP | Bonus Name | Bonus Desc
    const headers = [
        'Mes',
        'Dia',
        'Recurso',
        'Cantidad por Cuenta',
        'Total (' + accounts + ' cuentas)',
        'Bonus Oficio XP',
        'Nombre del Bonus',
        'Descripción del Bonus'
    ];
    const rows = [headers];

    lastResults.forEach(dayData => {
        const data = dayData[game];
        const date = dayData.date || '';

        // helper: get month name (es) and day number
        let monthName = '';
        let dayNum = '';
        if (date) {
            try {
                const d = new Date(date + 'T00:00:00');
                monthName = d.toLocaleString('es-ES', { month: 'long' });
                if (monthName) monthName = monthName.charAt(0).toUpperCase() + monthName.slice(1);
                dayNum = String(d.getDate());
            } catch (e) {
                monthName = '';
                dayNum = '';
            }
        }

        if (!data) {
            rows.push([monthName, dayNum, 'Sin datos', '0', '0', 'No', '', '']);
            return;
        }

        const resourceName = (data.resource_name || 'Sin recurso').replace(/"/g, '""');
        const qty = data.resource_qty || 0;
        const totalQty = qty * accounts;
        const isXP = data.is_oficio_xp ? 'Si' : 'No';
        const bonusName = (data.bonus_name || '').replace(/"/g, '""');
        const bonusDesc = (data.bonus_desc || '').replace(/"/g, '""');

        rows.push([
            monthName,
            dayNum,
            `"${resourceName}"`,
            qty,
            totalQty,
            isXP,
            `"${bonusName}"`,
            `"${bonusDesc}"`
        ]);
    });

    const BOM = '\uFEFF';
    const csvContent = BOM + rows.map(row => row.join(';')).join('\r\n');

    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');

    const startDate = document.getElementById('start-date')?.value || 'inicio';
    const endDate = document.getElementById('end-date')?.value || 'fin';
    const userSuffix = getSelectedUser() ? `_${getSelectedUser()}` : '';
    link.download = `almanax_${game}_${startDate}_a_${endDate}${userSuffix}.csv`;
    link.href = url;
    link.style.display = 'none';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
}

/* ---------------------- User & Storage Helpers ---------------------- */

function getUsers() {
    try {
        const raw = localStorage.getItem('almanax_users');
        return raw ? JSON.parse(raw) : [];
    } catch (e) {
        return [];
    }
}

function saveUsers(users) {
    localStorage.setItem('almanax_users', JSON.stringify(users));
}

function getSelectedUser() {
    if (selectedUser) return selectedUser;
    const u = localStorage.getItem('almanax_selected_user');
    if (u) selectedUser = u;
    return selectedUser;
}

function setSelectedUser(username) {
    selectedUser = username;
    if (username) {
        localStorage.setItem('almanax_selected_user', username);
        // load saved preference for accounts count if present
        const savedAccounts = localStorage.getItem(storageKey('accounts_count'));
        if (savedAccounts && document.getElementById('accounts-count')) {
            document.getElementById('accounts-count').value = parseInt(savedAccounts, 10);
            lastAccountsCount = parseInt(savedAccounts, 10);
        }
    } else {
        localStorage.removeItem('almanax_selected_user');
    }
}

function createUser(name) {
    if (!name) return;
    const users = getUsers();
    if (!users.includes(name)) {
        users.push(name);
        saveUsers(users);
    }
    setSelectedUser(name);
}

function deleteUser(name) {
    let users = getUsers();
    users = users.filter(u => u !== name);
    saveUsers(users);
    if (getSelectedUser() === name) {
        setSelectedUser(null);
    }
}

function storageKey(key) {
    const user = getSelectedUser();
    return user ? `${key}_${user}` : key;
}

function isResourcePurchased(rId) {
    return localStorage.getItem(storageKey(`purchased_${rId}`)) === 'true';
}

function isDayDone(dayId) {
    return localStorage.getItem(storageKey(`done_${dayId}`)) === 'true';
}

/* ---------------------- Aggregation Utilities ---------------------- */

function aggregateResources(results, accounts, game) {
    const totals = {};
    results.forEach(dayData => {
        if (!dayData) return;
        const data = dayData[game];
        const date = dayData.date || '';
        if (!data || !data.resource_name || data.resource_name === 'Sin recurso') return;

        const rName = data.resource_name;
        if (!totals[rName]) {
            totals[rName] = { name: rName, qtyPerAccount: 0, totalQty: 0, img: data.resource_img, datesOccurred: [] };
        }
        totals[rName].qtyPerAccount += (data.resource_qty || 0);
        totals[rName].totalQty += ((data.resource_qty || 0) * accounts);

        const tiny = formatTinyDate(date);
        if (!totals[rName].datesOccurred.includes(tiny)) totals[rName].datesOccurred.push(tiny);
    });
    return totals;
}

function aggregateResourcesByMonth(results, accounts, game) {
    // month label: "Jun 2026" - derived from date string
    const byMonth = {};
    results.forEach(dayData => {
        if (!dayData) return;
        const data = dayData[game];
        const date = dayData.date || '';
        if (!date) return;

        const d = new Date(date + 'T00:00:00');
        // Use only month name (no year) as requested
        const monthLabel = `${d.toLocaleString('default', { month: 'long' })}`;
        if (!byMonth[monthLabel]) byMonth[monthLabel] = {};

        if (!data || !data.resource_name || data.resource_name === 'Sin recurso') return;
        const rName = data.resource_name;
        if (!byMonth[monthLabel][rName]) {
            byMonth[monthLabel][rName] = { name: rName, qtyPerAccount: 0, totalQty: 0, img: data.resource_img, datesOccurred: [] };
        }
        byMonth[monthLabel][rName].qtyPerAccount += (data.resource_qty || 0);
        byMonth[monthLabel][rName].totalQty += ((data.resource_qty || 0) * accounts);

        const tiny = formatTinyDate(date);
        if (!byMonth[monthLabel][rName].datesOccurred.includes(tiny)) byMonth[monthLabel][rName].datesOccurred.push(tiny);
    });
    return byMonth;
}
/**
 * Re-renders the summary and daily sections with a new accounts count.
 * Called reactively when the accounts-count input changes.
 */
function reRenderWithAccounts(newCount) {
    if (lastResults.length === 0) return;
    lastAccountsCount = newCount;

    // Update badges
    const accountsBadge = document.getElementById('summary-accounts-badge');
    if (accountsBadge) accountsBadge.innerText = newCount === 1 ? '1 Cuenta' : `${newCount} Cuentas`;

    // Clear grids
    const summaryGrid = document.getElementById('summary-grid');
    const dailyListGrid = document.getElementById('daily-list-grid');
    if (summaryGrid) summaryGrid.innerHTML = '';
    if (dailyListGrid) dailyListGrid.innerHTML = '';

    // Re-aggregate and re-render
    const consolidated = aggregateResources(lastResults, newCount, selectedGame);
    const byMonth = aggregateResourcesByMonth(lastResults, newCount, selectedGame);

    const onlyConsolidated = document.getElementById('only-consolidated')?.checked;
    if (!onlyConsolidated) {
        renderDailyList(lastResults, newCount, selectedGame);
    }

    if (Object.keys(byMonth).length > 1) {
        renderMonthlySummary(byMonth);
    } else {
        renderConsolidatedSummary(consolidated);
    }
}
