import { randomInt } from "node:crypto";

/**
 * Plain words that are easy to read out and type on a phone: no spaces, no
 * lookalikes, nothing unkind, nothing that sounds like another word in the list.
 */
export const PASSWORD_WORDS: readonly string[] = `
acorn almond amber anchor apple apricot arrow autumn avocado badge bagel balcony bamboo banana barbell
basket beach beacon berry bicycle birch biscuit blanket blossom bottle bracket branch bread breeze brick bridge
bronze bucket bundle butter button cabin cactus camera candle canoe canvas canyon carbon cardboard carpet carrot
castle cedar ceiling cello ceramic chalk charcoal cherry chestnut chimney cinnamon circle citrus clay cliff
clock cloud clover cobalt coconut comet compass copper coral corner cotton cradle crayon creek cricket crystal
cupboard curtain cushion cycle daisy desert diamond dolphin domino donkey dragon drawer dumbbell eagle earth
echo elbow elephant ember emerald engine evening falcon feather fender ferry fiddle field finch flannel
flamingo flour flute forest fossil fountain garden garlic ginger giraffe glacier glove granite grape gravel
guitar hammer hammock harbor harvest hazelnut hedgehog helmet heron hickory honey horizon igloo indigo island
ivory jacket jaguar jasmine jigsaw jungle juniper kayak kettle kettlebell kingdom kitchen kiwi koala ladder
lagoon lantern laurel lavender lemon leopard lettuce library lighthouse lily linen lobster locket lotus lunar
magnet mango maple marble marigold market meadow melon meteor mineral mirror mitten morning mosaic mountain
mustard napkin needle nectar notebook nutmeg oatmeal ocean olive onion orange orchard orchid otter oyster paddle
palace panda panther paper papaya parade parrot pasture peach peanut pebble pelican pencil penguin pepper
piano picnic pigeon pillow pineapple planet plaster plum pocket polar poppy postcard potato prairie puffin
pumpkin puzzle quartz quilt rabbit raccoon radio radish railway rainbow raisin ribbon river rocket rosemary
saddle saffron sailor salmon sandal sapphire saturn scarf school seagull sesame shadow shelter silver
snowflake sofa sparrow spinach spiral sponge squirrel stable starfish station stone summer sunflower sunset swallow
tablet tangerine teapot temple thimble thunder ticket tiger timber tomato topaz tractor treadmill trumpet
tulip tunnel turquoise turtle umbrella valley vanilla velvet violet violin volcano waffle wagon walnut
walrus water weasel whistle willow window winter wooden yellow yogurt zebra zipper
`
  .trim()
  .split(/\s+/);

/** Server only. "kettlebell-maple-427": two different words and three digits, for the first sign-in. */
export function readyPassword(): string {
  const first = randomInt(PASSWORD_WORDS.length);
  const second = (first + 1 + randomInt(PASSWORD_WORDS.length - 1)) % PASSWORD_WORDS.length;
  return `${PASSWORD_WORDS[first]}-${PASSWORD_WORDS[second]}-${randomInt(100, 1000)}`;
}
