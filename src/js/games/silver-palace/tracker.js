import { clearSavedData, loadSavedData, mergeAndSaveImport, validateImport } from './tracker-storage.js';
import { BANNER_MAP, calculateBannerStats } from './tracker-stats.js';

const importInput = document.getElementById('import-file-input');
const exportBtn = document.getElementById('export-btn');
const clearDataBtn = document.getElementById('clear-data-btn');

const importPullsBtn = document.getElementById('import-pulls-btn');
const importDialog = document.getElementById('import-pulls-dialog');
const closeDialogBtn = document.getElementById('close-import-dialog-btn');
const psCommandEl = document.getElementById('ps-command');
const copyCmdBtn = document.getElementById('copy-cmd-btn');
const downloadScriptLink = document.getElementById('download-script-link');
const pasteClipboardBtn = document.getElementById('paste-clipboard-btn');
const importTextarea = document.getElementById('import-json-textarea');
const installDirInput = document.getElementById('install-dir-input');
const installDirHintEl = document.getElementById('install-dir-hint');
const importErrorEl = document.getElementById('import-error');

const confirmDialog = document.getElementById('confirm-dialog');
const confirmTitleEl = document.getElementById('confirm-dialog-title');
const confirmMessageEl = document.getElementById('confirm-dialog-message');
const confirmOkBtn = document.getElementById('confirm-ok-btn');
const confirmCancelBtn = document.getElementById('confirm-cancel-btn');
const closeConfirmDialogBtn = document.getElementById('close-confirm-dialog-btn');

const toastEl = document.getElementById('toast');

const SERVER_LABELS = {
    '976': 'Asia',
    '977': 'TW/HK/MO',
    '978': 'Europe',
    '979': 'North America',
};

const RED_PITY_START = {
    'limited-repertoire': 91,
    'limited-monologue': 78,
    'standard-repertoire': 78,
    'standard-monologue': 78,
    'debut-performance': 50,
};

const MAX_PITY_5 = {
    'limited-repertoire': 100,
    'limited-monologue': 80,
    'standard-repertoire': 80,
    'standard-monologue': 80,
    'debut-performance': 50,
};

const MAX_PITY_4 = 10;

const scriptUrl = new URL(
    `${import.meta.env.BASE_URL}pull-tracker-scripts/export-pulls-from-silver-palace.ps1`,
    window.location.href
).href;

let psCommand;
let toastTimer;

function slugify(name) {
    return name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
}

function getPityClass(pity, bannerKey) {
    if (pity >= RED_PITY_START[bannerKey]) return 'pull-pity--high';
    if (pity <= 65) return 'pull-pity--low';
    return 'pull-pity--mid';
}

function buildPsCommand(installDir = '') {
    let cleaned = installDir.trim().replace(/^["']+|["']+$/g, '');
    if (!/^[a-zA-Z]:[\\/]?$/.test(cleaned)) {
        cleaned = cleaned.replace(/[\\/]+$/, '');
    }

    if (!cleaned) {
        return `iex "& { $(irm '${scriptUrl}') }"`;
    }

    const escaped = cleaned.replace(/'/g, "''");
    return `& ([scriptblock]::Create((irm '${scriptUrl}'))) -InstallDir '${escaped}'`;
}

function showToast(message) {
    toastEl.textContent = message;
    toastEl.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
        toastEl.hidden = true;
    }, 3500);
}

function updatePsCommand() {
    psCommand = buildPsCommand(installDirInput.value);
    psCommandEl.textContent = psCommand;
    copyCmdBtn.textContent = 'Copy';
    installDirHintEl.hidden = !installDirInput.value.trim();
}

function confirmAction({ title, message, confirmLabel = 'Continue', confirmClass = 'btn--import-pulls' }) {
    confirmTitleEl.textContent = title;
    confirmMessageEl.textContent = message;
    confirmOkBtn.textContent = confirmLabel;
    confirmOkBtn.className = `btn ${confirmClass}`;

    return new Promise((resolve) => {
        const cleanup = (result) => {
            confirmOkBtn.removeEventListener('click', onConfirm);
            confirmCancelBtn.removeEventListener('click', onCancel);
            closeConfirmDialogBtn.removeEventListener('click', onCancel);
            confirmDialog.removeEventListener('cancel', onCancel);
            confirmDialog.removeEventListener('click', onBackdropClick);
            confirmDialog.close();
            resolve(result);
        };

        const onConfirm = () => cleanup(true);
        const onCancel = () => cleanup(false);
        const onBackdropClick = (e) => {
            if (e.target === confirmDialog) cleanup(false);
        };

        confirmOkBtn.addEventListener('click', onConfirm);
        confirmCancelBtn.addEventListener('click', onCancel);
        closeConfirmDialogBtn.addEventListener('click', onCancel);
        confirmDialog.addEventListener('cancel', onCancel);
        confirmDialog.addEventListener('click', onBackdropClick);

        confirmDialog.showModal();
    });
}

function createCircleEl(tag, item, badgeText, pityColorClass, ariaLabel, title) {
    const circle = document.createElement(tag);
    circle.className = 'pull-circle';
    if (item.isStandard) circle.classList.add('pull-circle--standard');
    if (item.isLimited) circle.classList.add('pull-circle--limited');
    circle.setAttribute('aria-label', ariaLabel);
    circle.title = title;

    const badge = document.createElement('span');
    badge.className = pityColorClass ? `pull-pity ${pityColorClass}` : 'pull-pity';
    badge.setAttribute('aria-hidden', 'true');
    badge.textContent = badgeText;

    circle.append(badge);

    const img = document.createElement('img');
    img.src = `${import.meta.env.BASE_URL}images/silver-palace/${slugify(item.name)}.webp`;
    img.width = 64;
    img.height = 64;
    img.alt = '';
    img.loading = 'lazy';
    img.decoding = 'async';
    img.addEventListener('error', () => img.remove());

    circle.prepend(img);

    return circle;
}

function renderBanner(bannerKey, groups, stats) {
    const win = document.querySelector(`.banner-window[data-banner="${bannerKey}"]`);
    if (!win) return;

    const list = win.querySelector('.banner-items');
    list.replaceChildren(
        ...groups.map((group) => {
            if (group.complete && group.items.length === 1) {
                const item = group.items[0];
                return createCircleEl(
                    'li',
                    item,
                    group.totalPity,
                    getPityClass(group.totalPity, bannerKey),
                    `${item.name} ${group.totalPity}`,
                    `${item.name} (${group.totalPity})`
                );
            }

            const li = document.createElement('li');
            li.className = group.complete ? 'pity-group' : 'pity-group pity-group--pending';

            group.items.forEach((item) => {
                const ariaLabel = item.isStandard
                    ? `${item.name} ${item.pity}`
                    : `${item.name} ${group.totalPity} (${item.pity} after previous 5★)`;
                const title = item.isStandard
                    ? `${item.name} (${item.pity})`
                    : `${item.name} (${group.totalPity} pity, ${item.pity} after previous 5★)`;

                li.append(createCircleEl('div', item, item.pity, null, ariaLabel, title));
            });
            if (group.complete) {
                const totalEl = document.createElement('span');
                totalEl.className = `pity-group-total ${getPityClass(group.totalPity, bannerKey)}`;
                totalEl.setAttribute('aria-hidden', 'true');
                totalEl.textContent = group.totalPity;
                li.append(totalEl);
            }

            return li;
        })
    );

    win.querySelector('[data-stat="total-pulls"]').textContent = stats.totalPulls;
    win.querySelector('[data-stat="average-pity"]').textContent = stats.averagePity;
    win.querySelector('[data-stat="pity-5"]').textContent = `${stats.pity5}/${MAX_PITY_5[bannerKey]}`;
    win.querySelector('[data-stat="pity-4"]').textContent = `${stats.pity4}/${MAX_PITY_4}`;
}

function renderAllBanners(pools = {}) {
    for (const [poolId, bannerKey] of Object.entries(BANNER_MAP)) {
        const { groups, stats } = calculateBannerStats(pools[poolId]?.pulls ?? [], bannerKey);
        renderBanner(bannerKey, groups, stats);
    }
}

async function handleImport(parsed) {
    validateImport(parsed);

    const saved = loadSavedData();
    const savedServer = saved.server_id != null ? String(saved.server_id) : null;
    const incomingServer = parsed.server_id != null ? String(parsed.server_id) : null;

    if (saved.total_pulls > 0 && savedServer && incomingServer && savedServer !== incomingServer) {
        const ok = await confirmAction({
            title: 'Different Server Detected',
            message:
                `Your saved pulls are from ${SERVER_LABELS[savedServer] ?? `Server ${savedServer}`}, ` +
                `but this import is from ${SERVER_LABELS[incomingServer] ?? `Server ${incomingServer}`}. ` +
                `Continuing will merge pulls from both servers together. You should get the correct data but if you insist you can continue...`,
            confirmLabel: 'Continue',
            confirmClass: 'btn--import-pulls',
        });
        if (!ok) return null;
    }

    return mergeAndSaveImport(parsed);
}

async function importFromJsonText(rawText) {
    importErrorEl.textContent = '';
    importErrorEl.hidden = true;
    const trimmed = rawText.trim();
    if (!trimmed) {
        throw new Error('Clipboard is empty. Run the PowerShell script first.');
    }
    if (trimmed.startsWith('iex ') || trimmed.startsWith('irm ') || trimmed.startsWith('& ([scriptblock]::Create(')) {
        throw new Error('You still have the PowerShell command in your clipboard, run it in PowerShell first.');
    }

    let parsed;
    try {
        parsed = JSON.parse(trimmed);
    } catch {
        throw new Error('Clipboard does not contain valid JSON. Make sure the script finished running.');
    }

    const updated = await handleImport(parsed);
    if (!updated) return;

    renderAllBanners(updated.pools);
    importTextarea.value = '';
    importDialog.close();
    showToast(`Imported ${Object.values(parsed.pools).reduce((sum, pool) => sum + (pool?.pulls?.length ?? 0), 0)} pulls (${updated.total_pulls} total saved).`);
}

installDirInput.addEventListener('input', updatePsCommand);

importPullsBtn.addEventListener('click', () => {
    importErrorEl.textContent = '';
    importErrorEl.hidden = true;
    importTextarea.value = '';
    installDirInput.value = '';
    updatePsCommand();
    importDialog.showModal();
});

closeDialogBtn.addEventListener('click', () => importDialog.close());

importDialog.addEventListener('click', (e) => {
    if (e.target === importDialog) importDialog.close();
});

copyCmdBtn.addEventListener('click', async () => {
    try {
        await navigator.clipboard.writeText(psCommand);
        copyCmdBtn.textContent = 'Copied ✓';
        setTimeout(() => {
            copyCmdBtn.textContent = 'Copy';
        }, 1500);
    } catch {
        const range = document.createRange();
        range.selectNodeContents(psCommandEl);
        const sel = window.getSelection();
        sel.removeAllRanges();
        sel.addRange(range);
    }
});

pasteClipboardBtn.addEventListener('click', async () => {
    try {
        if (!navigator.clipboard?.readText) {
            throw new Error('Browser blocked clipboard access. Click the box below and press Ctrl+V.');
        }
        const text = await navigator.clipboard.readText();
        await importFromJsonText(text);
    } catch (err) {
        importErrorEl.textContent = err.message;
        importErrorEl.hidden = false;
        importTextarea.focus();
    }
});

importTextarea.addEventListener('paste', async (e) => {
    const pasted = e.clipboardData?.getData('text');
    if (!pasted) return;
    e.preventDefault();
    importTextarea.value = pasted;
    try {
        await importFromJsonText(pasted);
    } catch (err) {
        importErrorEl.textContent = err.message;
        importErrorEl.hidden = false;
    }
});

importInput.addEventListener('change', async () => {
    const file = importInput.files[0];
    if (!file) return;

    try {
        const parsed = JSON.parse(await file.text());
        const updated = await handleImport(parsed);
        if (!updated) return;

        renderAllBanners(updated.pools);
        showToast(`Imported ${Object.values(parsed.pools).reduce((sum, pool) => sum + (pool?.pulls?.length ?? 0), 0)} pulls (${updated.total_pulls} total saved).`);
    } catch (err) {
        console.error(err);
        alert(`Import failed: ${err.message}`);
    } finally {
        importInput.value = '';
    }
});

exportBtn.addEventListener('click', () => {
    const data = loadSavedData();
    const now = new Date();

    const payload = {
        game: data.game,
        server_id: data.server_id,
        exported_at: now.toISOString(),
        total_pulls: data.total_pulls,
        pools: data.pools,
    };

    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);

    const a = document.createElement('a');
    a.href = url;
    a.download = `silver-palace-pulls-${now.toISOString().slice(0, 10)}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
});

clearDataBtn.addEventListener('click', async () => {
    const saved = loadSavedData();
    if (saved.total_pulls === 0 && Object.keys(saved.pools).length === 0) {
        showToast('No saved data to clear.');
        return;
    }

    const ok = await confirmAction({
        title: 'Clear All Pull Data?',
        message: `This will permanently delete ${saved.total_pulls} saved pulls from this browser. Export a backup first if you want to keep them.`,
        confirmLabel: 'Clear Data',
        confirmClass: 'btn--clear',
    });
    if (!ok) return;

    const cleared = clearSavedData();
    renderAllBanners(cleared.pools);
    showToast('Cleared all saved pull data.');
});

psCommand = buildPsCommand();
psCommandEl.textContent = psCommand;
downloadScriptLink.href = scriptUrl;
renderAllBanners(loadSavedData().pools);