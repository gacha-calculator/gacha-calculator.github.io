import { clearSavedData, createProfile, getProfiles, loadSavedData, mergeAndSaveImport, renameActiveProfile, saveCharacterOffsets, setActiveProfile, validateImport } from './tracker-storage.js';
import { BANNER_MAP, calculateBannerStats } from './tracker-stats.js';
import { signInWithEmail, signInWithProvider, signOut, supabase, syncPulls } from './tracker-sync.js';

const dataActionsBtn = document.getElementById('data-actions-btn');
const dataActionsDialog = document.getElementById('data-actions-dialog');
const closeDataDialogBtn = document.getElementById('close-data-dialog-btn');
const syncBtn = document.getElementById('sync-btn');

const importInput = document.getElementById('import-file-input');
const exportBtn = document.getElementById('export-btn');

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

const charactersToggleBtn = document.getElementById('characters-toggle-btn');
const charactersEditBtn = document.getElementById('characters-edit-btn');
const charactersGrid = document.getElementById('characters-grid');

const profileSelect = document.getElementById('profile-select');
const renameProfileBtn = document.getElementById('rename-profile-btn');
const clearDataBtn = document.getElementById('clear-data-btn');
const addProfileBtn = document.getElementById('add-profile-btn');

const renameProfileDialog = document.getElementById('rename-profile-dialog');
const closeRenameDialogBtn = document.getElementById('close-rename-dialog-btn');
const renameProfileForm = document.getElementById('rename-profile-form');
const renameProfileInput = document.getElementById('rename-profile-input');
const cancelRenameBtn = document.getElementById('cancel-rename-btn');

const syncDialog = document.getElementById('sync-dialog');
const closeSyncDialogBtn = document.getElementById('close-sync-dialog-btn');
const syncLoggedOutEl = document.getElementById('sync-logged-out');
const syncLoggedInEl = document.getElementById('sync-logged-in');
const syncUserLabelEl = document.getElementById('sync-user-label');
const oauthGoogleBtn = document.getElementById('oauth-google-btn');
const oauthDiscordBtn = document.getElementById('oauth-discord-btn');
const emailToggleBtn = document.getElementById('email-toggle-btn');
const emailAuthForm = document.getElementById('email-auth-form');
const authEmailInput = document.getElementById('auth-email-input');
const syncNowBtn = document.getElementById('sync-now-btn');
const signOutBtn = document.getElementById('sign-out-btn');
const syncStatusEl = document.getElementById('sync-status');

const syncConflictDialog = document.getElementById('sync-conflict-dialog');
const closeSyncConflictBtn = document.getElementById('close-sync-conflict-btn');
const syncConflictMessageEl = document.getElementById('sync-conflict-message');
const syncConflictCancelBtn = document.getElementById('sync-conflict-cancel-btn');
const syncConflictDiscardBtn = document.getElementById('sync-conflict-discard-btn');
const syncConflictMergeBtn = document.getElementById('sync-conflict-merge-btn');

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

const CHARACTER_ROSTER = [
    { name: 'Cinderella', rarity: 5 },
    { name: 'Cynthia II', rarity: 5 },
    { name: 'Detective', rarity: 5, defaultCopies: 1 },
    { name: 'Gratia', rarity: 5 },
    { name: 'Morgane', rarity: 5 },
    { name: 'Rex', rarity: 5 },
    { name: 'Tinsley', rarity: 5 },

    { name: 'Alf', rarity: 4, defaultCopies: 1 },
    { name: 'Argos', rarity: 4 },
    { name: 'Bentham', rarity: 4 },
    { name: 'Captain Kaboom', rarity: 4 },
    { name: 'Cordelia', rarity: 4, defaultCopies: 1 },
    { name: 'Feys', rarity: 4 },
    { name: 'Firtho', rarity: 4, defaultCopies: 1 },
    { name: 'Grimm', rarity: 4 },
    { name: 'Gucia', rarity: 4 },
    { name: 'Lorin', rarity: 4, defaultCopies: 1 },
    { name: 'Skink', rarity: 4 },
    { name: 'Susan', rarity: 4 },
];

const CHARACTER_RARITY = new Map(CHARACTER_ROSTER.map((c) => [c.name, c.rarity]));

const CHARACTER_DEFAULT_COPIES = new Map(
    CHARACTER_ROSTER.map((c) => [c.name, c.defaultCopies ?? 0])
);

const scriptUrl = new URL(
    `${import.meta.env.BASE_URL}pull-tracker-scripts/export-pulls-from-silver-palace.ps1`,
    window.location.href
).href;

let psCommand;
let toastTimer;
let isEditingCharacters = false;
let draftCharacterOffsets = null;

const urlParams = new URLSearchParams(window.location.search);
const hashParams = new URLSearchParams(window.location.hash.replace(/^#/, ''));
const authErrorDesc = hashParams.get('error_description') || urlParams.get('error_description');
let pendingLoginSync =
    hashParams.has('access_token') ||
    urlParams.has('code') ||
    Boolean(sessionStorage.getItem('sp_sync_after_login'));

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
                    : `${item.name} ${group.totalPity} (${item.pity} after the last standard 5★)`;
                const title = item.isStandard
                    ? `${item.name} (${item.pity})`
                    : `${item.name} (${group.totalPity} pity, ${item.pity} after the last standard 5★)`;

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

function getCharacterPullInfo(pools = {}) {
    const counts = {};
    const rarities = {};
    for (const pool of Object.values(pools)) {
        for (const pull of pool?.pulls ?? []) {
            if (pull.item_type_name === 'Character' && pull.item_name) {
                counts[pull.item_name] = (counts[pull.item_name] ?? 0) + 1;
                if (rarities[pull.item_name] == null) {
                    rarities[pull.item_name] = pull.level >= 3 ? 5 : 4;
                }
            }
        }
    }
    return { counts, rarities };
}

function getAllCharacterNames(pullCounts, pullRarities, offsets) {
    const names = new Set([
        ...CHARACTER_ROSTER.map((c) => c.name),
        ...Object.keys(pullCounts),
        ...Object.keys(offsets),
    ]);
    return [...names].sort((a, b) => {
        const ra = CHARACTER_RARITY.get(a) ?? pullRarities[a] ?? 4;
        const rb = CHARACTER_RARITY.get(b) ?? pullRarities[b] ?? 4;
        return rb - ra || a.localeCompare(b);
    });
}

function exitCharacterEditMode() {
    isEditingCharacters = false;
    draftCharacterOffsets = null;
    charactersEditBtn.textContent = 'Edit';
}

function renderCharacters(data = loadSavedData()) {
    const { counts: pullCounts, rarities: pullRarities } = getCharacterPullInfo(data.pools);
    const offsets = isEditingCharacters ? (draftCharacterOffsets ?? {}) : (data.character_offsets ?? {});
    const names = getAllCharacterNames(pullCounts, pullRarities, offsets);

    charactersGrid.replaceChildren(
        ...names.map((name) => {
            const pulled = pullCounts[name] ?? 0;
            const baseCopies = pulled + (CHARACTER_DEFAULT_COPIES.get(name) ?? 0);
            const offset = offsets[name] ?? 0;
            const copies = Math.max(0, baseCopies + offset);
            const owned = copies > 0;
            const dupes = Math.min(6, Math.max(0, copies - 1));
            const rarity = CHARACTER_RARITY.get(name) ?? pullRarities[name] ?? 4;

            const li = document.createElement('li');
            li.className = `character-card character-card--${rarity}`;
            if (!owned) li.classList.add('character-card--unowned');

            const avatar = document.createElement('div');
            avatar.className = 'character-card__avatar';

            const media = document.createElement('div');
            media.className = 'character-card__media';
            const img = document.createElement('img');
            img.src = `${import.meta.env.BASE_URL}images/silver-palace/${slugify(name)}.webp`;
            img.width = 68;
            img.height = 68;
            img.alt = name;
            img.loading = 'lazy';
            img.decoding = 'async';
            img.addEventListener('error', () => img.remove());
            media.append(img);
            avatar.append(media);

            if (!isEditingCharacters && owned) {
                const badge = document.createElement('span');
                badge.className = 'pull-pity';
                badge.textContent = `p${dupes}`;
                avatar.append(badge);
            }

            const label = document.createElement('span');
            label.className = 'character-name';
            label.textContent = name;

            li.append(avatar, label);

            if (isEditingCharacters) {
                if (owned) {
                    const controls = document.createElement('div');
                    controls.className = 'character-controls';

                    const decBtn = document.createElement('button');
                    decBtn.type = 'button';
                    decBtn.className = 'char-step-btn';
                    decBtn.textContent = '−';
                    decBtn.setAttribute('aria-label', `Decrease ${name}`);
                    decBtn.addEventListener('click', () => {
                        const nextCopies = copies > 7 ? 6 : Math.max(0, copies - 1);
                        const nextOffset = nextCopies - baseCopies;
                        if (nextOffset === 0) delete draftCharacterOffsets[name];
                        else draftCharacterOffsets[name] = nextOffset;
                        renderCharacters(data);
                    });

                    const badge = document.createElement('span');
                    badge.className = 'character-dupe';
                    badge.textContent = `p${dupes}`;

                    const incBtn = document.createElement('button');
                    incBtn.type = 'button';
                    incBtn.className = 'char-step-btn';
                    incBtn.textContent = '+';
                    incBtn.disabled = dupes >= 6;
                    incBtn.setAttribute('aria-label', `Increase ${name}`);
                    incBtn.addEventListener('click', () => {
                        if (dupes >= 6) return;
                        const nextCopies = copies + 1;
                        const nextOffset = nextCopies - baseCopies;
                        if (nextOffset === 0) delete draftCharacterOffsets[name];
                        else draftCharacterOffsets[name] = nextOffset;
                        renderCharacters(data);
                    });

                    controls.append(decBtn, badge, incBtn);
                    li.append(controls);
                } else {
                    const addBtn = document.createElement('button');
                    addBtn.type = 'button';
                    addBtn.className = 'btn btn--import-pulls char-add-btn';
                    addBtn.textContent = 'Add';
                    addBtn.addEventListener('click', () => {
                        const nextOffset = 1 - baseCopies;
                        if (nextOffset === 0) delete draftCharacterOffsets[name];
                        else draftCharacterOffsets[name] = nextOffset;
                        renderCharacters(data);
                    });
                    li.append(addBtn);
                }
            }

            return li;
        })
    );
}

function renderProfileSelect() {
    const { activeProfileId, profiles } = getProfiles();
    profileSelect.replaceChildren(
        ...profiles.map((p) => {
            const option = document.createElement('option');
            option.value = p.id;
            option.textContent = p.name;
            option.selected = p.id === activeProfileId;
            return option;
        })
    );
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

    exitCharacterEditMode();
    renderAllBanners(updated.pools);
    renderCharacters(updated);
    importTextarea.value = '';
    importDialog.close();
    showToast(`Imported ${Object.values(parsed.pools).reduce((sum, pool) => sum + (pool?.pulls?.length ?? 0), 0)} pulls (${updated.total_pulls} total saved).`);
    tryAutoSync();
}

function setSyncStatus(msg = '') {
    syncStatusEl.textContent = msg;
    syncStatusEl.hidden = !msg;
}

function updateSyncUi(session) {
    const signedIn = Boolean(session?.user);
    syncLoggedOutEl.hidden = signedIn;
    syncLoggedInEl.hidden = !signedIn;
    syncBtn.textContent = signedIn ? 'Synced' : 'Sign In & Sync';
    syncUserLabelEl.textContent = session?.user?.email || session?.user?.user_metadata?.full_name || 'Account';
}

function askSyncConflict({ cloudTotal, localTotal }) {
    if (syncDialog.open) syncDialog.close();

    syncConflictMessageEl.textContent =
        `Your account already has ${cloudTotal} pulls saved in the cloud, ` +
        `and this browser has ${localTotal} local pulls. ` +
        `Merge them or discard local pulls?`;

    return new Promise((resolve) => {
        const cleanup = (choice) => {
            syncConflictMergeBtn.removeEventListener('click', onMerge);
            syncConflictDiscardBtn.removeEventListener('click', onDiscard);
            syncConflictCancelBtn.removeEventListener('click', onCancel);
            closeSyncConflictBtn.removeEventListener('click', onCancel);
            syncConflictDialog.removeEventListener('cancel', onCancel);
            syncConflictDialog.removeEventListener('click', onBackdropClick);
            syncConflictDialog.close();
            resolve(choice);
        };

        const onMerge = () => cleanup('merge');
        const onDiscard = () => cleanup('discard');
        const onCancel = () => cleanup('cancel');
        const onBackdropClick = (e) => {
            if (e.target === syncConflictDialog) cleanup('cancel');
        };

        syncConflictMergeBtn.addEventListener('click', onMerge);
        syncConflictDiscardBtn.addEventListener('click', onDiscard);
        syncConflictCancelBtn.addEventListener('click', onCancel);
        closeSyncConflictBtn.addEventListener('click', onCancel);
        syncConflictDialog.addEventListener('cancel', onCancel);
        syncConflictDialog.addEventListener('click', onBackdropClick);

        syncConflictDialog.showModal();
    });
}

async function tryAutoSync() {
    const { data: { session } } = await supabase.auth.getSession();
    if (!session?.user) return;

    syncBtn.textContent = 'Syncing...';
    try {
        const updated = await syncPulls({ onFirstSyncConflict: askSyncConflict });
        if (!updated) return;
        renderProfileSelect();
        renderAllBanners(updated.pools);
        if (!isEditingCharacters) renderCharacters(updated);
    } catch (err) {
        showToast(`Saved locally, cloud sync failed: ${err.message}`);
    } finally {
        const { data: { session: current } } = await supabase.auth.getSession();
        updateSyncUi(current);
    }
}

installDirInput.addEventListener('input', updatePsCommand);

dataActionsBtn.addEventListener('click', () => dataActionsDialog.showModal());
closeDataDialogBtn.addEventListener('click', () => dataActionsDialog.close());
dataActionsDialog.addEventListener('click', (e) => {
    if (e.target === dataActionsDialog) dataActionsDialog.close();
});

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
        dataActionsDialog.close();

        exitCharacterEditMode();
        renderAllBanners(updated.pools);
        renderCharacters(updated);
        showToast(`Imported ${Object.values(parsed.pools).reduce((sum, pool) => sum + (pool?.pulls?.length ?? 0), 0)} pulls (${updated.total_pulls} total saved).`);
        tryAutoSync();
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
        profile_id: data.profile_id,
        game: data.game,
        server_id: data.server_id,
        exported_at: now.toISOString(),
        total_pulls: data.total_pulls,
        character_offsets: data.character_offsets ?? {},
        character_offsets_updated_at: data.character_offsets_updated_at ?? 0,
        pools: data.pools,
    };

    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);

    const a = document.createElement('a');
    a.href = url;
    a.download = `silver-palace-pulls-${now.toISOString().slice(0, 10)}.json`;
    a.click();
    dataActionsDialog.close();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
});

charactersToggleBtn.addEventListener('click', () => {
    const expanded = charactersToggleBtn.getAttribute('aria-expanded') === 'true';
    charactersToggleBtn.setAttribute('aria-expanded', String(!expanded));
    charactersGrid.hidden = expanded;
});

charactersEditBtn.addEventListener('click', () => {
    const data = loadSavedData();

    if (!isEditingCharacters) {
        isEditingCharacters = true;
        draftCharacterOffsets = { ...(data.character_offsets ?? {}) };
        charactersEditBtn.textContent = 'Save';
        charactersToggleBtn.setAttribute('aria-expanded', 'true');
        charactersGrid.hidden = false;
        renderCharacters(data);
        return;
    }

    const nextOffsets = draftCharacterOffsets ?? {};
    const changed = !offsetsEqual(data.character_offsets ?? {}, nextOffsets);

    exitCharacterEditMode();
    if (!changed) {
        renderCharacters(data);
        return;
    }

    const updated = saveCharacterOffsets(nextOffsets);
    renderCharacters(updated);
    showToast('Saved character counts.');
    tryAutoSync();
});

profileSelect.addEventListener('change', () => {
    exitCharacterEditMode();
    const data = setActiveProfile(profileSelect.value);
    renderAllBanners(data.pools);
    renderCharacters(data);
});

renameProfileBtn.addEventListener('click', () => {
    const { activeProfileId, profiles } = getProfiles();
    const current = profiles.find((p) => p.id === activeProfileId);
    renameProfileInput.value = current?.name ?? '';
    renameProfileDialog.showModal();
    renameProfileInput.select();
});

closeRenameDialogBtn.addEventListener('click', () => renameProfileDialog.close());
cancelRenameBtn.addEventListener('click', () => renameProfileDialog.close());
renameProfileDialog.addEventListener('click', (e) => {
    if (e.target === renameProfileDialog) renameProfileDialog.close();
});

renameProfileForm.addEventListener('submit', (e) => {
    e.preventDefault();
    if (!renameProfileInput.value.trim()) return;
    renameActiveProfile(renameProfileInput.value);
    renderProfileSelect();
    renameProfileDialog.close();
});

addProfileBtn.addEventListener('click', () => {
    exitCharacterEditMode();
    const { meta, data } = createProfile();
    renderProfileSelect();
    renderAllBanners(data.pools);
    renderCharacters(data);
    const created = meta.profiles.find((p) => p.id === meta.activeProfileId);
    showToast(`Switched to ${created.name}.`);
});

clearDataBtn.addEventListener('click', async () => {
    const saved = loadSavedData();
    if (
        saved.total_pulls === 0 &&
        Object.keys(saved.pools).length === 0 &&
        Object.keys(saved.character_offsets ?? {}).length === 0
    ) {
        showToast('No saved data in this profile to clear.');
        return;
    }

    const { activeProfileId, profiles } = getProfiles();
    const currentName = profiles.find((p) => p.id === activeProfileId)?.name ?? 'this profile';

    const ok = await confirmAction({
        title: `Clear "${currentName}" Data?`,
        message: `This will permanently delete ${saved.total_pulls} saved pulls and character edits from "${currentName}" in this browser. Other profiles will not be affected.`,
        confirmLabel: 'Clear Data',
        confirmClass: 'btn--manage',
    });
    if (!ok) return;

    exitCharacterEditMode();
    const cleared = clearSavedData();
    renderAllBanners(cleared.pools);
    renderCharacters(cleared);
    showToast(`Cleared pull data for ${currentName}.`);
});

syncBtn.addEventListener('click', async () => {
    setSyncStatus('');
    emailAuthForm.hidden = true;
    const { data: { session } } = await supabase.auth.getSession();
    updateSyncUi(session);
    syncDialog.showModal();
});

closeSyncDialogBtn.addEventListener('click', () => syncDialog.close());
syncDialog.addEventListener('click', (e) => {
    if (e.target === syncDialog) syncDialog.close();
});

oauthGoogleBtn.addEventListener('click', () => signInWithProvider('google').catch((e) => setSyncStatus(e.message)));
oauthDiscordBtn.addEventListener('click', () => signInWithProvider('discord').catch((e) => setSyncStatus(e.message)));

emailToggleBtn.addEventListener('click', () => {
    emailAuthForm.hidden = !emailAuthForm.hidden;
    if (!emailAuthForm.hidden) authEmailInput.focus();
});

emailAuthForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    setSyncStatus('');
    try {
        await signInWithEmail(authEmailInput.value.trim());
        setSyncStatus('Sign-in link sent! Check your email.');
    } catch (err) {
        setSyncStatus(err.message);
    }
});

syncNowBtn.addEventListener('click', async () => {
    setSyncStatus('');
    syncNowBtn.disabled = true;
    try {
        const updated = await syncPulls({ onFirstSyncConflict: askSyncConflict });
        if (!updated) return;
        exitCharacterEditMode();
        renderProfileSelect();
        renderAllBanners(updated.pools);
        renderCharacters(updated);
        syncDialog.close();
        showToast(`Synced ${updated.total_pulls} pulls.`);
    } catch (err) {
        setSyncStatus(err.message);
    } finally {
        syncNowBtn.disabled = false;
    }
});

signOutBtn.addEventListener('click', async () => {
    await signOut();
    updateSyncUi(null);
    syncDialog.close();
    showToast('Signed out.');
});

supabase.auth.onAuthStateChange(async (_event, session) => {
    updateSyncUi(session);

    if (session?.user && pendingLoginSync) {
        pendingLoginSync = false;
        sessionStorage.removeItem('sp_sync_after_login');
        try {
            const updated = await syncPulls({ onFirstSyncConflict: askSyncConflict });
            if (!updated) return;
            exitCharacterEditMode();
            renderProfileSelect();
            renderAllBanners(updated.pools);
            renderCharacters(updated);
            showToast(`Synced ${updated.total_pulls} pulls.`);
        } catch (err) {
            setSyncStatus(err.message);
            syncDialog.showModal();
        }
    }
});

supabase.auth.getSession().then(() => {
    if (authErrorDesc) {
        setSyncStatus(authErrorDesc);
        syncDialog.showModal();
    }
    if (
        hashParams.has('access_token') ||
        hashParams.has('error') ||
        urlParams.has('code') ||
        urlParams.has('error')
    ) {
        history.replaceState(null, '', window.location.pathname);
    }
});

psCommand = buildPsCommand();
psCommandEl.textContent = psCommand;
downloadScriptLink.href = scriptUrl;
const initialData = loadSavedData();
renderProfileSelect();
renderAllBanners(initialData.pools);
renderCharacters(initialData);

function offsetsEqual(a = {}, b = {}) {
    const entriesA = Object.entries(a).filter(([, v]) => v !== 0);
    const entriesB = Object.entries(b).filter(([, v]) => v !== 0);
    if (entriesA.length !== entriesB.length) return false;
    return entriesA.every(([k, v]) => (b[k] ?? 0) === v);
}