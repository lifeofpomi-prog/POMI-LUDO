// Unlockables. Every skin unlocks automatically at its level. Ids are shared with public/css/skins.css.
export const VIP_LEVEL = 5, MAX_LEVEL = 100;
// Ads band hain, XP sirf paisay wali game jeetne par milti hai
export const ADS = { reward: 0, perDay: 0, minWatchMs: 0 };
export const SKINS = {
  board: [
    { id: 'classic', name: 'Classic Board', lv: 1 }, { id: 'sunset', name: 'Board Skin 1 · Sunset', lv: 2 }, { id: 'ocean', name: 'Board Skin 2 · Ocean', lv: 10 },
    { id: 'galaxy', name: 'Special Board Skin 3 · Galaxy', lv: 20, tag: 'Special' }, { id: 'legend_board', name: 'Legendary Board', lv: 50, tag: 'Legendary' }, { id: 'king_board', name: 'Ultimate King Board', lv: 100, tag: 'Ultimate' },
  ],
  dice: [
    { id: 'classic', name: 'Classic Dice', lv: 1 }, { id: 'neon', name: 'Dice Skin 1 · Neon', lv: 5 }, { id: 'wood', name: 'Dice Skin 2 · Wood', lv: 15 },
    { id: 'crystal', name: 'Special Dice Skin 3 · Crystal', lv: 30, tag: 'Special' }, { id: 'legend_dice', name: 'Legendary Dice', lv: 50, tag: 'Legendary' }, { id: 'king_dice', name: 'Ultimate King Dice', lv: 100, tag: 'Ultimate' },
  ],
  frame: [
    { id: 'none', name: 'No Frame', lv: 1 }, { id: 'vip', name: 'VIP Frame', lv: VIP_LEVEL, tag: 'VIP' }, { id: 'bronze', name: 'ID Frame Skin · Bronze', lv: 10 }, { id: 'king_frame', name: 'Ultimate King Frame', lv: 100, tag: 'Ultimate' },
  ],
};
export const skinOk = (kind, id, level) => !!SKINS[kind]?.find(s => s.id === id && level >= s.lv);
/** Skins that become available when going from level a to level b. */
export const unlockedBetween = (a, b) => Object.entries(SKINS).flatMap(([kind, l]) => l.filter(s => s.lv > a && s.lv <= b).map(s => ({ kind, id: s.id, name: s.name })));