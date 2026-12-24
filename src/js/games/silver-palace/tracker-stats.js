export const BANNER_MAP = {
    'Limited-Time Repertoire': 'limited-repertoire',
    'Limited-Time Monologue': 'limited-monologue',
    'Standard Repertoire': 'standard-repertoire',
    'Standard Monologue': 'standard-monologue',
    'Debut Performance': 'debut-performance'
};

function isFiveStar(pull) {
    return pull.level >= 3;
}

function isFourStarOrHigher(pull) {
    return pull.level >= 1;
}

export function calculateBannerStats(pulls) {
    const entries = [];
    let pity5 = 0;
    let pity4 = 0;
    let fiveStarPitySum = 0;
    let fiveStarCount = 0;

    for (const pull of pulls) {
        pity5++;
        pity4++;

        if (isFourStarOrHigher(pull)) {
            pity4 = 0;
        }

        if (isFiveStar(pull)) {
            entries.push(`${pull.item_name} ${pity5}`);
            fiveStarPitySum += pity5;
            fiveStarCount++;
            pity5 = 0;
        }
    }

    const averagePity = fiveStarCount > 0
        ? (fiveStarPitySum / fiveStarCount).toFixed(1)
        : '-';

    return {
        entries,
        stats: {
            totalPulls: pulls.length,
            averagePity,
            pity5,
            pity4
        }
    };
}