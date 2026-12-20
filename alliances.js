// alliances.js - groups who agree on one person to vote for.
//
// AIs form alliances by themselves, out of people who get on. You only join
// one by agreeing to it in a conversation.
//
// Anyone can be in more than one at once, but that's a secret. Every evening
// there's a chance that it comes out, and then everybody knows (catchTwoTimers).

// Returns every alliance a player is in.
function getAlliances(playerId) {
  return game.alliances.filter(alliance => alliance.memberIds.includes(playerId));
}

// Returns the first alliance a player joined, or null. It's the one they admit to.
function getAlliance(playerId) {
  return getAlliances(playerId)[0] || null;
}

// Returns an alliance that both of these players are in, or undefined.
function findSharedAlliance(idA, idB) {
  return idA === idB ? undefined
    : getAlliances(idA).find(alliance => alliance.memberIds.includes(idB));
}

// Does this alliance have space for one more?
function hasRoom(alliance) {
  return alliance.memberIds.length < getMaxAllianceSize();
}

// Are these two players in the same alliance?
function inSameAlliance(idA, idB) {
  return findSharedAlliance(idA, idB) !== undefined;
}

// The most people an alliance can have: half of everyone left, but at least two.
function getMaxAllianceSize() {
  return Math.max(2, Math.floor(alivePlayers().length / 2));
}

// How well two players get on. Only their feelings count if one of them is you.
function getBond(idA, idB) {
  if (getPlayer(idA).isHuman) return getRelationship(idB, idA);
  if (getPlayer(idB).isHuman) return getRelationship(idA, idB);
  return (getRelationship(idA, idB) + getRelationship(idB, idA)) / 2;
}

// How well a player gets on with an alliance, on average.
function getBondWith(playerId, alliance) {
  const others = alliance.memberIds.filter(id => id !== playerId);
  return average(others.map(id => getBond(playerId, id)));
}

// Updates every alliance: people leave, then people join, then new ones form.
function updateAlliances() {
  game.joinRequests = [];
  catchTwoTimers();
  removeUnhappyMembers();
  removeSuspects();
  joinAlliances();
  pairUpLoners();
  joinAlliances();   // anyone left over may like one of the new ones
  chooseTargets();
  updateMyLinks();
}

// Each AI without an alliance joins the one it likes best, if there's room. Now
// and then, one that already has an alliance secretly joins a second.
function joinAlliances() {
  for (const player of shuffle(alivePlayers().filter(player => !player.isHuman))) {
    const mine = getAlliances(player.id);
    if (game.joinRequests.some(request => request.playerId === player.id)) continue;
    const isTempted = mine.length < ALLIANCES.maxEach && Math.random() < ALLIANCES.secondChance;
    if (mine.length > 0 && !isTempted) continue;
    const options = game.alliances.filter(alliance => !mine.includes(alliance) && hasRoom(alliance) &&
      getBondWith(player.id, alliance) >= (mine.length > 0 ? ALLIANCES.secondFrom : ALLIANCES.joinFrom));
    if (options.length === 0) continue;
    options.sort((a, b) => getBondWith(player.id, b) - getBondWith(player.id, a));
    // Nobody joins your alliance unless you let them in.
    if (options[0].memberIds.includes(getHuman()?.id)) {
      const spaces = getMaxAllianceSize() - options[0].memberIds.length;
      const asking = game.joinRequests.filter(request => request.allianceName === options[0].name);
      if (asking.length < spaces) {
        game.joinRequests.push({ playerId: player.id, allianceName: options[0].name });
      }
      continue;
    }
    addMember(options[0], player.id);
  }
}

// Your answer to someone who wants to join your alliance. Turning them away
// costs you some of their trust.
function answerRequest(playerId, isYes) {
  const request = game.joinRequests.find(request => request.playerId === playerId);
  game.joinRequests = game.joinRequests.filter(other => other !== request);
  const player = getPlayer(playerId);
  const mine = getAlliances(getHuman().id).find(alliance => alliance.name === request.allianceName);
  if (isYes && mine) {
    addMember(mine, playerId);
    chooseTargets();
    updateMyLinks();
  } else {
    changeRelationship(playerId, getHuman().id, ALLIANCES.turnedAway);
    game.allianceNews.push(`You turned ${player.name} away.`);
  }
  render();
}

// Anyone you haven't answered by the time of the vote takes it as a no.
function closeRequests() {
  for (const request of [...game.joinRequests]) answerRequest(request.playerId, false);
}

// Anyone in more than one alliance may be found out. Their alliances all throw
// them out, and everybody hears about it. They get away with it the first evening.
function catchTwoTimers() {
  for (const player of shuffle(alivePlayers())) {
    const count = getAlliances(player.id).length;
    const isNew = game.twoTimingSince[player.id] === undefined;
    if (count < 2) delete game.twoTimingSince[player.id];
    else if (isNew) game.twoTimingSince[player.id] = game.day;
    else if (Math.random() < getFoundOutChance(count)) exposeTwoTimer(player);
  }
}

// The chance each evening of being found out, if you're in this many alliances.
function getFoundOutChance(count) {
  return Math.min(1, Math.max(0, count - 1) * ALLIANCES.foundOutChance);
}

// Says how likely you are to be found out, for the warnings.
function describeFoundOutChance() {
  const human = getHuman();
  const chance = Math.round(100 * getFoundOutChance(getAlliances(human.id).length));
  const since = game.twoTimingSince[human.id];
  return since === undefined || since === game.day
    ? `You'll get away with it tonight. After that, there's a ${chance}% chance every evening that you're found out`
    : `There's a ${chance}% chance every evening that you're found out`;
}

// Somebody's secret comes out.
function exposeTwoTimer(player) {
  const groups = getAlliances(player.id);
  const sides = groups.map(group => joinNames(group.memberIds.filter(id => id !== player.id)));
  const betrayedIds = groups.flatMap(group => group.memberIds);
  for (const other of alivePlayers()) {
    if (other.id === player.id) continue;
    changeRelationship(other.id, player.id,
      betrayedIds.includes(other.id) ? ALLIANCES.foundOut : ALLIANCES.heardAboutIt);
  }
  for (const group of groups) group.memberIds = group.memberIds.filter(id => id !== player.id);
  delete game.twoTimingSince[player.id];
  const who = player.isHuman ? "You've" : `${player.name} has`;
  game.scandals.push(`${who} been found out, in ${groups.length} alliances at once: with ` +
    `${sides.join("; and with ")}. They've all thrown ${player.isHuman ? "you" : "them"} out, and everyone has heard.`);
}

// Removes the taken, and anyone the rest no longer get on with.
function removeUnhappyMembers() {
  for (const alliance of game.alliances) {
    alliance.memberIds = alliance.memberIds.filter(id => getPlayer(id).alive);
    while (alliance.memberIds.length > 1) {
      const worst = [...alliance.memberIds]
        .sort((a, b) => getBondWith(a, alliance) - getBondWith(b, alliance))[0];
      const isTooBig = alliance.memberIds.length > getMaxAllianceSize();
      if (!isTooBig && getBondWith(worst, alliance) >= ALLIANCES.stayFrom) break;
      removeMember(alliance, worst);
    }
  }
  // An alliance of one isn't an alliance.
  game.alliances = game.alliances.filter(alliance => alliance.memberIds.length > 1);
}

// In Possessed mode, an alliance throws out anyone it's sure about.
function removeSuspects() {
  if (!isPossessedMode()) return;
  for (const alliance of game.alliances) {
    for (const id of [...alliance.memberIds]) {
      const others = alliance.memberIds.filter(other => other !== id).map(getPlayer)
        .filter(player => !player.isHuman);
      const isOver = others.length > 0 && others.every(other => hasGivenUpOn(other, getPlayer(id)));
      if (isOver) removeMember(alliance, id);
    }
  }
  game.alliances = game.alliances.filter(alliance => alliance.memberIds.length > 1);
}

// AIs without an alliance pair up, starting with the two who get on best.
function pairUpLoners() {
  while (true) {
    const loners = alivePlayers().filter(player => !player.isHuman && !getAlliance(player.id) &&
      !game.joinRequests.some(request => request.playerId === player.id));
    let best = null;
    for (const a of loners) {
      for (const b of loners) {
        if (a.id >= b.id) continue;   // look at each pair once
        const bond = getBond(a.id, b.id);
        if (bond >= ALLIANCES.joinFrom && (best === null || bond > best.bond)) {
          best = { ids: [a.id, b.id], bond: bond };
        }
      }
    }
    if (best === null || !startAlliance(best.ids)) return;
  }
}

// Tells you about a change, but only if it's to your own alliance.
function addAllianceNews(alliance, text) {
  if (alliance.memberIds.includes(getHuman()?.id)) game.allianceNews.push(text);
}

// Starts a new alliance. Returns null if there are no names left.
function startAlliance(memberIds) {
  const name = ALLIANCES.names.find(name =>
    !game.alliances.some(alliance => alliance.name === name));
  if (!name) return null;
  const alliance = { name: name, memberIds: memberIds, targetId: null };
  game.alliances.push(alliance);
  addAllianceNews(alliance, `${joinNames(memberIds)} have formed ${alliance.name}.`);
  return alliance;
}

// Adds someone to an alliance.
function addMember(alliance, playerId) {
  alliance.memberIds.push(playerId);
  const player = getPlayer(playerId);
  addAllianceNews(alliance, `${player.name} ${player.isHuman ? "have" : "has"} joined ${alliance.name}.`);
}

// Takes someone out of an alliance.
function removeMember(alliance, playerId) {
  alliance.memberIds = alliance.memberIds.filter(id => id !== playerId);
  const player = getPlayer(playerId);
  if (player.isHuman) game.allianceNews.push(`${alliance.name} have shut you out.`);
  else addAllianceNews(alliance, `${player.name} has left ${alliance.name}.`);
}

// Takes someone who has just been voted out from their alliance. If only one
// person is left in it, it's over.
function removeTaken(playerId) {
  for (const alliance of game.alliances) {
    alliance.memberIds = alliance.memberIds.filter(id => id !== playerId);
  }
  game.alliances = game.alliances.filter(alliance => alliance.memberIds.length > 1);
}

// Each alliance picks the person its AI members most want gone, added together.
function chooseTargets() {
  for (const alliance of game.alliances) {
    const voters = alliance.memberIds.map(getPlayer).filter(player => !player.isHuman);
    const outsiders = alivePlayers().filter(player => !alliance.memberIds.includes(player.id));
    let best = null;
    for (const target of outsiders) {
      const total = voters.reduce((sum, voter) => sum + scoreAlone(voter, target).total, 0);
      if (best === null || total > best.total) best = { id: target.id, total: total };
    }
    alliance.targetId = best ? best.id : null;
  }
}

// The AI's alliances that you could join: you aren't in them, they have room, and
// the people in them get on with you well enough.
function getJoinable(ai) {
  const human = getHuman();
  if (getAlliances(human.id).length >= ALLIANCES.maxEach) return [];
  return getAlliances(ai.id).filter(alliance => !alliance.memberIds.includes(human.id) &&
    hasRoom(alliance) && getBondWith(human.id, alliance) >= ALLIANCES.stayFrom);
}

// Your alliances that still have room.
function getMyOpenAlliances() {
  return getAlliances(getHuman().id).filter(hasRoom);
}

// Would this AI team up with you? It depends on how, and on how much they trust you.
//   how: "join" theirs, "bring" them into yours, "start" a new one, or "any"
function agreesToAlliance(ai, how = "any") {
  const human = getHuman();
  if (inSameAlliance(ai.id, human.id)) return true;
  const trust = getRelationship(ai.id, human.id);
  if (trust < ALLIANCES.inviteFrom) return false;
  if ((how === "join" || how === "any") && getJoinable(ai).length > 0) return true;
  if (how === "join") return false;
  // This would be a second alliance for them, behind the others' backs.
  const count = getAlliances(ai.id).length;
  return count === 0 || (trust >= ALLIANCES.secondFrom && count < ALLIANCES.maxEach);
}

// You and an AI team up. With "any", you join theirs if you can. If not, they
// join yours, or the two of you start a new one.
function teamUp(ai, how = "any", allianceName = null) {
  const human = getHuman();
  if (inSameAlliance(ai.id, human.id)) return;
  const pick = list => list.find(alliance => alliance.name === allianceName) || list[0];
  const theirs = how === "join" || how === "any" ? pick(getJoinable(ai)) : undefined;
  const mine = how === "bring" || how === "any" ? pick(getMyOpenAlliances()) : undefined;

  if (theirs) addMember(theirs, human.id);
  else if (mine) addMember(mine, ai.id);
  else startAlliance([human.id, ai.id]);
  chooseTargets();
  updateMyLinks();
}

// You walk out on one of your alliances. Everyone in it trusts you less.
function leaveAlliance(alliance) {
  const human = getHuman();
  alliance.memberIds = alliance.memberIds.filter(id => id !== human.id);
  for (const id of alliance.memberIds) changeRelationship(id, human.id, ALLIANCES.walkedOut);
  game.allianceNews.push(`You walked out on ${joinNames(alliance.memberIds)}. ` +
    `They trust you less (${formatScore(ALLIANCES.walkedOut)}).`);
  game.joinRequests = game.joinRequests.filter(request => request.allianceName !== alliance.name);
  game.alliances = game.alliances.filter(other => other.memberIds.length > 1);
  chooseTargets();
  updateMyLinks();
  render();
}

// In the evening, people in an alliance tell each other which cards they've been
// told. Anyone who gave them different numbers loses their trust.
function compareStories() {
  for (const alliance of game.alliances) {
    const members = alliance.memberIds.map(getPlayer);
    for (const teller of members) {
      for (const listener of members.filter(member => member !== teller)) {
        shareClaims(teller, listener, alliance);
      }
    }
  }
}

// One ally passes on the last number each outsider told them in person.
function shareClaims(teller, listener, alliance) {
  for (const about of alivePlayers()) {
    if (inSameAlliance(about.id, teller.id)) continue;
    const told = getToldCards(teller, about.id);
    const card = told[told.length - 1];
    const isOld = listener.memory.claims.some(claim =>
      claim.aboutId === about.id && claim.card === card && claim.fromId === teller.id);
    if (card === undefined || isOld) continue;

    const ownStory = getToldCards(listener, about.id);
    hearClaim(listener, about.id, card, teller.id);
    if (ownStory.length === 0 || ownStory[ownStory.length - 1] === card) continue;
    // They told the two of them different things.
    changeRelationship(listener.id, about.id, RELATIONSHIP.changedStory);
    if (listener.isHuman) {
      game.allianceNews.push(`${teller.name} compared notes with you. ${about.name} told you the ` +
        `${ownStory[ownStory.length - 1]}, but told ${teller.name} the ${card}.`);
    }
    if (about.isHuman && !teller.isHuman && !listener.isHuman && teller.id < listener.id) {
      game.allianceNews.push(`${teller.name} and ${listener.name} compared notes about you. ` +
        "You told them different cards.");
      revealGroup(alliance.memberIds, teller.id);   // so now you know they're together
    }
  }
}
