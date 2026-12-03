export const ODDS_SSR = [0.015, 0.015, 0.015, 0.015, 0.015, 0.015, 0.015, 0.015, 0.015, 0.015, 0.015, 0.015, 0.015, 0.015, 0.015, 0.015, 0.015, 0.015, 0.015, 0.015, 0.015, 0.015, 0.015, 0.015, 0.015, 0.015, 0.015, 0.015, 0.015, 0.015, 0.015, 0.015, 0.015, 0.015, 0.015, 0.015, 0.015, 0.015, 0.015, 0.015, 0.015, 0.015, 0.015, 0.015, 0.015, 0.015, 0.015, 0.015, 0.015, 0.015, 0.015, 0.015, 0.015, 0.015, 0.015, 0.015, 0.015, 0.015, 0.015, 0.015, 0.04, 0.065, 0.09, 0.115, 0.14, 0.165, 0.19, 0.215, 0.24, 1];
export const ODDS_SR = 0.085;

export const gachaConfig = {
    maxCharacterConstellation: 5,
    rateUpCharacterSR: 2,
    poolStandardCharSSR: 56,
    poolCharSR: 24,
    configSR: {
        maxType: 6,
        regularPoints: 0.3,
        specialPoints: 0.7
    },
    configSSR: {
        maxType: 6,
        regularPoints: 1.2,
        specialPoints: 2.8
    },
    paths: {
        char: ['None', 'p0', 'p1', 'p2', 'p3', 'p4', 'p5']
    },
    pity: {
        pitySSR: ODDS_SSR.length,
        pitySR: 10
    },
    pullCosts: {
        pullCostInCashbackCurrency: 10,
        premiumCurrencyInRegular: 1,
        pullCostInCurrency: 180
    },
    default: 0
};

export const CONSTELLATION_OPTIONS = [
    { value: 'unknown', text: 'Unknown' },
    { value: 'none',    text: 'Not Owned' },
    { value: 'p0',      text: 'P0' },
    { value: 'p1',      text: 'P1' },
    { value: 'p2',      text: 'P2' },
    { value: 'p3',      text: 'P3' },
    { value: 'p4',      text: 'P4' },
    { value: 'p5',      text: 'P5' },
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
};

export const UPDATE_HISTORY = ['1.0', '1.1', '1.2', '1.3', '1.4', '1.5', '1.6', '1.7', '1.8', '1.9', '2.0', '2.1', '2.2', '2.3', '2.4', '2.5', '2.6',
    '2.7', 'AC', '2.8', '3.0', '3.1', '3.2', '3.3', '3.4', '3.5', '3.6', 'PD', '3.7', '3.8', '3.9'
]

export const BANNER_HISTORY = {
    'One Gram of Curiosity': {char: 'Sotheby', release: '1.0'},
    'Clang of Sword & Armor': {char: 'A Knight', release: '1.0'},
    'Pop is Everything': {char: 'Melania', release: '1.1'},
    'Thus Spoke The Border Collie': {char: 'Pickles', release: '1.1'},
    'The Fairies Shining at Night': {char: 'Tooth Fairy', release: '1.2'},
    'The Changeling Awaits': {char: 'Jessica', release: '1.2'},
    'That Steady Evening Star': {char: 'Kaalaa Baunaa', release: '1.3'},
    'Another Spring Thaw': {char: 'Shamane', release: '1.3'},
    'Beyond the World of Matters': {char: '37', release: '1.4'},
    'Seeker in the Cave': {char: '6', release: '1.4'},
    'The Chirps of Flame': {char: 'Spathodea', release: '1.5'},
    'The Spores of Peace': {char: 'Ezra Theodore', release: '1.5'},
    'Over the New Leaf': {char: 'Getian', release: '1.6'},
    'Vissi D\'arte, Vissi D\'amore': {char: 'Isolde', release: '1.7'},
    'Reading in Sea Breeze': {char: 'Marcus', release: '1.7'},
    'Ode to the Utopia': {char: 'Vila', release: '1.8'},
    'The Intersecting Lines': {char: 'Windsong', release: '1.8'},
    'Into the Mirrors': {char: 'Kakania', release: '1.9'},
    'Calming Hues in Frenzied Nights': {char: 'Mercuria', release: '2.0'},
    'Clash n\' Slash': {char: 'J', release: '2.0'},
    'Blue Lullaby': {char: 'Tuesday', release: '2.1'},
    'Shooting in the Dark': {char: 'Argus', release: '2.1'},
    'Fledgling\'s First Flight': {char: 'Lopera', release: '2.2'},
    'When the Swan Dances': {char: 'Willow', release: '2.3'},
    'The Book of Whys': {char: 'Flutterpage', release: '2.3'},
    'Playing in Rainbow Clef': {char: 'Barcarola', release: '2.4'},
    'A Shell on the Waves': {char: 'Fatutu', release: '2.4'},
    'A Life in Montage': {char: 'Noire', release: '2.5'},
    'A Writing Writer Written': {char: 'Recoleta', release: '2.6'},
    'The Shattered Product': {char: 'Aleph', release: '2.6'},
    'Serpentine Century': {char: 'Hissabeth', release: '2.7'},
    'Wirewalking in Zero Gravity': {char: 'Kiperina', release: '2.7'},
    'From the Ruin of the Past': {char: 'Moldir', release: '2.8'},
    'A Beating Heart Beneath the Stone': {char: 'Sentinel', release: '3.0'},
    'The Mourner\'s Eulogy': {char: 'Charon', release: '3.0'},
    'The Midnight Flutist': {char: 'Rubuska', release: '3.1'},
    'The Land\'s Iron Stitch': {char: 'Corvus', release: '3.1'},
    'The Brilliace Within': {char: 'Brume', release: '3.2'},
    'The Oath Unyielding': {char: 'Marsha', release: '3.3'},
    'Witness of Iron and Blood': {char: 'Igor', release: '3.3'},
    'Soaring Aspirations': {char: 'Cheng Heguang', release: '3.4'},
    'The Strange Attractor': {char: 'Lorentz Butterfly', release: '3.5'},
    'Conduit of the Unseen': {char: 'Ramona', release: '3.5'},
    'Deciphering Reality': {char: 'Enigma', release: '3.6'},
    'Beneath the Guise of Her Cocoon': {char: 'Ms. Stranger', release: '3.7'},
    'Speak and the Past Will Echo': {char: 'Everecho', release: '3.8'},
    'The Future\'s Foundation': {char: 'Cornerstone', release: '3.8'},
    'The Reign of Flames Undying': {char: 'Hedone', release: '3.9'},
    'Lend an Ear to the Pond': {char: 'Narcissus', release: '3.9'},
}