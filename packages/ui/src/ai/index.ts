// Goal 6 of milestone 2: the AI settings screen.
import type { PartScreen } from '../shell/partScreens';
import { AiScreen } from './AiScreen';

export const aiScreens: PartScreen[] = [{ menu: 'AI settings', href: '#/ai', Screen: AiScreen }];
