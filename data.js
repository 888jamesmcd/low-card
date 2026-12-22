// data.js - fixed data and tunable numbers. There is no game logic in here.
// Change a number, save, and refresh the browser to rebalance the game.

const SETTINGS = {
  minPlayers: 7,
  maxPlayers: 12,
  defaultPlayers: 8,

  // The game stops voting and goes to the door when this many are left.
  finalists: 2,

  // Door target = lowest card + highest card + this bonus. At 0, even the
  // lowest card can win, but only next to the highest one.
  doorTargetBonus: 0,

  // On this day, everyone must show their card to one person.
  revealDay: 3,
  pairsShown: 6,       // how many pairs the evening lists before "Show more"

  // How long each vote is shown for while they're read out, in milliseconds,
  // and how long the pause is before the one that decides it.
  voteReadingTime: 2300,
  lastVotePause: 4200
};

// The cards used for each number of players, from lowest to highest.
// There must be exactly one card per player: 8 players -> 1 to 8 is 8 cards.
const DECKS = {
  7:  { lowest: 1, highest: 7 },
  8:  { lowest: 1, highest: 8 },
  9:  { lowest: 1, highest: 9 },
  10: { lowest: 1, highest: 10 },
  11: { lowest: 1, highest: 11 },
  12: { lowest: 1, highest: 12 }
};

// Low cards are the lowest third of the deck.
const LOW_CARDS = {
  dealChance: 0.6,       // the chance that you're dealt one
  nervesPerNight: 0.5,   // how much weaker it makes someone look, for each night after the first
  maxNerves: 1.5,        // it never goes above this
  knownPoints: 1,        // how much more an AI goes after a low card it has seen, or believes
  refusedPoints: 1       // and how much more it goes after someone who wouldn't say
};

// First names for the AI players. Shuffled each game.
// There must be at least maxPlayers - 1 names here.
const NAMES = [
  "Ruth", "Mark", "Sam", "Edith", "Tom", "Clara", "Victor", "Nora",
  "Hugo", "Iris", "Frank", "Mabel", "Silas", "Wren", "Otis", "Agnes"
];

// Relationship scores: how one player feels about another.
const RELATIONSHIP = {
  min: -5,
  max: 5,
  startMin: -2,        // each pair starts with a random score in this range
  startMax: 2,
  allyLevel: 3,        // two players are allied when BOTH scores are this high

  // How much each event changes a score.
  votedForMe: -4,      // you feel this toward anyone who voted for you
  votedTogether: 1,    // both ways, between players who voted for the same person
  goodTalk: 1,         // both ways
  clash: -1,           // both ways
  suspicion: -1,       // toward the person a believed rumour is about
  keptPromise: 2,      // toward someone who promised you their vote and kept to it
  brokenPromise: -3,   // toward someone who promised, then voted against you
  doublePromise: -3,   // toward someone caught promising their vote to two people
  believedHighCard: 2, // toward someone who tells me they have a high card, if I believe it
  caughtLying: -4,     // toward someone you personally catch in a lie about their card
  exposedByFlip: -3,   // toward someone who told me a lie that a flip has now exposed
  liedInDeal: -2,      // on top of that, if you lied when they wanted your card before helping you
  refusedCard: -1,     // toward someone who won't say what card they have
  sharedAbility: 1,    // toward you, for telling someone your ability, if they believe it
  gaveAbility: 3,      // toward you, for giving someone your ability
  savedMe: 4,          // toward someone who played their Shield on you
  fakedReaction: -1,   // toward someone whose real card I see, if their reaction was an act
  showedCard: 2,       // toward someone who showed you their real card
  revealedTo: 2,       // toward the person you chose in the day 3 reveal
  changedStory: -2,    // toward someone who told you one card, and now says another
  gaveWhatTheyWanted: 1, // toward you, if you give someone what they asked you for
  dodgedQuestion: -1,  // toward you, if you walk away without giving it
  keptPact: 1,         // toward someone who agreed to vote with you, and did
  brokenPact: -2,      // toward someone who agreed to vote with you, and didn't
  usefulInfo: 1,       // toward you, for telling someone something new (once per conversation)
  badInfo: -1,         // toward you, for telling someone a card they know is wrong
  wordGotBack: -1,     // toward you, from someone whose friend heard you speak against them
  lookedScared: -1,    // toward you, if you admit you're in trouble to someone who dislikes you
  talkedToRival: -1    // toward someone who spent all their talks with your rival
};

// Numbers used when an AI scores who to vote for.
const VOTING = {
  maxWeakness: 5,      // weakness runs from 0 (best card) to this (worst card)
  threatPoints: 2,     // added when the target looks like a threat
  allyPoints: 2,       // added when the target is the rival of one of my allies
  alliancePoints: 5,   // added when the voter's alliance has chosen the target
  memberPoints: -4,    // added when the target is in the voter's own alliance
  thinkingPoints: 3,   // added when you suggested the target, and they said they'd think about it
  defendedPoints: -8,  // added when they told you to leave the target alone
  pactPoints: 5        // added when you talked them into voting for the target
};

// Each AI gets one of these at random. The three weights multiply the parts
// of its vote score:  weakness + dislike + threat (+ points for helping allies).
//   unknownWeakness: extra multiplier on weakness when it is only guessing the card
//   sparesFriends:   true = never votes for anyone at allyLevel or above
//   honesty:         0 to 1, how often it tells the truth about a low card (see LIES)
//   claimTrust:      added to how much it believes claims (see CLAIMS below)
//   smartLiar:       true = never lies with a number someone else has claimed
//   talk:            multiplies the chance of some talk outcomes (see TALKS below)
const PERSONALITIES = {
  "Grudge-holder": { weakness: 2, dislike: 2, threat: 1, unknownWeakness: 1, sparesFriends: false, honesty: 0.6,
    claimTrust: 0, smartLiar: false, talk: { clash: 1.5 } },
  "Strategist":    { weakness: 2, dislike: 1, threat: 2, unknownWeakness: 1, sparesFriends: false, honesty: 0.3,
    claimTrust: 0, smartLiar: true, talk: { gossip: 1.5 } },
  "Loyal":         { weakness: 2, dislike: 1, threat: 1, unknownWeakness: 1, sparesFriends: true,  honesty: 0.8,
    claimTrust: 0, smartLiar: false, talk: { promise: 1.5 } },
  "Paranoid":      { weakness: 2, dislike: 1, threat: 1, unknownWeakness: 2, sparesFriends: false, honesty: 0.4,
    claimTrust: -0.1, smartLiar: false, talk: { clash: 1.5, gossip: 1.5 } },
  "Optimist":      { weakness: 2, dislike: 1, threat: 1, unknownWeakness: 1, sparesFriends: false, honesty: 0.8,
    claimTrust: 0.2, smartLiar: false, talk: { good: 1.5 } },
  "Suspicious":    { weakness: 2, dislike: 1, threat: 1, unknownWeakness: 1, sparesFriends: false, honesty: 0.4,
    claimTrust: -0.2, smartLiar: true, talk: { clash: 1.5, claim: 0.5 } },
  "Protective":    { weakness: 2, dislike: 1, threat: 1, unknownWeakness: 1, sparesFriends: false, honesty: 0.7,
    claimTrust: 0, smartLiar: false, talk: { promise: 1.5 } }
};

// How people react when they first see their card.
//   label, verb:  the button text, and how it reads in a sentence
//   hint:         shown to you on the button
//   everyone:     how much everybody's feeling toward them changes
//   feelings:     the same, but only for certain personalities
//   weakness:     points added to their vote score while the first impression
//                 lasts, for anyone who hasn't heard a claim or seen their card
//   threat:       extra threat points, but only for certain personalities
//   looks:        the kind of card it suggests: "high", "low" or null for neither
//   randomFeelings: changes that each hit one random player
const REACTIONS = {
  smile: {
    label: "Smile", verb: "smiled",
    hint: "Looks strong. Optimists like it, suspicious people don't.",
    everyone: 0, feelings: { "Optimist": 1, "Suspicious": -1 },
    weakness: -2, threat: {}, looks: "high", randomFeelings: []
  },
  eyeRoll: {
    label: "Eye roll", verb: "rolled their eyes",
    hint: "Everyone feels for you, but you look very weak.",
    everyone: 1, feelings: {},
    weakness: 2, threat: {}, looks: "low", randomFeelings: []
  },
  pokerFace: {
    label: "Poker face", verb: "kept a poker face",
    hint: "Gives nothing away. Strategists see a threat.",
    everyone: 0, feelings: {},
    weakness: 0, threat: { "Strategist": 1 }, looks: null, randomFeelings: []
  },
  nervous: {
    label: "Nervous glance", verb: "glanced around nervously",
    hint: "Looks a little weak. Protective people warm to you, paranoid ones don't.",
    everyone: 0, feelings: { "Protective": 1, "Paranoid": -1 },
    weakness: 1, threat: {}, looks: "low", randomFeelings: []
  },
  laugh: {
    label: "Laugh", verb: "laughed",
    hint: "Makes one friend and one enemy, at random.",
    everyone: 0, feelings: {},
    weakness: 0, threat: {}, looks: null, randomFeelings: [2, -1]
  }
};

// How many nights the first impression affects votes.
const FIRST_IMPRESSION_NIGHTS = 2;

// How AIs choose a reaction. First it may just laugh. Otherwise it is truthful
// or a bluff, depending on its honesty. One is picked at random from the list.
const AI_REACTIONS = {
  laughChance: 0.1,
  truthful: { high: ["smile"], middle: ["pokerFace"], low: ["eyeRoll", "nervous"] },
  bluff: {
    high: ["eyeRoll", "nervous", "pokerFace"],
    middle: ["smile", "nervous"],
    low: ["smile", "smile", "pokerFace"]
  }
};

// People who looked strong get more attention from AIs at the start.
const EARLY_OFFERS = {
  days: 2,             // how many days it lasts
  talkWeight: 2,       // multiplies the chance of AIs picking them for a talk
  promiseWeight: 2     // multiplies the chance of that talk being a promise
};

// Every player is dealt one ability.
//   rarity:      "common", "uncommon" or "rare"
//   timing:      "night" = used before the vote, "show" = used when showing your
//                card, "passive" = works by itself
//   needsTarget: true if you pick someone to use it on
//   Every ability works once per game.
//   claimable:   true if people may say they have it, truthfully or not
//   modes:       which kinds of game it's dealt in
//   needsTurning: true if it's only dealt when the possessed can turn people
const ABILITIES = {
  peek: { label: "Peek", modes: ["normal"], rarity: "common", timing: "night", needsTarget: true,
    description: "Once: see one player's card." },
  swap: { label: "Swap", modes: ["normal"], rarity: "common", timing: "night", needsTarget: true,
    lowCardTip: "Your card is low. This can get you a better one.",
    description: "Once: secretly trade cards with someone. In the morning, they'll know it was you." },
  shield: { label: "Shield", modes: ["normal", "possessed"], rarity: "common", timing: "vote", claimable: true,
    description: "Once: play it after everyone has voted, to keep yourself or someone else safe for the night." },
  doubleVote: { label: "Double vote", modes: ["normal", "possessed"], rarity: "common", timing: "night",
    description: "Once: your vote counts twice tonight." },
  eavesdrop: { label: "Eavesdrop", modes: ["normal"], rarity: "common", timing: "night", needsTarget: true,
    description: "Once: see every promise one player has made." },
  forgedCard: { label: "Forged card", modes: ["normal"], rarity: "uncommon", timing: "show",
    description: "Once, when you show your card, show any number you like." },
  spareKey: { label: "Spare key", modes: ["normal"], rarity: "uncommon", timing: "passive",
    description: "Adds to your total at the door." },
  expose: { label: "Expose", modes: ["normal"], rarity: "uncommon", timing: "night", needsTarget: true,
    description: "Once: flip one player's card for everyone to see. They stay in the game." },
  silence: { label: "Silence", modes: ["normal", "possessed"], rarity: "uncommon", timing: "night", needsTarget: true,
    description: "Once: one player can't vote tonight." },
  reshuffle: { label: "Reshuffle", modes: ["normal"], rarity: "rare", timing: "night",
    lowCardTip: "Your card is low. A new deal could get you a better one.",
    description: "Once: collect everyone's cards and deal them again." },
  mirror: { label: "Mirror", modes: ["normal"], rarity: "rare", timing: "passive", claimable: true,
    description: "The first ability used on you hits its user instead." },

  // Only in Possessed mode. forGood: never dealt to the possessed.
  lantern: { label: "Lantern", modes: ["possessed"], rarity: "uncommon", timing: "night", needsTarget: true,
    claimable: true, forGood: true,
    description: "Once: hold it up to someone's card. You'll see if their number is red." },
  oldFile: { label: "Old file", modes: ["possessed"], rarity: "common", timing: "night", needsTarget: true,
    forGood: true,
    description: "Once: read one person's file. It lists two numbers, and one of them is really theirs." },
  salt: { label: "Salt", modes: ["possessed"], rarity: "common", timing: "night", needsTarget: true,
    canPickSelf: true, claimable: true, forGood: true, needsTurning: true,
    description: "Once: keep yourself or someone else safe from the next possession." },
  exorcism: { label: "Exorcism", modes: ["possessed"], rarity: "rare", timing: "night", needsTarget: true,
    forGood: true, needsTurning: true,
    description: "Once: bring back someone who was turned. It does nothing to the two who started out possessed." },
  pinnedNote: { label: "Pinned note", modes: ["possessed"], rarity: "common", timing: "night", needsTarget: true,
    description: "Once: pin up a note that says someone is possessed. It doesn't have to be true, and nobody knows who wrote it." },
  lastWord: { label: "Last word", modes: ["possessed"], rarity: "uncommon", timing: "passive",
    description: "If you're voted out, everyone finds out whether the person you voted for is possessed." }
};

// How many of each rarity are dealt. Everyone else gets a common one.
const RARITY = {
  uncommonMin: 1,
  uncommonMax: 2,
  rareChance: 0.2      // chance that a game has one rare ability
};

// When you can play each kind of ability (its timing above).
const ABILITY_TIMING = {
  night: "You can play it any evening, just before the vote.",
  vote: "You'll be asked each night, once everyone has voted.",
  show: "To play it, talk to someone and choose Reveal a card.",
  passive: "It works by itself. You don't need to do anything."
};

// Numbers used by abilities and by the AIs when they decide to use one.
const ABILITY_NUMBERS = {
  spareKeyBonus: 4,    // added to the total at the door
  doubleVoteWeight: 2,
  shieldSense: 0.75,   // chance an AI plays its Shield on a night it would be voted out
  shieldPanic: 0.1,    // chance it wastes it on a night with some votes, but not enough
  shieldFriend: 0.5,   // chance it plays it on a friend who would be voted out, if it's safe itself
  shieldFriendFrom: 4, // who counts as a friend: anyone it likes this much
  shieldAllyFrom: 2,   //   or someone in its alliance that it likes this much
  shieldFear: 2,       // taken off the vote score of someone believed to have Shield
  hostileFrom: -3      // AIs use hostile abilities on a rival at this score or below
};

// Shown when you are voted out, to explain each vote against you.
const VOTE_REASONS = {
  weakness: "thought your card was weak",
  dislike: "didn't like you",
  threat: "saw your alliances as a threat",
  allies: "were helping an ally who wanted you gone",
  pact: "had agreed to do it",
  asked: "had been thinking about it since someone suggested it",
  alliance: "voted with their alliance",
  suspicion: "thought you were possessed",
  none: "had no strong reason"
};

// The daily talks. A "mood" is how well two people get on:
// liked = score of 1 or more, disliked = -1 or less, neutral = 0 or near it.
const TALKS = {
  perDay: 3,           // talks each player starts per day
  likedFrom: 1,
  dislikedFrom: -1,

  // How likely an AI is to pick someone, by how it feels about them.
  targetWeights: { liked: 6, neutral: 3, disliked: 1 },
  allianceWeight: 2,   // multiplies that for people in the same alliance

  // How likely each outcome is. Bigger number = more likely.
  outcomeWeights: {
    liked:    { good: 2, claim: 3, promise: 2,   gossip: 4, clash: 2, abilityClaim: 0.5 },
    neutral:  { good: 2, claim: 2, promise: 1,   gossip: 3, clash: 2, abilityClaim: 0.5 },
    disliked: { good: 1, claim: 1, promise: 0.3, gossip: 2, clash: 5, abilityClaim: 1 }
  },

  // How likely small talk from you is to go well, by how they feel about you.
  chatChance: { liked: 0.7, neutral: 0.5, disliked: 0.25 },
  gossipFrom: 1,       // they share gossip with you at this score or above
  // How likely they are to refuse when you ask what card they have.
  refuseCardChance: { liked: 0, neutral: 0.2, disliked: 0.5 },
  showCardFrom: 2,     // they show you their card at this score or above
  distrustFrom: -3,    // at this score or below they say your card won't save you

  tipChance: 0.5       // chance each day that one of your allies gives you a tip
};

// When AIs lie about their card. Only people with a card in the lower half do:
// a good card is worth telling the truth about.
const LIES = {
  minGain: 3,          // a lie must be at least this much better than the real card
  modesty: 0.6,        // each number higher than that is this much less likely
  claimedWeight: 0.2,  // how likely they are to copy a number someone else claimed
  allyHonesty: 0.9     // how often they tell their own alliance the truth
};

// How much an AI believes a card claim, from 0 (not at all) to 1 (completely):
//   baseTrust + (perPoint x how it feels about the claimer) + its claimTrust
const CLAIMS = {
  baseTrust: 0.5,
  perPoint: 0.1,
  caughtByGossip: false, // true = a lie can also be caught when it's passed on as gossip
  believedFrom: 0.3,   // an AI believes a claim if it trusts it this much or more
  contested: 0.5       // multiplies trust if the claim clashes with another one
};

// ---------------------------------------------------------------
// DIALOGUE
// ---------------------------------------------------------------
// What people say to you. The gaps are filled in by the game:
//   {name} = the speaker, {you} = your name, {card} = a card number,
//   {ability} = an ability, {other} and {third} = other players
//
// A line either starts with a quote mark (the speaker's name is added in
// front), or describes what they do and has {name} in it. Add as many as you like.
const LINES = {
  // When you open a conversation, by how they feel about you.
  greetingLiked: [
    "\"There you are. Sit down.\"",
    "{name} makes room for you on the bench.",
    "\"I was hoping you'd come over.\"",
    "{name} looks up, and looks relieved.",
    "\"Good. Someone I can actually talk to.\""
  ],
  greetingNeutral: [
    "{name} nods at you.",
    "\"Oh. It's you.\"",
    "\"What do you need?\"",
    "{name} waits for you to speak first.",
    "\"Make it quick. People are watching.\"",
    "{name} glances at the door, then at you."
  ],
  greetingDisliked: [
    "{name} doesn't look up.",
    "\"This had better be good.\"",
    "\"You've got some nerve.\"",
    "{name} folds both arms and waits.",
    "\"Say it and go.\""
  ],

  // When they come to you.
  good: [
    "{name} sits with you a while. It helps.",
    "\"You're all right, you know.\"",
    "{name} shares half a stale biscuit with you.",
    "\"If we get out of here, I'm buying the first round.\"",
    "{name} tells you about life before this place.",
    "\"It's easier when there's someone to talk to.\""
  ],
  clash: [
    "\"Keep your distance.\"",
    "{name} snaps at you and walks off.",
    "\"I've seen how you look at people. I don't like it.\"",
    "\"Don't pretend we're friends.\"",
    "{name} knocks into you and doesn't apologise.",
    "\"You're wasting my time.\""
  ],
  claim: [
    "\"I've got the {card}. Honestly.\"",
    "\"It's the {card}. Please don't spread it.\"",
    "\"You should know I'm holding the {card}.\"",
    "{name} leans in close. \"My card's the {card}.\"",
    "\"I drew the {card}. Make of that what you like.\"",
    "\"Between us, I have the {card}.\""
  ],
  abilityClaim: [
    "\"I've got the {ability}. Don't bother with me.\"",
    "\"Word of advice: I'm holding the {ability}.\"",
    "\"Come after me and you'll meet the {ability}.\"",
    "{name} lowers their voice. \"They dealt me the {ability}.\"",
    "\"I have the {ability}, so spend your vote elsewhere.\""
  ],
  promise: [
    "\"You've got my vote. Just don't make me regret it.\"",
    "\"I won't vote against you tonight. My word on it.\"",
    "\"You're safe from me tonight.\"",
    "{name} shakes your hand. \"Not you. Not tonight.\"",
    "\"Whatever happens later, I won't be writing your name down.\""
  ],
  gossipClaim: [
    "\"{other} says they've got the {card}.\"",
    "\"Word is {other} is holding the {card}.\"",
    "\"I heard {other} has the {card}. I can't swear to it.\"",
    "\"{other}'s been telling people it's the {card}.\"",
    "{name} nods toward {other}. \"The {card}, supposedly.\""
  ],
  gossipPromise: [
    "\"{other} promised {third} their vote.\"",
    "\"You didn't hear it here, but {other} made a deal with {third}.\"",
    "\"{other} swore to leave {third} alone tonight.\"",
    "\"Ask {other} who they promised. They told {third} they were safe.\"",
    "{name} whispers it. \"{other} gave {third} their word.\""
  ],
  gossipSuspicion: [
    "\"Don't trust {other}.\"",
    "\"Something's off about {other}.\"",
    "\"{other}'s been asking about you.\"",
    "\"Watch {other} when the votes are read out.\"",
    "{name} looks across at {other}. \"That one. Be careful.\""
  ],
  show: [
    "{name} tilts the card toward you. It's the {card}.",
    "{name} checks over one shoulder, then shows you the {card}.",
    "{name} presses the card into your palm for a second. The {card}.",
    "\"Look. Quickly.\" It's the {card}.",
    "{name} turns the card over on the table. The {card}."
  ],

  // Tips from an ally in the evening.
  tipTalked: [
    "\"{other} and {third} talked a lot today.\"",
    "\"Did you notice {other} and {third}? Thick as thieves.\"",
    "\"{other} kept going back to {third} today.\"",
    "\"If I were you, I'd wonder what {other} and {third} are planning.\"",
    "{name} murmurs to you. \"{other} and {third}. All day.\""
  ],
  tipDistrust: [
    "\"Watch out for {other}.\"",
    "\"I'd keep away from {other} if I were you.\"",
    "\"I'm telling you as a friend: not {other}.\"",
    "\"If it comes down to it, {other} goes before you do.\"",
    "{name} catches your sleeve. \"Be careful around {other}.\""
  ],

  // What they want from you today.
  wantCard: [
    "\"Before anything else. What card are you holding?\"",
    "\"Everyone's whispering about your card. I'd rather hear it from you.\"",
    "{name} looks at your hands. \"What number is it?\"",
    "\"Tell me your card. Then I'll know if I can sleep tonight.\"",
    "\"I need to know what you've got. I won't ask twice.\""
  ],
  wantPromise: [
    "\"Promise me you won't vote for me tonight.\"",
    "\"I heard my name earlier. Tell me it won't be you.\"",
    "{name} grips your arm. \"Not me tonight. Give me your word.\"",
    "\"I can't go into the dark. Promise you won't write my name.\"",
    "\"I need one person I can count on tonight. Is that you?\""
  ],
  wantVote: [
    "\"{other} has to go tonight. Are you with me?\"",
    "\"I'm voting for {other}. I need you to do the same.\"",
    "{name} lowers their voice. \"{other}. Tonight. Say yes.\"",
    "\"If {other} is still here tomorrow, it'll be one of us. Vote with me.\"",
    "\"Help me get rid of {other}. I won't forget it.\""
  ],
  wantAlliance: [
    "\"I'm putting a group together. People I can rely on. Are you in?\"",
    "\"You shouldn't be alone in here. Join us.\"",
    "{name} checks who's listening. \"We could use you. Say yes.\"",
    "\"Numbers win this. Stand with me.\"",
    "\"I'd rather have you beside me than across the table. Deal?\""
  ],
  dodged: [
    "{name} watches you go. You never answered the question.",
    "\"So that's a no, then.\"",
    "\"You didn't answer me. I noticed.\"",
    "{name} says nothing, and keeps looking at you.",
    "\"Funny how you walked around that one.\""
  ],

  // What someone says as they're taken.
  lastWords: [
    "\"Wait. Wait, I can hear it.\"",
    "\"You'll all get your turn.\"",
    "{name} holds the card up to the light and laughs.",
    "\"Don't let it use my voice.\"",
    "\"Is it quick? Does anyone know if it's quick?\"",
    "{name} looks at each of you in turn, as if learning your faces."
  ],
  lastWordsBetrayed: [
    "\"{other}. You promised me.\"",
    "{name} turns to {other}. \"You looked me in the eye.\"",
    "\"I'll be at your door tonight, {other}.\"",
    "\"You gave me your word, {other}. I hope it was worth it.\"",
    "{name} just says the name. \"{other}.\""
  ],

  // Replies to something you said or asked.
  replyChangedStory: [
    "\"The {card}? That isn't what you told me before.\"",
    "{name} tilts their head. \"Last time it was a different number.\"",
    "\"Now it's the {card}. Which one's the lie?\"",
    "\"You should write your stories down. They keep changing.\"",
    "{name} goes quiet. \"You told me something else.\""
  ],
  replyPlan: [
    "\"I'm leaning toward {other}.\"",
    "\"{other}. Unless you give me a better name.\"",
    "{name} nods at {other}. \"That one.\"",
    "\"I've been thinking {other}. Keep that to yourself.\"",
    "\"Probably {other}. I don't feel good about it.\""
  ],
  // When you ask about their ability. A bluff uses the abilityClaim lines.
  replyAbility: [
    "\"The {ability}. If anyone asks, I told you nothing.\"",
    "\"The {ability}. Now you know more about me than anyone in here.\"",
    "\"The {ability}. You're the only one I've told.\"",
    "{name} checks who's listening. \"The {ability}. Keep it quiet.\"",
    "\"They gave me the {ability}. I still don't know if that's lucky.\""
  ],
  replyAbilityUsed: [
    "\"The {ability}. Spent. I should have waited.\"",
    "\"It was the {ability}. I only got the one go.\"",
    "{name} holds up empty hands. \"I used it. It was the {ability}.\"",
    "\"I had the {ability}. It's gone now.\"",
    "\"The {ability}. But I've used it, so it won't help either of us.\""
  ],
  replyWontSayAbility: [
    "\"You first. No? Then no.\"",
    "\"That's the one thing I've got that's mine.\"",
    "\"If I told you that, it would stop being useful.\"",
    "\"Ask me when I know you better.\"",
    "{name} smiles without meaning it. \"Who says I have one?\""
  ],
  // When you say you're in trouble. {other} is someone who wants you gone.
  troubleHelp: [
    "{name} grips your arm. \"It's {other}. Vote with me and you'll see the morning.\"",
    "\"{other}. It's been {other} all day. I'm voting for {other}, so do the same.\"",
    "\"I've heard {other} say your name. Not if we say theirs first. I'm with you.\"",
    "\"You are. It's {other}. So we get to {other} first, you and me, tonight.\"",
    "{name} nods slowly. \"{other} wants you gone. I'll vote for {other} with you.\""
  ],
  troubleWarned: [
    "\"I'd keep an eye on {other} if I were you. Both eyes.\"",
    "\"You're right to worry. {other} has made up their mind.\"",
    "\"It's {other}. I wish I had better news.\"",
    "\"You are. {other} is writing your name down.\"",
    "{name} lowers their voice. \"Watch {other}. They want you gone tonight.\""
  ],
  troubleMySide: [
    "{name} winces. \"Don't ask me for a name. You'd know them.\"",
    "\"I can't say much. Some of my friends aren't yours.\"",
    "\"You are, and it's coming from people I have to stand next to.\"",
    "\"It's someone on my side. I can't tell you who. I'm sorry.\"",
    "{name} looks away. \"My own people have been saying your name.\""
  ],
  troubleItsMe: [
    "{name} can't look at you. \"I need a reason to write someone else.\"",
    "\"I had you down for tonight. I can still be talked round.\"",
    "\"You asked, so I'll say it. It's me. I'm sorry. Is there someone else?\"",
    "\"I won't lie to you. I was going to write your name. Give me a better one.\"",
    "{name} goes quiet. \"It was going to be me, {you}. Talk me out of it.\""
  ],
  troubleSafe: [
    "\"You're all right tonight, as far as I can tell.\"",
    "\"Not that I know of. But I don't hear everything.\"",
    "{name} thinks about it. \"No. I'd have heard something. I think.\"",
    "\"I haven't heard your name today. Not from anyone I've talked to.\"",
    "\"If they're coming for you, nobody's told me.\""
  ],
  troubleVague: [
    "\"I try not to listen when people say names.\"",
    "\"What makes you say that?\"",
    "\"We're all in trouble.\"",
    "\"Maybe. I'd tell you if I knew you better.\"",
    "{name} shrugs. \"Somebody is, every night.\""
  ],
  troubleCold: [
    "\"I wouldn't go telling people that. They might agree.\"",
    "\"Good.\"",
    "{name} smiles. \"You? No. You'll be fine.\"",
    "\"You look frightened. People notice that.\"",
    "\"Then you'd better start running.\""
  ],
  replyNoPlan: [
    "\"I haven't decided.\"",
    "\"Why? Are you worried?\"",
    "{name} won't meet your eye. \"I don't know yet.\"",
    "\"You'll hear it when they read it out.\"",
    "\"I'm still thinking about it.\""
  ],
  replyAlliance: [
    "\"You and me, then. We vote as one.\"",
    "{name} offers a hand. \"Don't make me sorry.\"",
    "\"Good. From now on we decide together.\"",
    "\"I was waiting for you to ask.\"",
    "{name} nods. \"We watch each other's backs. Starting tonight.\""
  ],
  replyNoAlliance: [
    "\"I don't know you well enough for that.\"",
    "\"I've got people already.\"",
    "{name} looks away. \"Ask me again if we're both here tomorrow.\"",
    "\"An alliance with you? No.\"",
    "\"Let's see how you vote first.\""
  ],
  replyPact: [
    "\"{other}. All right. I'm with you.\"",
    "\"Fine. {other}. Don't make me do it alone.\"",
    "{name} looks over at {other}, then nods. \"Tonight.\"",
    "\"I was hoping someone would say it. {other}.\"",
    "\"You have my vote for {other}. Keep yours.\""
  ],
  // When they won't vote for {other}: first because they're protecting them, then
  // because you haven't convinced them.
  replyNoPact: [
    "\"{other}? No. I won't do that.\"",
    "{name} shakes their head. \"Not {other}.\"",
    "\"Ask me that again and I'll tell {other}.\"",
    "\"Leave {other} out of it.\"",
    "\"Anyone else. Not {other}.\""
  ],
  replyNoPactUnsure: [
    "\"What did {other} ever do to me?\"",
    "\"I don't trust you enough for that.\"",
    "\"Why {other}? You'll need a better reason.\"",
    "\"Maybe. But I'm not promising you anything.\"",
    "{name} shrugs. \"I've got my own ideas about tonight.\""
  ],
  // When someone wants to know your card before they'll help you. {other} is who
  // you want them to vote for.
  demandVote: [
    "\"{other}? I'll consider it. But tell me what card you have.\"",
    "\"Maybe. What are you holding? I'm not risking my neck for a stranger.\"",
    "{name} weighs it up. \"{other}. Perhaps. Your card first.\"",
    "\"I could be talked into {other}. Start with your number.\"",
    "\"Before I say yes to {other}, I want to know who I'm standing next to. Your card?\""
  ],
  demandCard: [
    "\"You first.\"",
    "\"I'll tell you mine when you've told me yours.\"",
    "{name} folds their arms. \"Fair's fair. What's yours?\"",
    "\"Why do you want to know? Tell me yours, then we'll talk.\"",
    "\"Nothing's free in here. Your number for mine.\""
  ],
  demandJoin: [
    "\"The others will ask me what you're holding. So what is it?\"",
    "\"We don't let anyone in blind. Your card.\"",
    "{name} glances over their shoulder. \"Maybe. What do you have?\"",
    "\"If I bring you in, it's my name on it. Tell me your card.\"",
    "\"There's a price for a seat with us. Your number.\""
  ],
  demandRefused: [
    "\"Then we're done here.\"",
    "\"That tells me enough.\"",
    "{name} nods slowly. \"So it's low.\"",
    "\"People with nothing to hide don't say that.\"",
    "\"Fine. I'll make up my own mind about you.\""
  ],
  demandTooLow: [
    "\"That low? Then why would I stand next to you?\"",
    "\"Thank you for being honest. The answer's no.\"",
    "{name} winces. \"I can't carry you. I'm sorry.\"",
    "\"With that card, it should be your name I'm writing down.\"",
    "\"You should have kept that to yourself.\""
  ],
  demandDoubted: [
    "\"I don't believe you. So no.\"",
    "\"Show me, or don't waste my time.\"",
    "{name} studies your face for too long. \"No.\"",
    "\"Everyone says that. Everyone's lying.\"",
    "\"Then you won't mind if I ask around first.\""
  ],
  // When you give them your ability.
  replyGift: [
    "\"You're giving me the {ability}? I won't forget this.\"",
    "\"The {ability}. Are you sure? There's no giving it back.\"",
    "{name} closes their hand around it. \"Nobody has ever given me anything in here.\"",
    "\"Why would you... no. Thank you. I'll use the {ability} well.\"",
    "\"Then we're in this together now. You know that, don't you?\""
  ],
  // When they might do it, but won't promise.
  replyThinking: [
    "\"{other}? Let me think about it.\"",
    "\"Maybe. Let me sit with that until tonight.\"",
    "{name} glances at {other}. \"I'm not saying yes. I'm not saying no.\"",
    "\"I'd thought about {other} too. Leave it with me.\"",
    "\"I'll think about it. Don't count on me yet.\""
  ],
  // When you tell them about an ability you've already used.
  replyUsedAbility: [
    "\"The {ability}. So that was you.\"",
    "\"Used it already? Then you're as bare as the rest of us.\"",
    "{name} thinks back. \"The {ability}. That explains a few things.\"",
    "\"At least you're telling me. Most people wouldn't.\"",
    "\"No more {ability}, then. I'd keep that quiet.\""
  ],
  // When someone stops you in the corridor to ask about your card.
  approach: [
    "\"Stop. Show me your card.\"",
    "{name} steps into the doorway. \"You haven't told me what you're holding. Why is that?\"",
    "\"Everyone's talking about you. Turn it over. Let me see.\"",
    "{name} catches your sleeve. \"Your card. Now, while nobody's looking.\"",
    "\"I've asked the others. Now I'm asking you. What do you have?\"",
    "{name} has been waiting for you. \"One of us is lying about their card. Show me it isn't you.\""
  ],
  // When you share information. {other} is who it's about.
  tellThanks: [
    "\"I didn't know that. Thank you.\"",
    "{name} thinks it over. \"That changes things.\"",
    "\"Good to know. I won't say it came from you.\"",
    "\"{other}? Huh. I'm glad you told me.\"",
    "{name} nods slowly. \"I'll remember who told me first.\""
  ],
  tellKnew: [
    "\"I know. I'd heard.\"",
    "\"That's old news in here.\"",
    "\"You're late. I already knew that about {other}.\"",
    "{name} nods. \"So I was told.\"",
    "\"Yes. Is that all you've got?\""
  ],
  tellDoubted: [
    "\"And I should believe you?\"",
    "\"Funny. I'd heard the same about you.\"",
    "{name} isn't really listening.",
    "\"You'd say anything to last another night.\"",
    "\"I'll make up my own mind about {other}.\""
  ],
  tellImpossible: [
    "\"No. That can't be right, and I think you know it.\"",
    "\"I know for a fact that isn't true.\"",
    "{name} frowns. \"Who told you that? It's wrong.\"",
    "\"That's not {other}'s card. Try again.\"",
    "\"Either someone lied to you, or you're lying to me.\""
  ],
  tellLoyal: [
    "\"{other} is a friend of mine. I'll be telling them you said that.\"",
    "\"Careful. I'm on {other}'s side.\"",
    "{name} stands up. \"{other} is going to hear about this.\"",
    "\"You picked the wrong person to say that to.\"",
    "\"I know {other} better than you do. So will they, about you.\""
  ],
  tellAgrees: [
    "\"I've had the same feeling about {other}.\"",
    "\"{other}. Yes. I'll be watching.\"",
    "{name} glances at {other}. \"I won't turn my back.\"",
    "\"Thanks for the warning.\"",
    "\"You see it too, then.\""
  ],
  tellUnmoved: [
    "\"I like {other}. Maybe more than I like you.\"",
    "\"I haven't seen any sign of that.\"",
    "\"{other} has never given me a reason to worry.\"",
    "{name} shrugs. \"If you say so.\"",
    "\"That sounds like your problem with {other}, not mine.\""
  ],
  replyAgreed: [
    "\"Good. {other}, then. I'll be listening for your vote.\"",
    "{name} lets out a breath. \"{other}. Thank you.\"",
    "\"Then it's settled. {other}.\"",
    "\"Don't change your mind when it gets dark.\"",
    "\"That's two of us for {other}.\""
  ],
  replyGood: [
    "\"I needed that. Thanks.\"",
    "{name} almost smiles.",
    "\"You're not what I expected.\"",
    "{name} laughs, and looks surprised to be laughing.",
    "\"Come and find me again tomorrow.\""
  ],
  replyFlat: [
    "\"Mm.\"",
    "{name} isn't in the mood to talk.",
    "\"Is there a point to this?\"",
    "{name} goes back to counting the ceiling tiles.",
    "\"Maybe later.\""
  ],
  replyRefused: [
    "\"Why would I tell you?\"",
    "\"Ask someone who trusts you.\"",
    "\"I don't carry tales to strangers.\"",
    "{name} pretends not to have heard the question.",
    "\"You first. No? Then we're done.\""
  ],
  replyWontSay: [
    "\"That's my business.\"",
    "\"Why? What have you heard?\"",
    "{name} shakes their head. \"Not telling you.\"",
    "\"You'd love to know, wouldn't you?\"",
    "\"Ask me when I trust you.\""
  ],
  replyNothing: [
    "\"I haven't heard a thing.\"",
    "\"Nothing worth repeating.\"",
    "\"It's been quiet. Too quiet, if you ask me.\"",
    "{name} shrugs. \"Nobody tells me anything.\"",
    "\"If I knew something, I'd tell you.\""
  ],
  replyToldAll: [
    "\"That's everything I know. Really.\"",
    "\"I've told you all I've got.\"",
    "{name} shakes their head. \"That's all of it.\"",
    "\"If I hear more, you'll know.\"",
    "\"You've emptied me out. Your turn to tell me something.\""
  ],
  replyPromise: [
    "\"I'll hold you to that.\"",
    "\"Good. I'll remember you said it.\"",
    "\"Promises are cheap in here. But thank you.\"",
    "{name} nods slowly. \"All right. Tonight, then.\"",
    "\"I'll be listening when they read the votes.\""
  ],
  replyShow: [
    "{name} looks at the {card} for a long moment. \"Thank you for showing me.\"",
    "\"The {card}. I won't tell anyone.\"",
    "{name} folds your fingers back over the {card}. \"Put it away.\"",
    "\"The {card}. That took some nerve.\"",
    "{name} breathes out. \"The {card}. Now I know.\""
  ],
  replyShowPlayed: [
    "{name} looks at the {card}. \"So that face you pulled was an act.\"",
    "\"The {card}? You had us all fooled that first night.\"",
    "{name} frowns at the {card}. \"That's not what your face said.\"",
    "\"The {card}. I'm glad you showed me, but you played us.\"",
    "\"So it was the {card} all along. Good performance.\""
  ],
  replyForged: [
    "{name} frowns at the {card}. \"That can't be right.\"",
    "\"The {card}. Try again.\"",
    "{name} slides the {card} back to you. \"Do I look stupid?\"",
    "\"That's not a real {card}. I'd know.\"",
    "{name} holds the {card} up to the light. \"Who made you this?\""
  ],
  replyAbilityBelieved: [
    "\"The {ability}? I'll keep that in mind.\"",
    "\"The {ability}. That changes things.\"",
    "{name} whistles. \"The {ability}. Lucky you.\"",
    "\"Then I won't waste my time on you.\"",
    "\"Good to know. I'd keep quiet about the {ability}, though.\""
  ],
  replyAbilityDoubted: [
    "\"The {ability}. Sure you do.\"",
    "\"The {ability}. How convenient.\"",
    "{name} raises an eyebrow. \"The {ability}. Really.\"",
    "\"That's what I'd say too, if I were worried.\"",
    "\"Prove it.\""
  ],
  replyBelieved: [
    "\"The {card}. All right, I believe you.\"",
    "\"The {card}? Good to know.\"",
    "{name} nods. \"The {card}. That makes sense.\"",
    "\"Thank you for telling me. The {card}. I'll remember.\"",
    "\"The {card}. I had a feeling.\""
  ],
  replyDoubted: [
    "\"The {card}. If you say so.\"",
    "\"Is that right.\"",
    "{name} studies your face. \"The {card}. Hm.\"",
    "\"Funny. I'd have guessed something else.\"",
    "\"I'll wait and see, if it's all the same to you.\""
  ],
  replyImpossible: [
    "{name} goes very still. \"The {card}. Really.\"",
    "\"The {card}. That's interesting. That's very interesting.\"",
    "{name} looks at you for a beat too long. \"The {card}, you say.\"",
    "\"No, you don't.\"",
    "{name} smiles without any warmth. \"The {card}. Of course.\""
  ],
  // The same, but when they were the one who asked for your card.
  replyStillWary: [
    "\"The {card}. I asked, and I still don't believe you.\"",
    "{name} watches your hands, not your face. \"The {card}. So you say.\"",
    "\"You answered fast. That doesn't make it true.\"",
    "\"The {card}? I wanted to hear how you'd say it. I'm still wary of you.\"",
    "{name} takes half a step back. \"I'll remember you said the {card}.\""
  ],
  replyDistrust: [
    "\"I don't care what card you have. I don't trust you.\"",
    "\"You could be holding the best card in here. I'd still vote for you.\"",
    "\"It isn't about your card. It's about you.\"",
    "{name} turns away. \"Save it. I've made up my mind about you.\"",
    "\"Say what you like. I know what you are.\""
  ]
};

// Lines about things you've done before. Nobody says these on day 1, because
// you've only just met.
const NOT_ON_DAY_ONE = [
  "\"You've never crossed me. I keep track of that.\"",
  "\"I haven't forgotten.\"",
  "\"You know what you did.\"",
  "\"You've been fair to me. I don't forget that either.\"",
  "\"That's another one I owe you.\"",
  "\"You've been straight with me so far.\"",
  "\"Here comes the next lie.\"",
  "\"I keep waiting for you to let me down. You haven't yet.\"",
  "\"I know you've been talking about me.\"",
  "\"I'm with you. You know that.\"",
  "\"There's my favourite face.\""
];

// Extra lines that only one personality says. They are mixed in with the ones above.
const PERSONALITY_LINES = {
  "Grudge-holder": {
    greetingLiked: ["\"You've never crossed me. I keep track of that.\""],
    greetingNeutral: ["\"I remember everything people do in here. Just so you know.\""],
    greetingDisliked: ["\"I haven't forgotten.\"", "\"You know what you did.\""],
    good: ["\"You've been fair to me. I don't forget that either.\""],
    clash: ["\"That's another one I owe you.\"", "\"I'm keeping a list. You're on it.\""],
    claim: ["\"The {card}. If this gets out, I'll know it was you.\""],
    promise: ["\"You've got my word. Break yours and I'll never let it go.\""],
    gossipSuspicion: ["\"{other} wronged me. I won't rest until they're gone.\""],
    replyPromise: ["\"I'll remember this, whichever way it goes.\""]
  },
  "Strategist": {
    greetingLiked: ["\"Good timing. I've been doing the numbers.\""],
    greetingNeutral: ["\"Let's be practical. What are you offering?\""],
    greetingDisliked: ["\"I'd already planned around you.\""],
    good: ["\"You think ahead. That's rare in here.\"", "\"Two people who trust each other beat six who don't.\""],
    clash: ["\"You're becoming a problem I'll have to solve.\""],
    claim: ["\"For planning purposes, assume I have the {card}.\""],
    promise: ["\"It's in both our interests that you survive tonight.\""],
    gossipSuspicion: ["\"Look at who {other} sits with. Then do the maths.\""],
    replyBelieved: ["\"The {card}. That helps the total.\""]
  },
  "Loyal": {
    greetingLiked: ["\"I'm with you. You know that.\""],
    greetingNeutral: ["\"I pick my friends slowly.\""],
    greetingDisliked: ["\"I've got people to look after. You're not one of them.\""],
    good: ["\"Once I'm on someone's side, I stay there.\""],
    clash: ["\"You're a danger to people I care about.\""],
    claim: ["\"Friends shouldn't have secrets. It's the {card}.\""],
    promise: ["\"I don't break promises. You're safe with me.\"", "\"You and me, right to the door.\""],
    gossipSuspicion: ["\"{other} would sell out anyone in this room.\""],
    replyShow: ["\"The {card}. I'd never use that against you.\""]
  },
  "Paranoid": {
    greetingLiked: ["\"Were you followed? Good. Sit.\""],
    greetingNeutral: ["\"Who sent you over here?\"", "\"Keep your voice down.\""],
    greetingDisliked: ["\"I know you've been talking about me.\""],
    good: ["\"You might be the only one who isn't plotting something.\""],
    clash: ["\"I saw you whispering. Don't deny it.\"", "\"Stop watching me.\""],
    claim: ["\"You didn't hear this from me. The {card}.\""],
    promise: ["\"Not you tonight. But I'm watching.\""],
    gossipSuspicion: ["\"{other} knows something. I can feel it.\""],
    replyDoubted: ["\"The {card}. And who told you to say that?\""]
  },
  "Optimist": {
    greetingLiked: ["\"There's my favourite face.\""],
    greetingNeutral: ["\"Morning! Well, I think it's morning.\""],
    greetingDisliked: ["\"I'd like to like you. You're making it hard.\""],
    good: ["\"We're getting out of here. I can feel it.\"", "{name} hums something cheerful while you sit together."],
    clash: ["\"I really thought better of you.\""],
    claim: ["\"Good news. I've got the {card}!\""],
    promise: ["\"Of course I won't vote for you. We're a team!\""],
    gossipSuspicion: ["\"I try to see the best in people, but {other} worries me.\""],
    replyBelieved: ["\"The {card}! That's wonderful.\""]
  },
  "Suspicious": {
    greetingLiked: ["\"You've been straight with me so far.\""],
    greetingNeutral: ["\"What's the catch?\"", "\"Nobody comes over for no reason.\""],
    greetingDisliked: ["\"Here comes the next lie.\""],
    good: ["\"I keep waiting for you to let me down. You haven't yet.\""],
    clash: ["\"Your story doesn't add up. None of it.\""],
    claim: ["\"I expect you'll doubt it, but I've got the {card}.\""],
    promise: ["\"Fine. Not you tonight. Don't read into it.\""],
    gossipSuspicion: ["\"{other} smiles too much.\""],
    replyDoubted: ["\"The {card}. They all say that.\"", "\"I'll believe it when it's flipped.\""]
  },
  "Protective": {
    greetingLiked: ["\"Have you eaten? You look pale.\""],
    greetingNeutral: ["\"Are you holding up all right?\""],
    greetingDisliked: ["\"Leave the others alone. I mean it.\""],
    good: ["{name} puts a blanket around your shoulders.", "\"Stay near me tonight.\""],
    clash: ["\"You frightened someone today. Don't do it again.\""],
    claim: ["\"I'm telling you so you don't worry. It's the {card}.\""],
    promise: ["\"Nobody's touching you tonight. Not with my vote.\""],
    gossipSuspicion: ["\"Stay away from {other}. I don't want you getting hurt.\""],
    replyShow: ["\"The {card}. Don't go showing that to just anyone.\""]
  }
};

// How often someone uses one of their personality's own lines, if there is one.
const PERSONALITY_LINE_CHANCE = 0.5;

// Every AI has one tell, dealt at random. It only ever shows in what they say.
//   when:    "lying" = when telling you something false
//            "lowCard" = in small talk, while holding a card in the low third
//   replace: lines used instead of the normal one
//   add:     sentences added to the end of the normal one
const TELLS = {
  chatty: {
    label: "Talks more when lying", when: "lying",
    add: [
      "I wouldn't make that up. Why would I? There'd be no point, not with you.",
      "I know how that sounds, but it's true. You can ask anyone. Well, don't ask anyone.",
      "I've been meaning to say so since the first night, only there was never a good moment.",
      "And that's the whole truth, start to finish, nothing left out, I promise you that."
    ]
  },
  quiet: {
    label: "Goes quiet when lying", when: "lying",
    replace: {
      claim: ["\"The {card}.\"", "\"{card}.\"", "{name} shrugs. \"{card}.\""],
      abilityClaim: ["\"{ability}.\"", "\"I have the {ability}.\"", "{name} looks away. \"{ability}.\""],
      show: ["{name} shows you the {card}. Says nothing.", "The {card}. {name} puts it away fast."]
    }
  },
  usesName: {
    label: "Says your name a lot when lying", when: "lying",
    add: [
      "You know me, {you}. I'd tell you, {you}.",
      "Trust me on this, {you}. Really, {you}.",
      "I mean it, {you}. I wouldn't lie to you, {you}."
    ]
  },
  avoidsCard: {
    label: "Avoids the subject of cards when theirs is low", when: "lowCard",
    add: [
      "Let's not talk about cards.",
      "Just don't ask me what I'm holding.",
      "Can we talk about anything except cards?",
      "Cards, cards, cards. I'm sick of hearing about them."
    ]
  }
};

// How reliable tells are. They aren't certain, so you have to spot a pattern.
const TELL_CHANCES = {
  shows: 0.75,         // chance it shows when it should
  falseAlarm: 0.1      // chance it shows when it shouldn't
};

// What people call you if you don't give a name.
const DEFAULT_NAME = "stranger";

// How many recent lines to avoid repeating.
const LINE_MEMORY = 25;

// Groups who vote together (used by alliances.js). The numbers are average
// relationship scores.
const ALLIANCES = {
  joinFrom: 1,         // AIs join up when they get on at least this well
  stayFrom: 0,         // anyone who drops below this is out
  inviteFrom: 2,       // an AI will team up with you at this score or above
  walkedOut: -2,       // how your old allies feel about you if you leave them

  // Being in more than one alliance at once.
  maxEach: 3,          // the most alliances one person can be in
  secondFrom: 3,       // an AI will join a second one at this score or above
  secondChance: 0.15,  // chance each evening that an AI looks for a second one
  foundOutChance: 0.35,  // chance each evening of being found out, for each extra
                       // alliance. The first evening is always safe
  foundOut: -4,        // how everyone in their alliances feels about someone who's found out
  heardAboutIt: -1,    // how everyone else feels about them
  turnedAway: -1,      // how someone feels about you if you won't let them join yours
  names: ["the Lamplighters", "the Night Shift", "the Choir", "the Locked Ward", "the Third Floor",
    "the Candle Club", "the Back Stairs", "the Quiet Table", "the Long Corridor"]
};

// ---------------------------------------------------------------
// CONVERSATIONS (used by chat.js)
// ---------------------------------------------------------------
const CHAT = {
  messages: 5,           // how many things you can say in one conversation
  wantChance: 0.6,       // chance that someone wants something from you today
  gossipPerTalk: 2,      // how many times they'll share gossip in one conversation
  abilityFrom: 2,        // they tell you their real ability at this score or above
  sharePlanFrom: 1,      // they say who they're voting for at this score or above
  // They agree to vote with you if (trust in you - feeling for the target) is this or more.
  agreeFrom: 2,
  freeVoteFrom: 2,       // below this, they want to know your card before they'll vote with you
  approachChance: 0.45,  // chance after each conversation that someone stops you to ask about your card
  approachesPerDay: 1,
  bluffCaughtChance: 0.25  // chance each evening that someone sees through a bluff about your ability
};

// Your web of who's with whom (see web.js).
const WEB = {
  minTalks: 3,         // you notice two people if they talk this often in a day
  maxObserved: 4,      // the most pairs you can notice in a day
  tellChance: 0.5      // how likely info is to be about an alliance you don't know of
};

// Where each person comes from and what scares them. Dealt at random. story is
// what they say if you ask.
const PASTS = [
  { job: "Used to be a nurse on these wards.", fear: "Won't say what happened on the last shift.",
    story: "I was a nurse. Here, on these wards. I swore I'd never come back, and I don't remember coming back." },
  { job: "A locksmith.", fear: "Has tried the door. Says something on the other side tried it back.",
    story: "I'm a locksmith. I've opened every kind of door there is. That one isn't locked. It's held." },
  { job: "A night-bus driver.", fear: "Can't stand the silence, because it isn't quite silent.",
    story: "I drove the night bus. You get used to empty seats. You don't get used to these ones." },
  { job: "A schoolteacher.", fear: "Keeps counting everyone, and keeps getting one too many.",
    story: "I taught seven-year-olds. I still count heads without meaning to. The number's wrong in here." },
  { job: "A piano tuner.", fear: "Hears one note coming from under the floor.",
    story: "I tune pianos. There's one playing under this floor, very softly. It's flat." },
  { job: "A grave-digger's child.", fear: "Says the air in here smells like work.",
    story: "My father dug graves. I know what this air smells of. I wish I didn't." },
  { job: "A chemist.", fear: "Hasn't slept since the first night.",
    story: "I was a chemist. I keep looking for a sensible reason for all this. I haven't found one, and I haven't slept." },
  { job: "A photographer.", fear: "Took one picture in here and won't show anyone.",
    story: "I take photographs. I took one in here. There were more of us in it than there should have been." },
  { job: "A lapsed priest.", fear: "Stopped praying when something answered.",
    story: "I was a priest. I prayed when I woke up in here. Something answered, and it wasn't who I was asking for." },
  { job: "A telephone operator.", fear: "Heard their own voice on the ward phone.",
    story: "I worked a telephone exchange. That phone on the ward rang, and it was my own voice." },
  { job: "A butcher.", fear: "Isn't scared of blood. Is scared of the drains.",
    story: "I'm a butcher. Blood doesn't bother me. The sound the drains make does." },
  { job: "A court clerk.", fear: "Found their own name in an old patient file.",
    story: "I was a court clerk. Files all day. There's a file here with my name on it, from before I was born." },
  { job: "A lighthouse keeper.", fear: "Won't be anywhere the lights don't reach.",
    story: "I kept a lighthouse. You learn that the dark is only dark. In here I'm not so sure." },
  { job: "A seamstress.", fear: "Found a gown here in exactly the right size.",
    story: "I sew. I found a gown in the laundry here. It fits me exactly. Somebody measured." },
  { job: "A retired detective.", fear: "Is sure they've been in this building before.",
    story: "I was a detective. I've been in this building before, I'm certain of it. I just can't find the case." },
  { job: "A swimmer.", fear: "Heard splashing from the empty baths.",
    story: "I swam for a living, once. The baths here are empty. I checked. So what was splashing?" }
];

// ---------------------------------------------------------------
// CONVERSATIONS
// ---------------------------------------------------------------

// What you say when you click a button. One is picked at random.
//   {card} = the number you chose, {other} = the person you chose
const YOUR_LINES = {
  // Small talk. Each topic has matching replies in TOPIC_LINES.
  smallTalk: {
    howAreYou: ["How are you holding up?", "Did you get any sleep?"],
    past: ["Who were you, before all this?", "What did you do before you woke up here?"],
    scared: ["I'm scared. I don't mind saying it.", "Does it ever stop being frightening?"],
    place: ["Did you hear that noise last night?", "What do you think is out there?"],
    escape: ["Do you think we'll get out?", "What do you make of the door?"]
  },
  claim: ["I have the {card}.", "Mine's the {card}.", "I'm holding the {card}."],
  promise: ["I won't vote for you tonight. I promise.", "You're safe from me tonight."],
  agreeVote: ["All right. I'll vote for {other} with you.", "{other}. I'm in."],
  alliance: ["Let's stick together, you and me.", "I want us to be in this together. An alliance."],
  joinAlliance: ["I know who you're with. Let me in.", "I want to join you. All of you."],
  bringAlliance: ["Come in with us. We look after each other.", "We have room for one more. I want it to be you."],
  startAlliance: ["Let's stick together, you and me.", "I want us to be in this together. An alliance."],
  shareAbility: ["I have the {ability}. Now you know.", "I'm telling you this because I trust you. I've got the {ability}."],
  tellUsedAbility: ["I had the {ability}. I've used it.", "You should know, I've already played my {ability}."],
  giveAbility: ["Take my {ability}. I want you to have it.", "Here. The {ability}. It's yours now."],
  wontSay: ["I'd rather not say.", "My card is my business.", "Not today."],
  askCard: ["What card do you have?", "What are you holding? Honestly."],
  askAbility: ["What's your ability?", "What can you do that the rest of us can't?"],
  trouble: ["I think I'm in trouble.", "I've got a bad feeling about tonight. Is it me?", "I think they're coming for me."],
  askPlan: ["Who are you voting for tonight?", "Whose name are you writing down?"],
  askVote: ["Vote for {other} with me tonight.", "I think it should be {other}. Are you with me?"],
  askGossip: ["What have you heard?", "Anything I should know?"],
  askAbout: ["What do you know about {other}?", "Tell me about {other}."],
  tellCard: ["{other} has the {card}.", "I think {other} is holding the {card}."],
  tellGroup: ["{other} and {third} are working together.", "Watch {other} and {third}. They're on the same side."],
  tellPromise: ["{other} promised {third} their vote.", "{other} told {third} they'd be safe tonight."],
  tellSuspicion: ["Don't trust {other}.", "I'd be careful around {other}."],
  askSuspect: ["Who do you think it is?", "If you had to guess, who's possessed?"],
  askAllies: ["Who are you with, in here?", "Who are you working with?", "Who's on your side?"]
};

// Replies to small talk, by how they feel about you. {story} is their past, and
// {target} is what the door needs.
const TOPIC_LINES = {
  howAreYou: {
    liked: ["\"Better now you're here. I keep listening for footsteps.\"", "\"Tired. Scared. Glad it's you asking.\"", "\"I'm holding on. Are you? You look worn out.\"", "{name} tries to laugh. \"Ask me when there's a window.\""],
    neutral: ["\"Still breathing. That's the best anyone can say.\"", "\"I haven't slept. Have you?\"", "\"Same as everyone. Waiting for it to get dark.\""],
    disliked: ["\"Like you care.\"", "\"I was fine until you came over.\""]
  },
  past: {
    liked: ["\"{story}\"", "{name} looks at the floor for a while. \"{story}\"", "\"You really want to know? {story}\""],
    neutral: ["\"{story} Why do you ask?\"", "\"{story} That's all you're getting.\""],
    disliked: ["\"Nobody you'd care about.\"", "\"Why? So you can use it against me?\""]
  },
  scared: {
    liked: ["\"Me too. Stay close tonight.\"", "\"Breathe. I've got you. Look at me, not at the door.\"", "\"If you hear it say my name, it isn't me. All right? Promise me.\"", "{name} takes your hand. It's shaking, or yours is."],
    neutral: ["\"Anyone who isn't scared is lying about something.\"", "\"Don't let the others see it. They vote for frightened people.\"", "\"I count the ceiling tiles. It helps until the number changes.\""],
    disliked: ["\"Good. You should be.\"", "\"Maybe it'll be quick.\""]
  },
  place: {
    liked: ["\"I've heard it too. It walks when the lights dip. Never when you look.\"", "\"There's a room down there that's warm. Nothing in here is warm. Don't go near it.\"", "\"It stopped outside your door. I didn't want to tell you.\"", "{name} leans in. \"I think it learns our voices. That's why I don't talk much after dark.\""],
    neutral: ["\"Pipes. I tell myself it's pipes.\"", "\"Whatever it is, it comes for whoever we choose. Think about that.\"", "\"Don't talk about it too loudly.\""],
    disliked: ["\"Maybe it likes you. Go and ask it.\"", "\"I'd worry less about the noises and more about the people.\""]
  },
  escape: {
    liked: ["\"Two of us at that door, with {target} between us. That's all it takes.\"", "\"If it's you and me at the end, do our cards reach {target}? That's what I lie awake on.\"", "\"We'll get out. I've decided. Don't argue.\""],
    neutral: ["\"The door wants {target}. So everyone's hunting for a strong partner. Are you one?\"", "\"Only two get to try. Remember that when people are kind to you.\"", "\"I've pushed it, kicked it, begged it. It only listens to the cards.\""],
    disliked: ["\"Somebody's walking out of here. I doubt it's you.\"", "\"Not with you, I'm not.\""]
  }
};

// What they say when you ask about someone else. {other} is that person.
const ABOUT_LINES = {
  // Their opinion, from best to worst.
  love: ["\"{other}? I'd trust {other} with my life. I might have to.\"", "\"{other}'s one of the good ones. Leave them be.\""],
  like: ["\"I like {other}. No reason not to, so far.\"", "\"{other} has been decent to me.\""],
  unsure: ["\"{other}? I can't work them out yet.\"", "\"I don't know {other} well enough to say. That worries me a bit.\""],
  dislike: ["\"I don't like {other}. I'd keep some distance.\"", "\"{other}? No. Something isn't right there.\""],
  hate: ["\"{other} is the last person I'd turn my back on.\"", "\"If it were up to me, {other} would be gone already.\""],

  // Their reasons. Each one is only used when it's true.
  votedForMe: ["\"{other} voted for me last night. I heard it read out.\"", "\"Because {other} wrote my name down. I'm not likely to forget it.\""],
  liedToMe: ["\"{other} told me one card, and I know it was a lie.\"", "\"I caught {other} lying about their card. To my face.\""],
  otherSide: ["\"{other} is with {alliance}. They decide together, and I'm not in the room.\"", "\"Look who {other} sits with: {alliance}. They aren't on my side.\""],
  sameSide: ["\"{other} is with us. We look after each other.\"", "\"We're in {alliance} together. That's reason enough.\""],
  keptWord: ["\"{other} is easy to be around. That's rare in here.\"", "\"{other} talks to me like a person. It counts for a lot.\""],
  badFeeling: ["\"Nothing I can prove. It's how {other} goes quiet when I walk in.\"", "\"Just a feeling. {other} watches the room too much.\""],

  // When they know that person's card for certain.
  sawCard: ["\"{other} has the {card}. I've seen it myself.\"", "\"It's the {card}. I saw {other}'s card with my own eyes.\""],

  // When they tell you about an alliance. {members} is everyone else in it.
  inGroup: ["\"{other} is with {members}. They call themselves {alliance}.\"", "\"Watch {other} and {members}. They're together.\"", "\"{other} votes with {members}. I've heard them planning it.\""],
  ownGroup: ["\"I'm with {members}. Keep that to yourself.\"", "\"{members}. We look out for each other.\""],
  ourGroup: ["\"You. And that's how I'd like to keep it.\"", "\"Us. Nobody else needs to know.\""],

  // When you ask who they're with, and the answer is no one.
  nobody: ["\"Nobody but you, and I'm still deciding about you.\"", "\"In here? No one. I'm sorry.\"", "\"I trust the walls. They've been here longer.\""]
};

// ---------------------------------------------------------------
// FEAR
// ---------------------------------------------------------------

// How loud each kind of sound is, from 0 to 1.
const SOUND = { drone: 0.12, heart: 0.35, effects: 0.25, reveal: 0.04 };

// Shown before the first deal.
const INTRO = "You wake on a cold floor. There is one door, and it has no handle. " +
  "In your hand is a playing card you don't remember being given.";

// What you see when someone is taken. {name} is who.
const TAKEN_SCENES = [
  "The lights go out. A chair scrapes. When they come back on, {name} is gone, and the chair is still rocking.",
  "Something long reaches down from the dark above the table. {name} doesn't even have time to stand.",
  "The floor behind {name} is suddenly wet. Then there is no {name}.",
  "Every bulb dims but one. {name} looks up at it, says \"Oh\", and it goes out.",
  "Footsteps cross the ceiling and stop above {name}. The dark comes down like a lid.",
  "{name} backs against the wall. The wall opens its arms.",
  "The door at the end of the hall opens by itself. {name} walks toward it, very slowly, not wanting to.",
  "A hospital bed rolls in with nobody pushing it. The straps are already undone. {name} lies down without being asked.",
  "{name}'s shadow stands up first.",
  "The speaker plays a lullaby. {name} knows the words. By the second verse, only the singing is left.",
  "Hands come up through the drain, then arms, far too many of them. {name} goes down without a sound.",
  "The lift arrives. This building doesn't have a lift. {name} is already inside when the doors close.",
  "{name} blinks. The thing across the room is closer. {name} tries not to blink again.",
  "A nurse with no face calls the next patient. {name}'s hand goes up on its own.",
  "Frost runs across the table and stops at {name}. The breath everyone can see isn't theirs.",
  "The mirror on the far wall shows everyone sitting down. Only {name} is standing in it. Then only the mirror has {name}.",
  "Something under the table takes hold of {name}'s ankle. It pulls once, to check. Then it pulls properly.",
  "The old ward phone rings. {name} answers, listens, and says, \"I'm ready.\" The cord goes tight.",
  "Moths pour out of the light fitting and settle on {name} until there's nothing else to see. When they lift, the chair is empty.",
  "{name} starts to cough up black water. It keeps coming. It pools, it stands, and it leads {name} away by the hand.",
  "A long crack opens in the ceiling, and an eye looks through it. It finds {name}. The crack gets wider.",
  "The wheelchair in the corner turns to face {name}. Nobody sees it move again, but it's outside now, and so is {name}.",
  "Every clock in the building strikes at once. On the last stroke, {name} stops too, mid-breath, and crumbles like old plaster.",
  "Someone knocks from inside the locked cupboard. It says {name}'s name, in {name}'s own voice. {name} opens it."
];

// The same, for when it's you.
const TAKEN_SCENES_YOU = [
  "The lights go out. Your chair tips back, and it doesn't hit the floor.",
  "Everyone is staring at something just behind you.",
  "The floor is wet. It's warm. Then there isn't a floor.",
  "Every bulb goes out but the one above you. You look up.",
  "You try to say something. It comes out in somebody else's voice.",
  "The voice in the ceiling says your name, gently, the way your mother used to. You stand up.",
  "Something takes your hand under the table. You squeeze it before you remember that nobody is sitting there.",
  "The lift doors open behind you. You hear them close from the inside.",
  "You look for your reflection in the window. It's already walking away.",
  "A cold breath on the back of your neck. It counts down from three. It skips two.",
  "The others are still talking, but the sound has gone. They're looking at your chair. It's empty, and you're not in it.",
  "Long fingers close over your eyes from behind. \"Guess who,\" it says.",
  "You run. The corridor is the same corridor, and the same corridor, and then it has teeth.",
  "Your name is on the bed, on the chart, and on the little tag around your toe. You don't remember lying down."
];

// What the voice in the ceiling says while it reads the votes.
const VOICE = {
  opening: "The speaker in the ceiling crackles. \"Sit down. I have your votes.\"",
  shield: "\"{name} is under a Shield. Votes for {name} do not count tonight.\"",
  lastVote: "The voice stops. Paper rustles. \"One more.\"",
  decidingVote: "The voice stops. Paper rustles. \"This one decides it.\"",
  decided: "\"{name}. It's time.\"",
  revote: "\"A tie. Vote again. {names} may not vote.\"",
  stuck: "\"A tie, and nobody left to break it. Then I will choose.\"",
  stillTied: "\"Still a tie. You had your chance. I will choose.\"",
  choosing: "Nobody breathes. Something in the dark is looking at each of you in turn.",
  picked: "\"{name}. They trust you the least. So you are mine.\"",
  none: "\"No votes left to count. Then I choose. {name}.\""
};

// *** PLACEHOLDERS: every line in here is for me to rewrite. ***
// What the host says at each step of the game. You never see them, you only hear
// them. (What they say while reading the votes is in VOICE, above.)
//   {name} is whoever was just taken in flipClean and flipRed. Everywhere else it's
//          your name, or "stranger" if you didn't give one.
//   {card} is that same person's card.
// Each moment can have as many lines as you like, but it needs at least one.
const HOST_LINES = {
  // The cards are handed out.
  deal: [
    "One card each. Don't show me. I know what they are.",
    "That one is yours now. It was somebody else's this morning.",
    "Look at your card, {name}. Take your time.",
    "Hold it close. They're already trying to read your face."
  ],
  // Everyone has just reacted to their card.
  reaction: [
    "I saw all of that. Some of it was even true.",
    "Such expressive faces. I've made a note of each one.",
    "One of you is a very poor liar. I won't say which.",
    "Good. You've all met. Now we can begin."
  ],
  // A new day.
  dayStart: [
    "Good morning. I counted you while you slept.",
    "The lights are on. That means it's day.",
    "Talk to each other. I like to listen.",
    "You're still here, {name}. I had wondered."
  ],
  // The day 3 reveal. Only in Normal mode.
  revealDay: [
    "Today you each show somebody your card. Choose someone you'll regret.",
    "One card. One pair of eyes. I won't help you choose.",
    "Show someone your card. Secrets go bad if you keep them."
  ],
  // The evening, before the vote.
  callVote: [
    "That's enough talking. Bring me a name.",
    "One chair will be empty tomorrow. You may decide whose.",
    "The light is going. It's time to choose.",
    "You've all been so friendly today. Let's put a stop to that."
  ],
  // Someone was taken, and their card isn't red. Used in both modes.
  flipClean: [
    "The {card}. Only a person. What a pity.",
    "Look at that. {name} was just frightened.",
    "The {card}. You did this. I only counted.",
    "Nothing hiding in {name} at all. I could have told you that."
  ],
  // Someone was taken, and their card is red. Only in Possessed mode.
  flipRed: [
    "Red. {name} had been gone for some time.",
    "The {card}, and it's red. Don't touch it.",
    "There it is. Something has been wearing {name}.",
    "Well done. Now wash your hands."
  ],
  // You were taken.
  youTaken: [
    "The {card}. I'll find somebody else to hold it.",
    "Don't struggle, {name}. They've already looked away.",
    "It had to be somebody, {name}. Tonight it was you.",
    "Leave the card. You won't need it where you're going."
  ],
  // Only two people are left. A line from win or lose always follows this one.
  door: [
    "Two left. I only ever set out two chairs.",
    "Everyone else is very quiet now.",
    "Here is the door. It has been listening too.",
    "Two cards. One door. Let's see."
  ],
  // You won. You might have been taken already, if your side won without you.
  win: [
    "You win. I'm almost sure that isn't allowed.",
    "Well played, {name}. I'll keep your chair warm.",
    "You've won, {name}. Try not to think about the others.",
    "That's one for you. I've had so many more."
  ],
  // You lost.
  lose: [
    "You lose. It's nothing personal. It's nothing at all.",
    "Thank you for playing, {name}. I'll shuffle.",
    "The house keeps its cards. It keeps you, too.",
    "Don't cry. There is always another deal."
  ]
};

// How long the host takes over each letter, in thousandths of a second.
const HOST_LETTER_TIME = 35;

// What happens to you in the night after a vote. Each one is a choice.
//   chance:  how likely being brave is to go well
//   effects: learnCard, extraTalk, loseTalk, friend, enemy or nothing
// {taken} is whoever was just taken, {other} is someone still here, {card} is
// their card.
const NIGHT_EVENTS = [
  { text: "Something scratches at your door. Then it speaks, in {taken}'s voice. \"Let me in. Please. It's so cold.\"",
    chance: 0.55, brave: "Open the door", safe: "Hold it shut",
    good: { effect: "learnCard", text: "The corridor is empty. On your door, in fresh scratches: {other}, {card}." },
    bad: { effect: "loseTalk", text: "Nobody is there. But all night, behind you, something breathes in time with you. You don't sleep." },
    safeText: "It knocks politely until dawn." },
  { text: "You wake with a hand over your mouth. It's {other}. \"Don't move. It's in the room.\"",
    chance: 0.6, brave: "Trust them and stay still", safe: "Shove them away",
    good: { effect: "friend", text: "You lie there together for an hour while something sniffs along the wall. Then it leaves. {other} is still holding your hand." },
    bad: { effect: "loseTalk", text: "Hours later you feel how cold the hand is. {other} is asleep across the room." },
    safeText: "{other} crawls back into the dark without a word. In the morning neither of you mentions it." },
  { text: "The ward telephone is ringing. It isn't plugged in.",
    chance: 0.55, brave: "Answer it", safe: "Let it ring",
    good: { effect: "learnCard", text: "A child's voice reads a list of names. Only one has a number. \"{other}. {card}.\" Click." },
    bad: { effect: "enemy", text: "It's your own voice, saying terrible things about {other}. When you turn round, {other} is standing there, listening." },
    safeText: "It rings ninety-one times. You count." },
  { text: "{taken}'s chair has moved. It's beside your bed, facing you.",
    chance: 0.55, brave: "Sit in it", safe: "Turn your back to it",
    good: { effect: "extraTalk", text: "It's warm. You feel strangely calm, and clear. You'll have more to say tomorrow." },
    bad: { effect: "loseTalk", text: "You can't stand up again until it gets light. Your throat is raw, as if you'd been screaming." },
    safeText: "You hear it creak, once, as if somebody got up." },
  { text: "There's a light under the door of the old records room. Pages are turning.",
    chance: 0.6, brave: "Go in", safe: "Go back to bed",
    good: { effect: "learnCard", text: "Nobody's there. One patient file lies open, and the ink is wet. {other}. Card: {card}." },
    bad: { effect: "enemy", text: "The file on the desk is yours. {other} sees you come out, and sees your face, and draws their own conclusions." },
    safeText: "The light follows you down the corridor, then goes out." },
  { text: "You count the sleeping shapes in the dormitory. There is one too many.",
    chance: 0.55, brave: "Walk along the beds and check", safe: "Close your eyes",
    good: { effect: "friend", text: "The last bed is empty, and still warm. You wake {other} and keep watch together until morning." },
    bad: { effect: "loseTalk", text: "The last one opens its eyes when you do. You remember nothing else until morning." },
    safeText: "You feel something sit down on the end of your bed. You don't look." }
];

// ---------------------------------------------------------------
// POSSESSED MODE (used by possessed.js)
// ---------------------------------------------------------------

const POSSESSED = {
  startWith: 2,        // the highest cards, this many of them, start out possessed
  youChance: 0.3,      // the chance that you're one of them
  everyNights: 3,      // they can turn somebody on every third night. They can't if it would make them
                       // half the room or more, or it could end the game on the spot
  minPeople: 5,        // so it never happens with fewer than this many left after the vote
  partnerTrust: 4,     // how much the possessed trust each other, at least
  fibChance: 0.2,      // the chance that a good AI lies about its number, out of fear
  turnLuck: 4,         // how much of their choice of who to turn is down to chance
  bluffLantern: 0.3,   // how often a possessed AI says it has the Lantern, if asked
  falseAccuse: 0.12    // chance each day that a suspected, possessed AI accuses someone
};

// How an AI decides who is possessed. It adds up points for each clue. More
// points means more suspicious.
const SUSPICION = {
  certain: 7,          // it has seen that their number is red
  provenLie: 3.5,      // it knows they lied about their number. Frightened people do that too
  clash: 2,            // someone else says they have the same number
  changedNumber: 2.5,  // they've said two different numbers
  goodNumber: -0.75,   // they've said a number, and nobody disagrees
  refused: 1.5,        // they wouldn't say
  silent: 0.7,         // nobody has told it their number. Added for each day so far
  maxSilent: 3,
  fileRed: 2,          // an Old file says they might have one of the highest cards
  fileClear: -2,       // an Old file says they can't have
  cleared: -5,         // a Lantern showed that they weren't possessed
  clearedOld: -1.5,    // the same, but somebody has been turned since then
  votedOutRed: -1.25,  // they voted for someone who turned out to be possessed
  sparedRed: 0.5,      // they were there, and voted for somebody else
  votedOutGood: 0.4,   // they voted for someone who turned out to be good
  lanternClaim: 3.5,   // somebody says their Lantern showed them red
  accusation: 0.7,     // somebody accused them in front of everyone, without proof
  distrusted: 0.3,     // multiplies those two if it doesn't like the accuser
  wrongAccuser: 2.5,   // they accused someone who turned out to be good
  wrongLantern: 5,     // the same, but they said a Lantern had shown them
  rightAccuser: -3,    // they accused someone who turned out to be possessed
  note: 1.5,           // a Pinned note names them
  helpfulAbility: -1,  // they say they have an ability that the possessed don't get
  toldByYou: 1.5,      // you warned it about them, and it believed you
  gossip: 0.6,         // another AI did
  maxHeard: 3,         // the most that warnings can add up to
  reaction: 0.4,       // multiplies how weak their first reaction looked
  maxHunch: 1.5,       // everyone has a random hunch about everyone, from 0 up to this

  // What the points mean.
  suspectFrom: 1.5,    // worth mentioning
  strongFrom: 3,       // worth acting on
  sureFrom: 5.5,       // no longer protects them, whoever they are

  // How it votes.
  dislike: 0.4,        // how much liking or disliking someone counts, for each point
  sparePartner: -8,    // the possessed avoid voting for each other
  giveUpOn: 4,         // unless the others suspect them this much, on average
  knowsTooMuch: 3      // the possessed go after anyone who has seen a red number
};

// How likely an AI is to say what it suspects, when you first ask about someone.
const SUSPICION_TALK = 0.6;

// The same situations as LINES, for when the normal ones don't fit this mode.
const POSSESSED_LINES = {
  // When the two of you are on the same side.
  greetingPartner: [
    "\"Not so close. They'll notice.\"",
    "{name} smiles with too many teeth, then puts them away.",
    "\"It's quiet in here, with just the two of us listening.\"",
    "\"Who do they suspect? Tell me it isn't me.\"",
    "{name} doesn't blink. Neither do you. It's restful."
  ],
  claimPartner: [
    "\"I'm telling everyone it's the {card}. Remember that.\"",
    "\"If anyone asks, I have the {card}.\"",
    "{name} holds up the red number and grins. \"The {card}, if they ask.\"",
    "\"The {card}. That's the story. What's yours?\"",
    "\"As far as they know? The {card}.\""
  ],

  demandRefused: [
    "\"Then we're done here.\"",
    "{name} takes a step back. \"What colour is it?\"",
    "\"Good people say their number. They say it straight away.\"",
    "\"That tells me enough.\"",
    "\"Fine. I'll make up my own mind about you.\""
  ],
  demandDoubted: [
    "\"I don't believe you. So no.\"",
    "{name} studies your eyes for too long. \"No.\"",
    "\"That's what one of them would say.\"",
    "\"Everyone says a number. Two people are lying.\"",
    "\"Then you won't mind if I ask around first.\""
  ],
  demandTooLow: [
    "\"I believe you. But the answer's no.\"",
    "\"I'm still not sure enough. Sorry.\"",
    "{name} shakes their head. \"Not tonight.\"",
    "\"It isn't your number. It's everything else.\"",
    "\"Thank you for telling me. I still can't.\""
  ],
  approach: [
    "\"Stop. What's your number?\"",
    "{name} steps into the doorway. \"You haven't told me your number. Why is that?\"",
    "\"Two of us aren't people any more. Say your number. Let me hear you say it.\"",
    "{name} holds a candle up to your face. \"Your number. Quickly.\"",
    "\"I've asked the others. Now I'm asking you. What do you have?\""
  ],
  replyBelieved: [
    "\"The {card}. All right, I believe you.\"",
    "\"The {card}? Good. That's one I can cross off.\"",
    "{name} nods. \"The {card}. Nobody else has said that.\"",
    "\"Thank you. The {card}. I'll remember.\"",
    "{name} breathes out. \"The {card}. You sound like you.\""
  ],
  replyDistrust: [
    "\"Any of them could say that. I don't trust you.\"",
    "\"It isn't the number. It's the way you say it.\"",
    "{name} turns away. \"Save it. I've made up my mind about you.\"",
    "\"Say what you like. I know what you are.\"",
    "\"I've seen you stand in the dark and not blink.\""
  ],

  // When you ask who they think is possessed. {other} is who they suspect.
  suspectNumber: [
    "\"{other}. The number they gave doesn't add up.\"",
    "\"Ask {other} for their number again. Then ask yourself who else has it.\"",
    "{name} counts on their fingers. \"There's one number too many, and it's {other}'s.\"",
    "\"{other}. I've heard that number before, from somebody else.\"",
    "\"{other} is hiding something about that card.\""
  ],
  suspectColour: [
    "\"{other}. I know it. I'd swear on anything you like.\"",
    "{name} grips your wrist. \"{other} is red. That isn't a guess.\"",
    "\"I know what {other} is. We have to do it tonight.\"",
    "\"It's {other}. Red as a cut. Please believe me.\"",
    "\"{other}. No doubt at all.\""
  ],
  suspectVotes: [
    "\"{other}. Look at how they've been voting.\"",
    "\"Watch whose name {other} writes. It's never the right one.\"",
    "\"{other}. Go back over the votes. You'll see it.\"",
    "{name} lowers their voice. \"{other} keeps voting for the wrong people.\"",
    "\"When it mattered, {other} wrote a different name.\""
  ],
  suspectAccused: [
    "\"You've heard what they're saying about {other}. I think it's true.\"",
    "\"{other}. Somebody stood up and said so. That takes nerve.\"",
    "\"People don't get named for no reason. {other}.\"",
    "{name} nods toward {other}. \"I can't stop thinking about what was said.\"",
    "\"{other}. I didn't want to believe it at first.\""
  ],
  suspectHeard: [
    "\"People keep warning me about {other}.\"",
    "\"{other}. I've heard it from more than one person.\"",
    "\"I was told to watch {other}. So I have been.\"",
    "{name} glances over. \"{other}. That's the name I keep hearing.\"",
    "\"Somebody told me about {other}, and now I can't unsee it.\""
  ],
  suspectLook: [
    "\"{other}. It's only a feeling.\"",
    "\"{other} looked at their card on the first night and went very still.\"",
    "\"I don't know. {other}? They smell of cold water.\"",
    "{name} hesitates. \"{other} never seems to sleep.\"",
    "\"If I had to guess, {other}. Don't ask me why.\""
  ],
  suspectCleared: [
    "\"{other}? No. I'm as sure of {other} as I am of anyone.\"",
    "\"Not {other}. I'd put my name to that.\"",
    "\"{other} is one of us. People, I mean.\"",
    "{name} shakes their head. \"It isn't {other}.\"",
    "\"I've stopped worrying about {other}.\""
  ],
  suspectUnsure: [
    "\"I wish I knew. I look at everyone's eyes now.\"",
    "\"I haven't got anything. Not yet.\"",
    "{name} shakes their head. \"It could be any of you.\"",
    "\"Nobody in particular. That's what frightens me.\"",
    "\"Ask me after tonight.\""
  ],
  suspectYou: [
    "{name} takes a while to answer. \"You.\"",
    "\"Honestly? I keep coming back to you.\"",
    "\"You're not going to like it.\" {name} doesn't look away.",
    "\"I think I might be talking to it.\"",
    "\"You. Talk me out of it.\""
  ],
  // The same question, between two of the possessed.
  suspectPartner: [
    "\"{other}. They're half convinced already. Give them a push.\"",
    "\"Let them have {other}. Nobody will cry for long.\"",
    "\"I'd go for {other} next.\" {name} licks a thumb and turns an invisible page.",
    "\"{other} is easy. Say the name and let them do the rest.\"",
    "\"{other}. But let somebody else say it first.\""
  ],

  // What someone says as they're taken.
  lastWordsGood: [
    "\"You're wrong. You're wrong, and it's still sitting here.\"",
    "{name} turns the card round. The number is black. \"There. Happy?\"",
    "\"One of you knows I'm telling the truth.\"",
    "\"When it's your turn, remember I told you.\"",
    "\"Look who isn't crying,\" says {name}. \"Look.\""
  ],
  lastWordsRed: [
    "{name} stops pretending to breathe. \"Well done.\"",
    "\"You took your time.\" It isn't {name}'s voice.",
    "{name} laughs, and the laugh carries on after the mouth has closed.",
    "\"This one was getting tight anyway.\"",
    "{name}'s head tips back, much too far. \"There's always room in one of you.\""
  ]
};

// Small talk about the door, for this mode.
const POSSESSED_ESCAPE = {
  liked: ["\"It'll open when the last of them is gone. I have to believe that.\"", "\"We get rid of them, and we walk out. All of us who are left.\"", "\"If I start talking strangely, don't wait. Promise me.\""],
  neutral: ["\"It won't open while one of them's in here. I wouldn't either.\"", "\"Find the red ones. Then we can talk about the door.\""],
  disliked: ["\"I'd open it faster without you in here.\"", "\"Why? In a hurry to get out, are you? All of you?\""]
};

// What people see when you react to your card, for this mode.
const POSSESSED_HINTS = {
  smile: "Looks like you've nothing to hide. Optimists like it, suspicious people don't.",
  eyeRoll: "Everyone feels for you, but it looks like bad news.",
  pokerFace: "Gives nothing away.",
  nervous: "Looks a little guilty. Protective people warm to you, paranoid ones don't.",
  laugh: "Makes one friend and one enemy, at random."
};

// Night events that only happen in this mode. {colour} is "red" or "black".
const POSSESSED_EVENTS = [
  { text: "There's a nurse at the end of the corridor, holding a chart. She has no face, but she's waiting for you.",
    chance: 0.5, brave: "Take the chart", safe: "Walk the other way",
    good: { effect: "learnColour", text: "One line has been filled in. {other}. Colour of number: {colour}." },
    bad: { effect: "loseTalk", text: "The chart is your own. You read it all night, and can't remember a word." },
    safeText: "Her shoes squeak behind you as far as your door." },
  { text: "{other} is standing in the dormitory, facing the wall, whispering.",
    chance: 0.5, brave: "Go close enough to listen", safe: "Pretend to be asleep",
    good: { effect: "learnColour", text: "{other} is asleep on their feet. The card has slipped from their hand. The number is {colour}." },
    bad: { effect: "enemy", text: "The whispering stops. {other} turns round, wide awake, and wants to know what you're doing." },
    safeText: "It goes on until it gets light. You never make out the words." }
];

// The home screen. Each kind of game has a name, a line about it, the story it
// starts with and how it works, step by step.
const MODES = {
  possessed: {
    label: "Possessed",
    tagline: "Two of you aren't people any more. Find them before they're all that's left.",
    steps: [
      "The two highest cards are possessed. Their numbers are red, and they know each other.",
      "Nobody can prove their number. If two people say the same one, somebody is lying.",
      "Every night, everyone votes, and one person is taken. Then you all see their number, and its colour.",
      "{turning}",
      "Get rid of all of them and everyone else wins. If one of them reaches the last two, or they outnumber the rest, they win."
    ]
  },
  normal: {
    label: "Normal",
    tagline: "Everyone wants a strong partner. The last two try the door.",
    steps: [
      "Everyone is dealt one secret card. Higher is better.",
      "By day, talk to people. Make friends and deals, or lie about your card.",
      "Every night, everyone votes, and one person is taken.",
      "The last two add up their cards. If it's enough, the door opens and they both win."
    ]
  }
};
// The step about turning people depends on how many are playing.
const TURNING_STEPS = {
  big: "Every third night, the possessed turn one more person, unless that would make them half the room. It might be you, and then you're on their side.",
  small: "With 8 or more players, the possessed can also turn people to their side. Not in this game."
};
const POSSESSED_INTRO = "You wake on a cold floor, with a playing card in your hand. Somebody is crying. " +
  "Two people are only pretending to.";

// How many games the "Simulate many" debug button runs.
const SIMULATION_GAMES = 500;
