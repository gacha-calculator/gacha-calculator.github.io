import { gachaCalculator } from '../../calculator/base-calculator.js';
import { gachaConfig } from './config.js';
import { SILVER_PALACE_ADAPTERS } from './adapters.js';

export function runSilverPalaceGachaCalc(inputConfig, target, isCashback, signal) {
    const calculator = new gachaCalculator(gachaConfig, SILVER_PALACE_ADAPTERS);
    return calculator.runGachaCalculation(inputConfig, target, isCashback, signal);
}