const STORAGE_KEY = 'silver_palace_pulls_v1';
const GAME_ID = 'silver-palace';

function emptyStore() {
    return { 
        game: GAME_ID,
        server_id: null,
        exported_at: null,
        total_pulls: 0,
        pools: {},
    };
}

function pullKey(p) {
    return `${p.date}|${p.item_name}|${p.item_type_name}|${p.level}`;
}

function containsSlice(haystack, needle) {
    if (needle.length > haystack.length) return false;
    for (let i = 0; i <= haystack.length - needle.length; i++) {
        let match = true;
        for (let j = 0; j < needle.length; j++) {
            if (haystack[i + j] !== needle[j]) {
                match = false;
                break;
            }
        }
        if (match) return true;
    }
    return false;
}

function suffixPrefixOverlap(left, right) {
    for (let k = Math.min(left.length, right.length); k > 0; k--) {
        const start = left.length - k;
        let match = true;
        for (let i = 0; i < k; i++) {
            if (left[start + i] !== right[i]) {
                match = false;
                break;
            }
        }
        if (match) return k;
    }
    return 0;
}

function tryMergeOverlap(a, b) {
    const keysA = a.map(pullKey);
    const keysB = b.map(pullKey);

    if (containsSlice(keysA, keysB)) return [...a];
    if (containsSlice(keysB, keysA)) return [...b];

    const tail = suffixPrefixOverlap(keysA, keysB);
    if (tail > 0) return [...a, ...b.slice(tail)];

    const head = suffixPrefixOverlap(keysB, keysA);
    if (head > 0) return [...b.slice(0, -head), ...a];

    return null;
}

function mergeByDate(existing, imported) {
    const out = [];
    let i = 0;
    let j = 0;

    while (i < existing.length && j < imported.length) {
        const d1 = existing[i].date;
        const d2 = imported[j].date;

        if (d1 < d2) {
            out.push(existing[i++]);
        } else if (d2 < d1) {
            out.push(imported[j++]);
        } else {
            let iEnd = i + 1;
            while (iEnd < existing.length && existing[iEnd].date === d1) iEnd++;

            let jEnd = j + 1;
            while (jEnd < imported.length && imported[jEnd].date === d2) jEnd++;

            const chunkA = existing.slice(i, iEnd);
            const chunkB = imported.slice(j, jEnd);
            out.push(...(tryMergeOverlap(chunkA, chunkB) || [...chunkA, ...chunkB]));

            i = iEnd;
            j = jEnd;
        }
    }

    while (i < existing.length) out.push(existing[i++]);
    while (j < imported.length) out.push(imported[j++]);

    return out;
}

function mergePoolPulls(existing, imported) {
    if (!existing.length) return [...imported];
    if (!imported.length) return [...existing];

    const overlapped = tryMergeOverlap(existing, imported);
    if (overlapped) return overlapped;

    
    if (imported[0].date > existing[existing.length - 1].date) { // Strict > / < so boundary collisions are sent to mergeByDate
        return [...existing, ...imported];
    }
    if (imported[imported.length - 1].date < existing[0].date) {
        return [...imported, ...existing];
    }

    return mergeByDate(existing, imported);
}

export function loadSavedData() {
    try {
        const raw = localStorage.getItem(STORAGE_KEY);
        if (!raw) return emptyStore();

        const data = JSON.parse(raw);
        if (data && typeof data.pools === 'object' && !Array.isArray(data.pools)) {
            return data;
        }
    } catch (err) {
        console.error('Could not load saved pulls:', err);
    }
    return emptyStore();
}

export function saveData(data) {
    try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
        return true;
    } catch (err) {
        console.error('Could not save pulls:', err);
        return false;
    }
}

export function clearSavedData() {
    try {
        localStorage.removeItem(STORAGE_KEY);
    } catch (err) {
        console.error('Could not clear saved pulls:', err);
    }
    return emptyStore();
}

export function validateImport(json) {
    if (!json || typeof json !== 'object') {
        throw new Error('Invalid JSON data.');
    }
    if (json.game != null && json.game !== GAME_ID) {
        throw new Error(`Expected "${GAME_ID}" JSON, got "${json.game}".`);
    }
    if (!json.pools || typeof json.pools !== 'object' || Array.isArray(json.pools)) {
        throw new Error('JSON does not contain Silver Palace pull data.');
    }

    for (const [poolId, pool] of Object.entries(json.pools)) {
        if (!pool || typeof pool !== 'object' || !Array.isArray(pool.pulls)) {
            throw new Error(`Invalid pull list for pool "${poolId}".`);
        }

        for (const p of pool.pulls) {
            const validDate = typeof p?.date === 'string' || typeof p?.date === 'number';
            if (!p || !validDate || typeof p.item_name !== 'string' || !Number.isFinite(p.level)) {
                throw new Error(`Invalid pull entry in pool "${poolId}".`);
            }
        }
    }
}

export function mergeAndSaveImport(importedJson) {
    validateImport(importedJson);

    const saved = loadSavedData();
    const allPoolIds = new Set([
        ...Object.keys(saved.pools),
        ...Object.keys(importedJson.pools),
    ]);

    const pools = {};
    let totalPulls = 0;

    for (const poolId of allPoolIds) {
        const prev = saved.pools[poolId];
        const next = importedJson.pools[poolId];
        const pulls = mergePoolPulls(prev?.pulls || [], next?.pulls || []);

        pools[poolId] = {
            name: next?.name ?? prev?.name ?? '',
            pulls,
        };
        totalPulls += pulls.length;
    }

    const serverId = importedJson.server_id != null
        ? String(importedJson.server_id)
        : saved.server_id ?? null;

    const updated = {
        game: GAME_ID,
        server_id: serverId,
        exported_at: new Date().toISOString(),
        total_pulls: totalPulls,
        pools,
    };

    if (!saveData(updated)) {
        throw new Error('Failed to save pulls, browser storage might be full. Export a JSON backup.');
    }

    return updated;
}