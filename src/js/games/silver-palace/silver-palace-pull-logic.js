//Copyright (C) 2025 bubartem
//
//This program is free software: you can redistribute it and/or modify it under the terms of the GNU General Public License as published by the Free Software Foundation, version 3.
//
//This program is distributed in the hope that it will be useful, but WITHOUT ANY WARRANTY; without even the implied warranty of MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the GNU General Public License for more details.
//
//You should have received a copy of the GNU General Public License along with this program. If not, see https://www.gnu.org/licenses/.

const PRUNE_LEVEL = 1e-10;


export function rankUpSSR(distributionSSR, ODDS_CHARACTER_SSR, ODDS_WEAPON_SSR, pityChar, pityWep, pities, RATE_UP_ODDS) {
    const { charPullsSum, wepPullsSum } = pullsPerBannerType(distributionSSR);
    const rankUps = { characters: 0, weapons: 0 };
    const pullsPerBanner = {};
    const lastActive = distributionSSR.length - 2;

    for (let wins = lastActive; wins >= 0; wins--) {
        const currentArray = distributionSSR[wins];
        const winIndex = pities[wins + 1];
        if (!currentArray.isEmpty) {
            if (currentArray.type === 'Character') {
                handleSSR(ODDS_CHARACTER_SSR, wins, distributionSSR, pityChar, rankUps, currentArray.type, winIndex, RATE_UP_ODDS);
            } else if (currentArray.type === 'Weapon') {
                handleSSR(ODDS_WEAPON_SSR, wins, distributionSSR, pityWep, rankUps, currentArray.type, winIndex, RATE_UP_ODDS);
            } else {
                throw new Error(`Unknown SSR array type: ${currentArray.type}`);
            }
        }
    }

    const { charRankUps, wepRankUps } = lossPerBannerType(charPullsSum, wepPullsSum, rankUps);
    pullsPerBanner.charRankUps = charRankUps;
    pullsPerBanner.wepRankUps = wepRankUps;
    return pullsPerBanner;

    function pullsPerBannerType(distribution) {
        const result = { charPullsSum: 0, wepPullsSum: 0 };
        if (distribution.length <= 1) return result;
        const len = distribution.length - 1;

        for (let i = 0; i < len; i++) {
            const { type, states } = distribution[i];
            let sum = 0;
            for (const pityState of states) {
                for (const { prob } of pityState.values()) {
                    sum += prob;
                }
            }
            switch (type) {
                case 'Character':
                    result.charPullsSum += sum;
                    break;
                case 'Weapon':
                    result.wepPullsSum += sum;
                    break;
            }
        }
        return result;
    }
    function lossPerBannerType(charPullsSum, wepPullsSum, rankUps) {
        let charRankUps = rankUps.characters;
        let wepRankUps = rankUps.weapons;
        return { charRankUps: { pullsSum: charPullsSum, rankUps: charRankUps }, wepRankUps: { pullsSum: wepPullsSum, rankUps: wepRankUps } };
    }
}

function handleSSR(odds, inputIndex, array, pity, rankUps, type, winIndex, RATE_UP_ODDS) {
    const rateUpOdds = type === 'Character' ? RATE_UP_ODDS.rateUpOddsChar : RATE_UP_ODDS.rateUpOddsWep;
    const currentStates = array[inputIndex].states;
    const nextStates = array[inputIndex + 1].states;

    const sparkState = currentStates[pity - 1];
    for (const [currentKey, currentMap] of sparkState) {
        if (currentMap.prob > PRUNE_LEVEL) {
            moveProb(nextStates[winIndex], currentKey, currentMap.prob);
        }
        currentMap.prob = 0;
    }

    for (let i = pity - 2; i >= 0; i--) {
        const currentState = currentStates[i];

        for (const [currentKey, currentMap] of currentState) {
            const winProb = currentMap.prob * odds;
            const lossProb = currentMap.prob - winProb;

            const probabilityWin = winProb * rateUpOdds;
            const probabilityLossRateUp = winProb - probabilityWin;

            if (type === 'Character') {
                rankUps.characters += winProb;
            } else if (type === 'Weapon') {
                rankUps.weapons += winProb;
            }

            if (probabilityWin > PRUNE_LEVEL) {
                moveProb(nextStates[winIndex], currentKey, probabilityWin);
            }
            if (probabilityLossRateUp > PRUNE_LEVEL) {
                const nextKey = type === 'Character' ? currentKey + 100 : currentKey + 1;
                moveProb(currentStates[i + 1], nextKey, probabilityLossRateUp);
            }
            if (lossProb > PRUNE_LEVEL) {
                moveProb(currentStates[i + 1], currentKey, lossProb);
            }
            currentMap.prob = 0;
        }
    }
}

export function rankUpSR(distributionSR, pullsCoef, ODDS_SR, type) {
    if (distributionSR[0].states.length === 0) {
        return;
    }
    const last = distributionSR.length - 1;
    for (let wins = last; wins >= 0; wins--) {
        const currentArray = distributionSR[wins];
        if (!currentArray.isEmpty) {
            handleSR(ODDS_SR, wins, distributionSR, 10, pullsCoef, type);
        }
    }
}

export function rankUpSSRCheap(distributionSSR, ODDS_CHARACTER_SSR, ODDS_WEAPON_SSR, pityChar, pityWep, RATE_UP_ODDS, pities) {
    const lastActive = distributionSSR.length - 2;
    for (let wins = lastActive; wins >= 0; wins--) {
        const currentArray = distributionSSR[wins];
        const winIndex = pities[wins + 1];
        if (!currentArray.isEmpty) {
            if (currentArray.type === 'Character') {
                handleSSRCheap(ODDS_CHARACTER_SSR, wins, distributionSSR, pityChar, currentArray.type, winIndex, RATE_UP_ODDS);
            } else if (currentArray.type === 'Weapon') {
                handleSSRCheap(ODDS_WEAPON_SSR, wins, distributionSSR, pityWep, currentArray.type, winIndex, RATE_UP_ODDS);
            } else {
                throw new Error(`Unknown SSR array type: ${currentArray.type}`);
            }
        }
    }
}

function handleSSRCheap(odds, inputIndex, array, pity, type, winIndex, RATE_UP_ODDS) {
    const rateUpOdds = type === 'Character' ? RATE_UP_ODDS.rateUpOddsChar : RATE_UP_ODDS.rateUpOddsWep;
    const currentStates = array[inputIndex].states;
    const nextStates = array[inputIndex + 1].states;

    const sparkState = currentStates[pity - 1];
    if (sparkState > PRUNE_LEVEL) {
        nextStates[winIndex] += sparkState;
    }
    currentStates[pity - 1] = 0;

    for (let i = pity - 2; i >= 0; i--) {
        const currentState = currentStates[i];

        const winProb = currentState * odds;
        const lossProb = currentState - winProb;

        const probabilityWin = winProb * rateUpOdds;
        const probabilityLossRateUp = winProb - probabilityWin;

        if (probabilityWin > PRUNE_LEVEL) {
            nextStates[winIndex] += probabilityWin;
        }
        if (probabilityLossRateUp > PRUNE_LEVEL) {
            currentStates[i + 1] += probabilityLossRateUp + lossProb; // losing rate up and losing SSR are the same for spark pity
        }
        currentStates[i] = 0;
    }
}

function handleSR(odds, inputIndex, array, pity, pullsCoef, type) {
    const size = array[inputIndex].states.length;
    const currentStates = array[inputIndex].states;
    pullsCoef.rankUpFail = pullsCoef.pullsSum - pullsCoef.rankUps;

    for (let i = size - 1; i >= 0; i--) {
        const currentState = currentStates[i];
        const isGuaranteed = i >= pity;
        const currentOdds = odds[i - pity * isGuaranteed];
        const rateUpOdds = 0.5; // check once the game's out
        for (const [currentKey, currentMap] of currentState) {
            const totalProb = currentMap.prob;
            const activeProb = totalProb * pullsCoef.pullsSum;

            if (activeProb > PRUNE_LEVEL) {
                currentMap.prob = totalProb * (1 - pullsCoef.pullsSum);
                const winProb = totalProb * currentOdds * pullsCoef.rankUpFail; // formulas simplified a lot so somewhat nonsensical unless you derive them
                const lossProb = activeProb * (1 - currentOdds) + totalProb * currentOdds * pullsCoef.rankUps;

                if (winProb > PRUNE_LEVEL) {
                    let probabilityWin = winProb;
                    if (!isGuaranteed) {
                        probabilityWin *= rateUpOdds;
                    }
                    if (array[inputIndex + 1] === undefined) {
                        array[inputIndex + 1] = { states: Array.from({ length: array[inputIndex].states.length }, () => new Map()) };
                    }
                    moveProb(array[inputIndex + 1].states[0], currentKey, probabilityWin);
                }
                if (!isGuaranteed) {
                    let probabilityLossRateUp = winProb * (1 - rateUpOdds);
                    if (probabilityLossRateUp > PRUNE_LEVEL) {
                        moveProb(currentStates[pity], currentKey + 1, probabilityLossRateUp);
                    }
                }
                if (lossProb > PRUNE_LEVEL) {
                    if (i - pity * isGuaranteed === pity - 1) {
                        currentMap.prob += activeProb * currentOdds * pullsCoef.rankUps;
                    } else {
                        moveProb(currentStates[i + 1], currentKey, lossProb);
                    }
                }
            }
        }
    }
}

function moveProb(targetMap, nextKey, prob) {
    const existing = targetMap.get(nextKey);
    if (existing) {
        existing.prob += prob;
    } else {
        targetMap.set(nextKey, {
            prob: prob
        });
    }
}