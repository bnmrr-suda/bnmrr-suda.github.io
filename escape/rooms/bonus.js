// Bonus AR items: optional treasures hidden around the room during the AR steps.
// Rewards: star = treasure point, time = 1 minute back on the clock, hint = one extra hint token.
// "from" = the clue number from which the item can turn up. Load after the room files.
(() => {
  const R = ['star', 'time', 'hint', 'star', 'time', 'hint'], FROM = [1, 1, 4, 4, 7, 10];
  const B = {
    clockmaker: [['silver cog', 'gear', 0xd8d8e0], ['tiny hourglass', 'bottle', 0xe8c98a], ['brass screwdriver', 'tube', 0xc79a3a], ['pocket watch chain', 'watch', 0xe0c060], ['cuckoo feather', 'scroll', 0x6a8a3a], ['oil can', 'bottle', 0x5a6a7a]],
    tomb: [['golden ring', 'coin', 0xe0b24a], ['sand timer', 'bottle', 0xe0c890], ['eye of Horus charm', 'gem', 0x2f6fd6], ['jade beetle', 'scarab', 0x2f9a6a], ['papyrus scrap', 'scroll', 0xe8d8a8], ['lapis gem', 'gem', 0x1f3a9b]],
    deepsea: [['pearl', 'orb', 0xf4f0ea], ['air canister', 'battery', 0xff7a59], ['glowing jellyfish', 'orb', 0xc080ff], ['sea star', 'gem', 0xff9a3a], ['diver\'s badge', 'coin', 0xd0d0d0], ['message in a bottle', 'bottle', 0x4aa88a]],
    library: [['silver quill', 'tube', 0xd8d8e0], ['magic hourglass', 'bottle', 0x3fbf8f], ['owl feather', 'scroll', 0xa08060], ['moonstone', 'orb', 0xdfe8ff], ['spell scroll', 'scroll', 0xf0e0b0], ['potion bottle', 'bottle', 0xb040c0]],
    pirate: [['gold doubloon', 'coin', 0xf2c94c], ['rum barrel tap', 'box', 0x8a5a2a], ['spyglass', 'tube', 0xb8862f], ['ruby', 'gem', 0xd63a3a], ['parrot feather', 'scroll', 0x2fb76a], ['ship in a bottle', 'bottle', 0x6ab0d0]],
    space: [['moon rock', 'stone', 0xa0a0a8], ['spare oxygen tank', 'battery', 0x38d6ff], ['astronaut ice cream', 'box', 0xf2d0e0], ['meteorite', 'stone', 0x5a4a4a], ['solar cell', 'card', 0x1f4a9b], ['mini satellite', 'gear', 0xc0c8d0]],
    haunted: [['silver candlestick', 'lamp', 0xd8d8e0], ['pocket watch', 'watch', 0xc0a060], ['crystal ball', 'orb', 0xb8a0ff], ['pumpkin', 'orb', 0xff8c1a], ['old photograph', 'card', 0xd8c8a8], ['potion vial', 'bottle', 0x40c080]],
    dino: [['ammonite', 'stone', 0xc8a878], ['dino claw', 'scarab', 0xe8dcc0], ['field compass', 'compass', 0xb0b0b0], ['raptor egg', 'orb', 0xc8d8b0], ['trilobite', 'scarab', 0x8a7a6a], ['volcano rock', 'stone', 0x7a2a1a]],
    arctic: [['polar bear tooth', 'stone', 0xf2f2e8], ['hot chocolate flask', 'bottle', 0x8a5a3a], ['snow goggles', 'lens', 0xff8c3a], ['ice crystal', 'gem', 0xdff4ff], ['flare', 'tube', 0xd63a3a], ['husky collar tag', 'coin', 0xc0c0c0]],
    detective: [['lost button', 'coin', 0x3a2a1a], ['pocket notebook', 'book', 0xd4373a], ['train ticket', 'card', 0xf0e0c0], ['secret note', 'scroll', 0xf3efe6], ['police whistle', 'tube', 0xc0c0c0], ['spare diamond', 'gem', 0x7fb8ff]],
    candy: [['gold-wrapped toffee', 'coin', 0xf2c94c], ['candy floss', 'orb', 0xffb0d8], ['gummy bear', 'gem', 0xff5f5f], ['mint humbug', 'orb', 0x7fe3c3], ['chocolate coin', 'coin', 0x6a3a1a], ['marshmallow', 'box', 0xfff3f8]],
  };
  for (const r of (window.VER_ROOMS || [])) {
    const list = B[r.id]; if (!list) continue;
    r.bonus = list.map(([name, model, color], i) => ({ name, model, color, reward: R[i], from: FROM[i] }));
  }
})();
