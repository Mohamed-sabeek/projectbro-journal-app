/**
 * MindLog - Personal Journal App
 * Modular Vanilla JavaScript Implementation (Production Hardened)
 */

'use strict';

/**
 * UTILS MODULE
 * Shared constants, sanitization, ID generation, and helper utilities
 */
const Utils = (() => {
    const MOOD_MAP = {
        happy: '😊', neutral: '😐', sad: '😔', angry: '😠', excited: '🤩'
    };
    const MOOD_LABELS = {
        happy: '😊 Happy', neutral: '😐 Neutral', sad: '😔 Sad',
        angry: '😠 Angry', excited: '🤩 Excited'
    };
    const VALID_MOODS = new Set(Object.keys(MOOD_MAP));

    const escapeHTML = (str) => {
        const div = document.createElement('div');
        div.textContent = str;
        return div.innerHTML;
    };

    const generateId = () => {
        if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
            return crypto.randomUUID();
        }
        return Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10);
    };

    const debounce = (fn, delay) => {
        let timer;
        return (...args) => {
            clearTimeout(timer);
            timer = setTimeout(() => fn(...args), delay);
        };
    };

    const toLocalDateStr = (date) => {
        const d = date instanceof Date ? date : new Date(date);
        return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    };

    const validateEntry = (data) => {
        const errors = [];
        if (!data.title || typeof data.title !== 'string' || !data.title.trim()) errors.push('Title is required.');
        if (data.title && data.title.length > 200) errors.push('Title must be under 200 characters.');
        if (!data.mood || !VALID_MOODS.has(data.mood)) errors.push('Invalid mood selection.');
        if (!data.content || typeof data.content !== 'string' || !data.content.trim()) errors.push('Content is required.');
        if (data.content && data.content.length > 1000) errors.push('Content must be under 1000 characters.');
        return { valid: errors.length === 0, errors };
    };

    return { MOOD_MAP, MOOD_LABELS, VALID_MOODS, escapeHTML, generateId, debounce, toLocalDateStr, validateEntry };
})();

/**
 * EVENT BUS
 * Lightweight pub-sub for decoupled module communication
 */
const EventBus = (() => {
    const events = {};
    const on = (event, callback) => {
        if (!events[event]) events[event] = [];
        events[event].push(callback);
        return () => { events[event] = events[event].filter(cb => cb !== callback); };
    };
    const emit = (event, data) => {
        (events[event] || []).forEach(cb => { try { cb(data); } catch (e) { console.error(`EventBus [${event}]:`, e); } });
    };
    return { on, emit };
})();

/**
 * STORAGE MODULE
 * Handles all interactions with localStorage
 */
const StorageModule = (() => {
    const STORAGE_KEY = 'mindlog_entries';
    const THEME_KEY = 'mindlog_theme';

    const getEntries = () => {
        try {
            const data = localStorage.getItem(STORAGE_KEY);
            if (!data) return [];
            const parsed = JSON.parse(data);
            if (!Array.isArray(parsed)) throw new Error('Invalid data format');
            return parsed;
        } catch (e) {
            console.error('StorageModule: corrupted data detected', e);
            // Will be replaced with custom confirm after UIModule loads
            if (typeof UIModule !== 'undefined' && UIModule.showConfirm) {
                UIModule.showConfirm('⚠️ Your journal data appears corrupted.\n\nClick OK to start fresh, or Cancel to try recovering manually via DevTools.',
                    () => { localStorage.removeItem(STORAGE_KEY); location.reload(); });
            } else {
                if (confirm('⚠️ Your journal data appears corrupted.\n\nStart fresh?')) localStorage.removeItem(STORAGE_KEY);
            }
            return [];
        }
    };

    const saveEntries = (entries) => {
        try {
            localStorage.setItem(STORAGE_KEY, JSON.stringify(entries));
            return true;
        } catch (e) {
            const isQuota = e.name === 'QuotaExceededError' || e.code === 22;
            const msg = isQuota
                ? '⚠️ Storage is full. Please delete some entries or export your data.'
                : '⚠️ Failed to save entry. Please try again.';
            if (typeof UIModule !== 'undefined' && UIModule.showToast) {
                UIModule.showToast(msg, 'error');
            }
            return false;
        }
    };

    const getTheme = () => localStorage.getItem(THEME_KEY) || 'light';
    const setTheme = (theme) => localStorage.setItem(THEME_KEY, theme);

    const exportData = () => {
        const data = {
            entries: getEntries(),
            theme: getTheme(),
            exportedAt: new Date().toISOString(),
            version: 1
        };
        const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `mindlog-backup-${Utils.toLocalDateStr(new Date())}.json`;
        a.click();
        URL.revokeObjectURL(url);
    };

    const importData = (file) => {
        return new Promise((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = (e) => {
                try {
                    const data = JSON.parse(e.target.result);
                    if (!data.entries || !Array.isArray(data.entries)) throw new Error('Invalid backup format');
                    saveEntries(data.entries);
                    resolve(data.entries.length);
                } catch (err) { reject(err); }
            };
            reader.onerror = () => reject(new Error('Failed to read file'));
            reader.readAsText(file);
        });
    };

    return { getEntries, saveEntries, getTheme, setTheme, exportData, importData };
})();

/**
 * STATE MODULE
 * Manages the application state and business logic
 */
const StateModule = (() => {
    let entries = [];
    let filter = 'all';
    let searchQuery = '';
    let selectedDate = null;

    const init = () => {
        entries = StorageModule.getEntries();
    };

    const addEntry = (entry) => {
        const validation = Utils.validateEntry(entry);
        if (!validation.valid) return { error: validation.errors };

        const newEntry = {
            id: Utils.generateId(),
            timestamp: new Date().toISOString(),
            title: entry.title.trim(),
            mood: entry.mood,
            content: entry.content.trim(),
            isPrivate: !!entry.isPrivate
        };
        entries.unshift(newEntry);
        StorageModule.saveEntries(entries);
        return newEntry;
    };

    const updateEntry = (id, updatedFields) => {
        entries = entries.map(entry =>
            entry.id === id ? { ...entry, ...updatedFields, lastModified: new Date().toISOString() } : entry
        );
        StorageModule.saveEntries(entries);
    };

    const deleteEntry = (id) => {
        entries = entries.filter(entry => entry.id !== id);
        StorageModule.saveEntries(entries);
    };

    // Shared filter logic — eliminates duplication
    const filterEntries = (privateMode) => {
        return entries.filter(entry => {
            if (privateMode ? !entry.isPrivate : entry.isPrivate) return false;
            const matchesMood = filter === 'all' || entry.mood === filter;
            const lowerQuery = searchQuery.toLowerCase();
            const matchesSearch = !lowerQuery ||
                (entry.title || '').toLowerCase().includes(lowerQuery) ||
                (entry.content || '').toLowerCase().includes(lowerQuery);
            if (!privateMode && selectedDate) {
                if (Utils.toLocalDateStr(entry.timestamp) !== selectedDate) return false;
            }
            return matchesMood && matchesSearch;
        });
    };

    const getFilteredEntries = () => filterEntries(false);

    const getPrivateEntries = () => {
        return entries.filter(entry => entry.isPrivate === true);
    };

    const getFilteredPrivateEntries = () => filterEntries(true);

    const hasPrivateEntries = () => {
        return entries.some(entry => entry.isPrivate === true);
    };

    const deletePrivateEntries = () => {
        entries = entries.filter(entry => !entry.isPrivate);
        StorageModule.saveEntries(entries);
    };

    const setFilter = (newFilter) => { filter = newFilter; };
    const setSearchQuery = (query) => { searchQuery = query; };
    const setSelectedDate = (date) => { selectedDate = date; };
    const getSelectedDate = () => selectedDate;

    const getStats = () => {
        const total = entries.length;
        let streak = 0;
        try {
            if (total > 0) {
                const dates = entries.map(e => new Date(e.timestamp).toDateString());
                const uniqueDates = [...new Set(dates)].map(d => new Date(d));
                uniqueDates.sort((a, b) => b - a);

                const today = new Date();
                today.setHours(0, 0, 0, 0);

                const lastDate = uniqueDates[0];
                const diffDays = Math.floor((today - lastDate) / (1000 * 60 * 60 * 24));

                if (diffDays <= 1) {
                    streak = 1;
                    for (let i = 0; i < uniqueDates.length - 1; i++) {
                        const current = uniqueDates[i];
                        const next = uniqueDates[i + 1];
                        const diff = Math.floor((current - next) / (1000 * 60 * 60 * 24));
                        if (diff === 1) streak++;
                        else break;
                    }
                }
            }
        } catch (e) {
            // Stats calculation failed — non-critical
        }

        const moods = entries.reduce((acc, entry) => {
            acc[entry.mood] = (acc[entry.mood] || 0) + 1;
            return acc;
        }, {});

        return { total, streak, moods };
    };

    const getAllEntries = () => entries;

    const reloadEntries = () => {
        entries = StorageModule.getEntries();
    };

    return {
        init, addEntry, updateEntry, deleteEntry,
        getFilteredEntries, getPrivateEntries, getFilteredPrivateEntries,
        hasPrivateEntries, deletePrivateEntries,
        setFilter, setSearchQuery, setSelectedDate, getSelectedDate,
        getStats, getAllEntries, reloadEntries
    };
})();

/**
 * UI MODULE
 * Handles DOM manipulation, rendering, and UI feedback
 */
const UIModule = (() => {
    let DOM = {};
    let moodChart = null;

    const cacheDOM = () => {
        DOM = {
            entriesList: document.getElementById('entriesList'),
            emptyState: document.getElementById('emptyState'),
            streakCount: document.getElementById('streakCount'),
            totalEntries: document.getElementById('totalEntries'),
            searchInput: document.getElementById('searchInput'),
            moodFilter: document.getElementById('moodFilter'),
            entryModal: document.getElementById('entryModal'),
            entryForm: document.getElementById('entryForm'),
            modalTitle: document.getElementById('modalTitle'),
            charCount: document.getElementById('charCount'),
            contentArea: document.getElementById('content'),
            themeToggle: document.getElementById('themeToggle'),
            moodChartCanvas: document.getElementById('moodChart'),
            addEntryBtn: document.getElementById('addEntryBtn'),
            secretFolderBtn: document.getElementById('secretFolderBtn'),
            isPrivateCheckbox: document.getElementById('isPrivate'),
            calendarContainer: document.getElementById('calendarContainer'),
            dateFilterInfo: document.getElementById('dateFilterInfo'),
            listViewBtn: document.getElementById('listViewBtn'),
            calendarViewBtn: document.getElementById('calendarViewBtn')
        };
    };

    const getDOM = () => DOM;

    const formatDate = (isoString) => {
        try {
            return new Intl.DateTimeFormat('en-US', {
                weekday: 'short', month: 'short', day: 'numeric', year: 'numeric'
            }).format(new Date(isoString));
        } catch (e) {
            return "Unknown Date";
        }
    };

    const PAGE_SIZE = 20;
    let currentPage = 0;
    let currentEntries = [];

    const buildCard = (entry) => {
        const card = document.createElement('article');
        card.className = 'entry-card';
        card.setAttribute('data-id', entry.id);
        card.innerHTML = `
            <header class="entry-card__header">
                <div class="entry-card__title-row">
                    <span class="entry-card__mood" aria-hidden="true">${Utils.MOOD_MAP[entry.mood] || '😐'}</span>
                    <div>
                        <h3 class="entry-card__title">${Utils.escapeHTML(entry.title || 'Untitled')}${entry.isPrivate ? ' <span class="private-badge" aria-label="Private entry">🔐</span>' : ''}</h3>
                        <time class="entry-card__date">${formatDate(entry.timestamp)}</time>
                    </div>
                </div>
            </header>
            <div class="entry-card__content">${Utils.escapeHTML(entry.content || '')}</div>
            <footer class="entry-card__actions">
                <button class="btn btn--secondary btn--sm print-btn" aria-label="Print entry">Print</button>
                <button class="btn btn--secondary btn--sm edit-btn" aria-label="Edit entry">Edit</button>
                <button class="btn btn--secondary btn--sm delete-btn" aria-label="Delete entry">Delete</button>
            </footer>
        `;
        return card;
    };

    const renderEntries = (entries) => {
        if (!DOM.entriesList) return;
        DOM.entriesList.innerHTML = '';
        currentEntries = entries;
        currentPage = 0;

        if (entries.length === 0) {
            if (DOM.emptyState) { DOM.entriesList.appendChild(DOM.emptyState); DOM.emptyState.style.display = 'block'; }
            return;
        }
        if (DOM.emptyState) DOM.emptyState.style.display = 'none';

        appendPage();
    };

    const appendPage = () => {
        const start = currentPage * PAGE_SIZE;
        const slice = currentEntries.slice(start, start + PAGE_SIZE);
        const fragment = document.createDocumentFragment();
        slice.forEach(entry => fragment.appendChild(buildCard(entry)));

        // Remove existing Load More button
        const existingBtn = DOM.entriesList.querySelector('.load-more-btn');
        if (existingBtn) existingBtn.remove();

        DOM.entriesList.appendChild(fragment);
        currentPage++;

        // Add Load More if more entries remain
        if (currentPage * PAGE_SIZE < currentEntries.length) {
            const loadMore = document.createElement('button');
            loadMore.className = 'btn btn--secondary load-more-btn';
            loadMore.textContent = `Load More (${currentEntries.length - currentPage * PAGE_SIZE} remaining)`;
            loadMore.setAttribute('aria-label', 'Load more entries');
            loadMore.addEventListener('click', appendPage);
            DOM.entriesList.appendChild(loadMore);
        }
    };

    const updateStats = (stats) => {
        if (DOM.streakCount) DOM.streakCount.textContent = `${stats.streak} day${stats.streak !== 1 ? 's' : ''}`;
        if (DOM.totalEntries) DOM.totalEntries.textContent = stats.total;
        renderChart(stats.moods);
    };

    const getChartColors = () => {
        const cs = getComputedStyle(document.documentElement);
        return [
            cs.getPropertyValue('--chart-happy').trim() || '#10b981',
            cs.getPropertyValue('--chart-neutral').trim() || '#6b7280',
            cs.getPropertyValue('--chart-sad').trim() || '#3b82f6',
            cs.getPropertyValue('--chart-angry').trim() || '#ef4444',
            cs.getPropertyValue('--chart-excited').trim() || '#f59e0b'
        ];
    };

    const renderChart = (moodData) => {
        if (!window.Chart || !DOM.moodChartCanvas) return;
        const ctx = DOM.moodChartCanvas.getContext('2d');
        const labels = ['Happy', 'Neutral', 'Sad', 'Angry', 'Excited'];
        const dataValues = [
            moodData.happy || 0, moodData.neutral || 0, moodData.sad || 0,
            moodData.angry || 0, moodData.excited || 0
        ];

        if (moodChart) {
            moodChart.data.datasets[0].data = dataValues;
            moodChart.data.datasets[0].backgroundColor = getChartColors();
            moodChart.update('none'); // 'none' = no animation, cheaper update
        } else {
            moodChart = new Chart(ctx, {
                type: 'doughnut',
                data: {
                    labels: labels,
                    datasets: [{
                        data: dataValues,
                        backgroundColor: getChartColors(),
                        borderWidth: 0
                    }]
                },
                options: {
                    responsive: true,
                    maintainAspectRatio: false,
                    plugins: {
                        legend: { position: 'bottom', labels: { boxWidth: 10, padding: 15 } }
                    },
                    cutout: '70%'
                }
            });
        }
    };

    const showModal = (entry = null) => {
        if (!DOM.entryModal || !DOM.entryForm) return;
        DOM.entryForm.reset();
        const entryIdInput = document.getElementById('entryId');
        if (entryIdInput) entryIdInput.value = entry ? entry.id : '';
        if (DOM.modalTitle) DOM.modalTitle.textContent = entry ? 'Edit Entry' : 'Create Entry';

        if (entry) {
            const titleInput = document.getElementById('title');
            if (titleInput) titleInput.value = entry.title || "";
            if (DOM.contentArea) DOM.contentArea.value = entry.content || "";
            const moodInput = DOM.entryForm.querySelector(`input[name="mood"][value="${entry.mood}"]`);
            if (moodInput) moodInput.checked = true;
            updateCharCount((entry.content || "").length);
            if (DOM.isPrivateCheckbox) DOM.isPrivateCheckbox.checked = !!entry.isPrivate;
        } else {
            updateCharCount(0);
            if (DOM.isPrivateCheckbox) DOM.isPrivateCheckbox.checked = false;
        }

        if (typeof DOM.entryModal.showModal === 'function') {
            DOM.entryModal.showModal();
        } else {
            DOM.entryModal.setAttribute('open', '');
        }
    };

    const closeModal = () => {
        if (!DOM.entryModal) return;
        if (typeof DOM.entryModal.close === 'function') {
            DOM.entryModal.close();
        } else {
            DOM.entryModal.removeAttribute('open');
        }
    };

    const printEntry = (entry) => {
        const printContainer = document.getElementById('printContainer');
        if (!printContainer) return;

        printContainer.innerHTML = `
            <div class="print-entry">
                <h1 class="print-entry__title">${Utils.escapeHTML(entry.title || 'Untitled')}</h1>
                <p class="print-entry__meta">
                    <span class="print-entry__mood">${Utils.MOOD_LABELS[entry.mood] || '😐 Unknown'}</span>
                    <span class="print-entry__date">${formatDate(entry.timestamp)}</span>
                </p>
                <hr class="print-entry__divider">
                <div class="print-entry__content">${Utils.escapeHTML(entry.content || '')}</div>
                <footer class="print-entry__footer">
                    <p>Printed from MindLog</p>
                </footer>
            </div>
        `;

        document.body.classList.add('printing');
        window.print();
        document.body.classList.remove('printing');
        printContainer.innerHTML = '';
    };

    const updateCharCount = (length) => {
        if (DOM.charCount) DOM.charCount.textContent = `${length} / 1000`;
    };

    const toggleTheme = (theme) => {
        document.body.className = theme === 'dark' ? 'dark-mode' : 'light-mode';
    };

    /** Toast Notification System */
    const showToast = (message, type = 'success') => {
        const container = document.getElementById('toastContainer');
        if (!container) return;
        const toast = document.createElement('div');
        toast.className = `toast toast--${type}`;
        toast.setAttribute('role', 'status');
        toast.setAttribute('aria-live', 'polite');
        toast.textContent = message;
        container.appendChild(toast);
        requestAnimationFrame(() => toast.classList.add('toast--visible'));
        setTimeout(() => {
            toast.classList.remove('toast--visible');
            toast.addEventListener('transitionend', () => toast.remove());
        }, 3000);
    };

    /** ARIA updates */
    const updateAriaSelected = (view) => {
        if (DOM.listViewBtn) DOM.listViewBtn.setAttribute('aria-selected', String(view === 'list'));
        if (DOM.calendarViewBtn) DOM.calendarViewBtn.setAttribute('aria-selected', String(view === 'calendar'));
    };

    /** Calendar Rendering */
    const MONTH_NAMES = [
        'January', 'February', 'March', 'April', 'May', 'June',
        'July', 'August', 'September', 'October', 'November', 'December'
    ];
    const DAY_LABELS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

    const renderCalendar = (year, month, allEntries, selectedDate) => {
        if (!DOM.calendarContainer) return;
        DOM.calendarContainer.innerHTML = '';
        const header = renderCalendarHeader(year, month);
        const grid = renderCalendarGrid(year, month, allEntries, selectedDate);
        DOM.calendarContainer.appendChild(header);
        DOM.calendarContainer.appendChild(grid);
    };

    const renderCalendarHeader = (year, month) => {
        const header = document.createElement('div');
        header.className = 'calendar-header';

        const prevBtn = document.createElement('button');
        prevBtn.className = 'btn btn--icon calendar-nav';
        prevBtn.id = 'calPrev';
        prevBtn.setAttribute('aria-label', 'Previous month');
        prevBtn.textContent = '‹';

        const title = document.createElement('h3');
        title.className = 'calendar-header__title';
        title.textContent = `${MONTH_NAMES[month]} ${year}`;

        const nextBtn = document.createElement('button');
        nextBtn.className = 'btn btn--icon calendar-nav';
        nextBtn.id = 'calNext';
        nextBtn.setAttribute('aria-label', 'Next month');
        nextBtn.textContent = '›';

        header.appendChild(prevBtn);
        header.appendChild(title);
        header.appendChild(nextBtn);
        return header;
    };

    const renderCalendarGrid = (year, month, allEntries, selectedDate) => {
        const grid = document.createElement('div');
        grid.className = 'calendar-grid';
        grid.setAttribute('role', 'grid');
        grid.setAttribute('aria-label', `${MONTH_NAMES[month]} ${year} calendar`);

        DAY_LABELS.forEach(day => {
            const label = document.createElement('div');
            label.className = 'calendar-day-label';
            label.setAttribute('role', 'columnheader');
            label.textContent = day;
            grid.appendChild(label);
        });

        // Build lookup map using LOCAL dates (timezone-safe)
        const entryMap = {};
        allEntries.forEach(entry => {
            const dateKey = Utils.toLocalDateStr(entry.timestamp);
            if (!entryMap[dateKey]) entryMap[dateKey] = { count: 0, hasPrivate: false };
            entryMap[dateKey].count++;
            if (entry.isPrivate) entryMap[dateKey].hasPrivate = true;
        });

        const firstDay = new Date(year, month, 1).getDay();
        const totalDays = new Date(year, month + 1, 0).getDate();
        const todayStr = Utils.toLocalDateStr(new Date());

        for (let i = 0; i < firstDay; i++) {
            const empty = document.createElement('div');
            empty.className = 'calendar-day calendar-day--empty';
            empty.setAttribute('aria-hidden', 'true');
            grid.appendChild(empty);
        }

        for (let d = 1; d <= totalDays; d++) {
            const dateStr = `${year}-${String(month + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
            const info = entryMap[dateStr];
            const isToday = dateStr === todayStr;
            const isSelected = dateStr === selectedDate;

            const cell = document.createElement('button');
            cell.type = 'button';
            cell.className = 'calendar-day';
            cell.dataset.date = dateStr;

            if (isToday) cell.classList.add('calendar-day--today');
            if (isSelected) cell.classList.add('calendar-day--selected');
            if (info) {
                cell.classList.add('calendar-day--active');
                if (info.hasPrivate) cell.classList.add('calendar-day--private');
            }

            cell.setAttribute('aria-selected', String(isSelected));

            const fullDate = new Date(year, month, d);
            const ariaStr = fullDate.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' });
            cell.setAttribute('aria-label', `${ariaStr}${info ? `, ${info.count} entr${info.count === 1 ? 'y' : 'ies'}` : ''}`);

            const numSpan = document.createElement('span');
            numSpan.className = 'calendar-day__num';
            numSpan.textContent = d;
            cell.appendChild(numSpan);

            if (info) {
                const indicators = document.createElement('span');
                indicators.className = 'calendar-day__indicators';
                indicators.setAttribute('aria-hidden', 'true');

                if (info.hasPrivate) {
                    const lock = document.createElement('span');
                    lock.className = 'calendar-day__lock';
                    lock.textContent = '🔒';
                    indicators.appendChild(lock);
                }
                if (info.count > 1) {
                    const dots = document.createElement('span');
                    dots.className = 'calendar-day__dots';
                    dots.textContent = info.count;
                    indicators.appendChild(dots);
                } else {
                    const dot = document.createElement('span');
                    dot.className = 'calendar-day__dot';
                    indicators.appendChild(dot);
                }
                cell.appendChild(indicators);
            }

            grid.appendChild(cell);
        }

        const totalCells = firstDay + totalDays;
        const remainder = totalCells % 7 === 0 ? 0 : 7 - (totalCells % 7);
        for (let i = 0; i < remainder; i++) {
            const empty = document.createElement('div');
            empty.className = 'calendar-day calendar-day--empty';
            empty.setAttribute('aria-hidden', 'true');
            grid.appendChild(empty);
        }

        return grid;
    };

    const showDateFilter = (dateStr) => {
        if (!DOM.dateFilterInfo) return;
        const d = new Date(dateStr + 'T00:00:00');
        const formatted = d.toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' });

        DOM.dateFilterInfo.innerHTML = '';
        const heading = document.createElement('h3');
        heading.className = 'date-filter-info__heading';
        heading.textContent = `Entries on ${formatted}`;

        const clearBtn = document.createElement('button');
        clearBtn.className = 'btn btn--secondary btn--sm';
        clearBtn.id = 'clearDateFilter';
        clearBtn.textContent = '✕ Clear filter';

        DOM.dateFilterInfo.appendChild(heading);
        DOM.dateFilterInfo.appendChild(clearBtn);
        DOM.dateFilterInfo.style.display = 'flex';
    };

    const hideDateFilter = () => {
        if (!DOM.dateFilterInfo) return;
        DOM.dateFilterInfo.style.display = 'none';
        DOM.dateFilterInfo.innerHTML = '';
    };

    /** Accessible custom confirm dialog */
    const showConfirm = (message, onConfirm, onCancel) => {
        const overlay = document.createElement('div');
        overlay.className = 'confirm-overlay';
        overlay.setAttribute('role', 'dialog');
        overlay.setAttribute('aria-modal', 'true');
        overlay.setAttribute('aria-label', 'Confirmation dialog');

        const dialog = document.createElement('div');
        dialog.className = 'confirm-dialog';

        const msg = document.createElement('p');
        msg.className = 'confirm-dialog__message';
        msg.textContent = message;

        const actions = document.createElement('div');
        actions.className = 'confirm-dialog__actions';

        const confirmBtn = document.createElement('button');
        confirmBtn.className = 'btn btn--primary';
        confirmBtn.textContent = 'Confirm';

        const cancelBtn = document.createElement('button');
        cancelBtn.className = 'btn btn--secondary';
        cancelBtn.textContent = 'Cancel';

        const close = (result) => {
            overlay.remove();
            if (result && onConfirm) onConfirm();
            else if (!result && onCancel) onCancel();
        };

        confirmBtn.addEventListener('click', () => close(true));
        cancelBtn.addEventListener('click', () => close(false));
        overlay.addEventListener('keydown', (e) => { if (e.key === 'Escape') close(false); });

        actions.appendChild(cancelBtn);
        actions.appendChild(confirmBtn);
        dialog.appendChild(msg);
        dialog.appendChild(actions);
        overlay.appendChild(dialog);
        document.body.appendChild(overlay);

        // Focus trap
        confirmBtn.focus();
    };

    /** Calendar keyboard navigation */
    const setupCalendarKeyboard = (container) => {
        if (!container) return;
        container.addEventListener('keydown', (e) => {
            const focused = document.activeElement;
            if (!focused || !focused.classList.contains('calendar-day') || focused.classList.contains('calendar-day--empty')) return;

            const days = Array.from(container.querySelectorAll('.calendar-day:not(.calendar-day--empty)'));
            const idx = days.indexOf(focused);
            if (idx === -1) return;

            let target = -1;
            switch (e.key) {
                case 'ArrowRight': target = Math.min(idx + 1, days.length - 1); break;
                case 'ArrowLeft': target = Math.max(idx - 1, 0); break;
                case 'ArrowDown': target = Math.min(idx + 7, days.length - 1); break;
                case 'ArrowUp': target = Math.max(idx - 7, 0); break;
                case 'Home': target = 0; break;
                case 'End': target = days.length - 1; break;
                case 'Enter': case ' ': focused.click(); e.preventDefault(); return;
                default: return;
            }
            if (target >= 0 && target < days.length) {
                e.preventDefault();
                days[target].focus();
            }
        });
    };

    return {
        cacheDOM, getDOM, renderEntries, updateStats, showModal, closeModal,
        printEntry, updateCharCount, toggleTheme, showToast, updateAriaSelected,
        renderCalendar, showDateFilter, hideDateFilter, showConfirm, setupCalendarKeyboard
    };
})();

/**
 * PRIVACY MODULE
 * Handles Secret Folder password, unlock, reset, and AES-GCM encryption
 */
const PrivacyModule = (() => {
    const HASH_KEY = 'mindlog_secret_hash';
    const ENC_SALT_KEY = 'mindlog_enc_salt';

    let modal, form, passwordInput, confirmInput, confirmGroup,
        modalTitle, modalSubtitle, submitBtn, errorEl, resetBtn, closeBtn;
    let onUnlockCallback = null;
    let sessionKey = null;

    const cacheDOM = () => {
        modal = document.getElementById('secretModal');
        form = document.getElementById('secretForm');
        passwordInput = document.getElementById('secretPassword');
        confirmInput = document.getElementById('secretConfirm');
        confirmGroup = document.getElementById('secretConfirmGroup');
        modalTitle = document.getElementById('secretModalTitle');
        modalSubtitle = document.getElementById('secretModalSubtitle');
        submitBtn = document.getElementById('secretSubmitBtn');
        errorEl = document.getElementById('secretError');
        resetBtn = document.getElementById('secretResetBtn');
        closeBtn = document.getElementById('secretCloseBtn');
    };

    const hashPassword = async (text) => {
        try {
            if (typeof crypto !== 'undefined' && crypto.subtle) {
                const encoder = new TextEncoder();
                const data = encoder.encode(text);
                const buffer = await crypto.subtle.digest('SHA-256', data);
                return Array.from(new Uint8Array(buffer))
                    .map(b => b.toString(16).padStart(2, '0'))
                    .join('');
            }
        } catch (e) {
            // crypto.subtle unavailable — use fallback
        }
        // Fallback: cyrb128 multi-round hash (stronger than single DJB)
        let h1 = 0xdeadbeef, h2 = 0x41c6ce57;
        for (let i = 0; i < text.length; i++) {
            const ch = text.charCodeAt(i);
            h1 = Math.imul(h1 ^ ch, 2654435761);
            h2 = Math.imul(h2 ^ ch, 1597334677);
        }
        h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
        h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
        return 'fb_' + (h2 >>> 0).toString(16).padStart(8, '0') + (h1 >>> 0).toString(16).padStart(8, '0');
    };

    /** AES-GCM Encryption (PBKDF2 key derivation) */
    const deriveEncKey = async (password) => {
        if (typeof crypto === 'undefined' || !crypto.subtle) return null;
        try {
            let saltHex = localStorage.getItem(ENC_SALT_KEY);
            if (!saltHex) {
                const s = crypto.getRandomValues(new Uint8Array(16));
                saltHex = Array.from(s).map(b => b.toString(16).padStart(2, '0')).join('');
                localStorage.setItem(ENC_SALT_KEY, saltHex);
            }
            const saltBytes = new Uint8Array(saltHex.match(/.{2}/g).map(h => parseInt(h, 16)));
            const keyMaterial = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveKey']);
            return await crypto.subtle.deriveKey(
                { name: 'PBKDF2', salt: saltBytes, iterations: 100000, hash: 'SHA-256' },
                keyMaterial, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']
            );
        } catch (e) { return null; }
    };

    const encryptText = async (text, key) => {
        if (!key) return text;
        const iv = crypto.getRandomValues(new Uint8Array(12));
        const encoded = new TextEncoder().encode(text);
        const cipherBuf = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, encoded);
        const combined = new Uint8Array(iv.length + cipherBuf.byteLength);
        combined.set(iv);
        combined.set(new Uint8Array(cipherBuf), iv.length);
        return 'enc:' + btoa(String.fromCharCode(...combined));
    };

    const decryptText = async (cipherStr, key) => {
        if (!key || typeof cipherStr !== 'string' || !cipherStr.startsWith('enc:')) return cipherStr;
        try {
            const combined = Uint8Array.from(atob(cipherStr.slice(4)), c => c.charCodeAt(0));
            const iv = combined.slice(0, 12);
            const data = combined.slice(12);
            const plainBuf = await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, key, data);
            return new TextDecoder().decode(plainBuf);
        } catch (e) { return cipherStr; }
    };

    const cacheSessionKey = async (password) => { sessionKey = await deriveEncKey(password); };
    const hasSessionKey = () => !!sessionKey;

    const encryptEntry = async (entry) => {
        if (!sessionKey || !entry.isPrivate) return entry;
        return { ...entry, title: await encryptText(entry.title, sessionKey), content: await encryptText(entry.content, sessionKey) };
    };

    const decryptEntry = async (entry) => {
        if (!sessionKey || !entry.isPrivate) return entry;
        try {
            return { ...entry, title: await decryptText(entry.title, sessionKey), content: await decryptText(entry.content, sessionKey) };
        } catch { return { ...entry, title: '[Encrypted]', content: '[Unable to decrypt]' }; }
    };

    const decryptEntries = async (entries) => Promise.all(entries.map(e => decryptEntry(e)));

    const getStoredHash = () => localStorage.getItem(HASH_KEY);
    const isFirstTime = () => !getStoredHash();

    const showError = (msg) => {
        if (errorEl) { errorEl.textContent = msg; errorEl.style.display = 'block'; }
    };

    const clearError = () => {
        if (errorEl) { errorEl.textContent = ''; errorEl.style.display = 'none'; }
    };

    const show = (callback) => {
        if (!modal) return;
        onUnlockCallback = callback;
        clearError();
        if (passwordInput) passwordInput.value = '';
        if (confirmInput) confirmInput.value = '';

        if (isFirstTime()) {
            if (modalTitle) modalTitle.textContent = 'Set Secret Password';
            if (modalSubtitle) modalSubtitle.textContent = 'Create a password to protect your secret entries.';
            if (submitBtn) submitBtn.textContent = 'Set Password';
            if (confirmGroup) confirmGroup.style.display = 'block';
            if (confirmInput) confirmInput.setAttribute('required', '');
            if (resetBtn) resetBtn.style.display = 'none';
        } else {
            if (modalTitle) modalTitle.textContent = 'Secret Folder';
            if (modalSubtitle) modalSubtitle.textContent = 'Enter your password to view private entries.';
            if (submitBtn) submitBtn.textContent = 'Unlock';
            if (confirmGroup) confirmGroup.style.display = 'none';
            if (confirmInput) confirmInput.removeAttribute('required');
            if (resetBtn) resetBtn.style.display = 'block';
        }

        modal.classList.add('lock-screen--active');
        if (passwordInput) passwordInput.focus();
    };

    const hide = () => {
        if (modal) modal.classList.remove('lock-screen--active');
        onUnlockCallback = null;
    };

    const ensurePasswordSet = () => {
        return new Promise((resolve) => {
            if (!isFirstTime()) { resolve(true); return; }
            show(() => { resolve(true); });
            const origHide = hide;
            closeBtn.onclick = () => { origHide(); resolve(false); };
        });
    };

    const handleReset = () => {
        UIModule.showConfirm('⚠️ This will permanently delete ALL your private entries and secret folder password.\n\nNormal entries will be kept.\n\nAre you sure?', () => {
            StateModule.deletePrivateEntries();
            localStorage.removeItem(HASH_KEY);
            localStorage.removeItem(ENC_SALT_KEY);
            sessionKey = null;
            hide();
            location.reload();
        });
    };

    const init = () => {
        cacheDOM();
        if (closeBtn) closeBtn.addEventListener('click', hide);
        if (resetBtn) resetBtn.addEventListener('click', handleReset);

        if (form) {
            form.addEventListener('submit', async (e) => {
                e.preventDefault();
                clearError();
                const password = passwordInput ? passwordInput.value : '';

                try {
                    if (isFirstTime()) {
                        const confirmVal = confirmInput ? confirmInput.value : '';
                        if (password.length < 4) { showError('Password must be at least 4 characters.'); return; }
                        if (password !== confirmVal) { showError('Passwords do not match.'); return; }
                        const hash = await hashPassword(password);
                        localStorage.setItem(HASH_KEY, hash);
                        await cacheSessionKey(password);
                        const cb = onUnlockCallback;
                        hide();
                        if (typeof cb === 'function') cb();
                    } else {
                        const storedHash = getStoredHash();
                        const inputHash = await hashPassword(password);
                        if (inputHash === storedHash) {
                            await cacheSessionKey(password);
                            const cb = onUnlockCallback;
                            hide();
                            if (typeof cb === 'function') cb();
                        } else {
                            showError('Incorrect password. Try again.');
                        }
                    }
                } catch (err) {
                    showError('An error occurred. Please try again.');
                }
            });
        }
    };

    return { init, show, hide, isFirstTime, ensurePasswordSet, encryptEntry, decryptEntry, decryptEntries, hasSessionKey, cacheSessionKey };
})();

/**
 * APP MODULE
 * Orchestrates event listeners and initialization
 */
const AppModule = (() => {
    let initialized = false;
    let secretFolderOpen = false;
    let currentView = 'list';
    const now = new Date();
    let calendarYear = now.getFullYear();
    let calendarMonth = now.getMonth();

    const initJournal = () => {
        if (initialized) return;
        initialized = true;
        StateModule.init();
        UIModule.cacheDOM();
        PrivacyModule.init();
        const savedTheme = StorageModule.getTheme();
        UIModule.toggleTheme(savedTheme);
        refreshUI();
        setupEventListeners();
        // Wire calendar keyboard navigation
        const DOM = UIModule.getDOM();
        if (DOM.calendarContainer) UIModule.setupCalendarKeyboard(DOM.calendarContainer);
    };

    const init = () => { initJournal(); };

    const setActiveToggle = () => {
        const DOM = UIModule.getDOM();
        if (DOM.listViewBtn) DOM.listViewBtn.classList.toggle('btn--active', currentView === 'list');
        if (DOM.calendarViewBtn) DOM.calendarViewBtn.classList.toggle('btn--active', currentView === 'calendar');
        UIModule.updateAriaSelected(currentView);
    };

    const refreshUI = () => {
        const DOM = UIModule.getDOM();

        if (secretFolderOpen) {
            const filtered = StateModule.getFilteredPrivateEntries();
            if (PrivacyModule.hasSessionKey()) {
                PrivacyModule.decryptEntries(filtered).then(decrypted => UIModule.renderEntries(decrypted));
            } else {
                UIModule.renderEntries(filtered);
            }
            if (DOM.calendarContainer) DOM.calendarContainer.style.display = 'none';
            UIModule.hideDateFilter();
        } else if (currentView === 'calendar') {
            if (DOM.calendarContainer) DOM.calendarContainer.style.display = '';
            UIModule.renderCalendar(calendarYear, calendarMonth, StateModule.getAllEntries(), StateModule.getSelectedDate());
            UIModule.renderEntries(StateModule.getFilteredEntries());
            if (StateModule.getSelectedDate()) {
                UIModule.showDateFilter(StateModule.getSelectedDate());
            } else {
                UIModule.hideDateFilter();
            }
        } else {
            if (DOM.calendarContainer) DOM.calendarContainer.style.display = 'none';
            UIModule.hideDateFilter();
            UIModule.renderEntries(StateModule.getFilteredEntries());
        }

        UIModule.updateStats(StateModule.getStats());
        setActiveToggle();
    };

    const setupEventListeners = () => {
        const DOM = UIModule.getDOM();

        if (DOM.themeToggle) {
            DOM.themeToggle.addEventListener('click', () => {
                const current = StorageModule.getTheme();
                const next = current === 'dark' ? 'light' : 'dark';
                StorageModule.setTheme(next);
                UIModule.toggleTheme(next);
            });
        }

        if (DOM.addEntryBtn) {
            DOM.addEntryBtn.addEventListener('click', () => UIModule.showModal());
        }

        if (DOM.entryModal) {
            const closeBtn = DOM.entryModal.querySelector('.close-modal');
            const cancelBtn = DOM.entryModal.querySelector('.cancel-modal');
            if (closeBtn) closeBtn.addEventListener('click', () => UIModule.closeModal());
            if (cancelBtn) cancelBtn.addEventListener('click', () => UIModule.closeModal());
        }

        if (DOM.contentArea) {
            DOM.contentArea.addEventListener('input', (e) => UIModule.updateCharCount(e.target.value.length));
        }

        // Form Submit (with validation + encryption)
        if (DOM.entryForm) {
            DOM.entryForm.addEventListener('submit', async (e) => {
                e.preventDefault();
                const formData = new FormData(DOM.entryForm);
                const entryData = {
                    title: formData.get('title'),
                    mood: formData.get('mood'),
                    content: formData.get('content'),
                    isPrivate: !!formData.get('isPrivate')
                };

                const validation = Utils.validateEntry(entryData);
                if (!validation.valid) { UIModule.showToast(validation.errors[0], 'error'); return; }

                const entryIdInput = document.getElementById('entryId');
                const id = entryIdInput ? entryIdInput.value : "";

                if (id) {
                    let dataToSave = entryData;
                    if (entryData.isPrivate && PrivacyModule.hasSessionKey()) {
                        dataToSave = await PrivacyModule.encryptEntry(entryData);
                    }
                    StateModule.updateEntry(id, dataToSave);
                    UIModule.showToast('Entry updated ✓');
                } else {
                    if (entryData.isPrivate && PrivacyModule.isFirstTime()) {
                        UIModule.closeModal();
                        PrivacyModule.ensurePasswordSet().then(async (passwordSet) => {
                            if (passwordSet) {
                                let dataToSave = entryData;
                                if (PrivacyModule.hasSessionKey()) dataToSave = await PrivacyModule.encryptEntry(entryData);
                                const result = StateModule.addEntry(dataToSave);
                                if (result.error) { UIModule.showToast(result.error[0], 'error'); }
                                else { UIModule.showToast('Private entry saved ✓'); }
                                refreshUI();
                            }
                        });
                        return;
                    }
                    let dataToSave = entryData;
                    if (entryData.isPrivate && PrivacyModule.hasSessionKey()) {
                        dataToSave = await PrivacyModule.encryptEntry(entryData);
                    }
                    const result = StateModule.addEntry(dataToSave);
                    if (result.error) { UIModule.showToast(result.error[0], 'error'); return; }
                    UIModule.showToast('Entry saved ✓');
                }

                UIModule.closeModal();
                refreshUI();
            });
        }

        // Search (debounced 250ms)
        if (DOM.searchInput) {
            const debouncedSearch = Utils.debounce((val) => {
                StateModule.setSearchQuery(val);
                refreshUI();
            }, 250);
            DOM.searchInput.addEventListener('input', (e) => debouncedSearch(e.target.value));
        }

        if (DOM.moodFilter) {
            DOM.moodFilter.addEventListener('change', (e) => { StateModule.setFilter(e.target.value); refreshUI(); });
        }

        // Secret Folder Button
        if (DOM.secretFolderBtn) {
            DOM.secretFolderBtn.addEventListener('click', () => {
                if (!StateModule.hasPrivateEntries() && PrivacyModule.isFirstTime()) {
                    UIModule.showToast('No private entries yet. Mark an entry as private to use the Secret Folder.', 'info');
                    return;
                }
                PrivacyModule.show(() => {
                    secretFolderOpen = true;
                    StateModule.setFilter('all');
                    StateModule.setSearchQuery('');
                    if (DOM.moodFilter) DOM.moodFilter.value = 'all';
                    if (DOM.searchInput) DOM.searchInput.value = '';
                    refreshUI();
                    const sectionTitle = document.querySelector('.entries-section .section-title');
                    if (sectionTitle) sectionTitle.textContent = '\uD83D\uDD10 Secret Folder';

                    if (!document.getElementById('backToJournalBtn')) {
                        const backBtn = document.createElement('button');
                        backBtn.id = 'backToJournalBtn';
                        backBtn.className = 'btn btn--secondary';
                        backBtn.style.marginBottom = '1rem';
                        backBtn.textContent = '← Back to Journal';
                        backBtn.setAttribute('aria-label', 'Return to journal view');
                        backBtn.addEventListener('click', () => {
                            secretFolderOpen = false;
                            backBtn.remove();
                            if (sectionTitle) sectionTitle.textContent = 'Your Journal';
                            StateModule.setFilter('all');
                            StateModule.setSearchQuery('');
                            if (DOM.moodFilter) DOM.moodFilter.value = 'all';
                            if (DOM.searchInput) DOM.searchInput.value = '';
                            refreshUI();
                        });
                        const entriesSection = document.querySelector('.entries-section');
                        if (entriesSection && DOM.entriesList) entriesSection.insertBefore(backBtn, DOM.entriesList);
                    }
                });
            });
        }

        // Entry Actions (Event Delegation)
        if (DOM.entriesList) {
            DOM.entriesList.addEventListener('click', (e) => {
                const card = e.target.closest('.entry-card');
                if (!card) return;
                const id = card.getAttribute('data-id');

                if (e.target.classList.contains('edit-btn')) {
                    const entry = StateModule.getAllEntries().find(ent => ent.id === id);
                    if (entry) {
                        if (entry.isPrivate && PrivacyModule.hasSessionKey()) {
                            PrivacyModule.decryptEntry(entry).then(dec => UIModule.showModal(dec));
                        } else { UIModule.showModal(entry); }
                    }
                }

                if (e.target.classList.contains('delete-btn')) {
                    UIModule.showConfirm('Are you sure you want to delete this memory?', () => {
                        StateModule.deleteEntry(id);
                        UIModule.showToast('Entry deleted', 'info');
                        refreshUI();
                    });
                }

                if (e.target.classList.contains('print-btn')) {
                    const entry = StateModule.getAllEntries().find(ent => ent.id === id);
                    if (entry) {
                        if (entry.isPrivate && PrivacyModule.hasSessionKey()) {
                            PrivacyModule.decryptEntry(entry).then(dec => UIModule.printEntry(dec));
                        } else { UIModule.printEntry(entry); }
                    }
                }
            });
        }

        // View Toggle
        if (DOM.listViewBtn) {
            DOM.listViewBtn.addEventListener('click', () => { currentView = 'list'; StateModule.setSelectedDate(null); refreshUI(); });
        }
        if (DOM.calendarViewBtn) {
            DOM.calendarViewBtn.addEventListener('click', () => { currentView = 'calendar'; refreshUI(); });
        }

        // Calendar nav + day clicks
        if (DOM.calendarContainer) {
            DOM.calendarContainer.addEventListener('click', (e) => {
                if (e.target.id === 'calPrev' || e.target.closest('#calPrev')) {
                    calendarMonth--;
                    if (calendarMonth < 0) { calendarMonth = 11; calendarYear--; }
                    UIModule.renderCalendar(calendarYear, calendarMonth, StateModule.getAllEntries(), StateModule.getSelectedDate());
                    return;
                }
                if (e.target.id === 'calNext' || e.target.closest('#calNext')) {
                    calendarMonth++;
                    if (calendarMonth > 11) { calendarMonth = 0; calendarYear++; }
                    UIModule.renderCalendar(calendarYear, calendarMonth, StateModule.getAllEntries(), StateModule.getSelectedDate());
                    return;
                }
                const dayBtn = e.target.closest('.calendar-day:not(.calendar-day--empty)');
                if (dayBtn && dayBtn.dataset.date) { StateModule.setSelectedDate(dayBtn.dataset.date); refreshUI(); }
            });
        }

        if (DOM.dateFilterInfo) {
            DOM.dateFilterInfo.addEventListener('click', (e) => {
                if (e.target.id === 'clearDateFilter' || e.target.closest('#clearDateFilter')) {
                    StateModule.setSelectedDate(null);
                    refreshUI();
                }
            });
        }

        // Export/Import
        const exportBtn = document.getElementById('exportBtn');
        if (exportBtn) {
            exportBtn.addEventListener('click', () => { StorageModule.exportData(); UIModule.showToast('Backup downloaded ✓'); });
        }

        const importBtn = document.getElementById('importBtn');
        const importFile = document.getElementById('importFile');
        if (importBtn && importFile) {
            importBtn.addEventListener('click', () => importFile.click());
            importFile.addEventListener('change', (e) => {
                const file = e.target.files[0];
                if (!file) return;
                StorageModule.importData(file)
                    .then((count) => { StateModule.reloadEntries(); refreshUI(); UIModule.showToast(`Imported ${count} entries ✓`); })
                    .catch(() => UIModule.showToast('Import failed: invalid backup file.', 'error'));
                importFile.value = '';
            });
        }
    };

    return { init };
})();

// Initialize
if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', AppModule.init);
} else {
    AppModule.init();
}

// Register Service Worker
if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => {
        navigator.serviceWorker.register('./service-worker.js')
            .catch(err => console.warn('SW registration failed:', err));
    });
}
