const STORAGE_KEY = 'silver_palace_pulls_v1';
const GAME_ID = 'silver-palace';

function pullKey(p) {
    return `${p.date}|${p.pool_type_name}|${p.item_name}|${p.item_type_name}|${p.level}`;
}

function containsList(outer, inner) {
    if (inner.length > outer.length) return false;

    for (let i = 0; i <= outer.length - inner.length; i++) {
        let match = true;
        for (let j = 0; j < inner.length; j++) {
            if (outer[i + j] !== inner[j]) {
                match = false;
                break;
            }
        }
        if (match) return true;
    }
    return false;
}

function getOverlap(first, second) {
    const max = Math.min(first.length, second.length);
    for (let k = max; k >= 1; k--) {
        let match = true;
        for (let i = 0; i < k; i++) {
            if (first[first.length - k + i] !== second[i]) {
                match = false;
                break;
            }
        }
        if (match) return k;
    }
    return 0;
}

function mergeBannerPulls(existing, imported) {
    if (!existing.length) return [...imported];
    if (!imported.length) return [...existing];

    const oldKeys = existing.map(pullKey);
    const newKeys = imported.map(pullKey);

    if (containsList(oldKeys, newKeys)) return [...existing];
    if (containsList(newKeys, oldKeys)) return [...imported];

    const tailOverlap = getOverlap(oldKeys, newKeys);
    if (tailOverlap > 0) {
        return [...existing, ...imported.slice(tailOverlap)];
    }

    const headOverlap = getOverlap(newKeys, oldKeys);
    if (headOverlap > 0) {
        return [...imported.slice(0, -headOverlap), ...existing];
    }

    if (imported[0].date >= existing[existing.length - 1].date) {
        return [...existing, ...imported];
    }
    return [...imported, ...existing];
}

export function loadSavedData() {
    try {
        const raw = localStorage.getItem(STORAGE_KEY);
        if (raw) {
            const parsed = JSON.parse(raw);
            if (Array.isArray(parsed?.pulls)) return parsed;
        }
    } catch (err) {
        console.error('Failed to read saved pull data:', err);
    }

    return { game: GAME_ID, exported_at: null, total_pulls: 0, pulls: [] };
}

export function saveData(data) {
    try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
        return true;
    } catch (err) {
        console.error('Failed to save pull data:', err);
        alert('Failed to save pulls, browser storage might be full. Export a JSON backup.');
        return false;
    }
}

function groupByBanner(pulls) {
    const groups = {};
    for (const pull of pulls) {
        const banner = pull.pool_type_name;
        if (!groups[banner]) groups[banner] = [];
        groups[banner].push(pull);
    }
    return groups;
}

export function mergeAndSaveImport(importedJson) {
    if (importedJson?.game && importedJson.game !== GAME_ID) {
        throw new Error(`Expected "${GAME_ID}" JSON, got "${importedJson.game}".`);
    }

    const incoming = Array.isArray(importedJson) ? importedJson : importedJson?.pulls;
    if (!Array.isArray(incoming)) {
        throw new Error('Invalid JSON format: missing "pulls" array.');
    }

    const saved = loadSavedData();
    const existingByBanner = groupByBanner(saved.pulls);
    const incomingByBanner = groupByBanner(incoming);
    const allBanners = new Set([
        ...Object.keys(existingByBanner),
        ...Object.keys(incomingByBanner),
    ]);

    const pulls = [];
    for (const banner of allBanners) {
        const merged = mergeBannerPulls(
            existingByBanner[banner] || [],
            incomingByBanner[banner] || []
        );
        pulls.push(...merged);
    }

    const updated = {
        game: GAME_ID,
        exported_at: new Date().toISOString(),
        total_pulls: pulls.length,
        pulls,
    };

    saveData(updated);
    return updated;
}