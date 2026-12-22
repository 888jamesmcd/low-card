// game.js - all the game logic.
//
// The core rule: game functions change the `game` object, then call render().
// render() only READS `game` and redraws the screen. It never changes it.

// Everything about the current game lives in this one object.
let game = newSetupState(SETTINGS.defaultPlayers, "possessed");

// Whether the debug panel is showing. Kept outside `game` so that it
// stays on when you start a new game.
let debugOn = false;

// ---------------------------------------------------------------
// 1. SMALL HELPERS
// ---------------------------------------------------------------

// Returns one random item from a list.
function pickRandom(list) {
  return list[Math.floor(Math.random() * list.length)];
}

// Returns a random whole number from min to max, including both ends.
function randomInt(min, max) {
  return min + Math.floor(Math.random() * (max - min + 1));
}

// Returns the average of a list of numbers.
function average(numbers) {
  return numbers.reduce((sum, number) => sum + number, 0) / numbers.length;
}

// Rounds a number to one decimal place.
function round(number) {
  return Math.round(number * 10) / 10;
}

// Picks one key from an object like { good: 4, clash: 1 }.
// A key with a bigger number is picked more often.
function pickWeighted(weights) {
  const total = Object.values(weights).reduce((sum, weight) => sum + weight, 0);
  let roll = Math.random() * total;
  for (const key of Object.keys(weights)) {
    roll -= weights[key];
    if (roll < 0) return key;
  }
  return Object.keys(weights)[0];   // only reached through tiny rounding errors
}

// Returns a shuffled copy of a list (the original is left alone).
function shuffle(list) {
  const copy = [...list];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

// Finds a player by their id.
function getPlayer(id) {
  return game.players.find(player => player.id === id);
}

// Returns the human player (undefined in an AI-only simulation).
function getHuman() {
  return game.players.find(player => player.isHuman);
}

// Decides if you (the first card) get a low card, by trading places with another
// card in the shuffled deck. Everyone else still gets a random one.
function favourLowCard(cards) {
  const wantsLow = Math.random() < LOW_CARDS.dealChance;
  const choices = cards.filter(card => (getCardThird(card) === "low") === wantsLow);
  const index = cards.indexOf(pickRandom(choices));
  [cards[0], cards[index]] = [cards[index], cards[0]];
}

// Returns every card number in this game, lowest first.
function getDeck() {
  const range = DECKS[game.playerCount];
  const deck = [];
  for (let card = range.lowest; card <= range.highest; card++) deck.push(card);
  return deck;
}

// Returns the total the last two players need to open the door.
function getDoorTarget() {
  const range = DECKS[game.playerCount];
  return range.lowest + range.highest + SETTINGS.doorTargetBonus;
}

// Returns everyone who has not been voted out.
function alivePlayers() {
  return game.players.filter(player => player.alive);
}

// ---------------------------------------------------------------
// 2. SETTING UP A GAME
// ---------------------------------------------------------------

// Builds the state for the home screen, before any cards are dealt.
function newSetupState(playerCount, mode = "possessed") {
  return {
    screen: "setup",          // which screen is showing
    mode: mode,               // a key from MODES in data.js
    playerCount: playerCount,
    humanName: "",            // what the others call you
    recentLines: [],          // lines used lately, so they don't repeat too soon
    hostLine: null,           // what the host is saying: { screen, text } (see hostSays)
    hostMemory: [],           // the host's lines used lately, newest last
    day: 0,
    players: [],              // filled in by dealPlayers()
    relationships: {},        // relationships[a][b] = how a feels about b
    talks: [],                // every talk: { day, starterId, speakerId, listenerId, outcome, line }
    promises: [],             // every promise: { day, fromId, toId, exposed }
    alliances: [],            // groups: { name, memberIds, targetId }
    allianceNews: [],         // changes to your own alliance since yesterday evening
    joinRequests: [],         // who wants to join yours tonight: { playerId, allianceName }
    twoTimingSince: {},       // the day each person was first in two alliances at once
    scandals: [],             // anyone found out today, for the evening screen
    // Who you think is with whom (see web.js). settledOn is the day each person
    // told you who they're with, and news is what has just changed.
    askedToAlly: [],          // who you've asked to team up with you. You only get one go each
    web: { links: [], settledOn: {}, news: [] },
    pacts: [],                // agreements to vote together: { day, fromId, toId, targetId }
    event: null,              // what's happening to you in the night (see startNightEvent)
    scenesSeen: [],           // how people have been taken this game, so none repeat
    eventsSeen: [],           // night events you've already had
    extraTalks: 0,            // added to tomorrow's talks by a night event
    tip: null,                // what an ally told you today, if anything

    // These are reset every morning by beginDay().
    roundsDone: 0,            // how many rounds of AI talks have happened today
    talksLeft: 0,             // how many talks you have left
    moveUsed: false,          // whether you have used your one move
    talkingToId: null,        // whose portrait you clicked
    chats: {},                // today's conversations: chats[id] (see newChat in chat.js)
    approach: null,           // somebody stopping you to ask about your card (see pickApproach)
    approachedBy: [],         // who has done that today
    partnersToday: [],        // who you've started conversations with today
    openMenu: null,           // which list of choices is open in a conversation
    notesTab: "people",       // which of your notes are open: "people", "web" or "warnings"
    tellAboutId: null,        // who you're about to share information about
    revealToId: null,         // who you picked in the day 3 reveal, while you decide what to show
    morningNote: null,        // news you wake up to, such as a swapped card
    nightNotes: [],           // what abilities did tonight: { text, isPublic, ability, card }
    plays: null,              // ability plays being shown: { notes, shown, next }
    myVote: null,             // who you voted for, while you decide about your Shield
    silencedIds: [],          // who can't vote tonight
    doubleVoterIds: [],       // whose vote counts twice tonight
    swappedWith: [],          // who you've swapped cards with, once you both know
    reshuffled: false,        // whether the cards have been dealt again this game
    reply: null,              // the last thing said to you: { fromId, line }
    reading: null,            // the votes being read out (see planReading)
    lastNight: null,          // the most recent vote, filled in by runNight()
    nights: [],               // every vote so far: { day, votes, takenId, wasRed }

    // Only used in Possessed mode (see possessed.js).
    possession: null,         // the last time they tried to turn someone: { day, targetId, isBlocked }
    saltedIds: [],            // who is safe from the next possession
    pinnedIds: [],            // everyone named by a Pinned note
    accusations: [],          // everything said in public: { day, fromId, aboutId, hasProof }
    accusedToday: null        // what happened when you accused someone this evening
  };
}

// Remembers how many players were chosen on the setup screen.
function choosePlayerCount(count) {
  game.playerCount = count;
  render();
}

// Remembers the name typed on the setup screen. It doesn't redraw the page,
// because that would interrupt your typing.
function setHumanName(name) {
  game.humanName = name.trim();
}

// Creates the players and deals one card each.
// withHuman is true for a real game, false for an AI-only simulation.
function dealPlayers(withHuman) {
  const cards = shuffle(getDeck());
  const names = shuffle(NAMES);
  const pasts = shuffle(PASTS);
  const abilities = dealAbilities();
  if (withHuman && !isPossessedMode()) favourLowCard(cards);

  game.players = [];
  for (let id = 0; id < game.playerCount; id++) {
    const isHuman = withHuman && id === 0;   // player 0 is always you
    game.players.push({
      id: id,
      name: isHuman ? "You" : names[id],
      isHuman: isHuman,
      past: pasts[id],                      // who they were, from PASTS in data.js
      tell: isHuman ? null : pickRandom(Object.keys(TELLS)),
      personality: isHuman ? null : pickRandom(Object.keys(PERSONALITIES)),
      card: cards[id],                      // the card they really have
      knownCard: cards[id],                 // the card they think they have
      swappedById: null,                    // who swapped with them tonight, until they notice
      ability: abilities[id],               // a key from ABILITIES in data.js
      abilityUsed: false,
      spareAbilities: [],                   // any others they have, waiting their turn (see giveAbility)
      gaveAbilityTo: null,                  // who they gave theirs to, if anyone
      alive: true,
      isPossessed: false,                   // the rest of these are for Possessed mode
      turnedOn: null,                       // the night they were turned, if they were
      isFibber: false,                      // a good player who lies about their number
      reaction: null,                       // a key from REACTIONS in data.js
      lieCard: null,                        // the false number it is claiming, if any
      // What this player has been told, and the cards they have been shown.
      // seen is like { playerId: card } and abilityClaims { playerId: ability }.
      // refused has the id of anyone who wouldn't tell them their card.
      memory: { claims: [], promises: [], seen: {}, abilityClaims: {}, refused: [],
        // Only in Possessed mode: numbers whose colour they've seen, files they've
        // read, warnings they believed, and their own hunches.
        colours: {}, files: {}, doubts: {}, hunches: {} }
    });
  }
  game.day = 1;
  startRelationships();
  if (isPossessedMode()) {
    startPossessed();
    bondPossessed();
  }
}

// Returns every ability that's dealt in this kind of game.
function getAbilityKeys() {
  return Object.keys(ABILITIES).filter(key => ABILITIES[key].modes.includes(game.mode) &&
    (!ABILITIES[key].needsTurning || canTurnPeople()));
}

// Picks everyone's abilities: maybe a rare one, one or two uncommon ones, and
// common ones for the rest. Returns them shuffled, one per player.
function dealAbilities() {
  const ofRarity = rarity => getAbilityKeys().filter(key => ABILITIES[key].rarity === rarity);
  const dealt = [];
  const rares = ofRarity("rare");   // small games of Possessed don't have any
  if (rares.length > 0 && Math.random() < RARITY.rareChance) dealt.push(pickRandom(rares));
  const uncommonCount = randomInt(RARITY.uncommonMin, RARITY.uncommonMax);
  dealt.push(...shuffle(ofRarity("uncommon")).slice(0, uncommonCount));
  while (dealt.length < game.playerCount) dealt.push(pickRandom(ofRarity("common")));
  return shuffle(dealt);
}

// Deals a real game and shows you your card, so you can react to it.
function startGame() {
  startSound();
  dealPlayers(true);
  game.screen = "reaction";
  game.hostLine = { screen: "reaction", text: hostSays("deal") };
  render();
}

// --- Reactions ---

// Is a card in the low, middle or high third of the deck?
function getCardThird(card) {
  const deck = getDeck();
  const position = deck.indexOf(card) / deck.length;   // 0 up to just under 1
  if (position < 1 / 3) return "low";
  if (position < 2 / 3) return "middle";
  return "high";
}

// Picks how an AI reacts to its card: honestly, or as a bluff.
function pickAiReaction(ai) {
  if (Math.random() < AI_REACTIONS.laughChance) return "laugh";
  const isTruthful = Math.random() < PERSONALITIES[ai.personality].honesty;
  const choices = isTruthful ? AI_REACTIONS.truthful : AI_REACTIONS.bluff;
  // In Possessed mode the high cards are the bad news, so those reactions swap over.
  const swapped = { low: "high", middle: "middle", high: "low" };
  const third = getCardThird(ai.card);
  return pickRandom(choices[isPossessedMode() ? swapped[third] : third]);
}

// Runs when you pick your reaction. Everyone reacts at the same moment.
function chooseReaction(reactionKey) {
  getHuman().reaction = reactionKey;
  revealReactions();
  game.hostLine = { screen: "reaction", text: hostSays("reaction") };
  render();
}

// Every AI picks a reaction, then all the reactions take effect together.
function revealReactions() {
  for (const player of game.players) {
    if (!player.isHuman) player.reaction = pickAiReaction(player);
  }
  for (const player of game.players) applyReaction(player);
  if (isPossessedMode()) bondPossessed();   // they see past each other's act
}

// Changes how the others feel about a player because of their reaction.
function applyReaction(player) {
  const reaction = REACTIONS[player.reaction];
  const others = game.players.filter(other => other.id !== player.id);
  for (const other of others) {
    const personal = reaction.feelings[other.personality] || 0;
    changeRelationship(other.id, player.id, reaction.everyone + personal);
  }

  // Each random change hits a different player.
  const shuffled = shuffle(others);
  reaction.randomFeelings.forEach((amount, index) => {
    changeRelationship(shuffled[index].id, player.id, amount);
  });
}

// Does a player's reaction clash with a card they've been seen with? True if it
// suggested a high card and this is in the low third, or the other way round.
// After a reshuffle it proves nothing, because everyone's card has changed.
function reactionClashes(player, card) {
  if (game.reshuffled || isPossessedMode()) return false;
  const looks = REACTIONS[player.reaction].looks;
  const third = getCardThird(card);
  return (looks === "high" && third === "low") || (looks === "low" && third === "high");
}

// Goes back to the home screen, keeping the same kind of game and player count.
function playAgain() {
  const { humanName, hostMemory } = game;
  game = newSetupState(game.playerCount, game.mode);
  game.humanName = humanName;
  game.hostMemory = hostMemory;   // so the next game doesn't open with the same line
  render();
}

// ---------------------------------------------------------------
// 3. RELATIONSHIPS
// ---------------------------------------------------------------

// Gives every pair of players a random starting score, the same both ways.
// The two sides can drift apart later.
function startRelationships() {
  game.relationships = {};
  for (const player of game.players) {
    game.relationships[player.id] = {};
  }
  for (const a of game.players) {
    for (const b of game.players) {
      if (a.id < b.id) {   // so each pair is only done once
        const score = randomInt(RELATIONSHIP.startMin, RELATIONSHIP.startMax);
        game.relationships[a.id][b.id] = score;
        game.relationships[b.id][a.id] = score;
      }
    }
  }
}

// Returns how one player feels about another, from -5 to +5.
function getRelationship(fromId, toId) {
  return game.relationships[fromId][toId];
}

// Changes how one player feels about another, staying between min and max.
function changeRelationship(fromId, toId, amount) {
  const score = getRelationship(fromId, toId) + amount;
  game.relationships[fromId][toId] =
    Math.max(RELATIONSHIP.min, Math.min(RELATIONSHIP.max, score));
}

// Two players are allied when both like each other enough.
// This is always worked out fresh, never stored.
function areAllied(idA, idB) {
  return getRelationship(idA, idB) >= RELATIONSHIP.allyLevel &&
         getRelationship(idB, idA) >= RELATIONSHIP.allyLevel;
}

// Returns a player's living allies.
function getAllies(id) {
  return alivePlayers().filter(other => other.id !== id && areAllied(id, other.id));
}

// Returns the living player this one dislikes most, or null if they
// don't dislike anybody.
function getRival(id) {
  let rival = null;
  let lowest = 0;   // a rival must be below zero
  for (const other of alivePlayers()) {
    if (other.id !== id && getRelationship(id, other.id) < lowest) {
      rival = other;
      lowest = getRelationship(id, other.id);
    }
  }
  return rival;
}

// ---------------------------------------------------------------
// 4. HOW AN AI PICKS ITS VOTE
// ---------------------------------------------------------------

// Returns the card this viewer has seen the target with, or null.
// It can be WRONG: the target may have been swapped since, or have shown a
// forged card. It's forgotten once the viewer can tell it must be wrong.
function getSeenCard(viewer, target) {
  const card = viewer.memory.seen[target.id];
  if (card === undefined || card === viewer.knownCard) return null;
  const heldByTaken = game.players.some(
    player => !player.alive && player.id !== target.id && player.card === card);
  return heldByTaken ? null : card;
}

// Does this viewer think they know the target's card?
function hasSeenCard(viewer, target) {
  return getSeenCard(viewer, target) !== null;
}

// A viewer sees a player with a card. Each card only exists once, so they
// forget about having seen it with anyone else.
function learnCard(viewer, targetId, card) {
  for (const id of Object.keys(viewer.memory.seen)) {
    if (viewer.memory.seen[id] === card) delete viewer.memory.seen[id];
  }
  viewer.memory.seen[targetId] = card;
}

// Returns the numbers that other living players could be holding, as far as
// this player can tell: not their own card, a flipped card, or one they've seen.
function getPossibleCards(viewer) {
  const ruledOut = [viewer.knownCard];
  for (const player of game.players) {
    if (player.id === viewer.id) continue;
    ruledOut.push(player.alive ? getSeenCard(viewer, player) : player.card);
  }

  return getDeck().filter(card => !ruledOut.includes(card));
}

// Returns every claim about one player that this viewer has heard and that
// could still be true, oldest first.
function getUsableClaims(viewer, aboutId) {
  const possible = getPossibleCards(viewer);
  return viewer.memory.claims.filter(
    claim => claim.aboutId === aboutId && possible.includes(claim.card));
}

// How much an AI believes that a player really holds the card they claim, 0 to 1.
function getClaimTrust(viewer, aboutId, card) {
  let trust = CLAIMS.baseTrust +
    CLAIMS.perPoint * getRelationship(viewer.id, aboutId) +
    PERSONALITIES[viewer.personality].claimTrust;

  // Suspicious if they told people different numbers, or if someone else
  // still alive claims the same number.
  const changedStory = getUsableClaims(viewer, aboutId).some(claim => claim.card !== card);
  const sameNumber = viewer.memory.claims.some(claim =>
    claim.card === card && claim.aboutId !== aboutId && getPlayer(claim.aboutId).alive);
  if (changedStory || sameNumber) trust *= CLAIMS.contested;

  return Math.max(0, Math.min(1, trust));
}

// Works out a player's card from what the AI knows. If it has seen the card,
// it knows exactly. Otherwise it has to guess. With no claim to go on, the
// guess is the average of the numbers left. With a claim, it lands somewhere
// between that average and the claimed number, depending on trust.
function estimateCard(viewer, target) {
  const seenCard = getSeenCard(viewer, target);
  if (seenCard !== null) return { card: seenCard, isGuess: false };

  const blindGuess = average(getPossibleCards(viewer));
  const claims = getUsableClaims(viewer, target.id);
  if (claims.length === 0) return { card: blindGuess, isGuess: true };

  const claimed = claims[claims.length - 1].card;   // the latest one heard
  const trust = getClaimTrust(viewer, target.id, claimed);
  return { card: claimed * trust + blindGuess * (1 - trust), isGuess: false };
}

// Turns a card into weakness: the lowest card gives 5, the highest card gives 0.
function cardToWeakness(card) {
  const range = DECKS[game.playerCount];
  const strength = (card - range.lowest) / (range.highest - range.lowest);   // 0 to 1
  return Math.round(VOTING.maxWeakness * (1 - strength));
}

// A low card is hard to hide. Anyone who knows they're holding one looks a bit
// weaker every night after the first, whatever they claim to have.
function getNerves(player) {
  if (getCardThird(player.knownCard) !== "low") return 0;
  return Math.min(LOW_CARDS.maxNerves, LOW_CARDS.nervesPerNight * (game.day - 1));
}

// Is the target friends with the voter's rival, or in an alliance that
// the voter has no part in?
function isThreat(voter, target) {
  const rival = getRival(voter.id);
  if (rival && rival.id !== target.id && areAllied(target.id, rival.id)) return true;

  if (areAllied(voter.id, target.id)) return false;
  return getAllies(target.id).some(ally => !areAllied(voter.id, ally.id));
}

// Is the target the rival of one of this voter's allies? This is what makes
// allies lean toward voting together.
function isAllysRival(voter, target) {
  return getAllies(voter.id).some(ally => {
    const rival = getRival(ally.id);
    return rival !== null && rival.id === target.id;
  });
}

// Scores how much one AI wants to vote for one target, including its alliance.
// Returns each part as well as the total, so we can explain the vote later.
function scoreVote(voter, target) {
  const score = scoreAlone(voter, target);
  score.alliance = 0;
  if (getAlliances(voter.id).some(alliance => alliance.targetId === target.id)) {
    score.alliance += VOTING.alliancePoints;
  }
  // With two alliances, the target of one can be a member of the other.
  if (inSameAlliance(voter.id, target.id)) score.alliance += VOTING.memberPoints;
  score.asked = getAskedPoints(voter, target);
  score.total += score.alliance + score.asked;
  return score;
}

// What you've asked this AI today can tip its vote: it's thinking about your idea,
// or it has told you to leave this person alone, and means it.
function getAskedPoints(voter, target) {
  const answers = getTalksToday().filter(talk => talk.speakerId === voter.id &&
    talk.outcome.type === "noPact" && talk.outcome.targetId === target.id).map(talk => talk.outcome);
  if (answers.some(answer => answer.isProtecting)) return VOTING.defendedPoints;
  return answers.some(answer => answer.isThinking) ? VOTING.thinkingPoints : 0;
}

// Scores a target by what this AI thinks itself, ignoring its alliance.
function scoreAlone(voter, target) {
  if (isPossessedMode()) return scorePossessed(voter, target);
  const weights = PERSONALITIES[voter.personality];
  const estimate = estimateCard(voter, target);

  let weakness = cardToWeakness(estimate.card) * weights.weakness;
  if (estimate.isGuess) weakness *= weights.unknownWeakness;

  // Early on, with nothing better to go on, it also reads the target's reaction.
  const reaction = REACTIONS[target.reaction];
  const impressionLasts = game.day <= FIRST_IMPRESSION_NIGHTS && !game.reshuffled;
  if (estimate.isGuess && impressionLasts) weakness += reaction.weakness;

  weakness += getNerves(target);
  // People go after a low card they're sure about, and anyone who won't say.
  const likelyCard = getLikelyCard(voter, target);
  if (likelyCard !== null && getCardThird(likelyCard) === "low") weakness += LOW_CARDS.knownPoints;
  if (likelyCard === null && voter.memory.refused.includes(target.id)) weakness += LOW_CARDS.refusedPoints;

  const dislike = -getRelationship(voter.id, target.id) * weights.dislike;
  let threat = isThreat(voter, target) ? VOTING.threatPoints : 0;
  threat += reaction.threat[voter.personality] || 0;
  // There's little point voting for someone who would survive it.
  if (believesAbility(voter, target, "shield")) threat -= ABILITY_NUMBERS.shieldFear;
  threat *= weights.threat;
  const allies = isAllysRival(voter, target) ? VOTING.allyPoints : 0;
  const hasPact = getPactsToday().some(pact =>
    pact.fromId === voter.id && pact.targetId === target.id);
  const pact = hasPact ? VOTING.pactPoints : 0;

  return {
    targetId: target.id,
    weakness: weakness,
    suspicion: 0,             // only in Possessed mode
    dislike: dislike,
    threat: threat,
    allies: allies,
    pact: pact,
    total: weakness + dislike + threat + allies + pact
  };
}

// Returns everyone this AI is willing to vote for.
function getVoteTargets(voter) {
  const others = alivePlayers().filter(player => player.id !== voter.id);
  if (isPossessedMode()) return others;
  if (!PERSONALITIES[voter.personality].sparesFriends) return others;

  const notFriends = others.filter(
    player => getRelationship(voter.id, player.id) < RELATIONSHIP.allyLevel);
  if (notFriends.length > 0) return notFriends;

  // Everyone left is a friend, so it has to pick from the ones it likes least.
  const lowest = Math.min(...others.map(player => getRelationship(voter.id, player.id)));
  return others.filter(player => getRelationship(voter.id, player.id) === lowest);
}

// Scores every possible target for one AI.
function scoreAllTargets(voter) {
  return getVoteTargets(voter).map(target => scoreVote(voter, target));
}

// Works out what made the chosen target stand out: the part of the score
// that was furthest above this AI's average for everyone it considered.
function findVoteReason(chosen, scores) {
  let reason = "none";
  let biggest = 0;
  for (const part of ["weakness", "dislike", "threat", "allies", "pact", "alliance", "asked", "suspicion"]) {
    const standsOutBy = chosen[part] - average(scores.map(score => score[part]));
    if (standsOutBy > biggest) {
      biggest = standsOutBy;
      reason = part;
    }
  }
  return reason;
}

// Picks an AI's vote: the highest total, or a random one if several are equal.
function pickAiVote(voter) {
  const scores = scoreAllTargets(voter);
  const highest = Math.max(...scores.map(score => score.total));
  const chosen = pickRandom(scores.filter(score => score.total === highest));
  return {
    voterId: voter.id,
    targetId: chosen.targetId,
    reason: findVoteReason(chosen, scores),
    scores: scores   // kept for the debug panel
  };
}

// ---------------------------------------------------------------
// 5. THE DAY: TALKING
// ---------------------------------------------------------------

// How a day runs: every time you use a talk, each AI has a talk too. Whatever
// you say early in the day has more time to spread.

// Resets everything that starts fresh each morning.
function beginDay() {
  game.roundsDone = 0;
  game.talksLeft = TALKS.perDay + game.extraTalks;
  game.extraTalks = 0;
  game.moveUsed = false;
  game.reply = null;
  game.chats = {};
  game.approach = null;
  game.approachedBy = [];
  game.partnersToday = [];
  game.tip = null;
  game.morningNote = describePossessionNews();
  game.accusedToday = null;
  game.scandals = [];
  game.nightNotes = [];
  game.silencedIds = [];
  game.doubleVoterIds = [];
  closeTalk();
  checkCards();
  for (const player of alivePlayers()) takeNextAbility(player);
}

// Everyone looks at their card in the morning, and notices if it was swapped. They
// also work out who did it, and so which card that person is holding.
function checkCards() {
  for (const player of alivePlayers()) {
    const swapper = player.swappedById === null ? null : getPlayer(player.swappedById);
    if (player.isHuman && player.knownCard !== player.card) {
      game.morningNote = `${swapper ? swapper.name : "Someone"} swapped cards with you in the night. ` +
        `You had the ${player.knownCard}. Now you have the ${player.card}.`;
    }
    const oldCard = player.knownCard;
    player.knownCard = player.card;
    player.swappedById = null;
    if (swapper && swapper.alive && swapper.card === oldCard) {
      learnCard(player, swapper.id, oldCard);
      forgetClaims(player, swapper.id);
      if (player.isHuman) game.swappedWith.push(swapper.id);
      if (swapper.isHuman) game.swappedWith.push(player.id);
    }
  }
}

// Starts a new day and shows the day screen.
function startDay() {
  beginDay();
  game.screen = isRevealDay() ? "reveal" : "day";
  game.hostLine = { screen: game.screen, text: hostSays(isRevealDay() ? "revealDay" : "dayStart") };
  render();
}

// --- The day 3 reveal ---

// Does everyone have to show their card today? Not in Possessed mode, because
// nobody can prove their number there.
function isRevealDay() {
  return game.day === SETTINGS.revealDay && !isPossessedMode();
}

// Runs when you click someone on the reveal screen. If you have a forged card,
// you get to decide what to show them first.
function pickRevealTarget(playerId) {
  if (hasForgedCard(getHuman())) {
    game.revealToId = playerId;
    render();
  } else {
    showAtReveal(playerId, { type: "show", card: getHuman().card });
  }
}

// Shows your card at the reveal, at the same moment as everyone else.
function showAtReveal(playerId, outcome) {
  if (outcome.forged) getHuman().abilityUsed = true;
  runReveal({ toId: playerId, outcome: outcome });
  showReply(getHuman(), getPlayer(playerId), outcome);
  game.revealToId = null;
  render();
}

// Everyone shows their card to one person. myChoice is { toId, outcome }, or
// null if you are out. Everyone chooses before any card is shown.
function runReveal(myChoice) {
  const choices = alivePlayers().map(player => {
    if (player.isHuman) return { from: player, to: getPlayer(myChoice.toId), outcome: myChoice.outcome };
    return { from: player, to: pickMostTrusted(player), outcome: chooseCardToShow(player) };
  });
  for (const choice of choices) {
    choice.outcome.isReveal = true;
    applyOutcome(choice.from, choice.to, choice.outcome, choice.from.id);
  }
}

// Returns the living player that an AI likes best, at random if there's a tie.
function pickMostTrusted(ai) {
  const others = alivePlayers().filter(player => player.id !== ai.id);
  const highest = Math.max(...others.map(player => getRelationship(ai.id, player.id)));
  return pickRandom(others.filter(player => getRelationship(ai.id, player.id) === highest));
}

// Returns every showing from the reveal, or an empty list if it hasn't happened.
function getReveals() {
  return game.talks.filter(talk => talk.outcome.isReveal);
}

// Leaves the reveal screen and starts the day's talks.
function leaveReveal() {
  game.screen = "day";
  game.hostLine = { screen: "day", text: hostSays("dayStart") };
  render();
}

// Every living AI starts one talk.
function runTalkRound() {
  for (const ai of shuffle(alivePlayers().filter(player => !player.isHuman))) {
    const target = pickTalkTarget(ai);
    const outcome = rollOutcome(ai, target);
    applyOutcome(ai, target, outcome, ai.id);
  }
  game.roundsDone++;
  chooseTargets();
}

// Runs a whole day without you, for when you are out or simulating.
function runDay() {
  beginDay();
  if (isRevealDay()) runReveal(null);
  finishDay();
}

// Runs any AI talks that are left, then the end-of-day effects.
function finishDay() {
  while (game.roundsDone < TALKS.perDay) runTalkRound();
  applyRivalTalks();
  game.allianceNews = [];
  if (isPossessedMode()) runAccusations();
  updateAlliances();
  compareStories();
  observeTalks();
  checkMyBluffs();
  game.tip = pickTip();
}

// Turns a relationship score into a mood: liked, neutral or disliked.
function getMood(score) {
  if (score >= TALKS.likedFrom) return "liked";
  if (score <= TALKS.dislikedFrom) return "disliked";
  return "neutral";
}

// Does this player get extra attention, because they looked strong at the start?
function getsEarlyOffers(player) {
  return game.day <= EARLY_OFFERS.days && REACTIONS[player.reaction].looks === "high";
}

// Picks who an AI talks to. It mostly picks people it likes.
function pickTalkTarget(ai) {
  const weights = {};
  for (const other of alivePlayers()) {
    if (other.id === ai.id) continue;
    const mood = getMood(getRelationship(ai.id, other.id));
    weights[other.id] = TALKS.targetWeights[mood];
    if (inSameAlliance(ai.id, other.id)) weights[other.id] *= TALKS.allianceWeight;
    if (getsEarlyOffers(other)) weights[other.id] *= EARLY_OFFERS.talkWeight;
  }
  return getPlayer(Number(pickWeighted(weights)));
}

// Decides how a talk goes. This only DECIDES: applyOutcome() makes it happen.
// Returns an object with a type, plus details for claims and gossip.
function rollOutcome(ai, target) {
  // Start from how well the two get on, then adjust for both personalities.
  const score = (getRelationship(ai.id, target.id) + getRelationship(target.id, ai.id)) / 2;
  const weights = { ...TALKS.outcomeWeights[getMood(score)] };
  for (const player of [ai, target]) {
    if (player.isHuman) continue;   // you have no personality type
    const changes = PERSONALITIES[player.personality].talk;
    for (const type of Object.keys(changes)) weights[type] *= changes[type];
  }

  if (getsEarlyOffers(target)) weights.promise *= EARLY_OFFERS.promiseWeight;

  // Remove things that can't happen.
  const gossip = pickGossip(ai, target);
  if (!gossip) weights.gossip = 0;
  if (findPromiseToday(ai.id, target.id)) weights.promise = 0;
  const abilityToClaim = chooseAbilityClaim(ai, target);
  if (!abilityToClaim) weights.abilityClaim = 0;

  const type = pickWeighted(weights);
  if (type === "claim") return { type: type, card: chooseClaim(ai, target) };
  if (type === "gossip") return { type: type, gossip: gossip };
  if (type === "abilityClaim") return { type: type, ability: abilityToClaim };
  return { type: type };
}

// Makes the result of a talk happen. Every talk in the game goes through here,
// whoever is speaking, so the rules are the same for everyone.
// starterId is who began the talk. It is usually the speaker, but when you ask
// someone for gossip, you are the starter and they are the speaker.
function applyOutcome(speaker, listener, outcome, starterId) {
  game.talks.push({
    day: game.day,
    starterId: starterId,
    speakerId: speaker.id,
    listenerId: listener.id,
    outcome: outcome,
    // Whether a claim was true when it was made (only shown in debug).
    wasTrue: outcome.card === speaker.card || outcome.ability === speaker.ability,
    line: listener.isHuman ? pickTalkLine(speaker, outcome) : null
  });

  if (outcome.type === "good") changeBothWays(speaker.id, listener.id, RELATIONSHIP.goodTalk);
  if (outcome.type === "clash") changeBothWays(speaker.id, listener.id, RELATIONSHIP.clash);
  if (outcome.type === "claim") hearClaim(listener, speaker.id, outcome.card, speaker.id);
  if (outcome.type === "promise") makePromise(speaker, listener);
  if (outcome.type === "gossip") hearGossip(speaker, listener, outcome.gossip);
  if (outcome.type === "show") seeCard(speaker, listener, outcome);
  if (outcome.type === "alliance") teamUp(speaker, outcome.how, outcome.allianceName);
  if (outcome.type === "pact") makePact(speaker, listener, outcome.targetId);
  if (outcome.type === "abilityClaim") listener.memory.abilityClaims[speaker.id] = outcome.ability;
  if (outcome.type === "abilityClaim" && speaker.isHuman && believesAbility(listener, speaker, outcome.ability)) {
    changeRelationship(listener.id, speaker.id, RELATIONSHIP.sharedAbility);
  }
  if (outcome.type === "usedAbility" && takesTheirWord(listener, speaker)) {
    changeRelationship(listener.id, speaker.id, RELATIONSHIP.sharedAbility);
  }
  if (outcome.type === "gift") giveAbility(speaker, listener);
  if (outcome.type === "wontSay") {
    changeRelationship(listener.id, speaker.id, RELATIONSHIP.refusedCard);
    if (!listener.memory.refused.includes(speaker.id)) listener.memory.refused.push(speaker.id);
  }
  if (outcome.type === "told") hearFromYou(listener, outcome);
  if (outcome.answer === "troubleCold") {
    changeRelationship(speaker.id, listener.id, RELATIONSHIP.lookedScared);
  }
  // "refused", "nothing", "plan", "noPlan", "noPact" and "noAlliance" talks
  // have no effect.
}

// Changes how two players feel about each other by the same amount.
function changeBothWays(idA, idB, amount) {
  changeRelationship(idA, idB, amount);
  changeRelationship(idB, idA, amount);
}

// --- Claims ---

// Decides which number an AI says it has: the truth, or a higher number.
function chooseClaim(ai, listener) {
  if (isPossessedMode()) return chooseNumberToSay(ai);
  // Stick to what it last told this person, unless that no longer works.
  const told = game.talks.filter(talk =>
    talk.speakerId === ai.id && talk.listenerId === listener.id &&
    talk.outcome.type === "claim" && !talk.isStale);
  if (told.length > 0) {
    const lastCard = told[told.length - 1].outcome.card;
    const lieStillWorks = lastCard === ai.lieCard && lastCard > ai.card &&
      getPossibleCards(ai).includes(lastCard);
    if (lastCard === ai.card || lieStillWorks) return lastCard;
  }

  // A card in the upper half is already worth having, so there's no need to lie.
  if (isHighCard(ai.card)) return ai.card;
  const personality = PERSONALITIES[ai.personality];
  const honesty = inSameAlliance(ai.id, listener.id)
    ? Math.max(personality.honesty, LIES.allyHonesty) : personality.honesty;
  if (Math.random() < honesty) return ai.card;

  // Keep telling the same lie until a flip proves that it was one.
  const possible = getPossibleCards(ai);
  if (ai.lieCard > ai.card && possible.includes(ai.lieCard)) return ai.lieCard;

  // Pick something clearly better, but not so good that nobody believes it.
  const heard = ai.memory.claims.map(claim => claim.card);
  const weights = {};
  for (const number of possible) {
    const extra = number - ai.card - LIES.minGain;
    if (extra < 0) continue;
    weights[number] = LIES.modesty ** extra;
    if (heard.includes(number)) weights[number] *= personality.smartLiar ? 0 : LIES.claimedWeight;
  }
  if (!Object.values(weights).some(weight => weight > 0)) return ai.card;   // no good lie left
  ai.lieCard = Number(pickWeighted(weights));
  return ai.lieCard;
}

// A player hears that someone (aboutId) has a certain card.
// fromId is who told them, which may be a third player passing it on.
// If the listener can tell it's a lie, they trust the liar less.
function hearClaim(listener, aboutId, card, fromId) {
  const isFirstTime = !listener.memory.claims.some(
    claim => claim.aboutId === aboutId && claim.card === card);
  const canCatch = fromId === aboutId || CLAIMS.caughtByGossip;
  const told = getToldCards(listener, aboutId);
  // Was it true when they said it? After a swap, an honest answer can look wrong.
  const wasTrue = card === getPlayer(aboutId).knownCard;
  if (fromId === aboutId && arePartners(listener, getPlayer(aboutId))) {
    // The possessed expect each other to lie.
    listener.memory.claims.push({ day: game.day, aboutId: aboutId, card: card, fromId: fromId, wasTrue: wasTrue });
    return;
  }
  if (isFirstTime && canCatch && !wasTrue && isKnownLie(listener, aboutId, card)) {
    changeRelationship(listener.id, aboutId, RELATIONSHIP.caughtLying);
  } else if (fromId === aboutId && told.length > 0 && told[told.length - 1] !== card) {
    // They told this person a different number last time.
    changeRelationship(listener.id, aboutId, RELATIONSHIP.changedStory);
  }
  listener.memory.claims.push({ day: game.day, aboutId: aboutId, card: card, fromId: fromId, wasTrue: wasTrue });

  // A high card makes you a good partner for the door, so being believed wins
  // trust. It only counts when the claimer says it in person.
  if (isFirstTime && fromId === aboutId && !listener.isHuman && !isPossessedMode() &&
      isHighCard(card) && believesClaim(listener, aboutId, card)) {
    changeRelationship(listener.id, aboutId, RELATIONSHIP.believedHighCard);
  }
}

// Lists the cards a player has told this listener they hold, oldest first.
function getToldCards(listener, aboutId) {
  return listener.memory.claims
    .filter(claim => claim.aboutId === aboutId && claim.fromId === aboutId)
    .map(claim => claim.card);
}

// Is this card in the top half of the deck?
function isHighCard(card) {
  return card > average(getDeck());
}

// Does this AI believe that a player has the card they claim?
// Someone it really dislikes is never believed.
function believesClaim(ai, aboutId, card) {
  if (getRelationship(ai.id, aboutId) <= TALKS.distrustFrom) return false;
  return !isKnownLie(ai, aboutId, card) &&
         getClaimTrust(ai, aboutId, card) >= CLAIMS.believedFrom;
}

// Can this listener tell for certain that a player doesn't have this card?
// True if they've seen that player's real card and it's different, or if the
// number is in their own hand, in a hand they've seen, or already flipped.
function isKnownLie(listener, aboutId, card) {
  const about = getPlayer(aboutId);
  const seenCard = getSeenCard(listener, about);
  if (seenCard !== null) return seenCard !== card;
  return !getPossibleCards(listener).includes(card);
}

// The listener is shown the speaker's card, and trusts them more for it.
// The card may be forged, but the listener can't usually tell.
function seeCard(speaker, listener, outcome) {
  if (isObviousForgery(listener, outcome.card)) {
    changeRelationship(listener.id, speaker.id, RELATIONSHIP.caughtLying);
    return;
  }
  learnCard(listener, speaker.id, outcome.card);

  // No extra trust for showing someone the same card again. This talk has
  // already been recorded, so look for more than one.
  const timesShown = game.talks.filter(talk =>
    talk.speakerId === speaker.id && talk.listenerId === listener.id &&
    talk.outcome.type === "show" && talk.outcome.card === outcome.card).length;
  if (timesShown > 1 && !outcome.isReveal) return;

  // At the day 3 reveal it brings both of them closer.
  if (outcome.isReveal) {
    changeRelationship(speaker.id, listener.id, RELATIONSHIP.revealedTo);
  }

  changeRelationship(listener.id, speaker.id, RELATIONSHIP.showedCard);
  if (reactionClashes(speaker, outcome.card)) {
    changeRelationship(listener.id, speaker.id, RELATIONSHIP.fakedReaction);
  }
}

// Is a card they're being shown one that they hold themselves, or that has
// already been flipped?
function isObviousForgery(listener, card) {
  return card === listener.knownCard ||
    game.players.some(player => !player.alive && player.card === card);
}

// A player learns someone's real card without being shown it. If that person
// had told them a different number, they've been caught lying.
function discoverCard(viewer, target) {
  const wasLiedTo = viewer.memory.claims.some(claim =>
    claim.aboutId === target.id && claim.fromId === target.id && claim.card !== target.card && !claim.wasTrue);
  const alreadyKnew = getSeenCard(viewer, target) === target.card;   // old news
  if (wasLiedTo && !alreadyKnew) {
    changeRelationship(viewer.id, target.id, RELATIONSHIP.caughtLying);
    if (hasLiedInDeal(target.id, viewer.id)) changeRelationship(viewer.id, target.id, RELATIONSHIP.liedInDeal);
  }
  learnCard(viewer, target.id, target.card);
}

// --- Claiming an ability ---

// Decides which ability an AI says it has, or null if it has nothing to say.
// People who really have one tell the truth. Liars pretend to have Shield.
function chooseAbilityClaim(ai, listener) {
  if (listener.memory.abilityClaims[ai.id]) return null;   // already told them
  if (isPossessedMode()) return choosePossessedAbilityClaim(ai);
  if (ABILITIES[ai.ability].claimable && !ai.abilityUsed) return ai.ability;
  if (ai.ability === "shield") return null;   // it's used up, and everyone saw
  const lies = Math.random() >= PERSONALITIES[ai.personality].honesty;
  return lies ? "shield" : null;
}

// You give your ability away. The other person can really use it, and you can't
// any more. They play yours first, and their own waits until it's been used.
function giveAbility(giver, receiver) {
  const key = giver.ability;
  giver.abilityUsed = true;
  giver.gaveAbilityTo = receiver.id;
  const isPassive = ABILITIES[key].timing === "passive";
  if (isPassive && !receiver.abilityUsed) {
    receiver.spareAbilities.push(key);   // this kind works while it waits
  } else {
    if (!receiver.abilityUsed) receiver.spareAbilities.push(receiver.ability);
    receiver.ability = key;
    receiver.abilityUsed = false;
  }
  delete receiver.memory.abilityClaims[giver.id];
  giver.memory.abilityClaims[receiver.id] = key;
  changeRelationship(receiver.id, giver.id, RELATIONSHIP.gaveAbility);
}

// In the morning, anyone who has used their ability moves on to the next one
// they have. Passive ones stay where they are, because they work anyway.
function takeNextAbility(player) {
  const next = player.spareAbilities.find(key => ABILITIES[key].timing !== "passive");
  if (!player.abilityUsed || next === undefined) return;
  player.spareAbilities.splice(player.spareAbilities.indexOf(next), 1);
  player.ability = next;
  player.abilityUsed = false;
}

// Does this player have a passive ability that still works?
function hasPassive(player, key) {
  return (player.ability === key && !player.abilityUsed) || player.spareAbilities.includes(key);
}

// Uses up a passive ability.
function usePassive(player, key) {
  if (player.ability === key && !player.abilityUsed) player.abilityUsed = true;
  else player.spareAbilities.splice(player.spareAbilities.indexOf(key), 1);
}

// If you've bluffed about your ability, people may see through it in the evening.
function checkMyBluffs() {
  const human = getHuman();
  if (!human || !human.alive) return;
  for (const ai of alivePlayers().filter(player => !player.isHuman)) {
    const claim = ai.memory.abilityClaims[human.id];
    const isTrue = claim === human.ability && human.gaveAbilityTo === null;
    if (!claim || isTrue || Math.random() >= CHAT.bluffCaughtChance) continue;
    delete ai.memory.abilityClaims[human.id];
    changeRelationship(ai.id, human.id, RELATIONSHIP.caughtLying);
    game.scandals.push(`${ai.name} has worked out that you don't have the ${ABILITIES[claim].label} ` +
      `(${formatScore(RELATIONSHIP.caughtLying)} trust).`);
  }
}

// Does this AI believe that a player has a certain ability?
function believesAbility(ai, target, ability) {
  return ai.memory.abilityClaims[target.id] === ability && takesTheirWord(ai, target);
}

// Does this AI trust a player enough to believe what they say about their ability?
function takesTheirWord(ai, target) {
  const trust = CLAIMS.baseTrust + CLAIMS.perPoint * getRelationship(ai.id, target.id) +
    PERSONALITIES[ai.personality].claimTrust;
  return trust >= CLAIMS.believedFrom;
}

// --- Promises ---
// A promise means "I won't vote against you tonight". It lasts for one night.

// Finds today's promise from one player to another, if there is one.
function findPromiseToday(fromId, toId) {
  return game.promises.find(promise =>
    promise.day === game.day && promise.fromId === fromId && promise.toId === toId);
}

// Records a promise. Making the same one twice in a day does nothing extra.
function makePromise(speaker, listener) {
  if (findPromiseToday(speaker.id, listener.id)) return;
  const promise = { day: game.day, fromId: speaker.id, toId: listener.id, exposed: false };
  game.promises.push(promise);
  learnPromise(listener, promise);
}

// A player finds out about a promise, then compares it with what they know.
function learnPromise(listener, promise) {
  if (!listener.memory.promises.includes(promise)) listener.memory.promises.push(promise);
  compareNotes(listener, promise.fromId);
}

// Catches someone who promised their vote to this listener AND to others.
// They lose trust with everyone they promised, once per promise.
function compareNotes(listener, promiserId) {
  const known = listener.memory.promises.filter(promise =>
    promise.day === game.day && promise.fromId === promiserId);
  const promisedMe = known.some(promise => promise.toId === listener.id);
  if (!promisedMe || known.length < 2) return;

  for (const promise of known) {
    if (promise.exposed) continue;
    promise.exposed = true;
    changeRelationship(promise.toId, promiserId, RELATIONSHIP.doublePromise);
  }
}

// --- Pacts ---
// A pact means "I'll vote for this person with you tonight".

// Records a pact. A newer one between the same two people replaces it.
function makePact(speaker, listener, targetId) {
  game.pacts = game.pacts.filter(pact => !(pact.day === game.day &&
    pact.fromId === speaker.id && pact.toId === listener.id));
  game.pacts.push({ day: game.day, fromId: speaker.id, toId: listener.id, targetId: targetId });
}

// Returns tonight's pacts.
function getPactsToday() {
  return game.pacts.filter(pact => pact.day === game.day);
}

// Checks tonight's pacts against how people voted.
function settlePacts(votes) {
  for (const pact of getPactsToday()) {
    const theirVotes = votes.filter(vote => vote.voterId === pact.fromId);
    if (theirVotes.length === 0) continue;   // they were silenced, so it isn't their fault
    pact.kept = theirVotes.some(vote => vote.targetId === pact.targetId);
    changeRelationship(pact.toId, pact.fromId,
      pact.kept ? RELATIONSHIP.keptPact : RELATIONSHIP.brokenPact);
  }
}

// --- Gossip ---

// Picks something to pass on about a third player, or null if there is nothing.
// If aboutId is given, it has to be about that player.
function pickGossip(speaker, listener, aboutId) {
  // True if this player is alive and isn't part of the conversation.
  const isThird = id => getPlayer(id).alive && id !== speaker.id && id !== listener.id &&
    (aboutId === undefined || id === aboutId);
  const options = { claim: [], promise: [], suspicion: [] };

  for (const claim of speaker.memory.claims) {
    // Don't repeat a claim that the speaker knows the truth about.
    const about = getPlayer(claim.aboutId);
    if (isThird(about.id) && !hasSeenCard(speaker, about) &&
        getPossibleCards(speaker).includes(claim.card)) {
      options.claim.push({ kind: "claim", aboutId: claim.aboutId, card: claim.card });
    }
  }
  for (const promise of speaker.memory.promises) {
    if (promise.day === game.day && isThird(promise.fromId) && promise.toId !== listener.id) {
      options.promise.push({ kind: "promise", aboutId: promise.fromId, promise: promise });
    }
  }
  const rival = getRivalToName(speaker);
  if (rival && isThird(rival.id)) {
    options.suspicion.push({ kind: "suspicion", aboutId: rival.id });
  }

  // Choose the kind first, so that one juicy promise isn't drowned out by
  // a long list of card claims.
  const kinds = Object.keys(options).filter(kind => options[kind].length > 0);
  return kinds.length > 0 ? pickRandom(options[pickRandom(kinds)]) : null;
}

// Who someone warns others about: whoever they dislike most, or in Possessed
// mode, whoever they suspect.
function getRivalToName(speaker) {
  if (!isPossessedMode()) return getRival(speaker.id);
  if (speaker.isHuman) return null;
  const suspect = getMainSuspect(speaker);
  return suspect && suspect.points >= SUSPICION.suspectFrom ? suspect.player : null;
}

// A player is told something about a third player.
function hearGossip(speaker, listener, gossip) {
  if (gossip.kind === "claim") hearClaim(listener, gossip.aboutId, gossip.card, speaker.id);
  if (gossip.kind === "promise") learnPromise(listener, gossip.promise);
  if (gossip.kind === "suspicion") {
    // They only believe it if they like the speaker at least as much.
    const believes = getRelationship(listener.id, speaker.id) >=
                     getRelationship(listener.id, gossip.aboutId);
    if (believes) changeRelationship(listener.id, gossip.aboutId, RELATIONSHIP.suspicion);
    if (believes && isPossessedMode()) addDoubt(listener, gossip.aboutId, SUSPICION.gossip);
  }
}

// --- Your talks (the conversations themselves are in chat.js) ---

// Closes the conversation panel.
function closeTalk() {
  game.talkingToId = null;
  game.openMenu = null;
  game.tellAboutId = null;
}

// Does this player still have a forged card to use?
function hasForgedCard(player) {
  return player.ability === "forgedCard" && !player.abilityUsed;
}

// Decides what an AI shows when asked for its card. With a low card and a
// Forged card ability, it shows a high number that hasn't been flipped.
function chooseCardToShow(ai) {
  const options = getPossibleCards(ai).filter(isHighCard);
  if (!hasForgedCard(ai) || isHighCard(ai.card) || options.length === 0) {
    return { type: "show", card: ai.card };
  }
  ai.abilityUsed = true;
  return { type: "show", card: pickRandom(options), forged: true };
}

// Remembers what the other person said, so the day screen can show it.
function showReply(speaker, listener, outcome) {
  const ai = speaker.isHuman ? listener : speaker;
  // If they were the one speaking, their line was picked when the talk happened.
  const line = speaker.isHuman
    ? pickReplyLine(ai, outcome) : game.talks[game.talks.length - 1].line;
  game.reply = { fromId: ai.id, line: line };
}

// Are you only saying your card because this AI asked for it?
function askedForCard(ai, outcome) {
  const chat = game.chats[ai.id];
  return outcome.isDeal === true || Boolean(chat && chat.want && chat.want.type === "card");
}

// Picks how an AI replies to something you said.
// It runs after the outcome, so the AI has already taken in what you told it.
function pickReplyLine(ai, outcome) {
  const situations = {
    good: "replyGood", clash: "clash", promise: "replyPromise", show: "replyShow",
    pact: "replyAgreed", gift: "replyGift", usedAbility: "replyUsedAbility"
  };
  let situation = situations[outcome.type];

  const dislikesYou = getRelationship(ai.id, getHuman().id) <= TALKS.distrustFrom;
  if (outcome.type === "claim") {
    situation = believesClaim(ai, getHuman().id, outcome.card)
      ? "replyBelieved" : "replyDoubted";
    const told = getToldCards(ai, getHuman().id);
    if (told.length > 1 && told[told.length - 2] !== outcome.card) situation = "replyChangedStory";
    // They hold that card themselves, or have seen it in someone else's hand.
    if (isKnownLie(ai, getHuman().id, outcome.card)) situation = "replyImpossible";
    else if (dislikesYou) situation = askedForCard(ai, outcome) ? "replyStillWary" : "replyDistrust";
  }
  if (outcome.type === "show") {
    if (reactionClashes(getHuman(), outcome.card)) situation = "replyShowPlayed";
    if (isObviousForgery(ai, outcome.card)) situation = "replyForged";
  }
  if (outcome.type === "abilityClaim") {
    situation = believesAbility(ai, getHuman(), outcome.ability)
      ? "replyAbilityBelieved" : "replyAbilityDoubted";
  }
  return fillLine(situation, {
    card: outcome.card,
    ability: outcome.ability ? ABILITIES[outcome.ability].label : "",
    other: outcome.type === "pact" ? getPlayer(outcome.targetId).name : ""
  }, ai, false);
}

// Ends your day: the AIs finish talking and you see the evening summary.
function endDay() {
  finishChat();
  if (game.approach) {   // somebody stops you first
    game.approach.endsDay = true;
    render();
    return;
  }
  finishDay();
  game.screen = "evening";
  game.hostLine = { screen: "evening", text: hostSays("callVote") };
  render();
}

// --- End of the day ---

// Returns today's talks. The day 3 reveal is listed separately, by getReveals().
function getTalksToday() {
  return game.talks.filter(talk => talk.day === game.day && !talk.outcome.isReveal);
}

// Anyone who spent all their talks on one person annoys that person's enemies.
function applyRivalTalks() {
  const annoyed = [];   // work them all out first, so the order doesn't matter
  for (const talker of alivePlayers()) {
    const partners = getTalkPartners(talker);
    if (partners.length < TALKS.perDay) continue;
    const friendId = partners[0];
    if (!partners.every(id => id === friendId)) continue;

    for (const other of alivePlayers()) {
      const rival = getRival(other.id);
      if (other.id !== talker.id && rival && rival.id === friendId) {
        annoyed.push({ fromId: other.id, toId: talker.id });
      }
    }
  }
  for (const pair of annoyed) {
    changeRelationship(pair.fromId, pair.toId, RELATIONSHIP.talkedToRival);
  }
}

// Lists who a player started talks with today. Someone can be there twice.
function getTalkPartners(talker) {
  if (talker.isHuman) return game.partnersToday;
  return getTalksToday().filter(talk => talk.starterId === talker.id)
    .map(talk => talk.listenerId);
}

// Counts today's talks between each pair of players, busiest pair first.
// Returns a list like [{ idA, idB, count }].
function getTalkPairs() {
  const pairs = [];
  for (const talk of getTalksToday()) {
    const idA = Math.min(talk.speakerId, talk.listenerId);
    const idB = Math.max(talk.speakerId, talk.listenerId);
    const pair = pairs.find(pair => pair.idA === idA && pair.idB === idB);
    if (pair) pair.count++;
    else pairs.push({ idA: idA, idB: idB, count: 1 });
  }
  return pairs.sort((a, b) => b.count - a.count);
}

// Sometimes one of your allies gives you a tip. Returns null if not.
function pickTip() {
  const human = getHuman();
  if (!human || !human.alive || Math.random() >= TALKS.tipChance) return null;
  const allies = getAllies(human.id);
  if (allies.length === 0) return null;

  const ally = pickRandom(allies);
  const lines = [];
  const rival = getRivalToName(ally);
  if (rival && !rival.isHuman) lines.push(fillLine("tipDistrust", { other: rival.name }, ally, false));

  const busiest = getTalkPairs().find(pair =>
    pair.count > 1 && ![pair.idA, pair.idB].some(id => id === human.id || id === ally.id));
  if (busiest) {
    lines.push(fillLine("tipTalked",
      { other: getPlayer(busiest.idA).name, third: getPlayer(busiest.idB).name }, ally, false));
  }
  return lines.length > 0 ? { fromId: ally.id, line: pickRandom(lines) } : null;
}

// --- Dialogue ---

// Picks what someone says: a line for the situation, sometimes one that only
// their personality uses. Then it adds their tell and fills in the gaps.
function fillLine(situation, values, speaker, isLying) {
  // Possessed mode has its own lines for some situations.
  const modeLines = isPossessedMode() ? POSSESSED_LINES[situation] : undefined;
  const ownLines = (PERSONALITY_LINES[speaker.personality][situation] || [])
    .filter(line => game.day > 1 || !NOT_ON_DAY_ONE.includes(line));
  const useOwn = !modeLines && ownLines.length > 0 && Math.random() < PERSONALITY_LINE_CHANCE;
  let line = pickFreshLine(modeLines || (useOwn ? ownLines : LINES[situation]));
  if (showsTell(speaker, situation, isLying)) line = addTell(line, situation, speaker.tell);
  return fillGaps(line, values, speaker);
}

// Replaces the gaps in a line, such as {card}, with real values.
function fillGaps(line, values, speaker) {
  const allValues = { name: speaker.name, you: game.humanName || DEFAULT_NAME, ...values };
  for (const key of Object.keys(allValues)) {
    line = line.replaceAll("{" + key + "}", allValues[key]);
  }
  return line;
}

// Picks a random line, avoiding ones used recently if it can.
function pickFreshLine(lines) {
  const fresh = lines.filter(line => !game.recentLines.includes(line));
  const line = pickRandom(fresh.length > 0 ? fresh : lines);
  game.recentLines.push(line);
  if (game.recentLines.length > LINE_MEMORY) game.recentLines.shift();
  return line;
}

// Picks what the host says at a moment, which is a key from HOST_LINES in data.js.
// fills is what goes in the gaps, like { name: "Ruth", card: 4 }. If you leave it
// out, they're your name and your card.
function hostSays(moment, fills = {}) {
  const lines = HOST_LINES[moment];
  const unheard = lines.filter(line => !game.hostMemory.includes(line));
  // If you've heard them all lately, use the one from longest ago.
  const line = unheard.length > 0 ? pickRandom(unheard) : game.hostMemory.find(old => lines.includes(old));
  // Move this line to the end of the list, and forget the oldest if it's too long.
  game.hostMemory = [...game.hostMemory.filter(old => old !== line), line].slice(-LINE_MEMORY);

  const human = getHuman();
  const yours = { name: game.humanName || DEFAULT_NAME, card: human.knownCard };
  return fillGaps(line, { ...yours, ...fills }, human);
}

// Decides whether someone's tell shows this time.
function showsTell(speaker, situation, isLying) {
  const tell = TELLS[speaker.tell];
  // Some tells show up in claims, and the others in small talk.
  const claims = ["claim", "abilityClaim", "show"];
  const smallTalk = ["greetingLiked", "greetingNeutral", "greetingDisliked",
    "good", "replyGood", "replyFlat", "replyWontSay"];
  const fits = tell.when === "lying" ? claims : smallTalk;
  if (!fits.includes(situation)) return false;

  const hasBadCard = isPossessedMode() ? speaker.isPossessed : getCardThird(speaker.knownCard) === "low";
  const isGuilty = tell.when === "lying" ? isLying : hasBadCard;
  return Math.random() < (isGuilty ? TELL_CHANCES.shows : TELL_CHANCES.falseAlarm);
}

// Changes a line to show a tell: a different line, or an extra sentence.
function addTell(line, situation, tellKey) {
  const tell = TELLS[tellKey];
  if (tell.replace) return pickRandom(tell.replace[situation]);

  const extra = pickRandom(tell.add);
  // Put it inside the closing quote mark, or start a new quote after narration.
  return line.endsWith('"') ? `${line.slice(0, -1)} ${extra}"` : `${line} "${extra}"`;
}

// Picks what someone says when you walk up to them.
function pickGreeting(ai) {
  const feeling = getRelationship(ai.id, getHuman().id);
  if (arePartners(ai, getHuman())) return fillLine("greetingPartner", {}, ai, false);
  const situations = {
    liked: "greetingLiked", neutral: "greetingNeutral", disliked: "greetingDisliked"
  };
  return fillLine(situations[getMood(feeling)], {}, ai, false);
}

// Is this AI telling you something false?
function isLie(speaker, outcome) {
  if (outcome.type === "claim") return outcome.card !== speaker.card;
  if (outcome.type === "abilityClaim") return outcome.ability !== speaker.ability;
  return outcome.forged === true;
}

// Picks what an AI says to you, to match what happened in the talk.
function pickTalkLine(speaker, outcome) {
  const values = {};
  let situation = outcome.type;
  if (outcome.type === "refused") {
    situation = outcome.isAboutCard ? "replyWontSay"
      : outcome.isAboutAbility ? "replyWontSayAbility" : "replyRefused";
  }
  if (outcome.type === "trouble") situation = outcome.answer;   // a key from LINES
  if (outcome.isHonest) situation = outcome.isUsed ? "replyAbilityUsed" : "replyAbility";
  const simple = { nothing: "replyNothing", plan: "replyPlan", noPlan: "replyNoPlan",
    pact: "replyPact", noPact: "replyNoPact",
    alliance: "replyAlliance", noAlliance: "replyNoAlliance" };
  if (simple[outcome.type]) situation = simple[outcome.type];
  if (outcome.type === "noPact" && !outcome.isProtecting) {
    situation = outcome.isThinking ? "replyThinking" : "replyNoPactUnsure";
  }
  if (outcome.type === "claim" && arePartners(speaker, getHuman())) situation = "claimPartner";
  if (outcome.isHelp) situation = "troubleHelp";
  if (outcome.targetId !== undefined) values.other = getPlayer(outcome.targetId).name;
  if (outcome.type === "claim" || outcome.type === "show") values.card = outcome.card;
  if (outcome.type === "abilityClaim") values.ability = ABILITIES[outcome.ability].label;
  if (outcome.type === "gossip") {
    const gossip = outcome.gossip;
    values.other = getPlayer(gossip.aboutId).name;
    if (gossip.kind === "claim") {
      situation = "gossipClaim";
      values.card = gossip.card;
    }
    if (gossip.kind === "promise") {
      situation = "gossipPromise";
      const toId = gossip.promise.toId;
      values.third = toId === speaker.id ? "me" : getPlayer(toId).name;
    }
    if (gossip.kind === "suspicion") situation = "gossipSuspicion";
  }
  return fillLine(situation, values, speaker, isLie(speaker, outcome));
}

// Leaves the evening screen. If you have an ability to use, you choose first.
function goToVote() {
  closeRequests();
  if (canUseNightAbility(getHuman())) {
    game.screen = "night";
    render();
  } else {
    startVote();
  }
}

// Uses your ability, or saves it if you pass false. Then the vote starts.
// targetId is who to use it on, or null if it doesn't need a target.
function decideMyAbility(useIt, targetId) {
  if (useIt) useAbility(getHuman(), targetId === null ? null : getPlayer(targetId));
  startVote();
}

// The AIs use their abilities, then you see the vote screen.
function startVote() {
  runAiAbilities();
  chooseTargets();
  showPlays(game.nightNotes, "vote");
}

// Shows ability plays one at a time, then moves on to the next screen.
// next: "vote" or "reading"
function showPlays(notes, next) {
  game.plays = { notes: [...notes], shown: 0, next: next };
  nextPlay();
}

// Shows the next ability play, or moves on if that was the last one.
function nextPlay() {
  const plays = game.plays;
  if (plays.shown < plays.notes.length) {
    plays.shown++;
    game.screen = "plays";
    playSound("creak");
    render();
  } else if (plays.next === "vote") {
    game.screen = "vote";
    render();
  } else {
    showReading(planReading(game.lastNight.votes, game.lastNight.savedIds));
  }
}

// ---------------------------------------------------------------
// 6. ABILITIES
// ---------------------------------------------------------------

// Can this player use a night ability tonight?
function canUseNightAbility(player) {
  const ability = ABILITIES[player.ability];
  return player.alive && ability.timing === "night" &&
         !player.abilityUsed;
}

// Writes down something an ability did. Public notes are seen by everyone.
// The others are only written when they're about you.
//   ability: a key from ABILITIES
//   card:    a card to show with it, if there is one
function addNote(text, isPublic, ability, card = null) {
  game.nightNotes.push({ text: text, isPublic: isPublic, ability: ability, card: card });
}

// Uses a night ability. This is the only way abilities happen, for you and for
// the AIs. target is null for abilities that don't need one.
function useAbility(user, target) {
  user.abilityUsed = true;
  const key = user.ability;

  // A mirror turns the ability back on whoever used it.
  const isReflected = target !== null && hasPassive(target, "mirror");
  if (isReflected) {
    usePassive(target, "mirror");
    if (user.isHuman) addNote(`${target.name} has the Mirror. Your ability bounced back.`, false, "mirror");
    if (target.isHuman) addNote(`Your Mirror turned ${user.name}'s ${ABILITIES[key].label} back on them.`, false, "mirror");
    [user, target] = [target, user];
  }

  if (key === "peek") usePeek(user, target);
  if (key === "swap" && !isReflected) useSwap(user, target);   // a reflected swap does nothing
  if (key === "doubleVote") useDoubleVote(user);
  if (key === "eavesdrop") useEavesdrop(user, target);
  if (key === "expose") useExpose(user, target);
  if (key === "silence") useSilence(user, target);
  if (key === "reshuffle") useReshuffle(user);
  if (key === "lantern") useLantern(user, target);
  if (key === "oldFile") useOldFile(user, target);
  if (key === "salt") useSalt(user, target);
  if (key === "exorcism") useExorcism(user, target);
  if (key === "pinnedNote") usePinnedNote(user, target);
}

// Double vote: the user's vote counts twice tonight.
function useDoubleVote(user) {
  game.doubleVoterIds.push(user.id);
  addNote(user.isHuman ? "Your vote counts twice tonight."
    : "Someone's vote counts twice tonight. They haven't said who.", true, "doubleVote");
}

// Peek: the user sees the target's card.
function usePeek(user, target) {
  discoverCard(user, target);
  if (user.isHuman) addNote(`You peeked at ${target.name}'s card. It's the ${target.card}.`, false, "peek", target.card);
}

// Swap: the two cards change places. The target only notices in the morning. Then
// they know who did it, and which card that person has now. Anyone who had seen either card now believes the wrong thing.
function useSwap(user, target) {
  [user.card, target.card] = [target.card, user.card];
  user.knownCard = user.card;
  target.swappedById = user.id;   // they work it out in the morning
  learnCard(user, target.id, target.card);
  forgetClaims(user, target.id);
  if (user.isHuman) {
    addNote(`You swapped with ${target.name}. You now have the ${user.card}, ` +
      `and they have the ${target.card}.`, false, "swap", user.card);
  }
}

// What anyone said about this player's card was about the one they had before.
function forgetClaims(viewer, aboutId) {
  viewer.memory.claims = viewer.memory.claims.filter(claim => claim.aboutId !== aboutId);
}

// Eavesdrop: the user finds out about every promise the target has made.
// Today's promises count for comparing notes, like any they hear about.
function useEavesdrop(user, target) {
  const made = game.promises.filter(promise => promise.fromId === target.id);
  for (const promise of made) learnPromise(user, promise);
  if (user.isHuman) {
    const list = made.map(promise => `${getPlayer(promise.toId).name} (day ${promise.day})`);
    addNote(list.length > 0
      ? `${target.name} has promised their vote to: ${list.join(", ")}.`
      : `${target.name} hasn't promised anything to anyone.`, false, "eavesdrop");
  }
}

// Expose: everyone sees the target's card, with the same fallout as a flip.
function useExpose(user, target) {
  for (const viewer of alivePlayers()) {
    if (viewer.id === target.id) continue;
    discoverCard(viewer, target);
    if (reactionClashes(target, target.card)) {
      changeRelationship(viewer.id, target.id, RELATIONSHIP.fakedReaction);
    }
  }
  const liars = findLiars(target);
  punishLiars(liars, target.card);

  const lies = liars.map(liar =>
    ` ${liar.name} claimed the ${target.card}. ${liar.isHuman ? "They know you lied." : "That was a lie."}`);
  addNote(`${user.isHuman ? "You" : "Someone"} exposed ${target.isHuman ? "you" : target.name}. ` +
    `Everyone sees the ${target.card}.${lies.join("")}`, true, "expose", target.card);
}

// Silence: the target can't vote tonight.
function useSilence(user, target) {
  game.silencedIds.push(target.id);
  addNote(`${user.isHuman ? "You" : "Someone"} silenced ${target.isHuman ? "you" : target.name}. ` +
    `${target.isHuman ? "You" : "They"} can't vote tonight.`, true, "silence");
}

// Reshuffle: everyone still here gets a new card. Anything known or claimed
// about the old ones no longer means anything.
function useReshuffle(user) {
  const players = alivePlayers();
  const cards = shuffle(players.map(player => player.card));
  players.forEach((player, index) => {
    player.card = cards[index];
    player.knownCard = cards[index];
    player.lieCard = null;
    player.memory.claims = [];
    player.memory.seen = {};
    player.memory.refused = [];
  });
  for (const talk of game.talks) talk.isStale = true;
  game.reshuffled = true;
  const human = getHuman();
  addNote(`${user.isHuman ? "You" : "Someone"} had the cards collected and dealt again. Everyone has a new one.` +
    (human.alive ? ` Yours is the ${human.card}.` : ""), true, "reshuffle", human.alive ? human.card : null);
}

// Every AI with a night ability decides whether to use it.
function runAiAbilities() {
  for (const ai of shuffle(alivePlayers().filter(player => !player.isHuman))) {
    if (!canUseNightAbility(ai)) continue;
    const choice = chooseAbilityUse(ai);
    if (choice) useAbility(ai, choice.target);
  }
}

// Decides how an AI uses its night ability. Returns { target }, or null to
// save it for later.
function chooseAbilityUse(ai) {
  if (isPossessedMode()) return choosePossessedAbilityUse(ai);
  // Anyone who might have the Mirror is left alone.
  const others = alivePlayers().filter(player =>
    player.id !== ai.id && !believesAbility(ai, player, "mirror"));
  const rival = getRival(ai.id);
  const hasEnemy = rival !== null &&
    getRelationship(ai.id, rival.id) <= ABILITY_NUMBERS.hostileFrom;
  const holdsLowCard = getCardThird(ai.card) === "low";

  if (ai.ability === "peek") {
    // Look at whoever it knows least about.
    const unseen = others.filter(player => !hasSeenCard(ai, player));
    const unknown = unseen.filter(player => estimateCard(ai, player).isGuess);
    const options = unknown.length > 0 ? unknown : unseen;
    return options.length > 0 ? { target: pickRandom(options) } : null;
  }
  if (ai.ability === "swap" && holdsLowCard) {
    // Take the best card it knows about, but not from an ally.
    let best = null;
    for (const player of others) {
      if (areAllied(ai.id, player.id)) continue;
      const card = getLikelyCard(ai, player);
      if (card !== null && isHighCard(card) && (best === null || card > best.card)) {
        best = { player: player, card: card };
      }
    }
    return best ? { target: best.player } : null;
  }
  if (ai.ability === "eavesdrop") {
    // Check up on someone who promised it their vote today.
    const promisers = others.filter(player => findPromiseToday(player.id, ai.id));
    return promisers.length > 0 ? { target: pickRandom(promisers) } : null;
  }
  if (ai.ability === "doubleVote" && hasEnemy) return { target: null };
  if (ai.ability === "reshuffle" && holdsLowCard) return { target: null };
  if ((ai.ability === "silence" || ai.ability === "expose") && hasEnemy && others.includes(rival)) {
    return { target: rival };
  }
  return null;
}

// The card this AI is fairly sure someone has: seen, or claimed and believed.
// Returns null if it has no idea.
function getLikelyCard(ai, target) {
  const seenCard = getSeenCard(ai, target);
  if (seenCard !== null) return seenCard;
  const claims = getUsableClaims(ai, target.id);
  if (claims.length === 0) return null;
  const claimed = claims[claims.length - 1].card;
  return believesClaim(ai, target.id, claimed) ? claimed : null;
}

// ---------------------------------------------------------------
// 7. THE NIGHT: VOTING
// ---------------------------------------------------------------

// Counts the votes. Returns an object like { playerId: numberOfVotes }.
function countVotes(votes) {
  const counts = {};
  for (const vote of votes) {
    const weight = game.doubleVoterIds.includes(vote.voterId) ? ABILITY_NUMBERS.doubleVoteWeight : 1;
    counts[vote.targetId] = (counts[vote.targetId] || 0) + weight;
  }
  return counts;
}

// Returns the ids of everyone who got the highest number of votes.
// More than one id means the vote was tied.
function findMostVoted(counts) {
  if (Object.keys(counts).length === 0) return [];
  const highest = Math.max(...Object.values(counts));
  return Object.keys(counts)
    .filter(id => counts[id] === highest)
    .map(Number);   // object keys are text, so turn them back into numbers
}

// Votes are public, so they change how people feel about each other.
function applyVoteFeelings(votes) {
  for (const vote of votes) {
    // The player who was voted for resents the voter.
    changeRelationship(vote.targetId, vote.voterId, RELATIONSHIP.votedForMe);

    // Players who voted for the same person like each other a bit more.
    // Each pair comes up twice in these loops, once for each direction.
    for (const other of votes) {
      if (other.voterId !== vote.voterId && other.targetId === vote.targetId) {
        changeRelationship(vote.voterId, other.voterId, RELATIONSHIP.votedTogether);
      }
    }
  }
}

// Did the speaker falsely say they had this card? Showing a forged one counts too.
// If it was true when they said it, and they've been swapped since, it's no lie.
function isLieAbout(talk, card) {
  const outcome = talk.outcome;
  const isClaim = outcome.type === "claim" || outcome.forged === true;
  return isClaim && outcome.card === card && !talk.wasTrue && !talk.isStale;
}

// Finds every other living player who has claimed the card this player turned
// out to have. They've all been caught out.
function findLiars(holder) {
  return alivePlayers().filter(player => player.id !== holder.id &&
    game.talks.some(talk => talk.speakerId === player.id && isLieAbout(talk, holder.card)));
}

// Did this player lie about their card to get something out of the listener?
function hasLiedInDeal(liarId, listenerId) {
  return game.talks.some(talk => talk.speakerId === liarId && talk.listenerId === listenerId &&
    talk.outcome.isDeal && !talk.wasTrue && !talk.isStale && talk.outcome.type !== "wontSay");
}

// Anyone the liar told in person trusts them less. People who only heard it
// as gossip let it go, so one lie doesn't turn the whole room against you.
function punishLiars(liars, card) {
  for (const liar of liars) {
    for (const other of alivePlayers()) {
      if (other.id === liar.id) continue;
      const wasTold = game.talks.some(talk => talk.speakerId === liar.id &&
        talk.listenerId === other.id && isLieAbout(talk, card));
      if (!wasTold) continue;
      changeRelationship(other.id, liar.id, RELATIONSHIP.exposedByFlip);
      if (hasLiedInDeal(liar.id, other.id)) changeRelationship(other.id, liar.id, RELATIONSHIP.liedInDeal);
    }
  }
}

// Checks today's promises against how people voted.
function settlePromises(votes) {
  for (const promise of game.promises) {
    // Double promises have already been punished.
    if (promise.day !== game.day || promise.exposed) continue;

    // Someone who was silenced never voted, so they kept their word.
    const broken = votes.some(vote =>
      vote.voterId === promise.fromId && vote.targetId === promise.toId);
    changeRelationship(promise.toId, promise.fromId,
      broken ? RELATIONSHIP.brokenPromise : RELATIONSHIP.keptPromise);
  }
}

// Can this player still play a Shield?
function canPlayShield(player) {
  return player.alive && player.ability === "shield" && !player.abilityUsed;
}

// Everyone with a Shield decides whether to play it, now that the votes are in.
// Nobody has heard them yet. It can be played on yourself or on someone else.
// Returns the ids of everyone who was saved.
//   humanSavesId: who you're playing yours on, or null to keep it
function playShields(votes, humanSavesId) {
  const savedIds = [];
  const play = (player, saved) => {
    // Somebody always goes, and one Shield is enough for anyone.
    if (savedIds.length >= alivePlayers().length - 1 || savedIds.includes(saved.id)) return;
    player.abilityUsed = true;
    savedIds.push(saved.id);
    const isOwn = player === saved;
    const who = player.isHuman ? `You played your Shield${isOwn ? "" : ` on ${saved.name}`}`
      : `${player.name} played a Shield${isOwn ? "" : ` on ${saved.isHuman ? "you" : saved.name}`}`;
    addNote(`${who}. Votes for ${saved.isHuman ? "you" : saved.name} don't count tonight.`, true, "shield");
    if (!isOwn) changeRelationship(saved.id, player.id, RELATIONSHIP.savedMe);
    // Everyone now knows who had it, and that it's used up.
    for (const other of game.players) delete other.memory.abilityClaims[player.id];
  };

  if (humanSavesId !== null && canPlayShield(getHuman())) play(getHuman(), getPlayer(humanSavesId));
  for (const ai of shuffle(alivePlayers().filter(player => !player.isHuman && canPlayShield(player)))) {
    // AIs have a good sense of when they're in danger, but not a perfect one.
    const isTarget = votes.some(vote => vote.targetId === ai.id);
    const topIds = findTop(votes, savedIds);
    const isInDanger = topIds.includes(ai.id);
    const chance = isInDanger ? ABILITY_NUMBERS.shieldSense : isTarget ? ABILITY_NUMBERS.shieldPanic : 0;
    if (Math.random() < chance) {
      play(ai, ai);
      continue;
    }
    // If they're safe themselves, they may save a friend.
    const votedFor = votes.filter(vote => vote.voterId === ai.id).map(vote => vote.targetId);
    const friendId = topIds.find(id => !votedFor.includes(id) && isWorthSaving(ai, id));
    if (!isInDanger && friendId !== undefined && Math.random() < ABILITY_NUMBERS.shieldFriend) {
      play(ai, getPlayer(friendId));
    }
  }
  return savedIds;
}

// Would this AI use its Shield on someone else? Only for an ally it likes, or a
// very good friend.
function isWorthSaving(ai, id) {
  const feeling = getRelationship(ai.id, id);
  return feeling >= ABILITY_NUMBERS.shieldFriendFrom ||
    (inSameAlliance(ai.id, id) && feeling >= ABILITY_NUMBERS.shieldAllyFrom);
}

// Counts the votes and finds who got the most, leaving out anyone who played a
// Shield. Returns a list of ids. More than one means a tie.
function findTop(votes, savedIds) {
  return findMostVoted(countVotes(votes.filter(vote => !savedIds.includes(vote.targetId))));
}

// Everyone votes. If one person is out in front they're taken; if it's a tie,
// game.lastNight.takenId stays null and runRevote() comes next.
// humanTargetId is who you clicked, or null if you can't vote.
// shieldForId is who you're playing your Shield on, or null.
function startNight(humanTargetId, shieldForId = null) {
  const votes = [];
  for (const voter of alivePlayers()) {
    if (game.silencedIds.includes(voter.id)) continue;
    if (!voter.isHuman) votes.push(pickAiVote(voter));
    else if (humanTargetId !== null) votes.push({ voterId: voter.id, targetId: humanTargetId });
  }

  const savedIds = playShields(votes, shieldForId);
  const topIds = findTop(votes, savedIds);
  game.lastNight = {
    votes: votes,
    peopleCount: alivePlayers().length,   // how many sat down to vote
    revotes: [],                // the second vote, if there was a tie
    tiedIds: topIds.length > 1 ? topIds : [],
    wasPicked: false,           // true if the second vote tied too, so the voice picked
    savedIds: savedIds,         // who was saved by a Shield
    doubleVoterIds: game.doubleVoterIds,
    takenId: null,
    liarIds: []
  };

  if (topIds.length === 1) finishNight(topIds[0]);
  if (topIds.length === 0) {
    // No votes left to count, so it could be anyone who wasn't saved.
    finishNight(pickRandom(alivePlayers().filter(player => !savedIds.includes(player.id))).id);
  }
}

// Returns everyone who can take part in the second vote: not the tied players,
// and not anyone who has been silenced.
function getRevoters() {
  return alivePlayers().filter(player => !game.lastNight.tiedIds.includes(player.id) &&
    !game.silencedIds.includes(player.id));
}

// The second vote, only between the tied players. If it ties again, they draw.
function runRevote(humanTargetId) {
  const night = game.lastNight;
  for (const voter of getRevoters()) {
    if (!voter.isHuman) night.revotes.push(pickRevote(voter, night.tiedIds));
    else if (humanTargetId !== null) night.revotes.push({ voterId: voter.id, targetId: humanTargetId });
  }
  const topIds = findMostVoted(countVotes(night.revotes));
  if (topIds.length === 1) finishNight(topIds[0]);
  else pickLeastTrusted();
}

// An AI's second vote: whichever tied player it wants gone most.
function pickRevote(voter, tiedIds) {
  const scores = tiedIds.map(id => scoreVote(voter, getPlayer(id)));
  const highest = Math.max(...scores.map(score => score.total));
  const chosen = pickRandom(scores.filter(score => score.total === highest));
  return { voterId: voter.id, targetId: chosen.targetId, reason: findVoteReason(chosen, scores) };
}

// The last resort: the voice picks whoever the others trust the least. It can be
// anyone, tied or not, unless a Shield saved them tonight. It's only chance if
// people are trusted exactly the same.
function pickLeastTrusted() {
  const night = game.lastNight;
  const ids = alivePlayers().map(player => player.id).filter(id => !night.savedIds.includes(id));
  const trust = ids.map(getTrustFromOthers);
  const lowest = Math.min(...trust);
  night.wasPicked = true;
  finishNight(pickRandom(ids.filter((id, index) => trust[index] === lowest)));
}

// How much everyone else still here trusts someone, on average.
function getTrustFromOthers(id) {
  const others = alivePlayers().filter(player => player.id !== id);
  return average(others.map(other => getRelationship(other.id, id)));
}

// Someone is taken, and everyone reacts to how the votes went.
function finishNight(takenId) {
  const night = game.lastNight;
  const taken = getPlayer(takenId);
  taken.alive = false;
  removeTaken(takenId);
  night.takenId = takenId;

  // Second votes count too, unless it was the same person again.
  const allVotes = [...night.votes, ...night.revotes.filter(again => !night.votes.some(
    vote => vote.voterId === again.voterId && vote.targetId === again.targetId))];
  game.nights.push({ day: game.day, votes: allVotes, takenId: takenId, wasRed: taken.isPossessed });
  night.lastWord = playLastWord(taken, allVotes);
  applyVoteFeelings(allVotes);
  settlePromises(allVotes);
  settlePacts(allVotes);

  const liars = findLiars(taken);
  punishLiars(liars, taken.card);
  night.liarIds = liars.map(liar => liar.id);
}

// Runs a whole night at once, without showing it. You don't get a second vote.
function runNight(humanTargetId) {
  startNight(humanTargetId);
  if (game.lastNight.takenId === null) runRevote(null);
}

// Runs when you click a name on the vote screen.
// Also used with null when you are out and only watching.
function castVote(humanTargetId) {
  game.myVote = humanTargetId;
  if (canPlayShield(getHuman())) {
    game.screen = "shield";
    render();
  } else {
    closeVote(null);
  }
}

// The votes are in, and you've decided whether to play your Shield if you have
// one, and on who. Shows any Shields that were played, then the votes are read out.
function closeVote(shieldForId) {
  startNight(game.myVote, shieldForId);
  showPlays(game.nightNotes.filter(note => note.ability === "shield"), "reading");
}

// Runs when you click a name in the second vote, or with null if you can't vote.
function castRevote(humanTargetId) {
  runRevote(humanTargetId);
  showReading(planReading(game.lastNight.revotes, []));
}

// Shows a set of votes being read out.
function showReading(reading) {
  game.reading = reading;
  game.screen = "reading";
  render();
  waitForNextVote();
}

// --- Reading the votes out ---

// Decides the order the votes are read in, to keep you guessing. Like on TV,
// the reading only stops once the votes still unread couldn't change the result.
// Returns the state for the reading screen.
function planReading(votes, savedIds) {
  const night = game.lastNight;
  const counts = countVotes(votes);
  const standing = Object.keys(counts).map(Number).filter(id => !savedIds.includes(id));
  const topIds = findMostVoted(Object.fromEntries(standing.map(id => [id, counts[id]])));
  // Votes thrown out by a Shield are read first, so nobody knows what's left.
  const voidIds = Object.keys(counts).map(Number).filter(id => savedIds.includes(id))
    .flatMap(id => Array(counts[id]).fill(id));
  const unread = Object.fromEntries(standing.map(id => [id, counts[id]]));
  // Who the last vote is for: whoever has the most, or one of them if it's a tie.
  const lastId = topIds.length > 0 ? pickRandom(topIds) : null;
  if (lastId !== null) unread[lastId]--;

  // Keep reading whoever has had the fewest read so far, so it stays close.
  let ballots = [];
  while (Object.values(unread).some(count => count > 0)) {
    const readSoFar = id => ballots.filter(ballotId => ballotId === id).length;
    const options = Object.keys(unread).map(Number).filter(id => unread[id] > 0);
    const fewest = Math.min(...options.map(readSoFar));
    const next = pickRandom(options.filter(id => readSoFar(id) === fewest));
    ballots.push(next);
    unread[next]--;
  }
  if (lastId !== null) ballots.push(lastId);
  ballots = [...shuffle(voidIds), ...ballots];

  // Stop at the first moment when it's certain, with the deciding vote last.
  if (topIds.length === 1) {
    const total = ballots.length;
    let read = 1;
    while (!isSettled(ballots.slice(0, read), lastId, savedIds, total - read)) read++;
    ballots = ballots.slice(0, read);
    ballots.splice(ballots.lastIndexOf(lastId), 1);
    ballots.push(lastId);
  }
  // The papers that didn't need reading, because it was already decided.
  const leftOver = Object.keys(counts).map(Number).flatMap(id =>
    Array(counts[id] - ballots.filter(ballotId => ballotId === id).length).fill(id));

  // What happens when it's over.
  let verdict = "decided";
  if (votes === night.votes && night.tiedIds.length > 0) {
    verdict = getRevoters().length > 0 ? "revote" : "stuck";
  } else if (night.wasPicked) verdict = "stillTied";
  else if (lastId === null) verdict = "none";
  const reading = makeReading("votes", ballots, verdict);
  reading.leftOver = leftOver;
  reading.countNote = describeVoteCount(votes);
  return reading;
}

// Is it certain who is going? Only if they'd still be ahead of everyone even if
// all the unread votes were for the same other person.
function isSettled(readIds, leaderId, savedIds, unreadCount) {
  const countFor = id => readIds.filter(readId => readId === id).length;
  const rivals = readIds.filter(id => id !== leaderId && !savedIds.includes(id));
  return countFor(leaderId) > Math.max(0, ...rivals.map(countFor)) + unreadCount;
}

// Explains how many papers there are, in case it isn't one for each person.
function describeVoteCount(votes) {
  const night = game.lastNight;
  const papers = Object.values(countVotes(votes)).reduce((sum, count) => sum + count, 0);
  const parts = [`${night.peopleCount} people, ${papers} vote${papers === 1 ? "" : "s"}.`];
  if (votes === night.revotes) parts.push("The tied players can't vote.");
  const doubled = votes.filter(vote => night.doubleVoterIds.includes(vote.voterId));
  if (doubled.length > 0) {
    const isYours = doubled.some(vote => getPlayer(vote.voterId).isHuman);
    const others = doubled.length - (isYours ? 1 : 0);
    if (isYours) parts.push("Your vote counted twice.");
    if (others === 1) parts.push(`Somebody${isYours ? " else" : ""}'s vote counted twice.`);
    if (others > 1) parts.push(`${others} ${isYours ? "other " : ""}people's votes counted twice.`);
  }
  if (game.silencedIds.length > 0) parts.push("Somebody was silenced and couldn't vote.");
  return parts.join(" ");
}

// Picks how someone is taken. The same thing never happens twice in a game.
function pickScene(taken) {
  const all = taken.isHuman ? TAKEN_SCENES_YOU : TAKEN_SCENES;
  const unseen = all.filter(scene => !game.scenesSeen.includes(scene));
  const scene = pickRandom(unseen.length > 0 ? unseen : all);
  game.scenesSeen.push(scene);
  return scene.replaceAll("{name}", taken.name);
}

// Builds the state for a reading.
function makeReading(kind, ballots, verdict) {
  const isFinal = ["decided", "none", "picked"].includes(verdict);   // is someone taken after this?
  const taken = isFinal ? getPlayer(game.lastNight.takenId) : null;
  return {
    kind: kind,            // "votes", or "choice" when the voice picks
    ballots: ballots,      // whose name is on each paper
    read: 0,               // how many have been shown
    isOver: false,         // true once they've all been shown
    verdict: verdict,      // which line of VOICE comes at the end
    leftOver: [],          // votes that weren't read out, shown at the end
    countNote: "",         // how many people voted, and why it may not match
    isFinal: isFinal,
    scene: isFinal ? pickScene(taken) : null,
    lastWords: isFinal && !taken.isHuman ? pickLastWords(taken, game.lastNight.votes) : null
  };
}

// What someone says as they're taken. If a person who promised to spare them
// voted for them anyway, they say so.
function pickLastWords(taken, votes) {
  const traitor = votes.find(vote => vote.targetId === taken.id &&
    findPromiseToday(vote.voterId, taken.id));
  if (isPossessedMode()) return fillLine(taken.isPossessed ? "lastWordsRed" : "lastWordsGood", {}, taken, false);
  if (!traitor) return fillLine("lastWords", {}, taken, false);
  const other = getPlayer(traitor.voterId);
  const name = other.isHuman ? (game.humanName || DEFAULT_NAME) : other.name;
  return fillLine("lastWordsBetrayed", { other: name }, taken, false);
}

// Waits, then reads the next vote. The wait is longest before the last one.
function waitForNextVote() {
  const reading = game.reading;
  const isLastNext = reading.read === reading.ballots.length - 1;
  setTimeout(() => {
    if (game.screen === "reading" && game.reading === reading) readNextVote();
  }, isLastNext ? SETTINGS.lastVotePause : SETTINGS.voteReadingTime);
}

// Unfolds one more vote. After the last one, someone is taken.
function readNextVote() {
  const reading = game.reading;
  if (reading.read < reading.ballots.length) {
    reading.read++;
    playSound("paper");
    playSound("vote");
    waitForNextVote();
  } else {
    endReading();
    return;
  }
  render();
}

// Goes straight to the moment someone is taken.
function endReading() {
  game.reading.read = game.reading.ballots.length;
  game.reading.isOver = true;
  playSound(game.reading.isFinal ? "taken" : "creak");
  render();
}

// Moves on from a tie: to the second vote, or to the voice picking someone.
function continueAfterTie() {
  if (game.reading.verdict === "stuck") pickLeastTrusted();   // nobody is left to vote
  if (game.lastNight.wasPicked) {
    showReading(makeReading("choice", [], "picked"));
  } else if (getRevoters().some(player => player.isHuman)) {
    game.screen = "revote";
    render();
  } else {
    castRevote(null);
  }
}

// Leaves the reading and flips the taken player's card.
function finishReading() {
  const taken = getPlayer(game.lastNight.takenId);
  let text;
  if (taken.isHuman) text = hostSays("youTaken", { card: taken.card });
  else text = hostSays(taken.isPossessed ? "flipRed" : "flipClean", { name: taken.name, card: taken.card });
  game.screen = "flip";
  game.hostLine = { screen: "flip", text: text };
  playSound("paper");
  render();
}

// --- What happens to you in the night ---

// Picks something to happen to you after a vote. You choose what to do about it.
function startNightEvent() {
  const others = alivePlayers().filter(player => !player.isHuman);
  // In Possessed mode you learn colours, not cards, and only if you're still good.
  const isWrongKind = event => isPossessedMode() ? event.good.effect === "learnCard" ||
    (event.good.effect === "learnColour" && getHuman().isPossessed) : false;
  const unseenCards = others.filter(player => getSeenCard(getHuman(), player) !== player.card);
  // Skip ones you've had, and ones about a card if there's none left to learn.
  const all = isPossessedMode() ? [...NIGHT_EVENTS, ...POSSESSED_EVENTS] : NIGHT_EVENTS;
  const options = all.filter(event => !isWrongKind(event) && !game.eventsSeen.includes(event.text) &&
    (event.good.effect !== "learnCard" || unseenCards.length > 0));
  if (options.length === 0) {
    startDay();
    return;
  }
  const details = pickRandom(options);
  const other = pickRandom(details.good.effect === "learnCard" ? unseenCards : others);
  game.eventsSeen.push(details.text);
  game.event = { details: details, otherId: other.id, result: null };
  game.screen = "dark";
  playSound("creak");
  render();
}

// Runs when you choose what to do. Being brave can help you or hurt you.
function chooseInTheDark(isBrave) {
  const details = game.event.details;
  if (isBrave) {
    const result = Math.random() < details.chance ? details.good : details.bad;
    applyNightEffect(result.effect, getPlayer(game.event.otherId));
    game.event.result = result.text;
  } else {
    game.event.result = details.safeText;
  }
  playSound(isBrave ? "door" : "creak");
  render();
}

// Makes the result of a night event happen.
function applyNightEffect(effect, other) {
  const human = getHuman();
  if (effect === "learnCard") discoverCard(human, other);
  if (effect === "learnColour") {
    human.memory.colours[other.id] = { isRed: other.isPossessed, day: game.day - 1, isOwn: true };
  }
  if (effect === "extraTalk") game.extraTalks = 1;
  if (effect === "loseTalk") game.extraTalks = -1;
  if (effect === "friend") changeBothWays(human.id, other.id, 2);
  if (effect === "enemy") changeRelationship(other.id, human.id, -2);
}

// Fills in the names in a night event's text.
function fillEventText(text) {
  const other = getPlayer(game.event.otherId);
  const values = { taken: getPlayer(game.lastNight.takenId).name, other: other.name, card: other.card,
    colour: other.isPossessed ? "red" : "black" };
  for (const key of Object.keys(values)) text = text.replaceAll("{" + key + "}", values[key]);
  return text;
}

// Plays out the rest of the game at once, for when you're out.
function skipToTheEnd() {
  runPossession();
  while (!isGameOver()) {
    game.day++;
    runDay();
    runAiAbilities();
    runNight(null);
    runPossession();
  }
  showEnd();
}

// Shows how it ended: the door, or who won in Possessed mode.
function showEnd() {
  const card = { card: getHuman().card };
  let text = hostSays(didYouWin() ? "win" : "lose", card);
  if (alivePlayers().length <= SETTINGS.finalists) text = `${hostSays("door", card)} ${text}`;
  game.screen = "door";
  game.hostLine = { screen: "door", text: text };
  playSound("door");
  render();
}

// Did you win? In Possessed mode your side can win without you. In Normal mode you
// have to be at the door, and it has to open.
function didYouWin() {
  const human = getHuman();
  if (isPossessedMode()) return human.isPossessed === (getWinningSide() === "possessed");
  return human.alive && getDoorResult().opened;
}

// Moves on after a flip: to the end if it's over, otherwise the next day.
function continueAfterFlip() {
  if (isGameOver()) showEnd();
  else if (isPossessionDue()) startPossession();
  else goToNextDay();
}

// Starts the next day, after something happens to you in the night. If you're
// out, it goes straight to the next vote.
function goToNextDay() {
  game.day++;
  if (getHuman().alive) {
    startNightEvent();
  } else {
    runDay();
    runAiAbilities();
    castVote(null);   // you are out, so just watch the AIs vote
  }
}

// ---------------------------------------------------------------
// 8. THE DOOR
// ---------------------------------------------------------------

// Returns what a player's Spare key adds at the door, or 0 without one.
function getKeyBonus(player) {
  return hasPassive(player, "spareKey") ? ABILITY_NUMBERS.spareKeyBonus : 0;
}

// Adds up the finalists' cards and checks them against the target.
function getDoorResult() {
  const finalists = alivePlayers();
  const total = finalists.reduce((sum, player) => sum + player.card + getKeyBonus(player), 0);
  const target = getDoorTarget();
  return {
    finalists: finalists,
    total: total,
    target: target,
    opened: total >= target
  };
}

// ---------------------------------------------------------------
// 9. AI-ONLY SIMULATION (for checking the balance)
// ---------------------------------------------------------------

// Plays one whole game with no human and returns how it ended.
// Your own game is put to one side and restored afterwards.
function simulateGame(playerCount, showLog) {
  const savedGame = game;
  game = newSetupState(playerCount, savedGame.mode);
  dealPlayers(false);
  revealReactions();

  if (showLog) {
    console.log(`--- AI-only game, ${playerCount} players ---`);
    console.table(game.players.map(player => (
      { name: player.name, card: player.card, personality: player.personality,
        reaction: player.reaction, ability: player.ability, possessed: player.isPossessed })));
  }

  while (!isGameOver()) {
    runDay();
    if (showLog) logDay();
    runAiAbilities();
    runNight(null);
    if (showLog) logNight();
    runPossession();
    game.day++;
  }
  const winner = isPossessedMode() ? getWinningSide() : null;

  const door = getDoorResult();
  if (showLog && winner) console.log(`The ${winner} side won.`);
  if (showLog && !winner) {
    const names = door.finalists.map(player =>
      `${player.name} (${player.card}${getKeyBonus(player) ? " + spare key" : ""})`).join(" and ");
    console.log(`Door: ${names}. Total ${door.total}, needed ${door.target}. ` +
      (door.opened ? "It opened." : "It stayed shut."));
  }

  const result = { door: door, players: game.players, winner: winner };
  game = savedGame;
  return result;
}

// Prints the day's talks to the console.
function logDay() {
  if (game.day === SETTINGS.revealDay) {
    console.log("The reveal");
    for (const talk of getReveals()) {
      console.log(`   ${getPlayer(talk.speakerId).name} to ` +
        `${getPlayer(talk.listenerId).name}: ${describeOutcome(talk)}`);
    }
  }
  console.log(`Day ${game.day} talks`);
  for (const talk of getTalksToday()) {
    console.log(`   ${getPlayer(talk.speakerId).name} to ` +
      `${getPlayer(talk.listenerId).name}: ${describeOutcome(talk)}`);
  }
}

// Describes what really happened in a talk, for the log and the debug panel.
function describeOutcome(talk) {
  const outcome = talk.outcome;
  if (outcome.type === "claim") {
    return `claims the ${outcome.card} (${talk.wasTrue ? "true" : "LIE"})`;
  }
  if (outcome.type === "promise") return "promises their vote";
  if (outcome.type === "show") {
    return outcome.forged ? `shows a FORGED ${outcome.card}` : `shows their card, the ${outcome.card}`;
  }
  if (outcome.type === "abilityClaim") {
    return `claims the ${ABILITIES[outcome.ability].label} (${talk.wasTrue ? "true" : "LIE"})`;
  }
  if (outcome.type === "good") return "good talk";
  if (outcome.type === "alliance") return "teams up";
  if (outcome.type === "noAlliance") return "won't team up";
  if (outcome.type === "usedAbility") return "says they've used their ability";
  if (outcome.type === "gift") return "gives away their ability";
  if (outcome.type === "wontSay") return "refuses to say what card they have";
  if (outcome.type === "plan") return `plans to vote for ${getPlayer(outcome.targetId).name}`;
  if (outcome.type === "noPlan") return "won't say who they're voting for";
  if (outcome.type === "pact") return `agrees to vote for ${getPlayer(outcome.targetId).name}`;
  if (outcome.type === "noPact") return `won't vote for ${getPlayer(outcome.targetId).name}`;
  if (outcome.type === "refused") {
    if (outcome.isAboutAbility) return "won't say what ability they have";
    return outcome.isAboutCard ? "won't say what card they have" : "refuses to share gossip";
  }
  if (outcome.type === "told") {
    return `hears about ${getPlayer(outcome.info.aboutId).name} (${outcome.info.kind}, ${outcome.answer})`;
  }
  if (outcome.type === "trouble") return `hears you're in trouble (${outcome.answer})`;
  if (outcome.type === "nothing") return "has no gossip to share";
  if (outcome.type === "clash") return "clash";

  const gossip = outcome.gossip;
  const about = getPlayer(gossip.aboutId).name;
  if (gossip.kind === "claim") return `gossip: ${about} claims the ${gossip.card}`;
  if (gossip.kind === "promise") {
    return `gossip: ${about} promised ${getPlayer(gossip.promise.toId).name}`;
  }
  return `gossip: don't trust ${about}`;
}

// Prints the night that just happened to the console.
function logNight() {
  const taken = getPlayer(game.lastNight.takenId);
  for (const note of game.nightNotes) console.log(`   ${note.text}`);
  for (const id of game.lastNight.savedIds) console.log(`   ${getPlayer(id).name}'s Shield is played`);
  console.log(`Night ${game.day}: ${taken.name} taken, card ${taken.card}, ${ABILITIES[taken.ability].label}`);
  for (const id of game.lastNight.liarIds) {
    console.log(`   ${getPlayer(id).name} is exposed for claiming the ${taken.card}`);
  }
  for (const vote of game.lastNight.votes) {
    console.log(`   ${getPlayer(vote.voterId).name} -> ` +
      `${getPlayer(vote.targetId).name} (${vote.reason})`);
  }
}

// Plays many AI-only games and prints the overall numbers.
function simulateMany(playerCount) {
  let doorsOpened = 0;
  let goodWins = 0;
  const finalistCards = [];
  const stats = {};   // for each personality: how many played, how many made it

  for (let i = 0; i < SIMULATION_GAMES; i++) {
    const result = simulateGame(playerCount, false);
    if (result.door.opened) doorsOpened++;
    if (result.winner === "good") goodWins++;
    for (const player of result.players) {
      if (!stats[player.personality]) stats[player.personality] = { played: 0, reachedDoor: 0 };
      stats[player.personality].played++;
      if (player.alive) {
        stats[player.personality].reachedDoor++;
        finalistCards.push(player.card);
      }
    }
  }

  for (const row of Object.values(stats)) {
    row.percent = Math.round(100 * row.reachedDoor / row.played);
  }
  console.log(`--- ${SIMULATION_GAMES} AI-only games, ${playerCount} players ---`);
  if (isPossessedMode()) console.log(`The good side won: ${Math.round(100 * goodWins / SIMULATION_GAMES)}%`);
  else console.log(`Door opened: ${Math.round(100 * doorsOpened / SIMULATION_GAMES)}%`);
  console.log(`Average finalist card: ${average(finalistCards).toFixed(1)}`);
  console.table(stats);
}

// ---------------------------------------------------------------
// 10. DRAWING THE SCREEN (reads `game`, never changes it)
// ---------------------------------------------------------------

// The screen that was drawn last, so we only fade in when it changes.
let lastScreenDrawn = null;

// How far the host has got with typing out a line. This is only about drawing, so
// like lastScreenDrawn it's kept outside `game`.
let hostTyping = { line: null, letters: 0, timer: null };

// --- Building blocks ---

// Creates a page element with some text and an optional CSS class.
function makeElement(tag, text, className) {
  const element = document.createElement(tag);
  element.textContent = text || "";
  if (className) element.className = className;
  return element;
}

// Creates a button that runs a function when clicked.
function makeButton(text, onClick, className) {
  const button = makeElement("button", text, className);
  button.addEventListener("click", onClick);
  return button;
}

// Adds an empty box to a container and returns it, ready to be filled.
function addBox(container, className) {
  const box = makeElement("div", "", className);
  container.append(box);
  return box;
}

// Makes a list with one line for each piece of text.
function makeList(lines, className) {
  const list = makeElement("ul", "", className);
  for (const line of lines) list.append(makeElement("li", line));
  return list;
}

// Draws a cream card with a number on it.
function makeCard(number, className) {
  return makeElement("div", String(number), `card ${className || ""}`);
}

// Writes a score with a plus sign when it is above zero, like "+2".
function formatScore(score) {
  return score > 0 ? "+" + score : String(score);
}

// Writes something said to you. Speech gets the speaker's name in front;
// narration like "Ruth almost smiles." already has it.
function formatSpeech(speech) {
  const isSpoken = speech.line.startsWith('"');
  return isSpoken ? `${getPlayer(speech.fromId).name}: ${speech.line}` : speech.line;
}

// --- The host's voice ---

// Adds the host's line to the top of the screen, if they're speaking on this one.
function renderHostLine(container) {
  clearInterval(hostTyping.timer);
  const line = game.hostLine;
  if (line === null || line.screen !== game.screen) return;

  // A new line starts from the first letter. If it's the same line as before (you
  // clicked something while it was typing), it carries on from where it was.
  if (hostTyping.line !== line) hostTyping = { line: line, letters: 0, timer: null };
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) hostTyping.letters = line.text.length;

  // The letters still to come are there but invisible, so the page doesn't jump.
  const element = makeElement("p", "", "host-line");
  const rest = makeElement("span");
  rest.style.visibility = "hidden";
  element.append(makeElement("span"), rest);
  container.append(element);
  showHostLetters();
  if (hostTyping.letters < line.text.length) hostTyping.timer = setInterval(typeNextLetter, HOST_LETTER_TIME);
}

// Splits the line into the part you can see and the part still to come.
function showHostLetters() {
  const element = document.querySelector(".host-line");
  if (!element) return;
  const text = hostTyping.line.text;
  element.firstChild.textContent = text.slice(0, hostTyping.letters);
  element.lastChild.textContent = text.slice(hostTyping.letters);
}

// Shows one more letter, and stops after the last one.
function typeNextLetter() {
  hostTyping.letters++;
  showHostLetters();
  if (hostTyping.letters >= hostTyping.line.text.length) clearInterval(hostTyping.timer);
}

// Shows the rest of the line at once. Runs when you click anywhere.
function skipHostTyping() {
  if (hostTyping.line === null) return;
  clearInterval(hostTyping.timer);
  hostTyping.letters = hostTyping.line.text.length;
  showHostLetters();
}

// --- The main render function ---

// Shows the current screen, hides the rest, and draws its contents.
function render() {
  // If you're in the middle of typing, remember where, and go back to it after.
  const typing = document.activeElement;
  const typingId = typing && typing.tagName === "INPUT" ? typing.id : null;

  // Everything gets darker as people are taken.
  const gone = game.players.filter(player => !player.alive).length;
  const fear = game.players.length > 0 ? gone / (game.players.length - SETTINGS.finalists) : 0;
  document.body.style.setProperty("--fear", fear);
  document.body.classList.toggle("is-dark", ["plays", "vote", "shield", "revote", "reading", "dark", "possess"].includes(game.screen));
  setDread(fear);

  for (const screen of document.querySelectorAll(".screen")) {
    screen.hidden = screen.id !== "screen-" + game.screen;
    screen.classList.remove("fade-in");
    screen.replaceChildren();   // clear whatever was drawn last time
  }
  renderHeader();

  const container = document.getElementById("screen-" + game.screen);
  renderHostLine(container);   // always first, so it's in the same spot on every screen
  if (game.screen === "setup") renderHome(container);
  if (game.screen === "reaction") renderReaction(container);
  if (game.screen === "reveal") renderReveal(container);
  if (game.screen === "day") renderDay(container);
  if (game.screen === "evening") renderEvening(container);
  if (game.screen === "night") renderNight(container);
  if (game.screen === "plays") renderPlays(container);
  if (game.screen === "vote") renderVote(container);
  if (game.screen === "shield") renderShield(container);
  if (game.screen === "reading") renderReading(container);
  if (game.screen === "dark") renderDark(container);
  if (game.screen === "revote") renderRevote(container);
  if (game.screen === "flip") renderFlip(container);
  if (game.screen === "possess") renderPossess(container);
  if (game.screen === "door" && isPossessedMode()) renderPossessedEnd(container);
  else if (game.screen === "door") renderDoor(container);

  if (game.screen !== lastScreenDrawn) {
    container.classList.add("fade-in");
    window.scrollTo(0, 0);
    lastScreenDrawn = game.screen;
  }
  renderDebug();

  const box = typingId ? document.getElementById(typingId) : null;
  if (box) box.focus({ preventScroll: true });
}

// The top of the page: the title, the day or night, and how many are left.
function renderHeader() {
  const header = document.getElementById("header");
  header.replaceChildren(makeElement("h1", "Low Card"));
  header.append(makeButton(`Sound: ${soundOn ? "on" : "off"}`, toggleSound, "sound-button"));
  if (game.screen === "setup" || game.screen === "reaction") return;

  const isDay = ["reveal", "day", "evening"].includes(game.screen);
  // While the votes are being read, nobody has officially gone yet.
  const isBeforeReading = game.screen === "plays" && game.plays.next === "reading";
  const isReading = game.screen === "reading" && !(game.reading.isOver && game.reading.isFinal);
  const isSecret = (isBeforeReading || isReading) && game.lastNight.takenId !== null;
  const remaining = alivePlayers().length + (isSecret ? 1 : 0);
  // The night event comes after the day has moved on, but it's still that night.
  const day = game.screen === "dark" ? game.day - 1 : game.day;
  header.append(makeElement("span",
    `${isDay ? "Day" : "Night"} ${day} · ${remaining} remain`, "when"));
  if (!isPossessedMode()) {
    header.append(makeElement("span", `Door opens at ${getDoorTarget()}`, "door-number"));
  } else if (isDay && nightsUntilPossession() !== null) {
    header.append(makeElement("span", describeNextPossession(), "door-number blood"));
  }
}

// --- Portraits ---

// Draws everyone's portrait. If onClick is given, living AIs are buttons that
// call it with their id. Pass null for portraits you can't click.
function makePortraits(onClick) {
  const row = makeElement("div", "", "portraits");
  for (const player of game.players) {
    const canClick = onClick !== null && player.alive && !player.isHuman;
    const isOpen = (game.screen === "day" && player.id === game.talkingToId) ||
                   (game.screen === "reveal" && player.id === game.revealToId);
    const classes = ["player"];
    if (player.isHuman) classes.push("you");
    if (!player.alive) classes.push("out");
    if (isOpen) classes.push("selected");

    const portrait = canClick
      ? makeButton("", () => onClick(player.id), classes.join(" "))
      : makeElement("div", "", classes.join(" "));

    const status = getStatus(player, isOpen);
    // A coloured edge shows who is in your alliance.
    if (player.alive && inSameAlliance(player.id, getHuman().id)) portrait.classList.add("in-my-alliance");
    portrait.append(
      makeElement("span", "", "silhouette"),
      makeElement("span", player.name, "name"),
      makeElement("span", status.text, `status ${status.className}`));
    // Your own ability goes under your name, crossed out once it's used.
    if (player.isHuman && player.alive) {
      portrait.append(makeElement("span", ABILITIES[player.ability].label,
        `badge${player.abilityUsed ? " used" : ""}`));
    }
    row.append(portrait);
  }
  return row;
}

// The word under a portrait. Returns its text and a CSS class.
function getStatus(player, isOpen) {
  const human = getHuman();
  if (showsRed(player) && !player.isHuman) {
    return { text: player.alive ? "possessed" : `taken · ${player.card}`, className: "blood" };
  }
  if (player.isHuman) {
    // Once you're out you see your real card; until then, what you think it is.
    return player.alive
      ? { text: `holding ${player.knownCard}`, className: player.isPossessed ? "blood" : "gold" }
      : { text: `taken · ${player.card}`, className: "bad" };
  }
  if (!player.alive) return { text: `taken · ${player.card}`, className: "bad" };

  const trust = getRelationship(player.id, human.id);
  const score = ` ${formatScore(trust)}`;
  if (isOpen && game.screen === "day") return { text: "talking" + score, className: "gold" };
  if (inSameAlliance(player.id, human.id)) return { text: "ally" + score, className: "gold" };
  if (findPromiseToday(human.id, player.id) || findPromiseToday(player.id, human.id)) {
    return { text: "promised" + score, className: "" };
  }
  return { text: getTrustWord(trust) + score, className: trust < 0 ? "bad" : trust > 0 ? "good" : "" };
}

// Describes a trust score in a word.
function getTrustWord(trust) {
  if (trust <= TALKS.distrustFrom) return "hostile";
  if (trust < 0) return "wary";
  if (trust === 0) return "stranger";
  if (trust < RELATIONSHIP.allyLevel) return "warm";
  return "trusting";
}

// --- The layout most screens share ---

// Adds the portraits, a main panel on the left and a sidebar on the right.
// Returns { left, main, sidebar } for the screen to fill in.
function makeLayout(container, onClick) {
  container.append(makePortraits(onClick));
  const columns = addBox(container, "columns");
  const left = addBox(columns, "left");
  const main = addBox(left, "panel");
  const sidebar = addBox(columns, "sidebar");
  return { left: left, main: main, sidebar: sidebar };
}

// Fills the sidebar: your card, the buttons, and your notes.
// buttons is a list of [label, what it does].  The first one is the gold one.
function renderSidebar(sidebar, buttons) {
  renderMyHand(addBox(sidebar, "panel"), true);
  buttons.forEach(([label, action], index) => {
    sidebar.append(makeButton(label, action, index === 0 ? "main-button" : "second-button"));
  });
  renderNotes(addBox(sidebar, "panel"));
}

// Picks which of your notes to read.
function chooseNotesTab(tab) {
  game.notesTab = tab;
  render();
}

// Your notes, in three tabs: people, who's with whom, and warnings.
function renderNotes(panel) {
  const warnings = getWarnings();
  const labels = { people: "People", web: "Alliances",
    warnings: warnings.length > 0 ? `Warnings (${warnings.length})` : "Warnings" };
  const tabs = addBox(panel, "sub-tabs");
  for (const tab of Object.keys(labels)) {
    const button = makeButton(labels[tab], () => chooseNotesTab(tab), tab === game.notesTab ? "selected" : "");
    if (tab === "warnings" && warnings.length > 0) button.classList.add("warning");
    button.setAttribute("aria-pressed", tab === game.notesTab);
    tabs.append(button);
  }
  if (game.notesTab === "people") renderKnowledge(panel);
  if (game.notesTab === "web") renderWeb(panel);
  if (game.notesTab === "warnings") {
    panel.append(makeList(warnings.length > 0 ? warnings : ["Nothing to worry about. That you know of."],
      warnings.length > 0 ? "warnings" : "muted"));
  }
}

// Draws your ability in a box of its own: what it does, when you can play it,
// and whether you still have it.
function renderMyAbility(container) {
  const human = getHuman();
  const ability = ABILITIES[human.ability];
  const box = addBox(container, `my-ability${human.abilityUsed ? " used" : ""}`);
  const heading = addBox(box, "heading-row");
  heading.append(makeElement("p", ability.label, "ability-name"));
  const status = human.gaveAbilityTo !== null ? `Given to ${getPlayer(human.gaveAbilityTo).name}`
    : human.abilityUsed ? "Used" : ability.timing === "passive" ? "Always on" : "Ready to play";
  heading.append(makeElement("span", status, "small"));
  box.append(makeElement("p", ability.description, "small"));
  if (human.abilityUsed) return;

  if (ability.lowCardTip && getCardThird(human.knownCard) === "low") {
    box.append(makeElement("p", ability.lowCardTip, "gold"));
  }
  box.append(makeElement("p", ABILITY_TIMING[ability.timing], "muted small"));
}

// Says what card your partner needs for the two of you to open the door.
function describeWhatINeed() {
  const human = getHuman();
  const target = getDoorTarget();
  const bonus = getKeyBonus(human);
  const needed = target - human.knownCard - bonus;
  const start = `Be one of the last two, with cards adding up to ${target} or more.`;
  const key = bonus > 0 ? ` Your Spare key adds ${bonus}.` : "";
  if (needed <= getDeck()[0]) return `${start}${key} With your card, any partner will do.`;
  const isHighest = needed === getDeck()[getDeck().length - 1];
  const article = [8, 11].includes(needed) ? "an" : "a";
  return `${start}${key} You need a partner with ` +
    (isHighest ? `the ${needed}.` : `${article} ${needed} or higher.`);
}

// Shows your card and your ability. isBrief leaves out what you were told at the
// start, for the sidebar.
function renderMyHand(container, isBrief = false) {
  const human = getHuman();
  const hand = addBox(container, "hand");
  hand.append(makeCard(human.knownCard, human.isPossessed ? "red" : ""));
  const words = addBox(hand, "");
  if (isPossessedMode()) {
    renderMySide(words);
    renderMyAbility(container);
    return;
  }
  const comments = {
    low: "Low, and it shows. From night 2, everyone can see you're nervous.",
    middle: "In the middle. You'll need the right partner.",
    high: "High. People will want you at the door."
  };
  if (!isBrief) words.append(makeElement("p", comments[getCardThird(human.knownCard)]));
  words.append(makeElement("h3", "To win"));
  words.append(makeElement("p", describeWhatINeed()));
  renderMyAbility(container);
}

// --- Reactions (the home screen is in home.js) ---

// Reaction screen: see your card and react, then see how everyone reacted.
function renderReaction(container) {
  const human = getHuman();
  const panel = addBox(container, "panel centred");
  renderMyHand(panel);

  if (human.reaction === null) {
    panel.append(makeElement("p",
      "Everyone is watching your face. How do you react? It doesn't have to be honest.", "quote"));
    const row = addBox(panel, "choices");
    for (const key of Object.keys(REACTIONS)) {
      const button = makeButton(REACTIONS[key].label, () => chooseReaction(key), "reaction");
      button.append(makeElement("small", isPossessedMode() ? POSSESSED_HINTS[key] : REACTIONS[key].hint));
      row.append(button);
    }
    return;
  }

  panel.append(makeElement("h3", "How everyone reacted"));
  panel.append(makeList(game.players.map(player => `${player.name} ${describeReaction(player)}.`), "pairs"));
  panel.append(makeButton("Start day 1", startDay, "main-button"));
  container.append(makePortraits(null));
}

// Says how a player reacted, like "rolled their eyes" (or "your eyes" for you).
function describeReaction(player) {
  const verb = REACTIONS[player.reaction].verb;
  return player.isHuman ? verb.replace("their", "your") : verb;
}

// --- The day 3 reveal ---

// Reveal screen: pick who sees your card, then see who showed whom.
function renderReveal(container) {
  const isDone = getReveals().length > 0;
  const { main, sidebar } = makeLayout(container, isDone ? null : pickRevealTarget);
  main.append(makeElement("h2", "The reveal"));
  if (game.morningNote) main.append(makeElement("p", game.morningNote, "warning"));

  if (isDone) {
    renderRevealResults(main);
    renderSidebar(sidebar, [["Start the day", leaveReveal]]);
    return;
  }

  main.append(makeElement("p", "Who do you trust with it?", "quote"));
  main.append(makeElement("p",
    "Today everyone must show their card to one person. Everyone will see who you " +
    "chose, but only that person sees the card. Click a portrait to choose."));
  if (game.revealToId !== null) renderRevealChoices(main);
  renderSidebar(sidebar, []);
}

// If you have a forged card, you choose what to show at the reveal.
function renderRevealChoices(container) {
  const human = getHuman();
  const toId = game.revealToId;
  container.append(makeElement("h3", `What do you show ${getPlayer(toId).name}?`));
  const row = addBox(container, "row");
  row.append(makeButton(`My real card, the ${human.card}`,
    () => showAtReveal(toId, { type: "show", card: human.card })));
  for (const card of getPossibleCards(human)) {
    row.append(makeButton(`A forged ${card}`,
      () => showAtReveal(toId, { type: "show", card: card, forged: true })));
  }
}

// What you learn from the reveal: any cards you were shown, and who chose whom.
function renderRevealResults(container) {
  container.append(makeElement("p", formatSpeech(game.reply), "quote"));

  const shownToMe = getReveals().filter(talk => talk.listenerId === getHuman().id);
  container.append(makeElement("h3", "Who showed you their card"));
  container.append(makeList(shownToMe.length === 0
    ? ["Nobody chose you."]
    : shownToMe.map(talk => formatSpeech({ fromId: talk.speakerId, line: talk.line }))));

  container.append(makeElement("h3", "Who showed whom"));
  container.append(makeRevealList());
}

// Lists who showed their card to whom. It doesn't say what the cards were.
function makeRevealList() {
  return makeList(getReveals().map(talk => {
    const listener = getPlayer(talk.listenerId);
    return `${getPlayer(talk.speakerId).name} showed ${listener.isHuman ? "you" : listener.name}`;
  }), "pairs");
}

// --- The day ---

// Day screen: talk to people, use your move, and see what you know.
function renderDay(container) {
  // You can't do anything else until you've answered someone who stops you.
  const { left, main, sidebar } = makeLayout(container, game.approach ? null : openTalk);

  if (game.approach) {
    renderApproach(main);
  } else if (game.talkingToId !== null) {
    renderTalkPanel(main);
  } else if (game.reply) {
    main.append(makeElement("h2", getPlayer(game.reply.fromId).name));
    main.append(makeElement("p", game.reply.line, "quote"));
    main.append(makeElement("p", game.talksLeft > 0
      ? "Click someone else to talk to them." : "You've used all your talks for today.", "muted"));
  } else {
    main.append(makeElement("h2", `Day ${game.day}`));
    main.append(makeElement("p", `Someone in this room will be taken tonight. You have ` +
      `${game.talksLeft} conversations to make sure it isn't you.`));
    if (game.morningNote) main.append(makeElement("p", game.morningNote, "warning"));
    main.append(makeElement("p", describeWhoIsWary(), "muted"));
    main.append(makeElement("p", "Click someone to talk to them.", "quote"));
  }

  // Once you're talking to someone, the rest can wait.
  if (game.talkingToId === null && !game.approach) renderVisits(left);
  renderStatusLine(left);
  renderSidebar(sidebar, game.approach ? [] : [["End the day", endDay]]);
}

// Says who doesn't trust you, at the start of the day.
function describeWhoIsWary() {
  const wary = alivePlayers().filter(player => !player.isHuman &&
    getRelationship(player.id, getHuman().id) < 0).map(player => player.id);
  if (wary.length === 0) return "Nobody seems wary of you.";
  return `${joinNames(wary)} ${wary.length === 1 ? "is" : "are"} wary of you.`;
}

// The line at the bottom: what you have left today, and who went last.
function renderStatusLine(container) {
  const line = addBox(container, "status-line");
  line.append(makeElement("span",
    `Conversations left today: ${game.talksLeft}`));
  if (game.lastNight) {
    const taken = getPlayer(game.lastNight.takenId);
    line.append(makeElement("span",
      `${taken.name} was taken on night ${game.day - 1}. They held the ${taken.card}.`));
  }
}

// What someone last told you their card was, for the top of the talk panel.
function describeWhatTheyClaim(ai) {
  const seenCard = getSeenCard(getHuman(), ai);
  if (seenCard !== null) return `You've seen the ${seenCard}`;
  const claims = getHuman().memory.claims.filter(claim =>
    claim.aboutId === ai.id && claim.fromId === ai.id);
  return claims.length > 0 ? `Claims the ${claims[claims.length - 1].card}` : "No claim yet";
}

// Lists everyone who came to talk to you today, in a panel, if anyone did.
function renderVisits(left) {
  const human = getHuman();
  const visits = getTalksToday().filter(talk =>
    talk.listenerId === human.id && talk.starterId !== human.id);

  if (visits.length === 0) return;
  const panel = addBox(left, "panel");
  panel.append(makeElement("h3", "Who came to you today"));
  panel.append(makeList(visits.map(talk => formatSpeech({ fromId: talk.speakerId, line: talk.line }))));
}

// Evening screen: the day is over, so you see any tip and who talked to whom.
function renderEvening(container) {
  const { left, main, sidebar } = makeLayout(container, null);
  main.append(makeElement("h2", "Evening"));
  // The last thing said to you, if you ended the day in the middle of a conversation.
  if (game.reply) main.append(makeElement("p", formatSpeech(game.reply), "big"));

  if (game.tip) {
    main.append(makeElement("p", game.tip.line, "quote"));
    main.append(makeElement("p", `A tip from ${getPlayer(game.tip.fromId).name}, who trusts you.`, "muted"));
  }

  for (const text of game.scandals) main.append(makeElement("p", text, "warning"));
  for (const request of game.joinRequests) renderRequest(main, request);
  if (isPossessedMode()) renderAccuse(main);

  main.append(makeElement("h3", "Who talked to whom"));
  const pairs = getTalkPairs().filter(pair => pair.idA !== getHuman().id);   // you were there for yours
  const lines = pairs.map(pair => `${getPlayer(pair.idA).name} and ${getPlayer(pair.idB).name}` +
    (pair.count > 1 ? ` (${pair.count} times)` : ""));
  main.append(makeList(lines.slice(0, SETTINGS.pairsShown), "pairs"));
  if (lines.length > SETTINGS.pairsShown) {
    const more = makeElement("details");
    more.append(makeElement("summary", `Show ${lines.length - SETTINGS.pairsShown} more`, "muted small"));
    more.append(makeList(lines.slice(SETTINGS.pairsShown), "pairs"));
    main.append(more);
  }

  renderVisits(left);
  const human = getHuman();
  renderSidebar(sidebar, [[canUseNightAbility(human)
    ? `Use your ${ABILITIES[human.ability].label}, or vote` : "Go to the vote", goToVote]]);
}

// Someone asking to join your alliance, with your two answers.
function renderRequest(container, request) {
  const human = getHuman();
  const player = getPlayer(request.playerId);
  const mine = getAlliances(human.id).find(alliance => alliance.name === request.allianceName);
  const others = joinNames(mine.memberIds.filter(id => id !== human.id));
  const trust = getRelationship(player.id, human.id);
  const box = addBox(container, "choice-menu");
  box.append(makeElement("p", `${player.name} wants to join you and ${others}.`, "big"));
  box.append(makeElement("p", `Trust in you: ${getTrustWord(trust)} ${formatScore(trust)}. ` +
    "If you don't answer, that's a no.", "muted small"));
  const row = addBox(box, "row");
  row.append(makeButton("Let them in", () => answerRequest(player.id, true)));
  row.append(makeButton("Turn them away", () => answerRequest(player.id, false)));
}

// --- What you know ---

// Returns the real card you last showed a player, or null if you never have.
function getCardIShowed(toId) {
  const shown = game.talks.filter(talk =>
    talk.speakerId === getHuman().id && talk.listenerId === toId &&
    talk.outcome.type === "show" && !talk.outcome.forged && !talk.isStale);
  return shown.length > 0 ? shown[shown.length - 1].outcome.card : null;
}

// Returns what you've told people about your card: [{ toId, card }].
// Includes forged cards. Leaves out anyone who is gone.
function getMyClaims() {
  return game.talks
    .filter(talk => talk.speakerId === getHuman().id && !talk.isStale &&
                    (talk.outcome.type === "claim" || talk.outcome.forged) &&
                    getPlayer(talk.listenerId).alive)
    .map(talk => ({ toId: talk.listenerId, card: talk.outcome.card, wasTrue: talk.wasTrue }));
}

// Turns a list of player ids into "Mark, Ruth and Sam", without repeats.
function joinNames(ids) {
  const names = [...new Set(ids)].map(id => getPlayer(id).name);
  if (names.length < 2) return names.join("");
  return names.slice(0, -1).join(", ") + " and " + names[names.length - 1];
}

// Works out what you should be worried about. It only uses things you know.
function getWarnings() {
  const human = getHuman();
  const warnings = [];
  const isFlipped = card => game.players.some(player => !player.alive && player.card === card);

  // You've promised your vote to several people tonight.
  const promised = game.promises.filter(promise =>
    promise.day === game.day && promise.fromId === human.id);
  if (promised.length > 1) {
    const names = joinNames(promised.map(promise => promise.toId));
    const all = promised.length === 2 ? "both" : "all";
    warnings.push(`${names} have ${all} been promised your vote.`);
  }
  const caughtOut = promised.filter(promise => promise.exposed);
  if (caughtOut.length > 0) {
    warnings.push(`${joinNames(caughtOut.map(promise => promise.toId))} compared notes ` +
      "and found out about your promises.");
  }

  // You've told people different numbers.
  const myClaims = getMyClaims().filter(claim => !isFlipped(claim.card));
  const myNumbers = [...new Set(myClaims.map(claim => claim.card))];
  if (myNumbers.length > 1) {
    const parts = myNumbers.map(card => {
      const toIds = myClaims.filter(claim => claim.card === card).map(claim => claim.toId);
      return `the ${card} to ${joinNames(toIds)}`;
    });
    warnings.push(`You've claimed ${parts.join(", and ")}.`);
  }

  // People who won't believe a word you say.
  const hostile = alivePlayers().filter(player => !player.isHuman &&
    getRelationship(player.id, human.id) <= TALKS.distrustFrom).map(player => player.id);
  if (hostile.length > 0) {
    warnings.push(`${joinNames(hostile)} ${hostile.length === 1 ? "is" : "are"} very wary of you, ` +
      "and won't believe what you say about your card.");
  }

  // People you've been told are after you tonight.
  const threats = getTalksToday().filter(talk => talk.listenerId === human.id &&
    (talk.outcome.isHelp || talk.outcome.answer === "troubleWarned") &&
    getPlayer(talk.outcome.targetId).alive);
  for (const id of new Set(threats.map(talk => talk.outcome.targetId))) {
    const tellers = threats.filter(talk => talk.outcome.targetId === id).map(talk => talk.speakerId);
    warnings.push(`${getPlayer(id).name} wants you gone tonight, according to ${joinNames(tellers)}.`);
  }

  // Claims you've heard about people who are still here.
  const heard = human.memory.claims.filter(claim =>
    getPlayer(claim.aboutId).alive && !isFlipped(claim.card));

  // Your lie matches a card that someone else has, or says they have.
  const myLies = [...new Set(myClaims.filter(claim => !claim.wasTrue).map(claim => claim.card))];
  for (const card of myLies.filter(card => card !== human.knownCard)) {
    const holder = alivePlayers().find(player =>
      player.id !== human.id && getSeenCard(human, player) === card);
    const rivals = heard.filter(claim => claim.card === card).map(claim => claim.aboutId);
    if (holder) {
      warnings.push(`You've claimed the ${card}, but ${holder.name} really has it.`);
    } else if (rivals.length > 0) {
      warnings.push(`You've claimed the ${card}, but you've heard ${joinNames(rivals)} might have it.`);
    }
  }

  // Other people's lies.
  for (const player of alivePlayers().filter(player => !player.isHuman)) {
    const cards = [...new Set(heard.filter(claim => claim.aboutId === player.id)
      .map(claim => claim.card))];
    for (const card of cards.filter(card => isKnownLie(human, player.id, card))) {
      warnings.push(`${player.name} claims the ${card}. You know that's a lie.`);
    }
    if (cards.length > 1) {
      warnings.push(`${player.name} has claimed different cards: ${cards.join(" and ")}.`);
    }
  }
  for (const card of getPossibleCards(human)) {
    if (human.isPossessed) break;   // you know exactly who is lying
    const claimers = [...new Set(heard.filter(claim => claim.card === card)
      .map(claim => claim.aboutId))];
    if (claimers.length > 1) {
      warnings.push(`${joinNames(claimers)} claim the ${card}. Only one can have it.`);
    }
  }
  return warnings;
}

// The "what you know" panel: cards seen, claims heard, and promises.
function renderKnowledge(container) {
  const human = getHuman();
  for (const player of alivePlayers()) {
    if (player.isHuman) continue;
    const box = addBox(container, "known");

    // The first line: their card, as far as you know.
    const seenCard = getSeenCard(human, player);
    const line = addBox(box, "pair");
    line.append(makeElement("span", player.name));
    line.append(seenCard !== null
      ? makeElement("span", `${seenCard} · seen`, "gold")
      : makeElement("span", describeClaims(player) || "nothing yet", "muted"));

    // The second line: how they reacted, what they think you have, and their
    // ability if they've told you about one.
    const ability = describeTheirAbility(player);
    box.append(makeElement("div", `${REACTIONS[player.reaction].label}${describeWhatTheyThink(player)}` +
      (ability ? ` · ${ability}` : ""), "muted small"));

    // And in Possessed mode, anything you've found out about them.
    const findings = isPossessedMode() ? describeFindings(player) : null;
    if (findings) box.append(makeElement("div", findings.text, `${findings.className} small`));
  }

  // Tonight's promises that you know about, including your own.
  const promises = game.promises.filter(promise => promise.day === game.day &&
    (promise.fromId === human.id || human.memory.promises.includes(promise)));
  if (promises.length > 0) {
    container.append(makeElement("h3", "Promises tonight"));
    container.append(makeList(promises.map(promise => {
      const from = promise.fromId === human.id ? "You" : getPlayer(promise.fromId).name;
      const to = promise.toId === human.id ? "you" : getPlayer(promise.toId).name;
      return `${from} promised ${to}`;
    })));
  }

  // Agreements to vote together.
  const pacts = getPactsToday().filter(pact => pact.fromId === human.id || pact.toId === human.id);
  if (pacts.length > 0) {
    container.append(makeElement("h3", "Voting together tonight"));
    container.append(makeList(pacts.map(pact => {
      const target = getPlayer(pact.targetId).name;
      return pact.fromId === human.id
        ? `You told ${getPlayer(pact.toId).name} you'd vote for ${target}`
        : `${getPlayer(pact.fromId).name} agreed to vote for ${target}`;
    })));
  }

  // The reveal screen already shows this list itself.
  if (getReveals().length > 0 && game.screen !== "reveal") {
    container.append(makeElement("h3", `Who showed whom on day ${SETTINGS.revealDay}`));
    container.append(makeRevealList());
  }
}

// Sums up what you've heard about someone, like "7 · they say; 5 · Ruth says".
function describeClaims(player) {
  const human = getHuman();
  const claims = human.memory.claims
    .filter(claim => claim.aboutId === player.id)
    .map(claim => claim.fromId === player.id
      ? `${claim.card} · they say` : `${claim.card} · ${getPlayer(claim.fromId).name} says`);
  return [...new Set(claims)].join("; ");   // a Set removes repeats
}

// Sums up the ability someone says they have, like "Says they have the Peek".
function describeTheirAbility(player) {
  const human = getHuman();
  const ability = human.memory.abilityClaims[player.id];
  if (!ability) return "";
  if (human.gaveAbilityTo === player.id && human.ability === ability) {
    return `Has the ${ABILITIES[ability].label} you gave them`;
  }
  const isUsed = game.talks.some(talk => talk.outcome.isUsed && talk.outcome.ability === ability &&
    talk.speakerId === player.id && talk.listenerId === human.id);
  return `Says they ${isUsed ? "used" : "have"} the ${ABILITIES[ability].label}`;
}

// Says what someone thinks your card is, going by what you showed or told them.
function describeWhatTheyThink(player) {
  const shownCard = getCardIShowed(player.id);
  if (shownCard !== null) {
    return shownCard === getHuman().knownCard ? " · has seen your card" : ` · saw your old ${shownCard}`;
  }
  if (getSeenCard(player, getHuman()) === getHuman().card && game.swappedWith.includes(player.id)) {
    return " · you swapped, so they know your card";
  }
  const told = getMyClaims().filter(claim => claim.toId === player.id).map(claim => claim.card);
  return told.length > 0 ? ` · you told them ${[...new Set(told)].join(", ")}` : "";
}

// --- The night ---

// Lists what abilities did tonight, as far as you can tell.
function renderNightNotes(container, notes) {
  if (notes.length === 0) return;
  container.append(makeElement("h3", "Played tonight"));
  container.append(makeList(notes.map(note => `${ABILITIES[note.ability].label}: ${note.text}`)));
}

// Plays screen: one ability that has just been played, on its own.
function renderPlays(container) {
  const plays = game.plays;
  const note = plays.notes[plays.shown - 1];
  const stage = addBox(container, "stage");
  stage.append(makeElement("p", "An ability has been played", "voice"));
  const box = addBox(stage, "play");
  box.append(makeElement("h2", ABILITIES[note.ability].label));
  if (note.card !== null) box.append(makeCard(note.card));
  box.append(makeElement("p", note.text, "big"));
  if (!note.isPublic) box.append(makeElement("p", "Only you can see this.", "muted small"));

  const isLast = plays.shown === plays.notes.length;
  stage.append(makeButton(!isLast ? "Next" : plays.next === "vote" ? "Go to the vote" : "Hear the votes",
    nextPlay, "main-button"));
}

// Shield screen: the votes are in, and you can play your Shield.
function renderShield(container) {
  const human = getHuman();
  const stage = addBox(container, "stage");
  stage.append(makeElement("p", "The votes are in. Nobody has heard them yet.", "voice"));
  const box = addBox(stage, "play");
  box.append(makeElement("h2", "Play your Shield?"));
  box.append(makeElement("p", "Play it on yourself, or on someone you want to keep. Votes for them won't count tonight.", "big"));
  box.append(makeElement("p", "It only works once, even if nobody voted for them. Everyone sees who you save.", "muted"));
  const row = addBox(stage, "choices");
  row.append(
    makeButton("Save yourself", () => closeVote(human.id)),
    makeButton("Keep it", () => closeVote(null)));
  stage.append(makeElement("p", "Or save someone else:", "muted"));
  const others = addBox(stage, "row centred");
  for (const other of alivePlayers().filter(player => !player.isHuman)) {
    others.append(makeButton(other.name, () => closeVote(other.id)));
  }

  // What you know that might help you decide.
  const threats = getWarnings().filter(text => text.includes("wants you gone"));
  if (game.myVote !== null) threats.unshift(`You voted for ${getPlayer(game.myVote).name}.`);
  const against = alivePlayers().filter(player => !player.isHuman &&
    getRelationship(player.id, human.id) < 0).length;
  threats.push(against === 1 ? "1 person here doesn't trust you." : `${against} people here don't trust you.`);
  stage.append(makeList(threats, "muted small"));
}

// Night screen: use your ability, or save it.
function renderNight(container) {
  const ability = ABILITIES[getHuman().ability];
  const { main, sidebar } = makeLayout(container,
    ability.needsTarget ? id => decideMyAbility(true, id) : null);

  main.append(makeElement("h2", `Play your ${ability.label}?`));
  main.append(makeElement("p", ability.description, "quote"));
  if (ability.lowCardTip && getCardThird(getHuman().knownCard) === "low") {
    main.append(makeElement("p", ability.lowCardTip, "gold"));
  }
  main.append(makeElement("p", ability.needsTarget
    ? "Click someone to use it on them, or keep it for another night. You only get to use it once."
    : "Use it now, or keep it for another night. You only get to use it once."));

  if (ability.canPickSelf) {
    addBox(main, "row").append(makeButton("Use it on yourself", () => decideMyAbility(true, getHuman().id)));
  }
  const save = ["Save it for later", () => decideMyAbility(false, null)];
  const use = [`Use ${ability.label}`, () => decideMyAbility(true, null)];
  renderSidebar(sidebar, ability.needsTarget ? [save] : [use, save]);
}

// Vote screen: click a portrait to vote.
function renderVote(container) {
  const isSilenced = game.silencedIds.includes(getHuman().id);
  const { main, sidebar } = makeLayout(container, isSilenced ? null : castVote);

  main.append(makeElement("h2", "The vote"));
  main.append(makeElement("p",
    isSilenced ? "You can't speak, and you can't vote." : "Who goes tonight?", "quote"));
  if (!isSilenced) main.append(makeElement("p", "Click a portrait to vote for them."));
  renderNightNotes(main, game.nightNotes);
  renderSidebar(sidebar, isSilenced ? [["Watch the vote", () => castVote(null)]] : []);
}

// Says who voted for whom, like "Ruth voted for you".
function describeVote(vote) {
  const target = getPlayer(vote.targetId);
  const isDouble = game.lastNight.doubleVoterIds.includes(vote.voterId);
  return `${getPlayer(vote.voterId).name} voted for ${target.isHuman ? "you" : target.name}` +
    (isDouble ? " (counts twice)" : "");
}

// Second vote screen: choose between the tied players.
function renderRevote(container) {
  const stage = addBox(container, "stage");
  stage.append(makeElement("h2", "Vote again"));
  stage.append(makeElement("p", "It's a tie. If this ties too, anyone could be picked.", "quote"));
  const row = addBox(stage, "choices");
  for (const id of game.lastNight.tiedIds) {
    row.append(makeButton(getPlayer(id).name, () => castRevote(id)));
  }
}

// Reading screen: votes are unfolded one at a time, or the voice picks someone.
function renderReading(container) {
  const reading = game.reading;
  const night = game.lastNight;
  const isChoice = reading.kind === "choice";
  const stage = addBox(container, "stage");
  const callName = player => player.isHuman ? (game.humanName || DEFAULT_NAME) : player.name;
  const paperName = id => getPlayer(id).isHuman && game.humanName ? game.humanName : getPlayer(id).name;
  // Is this name's vote thrown out because of a Shield?
  const isVoid = id => !isChoice && night.revotes.length === 0 && night.savedIds.includes(id);

  // What the voice is saying.
  let spoken = "";
  if (reading.isOver) spoken = VOICE[reading.verdict];
  else if (isChoice) spoken = VOICE.choosing;
  else if (reading.read === 0) spoken = VOICE.opening;
  else if (reading.read === reading.ballots.length - 1) {
    spoken = reading.leftOver.length > 0 ? VOICE.decidingVote : VOICE.lastVote;
  }
  if (reading.isFinal) spoken = spoken.replaceAll("{name}", callName(getPlayer(night.takenId)));
  stage.append(makeElement("p", spoken.replaceAll("{names}", joinNames(night.tiedIds)), "voice"));

  // The paper that has just been shown.
  if (reading.read > 0 && !(reading.isOver && reading.isFinal)) {
    const id = reading.ballots[reading.read - 1];
    stage.append(makeElement("div", paperName(id), `ballot${isVoid(id) ? " void" : ""}`));
  }
  if (reading.isOver && reading.isFinal) {
    if (reading.lastWords) {
      stage.append(makeElement("p",
        formatSpeech({ fromId: night.takenId, line: reading.lastWords }), "big"));
    }
    stage.append(makeElement("p", reading.scene, "quote scene"));
  }

  // Everyone whose Shield worked tonight.
  for (const id of night.savedIds.filter(isVoid)) {
    stage.append(makeElement("p", getPlayer(id).isHuman ? "A Shield is protecting you. Votes for you don't count tonight."
      : VOICE.shield.replaceAll("{name}", getPlayer(id).name), "gold"));
  }

  // What's been shown so far, in a column for each name. Once it's over, the
  // votes that were never read out are added too, so that everything adds up.
  if (reading.countNote) stage.append(makeElement("p", reading.countNote, "small muted"));
  const tally = addBox(stage, "tally");
  const shown = reading.ballots.slice(0, reading.read);
  const leftOver = reading.isOver ? reading.leftOver : [];
  for (const id of [...new Set([...shown, ...leftOver])]) {
    const column = addBox(tally, "tally-column");
    column.append(makeElement("div", getPlayer(id).name));
    for (const ballotId of shown.filter(ballotId => ballotId === id)) {
      column.append(makeElement("div", paperName(ballotId), `small-ballot${isVoid(id) ? " void" : ""}`));
    }
    for (const ballotId of leftOver.filter(ballotId => ballotId === id)) {
      column.append(makeElement("div", paperName(ballotId), "small-ballot unread"));
    }
  }
  if (leftOver.length > 0) {
    stage.append(makeElement("p", `Faded: ${leftOver.length} vote${leftOver.length === 1 ? "" : "s"} ` +
      "that didn't need reading out. It was already decided.", "small muted"));
  }

  if (!reading.isOver) {
    stage.append(makeButton("Skip ahead", endReading, "second-button"));
  } else if (reading.isFinal) {
    const whose = getPlayer(night.takenId).isHuman ? "your" : "their";
    stage.append(makeButton(`Turn over ${whose} card`, finishReading, "main-button"));
  } else {
    const isRevote = reading.verdict === "revote";
    const canVote = isRevote && getRevoters().some(player => player.isHuman);
    stage.append(makeButton(canVote ? "Vote again" : isRevote ? "Watch them vote again" : "Wait",
      continueAfterTie, "main-button"));
  }
}

// Says how many votes a Shield threw out.
function describeThrownOut(id) {
  const count = countVotes(game.lastNight.votes)[id] || 0;
  if (count === 0) return "There were no votes to throw out, so it was wasted.";
  return `It threw out ${count} vote${count === 1 ? "" : "s"}.`;
}

// Dark screen: something happens to you in the night.
function renderDark(container) {
  const event = game.event;
  const stage = addBox(container, "stage");
  stage.append(makeElement("p", fillEventText(event.details.text), "quote scene"));
  if (event.result === null) {
    const row = addBox(stage, "choices");
    row.append(
      makeButton(event.details.brave, () => chooseInTheDark(true)),
      makeButton(event.details.safe, () => chooseInTheDark(false)));
    return;
  }
  stage.append(makeElement("p", fillEventText(event.result), "big"));
  if (game.extraTalks !== 0) {
    stage.append(makeElement("p", game.extraTalks > 0
      ? "You'll have one more conversation tomorrow." : "You'll have one less conversation tomorrow.", "gold"));
  }
  stage.append(makeButton("Wait for morning", startDay, "main-button"));
}

// Flip screen: who was taken, their card, and who voted for whom. Their ability
// stays a secret.
function renderFlip(container) {
  const night = game.lastNight;
  const taken = getPlayer(night.takenId);
  const human = getHuman();

  container.append(makePortraits(null));
  const columns = addBox(container, "columns");
  const main = addBox(columns, "panel");
  const side = addBox(columns, "sidebar");

  const hand = addBox(main, "hand");
  hand.append(makeCard(taken.card, `large turning${taken.isPossessed ? " red" : ""}`));
  const words = addBox(hand, "");
  words.append(makeElement("h2", taken.isHuman ? "You were taken" : `${taken.name} was taken`));
  words.append(makeElement("p",
    `${taken.isHuman ? "Your" : "Their"} card was the ${taken.card}. ` + (taken.isHuman
      ? `Your ability was ${ABILITIES[taken.ability].label}.` : "Nobody finds out what their ability was.")));
  if (isPossessedMode()) {
    const who = taken.isHuman ? "You were" : "They were";
    words.append(makeElement("p", !taken.isPossessed ? `The number is black. ${who} never possessed.`
      : `The number is red. ${who} possessed${taken.turnedOn !== null ? `, since night ${taken.turnedOn}` : " from the start"}.`,
      taken.isPossessed ? "blood" : ""));
  }
  if (night.lastWord) {
    const about = getPlayer(night.lastWord.targetId);
    words.append(makeElement("p", `${taken.name} had the Last word. ${taken.isHuman ? "You" : "They"} voted for ` +
      `${about.isHuman ? "you" : about.name}, and everyone sees the colour of that number: ${night.lastWord.isRed ? "red" : "black"}.`, "gold"));
  }
  if (taken.isHuman && human.knownCard !== human.card) {
    words.append(makeElement("p",
      `Someone swapped your card tonight. You thought you had the ${human.knownCard}.`, "warning"));
  }
  if (night.tiedIds.length > 0) {
    words.append(makeElement("p", `The vote was tied between ${joinNames(night.tiedIds)}. ` +
      (night.wasPicked ? `${taken.isHuman ? "You were" : `${taken.name} was`} trusted the least, so it picked ` +
        `${taken.isHuman ? "you" : "them"}.` : "A second vote settled it."), "muted"));
  }
  if (reactionClashes(taken, taken.card)) {
    words.append(makeElement("p", `${taken.name} ${describeReaction(taken)} at the start. ` +
      (taken.isHuman ? "That didn't fit your card, and they noticed." : "That didn't fit the card.")));
  }
  for (const id of night.savedIds) {
    words.append(makeElement("p", id === human.id
      ? `A Shield protected you. ${describeThrownOut(id)}`
      : `A Shield protected ${getPlayer(id).name}. ${describeThrownOut(id)}`, "gold"));
  }
  // Call out everyone who had claimed the flipped card.
  for (const id of night.liarIds) {
    words.append(makeElement("p", id === human.id
      ? `You claimed the ${taken.card}. Everyone you told knows you lied.`
      : `${getPlayer(id).name} claimed the ${taken.card}. That was a lie.`, "warning"));
  }

  // Anyone who agreed to vote with you, and didn't.
  for (const pact of getPactsToday()) {
    if (pact.toId === human.id && pact.kept === false) {
      words.append(makeElement("p", `${getPlayer(pact.fromId).name} agreed to vote for ` +
        `${getPlayer(pact.targetId).name} with you. They didn't.`, "warning"));
    }
  }

  // If you were taken, explain each vote against you.
  if (taken.isHuman) {
    main.append(makeElement("h3", "Why they did it"));
    if (night.wasPicked) main.append(makeElement("p", "The votes tied twice, and the others trusted you the least."));
    const against = new Map();   // one reason per voter, even if they voted twice
    for (const vote of [...night.votes, ...night.revotes]) {
      if (vote.targetId === taken.id) against.set(vote.voterId, vote);
    }
    main.append(makeList([...against.values()].map(vote => `${getPlayer(vote.voterId).name} ${VOTE_REASONS[vote.reason]}.`)));
  }
  // If you were already out, this is the first you hear of the night's events.
  if (!human.alive && !taken.isHuman) {
    renderNightNotes(main, game.nightNotes.filter(note => note.isPublic));
  }

  const votes = addBox(side, "panel");
  votes.append(makeElement("h3", "The votes"));
  votes.append(makeList(night.votes.map(describeVote)));
  if (night.revotes.length > 0) {
    votes.append(makeElement("h3", "The second vote"));
    votes.append(makeList(night.revotes.map(describeVote)));
  }

  if (isGameOver()) {
    side.append(makeButton(isPossessedMode() ? "See how it ends" : "Go to the door", continueAfterFlip, "main-button"));
  } else if (human.alive) {
    side.append(makeButton("Try to sleep", continueAfterFlip, "main-button"));
  } else {
    side.append(makeButton("Watch the next vote", continueAfterFlip, "main-button"));
    side.append(makeButton("Skip to the end", skipToTheEnd, "second-button"));
    side.append(makeButton("Start a new game", playAgain, "second-button"));
  }
}

// --- The door ---

// Door screen: both cards, the total, and whether the door opened.
function renderDoor(container) {
  const result = getDoorResult();
  const human = getHuman();
  const panel = addBox(container, "panel centred");
  panel.append(makeElement("h2", "The door"));
  if (human.alive && human.knownCard !== human.card) {
    panel.append(makeElement("p",
      `Someone swapped your card last night. You thought you had the ${human.knownCard}.`, "warning"));
  }

  const cards = addBox(panel, "door-cards");
  for (const player of result.finalists) {
    const box = addBox(cards, "");
    box.append(makeCard(player.card, "large"), makeElement("div", player.name));
    if (getKeyBonus(player)) {
      box.append(makeElement("div", `+${getKeyBonus(player)} from the Spare key`, "gold small"));
    }
  }
  panel.append(makeElement("p",
    `Together that's ${result.total}. The door needs ${result.target}.`, "big"));

  let ending;
  if (result.opened) {
    ending = human.alive
      ? "The door opens. You both walk out. You win."
      : "The door opens for them. You are still inside.";
  } else {
    ending = `The door stays shut. The asylum keeps ${human.alive ? "you" : "them"} both. Nobody wins.`;
  }
  panel.append(makeElement("p", ending, result.opened && human.alive ? "quote gold" : "quote"));
  panel.append(makeButton("Play again", playAgain, "main-button"));
}

// ---------------------------------------------------------------
// 11. DEBUG PANEL
// ---------------------------------------------------------------

// Shows or hides the debug panel.
function toggleDebug() {
  debugOn = !debugOn;
  render();
}

// Draws the debug panel: hidden info, relationships and vote scores.
function renderDebug() {
  const panel = document.getElementById("debug");
  panel.hidden = !debugOn;
  panel.replaceChildren();
  if (!debugOn) return;

  const buttons = makeElement("div", "", "row");
  buttons.append(
    makeButton("Simulate 1 AI-only game", () => simulateGame(game.playerCount, true)),
    makeButton(`Simulate ${SIMULATION_GAMES} games`, () => simulateMany(game.playerCount)));
  panel.append(buttons, makeElement("p", "Simulation results appear in the browser console."));

  if (game.players.length === 0) return;   // nothing dealt yet

  panel.append(makeElement("h3", "Players"));
  panel.append(makeTable(
    ["Name", "Card", "Possessed", "Ability", "Personality", "Tell", "Reaction", "Allies"],
    game.players.map(player => [
      player.name + (player.alive ? "" : " (out)"),
      player.card,
      player.isPossessed ? "yes" : "-",
      ABILITIES[player.ability].label + (player.abilityUsed ? " (used)" : ""),
      player.personality || "-",
      player.tell ? TELLS[player.tell].label : "-",
      player.reaction ? REACTIONS[player.reaction].label : "-",
      player.alive ? getAllies(player.id).map(ally => ally.name).join(", ") || "-" : "-"
    ])));

  panel.append(makeElement("h3", "Relationships (how the row feels about the column)"));
  const living = alivePlayers();
  panel.append(makeTable(
    ["", ...living.map(player => player.name)],
    living.map(from => [
      from.name,
      ...living.map(to => from.id === to.id ? "" : formatScore(getRelationship(from.id, to.id)))
    ])));

  renderDebugScores(panel);

  if (getReveals().length > 0) {
    panel.append(makeElement("h3", "The reveal (what was really shown)"));
    panel.append(makeTable(
      ["From", "To", "What happened"],
      getReveals().map(talk => [
        getPlayer(talk.speakerId).name, getPlayer(talk.listenerId).name, describeOutcome(talk)
      ])));
  }

  panel.append(makeElement("h3", "Today's talks (what was really said)"));
  panel.append(makeTable(
    ["Speaker", "Listener", "What happened"],
    getTalksToday().map(talk => [
      getPlayer(talk.speakerId).name, getPlayer(talk.listenerId).name, describeOutcome(talk)
    ])));
}

// Draws each AI's vote scores. By day and on the vote screen these are tonight's;
// on the flip screen they are the ones that were just used.
function renderDebugScores(panel) {
  let rows = [];   // each row: { voterId, scores }
  if (["reveal", "day", "evening", "night", "vote"].includes(game.screen)) {
    rows = alivePlayers().filter(player => !player.isHuman)
      .map(player => ({ voterId: player.id, scores: scoreAllTargets(player) }));
  }
  if (game.screen === "flip") {
    rows = game.lastNight.votes.filter(vote => vote.scores);
  }
  if (rows.length === 0) return;

  // Everyone who was alive for this vote.
  const targets = game.players.filter(player =>
    player.alive || (game.screen === "flip" && player.id === game.lastNight.takenId));

  panel.append(makeElement("h3", "The real alliances"));
  panel.append(makeList(game.alliances.map(alliance =>
    `${alliance.name}: ${joinNames(alliance.memberIds)}`)));
  panel.append(makeElement("h3", "Vote scores: total (weakness / suspicion / dislike / threat / allies / pact / alliance)"));
  panel.append(makeTable(
    ["Voter", ...targets.map(player => player.name)],
    rows.map(row => [
      getPlayer(row.voterId).name,
      ...targets.map(target => {
        const score = row.scores.find(score => score.targetId === target.id);
        return score
          ? `${round(score.total)} (${round(score.weakness)}/${round(score.suspicion)}/${round(score.dislike)}/${score.threat}/${score.allies}/${score.pact}/${score.alliance})`
          : "-";   // itself, or a friend it refuses to vote for
      })
    ]),
    // Highlight the highest score in each row.
    (rowIndex, columnIndex) => {
      const scores = rows[rowIndex].scores;
      const score = scores.find(score => score.targetId === targets[columnIndex - 1]?.id);
      return score && score.total === Math.max(...scores.map(other => other.total));
    }));
}

// Makes a table from a list of headings and a list of rows.
// shouldHighlight(rowIndex, columnIndex) is optional; true makes a cell gold.
function makeTable(headings, rows, shouldHighlight) {
  const table = makeElement("table");
  const headingRow = makeElement("tr");
  for (const heading of headings) headingRow.append(makeElement("th", heading));
  table.append(headingRow);

  rows.forEach((cells, rowIndex) => {
    const row = makeElement("tr");
    cells.forEach((cell, columnIndex) => {
      const highlight = shouldHighlight && shouldHighlight(rowIndex, columnIndex);
      row.append(makeElement("td", String(cell), highlight ? "highlight" : ""));
    });
    table.append(row);
  });

  const wrap = makeElement("div", "", "table-wrap");
  wrap.append(table);
  return wrap;
}

// ---------------------------------------------------------------
// 12. START
// ---------------------------------------------------------------

// Press D, or click the button, to toggle the debug panel.
document.getElementById("debug-button").addEventListener("click", toggleDebug);
document.addEventListener("keydown", event => {
  const isShortcut = event.ctrlKey || event.metaKey || event.altKey;
  if (event.target.tagName === "INPUT") return;   // you're typing your name
  if (event.key.toLowerCase() === "d" && !isShortcut) toggleDebug();
});

// Click anywhere to skip the host's typing. The "true" makes this run before the
// button you clicked does, so it can't skip the next line as well.
document.addEventListener("click", skipHostTyping, true);

// Draw the first screen when the page loads.
render();
