// Goal 4 of milestone 2: Suggestions, loot on the map. It comes first under the menu entry it shares with the trader prices.
import type { PartScreen } from '../shell/partScreens';
import { STOCK_HREF, StockScreen } from './StockScreen';

export const stockScreens: PartScreen[] = [{ menu: 'Suggestions', href: STOCK_HREF, button: { title: 'Loot on the map', about: 'How many of each item spawn' }, Screen: StockScreen }];
