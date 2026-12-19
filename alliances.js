// alliances.js - groups who agree on one person to vote for.
//
// AIs form alliances by themselves, out of people who get on. You only join
// one by agreeing to it in a conversation.

// Returns the alliance a player is in, or null.
function getAlliance(playerId) {
  return game.alliances.find(alliance => alliance.memberIds.includes(playerId)) || null;
}

// Are these two players in the same alliance?
function inSameAlliance(idA, idB) {
  const alliance = getAlliance(idA);
  return alliance !== null && idA !== idB && alliance.memberIds.includes(idB);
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
  removeUnhappyMembers();
  joinAlliances();
  pairUpLoners();
  joinAlliances();   // anyone left over may like one of the new ones
  chooseTargets();
  updateMyLinks();
}

// Each AI without an alliance joins the one it likes best, if there's room.
function joinAlliances() {
  for (const player of shuffle(alivePlayers().filter(player => !player.isHuman))) {
    if (getAlliance(player.id) || game.joinRequests.includes(player.id)) continue;
    const options = game.alliances.filter(alliance =>
      alliance.memberIds.length < getMaxAllianceSize() &&
      getBondWith(player.id, alliance) >= ALLIANCES.joinFrom);
    if (options.length === 0) continue;
    options.sort((a, b) => getBondWith(player.id, b) - getBondWith(player.id, a));
    // Nobody joins your alliance unless you let them in.
    if (options[0].memberIds.includes(getHuman()?.id)) {
      const spaces = getMaxAllianceSize() - options[0].memberIds.length;
      if (game.joinRequests.length < spaces) game.joinRequests.push(player.id);
      continue;
    }
    addMember(options[0], player.id);
  }
}

// Your answer to someone who wants to join your alliance. Turning them away
// costs you some of their trust.
function answerRequest(playerId, isYes) {
  game.joinRequests = game.joinRequests.filter(id => id !== playerId);
  const player = getPlayer(playerId);
  const mine = getAlliance(getHuman().id);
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
  for (const id of [...game.joinRequests]) answerRequest(id, false);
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

// AIs without an alliance pair up, starting with the two who get on best.
function pairUpLoners() {
  while (true) {
    const loners = alivePlayers().filter(player => !player.isHuman && !getAlliance(player.id) &&
      !game.joinRequests.includes(player.id));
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

// Would this AI team up with you? It depends on trust, and on whether there's
// room in its alliance.
function agreesToAlliance(ai) {
  const human = getHuman();
  if (inSameAlliance(ai.id, human.id)) return true;
  const trust = getRelationship(ai.id, human.id);
  const theirs = getAlliance(ai.id);
  if (trust < ALLIANCES.inviteFrom) return false;
  if (!theirs || trust >= ALLIANCES.switchFrom) return true;
  return theirs.memberIds.length < getMaxAllianceSize() &&
    getBondWith(human.id, theirs) >= ALLIANCES.stayFrom;
}

// Does this AI's alliance have room for you, and get on with you well enough?
function canJoinTheirs(ai) {
  const theirs = getAlliance(ai.id);
  return Boolean(theirs) && theirs.memberIds.length < getMaxAllianceSize() &&
    getBondWith(getHuman().id, theirs) >= ALLIANCES.stayFrom;
}

// Would teaming up with this AI mean walking out on the alliance you're in?
function wouldSwitch(ai) {
  const mine = getAlliance(getHuman().id);
  if (!mine || mine.memberIds.includes(ai.id)) return false;
  return canJoinTheirs(ai) || mine.memberIds.length >= getMaxAllianceSize();
}

// You walk out on your alliance. Everyone you leave trusts you less.
function leaveMyAlliance() {
  const human = getHuman();
  const mine = getAlliance(human.id);
  mine.memberIds = mine.memberIds.filter(id => id !== human.id);
  for (const id of mine.memberIds) changeRelationship(id, human.id, ALLIANCES.walkedOut);
  game.allianceNews.push(`You walked out on ${joinNames(mine.memberIds)}. ` +
    `They trust you less (${formatScore(ALLIANCES.walkedOut)}).`);
}

// You and an AI team up. You join their alliance if it has room. If not, they
// join yours, or the two of you start a new one.
function teamUp(ai) {
  const human = getHuman();
  if (inSameAlliance(ai.id, human.id)) return;
  const joinsTheirs = canJoinTheirs(ai);
  if (wouldSwitch(ai)) leaveMyAlliance();
  const theirs = getAlliance(ai.id);
  const mine = getAlliance(human.id);

  if (joinsTheirs) {
    addMember(theirs, human.id);
  } else {
    if (theirs) removeMember(theirs, ai.id);
    if (mine) addMember(mine, ai.id);
    else startAlliance([human.id, ai.id]);
  }
  game.alliances = game.alliances.filter(alliance => alliance.memberIds.length > 1);
  chooseTargets();
  updateMyLinks();
}

// In the evening, people in an alliance tell each other which cards they've been
// told. Anyone who gave them different numbers loses their trust.
function compareStories() {
  for (const alliance of game.alliances) {
    const members = alliance.memberIds.map(getPlayer);
    for (const teller of members) {
      for (const listener of members.filter(member => member !== teller)) {
        shareClaims(teller, listener);
      }
    }
  }
}

// One ally passes on the last number each outsider told them in person.
function shareClaims(teller, listener) {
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
      revealGroup(getAlliance(teller.id).memberIds, teller.id);   // so now you know they're together
    }
  }
}
