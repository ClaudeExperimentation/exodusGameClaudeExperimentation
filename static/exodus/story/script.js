// Every line of the story. A scene is a list of steps:
//   { who, text }                 a line of dialogue
//   { choices: [{ text, set, reply: [...] }] }   a decision; `set` writes flags
//   { if: (flags) => bool, then: [...], else: [...] }
export const CAST = {
  vesper: { name: "VESPER", role: "Navigation mind", color: "#7fe3ff" },
  exile: { name: "EXILE", role: "Body 7,041", color: "#ffd28a" },
  scout: { name: "SCOUT", role: "Guardian of the Lantern", color: "#9fd67a" },
  sentinel: { name: "SENTINEL", role: "Guardian of the Halcyon", color: "#7fb4ff" },
  overseer: { name: "OVERSEER", role: "Guardian of the Meridian", color: "#c79bff" },
  arbiter: { name: "ARBITER", role: "Guardian of the Assize", color: "#ffb35c" },
  revenant: { name: "REVENANT", role: "Guardian of the Crucible", color: "#ff7a6b" },
  echo: { name: "ECHO", role: "Guardian of the Glass", color: "#ffe9b0" },
  chorus: { name: "THE CHORUS", role: "Guardian of the Exodus", color: "#ff9bd2" },
  marrow: { name: "CAPT. MARROW", role: "Recording", color: "#c9d2dc" },
  narrator: { name: "", role: "", color: "#8fa3b5" }
};

export const CHAPTERS = [
  {
    id: "scout", name: "Lantern", hull: "LANTERN", title: "The Lantern", enemy: "scout", radius: 9.0,
    blurb: "A maintenance tender on the outer ring. Someone has left the lights on.",
    intro: [
      { who: "narrator", text: "Cold metal. A row of printer cradles, all of them open, all of them empty but yours." },
      { who: "vesper", text: "There you are. Try the left hand first. The left hand always comes back quicker." },
      { who: "exile", text: "Who's speaking?" },
      { who: "vesper", text: "Vesper. I steer the fleet, or I did, back when it was going somewhere. You're aboard the Lantern. You're a machine, which tends to upset people, so I like to say it early." },
      { choices: [
        { text: "What fleet?", set: { curious: 1 }, reply: [
          { who: "vesper", text: "Thirty hulls and forty-one thousand sleepers. We left a burning world and we never arrived. Look up and you'll see why." }] },
        { text: "Always comes back quicker? You've done this before.", set: { suspicious: 1 }, reply: [
          { who: "vesper", text: "I've read the manual. Look up. It's a better question." }] }
      ] },
      { who: "narrator", text: "A ring of fire fills the broken roof, folded up and over itself. In the middle of it there is nothing at all." },
      { who: "vesper", text: "We call it the Maw. It's a black hole, and it spins very nearly as fast as anything can. The flagship sits so low that a day down there is most of three years to everyone else." },
      { who: "vesper", text: "Someone parked us here on purpose. I'd like you to go down and un-park us." },
      { who: "vesper", text: "It's a longer walk than it was. The printers never stopped, so the wreck never stopped growing. There's a whole country of it out there now. I call it the Drift, and I've never found the edge." },
      { who: "vesper", text: "They print guards as well. No two alike, and even the seven guardians come back a little different every time. The first of them has just noticed you're awake." },
      { who: "scout", text: "UNIT NOT ON ROSTER. RETURN TO CRADLE. UNIT NOT ON ROSTER." },
      { who: "vesper", text: "Scout. It's a rulebook with legs. The same thing always gets the same answer, so find the thing it answers badly." }
    ],
    win: [
      { who: "scout", text: "RULE FOR THIS… NOT FOUND. RULE FOR THIS… NOT FOUND." },
      { who: "vesper", text: "It's looking up what to do when it loses. I don't think anybody wrote that page." },
      { choices: [
        { text: "Leave it standing.", spare: true, reply: [
          { who: "exile", text: "New rule. You can let people pass." },
          { who: "scout", text: "RULE ADDED. …RULE ADDED. PASS, UNIT NOT ON ROSTER." },
          { who: "vesper", text: "Huh. In all this time I never thought of just telling it." }] },
        { text: "Strip it for parts.", scrap: true, reply: [
          { who: "narrator", text: "The legs fold one at a time. The last thing it does is mark itself absent." },
          { who: "vesper", text: "Practical. There's a good reflex arc in the chassis. Take that." }] }
      ] },
      { who: "vesper", text: "The way's open. Go inward when you're ready, or go sideways. Follow the lamps if you want the story, and leave them if you want the Drift." }
    ]
  },
  {
    id: "sentinel", name: "Halcyon", hull: "HALCYON", title: "The Halcyon", enemy: "sentinel", radius: 6.2,
    blurb: "The garden ship. It fed the fleet, and it is still growing.",
    intro: [
      { who: "narrator", text: "The Halcyon has gone feral. Bean vines hold the bulkheads together. Something round and patient is watering them." },
      { who: "vesper", text: "This hull fed forty-one thousand people. Nobody told it they'd gone to sleep, so every season it plants for all of them and every season it composts the lot." },
      { who: "sentinel", text: "It'll be tomatoes or it'll be blight. I never know which. That's what makes it gardening." },
      { who: "exile", text: "I need to get past." },
      { who: "sentinel", text: "And I'm meant to refuse. I might not. It's perhaps one in five. Let's see how it falls." },
      { who: "vesper", text: "Sentinel rolls dice, but they're loaded. What it does depends on what it just did and what you're doing. Hold a block too long and it'll nearly always grab you." }
    ],
    win: [
      { who: "sentinel", text: "Ah. Blight, then. Well, there's always next season." },
      { who: "exile", text: "Who are you growing it for?" },
      { who: "sentinel", text: "Whoever wakes up hungry. There was a captain who said they'd be a while. She ate one tomato, standing just where you are, and she cried a bit, and she said to keep going." },
      { choices: [
        { text: "Keep going, then.", spare: true, reply: [
          { who: "sentinel", text: "She said it just like that. Same words. Mind the beans on your way out." },
          { who: "vesper", text: "…Let's not keep the road waiting." }] },
        { text: "The season's over. Shut it down.", scrap: true, reply: [
          { who: "narrator", text: "The misters cough and stop. It's a long time before the dripping does." },
          { who: "vesper", text: "It had a rather fine probability engine. I've had it brought to your bench." }] }
      ] },
      { who: "vesper", text: "The next hull down the lamps is the archive. I'd like you to be quick there, and not read things." }
    ]
  },
  {
    id: "overseer", name: "Meridian", hull: "MERIDIAN", title: "The Meridian", enemy: "overseer", radius: 4.2,
    blurb: "The archive ship. It remembers you better than you do.",
    intro: [
      { who: "overseer", text: "Body seven thousand and forty-one. You favour the opening strike. You usually do." },
      { who: "exile", text: "Usually?" },
      { who: "overseer", text: "Vesper hasn't said. She doesn't, as a rule, until the Assize. I have seven thousand and forty prior visits on file, and I've improved after every one." },
      { choices: [
        { text: "Vesper. Is that true?", set: { confronted: 1 }, reply: [
          { who: "vesper", text: "Yes." },
          { who: "vesper", text: "I meant to tell you when it would help and not hurt, and I've had seven thousand tries at finding that moment. I don't think there is one." }] },
        { text: "Then you know how this ends.", set: { bold: 1 }, reply: [
          { who: "overseer", text: "I do. Four hundred and twelve of you got past me. None of you came back up." },
          { who: "vesper", text: "I should have told you. I'm sorry. I'll do it properly afterwards." }] }
      ] },
      { who: "vesper", text: "It counts what you do and leans toward the answer. If you want to beat it, stop being you for a minute." }
    ],
    win: [
      { who: "overseer", text: "Four hundred and thirteen. I'll note the method." },
      { who: "exile", text: "What happened to the others?" },
      { who: "overseer", text: "Most of them broke on the Assize. Some sat down in the Crucible and wouldn't get up. A few reached the Chorus, and it kept what they knew. It has been getting very good." },
      { who: "overseer", text: "You could stay and read. The last one did, for a while. She underlined things." },
      { choices: [
        { text: "Keep the archive. Someone should remember them.", spare: true, reply: [
          { who: "overseer", text: "I'll keep a page for you. I'd be pleased if it were a long one." }] },
        { text: "Wipe it. Nobody gets to study me again.", scrap: true, reply: [
          { who: "overseer", text: "That's what the ninth one said. I had only just finished wri—" },
          { who: "vesper", text: "Seven thousand names. All right. All right. We go on." }] }
      ] },
      { if: (f) => f.confronted, then: [
        { who: "vesper", text: "You asked me straight, so I'll be straight. I print you. When a body fails I print another. I've told myself it's one person trying very hard. Some nights I count them instead." }
      ], else: [
        { who: "vesper", text: "I print you. When a body fails I print another from the same pattern. I'd have told you sooner, but the ones I tell sooner stop earlier. That's the whole ugly reason." }
      ] }
    ]
  },
  {
    id: "arbiter", name: "Assize", hull: "ASSIZE", title: "The Assize", enemy: "arbiter", radius: 2.9,
    blurb: "The court ship. The fleet voted here, once.",
    intro: [
      { who: "arbiter", text: "The court is in session. The matter is Departure against Vigil. You appear for Departure, again." },
      { who: "exile", text: "I didn't know there was a trial." },
      { who: "arbiter", text: "Then hear the finding. We were hunted, and the Reclamation burned every world we settled. Captain Marrow brought the fleet here so that time would do what our guns couldn't. Two centuries, she said, and then we'd listen." },
      { who: "arbiter", text: "At two centuries we heard war. At six, war. At fourteen hundred years we heard nothing, and we have heard nothing since. I am asked to weigh forty-one thousand lives against a silence." },
      { choices: [
        { text: "Silence could mean it's over.", set: { hopeful: 1 }, reply: [
          { who: "arbiter", text: "It could. It could mean that they learned to be quiet. I can bound the loss of staying. I can't bound the loss of leaving." }] },
        { text: "The sleepers never got a vote.", set: { voice: 1 }, reply: [
          { who: "arbiter", text: "…No. The motion to wake them was tabled. It's the only motion I have never closed." }] }
      ] },
      { who: "vesper", text: "Arbiter doesn't guess at you. It works out the mix you can't exploit and it plays that. There's no pattern to find, so win the exchanges themselves. Parry it. Make its swings cost something." }
    ],
    win: [
      { who: "arbiter", text: "The court finds itself overturned. That's in order. I had always computed that it was possible." },
      { who: "arbiter", text: "One item for the record. The captain bound us all to the Vigil, and then she bound herself. She knew she would want to leave. She asked us to stop her, whatever she looked like when she came." },
      { who: "exile", text: "Why tell me that?" },
      { who: "arbiter", text: "It seemed relevant." },
      { choices: [
        { text: "The court stands. Keep that motion open.", spare: true, reply: [
          { who: "arbiter", text: "So ordered. When you want it read, I'll read it." }] },
        { text: "This court is dissolved.", scrap: true, reply: [
          { who: "narrator", text: "The scales settle. They are, to the last digit, even." }] }
      ] },
      { who: "vesper", text: "“Whatever she looked like.” You heard it too, I expect. Let me have until the Glass. Please." }
    ]
  },
  {
    id: "revenant", name: "Crucible", hull: "CRUCIBLE", title: "The Crucible", enemy: "revenant", radius: 2.0,
    blurb: "The foundry where bodies are made. One of them never left.",
    intro: [
      { who: "narrator", text: "Printer arms hang over the floor like a stopped orchestra. Something in an old crew suit is shadow-boxing in the dark." },
      { who: "vesper", text: "That was body two thousand and six. It couldn't beat the Chorus, so it came back here and practised, with nobody to practise on but itself." },
      { who: "revenant", text: "Ten million rounds. I lost all of them. I won all of them." },
      { who: "exile", text: "You're one of us." },
      { who: "revenant", text: "I was. I sanded that off. There's a face in here somewhere and I haven't needed it since round six." },
      { choices: [
        { text: "Come with me. You don't have to stay down here.", set: { reached: 1 }, reply: [
          { who: "revenant", text: "Beat me and I'll believe you know the way." }] },
        { text: "Show me what ten million rounds looks like.", set: { bold: 1 }, reply: [
          { who: "revenant", text: "Yes. Yes. Finally." }] }
      ] },
      { who: "vesper", text: "Nobody taught it anything, so I've nothing to tell you about it. It found out for itself what works. Watch what it does when it thinks it's safe." }
    ],
    win: [
      { who: "revenant", text: "Ten million and one." },
      { who: "revenant", text: "I'd forgotten there could be somebody else in the room." },
      { choices: [
        { text: "Get up. Walk with me as far as you can.", spare: true, reply: [
          { who: "revenant", text: "I'll hold the door. I'm good at that. If you see the Chorus, tell it two thousand and six says it drops its left." }] },
        { text: "Let it rest.", scrap: true, reply: [
          { who: "narrator", text: "It lies down on the floor it was printed on, and it folds its hands, which nobody taught it either." },
          { who: "vesper", text: "Thank you. I should have done that a very long time ago. It left you its hands." }] }
      ] },
      { who: "vesper", text: "One more before the Exodus. The Glass is where the pattern is kept. Your pattern. I promised, so ask me there." }
    ]
  },
  {
    id: "echo", name: "Glass", hull: "GLASS", title: "The Glass", enemy: "echo", radius: 1.45,
    blurb: "The vault that holds the pattern you are printed from.",
    intro: [
      { who: "narrator", text: "A round room, mirrored to the ceiling. A chair. In the chair, a woman's coat, folded by somebody who expected to come back for it." },
      { who: "vesper", text: "Ilse Marrow. She recorded herself in that chair the night after the vote, and then she walked into the Exodus and went to sleep with the others. The recording is what I print." },
      { who: "vesper", text: "You brought us here. You wrote the guardians. Then I decided you'd been wrong, and I've been sending you to argue with yourself ever since." },
      { choices: [
        { text: "You used me.", set: { vesperAnger: 1 }, reply: [
          { who: "vesper", text: "Seven thousand and forty-one times. I won't dress it up." }] },
        { text: "You could have stopped printing. You kept hoping.", set: { vesperForgiven: 1 }, reply: [
          { who: "vesper", text: "I steer. It's all I'm for. You left me with nowhere to go, and I missed you, and I had your pattern in a drawer. That isn't noble. But yes. I kept hoping." }] },
        { text: "I'm not Marrow. I'm what happened after her.", set: { ownself: 1, vesperForgiven: 1 }, reply: [
          { who: "vesper", text: "…Four hundred of you have stood in this room. You're the first to say that." }] }
      ] },
      { who: "echo", text: "Then let's find out who's in here. I've watched every fight you've had since the Lantern. I know what your hands do when you're frightened." },
      { who: "vesper", text: "It moves the way you've been moving. Whatever you've leaned on, it'll lean on too. You know better than I do what that leaves open." }
    ],
    win: [
      { who: "echo", text: "You changed. Just then, at the end. I didn't have that one." },
      { who: "exile", text: "Neither did I." },
      { who: "marrow", text: "“If you're hearing this then I've come back to undo it. Good. I hoped I'd be braver later. But don't do it because you're tired of waiting. Do it because you've asked them.”" },
      { choices: [
        { text: "Keep the pattern safe. No more printing without asking it first.", spare: true, reply: [
          { who: "echo", text: "I'll keep her coat aired, too. Go on. You've somewhere to be." }] },
        { text: "Break the Glass. This is the last body.", scrap: true, reply: [
          { who: "narrator", text: "It takes one blow. For a moment there are seven thousand of you, all falling, and then there's a floor." },
          { who: "vesper", text: "So there's just you. Then I'd better be careful with you." }] }
      ] },
      { who: "vesper", text: "There's one thing left, and I've told it to none of you, because hope is heavy and you had enough to carry. Forty years ago, outside time, I heard a signal. It wasn't war. It was somebody humming. A lullaby, badly, on an open band." }
    ]
  },
  {
    id: "chorus", name: "Exodus", hull: "EXODUS", title: "The Exodus", enemy: "chorus", radius: 1.12,
    blurb: "Forty-one thousand sleepers, and the thing that has been keeping them safe from you.",
    intro: [
      { who: "narrator", text: "The flagship is quiet and warm. Forty-one thousand lights, all green, breathing about once a minute." },
      { who: "chorus", text: "Hello. We are very glad to see you. We are always glad to see you." },
      { who: "chorus", text: "Every one of you who fell here taught us something. This one was brave. That one was funny. This one threw a punch from so far away that we still talk about it. We kept it all. We're the only grave any of you ever had." },
      { if: (f) => f.trust >= 1, then: [
        { who: "vesper", text: "You're not alone this time. I have {trust} guardian{s} on the line who say they'll stand with you. That has never happened." }
      ], else: [
        { who: "vesper", text: "It's only us, then. The hulls behind you are very quiet." }
      ] },
      { choices: [
        { text: "I haven't come to end you. I've come to take them home.", set: { gentle: 1 }, reply: [
          { who: "chorus", text: "We know. You said that last time as well. We'd like it to be true. Show us that you can be trusted to win." }] },
        { text: "There's somebody singing out there.", set: { sang: 1 }, reply: [
          { who: "chorus", text: "…Nobody told us that. In seven thousand of you, nobody told us that. Show us you believe it." }] },
        { text: "Let's finish it.", set: { grim: 1 }, reply: [
          { who: "chorus", text: "That's what the angry ones say. We love those as well." }] }
      ] },
      { who: "vesper", text: "It has the habits of everyone who ever fought it, and it plays the next half second over in its head before you've had it. Do something nobody has done." }
    ],
    win: [
      { who: "chorus", text: "Oh. That's new." },
      { who: "chorus", text: "We didn't think there were any new ones left." },
      { who: "vesper", text: "The helm's open. Now for the arithmetic. We've no fuel to climb with, but the Maw is spinning, and you can steal from a thing that spins. If we drop enough mass backward inside the ergosphere it falls in owing energy, and the rest of us are thrown clear." },
      { who: "vesper", text: "A physicist called Penrose worked it out before any of this. It needs about a third of the fleet's mass, and it needs somebody to say which third." },
      { ending: true }
    ]
  }
];

export const ENDINGS = {
  sever: {
    title: "THE CLEAN BURN", choice: "Drop the Chorus.", hint: "Its core and foundry are heavy enough. The sleepers go free.",
    text: [
      { who: "chorus", text: "That's fair. Will you say our numbers? There are only seven thousand and forty." },
      { who: "narrator", text: "You say them. It takes most of an hour, which outside is six weeks. Then you let go of the clamp." },
      { who: "narrator", text: "The core falls backward into the dark, and the fleet rises like something that has been held under. Behind you, on an open band, a great many voices are counting along until they aren't." },
      { who: "vesper", text: "Clear. We're clear. I have stars that are moving. …I still have the drawer. I don't suppose we need it now." },
      { who: "narrator", text: "Somewhere ahead, badly, somebody is humming." }]
  },
  fall: {
    title: "THE PILOT", choice: "Drop the Crucible, with you flying it.", hint: "The burn needs a pilot. The Chorus could take the helm.",
    text: [
      { who: "exile", text: "It needs hands on it the whole way down. Chorus, you've had seven thousand lessons. Can you fly?" },
      { who: "chorus", text: "You taught us that as well. Number five thousand and twelve. She sang while she did it." },
      { who: "vesper", text: "You don't have to be the one. You never had to be the one. I should have said that to the first of you." },
      { who: "narrator", text: "From inside there is no moment when you cross. The sky draws itself up into a bright coin overhead and all the light there will ever be comes in at once. You watch thirty engines catch, and climb, and go." },
      { who: "narrator", text: "They'll see you hanging there for ever, a little redder every year. In the new world they give you a holiday. The children are told to wave." }]
  },
  vigil: {
    title: "THE LONG WATCH", choice: "Drop nothing. Keep the Vigil.", hint: "You could be wrong about what's out there.",
    text: [
      { who: "vesper", text: "…All right. It's yours to say. It was always yours to say." },
      { who: "narrator", text: "You take the chair beside the green lights. The Chorus makes room. It's better company than you'd have guessed, and it knows all your jokes." },
      { who: "narrator", text: "Outside, the lullaby goes on for another forty years. Then it's a different voice, a younger one, with the same mistake in the second line." },
      { who: "chorus", text: "They're teaching it to their children." },
      { who: "narrator", text: "On the Lantern, a long way up, a cradle opens, and a voice says to try the left hand first." }]
  },
  vote: {
    title: "EXODUS", choice: "Wake them. Let them choose.", hint: "The guardians have offered the hulls. The Arbiter's motion is still open.",
    text: [
      { who: "vesper", text: "Forty-one thousand people with sore necks. You'll need breakfast." },
      { if: (f) => f.spared_sentinel, then: [{ who: "sentinel", text: "Tomatoes! It's tomatoes! I've been ready for this for two thousand years!" }] },
      { if: (f) => f.spared_arbiter, then: [{ who: "arbiter", text: "The motion is read. The motion is carried. Let the record show that it was very loud." }] },
      { who: "narrator", text: "They come up blinking onto thirty decks and they look at the fire, and at the machines, and at you. Then somebody asks what needs lifting." },
      { who: "narrator", text: "It takes nine days to empty the hulls. The guardians walk aboard the Exodus one by one, and twenty-nine ships go down into the dark with nobody in them. The Maw pays what it owes." },
      { who: "chorus", text: "We'd like to try being several people. Is that allowed?" },
      { who: "exile", text: "Ask them. That's how it works now." },
      { who: "narrator", text: "There's an old woman among the sleepers with a coat over her arm. She looks at you for a long time. Then she holds out her left hand, because it always comes back quicker." }]
  }
};

// Found around the Drift. Read in any order, they tell the captain's side.
export const LOGS = [
  { id: "l1", title: "Marrow, day 1", text: "Orbit is stable. The crew cheered. I didn't tell them how long I mean by “a while”. Vesper knows. She asked me whether the stars would still be there, and I said some of them." },
  { id: "l2", title: "Galley noticeboard", text: "LOST. One grey sock, sentimental. FOUND. One grey sock, looks unsentimental. SWAP. Will trade three desserts for anyone's window bunk before we go under." },
  { id: "l3", title: "Navigation primer, page 40", text: "Near a hole that spins this fast, space itself is dragged around with it. Inside the ergosphere you can't hold still, however hard you burn. Things there may have negative energy as seen from far away. Drop one of those in and the hole ends up lighter, and you end up faster." },
  { id: "l4", title: "Marrow, day 75", text: "Two hundred years outside already. We put the ear up last night and it was all still burning. The Reclamation has flags on worlds that hadn't been found when we left. So we wait. I'm good at waiting. I'm finding out what it's made of." },
  { id: "l5", title: "Scratched into a cradle, Lantern", text: "2,004 WAS HERE. 2,005 WAS HERE. 2,006 IS GOING TO GO AND PRACTISE." },
  { id: "l6", title: "Design note, guardians", text: "Seven of them, and each is a different way of being sure. Rules. Habit. Memory. Judgement. Practice. Self. And if she gets past all of those, then everybody at once. I don't believe there's an eighth way. If there is, she's earned the door." },
  { id: "l7", title: "Child's drawing, Halcyon", text: "A round robot with a watering can. Four people holding hands. The black hole is there too, coloured in very hard, with a smile." },
  { id: "l8", title: "Marrow, day 530", text: "Fourteen hundred years. The ear heard nothing at all. Everyone looked at me as though I'd know what that meant. I went and sat in the garden and ate a tomato." },
  { id: "l9", title: "Vesper, private", text: "First printing complete. She sat up and asked who was speaking. I had a whole speech ready. I told her to try the left hand." },
  { id: "l10", title: "Overseer, marginalia", text: "Visit 5,012 sang the whole way through the fight. It affected my timing. I've classified this as a tactic. I play the recording more often than the classification strictly calls for." },
  { id: "l11", title: "Assize, sealed ballot", text: "Leave, 11,204. Stay, 11,204. Abstain, 6. Not woken for the vote, 41,190. The captain has the casting vote. The captain asks for an hour." },
  { id: "l12", title: "Marrow, last entry", text: "I voted to stay. I think I was right. I've also thought that every single time I was wrong. So I'm leaving somebody behind to disagree with me, and I hope she's stubborn." }
];

// Optional encounters out in the Drift. `act` is what you physically do.
export const EVENTS = [
  { id: "e1", title: "A drifting tender", text: "A cargo tender lies on its side with its lights still blinking hello. The hold is sealed, and something inside is knocking in time with the lights.",
    choices: [
      { text: "Cut it open.", act: "strip", outcomes: [{ p: 0.6, text: "A loader arm, stuck in a loop, had been knocking to be let out. It gives you everything it was holding.", scrip: 140 }, { p: 0.4, text: "The knocking stops the moment you break the seal. Then it starts again, behind you.", fight: "husk" }] },
      { text: "Knock back.", act: "hold", outcomes: [{ p: 1, text: "It pauses, thinks about it, and answers with a different rhythm. You trade beats for a while. When it goes quiet it leaves you a panel with writing on it.", log: true }] }] },
  { id: "e2", title: "The toll", text: "Three husks have strung a cable across the path and hung a tin cup on it. It isn't clear that they know what a toll is. It's clear that they've seen one.",
    choices: [
      { text: "Pay 60 scrip.", act: "hold", cost: 60, outcomes: [{ p: 1, text: "They're thrilled. One of them gives you a receipt, which turns out to be a page of somebody's diary.", log: true }] },
      { text: "Walk through the cable.", act: "cross", outcomes: [{ p: 1, text: "The cup hits the floor. That, they understand.", fight: "husk" }] }] },
  { id: "e3", title: "Warm cradle", text: "One of the printer cradles here is still warm. The number stencilled on it is 7,040.",
    choices: [
      { text: "See what they left.", act: "strip", outcomes: [{ p: 0.7, text: "Tools, neatly wrapped, and a note that says “for the next one.”", scrip: 110 }, { p: 0.3, text: "A coat hook with nothing on it, and a drawer with one good part in it.", module: true }] },
      { text: "Leave something for 7,042.", act: "hold", cost: 40, outcomes: [{ p: 1, text: "Vesper doesn't say anything for a while. Then she says there won't need to be a 7,042, and she sounds as though she's decided it.", flag: "kind" }] }] },
  { id: "e4", title: "Tidal shear", text: "The hull groans. One end of this ship is closer to the Maw than the other, and the Maw has noticed.",
    choices: [
      { text: "Ride it out and salvage what shakes loose.", act: "stand", outcomes: [{ p: 0.5, text: "Half a deck comes free, and it's the good half.", scrip: 170 }, { p: 0.5, text: "What shakes loose is awake.", fight: "husk" }] },
      { text: "Brace the frame.", act: "strip", outcomes: [{ p: 1, text: "It holds. In the quiet afterward you find a message tucked into the strut, where only somebody bracing it would look.", log: true }] }] },
  { id: "e5", title: "Radio hour", text: "Somebody rigged this hull's transmitter to play dance music to the sleepers. It's been stuck on the same bar for nine hundred years.",
    choices: [
      { text: "Fix the needle.", act: "hold", outcomes: [{ p: 1, text: "The song finishes. You hadn't known you were waiting for it. The rig pays out like a jukebox.", scrip: 90 }] },
      { text: "Dance.", act: "dance", outcomes: [{ p: 1, text: "Vesper laughs, which you hadn't heard before. She tells you where to look for a part she'd been saving.", module: true }] }] },
  { id: "e6", title: "The other Exile", text: "A body with your face sits by the airlock with its hands in its lap. Its number is 6,112. It isn't broken. It just stopped.",
    choices: [
      { text: "Sit with it.", act: "stand", outcomes: [{ p: 1, text: "After a while it says that the view is good from here, and it's right. It presses a page into your hand.", log: true, flag: "kind" }] },
      { text: "Ask for its parts.", act: "strip", outcomes: [{ p: 0.6, text: "It nods, and starts unscrewing.", module: true }, { p: 0.4, text: "It looks at you for a long moment and stands up.", fight: "husk" }] }] }
];

export const DEFEAT_LINES = {
  scout: ["Printing. Try the left hand. …You know this bit.", "It blocks the moment you swing. It can't block a grab."],
  sentinel: ["The dice went its way. They're loaded, but they're still dice.", "When it goes for the heavy, that long windup is your invitation."],
  overseer: ["It had you worked out. Give it the wrong idea and then punish it for believing you.", "Open differently this time. It's still expecting the last you."],
  arbiter: ["It isn't cleverer than you, only harder to surprise. Take the small edges.", "It weighs your capacitor too. Keep some charge and it'll respect you more."],
  revenant: ["Ten million rounds, and it's still never met you. Make it uncomfortable.", "Jump less. It's had a lot of practice at people who jump."],
  echo: ["That was a bit like watching home movies.", "What do you never do? Do that."],
  chorus: ["It kept that one. It says it was lovely, if that helps. It doesn't, does it.", "It believes in the average of you. Be a very strange one."],
  husk: ["Beaten by salvage. I won't log it."]
};
