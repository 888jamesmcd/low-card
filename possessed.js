// possessed.js - the rules that only apply in Possessed mode.
//
// The highest cards start out possessed, and know each other. Every third night
// they can turn somebody else. The rest try to work out who they are and vote them
// out. The numbers are in data.js, under POSSESSED and SUSPICION.

// Is this a game of Possessed?
function isPossessedMode() {
  return game.mode === "possessed";
}

// ---------------------------------------------------------------
// WHO IS POSSESSED, AND HOW IT ENDS
// ---------------------------------------------------------------

// Returns everyone still here who is possessed.
function getPossessed() {
  return alivePlayers().filter(player => player.isPossessed);
}

// Are these two both possessed? If so, they know it.
function arePartners(a, b) {
  return a.id !== b.id && a.isPossessed && b.isPossessed;
}

// The cards that start out red: the highest ones.
function getRedCards() {
  return getDeck().slice(-POSSESSED.startWith);
}

// Is this one of the cards that starts out red?
function isRedCard(card) {
  return isPossessedMode() && getRedCards().includes(card);
}

// The numbers that people say they have. Nobody admits to a red one.
function getSayableCards() {
  return getDeck().filter(card => !isRedCard(card));
}

// Runs after the cards are dealt. Decides if you're possessed, by trading your
// card with someone else's, then marks everyone who has one of the highest cards.
function startPossessed() {
  const human = getHuman();
  if (human) {
    const wantsRed = Math.random() < POSSESSED.youChance;
    if (isRedCard(human.card) !== wantsRed) {
      const other = pickRandom(game.players.filter(player => isRedCard(player.card) === wantsRed));
      [human.card, other.card] = [other.card, human.card];
      human.knownCard = human.card;
      other.knownCard = other.card;
    }
  }
  const harmless = Object.keys(ABILITIES).filter(key => ABILITIES[key].modes.includes("possessed") &&
    !ABILITIES[key].forGood && ABILITIES[key].rarity === "common");
  for (const player of game.players) {
    player.isPossessed = isRedCard(player.card);
    if (player.isPossessed && ABILITIES[player.ability].forGood) player.ability = pickRandom(harmless);
    player.isFibber = !player.isHuman && Math.random() < POSSESSED.fibChance;
    for (const other of game.players) {
      player.memory.hunches[other.id] = Math.random() * SUSPICION.maxHunch;
    }
  }
}

// The possessed recognise each other, and trust each other from then on.
function bondPossessed() {
  for (const a of getPossessed()) {
    for (const b of getPossessed()) {
      if (a.id === b.id) continue;
      game.relationships[a.id][b.id] = Math.max(getRelationship(a.id, b.id), POSSESSED.partnerTrust);
    }
  }
}

// Is the game over? In normal mode, it's when two people are left. In Possessed
// mode, it's also when they're all gone, or when they outnumber everyone else.
function isGameOver() {
  const left = alivePlayers().length;
  if (left <= SETTINGS.finalists) return true;
  if (!isPossessedMode()) return false;
  const red = getPossessed().length;
  return red === 0 || red > left - red;
}

// Which side has won: "good" or "possessed".
function getWinningSide() {
  return getPossessed().length === 0 ? "good" : "possessed";
}

// ---------------------------------------------------------------
// TURNING SOMEONE
// ---------------------------------------------------------------

// Is this game big enough for the possessed to turn people? There have to be
// enough left after the vote on their first chance.
function canTurnPeople() {
  return isPossessedMode() && game.playerCount - POSSESSED.everyNights >= POSSESSED.minPeople;
}

// Would turning one more person make the possessed half the room or more?
function wouldBeTooMany() {
  return (getPossessed().length + 1) * 2 >= alivePlayers().length;
}

// How many nights until the possessed can turn someone: 0 is tonight. Returns
// null if there won't be enough people left by then, or the game is too small.
function nightsUntilPossession() {
  if (!canTurnPeople()) return null;
  const hasVoted = game.nights.length >= game.day;
  for (let day = game.day; ; day++) {
    const left = alivePlayers().length - (day - game.day) - (hasVoted ? 0 : 1);
    if (left < POSSESSED.minPeople) return null;
    if (day % POSSESSED.everyNights === 0) return day - game.day;
  }
}

// After tonight's vote, can they turn someone?
function isPossessionDue() {
  return isPossessedMode() && !isGameOver() && nightsUntilPossession() === 0 && !wouldBeTooMany();
}

// Returns everyone the possessed could turn.
function getTurnable() {
  return alivePlayers().filter(player => !player.isPossessed);
}

// Who the AIs turn: someone people trust, and don't suspect.
function pickWhoToTurn() {
  const score = player => (getTrustFromOthers(player.id) - getHeat(player)) / 2 +
    Math.random() * POSSESSED.turnLuck;
  return getTurnable().map(player => ({ player: player, score: score(player) }))
    .sort((a, b) => b.score - a.score)[0].player;
}

// The possessed try to turn someone. Salt keeps them out. Either way, the salt
// is gone by morning.
function tryToTurn(target) {
  const isBlocked = game.saltedIds.includes(target.id);
  game.saltedIds = [];
  game.possession = { day: game.day, targetId: target.id, isBlocked: isBlocked };
  if (isBlocked) return;
  target.isPossessed = true;
  target.turnedOn = game.day;
  bondPossessed();
}

// Runs after a vote when you're not there to see it, or in a simulation.
function runPossession() {
  if (isPossessionDue()) tryToTurn(pickWhoToTurn());
}

// Runs after a vote you were there for. If you're possessed, you choose. If you
// aren't, you only see it when they come for you.
function startPossession() {
  const human = getHuman();
  game.possession = null;
  if (!human.alive || !human.isPossessed) {
    tryToTurn(pickWhoToTurn());
    if (game.possession.targetId !== human.id) {
      leavePossession();
      return;
    }
  }
  game.screen = "possess";
  playSound("creak");
  render();
}

// Runs when you pick who to turn.
function choosePossession(playerId) {
  tryToTurn(getPlayer(playerId));
  playSound("taken");
  render();
}

// Carries on after a possession, unless it has decided the game.
function leavePossession() {
  if (isGameOver()) showEnd();
  else goToNextDay();
}

// What you hear about it in the morning.
function describePossessionNews() {
  const news = game.possession;
  const human = getHuman();
  if (!human) return null;   // in a simulation
  if (!news || news.day !== game.day - 1) {
    // It was the night for it, but there were too many of them already.
    const wasDue = canTurnPeople() && game.day > 1 && (game.day - 1) % POSSESSED.everyNights === 0 &&
      alivePlayers().length >= POSSESSED.minPeople;
    if (!wasDue) return null;
    return human.isPossessed ? "You couldn't turn anyone last night. There are too many of you already."
      : "Nobody was turned last night. That means there are too many of them already.";
  }
  const name = getPlayer(news.targetId).name;
  if (news.isBlocked) {
    return "Something tried to get into one of you last night. There's a line of salt on the floor, and it stopped there.";
  }
  if (news.targetId === human.id) return "You're one of them now. Nobody else knows.";
  return human.isPossessed ? `${name} is one of you now.`
    : "Somebody's number turned red in the night. You don't know whose.";
}

// ---------------------------------------------------------------
// SUSPICION
// ---------------------------------------------------------------

// Adds up every clue one player has about another. Returns the points for each
// kind of clue. This is always worked out fresh, so it changes as they learn more.
function getClues(viewer, target) {
  return {
    Colour: getColourClue(viewer, target),
    Number: getNumberClue(viewer, target),
    Votes: getVoteClue(target),
    Accused: getAccusedClue(viewer, target),
    Heard: Math.min(SUSPICION.maxHeard, viewer.memory.doubts[target.id] || 0),
    Look: viewer.memory.hunches[target.id] +
      (game.day <= FIRST_IMPRESSION_NIGHTS ? REACTIONS[target.reaction].weakness * SUSPICION.reaction : 0)
  };
}

// How much one player suspects another, in points. See SUSPICION in data.js.
function getSuspicion(viewer, target) {
  return Object.values(getClues(viewer, target)).reduce((sum, points) => sum + points, 0);
}

// The colour of someone's number, if this player has seen it.
function getColourClue(viewer, target) {
  const seen = viewer.memory.colours[target.id];
  if (!seen) return 0;
  if (seen.isRed) return SUSPICION.certain;
  const isOld = game.players.some(player => player.turnedOn !== null && player.turnedOn >= seen.day);
  return isOld ? SUSPICION.clearedOld : SUSPICION.cleared;
}

// Does the number they've given make sense?
function getNumberClue(viewer, target) {
  const claims = viewer.memory.claims.filter(claim => claim.aboutId === target.id);
  const inPerson = claims.filter(claim => claim.fromId === target.id);
  const file = viewer.memory.files[target.id];
  let points = 0;
  if (file) points += file.some(isRedCard) ? SUSPICION.fileRed : SUSPICION.fileClear;

  if (claims.length === 0) {
    const silent = Math.min(SUSPICION.maxSilent, SUSPICION.silent * game.day);
    return points + (viewer.memory.refused.includes(target.id) ? SUSPICION.refused : silent);
  }
  const latest = (inPerson.length > 0 ? inPerson : claims).at(-1).card;
  const isTaken = latest === viewer.card ||
    game.players.some(player => !player.alive && player.card === latest);
  const isWrong = isTaken || (file && !file.includes(latest)) || isRedCard(latest);
  // Someone who only heard it second hand allows for a mix-up.
  if (isWrong) return points + (inPerson.length > 0 ? SUSPICION.provenLie : SUSPICION.clash);
  if (new Set(inPerson.map(claim => claim.card)).size > 1) return points + SUSPICION.changedNumber;

  const rivals = [...new Set(viewer.memory.claims.filter(claim =>
    claim.card === latest && claim.aboutId !== target.id).map(claim => claim.aboutId))]
    .filter(id => id !== viewer.id);
  // If they know about the other one, that settles it.
  const colourOf = id => viewer.memory.colours[id];
  if (rivals.some(id => colourOf(id) && !colourOf(id).isRed)) return points + SUSPICION.provenLie;
  const unexplained = rivals.filter(id => !colourOf(id));
  return points + (unexplained.length > 0 ? SUSPICION.clash * unexplained.length : SUSPICION.goodNumber);
}

// How have they voted, now that we know what those people were?
function getVoteClue(target) {
  let points = 0;
  for (const night of game.nights) {
    const votes = night.votes.filter(vote => vote.voterId === target.id);
    if (votes.length === 0) continue;
    const votedForThem = votes.some(vote => vote.targetId === night.takenId);
    if (night.wasRed) points += votedForThem ? SUSPICION.votedOutRed : SUSPICION.sparedRed;
    else if (votedForThem) points += SUSPICION.votedOutGood;
  }
  return points;
}

// Everything that's been said in front of everyone, by them or about them.
function getAccusedClue(viewer, target) {
  let points = 0;
  for (const accusation of game.accusations) {
    const about = getPlayer(accusation.aboutId);
    if (about.id === target.id && accusation.fromId !== viewer.id) {
      // A stranger is believed if they have proof, but not if they don't.
      const trust = getRelationship(viewer.id, accusation.fromId);
      const trusts = accusation.hasProof ? trust >= 0 : trust > 0;
      points += (accusation.hasProof ? SUSPICION.lanternClaim : SUSPICION.accusation) *
        (trusts ? 1 : SUSPICION.distrusted);
    }
    if (accusation.fromId !== target.id) continue;
    // Were they right? You also know the truth if it was about you.
    const isWrong = about.id === viewer.id || (!about.alive && !about.isPossessed);
    if (isWrong) points += accusation.hasProof ? SUSPICION.wrongLantern : SUSPICION.wrongAccuser;
    else if (!about.alive) points += SUSPICION.rightAccuser;
  }
  points += game.pinnedIds.filter(id => id === target.id).length * SUSPICION.note;
  const claimed = viewer.memory.abilityClaims[target.id];
  if (claimed && ABILITIES[claimed].forGood && !viewer.isHuman && takesTheirWord(viewer, target)) {
    points += SUSPICION.helpfulAbility;
  }
  return points;
}

// How much the good AIs suspect someone, on average.
function getHeat(target) {
  const others = alivePlayers().filter(player =>
    player.id !== target.id && !player.isHuman && !player.isPossessed);
  return others.length === 0 ? 0 : average(others.map(other => getSuspicion(other, target)));
}

// An AI is warned about someone, and believes it.
function addDoubt(ai, aboutId, points) {
  ai.memory.doubts[aboutId] = (ai.memory.doubts[aboutId] || 0) + points;
}

// Who this AI would name, if asked. Returns { player, points }, or null. The
// possessed name whichever good person is already in the most trouble.
function getMainSuspect(ai) {
  const options = alivePlayers().filter(player => player.id !== ai.id && !arePartners(ai, player))
    .map(player => ({ player: player, points: ai.isPossessed ? getHeat(player) : getSuspicion(ai, player) }))
    .sort((a, b) => b.points - a.points);
  return options.length > 0 ? options[0] : null;
}

// Is this the person an AI would name, if you asked who it suspects? Then it
// shouldn't stick up for them, even if they're friends.
function isMainSuspect(ai, other) {
  if (!isPossessedMode()) return false;
  const suspect = getMainSuspect(ai);
  return suspect !== null && suspect.player.id === other.id && suspect.points >= SUSPICION.suspectFrom;
}

// Describes a suspicion in a few words.
function getSuspicionWord(points) {
  if (points >= SUSPICION.sureFrom) return "is sure you're possessed";
  if (points >= SUSPICION.strongFrom) return "suspects you";
  if (points >= SUSPICION.suspectFrom) return "isn't sure about you";
  return "doesn't suspect you";
}

// ---------------------------------------------------------------
// HOW THE AIs PLAY
// ---------------------------------------------------------------

// Scores a target for a vote, in the same shape as scoreAlone() in game.js.
function scorePossessed(voter, target) {
  const weights = PERSONALITIES[voter.personality];
  let suspicion;
  let threat = 0;
  if (!voter.isPossessed) {
    suspicion = getSuspicion(voter, target);
  } else if (arePartners(voter, target)) {
    // Once someone is done for, voting for them makes the rest look good.
    const heat = getHeat(target);
    suspicion = heat >= SUSPICION.giveUpOn ? heat : SUSPICION.sparePartner;
  } else {
    // They go along with the crowd, and a little after anyone who knows too much.
    suspicion = getHeat(target) + voter.memory.hunches[target.id];
    const knows = Object.keys(target.memory.colours).some(id =>
      target.memory.colours[id].isRed && getPlayer(Number(id)).alive);
    if (knows) threat = SUSPICION.knowsTooMuch;
  }
  const dislike = -getRelationship(voter.id, target.id) * weights.dislike * SUSPICION.dislike;
  const hasPact = getPactsToday().some(pact => pact.fromId === voter.id && pact.targetId === target.id);
  const pact = hasPact ? VOTING.pactPoints : 0;
  return {
    targetId: target.id, weakness: 0, suspicion: suspicion, dislike: dislike,
    threat: threat, allies: 0, pact: pact,
    total: suspicion + dislike + threat + pact
  };
}

// Would this AI vote for someone because you asked?
function agreesToHunt(ai, target) {
  const trust = getRelationship(ai.id, getHuman().id);
  if (trust < 0 || findPromiseToday(ai.id, target.id)) return false;
  if (arePartners(ai, target)) return getHeat(target) >= SUSPICION.giveUpOn;
  if (arePartners(ai, getHuman())) return true;
  const points = ai.isPossessed ? getHeat(target) : getSuspicion(ai, target);
  const isFriend = areAllied(ai.id, target.id) || inSameAlliance(ai.id, target.id);
  if (isFriend && !isMainSuspect(ai, target)) return points >= SUSPICION.sureFrom;
  return trust / 2 + points >= CHAT.agreeFrom;
}

// Is this AI so sure about someone that it won't stick up for them any more?
function hasGivenUpOn(ai, target) {
  if (!isPossessedMode()) return false;
  return ai.isPossessed ? getHeat(target) >= SUSPICION.giveUpOn
    : getSuspicion(ai, target) >= SUSPICION.sureFrom;
}

// Which number an AI says it has. Good people tell the truth, apart from a few
// who panic. The possessed pick a number and stick to it for as long as they can.
function chooseNumberToSay(ai) {
  const isLying = isRedCard(ai.card) || ai.isFibber;
  if (!isLying) return ai.card;
  const partnerLies = game.players.filter(player => arePartners(ai, player)).map(player => player.lieCard);
  const options = getPossibleCards(ai).filter(card => !isRedCard(card) && !partnerLies.includes(card));
  if (options.includes(ai.lieCard)) return ai.lieCard;
  if (options.length === 0) return ai.lieCard || pickRandom(getSayableCards());

  const heard = ai.memory.claims.map(claim => claim.card);
  const weights = {};
  for (const card of options) weights[card] = heard.includes(card) ? LIES.claimedWeight : 1;
  ai.lieCard = Number(pickWeighted(weights));
  return ai.lieCard;
}

// Which ability an AI says it has, or null if it won't say.
function choosePossessedAbilityClaim(ai) {
  if (ai.isPossessed && !ABILITIES[ai.ability].forGood && Math.random() < POSSESSED.bluffLantern) return "lantern";
  return ABILITIES[ai.ability].claimable && !ai.abilityUsed ? ai.ability : null;
}

// What an AI says when you ask who it suspects.
function answerSuspect(ai) {
  const human = getHuman();
  const say = (key, other) => fillLine(key, { other: other ? other.name : "" }, ai, false);
  const suspect = getMainSuspect(ai);
  if (arePartners(ai, human) && suspect) return say("suspectPartner", suspect.player);
  if (getRelationship(ai.id, human.id) < 0) return fillLine("replyRefused", {}, ai, false);
  if (!suspect || suspect.points < SUSPICION.suspectFrom) return say("suspectUnsure");
  if (suspect.player.isHuman) return say(suspect.points >= SUSPICION.strongFrom ? "suspectYou" : "suspectUnsure");
  return say("suspect" + getMainClue(ai, suspect.player), suspect.player);
}

// The clue that counts most against someone, as the end of a key in
// POSSESSED_LINES, such as "Number".
function getMainClue(ai, target) {
  const clues = getClues(ai, target);
  return Object.keys(clues).sort((a, b) => clues[b] - clues[a])[0];
}

// What an AI says about one person, if it has a strong view. Returns null if not.
function getViewOf(ai, other) {
  if (!isPossessedMode()) return null;
  const say = key => fillLine(key, { other: other.name }, ai, false);
  const isPartner = arePartners(ai, other);
  if (isPartner && arePartners(ai, getHuman())) return null;
  if (isPartner) return getHeat(other) >= SUSPICION.giveUpOn ? say("suspectAccused") : say("suspectCleared");
  const points = ai.isPossessed ? getHeat(other) : getSuspicion(ai, other);
  if (points <= -SUSPICION.suspectFrom) return say("suspectCleared");
  return points >= SUSPICION.suspectFrom ? say("suspect" + getMainClue(ai, other)) : null;
}

// --- Accusing someone in front of everyone ---

// Records an accusation. hasProof means they say a Lantern showed them.
function accuse(fromId, aboutId, hasProof) {
  game.accusations.push({ day: game.day, fromId: fromId, aboutId: aboutId, hasProof: hasProof });
  changeRelationship(aboutId, fromId, RELATIONSHIP.caughtLying);
}

// In the evening, anyone who has seen a red number says so. Now and then, one of
// the possessed who feels cornered makes it up.
function runAccusations() {
  for (const ai of shuffle(alivePlayers().filter(player => !player.isHuman))) {
    const hasAccused = id => game.accusations.some(accusation =>
      accusation.fromId === ai.id && accusation.aboutId === id);
    let target;
    if (!ai.isPossessed) {
      target = alivePlayers().find(player => player.id !== ai.id && !hasAccused(player.id) &&
        ai.memory.colours[player.id]?.isRed && ai.memory.colours[player.id].isOwn);
    } else if (getHeat(ai) >= SUSPICION.strongFrom && Math.random() < POSSESSED.falseAccuse &&
        !game.accusations.some(accusation => accusation.fromId === ai.id)) {
      target = getMainSuspect(ai)?.player;
    }
    if (!target) continue;
    accuse(ai.id, target.id, true);
    const proof = ai.memory.colours[target.id]?.isMemory ? "I remember what I was. So is "
      : "I held my Lantern up to ";
    game.scandals.push(`${ai.name} stands up and looks at ${target.isHuman ? "you" : target.name}. ` +
      `"${proof}${target.isHuman ? (game.humanName || "you") : target.name}. The number is red." ${target.isHuman ? "Everyone turns to look at you." : `${target.name} says it's a lie.`}`);
  }
}

// Runs when you accuse someone in the evening. You can do it once a day.
function accuseInPublic(playerId) {
  const human = getHuman();
  const seen = human.memory.colours[playerId];
  accuse(human.id, playerId, Boolean(seen && seen.isRed && seen.isOwn));
  chooseTargets();
  const target = getPlayer(playerId);
  const convinced = alivePlayers().filter(player => !player.isHuman && player.id !== playerId &&
    getMainSuspect(player)?.player.id === playerId && getSuspicion(player, target) >= SUSPICION.suspectFrom);
  game.accusedToday = `You stand up and say it: ${target.name} is possessed. ` +
    (convinced.length === 0 ? "Nobody says a word." : `${joinNames(convinced.map(player => player.id))} ` +
      `${convinced.length === 1 ? "nods" : "nod"}. ${convinced.length < 3 ? "The rest look at the floor." : ""}`);
  render();
}

// ---------------------------------------------------------------
// ABILITIES
// ---------------------------------------------------------------

// Lantern: the user sees the colour of someone's number.
function useLantern(user, target) {
  user.memory.colours[target.id] = { isRed: target.isPossessed, day: game.day, isOwn: true };
  if (user.isHuman) {
    addNote(`You hold the Lantern up to ${target.name}'s card. The number is ` +
      `${target.isPossessed ? "red. They're possessed." : "black. They aren't possessed, for now."}`, false, "lantern");
  }
}

// Old file: the user learns two numbers, and one of them is the target's.
function useOldFile(user, target) {
  const wrong = pickRandom(getDeck().filter(card => card !== target.card && card !== user.card));
  const cards = [target.card, wrong].sort((a, b) => a - b);
  user.memory.files[target.id] = cards;
  if (user.isHuman) {
    addNote(`${target.name}'s file has two numbers in it, the ${cards[0]} and the ${cards[1]}. ` +
      "One of them is theirs.", false, "oldFile");
  }
}

// Salt: the target can't be turned the next time the possessed try.
function useSalt(user, target) {
  game.saltedIds.push(target.id);
  if (user.isHuman) {
    addNote(`You pour a line of salt around ${target.isHuman ? "your own bed" : `${target.name}'s bed`}. ` +
      "It will hold for one possession.", false, "salt");
  }
}

// Exorcism: someone who was turned comes back, and remembers who the others are.
function useExorcism(user, target) {
  const works = target.isPossessed && target.turnedOn !== null;
  if (!works) {
    if (user.isHuman) {
      addNote(`You say the words over ${target.name}. Nothing happens. They were never turned, ` +
        "or they've been like this from the start.", false, "exorcism");
    }
    return;
  }
  for (const other of getPossessed()) {
    if (other.id !== target.id) target.memory.colours[other.id] = { isRed: true, day: game.day, isOwn: true, isMemory: true };
  }
  target.isPossessed = false;
  target.turnedOn = null;
  for (const viewer of game.players) {
    viewer.memory.colours[target.id] = { isRed: false, day: game.day, isOwn: false };
  }
  addNote(`Someone says the old words over ${target.isHuman ? "you" : target.name}. ` +
    `${target.isHuman ? "You cough up something black, and your number" : "They cough up something black, and their number"} ` +
    `fades from red to black.${target.isHuman ? " You remember who the others are." : ""}`, true, "exorcism");
}

// Pinned note: everyone reads that this person is possessed.
function usePinnedNote(user, target) {
  game.pinnedIds.push(target.id);
  addNote(`There's a note pinned to the wall. "${target.isHuman ? (game.humanName || "The quiet one") : target.name} ` +
    `is possessed." ${user.isHuman ? "Nobody knows you wrote it." : "Nobody admits to writing it."}`, true, "pinnedNote");
}

// Last word: if the person taken had it, everyone learns the colour of whoever
// they voted for. Returns { targetId, isRed }, or null.
function playLastWord(taken, votes) {
  if (!hasPassive(taken, "lastWord")) return null;
  const vote = votes.find(vote => vote.voterId === taken.id);
  if (!vote || !getPlayer(vote.targetId).alive) return null;
  const target = getPlayer(vote.targetId);
  for (const viewer of game.players) {
    viewer.memory.colours[target.id] = { isRed: target.isPossessed, day: game.day, isOwn: false };
  }
  return { targetId: target.id, isRed: target.isPossessed };
}

// Decides how an AI uses its ability in this mode. Returns { target }, or null to
// save it for later.
function choosePossessedAbilityUse(ai) {
  const others = alivePlayers().filter(player => player.id !== ai.id && !arePartners(ai, player));
  const bySuspicion = [...others].sort((a, b) => getSuspicion(ai, b) - getSuspicion(ai, a));
  const top = ai.isPossessed ? getMainSuspect(ai) : { player: bySuspicion[0], points: getSuspicion(ai, bySuspicion[0]) };
  const isStrong = top !== null && top.points >= SUSPICION.strongFrom;

  if (ABILITIES[ai.ability].forGood && ai.isPossessed) return null;   // they were turned, and won't help now
  if (ai.ability === "lantern" || ai.ability === "oldFile") {
    // Check someone it isn't sure about yet.
    const unsure = bySuspicion.filter(player => getSuspicion(ai, player) < SUSPICION.sureFrom &&
      !ai.memory.colours[player.id]);
    return unsure.length > 0 ? { target: pickRandom(unsure.slice(0, 3)) } : null;
  }
  if (ai.ability === "salt") {
    if (nightsUntilPossession() !== 0) return null;
    const friend = others.find(player => getRelationship(ai.id, player.id) >= ABILITY_NUMBERS.shieldFriendFrom);
    return { target: friend && Math.random() < ABILITY_NUMBERS.shieldFriend ? friend : ai };
  }
  if (ai.ability === "exorcism") {
    const someoneTurned = game.possession !== null && !game.possession.isBlocked;
    return someoneTurned && isStrong ? { target: top.player } : null;
  }
  if (ai.ability === "silence" && ai.isPossessed) {
    // Keep whoever knows the most about them from voting.
    const danger = player => Math.max(...getPossessed().map(red => getSuspicion(player, red)));
    const worst = others.sort((a, b) => danger(b) - danger(a))[0];
    return danger(worst) >= SUSPICION.strongFrom ? { target: worst } : null;
  }
  if (ai.ability === "silence" && isStrong) return { target: top.player };
  if (ai.ability === "pinnedNote" && isStrong) return { target: top.player };
  if (ai.ability === "doubleVote" && isStrong) return { target: null };
  return null;
}

// ---------------------------------------------------------------
// DRAWING THE SCREENS (reads `game`, never changes it)
// ---------------------------------------------------------------

// Is this someone whose red number you can see? Yours, a partner's, or anyone
// who has been taken.
function showsRed(player) {
  if (!isPossessedMode() || !player.isPossessed) return false;
  const human = getHuman();
  return !player.alive || player.isHuman || (human.isPossessed && human.alive) || isGameOver();
}

// What it says beside your card.
function renderMySide(container) {
  const human = getHuman();
  const partners = getPossessed().filter(player => !player.isHuman);
  if (human.isPossessed) {
    container.append(makeElement("p", "The number is red. You're possessed.", "blood"));
    container.append(makeElement("p", partners.length > 0
      ? `So ${partners.length === 1 ? "is" : "are"} ${joinNames(partners.map(player => player.id))}.`
      : "You're the only one left."));
    container.append(makeElement("h3", "To win"));
    container.append(makeElement("p", "Get one of you to the last two, or outnumber the rest. Don't let them find out."));
    return;
  }
  container.append(makeElement("p", "The number is black. You're still you."));
  container.append(makeElement("h3", "To win"));
  container.append(makeElement("p", `Get rid of everyone who's possessed. The ${getRedCards().join(" and the ")} ` +
    "started out that way."));
}

// For the top of the page: when the next possession is.
function describeNextPossession() {
  const nights = nightsUntilPossession();
  return nights === 0 ? "Possession tonight" : `Possession in ${nights} night${nights === 1 ? "" : "s"}`;
}

// What you've found out about someone, for the "what you know" panel.
function describeFindings(player) {
  const human = getHuman();
  if (arePartners(human, player)) return { text: "Possessed, like you", className: "blood" };
  const parts = [];
  const seen = human.memory.colours[player.id];
  const file = human.memory.files[player.id];
  if (seen) parts.push(seen.isRed ? "Their number is red" : `Number was black on night ${seen.day}`);
  if (file) parts.push(`File says ${file[0]} or ${file[1]}`);
  return parts.length === 0 ? null : { text: parts.join(" · "), className: seen && seen.isRed ? "blood" : "gold" };
}

// In the evening you can accuse someone in front of everyone.
function renderAccuse(container) {
  container.append(makeElement("h3", "Accuse someone"));
  if (game.accusedToday) {
    container.append(makeElement("p", game.accusedToday, "big"));
    return;
  }
  container.append(makeElement("p", "Say it in front of everyone. They'll remember who you named, " +
    "and whether you were right.", "muted small"));
  const row = addBox(container, "row");
  for (const player of alivePlayers().filter(player => !player.isHuman)) {
    const button = makeButton(player.name, () => accuseInPublic(player.id));
    button.disabled = game.accusations.some(accusation =>   // saying it again adds nothing
      accusation.fromId === getHuman().id && accusation.aboutId === player.id);
    row.append(button);
  }
}

// Possession screen: you choose who to turn, or it happens to you.
function renderPossess(container) {
  const human = getHuman();
  const stage = addBox(container, "stage");
  const result = game.possession;

  if (result === null) {
    stage.append(makeElement("p", "The others are asleep. There's room in one of them.", "quote scene"));
    stage.append(makeElement("p", "Who do you turn? They'll be on your side from tomorrow.", "big"));
    const row = addBox(stage, "choices");
    for (const player of getTurnable()) {
      row.append(makeButton(player.name, () => choosePossession(player.id)));
    }
    return;
  }

  const target = getPlayer(result.targetId);
  if (target.isHuman && result.isBlocked) {
    stage.append(makeElement("p", "Something leans over your bed all night. In the morning there's a line of salt " +
      "around it, and something has walked up and down the other side.", "quote scene"));
  } else if (target.isHuman) {
    stage.append(makeElement("p", "You wake with your mouth already open. Something cold climbs in, and gets comfortable.", "quote scene"));
    stage.append(makeCard(human.card, "large turning red"));
    const others = getPossessed().filter(player => !player.isHuman).map(player => player.id);
    stage.append(makeElement("p", "Your number has turned red. You're one of them now, and you win if they win.", "big"));
    if (others.length > 0) stage.append(makeElement("p", `The others: ${joinNames(others)}.`, "blood"));
  } else if (result.isBlocked) {
    stage.append(makeElement("p", `There's salt around ${target.name}'s bed. You can't cross it. ` +
      "You try until it gets light.", "quote scene"));
  } else {
    stage.append(makeElement("p", `${target.name} sits up, smiling, with somebody else's smile. ` +
      "You hold hands in the dark for a while.", "quote scene"));
    stage.append(makeElement("p", `${target.name} is one of you now.`, "blood"));
  }
  stage.append(makeButton("Wait for morning", leavePossession, "main-button"));
}

// The end of a game of Possessed: who won, and what everyone was.
function renderPossessedEnd(container) {
  const human = getHuman();
  const didGoodWin = getWinningSide() === "good";
  const youWon = didYouWin();
  const left = alivePlayers();
  const panel = addBox(container, "panel centred");
  panel.append(makeElement("h2", youWon ? "You win" : "You lose"));

  let story;
  if (didGoodWin) {
    story = `The last of them is gone. Somewhere, a bolt slides back, and the door swings open. ` +
      (human.alive ? "You walk out with the others, into the morning."
        : human.isPossessed ? "They burn your card before they go." : "They say your name on the way out.");
  } else if (left.length <= SETTINGS.finalists && getPossessed().length === 1) {
    const red = getPossessed()[0];
    const other = left.find(player => player.id !== red.id);
    if (human.alive && human.isPossessed) {
      story = `${other.name} reaches for the door, then sees your face. There's nobody left to hear it. You win, and you're still hungry.`;
    } else if (human.alive) {
      story = `Only you and ${red.name} are left. ${red.name} turns the card round, and the number is red. The lights go out one by one.`;
    } else {
      story = `${red.name} and ${other.name} are the last two. ${red.name} turns the card round. The number is red. ${other.name} doesn't have time to scream.`;
    }
  } else {
    story = left.length <= SETTINGS.finalists
      ? "The last two look at each other and start to laugh, in the same voice. There's nobody left to find."
      : "Nobody is pretending any more. There are more of them than there are of the rest, and the lights are going out.";
  }
  panel.append(makeElement("p", story, youWon ? "quote gold" : "quote"));
  if (youWon && !human.alive) panel.append(makeElement("p", "You didn't live to see it, but your side won.", "muted"));

  panel.append(makeElement("h3", "What everyone was"));
  const cards = addBox(panel, "end-cards");
  for (const player of game.players) {
    const box = addBox(cards, player.alive ? "" : "gone");
    box.append(makeCard(player.card, player.isPossessed ? "red" : ""), makeElement("div", player.name));
    box.append(makeElement("div", !player.isPossessed ? "good"
      : player.turnedOn === null ? "possessed" : `turned on night ${player.turnedOn}`,
      `small ${player.isPossessed ? "blood" : "muted"}`));
  }
  panel.append(makeButton("Play again", playAgain, "main-button"));
}
