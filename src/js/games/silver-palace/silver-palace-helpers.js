export function consolidateDistributionForCashback(distribution) {
    const result = [];

    for (let i = 0; i < distribution.length; i++) {
        const maps = distribution[i].states;
        let type = 'None';
        if (i <= distribution.length && distribution[i - 1]) {
            type = distribution[i - 1].type || 'None';
        }

        let consolidatedDistibution = { offRates: new Map(), type: type };

        for (const map of maps) {
            if (map.size > 0) {
                addMap(consolidatedDistibution.offRates, map);
            }
        }

        result.push(consolidatedDistibution);
    }

    return result;

    function addMap(targetMap, currentMap) {
        for (const [key, value] of currentMap) {
            if (targetMap.has(key)) {
                targetMap.get(key).prob += value.prob;
            } else {
                targetMap.set(key, { ...value });
            }
        }
    }
}