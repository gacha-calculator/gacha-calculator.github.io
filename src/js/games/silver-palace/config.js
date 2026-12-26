export const ODDS_CHARACTER_SSR = [
    0.004, 0.004, 0.004, 0.004, 0.004, 0.004, 0.004, 0.004, 0.004, 0.004,
    0.004, 0.004, 0.004, 0.004, 0.004, 0.004, 0.004, 0.004, 0.004, 0.004,
    0.004, 0.004, 0.004, 0.004, 0.004, 0.004, 0.004, 0.004, 0.004, 0.004,
    0.004, 0.004, 0.004, 0.004, 0.004, 0.004, 0.004, 0.004, 0.004, 0.004,
    0.004, 0.004, 0.004, 0.004, 0.004, 0.004, 0.004, 0.004, 0.004, 0.004,
    0.004, 0.004, 0.004, 0.004, 0.004, 0.004, 0.004, 0.004, 0.004, 0.004,
    0.004, 0.004, 0.004, 0.004, 0.004, 0.008, 0.012, 0.016, 0.020, 0.024,
    0.028, 0.032, 0.036, 0.040, 0.044, 0.048, 0.052, 0.056, 0.060, 0.072,
    0.084, 0.096, 0.108, 0.120, 0.132, 0.144, 0.156, 0.168, 0.180, 0.192,
    0.204, 0.216, 0.228, 0.240, 0.252, 0.264, 0.276, 0.288, 0.300, 1.0
];

export const ODDS_WEAPON_SSR = [
    0.004, 0.004, 0.004, 0.004, 0.004, 0.004, 0.004, 0.004, 0.004, 0.004,
    0.004, 0.004, 0.004, 0.004, 0.004, 0.004, 0.004, 0.004, 0.004, 0.004,
    0.004, 0.004, 0.004, 0.004, 0.004, 0.004, 0.004, 0.004, 0.004, 0.004,
    0.004, 0.004, 0.004, 0.004, 0.004, 0.004, 0.004, 0.004, 0.004, 0.004,
    0.004, 0.004, 0.004, 0.004, 0.004, 0.004, 0.004, 0.004, 0.004, 0.004,
    0.004, 0.004, 0.004, 0.004, 0.004, 0.004, 0.004, 0.004, 0.004, 0.004,
    0.004, 0.004, 0.004, 0.004, 0.004, 0.014, 0.024, 0.034, 0.044, 0.054,
    0.064, 0.074, 0.084, 0.094, 0.104, 0.114, 0.124, 0.134, 0.144, 1.0
];

export const ODDS_SR = [0.08, 0.08, 0.08, 0.08, 0.08, 0.08, 0.08, 0.08, 0.08, 1];
export const ODDS_WEAPON_SR = [0.08, 0.08, 0.08, 0.08, 0.08, 0.08, 0.08, 0.08, 0.08, 1];

export const gachaConfig = {
    maxCharacterConstellation: 6,
    poolStandardCharSSR: 5,         // Standard 5* character pool size
    rateUpCharacterSR: 3,
    poolCharSR: 12,                 // Limited 4* character pool size
    configSR: {
        maxType: 7,
        regularPoints: 0.25,
        specialPoints: 0.666666666667
    },
    configSSR: {
        maxType: 7,
        regularPoints: 1.25,
        specialPoints: 3.33333333333
    },
    configWep: {
        pointsSR: 0.25,
        pointsSSR: 0.666666666667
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