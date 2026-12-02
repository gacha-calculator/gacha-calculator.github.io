export const ODDS_CHARACTER_SSR = [0.006, 0.006, 0.006, 0.006, 0.006, 0.006, 0.006, 0.006, 0.006, 0.006, 0.006, 0.006, 0.006, 0.006, 0.006, 0.006, 0.006, 0.006, 0.006, 0.006, 0.006, 0.006, 0.006, 0.006, 0.006, 0.006, 0.006, 0.006, 0.006, 0.006, 0.006, 0.006, 0.006, 0.006, 0.006, 0.006, 0.006, 0.006, 0.006, 0.006, 0.006, 0.006, 0.006, 0.006, 0.006, 0.006, 0.006, 0.006, 0.006, 0.006, 0.006, 0.006, 0.006, 0.006, 0.006, 0.006, 0.006, 0.006, 0.006, 0.006, 0.006, 0.006, 0.006, 0.006, 0.006, 0.006, 0.006, 0.006, 0.006, 0.006, 0.006, 0.006, 0.006, 0.066, 0.126, 0.186, 0.246, 0.306, 0.366, 0.426, 0.486, 0.546, 0.606, 0.666, 0.726, 0.786, 0.846, 0.906, 0.966, 1];
export const ODDS_WEAPON_SSR = [0.01, 0.01, 0.01, 0.01, 0.01, 0.01, 0.01, 0.01, 0.01, 0.01, 0.01, 0.01, 0.01, 0.01, 0.01, 0.01, 0.01, 0.01, 0.01, 0.01, 0.01, 0.01, 0.01, 0.01, 0.01, 0.01, 0.01, 0.01, 0.01, 0.01, 0.01, 0.01, 0.01, 0.01, 0.01, 0.01, 0.01, 0.01, 0.01, 0.01, 0.01, 0.01, 0.01, 0.01, 0.01, 0.01, 0.01, 0.01, 0.01, 0.01, 0.01, 0.01, 0.01, 0.01, 0.01, 0.01, 0.01, 0.01, 0.01, 0.01, 0.01, 0.01, 0.01, 0.01, 0.08, 0.14, 0.20, 0.26, 0.32, 0.38, 0.44, 0.50, 0.56, 0.62, 0.68, 0.74, 0.80, 0.86, 0.92, 1];
export const ODDS_SR = [0.094, 0.094, 0.094, 0.094, 0.094, 0.094, 0.094, 0.094, 0.094, 1];
export const ODDS_WEAPON_SR = [0.15, 0.15, 0.15, 0.15, 0.15, 0.15, 0.15, 0.15, 0.15, 1];

export const gachaConfig = {
    maxCharacterConstellation: 6,
    rateUpCharacterSR: 2,           // 4* characters on banner are not included in the general pool
    rateUpWeaponSR: 2,              // 4* weapon on banner
    poolStandardCharSSR: 6,         // Standard 5* character pool size
    poolCharSR: 13,                 // Limited 4* character pool size
    configSR: {
        maxType: 7,
        regularPoints: 0.4,
        specialPoints: 1
    },
    configSSR: {
        maxType: 7,
        regularPoints: 2,
        specialPoints: 5
    },
    configWep: {
        pointsSR: 0.4,
        pointsSSR: 2
    },
    paths: {
        char: ['None', 'm0', 'm1', 'm2', 'm3', 'm4', 'm5', 'm6'],
        wep: ['None', 'r1', 'r2', 'r3', 'r4', 'r5']
    },
    pity: {
        pitySSRChar: ODDS_CHARACTER_SSR.length,
        pitySSRWep: ODDS_WEAPON_SSR.length,
        pitySRChar: ODDS_SR.length,
        pitySRWep: ODDS_SR.length
    },
    pullCosts: {
        pullCostInCashbackCurrency: 20,
        premiumCurrencyInRegular: 1,
        pullCostInCurrency: 160
    },
    default: 0
};

export const CONSTELLATION_OPTIONS = [
    { value: 'unknown', text: 'Unknown' },
    { value: 'none',    text: 'Not Owned' },
    { value: 'm0',      text: 'M0' },
    { value: 'm1',      text: 'M1' },
    { value: 'm2',      text: 'M2' },
    { value: 'm3',      text: 'M3' },
    { value: 'm4',      text: 'M4' },
    { value: 'm5',      text: 'M5' },
    { value: 'm6',      text: 'M6' },
    { value: 'new', text: 'New Character' }
];

export const CONSTELLATION_MAP = {
    'none': 0,
    'm0': 1,
    'm1': 2,
    'm2': 3,
    'm3': 4,
    'm4': 5,
    'm5': 6,
    'm6': 7
};

export const CUSTOM_CHARS_5_STAR_STANDARD = [
    { value: '1021', text: 'Nekomata' },
    { value: '1041', text: 'Soldier 11' },
    { value: '1101', text: 'Koleda' },
    { value: '1141', text: 'Lycaon' },
    { value: '1181', text: 'Grace' },
    { value: '1211', text: 'Rina' },
    { value: '1221', text: 'Yanagi' },
    { value: '1071', text: 'Caesar' },
    { value: '1241', text: 'Zhu Yuan' },
];

export const CHARS_5_STAR_STANDARD = new Set([1021, 1041, 1101, 1141, 1181, 1211]);
export const CHARS_4_STAR = new Set([1011, 1031, 1061, 1081, 1111, 1121, 1131, 1151, 1271, 1281, 1351, 1421, 1441]);