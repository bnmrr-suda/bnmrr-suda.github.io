// Where each room hides its cards. Every room uses its own hiding places, so players who try several rooms
// cannot learn the spots. The 8 printed cards are the same in every room (Card 1 to Card 8); only where the host
// hides them changes. Card 8 always goes on the exit door.
// Each entry: [place (finishes "The card is ..."), host setup, step title, story clue pointing to it, first hint]
// Slots, in clue order: Card 1 (riddle A), Card 2 (first item), Card 3 (riddle B), Card 4 (second item),
// Card 5 (riddle C + tool), Card 6 (riddle D), Card 7 (the machine).
(() => {
  const L = {
    clockmaker: [
      ['inside a coat pocket', 'Hang a coat or jacket up and put card 1 in a pocket.', "Elias's coat", 'Check the pocket of my old coat.', 'Clockmakers keep notes in their coat.'],
      ['under a dinner bowl', 'Turn a bowl upside down on the table and slide card 2 under it.', 'Under the bowl', 'The key is under my soup bowl. I never wash up.', 'Look where someone eats.'],
      ['inside a glasses case', 'Put card 3 inside a glasses case (or any small case) on a shelf or table.', 'The glasses case', 'My spectacles case holds my manual.', 'Clockmakers need good eyes.'],
      ['taped to the ceiling', 'Tape card 4 to the ceiling, or high on a wall if you cannot reach.', 'Up high', 'I hung the brass ring up high, out of reach.', 'Look up!'],
      ['behind a painting', 'Tuck card 5 behind a picture frame, with a corner showing.', 'The portrait', 'Look behind my grandfather\'s portrait.', 'Pictures hang on walls.'],
      ['under a pair of shoes', 'Put a pair of shoes by the door with card 6 under them.', 'The work boots', 'My sums are under my work boots.', 'What do you wear on your feet?'],
      ['under a cushion', 'Slide card 7 under a sofa or chair cushion.', 'The music box', 'The music box plays under the soft cushion.', 'Something soft to sit on.'],
    ],
    tomb: [
      ['under a rug or mat', 'Slide card 1 under a rug, mat or towel on the floor.', 'The reed mat', 'Lift the reed mat where the queen prayed.', 'Look at the floor coverings.'],
      ['inside a shoe', 'Put card 2 inside one shoe.', "The queen's sandal", 'The ankh key hides in her golden sandal.', 'What goes on your feet?'],
      ['behind a curtain', 'Tuck card 3 behind a curtain or blind.', 'The veil', 'My papyrus lies behind the veil.', 'Something that covers a window.'],
      ['inside a mug or cup', 'Put card 4 in a clean, empty mug or cup.', 'The offering cup', 'The moon amulet rests in the offering cup.', 'Something you drink from.'],
      ['on a wall', 'Stick card 5 flat on a wall at child height.', 'The painted wall', 'Read the painted wall.', 'Look at the walls.'],
      ['under a plant pot', 'Put card 6 under a plant pot (or a vase).', 'The sacred plant', 'My sums lie under the papyrus plant.', 'Something green that grows.'],
      ['under a pillow', 'Put card 7 under a bed pillow or cushion.', 'The golden altar', 'The altar sleeps where the queen laid her head.', 'Where do you rest your head?'],
    ],
    deepsea: [
      ['under a towel', 'Fold a towel on the floor or a chair and put card 1 under it.', 'The wet towel', 'My orders are under the wet towel.', 'Divers dry off with one.'],
      ['inside a lunch box', 'Put card 2 inside a lunch box or food tub.', 'The lunch box', 'The keycard is in my lunch box.', 'Where do you keep a packed lunch?'],
      ['on a mirror', 'Stick card 3 to a mirror.', 'The porthole mirror', 'Check the shiny porthole mirror.', 'Where can you see yourself?'],
      ['under a phone', 'Lay a phone (or a TV remote) on a table with card 4 under it.', 'The radio handset', 'The power cell sits under the radio handset.', 'Something you call people with.'],
      ['inside a backpack', 'Put card 5 in the front pocket of a backpack.', 'The dive bag', 'Look in my dive bag.', 'Something you carry on your back.'],
      ['taped to the ceiling', 'Tape card 6 to the ceiling, or high on a wall.', 'The hatch above', 'The sums are on the hatch above your head.', 'Look up!'],
      ['behind a door', 'Stick card 7 on the back of an inside door.', 'The pump room', 'The pump hums behind the door.', 'Open and close something.'],
    ],
    library: [
      ['inside a book', 'Put card 1 between the pages of a big book.', 'The spellbook', 'Open the biggest spellbook.', 'Books have pages.'],
      ['under a hat', 'Put a hat on a table or chair with card 2 under it.', "The wizard's hat", 'The key is under my pointed hat.', 'What does a wizard wear?'],
      ['inside a glasses case', 'Put card 3 inside a glasses case.', 'The spectacles case', 'My scroll is in my spectacles case.', 'Wizards need to read small print.'],
      ['under a mug', 'Turn a mug upside down with card 4 under it.', 'The potion mug', 'The crystal is under my potion mug.', 'Something you drink from.'],
      ['behind a painting', 'Tuck card 5 behind a picture frame.', 'The moving portrait', 'Ask the portrait behind its frame.', 'Pictures hang on walls.'],
      ['inside a sock', 'Put card 6 inside a sock, laid out on a bed or chair.', 'The odd sock', 'My sums are in my odd sock.', 'Wizards lose these all the time.'],
      ['under the bed', 'Put card 7 just under the edge of a bed or sofa.', 'Under the bed', 'The orrery hides under my bed.', 'Where do monsters live?'],
    ],
    pirate: [
      ['inside a boot', 'Put card 1 inside a boot or shoe.', "The captain's boot", 'My orders are in my left boot.', 'What do you wear on your feet?'],
      ['behind a curtain', 'Tuck card 2 behind a curtain.', 'The sail', 'The key hangs behind the sail.', 'Something that blows in the wind.'],
      ['under a dinner bowl', 'Turn a bowl upside down with card 3 under it.', 'The grog bowl', 'Lift my grog bowl.', 'Look where someone eats.'],
      ['inside a coat pocket', 'Put card 4 in a coat or jacket pocket.', "The captain's coat", 'The compass is in my coat pocket.', 'Pirates wear long ones.'],
      ['taped to the ceiling', 'Tape card 5 to the ceiling, or high on a wall.', "The crow's nest", 'Look up to the crow\'s nest.', 'Look up!'],
      ['under a plant pot', 'Put card 6 under a plant pot.', 'The palm tree', 'My sums are under the palm tree.', 'Something green that grows.'],
      ['inside a box', 'Put card 7 inside a shoebox or any box with a lid.', 'The sea chest', 'The music box sits in my sea chest.', 'Something with a lid.'],
    ],
    space: [
      ['under a phone', 'Put card 1 under a phone or TV remote on a table.', 'The comms unit', 'Orders are under the comms unit.', 'Something you call people with.'],
      ['inside a glasses case', 'Put card 2 in a glasses case.', 'The visor case', 'My access card is in my visor case.', 'Astronauts protect their eyes.'],
      ['behind a door', 'Stick card 3 to the back of an inside door.', 'The airlock door', 'The manual is taped behind the airlock door.', 'Open and close something.'],
      ['inside a shoe', 'Put card 4 inside a trainer or shoe.', 'The moon boot', 'Spare power cell is in my moon boot.', 'What goes on your feet?'],
      ['on a mirror', 'Stick card 5 to a mirror.', 'The star chart', 'The galaxy chart is on the shiny mirror.', 'Where can you see yourself?'],
      ['under a cushion', 'Slide card 6 under a cushion.', 'The sleep pod', 'Fuel sums are under my sleep pod cushion.', 'Something soft.'],
      ['taped to the ceiling', 'Tape card 7 to the ceiling, or high on a wall.', 'The recycler vent', 'The air recycler is in the ceiling vent.', 'Look up!'],
    ],
    haunted: [
      ['under a pillow', 'Put card 1 under a pillow.', "Grandma's pillow", 'Look under my grandmother\'s pillow.', 'Where do you rest your head?'],
      ['inside a coat pocket', 'Put card 2 in a coat pocket.', "Archibald's coat", 'My key is in my old coat pocket.', 'Something you wear outside.'],
      ['inside a book', 'Put card 3 between the pages of a book.', 'The cobwebbed book', 'Find the book with the cobwebs.', 'Books have pages.'],
      ['behind a curtain', 'Tuck card 4 behind a curtain.', 'The curtain', 'My song blew behind the curtain.', 'Something that covers a window.'],
      ['behind a painting', 'Tuck card 5 behind a picture frame.', 'The creepy portrait', 'Ask my portrait.', 'Pictures hang on walls.'],
      ['under a dinner bowl', 'Turn a bowl upside down with card 6 under it.', "The butler's bowl", 'My butler left a sum under the soup bowl.', 'Look where someone eats.'],
      ['inside a shoe', 'Put card 7 inside a shoe or slipper.', 'The slipper', 'A creaky tune plays inside my slipper.', 'What goes on your feet?'],
    ],
    dino: [
      ['inside a backpack', 'Put card 1 in a backpack pocket.', "Sam's backpack", 'My notes are in my backpack.', 'Something you carry on your back.'],
      ['under a hat', 'Put a hat down with card 2 under it.', 'The sun hat', 'The crate key is under my sun hat.', 'Something you wear on your head.'],
      ['under a plant pot', 'Put card 3 under a plant pot.', 'The fern', 'The field guide is under the fern.', 'Something green that grows.'],
      ['inside a lunch box', 'Put card 4 in a lunch box.', 'The lunch box', 'The amber stone is in my lunch box.', 'Where do you keep a packed lunch?'],
      ['on a wall', 'Stick card 5 flat on a wall.', 'The T-Rex poster', 'Look closely at the wall.', 'Look at the walls.'],
      ['inside a glasses case', 'Put card 6 in a glasses case.', 'The magnifier case', 'My sums are in my glasses case.', 'Scientists need to see tiny things.'],
      ['under a rug or mat', 'Slide card 7 under a rug or mat.', 'The incubator', 'The incubator is warming under the rug.', 'Look at the floor coverings.'],
    ],
    arctic: [
      ['inside a coat pocket', 'Put card 1 in a coat pocket.', "The captain's parka", 'Read the plan in my parka pocket.', 'Something warm you wear outside.'],
      ['inside a sock', 'Put card 2 in a thick sock.', 'The wool sock', 'The ice key is in my wool sock.', 'Something warm for your feet.'],
      ['under a mug', 'Turn a mug upside down with card 3 under it.', 'The cocoa mug', 'The logbook is under my cocoa mug.', 'Something you drink from.'],
      ['taped to the ceiling', 'Tape card 4 to the ceiling, or high on a wall.', 'The roof hatch', 'The compass is up by the roof hatch.', 'Look up!'],
      ['on a mirror', 'Stick card 5 to a mirror.', 'The frosty mirror', 'Check the frosty mirror.', 'Where can you see yourself?'],
      ['under a pair of shoes', 'Put a pair of shoes or boots down with card 6 under them.', 'The snow boots', 'Supply sums are under my snow boots.', 'What goes on your feet?'],
      ['under a towel', 'Put card 7 under a folded towel or blanket.', 'The radio blanket', 'The radio is under the blanket.', 'Something to keep warm.'],
    ],
    detective: [
      ['inside a coat pocket', 'Put card 1 in a coat or jacket pocket.', "The inspector's coat", 'Next clue: my coat pocket.', 'Detectives wear long coats.'],
      ['under a phone', 'Put card 2 under a phone or remote.', 'The telephone', 'The filing key is under the telephone.', 'Something you call people with.'],
      ['inside a glasses case', 'Put card 3 in a glasses case.', 'The glasses case', 'The case files are in my glasses case.', 'Detectives need sharp eyes.'],
      ['under a hat', 'Put a hat down with card 4 under it.', "The thief's hat", 'Fingerprints were found under the thief\'s hat.', 'Something you wear on your head.'],
      ['behind a painting', 'Tuck card 5 behind a picture frame.', 'The wanted poster', 'Look behind the wanted poster.', 'Pictures hang on walls.'],
      ['under a dinner bowl', 'Turn a bowl upside down with card 6 under it.', 'The lunch bowl', 'Work out the sum under my lunch bowl.', 'Look where someone eats.'],
      ['behind a door', 'Stick card 7 on the back of an inside door.', 'The safe', 'The safe is behind the door.', 'Open and close something.'],
    ],
    candy: [
      ['under a dinner bowl', 'Turn a bowl upside down with card 1 under it.', 'The mixing bowl', 'Start under my mixing bowl.', 'Bakers mix in one.'],
      ['inside a mug', 'Put card 2 in a clean, empty mug.', 'The cocoa mug', 'My candy cane key is in my cocoa mug.', 'Something you drink from.'],
      ['inside a box', 'Put card 3 in a box with a lid.', 'The sweet tin', 'Read the recipe in my sweet tin.', 'Something with a lid.'],
      ['on a mirror', 'Stick card 4 to a mirror.', 'The shiny mirror', 'The golden wrapper is stuck to the shiny mirror.', 'Where can you see yourself?'],
      ['under a pillow', 'Put card 5 under a pillow.', 'The marshmallow pillow', 'Look under the marshmallow pillow.', 'Where do you rest your head?'],
      ['inside a shoe', 'Put card 6 inside a shoe.', 'The sticky shoe', 'Sweet sums are in my sticky shoe.', 'What goes on your feet?'],
      ['taped to the ceiling', 'Tape card 7 to the ceiling, or high on a wall.', 'The machine above', 'The Gobstopper Machine clanks up on the ceiling.', 'Look up!'],
    ],
  };
  const STEP = { SEAT: 2, LIGHT: 3, SHELF: 5, WINDOW: 6, PICTURE: 8, TABLE: 9, CORNER: 11 };
  const RIDDLE = { SEAT: 'A', SHELF: 'B', PICTURE: 'C' };
  const q = (t) => '<blockquote>' + t + '</blockquote>';
  const point = (html, clue) => /<blockquote>[\s\S]*<\/blockquote>/.test(html) ? html.replace(/<blockquote>[\s\S]*<\/blockquote>/, q(clue)) : html + q(clue);
  function apply(r) {
    const sp = r.spots, st = r.steps, plural = r.items.part.plural;
    for (const [slot, n] of Object.entries(STEP)) {
      const s = sp[slot], reveal = { LIGHT: ' to reveal the {x}', WINDOW: ' to reveal the {y}', CORNER: ' to reveal the {device}' }[slot] || '';
      st[n].title = s.title;
      st[n].objective = '"' + s.clue + '" Find the card and scan it' + reveal + '.';
      st[n].hints = [s.hint, "It's " + s.place + '.', 'Card ' + s.n + ' is ' + s.place + '. Scan it.'];
      if (RIDDLE[slot]) r.riddles[RIDDLE[slot]].title = s.title;
    }
    st[1].found = point(st[1].found, sp.SEAT.clue);
    st[2].solved = '<p>Solved! On the back of the card is a note:</p>' + q(sp.LIGHT.clue);
    st[4].found = point(st[4].found, sp.SHELF.clue);
    st[5].solved = '<p>Solved! Another note is tucked behind the card:</p>' + q(sp.WINDOW.clue);
    st[7].found = point(st[7].found, sp.PICTURE.clue);
    st[8].solved = '<p>There is a hidden message on this card, too faint to read. Something in your bag might help.</p>';
    st[8].found = '<p>With the {tool} you can read the hidden message:</p>' + q(sp.TABLE.clue);
    st[9].solved = '<p>Solved! A number glows on the card. Then three ' + plural + ' tumble out and scatter across the floor.</p>';
    st[10].found = '<p>All three ' + plural + ' are in your bag. Somewhere a strange noise starts up.</p>' + q(sp.CORNER.clue);
    st[12].hints[1] = st[12].hints[1].replace(/drawer/i, sp.TABLE.title.replace(/^The /, '').replace(/^./, (c) => c.toLowerCase()));
  }
  const SLOTS = ['SEAT', 'LIGHT', 'SHELF', 'WINDOW', 'PICTURE', 'TABLE', 'CORNER'];
  for (const r of (window.VER_ROOMS || [])) {
    const l = L[r.id]; if (!l) continue;
    r.spots = {};
    l.forEach(([place, setup, title, clue, hint], i) => { r.spots[SLOTS[i]] = { n: i + 1, place, setup, title, clue, hint }; });
    r.spots.DOOR = { n: 8, place: 'on the exit door', setup: 'Stick card 8 on the inside of the exit door, at child height.', title: r.steps[12].title };
    apply(r);
  }
})();
