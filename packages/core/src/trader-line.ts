// Which trader file a line of traders.map is about. On its own, and without an import, because the screens use it too: what reads whole files needs Node.
/** A line of traders.map starts with <NPC class>.<trader file>, per the Expansion documentation. */
export const traderFileOf = (mapName: string): string | null => {
  const i = mapName.lastIndexOf('.');
  return i > 0 && i < mapName.length - 1 ? mapName.slice(i + 1) : null;
};
