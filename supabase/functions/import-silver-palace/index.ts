import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const GAME_ID = "silver-palace";
const ALLOWED_POOL_IDS = new Set(["1001", "1002", "2001", "3001", "4001"]);
const LIMITED_POOL_IDS = new Set(["2001", "3001"]);
const ALLOWED_SERVER_IDS = new Set(["976", "977", "978", "979"]);
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_BODY_BYTES = 5 * 1024 * 1024;
const MAX_PULLS_PER_IMPORT = 50000;
const MAX_ITEM_NAME_LEN = 128;
const MAX_ITEM_TYPE_LEN = 64;
const MAX_POOL_NAME_LEN = 128;
const MAX_DATE_STR_LEN = 32;
const MIN_LEVEL = 0;
const MAX_LEVEL = 4;

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

interface Pull {
  date: string | number;
  item_name: string;
  item_type_name: string;
  level: number;
}

interface PoolData {
  name?: string;
  pulls: Pull[];
}

function bytesToHex(bytes: Uint8Array): string {
  return "\\x" + Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

function hexToBytes(hex: string) {
  const clean = hex.startsWith("\\x") ? hex.slice(2) : hex;
  if (clean.length % 2 !== 0) {
    throw new Error("Invalid hex data.");
  }
  const bytes = new Uint8Array(new ArrayBuffer(clean.length / 2));
  for (let i = 0; i < bytes.length; i++) {
    bytes[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16);
  }
  return bytes;
}

async function gzipJson(obj: unknown): Promise<Uint8Array> {
  const stream = new Blob([JSON.stringify(obj)]).stream()
    .pipeThrough(new CompressionStream("gzip"));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

async function gunzipJson(bytes: BlobPart): Promise<any> {
  const stream = new Blob([bytes]).stream()
    .pipeThrough(new DecompressionStream("gzip"));
  return JSON.parse(await new Response(stream).text());
}

function pullKey(p: Pull): string {
  return JSON.stringify([p.date, p.item_name, p.item_type_name, p.level]);
}

function containsSlice(haystack: string[], needle: string[]): boolean {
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

function suffixPrefixOverlap(left: string[], right: string[]): number {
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

function tryMergeOverlap(a: Pull[], b: Pull[]): Pull[] | null {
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

function mergeByDate(existing: Pull[], imported: Pull[]): Pull[] {
  const out: Pull[] = [];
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

function mergePoolPulls(existing: Pull[], imported: Pull[]): Pull[] {
  if (!existing.length) return [...imported];
  if (!imported.length) return [...existing];

  if (typeof existing[0].date !== typeof imported[0].date) {
    throw new Error("Mismatched date format in pull history.");
  }

  if (imported[0].date > existing[existing.length - 1].date) {
    return [...existing, ...imported];
  }
  if (imported[imported.length - 1].date < existing[0].date) {
    return [...imported, ...existing];
  }

  const overlapped = tryMergeOverlap(existing, imported);
  if (overlapped) return overlapped;

  return mergeByDate(existing, imported);
}

function validateImport(json: any) {
  if (!json || typeof json !== "object") {
    throw new Error("Invalid JSON data.");
  }
  if (typeof json.profile_id !== "string" || !UUID_RE.test(json.profile_id)) {
    throw new Error("Missing or invalid profile_id.");
  }
  if (json.game != null && json.game !== GAME_ID) {
    throw new Error(`Expected "${GAME_ID}" JSON, got "${json.game}".`);
  }
  if (json.server_id == null || !ALLOWED_SERVER_IDS.has(String(json.server_id))) {
    throw new Error("Missing or invalid server_id.");
  }
  if (!json.pools || typeof json.pools !== "object" || Array.isArray(json.pools)) {
    throw new Error("JSON does not contain Silver Palace pull data.");
  }

  let totalPulls = 0;

  for (const [poolId, pool] of Object.entries<any>(json.pools)) {
    if (!ALLOWED_POOL_IDS.has(poolId)) {
      throw new Error(`Invalid pool_id "${poolId}".`);
    }
    if (!pool || typeof pool !== "object" || !Array.isArray(pool.pulls)) {
      throw new Error(`Invalid pull list for pool "${poolId}".`);
    }
    if (pool.name != null && (typeof pool.name !== "string" || pool.name.length > MAX_POOL_NAME_LEN)) {
      throw new Error(`Invalid pool name for pool "${poolId}".`);
    }

    totalPulls += pool.pulls.length;
    if (totalPulls > MAX_PULLS_PER_IMPORT) {
      throw new Error("Too many pulls in a single import.");
    }

    let dateType: string | null = null;
    let prevDate: string | number | null = null;

    for (const p of pool.pulls) {
      if (!p || typeof p !== "object") {
        throw new Error(`Invalid pull entry in pool "${poolId}".`);
      }

      const isStrDate = typeof p.date === "string" && p.date.length > 0 && p.date.length <= MAX_DATE_STR_LEN;
      const isNumDate = typeof p.date === "number" && Number.isFinite(p.date);
      if (!isStrDate && !isNumDate) {
        throw new Error(`Invalid date in pool "${poolId}".`);
      }

      const currentDateType = typeof p.date;
      if (dateType === null) {
        dateType = currentDateType;
      } else if (dateType !== currentDateType) {
        throw new Error(`Inconsistent date types in pool "${poolId}".`);
      }

      if (prevDate !== null && p.date < prevDate) {
        throw new Error(`Pulls in pool "${poolId}" must be sorted by date ascending.`);
      }
      prevDate = p.date;

      if (
        typeof p.item_name !== "string" ||
        p.item_name.length === 0 ||
        p.item_name.length > MAX_ITEM_NAME_LEN ||
        typeof p.item_type_name !== "string" ||
        p.item_type_name.length === 0 ||
        p.item_type_name.length > MAX_ITEM_TYPE_LEN ||
        !Number.isInteger(p.level) ||
        p.level < MIN_LEVEL ||
        p.level > MAX_LEVEL
      ) {
        throw new Error(`Invalid pull entry in pool "${poolId}".`);
      }
    }
  }
  if (json.character_offsets != null) {
    normalizeCharacterOffsets(json.character_offsets);
  }
  if (
    json.character_offsets_updated_at != null &&
    (typeof json.character_offsets_updated_at !== "number" ||
      !Number.isFinite(json.character_offsets_updated_at) ||
      json.character_offsets_updated_at < 0)
  ) {
    throw new Error("Invalid character_offsets_updated_at.");
  }
}

function normalizeCharacterOffsets(raw: unknown): Record<string, number> {
  if (raw == null) return {};
  if (typeof raw !== "object" || Array.isArray(raw)) {
    throw new Error("Invalid character_offsets.");
  }
  const out: Record<string, number> = {};
  for (const [name, value] of Object.entries(raw)) {
    if (
      typeof name !== "string" ||
      name.length === 0 ||
      name.length > MAX_ITEM_NAME_LEN ||
      !Number.isInteger(value) ||
      Math.abs(value as number) > 1000
    ) {
      throw new Error("Invalid character_offsets entry.");
    }
    if (value !== 0) out[name] = value as number;
  }
  return out;
}

function offsetsEqual(a: Record<string, number>, b: Record<string, number>): boolean {
  const keysA = Object.keys(a);
  const keysB = Object.keys(b);
  if (keysA.length !== keysB.length) return false;
  for (const k of keysA) {
    if (a[k] !== b[k]) return false;
  }
  return true;
}

function computePoolStats(pulls: Pull[], poolId: string) {
  const pityResetLevel = LIMITED_POOL_IDS.has(poolId) ? 4 : 3;
  const levels: Record<string, number> = {};
  const pities: Record<string, number> = {};
  const items = new Map<string, { item_name: string; item_type_name: string; level: number; count: number }>();

  let pity = 0;
  for (const p of pulls) {
    pity++;
    const lvlKey = String(p.level);
    levels[lvlKey] = (levels[lvlKey] ?? 0) + 1;

    if (p.level >= pityResetLevel) {
      pities[String(pity)] = (pities[String(pity)] ?? 0) + 1;
      pity = 0;
    }

    const itemKey = JSON.stringify([p.item_name, p.item_type_name, p.level]);
    const entry = items.get(itemKey) ?? {
      item_name: p.item_name,
      item_type_name: p.item_type_name,
      level: p.level,
      count: 0,
    };
    entry.count++;
    items.set(itemKey, entry);
  }

  return { total: pulls.length, levels, pities, items };
}

function diffCounts(after: Record<string, number>, before: Record<string, number>) {
  const diff: Record<string, number> = {};
  const keys = new Set([...Object.keys(after), ...Object.keys(before)]);
  for (const k of keys) {
    const d = (after[k] ?? 0) - (before[k] ?? 0);
    if (d !== 0) diff[k] = d;
  }
  return diff;
}

function pullsEqual(a: Pull[], b: Pull[]): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    if (pullKey(a[i]) !== pullKey(b[i])) return false;
  }
  return true;
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }
  if (req.method !== "POST") {
    return new Response("Method Not Allowed", { status: 405, headers: corsHeaders });
  }

  try {
    const authHeader = req.headers.get("Authorization");
    const tokenMatch = authHeader?.match(/^Bearer\s+(.+)$/i);
    if (!tokenMatch) {
      return new Response("Unauthorized", { status: 401, headers: corsHeaders });
    }

    const admin = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!
    );

    const { data: { user }, error: authError } = await admin.auth.getUser(tokenMatch[1]);
    if (authError || !user) {
      return new Response("Unauthorized", { status: 401, headers: corsHeaders });
    }

    const contentLength = Number(req.headers.get("content-length") ?? 0);
    if (Number.isFinite(contentLength) && contentLength > MAX_BODY_BYTES) {
      return new Response("Payload too large.", { status: 413, headers: corsHeaders });
    }

    const rawBody = await req.text();
    if (new TextEncoder().encode(rawBody).byteLength > MAX_BODY_BYTES) {
      return new Response("Payload too large.", { status: 413, headers: corsHeaders });
    }

    let incoming: any;
    try {
      incoming = JSON.parse(rawBody);
      validateImport(incoming);
    } catch (err: any) {
      return new Response(err?.message ?? "Invalid payload", { status: 400, headers: corsHeaders });
    }

    const profileId = incoming.profile_id.toLowerCase();
    const serverId = String(incoming.server_id);

    const { data: existingRow, error: fetchError } = await admin
      .from("sp_saves")
      .select("pulls_gz, version")
      .eq("owner_user_id", user.id)
      .eq("profile_id", profileId)
      .maybeSingle();

    if (fetchError) {
      return new Response(fetchError.message, { status: 500, headers: corsHeaders });
    }

    const existingData = existingRow
      ? await gunzipJson(hexToBytes(existingRow.pulls_gz))
      : { game: GAME_ID, server_id: serverId, pools: {} };

    const allPoolIds = new Set([
      ...Object.keys(existingData.pools ?? {}),
      ...Object.keys(incoming.pools),
    ]);

    const mergedPools: Record<string, PoolData> = {};
    const poolDeltas: any[] = [];
    const itemDeltas: any[] = [];
    let totalPullsCount = 0;
    let anyPoolChanged = false;

    try {
      for (const poolId of allPoolIds) {
        const prev: PoolData | undefined = existingData.pools?.[poolId];
        const next: PoolData | undefined = incoming.pools[poolId];
        const oldPulls = prev?.pulls ?? [];
        const merged = mergePoolPulls(oldPulls, next?.pulls ?? []);

        mergedPools[poolId] = {
          name: next?.name || prev?.name || "",
          pulls: merged,
        };
        totalPullsCount += merged.length;

        if (pullsEqual(oldPulls, merged)) continue;
        anyPoolChanged = true;

        const beforeStats = computePoolStats(oldPulls, poolId);
        const afterStats = computePoolStats(merged, poolId);

        const pullsDelta = afterStats.total - beforeStats.total;
        const levels = diffCounts(afterStats.levels, beforeStats.levels);
        const pities = diffCounts(afterStats.pities, beforeStats.pities);

        if (pullsDelta !== 0 || Object.keys(levels).length > 0 || Object.keys(pities).length > 0) {
          poolDeltas.push({
            pool_id: poolId,
            pulls: pullsDelta,
            levels,
            pities,
          });
        }

        const allItemKeys = new Set([...beforeStats.items.keys(), ...afterStats.items.keys()]);
        for (const key of allItemKeys) {
          const afterItem = afterStats.items.get(key);
          const beforeItem = beforeStats.items.get(key);
          const count = (afterItem?.count ?? 0) - (beforeItem?.count ?? 0);
          if (count !== 0) {
            const ref = (afterItem ?? beforeItem)!;
            itemDeltas.push({
              pool_id: poolId,
              item_name: ref.item_name,
              item_type_name: ref.item_type_name,
              level: ref.level,
              count,
            });
          }
        }
      }
    } catch (err: any) {
      return new Response(err?.message ?? "Failed to merge pulls.", { status: 400, headers: corsHeaders });
    }

    const existingOffsets = existingData.character_offsets ?? {};
    const existingOffsetsUpdatedAt =
      typeof existingData.character_offsets_updated_at === "number"
        ? existingData.character_offsets_updated_at
        : 0;

    let finalOffsets = existingOffsets;
    let finalOffsetsUpdatedAt = existingOffsetsUpdatedAt;

    if (incoming.character_offsets != null) {
      const incomingOffsets = normalizeCharacterOffsets(incoming.character_offsets);
      const incomingOffsetsUpdatedAt =
        typeof incoming.character_offsets_updated_at === "number"
          ? incoming.character_offsets_updated_at
          : Date.now();

      if (incomingOffsetsUpdatedAt >= existingOffsetsUpdatedAt) {
        finalOffsets = incomingOffsets;
        finalOffsetsUpdatedAt = incomingOffsetsUpdatedAt;
      }
    }

    const offsetsChanged = !offsetsEqual(existingOffsets, finalOffsets);

    if (anyPoolChanged || offsetsChanged || !existingRow) {
      const finalJson = {
        game: GAME_ID,
        server_id: serverId,
        exported_at: typeof incoming.exported_at === "string" ? incoming.exported_at : new Date().toISOString(),
        total_pulls: totalPullsCount,
        character_offsets: finalOffsets,
        character_offsets_updated_at: finalOffsetsUpdatedAt,
        pools: mergedPools,
      };
      const gzBytes = await gzipJson(finalJson);

      const { data: saved, error: rpcError } = await admin.rpc("sp_save_and_increment_stats", {
        p_profile_id: profileId,
        p_owner_user_id: user.id,
        p_pulls_gz: bytesToHex(gzBytes),
        p_total_pulls: totalPullsCount,
        p_expected_version: existingRow?.version ?? 0,
        p_pool_deltas: poolDeltas,
        p_item_deltas: itemDeltas,
      });

      if (rpcError) {
        return new Response(rpcError.message, { status: 500, headers: corsHeaders });
      }
      if (!saved) {
        return new Response("Conflict, please retry.", { status: 409, headers: corsHeaders });
      }
    }

    return new Response(JSON.stringify({ ok: true, profile_id: profileId, total_pulls: totalPullsCount }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (err: any) {
    return new Response(err?.message ?? "Internal Server Error", {
      status: 500,
      headers: corsHeaders,
    });
  }
});