// The screens of milestone 2 (screens.ts puts the list together, App gives it to the menu through this context, so that a screen never has to import the list it is in).
import { createContext, type ComponentType } from 'react';
import type { StudioApi } from '../api';

export interface PartScreen {
  /** Its entry in the menu. Two screens can share one: the entry opens the first of them, and ScreenButtons goes from one to the other. */
  menu: 'Sorting' | 'Suggestions' | 'AI settings';
  href: `#/${string}`;
  /** On the button that goes to it, for screens that share a menu entry. */
  button?: { title: string; about: string };
  Screen: ComponentType<{ api: StudioApi }>;
}
export const PartScreens = createContext<readonly PartScreen[]>([]);
