import { loadSavedData } from './tracker-storage.js';
import { calculateBannerStats } from './tracker-stats.js';
import { gachaConfig } from './config.js';

const TRACKER_TO_CALC_BANNER = {
    '2001': { banner: 'character', bannerKey: 'limited-repertoire' },
    '3001': { banner: 'weapon', bannerKey: 'limited-monologue' },
};

export function synchronizeDataWithTracker(persistence, validator, SELECTORS, chibi) {
    const data = loadSavedData();

    if (!data || (data.total_pulls === 0 && Object.keys(data.pools).length === 0)) {
        chibi?.showError(
            'No saved pulls found in the tracker. Import your pulls in my Pull Tracker first. Tracker can only fetch last 6 months, so owned characters won\'t be accurate if data is incomplete.',
            '.calc-callout',
            'big'
        );
        return false;
    }

    for (const [poolId, { banner, bannerKey }] of Object.entries(TRACKER_TO_CALC_BANNER)) {
        const pulls = data.pools[poolId]?.pulls;
        if (!Array.isArray(pulls)) continue;

        const { stats } = calculateBannerStats(pulls, bannerKey);
        const row = document.querySelector(`${SELECTORS.PITY_TABLE} tr[data-banner="${banner}"]`);
        if (!row) continue;

        const pity4Input = row.querySelector('[data-control="pity-4"]');
        const pity5Input = row.querySelector('[data-control="pity-5"]');
        const guarantee4Input = row.querySelector('.guarantee-4');

        if (pity4Input) pity4Input.value = stats.pity4;
        if (pity5Input) pity5Input.value = stats.pity5;

        let guarantee4 = false;
        for (let i = pulls.length - 1; i >= 0; i--) {
            if (pulls[i].level === 1 || pulls[i].level === 2) {
                guarantee4 = pulls[i].level === 1;
                break;
            }
        }

        if (guarantee4Input) guarantee4Input.checked = guarantee4;
    }

    const charCounts5 = new Map([// Temporary hardcoded free copies until character tracking is added to the tracker...
        ['Cynthia II', 1],
    ]);
    const charCounts4 = new Map([
        ['Firtho', 1],
        ['Susan', 1],
    ]);

    for (const pool of Object.values(data.pools)) {
        if (!Array.isArray(pool?.pulls)) continue;
        for (const pull of pool.pulls) {
            if (pull.item_type_name !== 'Character') continue;

            if (pull.level === 3) {
                charCounts5.set(pull.item_name, (charCounts5.get(pull.item_name) || 0) + 1);
            } else if (pull.level === 1 || pull.level === 2) {
                charCounts4.set(pull.item_name, (charCounts4.get(pull.item_name) || 0) + 1);
            }
        }
    }

    const constellationRows = [
        ['5', charCounts5, gachaConfig.poolStandardCharSSR],
        ['4', charCounts4, gachaConfig.poolCharSR],
    ];

    for (const [rarity, counts, targetSum] of constellationRows) {
        const row = document.querySelector(`${SELECTORS.CONSTELLATION_TABLE} tbody tr[data-rarity="${rarity}"]`);
        if (!row) continue;

        const inputs = row.querySelectorAll('td:nth-child(n+2) input');
        const maxColIndex = inputs.length - 1;
        const buckets = new Array(inputs.length).fill(0);

        for (const copies of counts.values()) {
            const colIndex = Math.min(copies, maxColIndex);
            buckets[colIndex]++;
        }

        buckets[0] = Math.max(0, targetSum - counts.size);

        inputs.forEach((input, index) => {
            input.value = buckets[index];
        });
        inputs[0]?.dispatchEvent(new Event('input', { bubbles: true }));
    }

    validator?.validateAll();
    persistence?.saveTables();
    return true;
}