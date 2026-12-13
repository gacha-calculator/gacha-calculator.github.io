export const ODDS_CHARACTER_SSR = 0.008;
export const ODDS_WEAPON_SSR = 0.008;
export const ODDS_SR = [0.08, 0.08, 0.08, 0.08, 0.08, 0.08, 0.08, 0.08, 0.08, 1];
export const ODDS_WEAPON_SR = [0.08, 0.08, 0.08, 0.08, 0.08, 0.08, 0.08, 0.08, 0.08, 1];

export const gachaConfig = {
    maxCharacterConstellation: 6,
    poolStandardCharSSR: 5,         // Standard 5* character pool size
    rateUpCharacterSR: 3,
    poolCharSR: 9,                 // Limited 4* character pool size
    configSR: {
        maxType: 7,
        regularPoints: 0.333333333333,
        specialPoints: 0.833333333333
    },
    configSSR: {
        maxType: 7,
        regularPoints: 1.66666666667,
        specialPoints: 4.16666666667
    },
    configWep: {
        pointsSR: 0.333333333333,
        pointsSSR: 1.66666666667
    },
    paths: {
        char: ['None', 'p0', 'p1', 'p2', 'p3', 'p4', 'p5', 'p6'],
        wep: ['None', 'r1', 'r2', 'r3', 'r4', 'r5']
    },
    pity: {
        pitySSRChar: 100,
        pitySSRWep: 80,
        pitySRChar: ODDS_SR.length,
        pitySRWep: ODDS_SR.length
        
    },
    pullCosts: {
        pullCostInCashbackCurrency: 12,
        premiumCurrencyInRegular: 1,
        pullCostInCurrency: 160
    },
    default: 0
};

export const RATE_UP_ODDS = {
    rateUpOddsChar: 0.5,
    rateUpOddsWep: 0.5,
    rateUpCharacterSR: 0.5
};

export const CONSTELLATION_OPTIONS = [
    { value: 'unknown', text: 'Unknown' },
    { value: 'none', text: 'Not Owned' },
    { value: 'p0', text: 'P0' },
    { value: 'p1', text: 'P1' },
    { value: 'p2', text: 'P2' },
    { value: 'p3', text: 'P3' },
    { value: 'p4', text: 'P4' },
    { value: 'p5', text: 'P5' },
    { value: 'p6', text: 'P6' },
    { value: 'new', text: 'New Character' }
];

export const CONSTELLATION_MAP = {
    'none': 0,
    'p0': 1,
    'p1': 2,
    'p2': 3,
    'p3': 4,
    'p4': 5,
    'p5': 6,
    'p6': 7
};