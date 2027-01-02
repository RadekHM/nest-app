// Everything that can stand in the room: what it looks like, the colours it
// comes in and where it starts out. What it costs is in the database
// (shop_items), under the same key. To add a thing: a drawing, an entry here
// and a price row in a migration.
import * as Frames from './frames'
import * as Big from './furniture'
import * as Little from './little'
import * as Looks from './looks'
import * as Ours from './pieces'
import * as Seasons from './seasons'
import type { Thing } from './types'
import { RoundWindow, Window } from './Window'

const WOOD = ['#a97142', '#f0e3c4', '#6f9a78', '#6e4f7f', '#5b7f95', '#6e4524']
const FABRIC = ['#5d8f6b', '#d9805f', '#5f86ab', '#8c7bbf', '#e0b04a', '#d98f9c', '#8b94a0']
const CUSHION = ['#f6e8bd', '#e9a58c', '#cfe5d2', '#d6e6f2', '#c0563f', '#3f6b4b']
const BRIGHT = ['#d9533f', '#e0a52c', '#3f8f7a', '#6a8fb3', '#8c7bbf', '#e38aa0']
const POTS = ['#e38a62', '#fdf6e6', '#6a8fb3', '#e8b04a', '#8c7bbf', '#5d8f6b']

/** A palette with another colour first. */
const from = (first: string, palette: string[]) => [first, ...palette.filter((c) => c !== first)]

export const THINGS: Thing[] = [
  // ---- The shortcuts, the photo of us and the window, with their other looks
  { key: 'bookcase', name: 'Bookcase', shelf: 'looks', zone: 'floor', spot: 'recipes', Art: Ours.Bookcase, colours: [WOOD], w: 92, h: 196, x: 56, y: 464 },
  { key: 'dresser', name: 'Kitchen dresser', note: 'A new look for Recipes', shelf: 'looks', zone: 'floor', spot: 'recipes', Art: Looks.Dresser, colours: [from('#8fb0a0', WOOD), from('#6a8fb3', BRIGHT)], w: 108, h: 182, x: 58, y: 464, perches: [[0, -181]] },
  { key: 'tv', name: 'TV', shelf: 'looks', zone: 'floor', spot: 'games', Art: Ours.Tv, colours: [from('#b98250', WOOD)], w: 116, h: 118, x: 332, y: 466, perches: [[-22, -115]], glow: { x: 0, y: -82, r: 80 } },
  { key: 'retro_tv', name: 'Retro TV', note: 'A new look for Games', shelf: 'looks', zone: 'floor', spot: 'games', Art: Looks.RetroTv, colours: [from('#d9805f', FABRIC)], w: 112, h: 136, x: 332, y: 466, perches: [[36, -107]], glow: { x: -10, y: -62, r: 75 } },
  { key: 'pinboard', name: 'Pinboard', shelf: 'looks', zone: 'wall', spot: 'todos', Art: Ours.Pinboard, colours: [from('#8a5a2b', WOOD)], w: 124, h: 88, x: 304, y: 256, perches: [[36, -87]] },
  { key: 'chalkboard', name: 'Chalkboard', note: 'A new look for To-dos', shelf: 'looks', zone: 'wall', spot: 'todos', Art: Looks.Chalkboard, colours: [from('#8a5a2b', WOOD), ['#2f4a3c', '#2f3640', '#4a3f63', '#6b3d34']], w: 124, h: 88, x: 304, y: 256, perches: [[36, -87]] },
  { key: 'basket', name: 'Shopping basket', shelf: 'looks', zone: 'floor', spot: 'groceries', Art: Ours.Basket, colours: [['#6fa39b', '#e9a58c', '#e0b04a', '#c9a06a', '#8c7bbf']], w: 82, h: 96, x: 60, y: 584 },
  { key: 'trolley', name: 'Little trolley', note: 'A new look for Groceries', shelf: 'looks', zone: 'floor', spot: 'groceries', Art: Looks.Trolley, colours: [BRIGHT], w: 92, h: 92, x: 60, y: 584 },
  { key: 'gifts', name: 'Gifts', shelf: 'looks', zone: 'floor', spot: 'wishlists', Art: Ours.Gifts, colours: [from('#8c7bbf', BRIGHT), from('#e8a23b', BRIGHT)], w: 92, h: 58, x: 338, y: 584, perches: [[28, -32]] },
  { key: 'treasure_chest', name: 'Treasure chest', note: 'A new look for Wishes', shelf: 'looks', zone: 'floor', spot: 'wishlists', Art: Looks.TreasureChest, colours: [WOOD, from('#c0563f', BRIGHT)], w: 96, h: 74, x: 338, y: 584, perches: [[24, -70]] },
  { key: 'piggy_bank', name: 'Piggy bank', shelf: 'looks', zone: 'floor', spot: 'finances', Art: Ours.PiggyBank, colours: [['#e9a5b0', '#8fb0cc', '#8fb996', '#e8c66a']], w: 66, h: 54, x: 132, y: 522 },
  { key: 'photo', name: 'Photo of us', shelf: 'looks', zone: 'wall', spot: 'us', Art: Ours.PhotoFrame, colours: [from('#e0a52c', WOOD)], w: 50, h: 62, x: 196, y: 240 },
  { key: 'heart_frame', name: 'Heart frame', note: 'A new look for our photo', shelf: 'looks', zone: 'wall', spot: 'us', Art: Looks.HeartFrame, colours: [from('#e38aa0', BRIGHT)], w: 66, h: 64, x: 196, y: 240 },
  { key: 'window', name: 'Window', shelf: 'looks', zone: 'wall', spot: 'window', Art: Window, colours: [['#fdfaf2', '#a97142', '#8fb996', '#8fb0cc'], from('#e9a58c', CUSHION)], w: 140, h: 136, x: 78, y: 240, perches: [[30, -7]] },
  { key: 'round_window', name: 'Round window', note: 'With a flower box', shelf: 'looks', zone: 'wall', spot: 'window', Art: RoundWindow, colours: [['#a97142', '#fdfaf2', '#8fb996', '#8fb0cc'], BRIGHT], w: 124, h: 130, x: 78, y: 240, perches: [[30, -9]] },

  // ---- Floors: what lies on them
  { key: 'rug', name: 'Round rug', shelf: 'floors', zone: 'rug', Art: Ours.Rug, colours: [['#e9a58c', '#8fb996', '#8fb0cc', '#e8c66a', '#b7a6d6'], ['#f6d8cb', '#fdf6e6', '#d6e6f2', '#cfe5d2', '#5f86ab']], w: 248, h: 54, x: 200, y: 590 },
  { key: 'striped_rug', name: 'Striped rug', shelf: 'floors', zone: 'rug', Art: Little.StripedRug, colours: [['#6a8fb3', '#d9805f', '#5d8f6b', '#e0b04a', '#8c7bbf'], ['#fdf6e6', '#f6d8cb', '#cfe5d2', '#2f3640']], w: 236, h: 52, x: 200, y: 588 },
  { key: 'sheepskin', name: 'Sheepskin', note: 'Very soft', shelf: 'floors', zone: 'rug', Art: Little.Sheepskin, colours: [['#fdf6e6', '#d9cdbb', '#8b94a0', '#f6d8cb']], w: 176, h: 56, x: 200, y: 584 },
  { key: 'heart_rug', name: 'Heart rug', shelf: 'floors', zone: 'rug', Art: Little.HeartRug, colours: [['#d9667a', '#e9a58c', '#8c7bbf', '#6a8fb3'], ['#f4c3cb', '#fdf6e6', '#f6e8bd', '#d6e6f2']], w: 180, h: 56, x: 200, y: 588 },

  // ---- Little things
  { key: 'cactus', name: 'Cactus', shelf: 'little', zone: 'floor', Art: Little.Cactus, colours: [POTS, from('#e38aa0', BRIGHT)], w: 54, h: 94, x: 268, y: 508 },
  { key: 'candles', name: 'Candles', note: 'They flicker', shelf: 'little', zone: 'floor', Art: Little.Candles, colours: [['#fdf6e6', '#e9a58c', '#8fb996', '#8c7bbf', '#c0563f']], w: 56, h: 74, x: 130, y: 560, glow: { x: 0, y: -48, r: 75 } },
  { key: 'books', name: 'Books and tea', shelf: 'little', zone: 'floor', Art: Little.Books, colours: [from('#3f8f7a', BRIGHT), BRIGHT], w: 58, h: 66, x: 262, y: 560 },
  { key: 'plant', name: 'Big plant', shelf: 'little', zone: 'floor', Art: Little.Plant, colours: [POTS], w: 84, h: 126, x: 130, y: 506 },
  { key: 'vase', name: 'Flowers', shelf: 'little', zone: 'floor', Art: Little.Vase, colours: [from('#6a8fb3', POTS), from('#e38aa0', BRIGHT)], w: 56, h: 106, x: 268, y: 510 },
  { key: 'bunting', name: 'Bunting', shelf: 'little', zone: 'wall', Art: Little.Bunting, colours: [from('#e38aa0', BRIGHT), from('#3f8f7a', BRIGHT)], w: 200, h: 36, x: 252, y: 152 },
  { key: 'teddy', name: 'Teddy', shelf: 'little', zone: 'floor', Art: Little.Teddy, colours: [['#b98250', '#8a5a2b', '#e6d1ac', '#d98f9c', '#8b94a0'], BRIGHT], w: 54, h: 64, x: 152, y: 572 },
  { key: 'clock', name: 'Wall clock', note: 'Shows the real time', shelf: 'little', zone: 'wall', Art: Little.Clock, colours: [from('#8a5a2b', WOOD), BRIGHT], w: 54, h: 54, x: 262, y: 344 },
  { key: 'wall_shelf', name: 'Little shelf', shelf: 'little', zone: 'wall', Art: Little.WallShelf, colours: [WOOD, POTS], w: 92, h: 56, x: 192, y: 342, perches: [[10, -33]] },
  { key: 'fairy_lights', name: 'Fairy lights', note: 'They twinkle', shelf: 'little', zone: 'wall', Art: Little.FairyLights, colours: [['#9cc7e0', '#e38aa0', '#8fd0a0', '#b7a6d6'], ['#f4a98a', '#f7cf63', '#9cc7e0', '#e38aa0']], w: 200, h: 36, x: 200, y: 142, glow: { x: 0, y: -12, r: 110 } },
  { key: 'mirror', name: 'Mirror', shelf: 'little', zone: 'wall', Art: Little.Mirror, colours: [['#e0a52c', '#a97142', '#fdf6e6', '#3f6b4b', '#e38aa0']], w: 62, h: 90, x: 196, y: 348 },
  { key: 'doodle_tape', name: 'Taped doodle', note: 'Hang up a drawing of ours', shelf: 'little', zone: 'wall', frame: true, Art: Frames.DoodleTape, colours: [BRIGHT], w: 74, h: 76, x: 196, y: 350 },
  { key: 'doodle_frame', name: 'Doodle frame', note: 'For a drawing of ours', shelf: 'little', zone: 'wall', frame: true, Art: Frames.DoodleFrame, colours: [WOOD, CUSHION], w: 76, h: 76, x: 150, y: 346 },
  { key: 'doodle_gold', name: 'Golden doodle frame', note: 'For the best drawing of all', shelf: 'little', zone: 'wall', frame: true, Art: Frames.DoodleGold, colours: [['#e0a52c', '#c9973b', '#b9b3a8', '#d98f9c'], BRIGHT], w: 92, h: 98, x: 232, y: 364 },
  { key: 'heart_balloons', name: 'Heart balloons', note: 'February only', shelf: 'little', zone: 'floor', Art: Seasons.HeartBalloons, colours: [from('#d9533f', BRIGHT), from('#e38aa0', BRIGHT)], w: 68, h: 154, x: 264, y: 512 },
  { key: 'egg_nest', name: 'Easter nest', note: 'March and April only', shelf: 'little', zone: 'floor', Art: Seasons.EggNest, colours: [['#d2a063', '#b98250', '#e3cf9f'], from('#e9a58c', CUSHION)], w: 84, h: 46, x: 264, y: 540 },
  { key: 'sunflowers', name: 'Sunflowers', note: 'June to August only', shelf: 'little', zone: 'floor', Art: Seasons.Sunflowers, colours: [from('#6a8fb3', POTS), ['#f2b632', '#e8862f', '#f6e0a0', '#c0563f']], w: 70, h: 132, x: 264, y: 510 },
  { key: 'pumpkin', name: 'Pumpkin', note: 'October and November only', shelf: 'little', zone: 'floor', Art: Little.Pumpkin, colours: [['#e8862f', '#f0e3c4', '#8fae93']], w: 66, h: 54, x: 264, y: 516, glow: { x: 0, y: -22, r: 60 } },
  { key: 'winter_tree', name: 'Winter tree', note: 'December and January only', shelf: 'little', zone: 'floor', Art: Little.WinterTree, colours: [['#3f7a54', '#6fa3a0', '#e6ece8', '#d98f9c']], w: 100, h: 188, x: 258, y: 508, glow: { x: 0, y: -90, r: 90 } },

  // ---- Furniture
  { key: 'sofa', name: 'Sofa', shelf: 'furniture', zone: 'floor', Art: Ours.Sofa, colours: [FABRIC, CUSHION], w: 160, h: 86, x: 193, y: 468, perches: [[28, -43], [-22, -43]] },
  { key: 'velvet_sofa', name: 'Velvet sofa', shelf: 'furniture', zone: 'floor', Art: Big.VelvetSofa, colours: [from('#d98f9c', FABRIC), CUSHION], w: 168, h: 98, x: 195, y: 470, perches: [[14, -43], [-32, -43]] },
  { key: 'ceiling_lamp', name: 'Ceiling lamp', shelf: 'furniture', zone: 'ceiling', Art: Ours.CeilingLamp, colours: [['#e0b04a', '#5d8f6b', '#d9533f', '#6a8fb3', '#2f3640', '#fdf6e6']], w: 70, h: 44, x: 236, y: 0, glow: { x: 0, y: 6, r: 120 } },
  { key: 'paper_lantern', name: 'Paper lantern', note: 'Glows at night', shelf: 'furniture', zone: 'ceiling', Art: Big.PaperLantern, colours: [['#fdf6e6', '#f4c3cb', '#cfe5d2', '#d6e6f2', '#f6e8bd']], w: 70, h: 62, x: 340, y: 0, glow: { x: 0, y: -30, r: 110 } },
  { key: 'chandelier', name: 'Chandelier', note: 'Glows at night', shelf: 'furniture', zone: 'ceiling', Art: Big.Chandelier, colours: [['#c9973b', '#8b94a0', '#2f3640'], ['#9cc7e0', '#e38aa0', '#b7a6d6']], w: 96, h: 68, x: 200, y: 0, glow: { x: 0, y: -40, r: 140 } },
  { key: 'bird_swing', name: 'Bird swing', note: 'Your birds can sit on it', shelf: 'furniture', zone: 'ceiling', Art: Big.BirdSwing, colours: [WOOD, from('#e38aa0', BRIGHT)], w: 68, h: 54, x: 160, y: 0, perches: [[0, -6]] },
  { key: 'pouf', name: 'Pouf', shelf: 'furniture', zone: 'floor', Art: Big.Pouf, colours: [from('#e0b04a', FABRIC)], w: 66, h: 42, x: 128, y: 530, perches: [[0, -34]] },
  { key: 'floor_lamp', name: 'Floor lamp', note: 'Glows at night', shelf: 'furniture', zone: 'floor', Art: Big.FloorLamp, colours: [['#f7dc8d', '#f4b59b', '#cfe5d2', '#d6e6f2']], w: 62, h: 178, x: 268, y: 474, glow: { x: 0, y: -148, r: 130 } },
  { key: 'coffee_table', name: 'Coffee table', shelf: 'furniture', zone: 'floor', Art: Big.CoffeeTable, colours: [WOOD, from('#e9a58c', CUSHION)], w: 112, h: 74, x: 202, y: 536, perches: [[32, -37]] },
  { key: 'birdhouse', name: 'Birdhouse', note: 'Your birds can visit', shelf: 'furniture', zone: 'wall', Art: Big.Birdhouse, colours: [WOOD, from('#c0563f', BRIGHT)], w: 66, h: 84, x: 200, y: 346, perches: [[14, -8]] },
  { key: 'armchair', name: 'Armchair', shelf: 'furniture', zone: 'floor', Art: Big.Armchair, colours: [from('#e0b04a', FABRIC), CUSHION], w: 92, h: 98, x: 148, y: 532, perches: [[0, -40]] },
  { key: 'record_player', name: 'Record player', note: 'Plays something slow', shelf: 'furniture', zone: 'floor', Art: Big.RecordPlayer, colours: [WOOD, from('#c0563f', BRIGHT)], w: 86, h: 110, x: 262, y: 524 },
  { key: 'egg_chair', name: 'Egg chair', shelf: 'furniture', zone: 'floor', Art: Big.EggChair, colours: [['#d2a063', '#fdf6e6', '#6e4524', '#8fb996'], from('#8fb996', FABRIC)], w: 92, h: 178, x: 152, y: 530, perches: [[0, -50]] },
  { key: 'aquarium', name: 'Aquarium', note: 'The fish swim', shelf: 'furniture', zone: 'floor', Art: Big.Aquarium, colours: [WOOD], w: 104, h: 98, x: 268, y: 524, glow: { x: 0, y: -60, r: 75 } },
  { key: 'piano', name: 'Piano', shelf: 'furniture', zone: 'floor', Art: Big.Piano, colours: [from('#6e4524', WOOD), from('#e9a58c', BRIGHT)], w: 136, h: 138, x: 196, y: 530, perches: [[-34, -109]] },
  { key: 'fireplace', name: 'Fireplace', note: 'Crackles and glows', shelf: 'furniture', zone: 'floor', Art: Big.Fireplace, colours: [['#c47a5a', '#b9b3a8', '#f0e3c4', '#8b94a0']], w: 140, h: 166, x: 196, y: 462, glow: { x: 0, y: -36, r: 130 }, perches: [[0, -131]] },
]

const BY_KEY = new Map(THINGS.map((t) => [t.key, t]))
export const thingByKey = (key: string): Thing | undefined => BY_KEY.get(key)
