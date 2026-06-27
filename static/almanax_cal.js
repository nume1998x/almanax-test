// ──────────────────────────────────────────────────────────────────────
//  Almanax Calendar — almanax_cal.js
//  Loads almanax_cache.json once and renders a month-by-month calendar.
//  Supports reactive accounts multiplier without page reload.
// ──────────────────────────────────────────────────────────────────────

const WEEKDAY_NAMES = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'];

/** Organized cache: Array of { key: 'YYYY-MM', label: 'Junio', days: [...] } sorted */
let months = [];
let currentMonthIdx = 0;
let calAccounts = 1; // reactive multiplier

// ── Bootstrap ──────────────────────────────────────────────────────────
window.addEventListener('DOMContentLoaded', () => {
    // Wire up accounts input reactively
    const accountsInput = document.getElementById('cal-accounts');
    if (accountsInput) {
        accountsInput.addEventListener('input', () => {
            const val = parseInt(accountsInput.value, 10);
            if (!isNaN(val) && val >= 1 && val <= 999) {
                calAccounts = val;
                if (months.length > 0) renderMonth(currentMonthIdx);
            }
        });
    }
    loadCache();
});

async function loadCache() {
    setLoadText('Cargando caché del Almanax...');
    setLoadBar(5);

    let raw;
    try {
        const resp = await fetch('/almanax_cache.json');
        if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
        raw = await resp.json();
    } catch (err) {
        showError(`No se pudo cargar la caché: ${err.message}`);
        return;
    }

    setLoadBar(60);
    setLoadText('Organizando por mes...');

    // Small async yield so the browser can repaint the progress bar
    await new Promise(r => setTimeout(r, 20));

    organizeByMonth(raw);

    setLoadBar(100);
    await new Promise(r => setTimeout(r, 80));

    buildMonthSelector();
    // Start at the current real month if possible, else first month
    currentMonthIdx = findCurrentMonthIdx();
    renderMonth(currentMonthIdx);
}

// ── Data Organisation ──────────────────────────────────────────────────
function organizeByMonth(cache) {
    const map = {};

    Object.keys(cache).sort().forEach(dateKey => {
        const entry = cache[dateKey];
        const dateStr = entry.date || dateKey;
        const d = new Date(dateStr + 'T00:00:00');
        if (isNaN(d.getTime())) return;

        // Use only YYYY-MM as key to group — ignore the 2028 year in display
        const key = `${String(d.getMonth() + 1).padStart(2, '0')}`; // "01" to "12"

        // Month name only (no year — the cache uses 2028 as leap-year anchor)
        const monthName = d.toLocaleString('es-ES', { month: 'long' });
        const fullKey = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;

        if (!map[fullKey]) {
            map[fullKey] = {
                key: fullKey,
                label: capitalizeFirst(monthName),  // "Enero", "Febrero", …
                year: d.getFullYear(),
                month: d.getMonth(), // 0-indexed
                days: []
            };
        }

        map[fullKey].days.push({
            date: dateStr,
            dayNum: d.getDate(),
            weekday: d.getDay(), // 0=Sun
            dofus: entry.dofus || null
        });
    });

    // Sort months chronologically
    months = Object.values(map).sort((a, b) => a.key.localeCompare(b.key));
}

function findCurrentMonthIdx() {
    const now = new Date();
    // Match by month number only (since cache is keyed to 2028 but we show any year)
    const currentMonth = now.getMonth(); // 0-indexed
    // Try to find current month in list
    const idx = months.findIndex(m => m.month === currentMonth);
    return idx >= 0 ? idx : 0;
}

// ── Month Selector ─────────────────────────────────────────────────────
function buildMonthSelector() {
    const sel = document.getElementById('cal-month-select');
    if (!sel) return;
    sel.innerHTML = '<option value="">-- Ir a mes --</option>';
    months.forEach((m, i) => {
        const opt = document.createElement('option');
        opt.value = i;
        opt.textContent = m.label;  // just "Enero", no year
        sel.appendChild(opt);
    });
}

function jumpToMonth(idxStr) {
    const idx = parseInt(idxStr, 10);
    if (!isNaN(idx) && idx >= 0 && idx < months.length) {
        currentMonthIdx = idx;
        renderMonth(idx);
    }
}

function changeMonth(delta) {
    const next = currentMonthIdx + delta;
    if (next < 0 || next >= months.length) return;
    currentMonthIdx = next;
    renderMonth(currentMonthIdx);
}

// ── Render ─────────────────────────────────────────────────────────────
function renderMonth(idx) {
    const grid = document.getElementById('cal-grid');
    const label = document.getElementById('cal-month-label');
    const prevBtn = document.getElementById('btn-prev-month');
    const nextBtn = document.getElementById('btn-next-month');
    const sel = document.getElementById('cal-month-select');
    if (!grid || !months.length) return;

    const m = months[idx];

    // Update label & selector
    label.textContent = m.label;
    if (sel) sel.value = idx;

    // Update nav buttons
    prevBtn.disabled = idx === 0;
    nextBtn.disabled = idx === months.length - 1;

    // ── Build the grid ──────────────────────────────────────────────────
    grid.innerHTML = '';

    // Week-day headers (Sun → Sat)
    WEEKDAY_NAMES.forEach(name => {
        const h = document.createElement('div');
        h.className = 'cal-weekday';
        h.textContent = name;
        grid.appendChild(h);
    });

    // Padding cells before the 1st of the month
    const firstDay = new Date(m.year, m.month, 1).getDay(); // 0=Sun
    for (let i = 0; i < firstDay; i++) {
        const empty = document.createElement('div');
        empty.className = 'cal-day empty';
        grid.appendChild(empty);
    }

    // Build a quick lookup: dayNum → entry
    const dayMap = {};
    m.days.forEach(d => { dayMap[d.dayNum] = d; });

    // Determine total days in the month
    const totalDays = new Date(m.year, m.month + 1, 0).getDate();

    // Today info for highlighting
    const today = new Date();
    const isCurrentMonth = (today.getMonth() === m.month);

    // Stats counters
    let oficioCount = 0;

    for (let day = 1; day <= totalDays; day++) {
        const entry = dayMap[day];
        const cell = document.createElement('div');
        cell.className = 'cal-day';

        if (isCurrentMonth && day === today.getDate()) {
            cell.classList.add('today');
        }

        // Day number
        const numEl = document.createElement('div');
        numEl.className = 'cal-day-num';
        numEl.textContent = day;
        cell.appendChild(numEl);

        if (entry && entry.dofus) {
            const d = entry.dofus;
            const resourceName = d.resource_name || '';
            const qty = d.resource_qty || 0;
            const bonusName = d.bonus_name || '';
            const bonusDesc = d.bonus_desc || '';
            const img = d.resource_img || '';

            // Detect oficio XP
            let isOficio = d.is_oficio_xp || false;
            let isCombate = false;
            const fullText = (bonusName + ' ' + bonusDesc).toLowerCase();
            if (fullText.includes('criaturas') || fullText.includes('monstruos') || fullText.includes('combate')) {
                isOficio = false;
                if (fullText.includes('experiencia') || fullText.includes('ganancia') || fullText.includes('puntos')) {
                    isCombate = true;
                }
            }
            if (isOficio) {
                cell.classList.add('oficio-xp');
                oficioCount++;
            }

            // Resource row
            if (resourceName && resourceName !== 'Sin recurso' && qty > 0) {
                const resRow = document.createElement('div');
                resRow.className = 'cal-day-resource';

                if (img) {
                    const imgEl = document.createElement('img');
                    imgEl.src = img;
                    imgEl.alt = resourceName;
                    imgEl.loading = 'lazy';
                    resRow.appendChild(imgEl);
                }

                const nameEl = document.createElement('div');
                nameEl.style.display = 'flex';
                nameEl.style.flexDirection = 'column';
                nameEl.style.gap = '1px';

                const nSpan = document.createElement('span');
                nSpan.className = 'cal-day-resource-name';
                nSpan.textContent = resourceName;
                nameEl.appendChild(nSpan);

                const qSpan = document.createElement('span');
                qSpan.className = 'cal-day-qty';
                // Apply accounts multiplier reactively
                const totalQty = qty * calAccounts;
                qSpan.textContent = calAccounts > 1
                    ? `x${totalQty} (${qty} c/u)`
                    : `x${qty}`;
                nameEl.appendChild(qSpan);

                resRow.appendChild(nameEl);
                cell.appendChild(resRow);
            }

            // Bonus text (truncated)
            const fullBonus = cleanBonusText(bonusDesc ? `${bonusName}: ${bonusDesc}` : bonusName);
            if (fullBonus) {
                const bonusEl = document.createElement('div');
                bonusEl.className = 'cal-day-bonus';
                bonusEl.textContent = fullBonus;
                cell.appendChild(bonusEl);
            }

            // XP badge
            if (isOficio || isCombate) {
                const badge = document.createElement('span');
                badge.className = 'cal-day-xp-badge' + (isCombate ? ' combate' : '');
                badge.textContent = isOficio ? 'Oficio' : 'Moobs';
                cell.appendChild(badge);
            }
        } else {
            // No data for this day
            const noData = document.createElement('div');
            noData.className = 'cal-day-bonus';
            noData.style.marginTop = '4px';
            noData.textContent = 'Sin datos';
            cell.appendChild(noData);
        }

        grid.appendChild(cell);
    }

    // Render stats
    renderStats(m, oficioCount, totalDays);
}

function renderStats(m, oficioCount, totalDays) {
    const statsEl = document.getElementById('cal-stats');
    if (!statsEl) return;

    const daysWithData = m.days.filter(d => d.dofus && d.dofus.resource_name && d.dofus.resource_name !== 'Sin recurso').length;
    const uniqueRes = new Set(m.days.filter(d => d.dofus && d.dofus.resource_name).map(d => d.dofus.resource_name));

    statsEl.innerHTML = `
        <div class="cal-stat-chip"><strong>${totalDays}</strong> días</div>
        <div class="cal-stat-chip"><strong>${daysWithData}</strong> ofrendas</div>
        <div class="cal-stat-chip"><strong>${uniqueRes.size}</strong> recursos únicos</div>
        <div class="cal-stat-chip"><strong>${oficioCount}</strong> con XP de oficio</div>
        ${calAccounts > 1 ? `<div class="cal-stat-chip" style="border-color:rgba(96,165,250,0.3);color:var(--primary);"><strong>${calAccounts}</strong> cuentas</div>` : ''}
    `;
}

// ── Helpers ────────────────────────────────────────────────────────────
function cleanBonusText(text) {
    return (text || '').replace(/\{[a-zA-Z]+,\d+::([^}]+)\}/g, '$1').trim();
}

function capitalizeFirst(str) {
    if (!str) return '';
    return str.charAt(0).toUpperCase() + str.slice(1);
}

function setLoadText(msg) {
    const el = document.getElementById('cal-load-text');
    if (el) el.textContent = msg;
}

function setLoadBar(pct) {
    const bar = document.getElementById('cal-load-bar');
    if (bar) bar.style.width = `${pct}%`;
}

function showError(msg) {
    const grid = document.getElementById('cal-grid');
    if (grid) {
        grid.innerHTML = `
            <div class="cal-loading" style="grid-column:1/-1;">
                <span style="color:#f87171; font-size:1rem;">Error: ${msg}</span>
                <a href="/" style="color:var(--primary); font-size:0.85rem; margin-top:8px;">Volver al planificador</a>
            </div>`;
    }
}
