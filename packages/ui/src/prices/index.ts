// Goal 5 of milestone 2: Suggestions, trader prices.
import type { PartScreen } from '../shell/partScreens';
import { PricesScreen } from './PricesScreen';

export const priceScreens: PartScreen[] = [{ menu: 'Suggestions', href: '#/suggestions/prices', button: { title: 'Trader prices', about: 'What traders ask' }, Screen: PricesScreen }];
