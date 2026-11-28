// The thinking behind the Groceries list, kept free of React and Supabase so
// it is easy to test: shop sections, reading what someone typed, and guessing
// which section a new item belongs in.

/** Shop sections in the order you walk through a Norwegian supermarket. */
export const SECTIONS = [
  { key: 'fruit_veg', name: 'Fruit & veg' },
  { key: 'bread', name: 'Bread & bakery' },
  { key: 'meat_fish', name: 'Meat & fish' },
  { key: 'dairy', name: 'Dairy & eggs' },
  { key: 'dry_goods', name: 'Cupboard' },
  { key: 'frozen', name: 'Frozen' },
  { key: 'drinks', name: 'Drinks' },
  { key: 'household', name: 'Household' },
  { key: 'other', name: 'Other' },
] as const

export type Section = (typeof SECTIONS)[number]['key']

export const sectionName = (key: Section) => SECTIONS.find((s) => s.key === key)?.name ?? 'Other'

/** The same key the database uses for memory: lower case, single spaces. */
export function nameKey(name: string): string {
  return name.trim().replace(/\s+/g, ' ').toLowerCase()
}

export interface Entry {
  name: string
  quantity: number
  unit: string | null
}

const UNITS = ['kg', 'g', 'l', 'dl', 'cl', 'ml']
const MAX_QUANTITY = 99

/**
 * Reads what someone typed into the add box.
 * "2 milk", "milk x2" and "2x milk" all mean two milk; "500 g mince" means
 * one mince of 500 g. The name gets a capital first letter.
 */
export function parseEntry(text: string): Entry | null {
  let rest = text.trim().replace(/\s+/g, ' ')
  let quantity = 1
  let unit: string | null = null

  const unitPattern = new RegExp(`^(\\d+(?:[.,]\\d+)?) ?(${UNITS.join('|')})\\b\\.? ?(?:of )?(.+)$`, 'i')
  const lead = rest.match(/^(\d{1,3}) ?[x×]? (.+)$/i) ?? rest.match(/^(\d{1,3}) ?[x×](.+)$/i)
  const trail = rest.match(/^(.+?) ?[x×] ?(\d{1,3})$/i) ?? rest.match(/^(.+?) (\d{1,3}) ?[x×]$/i)
  const measured = rest.match(unitPattern)

  if (measured) {
    unit = `${measured[1].replace(',', '.')} ${measured[2].toLowerCase()}`
    rest = measured[3]
  } else if (lead) {
    quantity = Number(lead[1])
    rest = lead[2]
  } else if (trail) {
    quantity = Number(trail[2])
    rest = trail[1]
  }

  rest = rest.trim()
  if (!rest) return null
  quantity = Math.min(Math.max(quantity, 1), MAX_QUANTITY)
  return { name: rest.charAt(0).toUpperCase() + rest.slice(1), quantity, unit }
}

/** How an item is shown: "Milk", "3 × Milk" or "Mince, 500 g". */
export function describeAmount(item: { quantity: number; unit: string | null }): string | null {
  if (item.unit) return item.unit
  return item.quantity > 1 ? `× ${item.quantity}` : null
}

// Common English grocery words. The last word of a name usually says what it
// is ("oat milk" is milk, "apple juice" is juice), so that is checked first.
const WORDS: Record<string, Section> = {}
const add = (section: Section, words: string) => {
  for (const w of words.split(',')) WORDS[w.trim()] = section
}
add(
  'fruit_veg',
  'apple,banana,orange,lemon,lime,pear,grape,berry,strawberry,blueberry,raspberry,melon,watermelon,kiwi,mango,pineapple,avocado,plum,peach,nectarine,clementine,mandarin,cherry,fig,date,' +
    'tomato,cucumber,lettuce,salad,spinach,kale,rocket,cabbage,broccoli,cauliflower,carrot,potato,onion,shallot,garlic,ginger,pepper,chili,chilli,courgette,zucchini,aubergine,eggplant,' +
    'mushroom,leek,celery,corn,pea,bean sprout,herb,parsley,coriander,cilantro,basil,mint,dill,rosemary,thyme,beetroot,radish,sweet potato,squash,pumpkin,asparagus,fruit,veg,vegetable',
)
add('bread', 'bread,loaf,roll,bun,bagel,baguette,croissant,pastry,wrap,tortilla,pita,flatbread,crispbread,cake,muffin,cinnamon bun')
add(
  'meat_fish',
  'chicken,beef,pork,lamb,mince,steak,sausage,bacon,ham,salami,turkey,meatball,burger,chop,fillet,ribs,kebab,' +
    'fish,salmon,cod,tuna,shrimp,prawn,mackerel,trout,haddock,pollock,herring,crab,lobster,mussel,fishcake,seafood,meat,chorizo,pepperoni',
)
add(
  'dairy',
  'milk,cream,butter,cheese,yoghurt,yogurt,egg,margarine,skyr,kefir,quark,cottage cheese,cream cheese,sour cream,creme fraiche,crème fraîche,mozzarella,feta,halloumi,parmesan,cheddar,ricotta,mascarpone',
)
add(
  'dry_goods',
  'pasta,spaghetti,noodle,rice,flour,sugar,salt,oil,olive oil,vinegar,cereal,oats,oatmeal,muesli,granola,porridge,lentil,chickpea,bean,tin,can,soup,stock,sauce,ketchup,mustard,mayo,mayonnaise,' +
    'spice,cinnamon,paprika,cumin,curry,honey,jam,peanut butter,nutella,chocolate,biscuit,cookie,cracker,crisp,chips,nut,almond,raisin,popcorn,coffee,tea,cocoa,baking powder,yeast,taco,salsa,pesto,olive',
)
add('frozen', 'frozen,ice,ice cream,pizza,fries,chips frozen,ice cube,lolly')
add('drinks', 'water,juice,soda,cola,lemonade,beer,wine,cider,squash drink,smoothie,sparkling water,energy drink')
add(
  'household',
  'toilet paper,paper,kitchen roll,tissue,napkin,soap,shampoo,conditioner,toothpaste,toothbrush,deodorant,detergent,washing up liquid,dishwasher tablet,sponge,bin bag,bag,foil,cling film,' +
    'battery,bulb,candle,cleaner,bleach,nappy,diaper,wipes,razor,cotton,plaster,lotion,sunscreen,laundry,softener',
)

add(
  'dry_goods',
  'soy sauce,tomato paste,chopped tomatoes,coconut milk,black pepper,white pepper,peppercorn,salt and pepper,cornflour,cornstarch,breadcrumbs,panko,sesame',
)

function lookup(phrase: string): Section | undefined {
  if (WORDS[phrase]) return WORDS[phrase]
  // Plurals: tomatoes, berries, potatoes, eggs.
  if (phrase.endsWith('ies') && WORDS[`${phrase.slice(0, -3)}y`]) return WORDS[`${phrase.slice(0, -3)}y`]
  if (phrase.endsWith('oes') && WORDS[phrase.slice(0, -2)]) return WORDS[phrase.slice(0, -2)]
  if (phrase.endsWith('s') && WORDS[phrase.slice(0, -1)]) return WORDS[phrase.slice(0, -1)]
  return undefined
}

/**
 * Some foods are one joined-up word: "buttermilk" ends in "milk",
 * "cornbread" in "bread". Finds the longest known food of 4+ letters
 * that the word ends with.
 */
function lookupEnding(word: string): Section | undefined {
  for (let i = 1; i <= word.length - 4; i++) {
    const hit = lookup(word.slice(i))
    if (hit) return hit
  }
  return undefined
}

/**
 * Picks a section for a new item: where it went last time if we've had it
 * before, otherwise a guess from the word list, otherwise "Other".
 */
export function guessSection(name: string, memory: ReadonlyMap<string, Section> = new Map()): Section {
  const key = nameKey(name)
  const remembered = memory.get(key)
  if (remembered) return remembered

  const words = key.split(' ')
  if (words[0] === 'frozen') return 'frozen'
  const candidates = [
    key,
    words.slice(-2).join(' '),
    words.at(-1) ?? '',
    ...words.slice(0, -1).reverse(),
  ]
  for (const phrase of candidates) {
    const hit = phrase && lookup(phrase)
    if (hit) return hit
  }
  for (const word of [...words].reverse()) {
    const hit = lookupEnding(word)
    if (hit) return hit
  }
  return 'other'
}
