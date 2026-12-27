// The first list of subcategories, as the owner agreed it on 25 December 2026 (docs/records/milestone-2.md, section 5), and the words Studio knows each of them by.
// Subcategories are Studio's own groups: their names are never written into a server file. The owner adds, renames, merges and removes them (list.ts); this is only where the list starts.
// A group is there only while the map's own limits file defines its category (D-016). The words are plain English and the engine's names for its slots, never a mod or an item.
// A word with "-" in front also counts at the end of a longer one: "-cap" is in "softcap". Without it a word only counts whole: "ied" is not in "modified".

export interface StartGroup { id: string; category: string; name: string; /** Words in a class name, a shown name, or the name of a Market file. */ words: string; /** The slot it is worn or fitted in, as the engine or a published list calls it. */ slots?: string }

export const START_LIST: readonly StartGroup[] = [
  { id: 'assault-rifles', category: 'weapons', name: 'Assault rifles', words: 'assault rifles, assault rifle, battle rifle, machine gun, lmg' },
  { id: 'carbines', category: 'weapons', name: 'Carbines', words: 'carbine' },
  { id: 'smgs', category: 'weapons', name: 'SMGs', words: 'submachine guns, submachine gun, smg, pdw' },
  { id: 'sniper-rifles', category: 'weapons', name: 'Sniper rifles', words: 'sniper, sniper rifles, sniper rifle, marksman, dmr' },
  { id: 'hunting-rifles', category: 'weapons', name: 'Hunting rifles', words: 'hunting rifle, rifles, crossbow' },
  { id: 'shotguns', category: 'weapons', name: 'Shotguns', words: 'shotgun' },
  { id: 'pistols', category: 'weapons', name: 'Pistols', words: 'pistol, revolver, handgun, derringer' },
  { id: 'launchers', category: 'weapons', name: 'Launchers', words: 'launcher, rpg, flaregun, flare gun' },
  { id: 'melee', category: 'weapons', name: 'Melee', words: 'melee, melee weapon, -sword, machete, -axe, mace, baseball bat, katana, spear, baton, tomahawk' },
  { id: 'magazines', category: 'weapons', name: 'Magazines', words: '-mag, magazine, rnd, speedloader, ammo belt', slots: 'magazine' },
  { id: 'ammunition', category: 'weapons', name: 'Ammunition', words: 'ammo, ammunition, ammo box, ammo boxes, rounds, bullet, buckshot, slug', slots: 'rounds, ammo boxes' },
  { id: 'optics', category: 'weapons', name: 'Optics', words: 'optic, -scope, -sight, reflex, red dot', slots: 'optics, pistol optics, weapon optics' },
  { id: 'attachments', category: 'weapons', name: 'Attachments', words: 'attachment, buttstock, bttstck, stock, handguard, hndgrd, suppressor, silencer, muzzle, compensator, flash hider, -bipod, grip, foregrip, rail, bayonet, mount, laser, -choke, universal light, ghillie wrap',
    slots: 'suppressor, buttstock, handguard, grip, bipod, bayonet, flashlight, compensator, shotgun choke, foregrip, muzzle, stock, ghillie wrap, weapon handguard, weapon buttstock, weapon muzzle, weapon bayonet, weapon flashlight, weapon wrap, weapon bipod' },

  { id: 'helmets', category: 'clothes', name: 'Helmets', words: '-helmet' },
  { id: 'hats', category: 'clothes', name: 'Hats', words: 'hat, -cap, beanie, beret, ushanka, boonie, hood, headscarf, crown, santa hat', slots: 'head, headgear' },
  { id: 'masks', category: 'clothes', name: 'Masks and eyewear', words: '-mask, balaclava, -clava, glasses, eyewear, goggles, respirator, bandana, night vision, -nvg, face cover, shemag, visor, beard, mustache, moustache', slots: 'face, mask, eyes, eyewear, visor, mouthguard, night vision goggles' },
  { id: 'vests', category: 'clothes', name: 'Vests', words: '-vest, plate carrier, chest rig, body armor, body armour, chest holster', slots: 'vest' },
  { id: 'jackets', category: 'clothes', name: 'Jackets and shirts', words: '-jacket, -shirt, -coat, hoodie, sweater, blouse, top, parka, tshirt, polo, fleece, jumper, -suit, raincoat, button up, poncho, cloak, flight suit, flightsuit', slots: 'top, body' },
  { id: 'trousers', category: 'clothes', name: 'Trousers', words: '-pants, trousers, jeans, shorts, breeches, skirt, dress, legging, slacks', slots: 'legs' },
  { id: 'gloves', category: 'clothes', name: 'Gloves', words: 'glove, mittens', slots: 'gloves' },
  { id: 'footwear', category: 'clothes', name: 'Footwear', words: '-boots, shoes, footwear, sneakers, wellies, sandals', slots: 'feet' },
  { id: 'belts', category: 'clothes', name: 'Belts and pouches', words: '-belt, -pouch, holster, sheath, hip pack, fanny pack, placard, -sling, panel, dangler', slots: 'belt, hips, pistol holster, sheath, pouches, ammo pouch, med pouch' },
  { id: 'armbands', category: 'clothes', name: 'Armbands', words: 'armband, patch', slots: 'armband, patch' },
  { id: 'ghillie', category: 'clothes', name: 'Ghillie', words: 'ghillie' },

  { id: 'backpacks', category: 'containers', name: 'Backpacks', words: 'backpack, -bag, rucksack, back pack', slots: 'back' },
  { id: 'cases', category: 'containers', name: 'Cases and pouches', words: '-case, wallet, first aid kit, briefcase, money clip' },
  { id: 'storage', category: 'containers', name: 'Storage', words: 'storage, -crate, -barrel, sea chest, wooden chest, tent, locker, cabinet, safe, gun rack, rack, shelf, -container, -box, trash can, fridge, gun wall, stash' },

  { id: 'medical', category: 'tools', name: 'Medical', words: 'medical, bandage, morphine, epinephrine, epipen, saline, blood, tetracycline, vitamin, splint, surgical, medkit, medikit, painkiller, pain reliever, inject, disinfectant, charcoal, thermometer, defibrillator, tourniquet, iodine, antidote, first aid, trauma, ifak', slots: 'bandages, epinephrine' },
  { id: 'hand-tools', category: 'tools', name: 'Hand tools', words: 'tools, -knife, cleaver, hatchet, -saw, chainsaw, shovel, spade, -hammer, sledge, wrench, pliers, screwdriver, pickaxe, crowbar, lockpick, blowtorch, can opener, fishing rod, rope, bolt cutters, cutters, lighter, matchbox, hand drill', slots: 'knife slot, tool' },
  { id: 'electrics', category: 'tools', name: 'Electrics and lights', words: 'electronics, battery, battery pack, lights, -lamp, -torch, flashlight, lantern, headtorch, cable reel, charger, generator, chemlight, roadflare, road flare, spotlight, light bulb, circuit, strobe', slots: '9v battery, chemlight slot' },
  { id: 'repair-kits', category: 'tools', name: 'Repair kits', words: 'repair kit, repair, cleaning kit, sewing kit, sewing, sharpening stone, whetstone, epoxy, duct tape, tire repair, solder' },
  { id: 'navigation', category: 'tools', name: 'Navigation and radio', words: 'navigation, map, compass, gps, radio, binoculars, transmitter, megaphone, rangefinder', slots: 'radio slot' },
  { id: 'base-building', category: 'tools', name: 'Base building', words: 'base building, nail, plank, fence, watchtower, barbed wire, combination lock, code lock, padlock, locks, flag, camo net, metal plate, metal wire, wood log, wooden log, sheet metal, pillar, wall, gate, workbench, -kit, hologram, lumber, floor, stair, ramp, greenhouse, garden' },
  { id: 'vehicle-parts', category: 'tools', name: 'Vehicle parts', words: 'vehicle parts, vehicle part, door, driver door, codriver door, hood, trunk, wheel, tire, spark plug, glow plug, radiator, car battery, truck battery, headlight, engine, igniter plug, helicopter battery, aircraft battery, jerry can, jerrycan, canister gasoline' },
  { id: 'collectibles', category: 'tools', name: 'Keycards and collectibles', words: 'keycard, key card, collectible, comic book, trading card, skateboard, cassette, plush, teddy, punched card, access card, key, book, laptop', slots: 'card slot, book slot' },

  { id: 'tinned', category: 'food', name: 'Tinned', words: 'can, tin, tinned, canned, lunch meat, tuna, sardines, baked beans, spaghetti, peaches, bacon, crackers, cereal, chips, marmalade, honey, rice, powdered milk' },
  { id: 'fresh', category: 'food', name: 'Fresh', words: 'fresh, meat, steak, fish, fruit, vegetable, mushroom, apple, pear, plum, banana, orange, kiwi, tomato, potato, pepper, pumpkin, zucchini, cheese, bread, egg, -berry, fillet, lard, guts' },
  { id: 'drinks', category: 'food', name: 'Drinks', words: 'drink, soda, soda can, water bottle, cola, beer, canteen, vodka, juice, coffee' },

  { id: 'grenades', category: 'explosives', name: 'Grenades', words: 'grenade, flashbang, smoke grenade', slots: 'grenade, explosive' },
  { id: 'mines', category: 'explosives', name: 'Mines and charges', words: 'mine, land mine, claymore, charge, explosives, plastic explosive, dynamite, ied, improvised explosive, detonator, trigger device' },
];

/** Every kind of gun there is in the list. */
export const GUN_KINDS: ReadonlySet<string> = new Set(['assault-rifles', 'carbines', 'sniper-rifles', 'hunting-rifles', 'pistols', 'smgs', 'shotguns', 'launchers']);
/** Things that go with a gun. What fires is a gun itself, so it is never one of these, whatever words are in its name. */
export const WITH_GUNS: ReadonlySet<string> = new Set(['magazines', 'ammunition', 'optics', 'attachments']);
