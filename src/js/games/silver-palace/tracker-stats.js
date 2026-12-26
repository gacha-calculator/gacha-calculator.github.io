export const BANNER_MAP = {
    '2001': 'limited-repertoire',
    '3001': 'limited-monologue',
    '1001': 'standard-repertoire',
    '1002': 'standard-monologue',
    '4001': 'debut-performance',
};

const LIMITED_BANNERS = new Set(['limited-repertoire', 'limited-monologue']);

export function calculateBannerStats(pulls, bannerKey) {
    const isLimitedBanner = LIMITED_BANNERS.has(bannerKey);
    const groups = [];
    let currentItems = [];
    let pity5 = 0;
    let sinceLast5 = 0;
    let pity4 = 0;
    let pitySum = 0;
    let cycleCount = 0;

    for (const pull of pulls) { // pull level 3 is standard 5*, level 4 is limited 5*
        pity5++;
        sinceLast5++;
        pity4++;

        if (pull.level >= 1) {
            pity4 = 0;
        }

        if (pull.level >= 3) {
            const resetsPity = !isLimitedBanner || pull.level >= 4;

            currentItems.push({
                name: pull.item_name,
                pity: sinceLast5,
                isStandard: !resetsPity,
                isLimited: isLimitedBanner && resetsPity,
            });
            sinceLast5 = 0;

            if (resetsPity) {
                groups.push({
                    items: currentItems,
                    totalPity: pity5,
                    complete: true,
                });
                pitySum += pity5;
                cycleCount++;
                pity5 = 0;
                currentItems = [];
            }
        }
    }

    if (currentItems.length > 0) {
        groups.push({items: currentItems, totalPity: null, complete: false,});
    }

    const averagePity = cycleCount > 0 ? (pitySum / cycleCount).toFixed(1) : '-';

    return { groups, stats: { totalPulls: pulls.length, averagePity, pity5, pity4,},};
}