const LEGACY_STORAGE_KEY = 'silver_palace_pulls_v1';
const PROFILES_META_KEY = 'silver_palace_profiles_v1';
const GAME_ID = 'silver-palace';
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function generateUuid() {
    if (typeof crypto?.randomUUID === 'function') {
        return crypto.randomUUID();
    }
    const bytes = crypto.getRandomValues(new Uint8Array(16));
    bytes[6] = (bytes[6] & 0x0f) | 0x40;
    bytes[8] = (bytes[8] & 0x3f) | 0x80;
    const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
    return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

function profileDataKey(profileId) {
    return `silver_palace_profile_${profileId}`;
}

function emptyStore(profileId = generateUuid()) {
    return {
        profile_id: profileId,
        game: GAME_ID,
        server_id: null,
        exported_at: null,
        total_pulls: 0,
        character_offsets: {},
        character_offsets_updated_at: 0,
        pools: {}
    };
}

function saveProfilesMeta(meta) {
    try {
        localStorage.setItem(PROFILES_META_KEY, JSON.stringify(meta));
        return true;
    } catch (err) {
        console.error('Could not save profiles metadata:', err);
        return false;
    }
}

function nextDefaultProfileName(meta) {
    let n = meta.profiles.length + 1;
    const used = new Set(meta.profiles.map((p) => p.name.toLowerCase()));
    while (used.has(`profile ${n}`)) n++;
    return `Profile ${n}`;
}

function loadProfilesMeta() {
    try {
        const raw = localStorage.getItem(PROFILES_META_KEY);
        if (raw) {
            const parsed = JSON.parse(raw);
            if (parsed && Array.isArray(parsed.profiles) && parsed.profiles.length > 0) {
                const validActive = parsed.profiles.some((p) => p.id === parsed.activeProfileId);
                if (!validActive) {
                    parsed.activeProfileId = parsed.profiles[0].id;
                    saveProfilesMeta(parsed);
                }
                return parsed;
            }
        }

        const legacyRaw = localStorage.getItem(LEGACY_STORAGE_KEY);
        if (legacyRaw) {
            const legacy = JSON.parse(legacyRaw);
            if (legacy && typeof legacy.pools === 'object' && !Array.isArray(legacy.pools)) {
                const id =
                    typeof legacy.profile_id === 'string' && UUID_RE.test(legacy.profile_id)
                        ? legacy.profile_id.toLowerCase()
                        : generateUuid();
                legacy.profile_id = id;

                const meta = {
                    activeProfileId: id,
                    profiles: [{ id, name: 'Profile 1' }],
                };
                localStorage.setItem(profileDataKey(id), JSON.stringify(legacy));
                if (saveProfilesMeta(meta)) {
                    localStorage.removeItem(LEGACY_STORAGE_KEY);
                }
                return meta;
            }
        }
    } catch (err) {
        console.error('Could not load profiles:', err);
    }

    const id = generateUuid();
    const fresh = {
        activeProfileId: id,
        profiles: [{ id, name: 'Profile 1' }],
    };
    saveProfilesMeta(fresh);
    return fresh;
}

export function getProfiles() {
    const meta = loadProfilesMeta();
    return {
        activeProfileId: meta.activeProfileId,
        profiles: meta.profiles.map((p) => ({ ...p })),
    };
}

export function setActiveProfile(profileId) {
    const meta = loadProfilesMeta();
    if (!meta.profiles.some((p) => p.id === profileId)) {
        throw new Error('Profile not found.');
    }
    meta.activeProfileId = profileId;
    saveProfilesMeta(meta);
    return loadSavedData();
}

export function renameActiveProfile(name) {
    const trimmed = name.trim();
    if (!trimmed) throw new Error('Profile name cannot be empty.');

    const meta = loadProfilesMeta();
    const target = meta.profiles.find((p) => p.id === meta.activeProfileId);
    if (target) {
        target.name = trimmed.slice(0, 40);
        saveProfilesMeta(meta);
    }
    return getProfiles();
}

export function createProfile(name = '') {
    const meta = loadProfilesMeta();
    const finalName = name.trim().slice(0, 40) || nextDefaultProfileName(meta);

    const id = generateUuid();
    meta.profiles.push({ id, name: finalName });
    meta.activeProfileId = id;
    saveProfilesMeta(meta);

    const store = emptyStore(id);
    saveData(store);
    return { meta: getProfiles(), data: store };
}

function replaceActiveProfileId(newId) {
    const meta = loadProfilesMeta();
    const oldId = meta.activeProfileId;
    if (oldId === newId || meta.profiles.some((p) => p.id === newId)) {
        return oldId;
    }

    const target = meta.profiles.find((p) => p.id === oldId);
    if (target) {
        target.id = newId;
        meta.activeProfileId = newId;
        saveProfilesMeta(meta);
        localStorage.removeItem(profileDataKey(oldId));
    }
    return newId;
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

    if (imported[0].date > existing[existing.length - 1].date) {
        return [...existing, ...imported];
    }
    if (imported[imported.length - 1].date < existing[0].date) {
        return [...imported, ...existing];
    }

    return mergeByDate(existing, imported);
}

export function loadProfileDataById(profileId) {
    try {
        const raw = localStorage.getItem(profileDataKey(profileId));
        if (!raw) return emptyStore(profileId);

        const data = JSON.parse(raw);
        if (data && typeof data.pools === 'object' && !Array.isArray(data.pools)) {
            if (data.profile_id !== profileId) {
                data.profile_id = profileId;
                saveProfileDataById(profileId, data);
            }
            return data;
        }
    } catch (err) {
        console.error('Could not load saved pulls:', err);
    }
    return emptyStore(profileId);
}

function saveProfileDataById(profileId, data) {
    const toSave = { ...data, profile_id: profileId };
    try {
        localStorage.setItem(profileDataKey(profileId), JSON.stringify(toSave));
        return true;
    } catch (err) {
        console.error('Could not save pulls:', err);
        return false;
    }
}

export function loadSavedData() {
    const meta = loadProfilesMeta();
    return loadProfileDataById(meta.activeProfileId);
}

export function saveData(data) {
    const meta = loadProfilesMeta();
    return saveProfileDataById(meta.activeProfileId, data);
}

export function clearSavedData() {
    const meta = loadProfilesMeta();
    const cleared = emptyStore(meta.activeProfileId);
    saveData(cleared);
    return cleared;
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

function buildMergedStore(saved, importedJson, profileId) {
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

    let characterOffsets = cleanCharacterOffsets(saved.character_offsets);
    let characterOffsetsUpdatedAt =
        typeof saved.character_offsets_updated_at === 'number'
            ? saved.character_offsets_updated_at
            : 0;

    if (importedJson.character_offsets != null) {
        const incomingOffsets = cleanCharacterOffsets(importedJson.character_offsets);
        const incomingUpdatedAt =
            typeof importedJson.character_offsets_updated_at === 'number'
                ? importedJson.character_offsets_updated_at
                : 0;

        if (incomingUpdatedAt >= characterOffsetsUpdatedAt) {
            characterOffsets = incomingOffsets;
            characterOffsetsUpdatedAt = incomingUpdatedAt;
        }
    }

    return {
        profile_id: profileId,
        game: GAME_ID,
        server_id: serverId,
        exported_at: new Date().toISOString(),
        total_pulls: totalPulls,
        character_offsets: characterOffsets,
        character_offsets_updated_at: characterOffsetsUpdatedAt,
        pools,
    };
}

export function mergeAndSaveImport(importedJson, { adoptProfileId = false } = {}) {
    validateImport(importedJson);

    const meta = loadProfilesMeta();
    const saved = loadSavedData();

    let profileId = saved.profile_id;
    const incomingId =
        typeof importedJson.profile_id === 'string' && UUID_RE.test(importedJson.profile_id)
            ? importedJson.profile_id.toLowerCase()
            : null;

    if (
        incomingId &&
        incomingId !== saved.profile_id &&
        (adoptProfileId || saved.total_pulls === 0) &&
        !meta.profiles.some((p) => p.id === incomingId)
    ) {
        profileId = replaceActiveProfileId(incomingId);
    }

    const updated = buildMergedStore(saved, importedJson, profileId);

    if (!saveProfileDataById(profileId, updated)) {
        throw new Error('Failed to save pulls, browser storage might be full. Export a JSON backup.');
    }

    return updated;
}

export function upsertCloudProfile(cloudJson, cloudProfileId) {
    validateImport(cloudJson);

    const id = cloudProfileId.toLowerCase();
    if (!UUID_RE.test(id)) {
        throw new Error('Invalid cloud profile_id.');
    }

    const meta = loadProfilesMeta();
    if (!meta.profiles.some((p) => p.id === id)) {
        meta.profiles.push({ id, name: nextDefaultProfileName(meta) });
        saveProfilesMeta(meta);
    }

    const prev = loadProfileDataById(id);
    const updated = buildMergedStore(prev, cloudJson, id);

    if (!saveProfileDataById(id, updated)) {
        throw new Error('Failed to save pulls, browser storage might be full. Export a JSON backup.');
    }

    return updated;
}

function cleanCharacterOffsets(raw) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
    const out = {};
    for (const [name, value] of Object.entries(raw)) {
        if (typeof name === 'string' && name.length > 0 && Number.isInteger(value) && value !== 0) {
            out[name] = value;
        }
    }
    return out;
}

export function saveCharacterOffsets(offsets) {
    const saved = loadSavedData();
    const updated = {
        ...saved,
        character_offsets: cleanCharacterOffsets(offsets),
        character_offsets_updated_at: Date.now(),
    };
    if (!saveData(updated)) {
        throw new Error('Failed to save character edits, browser storage might be full.');
    }
    return updated;
}