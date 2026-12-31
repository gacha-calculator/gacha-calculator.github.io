import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import {
    clearSavedData,
    getProfiles,
    loadProfileDataById,
    loadSavedData,
    mergeAndSaveImport,
    upsertCloudProfile,
} from './tracker-storage.js';

const SUPABASE_URL = 'https://slhaxbbtvpigwxtrntgr.supabase.co';
const SUPABASE_ANON_KEY = 'sb_publishable_0H-kSXqq3QwsEZFBgILLTw_Q2-_x2x1';
const REDIRECT_URL = `${window.location.origin}${window.location.pathname}`;

export const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

let activeSyncPromise = null;

function hexToBytes(hex) {
    const clean = hex.startsWith('\\x') ? hex.slice(2) : hex;
    const bytes = new Uint8Array(clean.length / 2);
    for (let i = 0; i < bytes.length; i++) {
        bytes[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16);
    }
    return bytes;
}

async function gunzipJson(bytes) {
    const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
    return JSON.parse(await new Response(stream).text());
}

function hasSyncableData(data) {
    return (
        data.total_pulls > 0 ||
        (Boolean(data.server_id) && Object.keys(data.character_offsets ?? {}).length > 0)
    );
}

export async function signInWithProvider(provider) {
    sessionStorage.setItem('sp_sync_after_login', '1');
    const { error } = await supabase.auth.signInWithOAuth({
        provider,
        options: { redirectTo: REDIRECT_URL },
    });
    if (error) {
        sessionStorage.removeItem('sp_sync_after_login');
        throw error;
    }
}

export async function signInWithEmail(email) {
    const { error } = await supabase.auth.signInWithOtp({
        email,
        options: { emailRedirectTo: REDIRECT_URL },
    });
    if (error) throw error;
}

export async function signOut() {
    const { error } = await supabase.auth.signOut();
    if (error) throw error;
}

async function pushProfileToCloud(profileData, accessToken) {
    if (!profileData.server_id) {
        throw new Error('Missing server_id. Re-import pulls using the PowerShell script first.');
    }

    const res = await fetch(`${SUPABASE_URL}/functions/v1/import-silver-palace`, {
        method: 'POST',
        headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${accessToken}`,
            apikey: SUPABASE_ANON_KEY,
        },
        body: JSON.stringify({
            profile_id: profileData.profile_id,
            game: profileData.game,
            server_id: profileData.server_id,
            exported_at: new Date().toISOString(),
            character_offsets: profileData.character_offsets ?? {},
            character_offsets_updated_at: profileData.character_offsets_updated_at ?? 0,
            pools: profileData.pools,
        }),
    });

    if (!res.ok) {
        throw new Error((await res.text()) || `Sync failed (${res.status}).`);
    }
}

async function runSyncPulls({ onFirstSyncConflict } = {}) {
    const { data: { session }, error: sessionError } = await supabase.auth.getSession();
    if (sessionError || !session) {
        throw new Error('Please sign in first.');
    }

    const { profiles } = getProfiles();
    const localIds = new Set(profiles.map((p) => p.id));
    let activeLocal = loadSavedData();
    const hadLocalOffsets = Object.keys(activeLocal.character_offsets ?? {}).length > 0;
    let shouldPushActive = hasSyncableData(activeLocal);

    const { data: cloudRows, error: fetchError } = await supabase
        .from('sp_saves')
        .select('profile_id, pulls_gz, total_pulls, updated_at')
        .order('updated_at', { ascending: false });

    if (fetchError) throw fetchError;

    const allCloud = cloudRows ?? [];
    const matchingRows = allCloud.filter((r) => localIds.has(r.profile_id));
    const unlinkedRows = allCloud.filter((r) => !localIds.has(r.profile_id));

    for (const row of matchingRows) {
        const cloudJson = await gunzipJson(hexToBytes(row.pulls_gz));
        const updated = upsertCloudProfile(cloudJson, row.profile_id);
        if (row.profile_id === activeLocal.profile_id) {
            activeLocal = updated;
        }
    }

    if (unlinkedRows.length > 0) {
        const isFirstDeviceLink = profiles.length === 1 && matchingRows.length === 0;
        let extraRows = unlinkedRows;

        if (isFirstDeviceLink) {
            const primaryRow = unlinkedRows[0];
            extraRows = unlinkedRows.slice(1);

            if (activeLocal.total_pulls === 0) {
                const cloudJson = await gunzipJson(hexToBytes(primaryRow.pulls_gz));
                activeLocal = mergeAndSaveImport(
                    { ...cloudJson, profile_id: primaryRow.profile_id },
                    { adoptProfileId: true }
                );
                shouldPushActive = hadLocalOffsets;
            } else {
                const choice = onFirstSyncConflict
                    ? await onFirstSyncConflict({
                        cloudTotal: primaryRow.total_pulls,
                        localTotal: activeLocal.total_pulls,
                    })
                    : 'merge';

                if (choice === 'cancel') return null;

                const cloudJson = await gunzipJson(hexToBytes(primaryRow.pulls_gz));

                if (choice === 'discard') {
                    clearSavedData();
                    shouldPushActive = false;
                }

                activeLocal = mergeAndSaveImport(
                    { ...cloudJson, profile_id: primaryRow.profile_id },
                    { adoptProfileId: true }
                );
            }
        }

        for (const row of extraRows) {
            const cloudJson = await gunzipJson(hexToBytes(row.pulls_gz));
            upsertCloudProfile(cloudJson, row.profile_id);
        }
    }

    const cloudIdSet = new Set(allCloud.map((r) => r.profile_id));
    if (shouldPushActive && hasSyncableData(activeLocal)) {
        await pushProfileToCloud(activeLocal, session.access_token);
    }

    for (const p of getProfiles().profiles) {
        if (p.id === activeLocal.profile_id || cloudIdSet.has(p.id)) continue;
        const otherData = loadProfileDataById(p.id);
        if (hasSyncableData(otherData)) {
            await pushProfileToCloud(otherData, session.access_token);
        }
    }

    return loadSavedData();
}

export function syncPulls(options = {}) {
    if (!activeSyncPromise) {
        activeSyncPromise = runSyncPulls(options).finally(() => {
            activeSyncPromise = null;
        });
    }
    return activeSyncPromise;
}