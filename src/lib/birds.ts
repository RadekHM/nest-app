export const BIRDS = [
  'sparrow',
  'robin',
  'owl',
  'bluetit',
  'duck',
  'kingfisher',
  'crow',
  'swan',
  'penguin',
  'puffin',
  'flamingo',
  'chick',
  'lovebird',
  'hen',
  'peacock',
] as const
export type Bird = (typeof BIRDS)[number]

export const BIRD_NAMES: Record<Bird, string> = {
  sparrow: 'Sparrow',
  robin: 'Robin',
  owl: 'Owl',
  bluetit: 'Blue tit',
  duck: 'Duckling',
  kingfisher: 'Kingfisher',
  crow: 'Crow',
  swan: 'Swan',
  penguin: 'Penguin',
  puffin: 'Puffin',
  flamingo: 'Flamingo',
  chick: 'Chick',
  lovebird: 'Lovebird',
  hen: 'Hen',
  peacock: 'Peacock',
}

/** Each bird's own strong colour, for a player's side of a scoreboard. */
export const BIRD_COLOURS: Record<Bird, string> = {
  sparrow: '#b0703a',
  robin: '#d0563a',
  owl: '#7a5fb0',
  bluetit: '#3c7db5',
  duck: '#d99a22',
  kingfisher: '#2b8fa3',
}
