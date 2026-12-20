// chat.js - your conversations. You pick what to do from a few buttons, and the
// other person answers.
//
// Each button becomes an action, such as { type: "claim", card: 7 }, and
// carryOut() decides what happens. The words come from data.js: YOUR_LINES for
// you, and LINES, TOPIC_LINES and ABOUT_LINES for them.

// ---------------------------------------------------------------
// STARTING AND ENDING A CONVERSATION
// ---------------------------------------------------------------

// Walks up to someone when you click their portrait. This is free: it only
// uses one of your talks once you do something.
function openTalk(playerId) {
  if (playerId === game.talkingToId) return;
  finishChat();
  if (game.approach) {   // somebody stops you on the way
    game.approach.next = playerId;
    render();
    return;
  }
  const ai = getPlayer(playerId);
  game.talkingToId = playerId;
  game.reply = null;
  if (!game.chats[playerId]) game.chats[playerId] = newChat(ai);
  render();
}

// Builds the state for today's conversation with one person.
function newChat(ai) {
  const chat = {
    messages: [],        // { from: "you", "them" or "note", text }
    isActive: false,     // true from the first thing you do until you walk away
    messagesLeft: 0,
    done: [],            // what you've already done in this conversation
    want: pickWant(ai),  // what they want from you today, or null
    wantMet: false,
    demand: null         // what they'll do once you tell them your card (see demandCard)
  };
  addMessage(chat, "them", pickGreeting(ai));
  if (chat.want) addMessage(chat, "them", describeWant(ai, chat.want));
  return chat;
}

// Adds a line to a conversation.
function addMessage(chat, from, text) {
  chat.messages.push({ from: from, text: text });
}

// Returns the conversation that's open, or null.
function getOpenChat() {
  return game.talkingToId === null ? null : game.chats[game.talkingToId];
}

// Can you do something with the person you're facing?
function canSpeak() {
  const chat = getOpenChat();
  if (!chat || chat.demand) return false;   // they're waiting for an answer
  return chat.isActive ? chat.messagesLeft > 0 : game.talksLeft > 0;
}

// Uses up one message. The first one starts the conversation and uses a talk.
function spendMessage(chat) {
  if (!chat.isActive) {
    chat.isActive = true;
    chat.messagesLeft = CHAT.messages;
    chat.done = [];
    game.talksLeft--;
    game.partnersToday.push(game.talkingToId);
  }
  chat.messagesLeft--;
}

// Ends the open conversation. If you said anything, everyone else in the
// building has been talking too, so each AI gets a talk of its own.
function finishChat() {
  const chat = getOpenChat();
  const ai = getPlayer(game.talkingToId);
  closeTalk();
  if (!chat || !chat.isActive) return;

  chat.isActive = false;
  if (chat.demand) {
    // Walking away from the question is an answer too.
    chat.demand = null;
    applyOutcome(getHuman(), ai, { type: "wontSay" }, getHuman().id);
    game.reply = { fromId: ai.id, line: fillLine("demandRefused", {}, ai, false) };
  } else if (chat.want && !chat.wantMet) {
    // They asked you for something and you avoided it.
    changeRelationship(ai.id, getHuman().id, RELATIONSHIP.dodgedQuestion);
    game.reply = { fromId: ai.id, line: fillLine("dodged", {}, ai, false) };
    chat.want = null;   // they won't ask again today
  }
  runTalkRound();
  game.approach = pickApproach(ai.id);
}

// Runs when you click "Walk away".
function leaveChat() {
  finishChat();
  render();
}

// ---------------------------------------------------------------
// WHAT THEY WANT FROM YOU
// ---------------------------------------------------------------

// Picks what someone wants today: an alliance, your card, a promise, or your vote.
function pickWant(ai) {
  const human = getHuman();
  if (Math.random() >= CHAT.wantChance) return null;

  const options = [];
  if (arePartners(ai, human)) return null;   // you're on the same side already
  if (getMyCardFor(ai) === null) options.push({ type: "card" });
  if (!findPromiseToday(human.id, ai.id)) options.push({ type: "promise" });
  // They ask you to help with whoever they really mean to vote for.
  const planned = pickAiVote(ai).targetId;
  if (planned !== human.id) options.push({ type: "vote", targetId: planned });
  // An invitation comes first if they like you and you aren't together yet.
  if (agreesToAlliance(ai) && !inSameAlliance(ai.id, human.id)) return { type: "alliance" };
  return options.length > 0 ? pickRandom(options) : null;
}

// Puts what they want into words.
function describeWant(ai, want) {
  const situations = { card: "wantCard", promise: "wantPromise", vote: "wantVote",
    alliance: "wantAlliance" };
  const other = want.type === "vote" ? getPlayer(want.targetId).name : "";
  return fillLine(situations[want.type], { other: other }, ai, false);
}

// You gave them what they asked for, so they trust you more.
function meetWant(ai, type) {
  const chat = game.chats[ai.id];
  if (!chat.want || chat.want.type !== type || chat.wantMet) return;
  chat.wantMet = true;
  changeRelationship(ai.id, getHuman().id, RELATIONSHIP.gaveWhatTheyWanted);
}

// ---------------------------------------------------------------
// DOING SOMETHING
// ---------------------------------------------------------------

// Opens one of the lists of choices under the buttons, or closes it again.
// menu: "ask", "share", "ability", "tell" or "team"
function toggleMenu(menu) {
  game.openMenu = game.openMenu === menu ? null : menu;
  game.tellAboutId = null;
  render();
}

// Picks who you want to share information about.
function chooseTellAbout(playerId) {
  game.tellAboutId = playerId;
  render();
}

// Runs when you click an action. Adds your line and their answer.
function doInChat(action) {
  if (!canSpeak()) return;
  const chat = getOpenChat();
  const ai = getPlayer(game.talkingToId);
  const trustBefore = getRelationship(ai.id, getHuman().id);

  spendMessage(chat);
  addMessage(chat, "you", pickYourLine(action));
  addMessage(chat, "them", carryOut(ai, action));
  addTrustNote(chat, ai, trustBefore);
  const wariness = describeWariness(ai, action);
  if (wariness) addMessage(chat, "note", wariness);
  for (const text of game.web.news) addMessage(chat, "note", text);
  game.web.news = [];
  game.openMenu = null;
  render();
}

// Picks how you say it.
function pickYourLine(action) {
  const lines = action.type === "smallTalk" ? YOUR_LINES.smallTalk[action.topic] : YOUR_LINES[action.type];
  const nameOf = id => id === getHuman().id ? "me" : id === game.talkingToId ? "you" : getPlayer(id).name;
  return pickRandom(lines)
    .replaceAll("{card}", action.card)
    .replaceAll("{ability}", action.ability ? ABILITIES[action.ability].label : "")
    .replaceAll("{third}", action.withId === undefined ? "" : nameOf(action.withId))
    .replaceAll("{other}", action.targetId === undefined ? "" : getPlayer(action.targetId).name);
}

// Says so if what you just did changed how they feel about you.
function addTrustNote(chat, ai, trustBefore) {
  const change = getRelationship(ai.id, getHuman().id) - trustBefore;
  if (change === 0) return;
  addMessage(chat, "note",
    `${ai.name} trusts you ${change > 0 ? "more" : "less"} (${formatScore(change)}).`);
}

// Explains why they don't believe the card you've told them, if it's because they
// don't trust you. Returns null if it isn't.
function describeWariness(ai, action) {
  const isTooWary = getRelationship(ai.id, getHuman().id) <= TALKS.distrustFrom;
  if (action.type !== "claim" || !isTooWary) return null;
  return `${ai.name} is too wary of you to believe any number. Win back some trust first.`;
}

// Carries out an action by the game's rules. Returns what they say back.
function carryOut(ai, action) {
  const human = getHuman();
  const chat = game.chats[ai.id];
  const timesDone = chat.done.filter(type => type === action.type).length;
  chat.done.push(action.type);

  // You do something, and they react to it.
  const youDo = outcome => {
    applyOutcome(human, ai, outcome, human.id);
    return pickReplyLine(ai, outcome);
  };
  // They answer you.
  const theyDo = outcome => {
    applyOutcome(ai, human, outcome, human.id);
    return game.talks[game.talks.length - 1].line;
  };

  switch (action.type) {
    case "smallTalk":
      // Being kind can win them over, but only once per conversation.
      if (timesDone === 0 && rollMood(ai)) applyOutcome(human, ai, { type: "good" }, human.id);
      return pickTopicLine(ai, action.topic);
    case "claim": {
      const line = youDo({ type: "claim", card: action.card });
      meetWant(ai, "card");
      return line;
    }
    case "promise": {
      const line = youDo({ type: "promise" });
      meetWant(ai, "promise");
      return line;
    }
    case "agreeVote": {
      const line = youDo({ type: "pact", targetId: action.targetId });
      makePact(ai, human, action.targetId);   // it was their idea, so they're held to it too
      meetWant(ai, "vote");
      return line;
    }
    case "alliance":
    case "joinAlliance":
    case "bringAlliance":
    case "startAlliance": return answerAlliance(ai, action, theyDo);
    case "tellUsedAbility": return youDo({ type: "usedAbility", ability: human.ability });
    case "giveAbility": return youDo({ type: "gift", ability: human.ability });
    case "shareAbility": return youDo({ type: "abilityClaim", ability: action.ability });
    case "askCard": {
      // People who are unsure about you want something back.
      const trust = getRelationship(ai.id, human.id);
      if (arePartners(ai, human)) return theyDo({ type: "claim", card: chooseClaim(ai, human) });
      if (getMyCardFor(ai) === null && getMood(trust) === "neutral") return demandCard(ai, { kind: "card" });
      return theyDo(answerCard(ai));
    }
    case "askAbility": {
      const answer = answerAbility(ai);
      if (answer.ability) {
        const ability = ABILITIES[answer.ability];
        game.web.news.push(`${ability.label}. ${ability.description}`);
      }
      return theyDo(answer);
    }
    case "trouble": return theyDo(answerTrouble(ai));
    case "askSuspect": return answerSuspect(ai);
    case "askPlan": return theyDo(answerPlan(ai));
    case "askVote": {
      const target = getPlayer(action.targetId);
      const wouldTrade = !arePartners(ai, human) && !hasSaidPlan(ai, target) && getMyCardFor(ai) === null && couldConsider(ai, target) &&
        getRelationship(ai.id, human.id) < CHAT.freeVoteFrom;
      if (wouldTrade) return demandCard(ai, { kind: "vote", targetId: target.id });
      if (agreesToVote(ai, target) || (couldConsider(ai, target) && isConvinced(ai))) {
        // If they'd asked you to go after someone else, they've dropped it.
        if (chat.want && chat.want.type === "vote" && chat.want.targetId !== target.id) chat.want = null;
        return theyDo({ type: "pact", targetId: target.id });
      }
      // If they might vote for them anyway, they don't pretend otherwise.
      const isPlanned = pickAiVote(ai).targetId === target.id;
      const isProtecting = isProtective(ai, target) && !isPlanned;
      const isThinking = !isProtecting && (isPlanned || isFondOf(ai, target) || isMainSuspect(ai, target)) &&
        getRelationship(ai.id, human.id) >= 0;
      if (isProtecting) noticeLoyalty(ai.id, target.id);
      return theyDo({ type: "noPact", targetId: target.id, isProtecting: isProtecting, isThinking: isThinking });
    }
    case "tellCard":
    case "tellGroup":
    case "tellPromise":
    case "tellSuspicion": return tellThem(ai, action);
    case "askGossip":
      if (timesDone >= CHAT.gossipPerTalk) return fillLine("replyToldAll", {}, ai, false);
      return tellGossip(ai, theyDo);
    case "askAbout": return tellAbout(ai, getPlayer(action.targetId), theyDo);
    case "askAllies": return tellAllies(ai, theyDo);
  }
}

// They answer when you ask to team up. If it works, you're told about the risk
// of being in two alliances at once.
function answerAlliance(ai, action, theyDo) {
  // Saying yes when they ask you doesn't use up your one go.
  if (action.type !== "alliance") game.askedToAlly.push(ai.id);
  const how = { alliance: "any", joinAlliance: "join", bringAlliance: "bring", startAlliance: "start" }[action.type];
  const agrees = agreesToAlliance(ai, how);
  // Nobody lets a stranger into a group without knowing their card.
  if (agrees && how === "join" && getMyCardFor(ai) === null) {
    return demandCard(ai, { kind: "join", allianceName: action.allianceName });
  }
  const line = theyDo(agrees ? { type: "alliance", how: how, allianceName: action.allianceName }
    : { type: "noAlliance" });
  if (agrees) warnAboutTwoTiming();
  meetWant(ai, "alliance");
  return line;
}

// Adds a note if you're now in more than one alliance. game.web.news is shown as
// notes under their answer.
function warnAboutTwoTiming() {
  const count = getAlliances(getHuman().id).length;
  if (count < 2) return;
  game.web.news.push(`You're in ${count} alliances now. If the others find out, it will cost you. ` +
    `${describeFoundOutChance()}.`);
}

// ---------------------------------------------------------------
// WHEN THEY WANT TO KNOW YOUR CARD
// ---------------------------------------------------------------

// What this AI thinks your card is: the one they've seen, or the last one you
// told them. Returns null if they have nothing to go on.
function getMyCardFor(ai) {
  const human = getHuman();
  const seenCard = getSeenCard(ai, human);
  if (seenCard !== null) return seenCard;
  const told = getToldCards(ai, human.id);
  return told.length > 0 ? told[told.length - 1] : null;
}

// Do they believe what you've told them about your card?
function trustsMyCard(ai) {
  const card = getMyCardFor(ai);
  return card !== null && (getSeenCard(ai, getHuman()) !== null || believesClaim(ai, getHuman().id, card));
}

// Are they sure that your card is worth having on their side? In Possessed mode,
// it's whether they think you're one of the good ones.
function isConvinced(ai) {
  if (isPossessedMode()) return trustsMyCard(ai) && getSuspicion(ai, getHuman()) < SUSPICION.strongFrom;
  return trustsMyCard(ai) && getCardThird(getMyCardFor(ai)) !== "low";
}

// Might this AI vote for someone, if you give them a good enough reason?
function couldConsider(ai, target) {
  return getRelationship(ai.id, getHuman().id) >= 0 && !isProtective(ai, target) &&
    !isFondOf(ai, target) && getVoteTargets(ai).includes(target);
}

// They'll only go on if you tell them your card first. demand says what it's for:
// { kind: "vote", targetId }, { kind: "card" } or { kind: "join", allianceName }
function demandCard(ai, demand) {
  game.chats[ai.id].demand = demand;
  const lines = { vote: "demandVote", card: "demandCard", join: "demandJoin" };
  const other = demand.kind === "vote" ? getPlayer(demand.targetId).name : "";
  return fillLine(lines[demand.kind], { other: other }, ai, false);
}

// You tell an AI your card, show it, or refuse. Returns what they say.
//   answer: { type: "claim", card }, { type: "show", card, forged } or { type: "wontSay" }
function giveAnswer(ai, answer) {
  const human = getHuman();
  if (answer.forged) human.abilityUsed = true;
  // isDeal makes a lie cost more when it comes out, because you got something for it.
  const outcome = { ...answer, isDeal: true };
  applyOutcome(human, ai, outcome, human.id);
  return answer.type === "wontSay" ? fillLine("demandRefused", {}, ai, false) : pickReplyLine(ai, outcome);
}

// Your side of that, in words.
function describeAnswer(answer) {
  if (answer.type === "wontSay") return pickRandom(YOUR_LINES.wontSay);
  if (answer.type === "show") return `You show them the ${answer.card}.`;
  return pickYourLine(answer);
}

// Runs when you answer somebody's demand in a conversation.
function answerDemand(answer) {
  const chat = getOpenChat();
  const ai = getPlayer(game.talkingToId);
  const demand = chat.demand;
  const trustBefore = getRelationship(ai.id, getHuman().id);
  chat.demand = null;

  addMessage(chat, answer.type === "show" ? "note" : "you", describeAnswer(answer));
  addMessage(chat, "them", giveAnswer(ai, answer));
  if (answer.type !== "wontSay") {
    meetWant(ai, "card");
    addMessage(chat, "them", settleDemand(ai, demand));
  }
  addTrustNote(chat, ai, trustBefore);
  const wariness = describeWariness(ai, answer);
  if (wariness) addMessage(chat, "note", wariness);
  for (const text of game.web.news) addMessage(chat, "note", text);
  game.web.news = [];
  render();
}

// You've answered, so now they decide. Returns what they say.
function settleDemand(ai, demand) {
  const human = getHuman();
  const theyDo = outcome => {
    applyOutcome(ai, human, outcome, human.id);
    return game.talks[game.talks.length - 1].line;
  };
  const refusal = trustsMyCard(ai) ? "demandTooLow" : "demandDoubted";

  if (demand.kind === "vote") {
    const agrees = isConvinced(ai) || agreesToVote(ai, getPlayer(demand.targetId));
    return agrees ? theyDo({ type: "pact", targetId: demand.targetId }) : fillLine(refusal, {}, ai, false);
  }
  if (demand.kind === "card") {
    return trustsMyCard(ai) ? theyDo({ type: "claim", card: chooseClaim(ai, human) })
      : fillLine("demandDoubted", {}, ai, false);
  }
  if (!trustsMyCard(ai) || !agreesToAlliance(ai, "join")) return fillLine("demandDoubted", {}, ai, false);
  const line = theyDo({ type: "alliance", how: "join", allianceName: demand.allianceName });
  warnAboutTwoTiming();
  return line;
}

// After a conversation, somebody who doesn't know your card may stop you and ask
// to see it. Returns { fromId, line, reply, next, endsDay }, or null.
function pickApproach(justTalkedToId) {
  if (game.approachedBy.length >= CHAT.approachesPerDay || Math.random() >= CHAT.approachChance) return null;
  const options = alivePlayers().filter(player => !player.isHuman && player.id !== justTalkedToId &&
    !arePartners(player, getHuman()) &&
    !game.approachedBy.includes(player.id) && getMyCardFor(player) === null);
  if (options.length === 0) return null;
  const ai = pickRandom(options);
  game.approachedBy.push(ai.id);
  return {
    fromId: ai.id,
    line: fillLine("approach", {}, ai, false),
    said: null,       // what you answered
    reply: null,      // what they say to that
    trustNote: "",
    next: null,       // who you were about to talk to
    endsDay: false    // true if you were about to end the day
  };
}

// Runs when you answer somebody who has stopped you.
function answerApproach(answer) {
  const approach = game.approach;
  const ai = getPlayer(approach.fromId);
  const before = getRelationship(ai.id, getHuman().id);
  approach.said = describeAnswer(answer);
  approach.reply = giveAnswer(ai, answer);
  const change = getRelationship(ai.id, getHuman().id) - before;
  if (change !== 0) {
    approach.trustNote = `${ai.name} trusts you ${change > 0 ? "more" : "less"} (${formatScore(change)}).`;
  }
  const wariness = describeWariness(ai, answer);
  if (wariness) approach.trustNote = `${approach.trustNote} ${wariness}`.trim();
  render();
}

// They let you go, so you carry on with what you were doing.
function endApproach() {
  const { next, endsDay } = game.approach;
  game.approach = null;
  if (endsDay) endDay();
  else if (next !== null) openTalk(next);
  else render();
}

// Shows them a card: your real one, or a forged one.
function showCardInChat(card, isForged) {
  if (!canSpeak()) return;
  const chat = getOpenChat();
  const ai = getPlayer(game.talkingToId);
  spendMessage(chat);
  if (isForged) getHuman().abilityUsed = true;

  addMessage(chat, "note", `You show ${ai.name} the ${card}.`);
  const outcome = isForged ? { type: "show", card: card, forged: true } : { type: "show", card: card };
  applyOutcome(getHuman(), ai, outcome, getHuman().id);
  meetWant(ai, "card");
  addMessage(chat, "them", pickReplyLine(ai, outcome));
  game.openMenu = null;
  render();
}

// Would this player show you their card? You can only ask once a day.
function canAskToSeeCard(ai) {
  return !game.moveUsed && canSpeak() &&
         getRelationship(ai.id, getHuman().id) >= TALKS.showCardFrom;
}

// Asks them to show you their card.
function askToSeeCard() {
  const ai = getPlayer(game.talkingToId);
  if (!canAskToSeeCard(ai)) return;
  const chat = getOpenChat();
  spendMessage(chat);
  game.moveUsed = true;
  game.openMenu = null;
  addMessage(chat, "note", `You ask ${ai.name} to show you their card.`);
  applyOutcome(ai, getHuman(), chooseCardToShow(ai), getHuman().id);
  addMessage(chat, "them", game.talks[game.talks.length - 1].line);
  render();
}

// ---------------------------------------------------------------
// HOW THEY ANSWER
// ---------------------------------------------------------------

// What they say when you ask for their card: nothing, or a number that may be a lie.
function answerCard(ai) {
  const trust = getRelationship(ai.id, getHuman().id);
  const claim = chooseClaim(ai, getHuman());
  // Nobody admits to a bad card unless they like you.
  const isSensitive = !isPossessedMode() && claim === ai.card && getCardThird(ai.card) === "low" && trust < TALKS.likedFrom;
  if (isSensitive || Math.random() < TALKS.refuseCardChance[getMood(trust)]) {
    return { type: "refused", isAboutCard: true };
  }
  return { type: "claim", card: claim };
}

// What they say when you ask for their ability. If they trust you, it's the
// truth. If not, they keep quiet, or make a claim that may be a bluff.
function answerAbility(ai) {
  const human = getHuman();
  const hasSecret = ai.isPossessed && !arePartners(ai, human);   // they never give a straight answer
  if (!hasSecret && getRelationship(ai.id, human.id) >= CHAT.abilityFrom || !hasSecret && inSameAlliance(ai.id, human.id)) {
    return { type: "abilityClaim", ability: ai.ability, isHonest: true, isUsed: ai.abilityUsed };
  }
  // They stick to what they've told you before.
  const claim = human.memory.abilityClaims[ai.id] || chooseAbilityClaim(ai, human);
  return claim ? { type: "abilityClaim", ability: claim } : { type: "refused", isAboutAbility: true };
}

// Finds who wants you gone, out of the people this AI would know about: its own
// alliance, and anyone it has talked to today.
function findThreats(ai) {
  const isKnown = other => inSameAlliance(ai.id, other.id) || getTalksToday().some(talk =>
    (talk.speakerId === ai.id && talk.listenerId === other.id) ||
    (talk.speakerId === other.id && talk.listenerId === ai.id));
  return alivePlayers().filter(other => !other.isHuman && other.id !== ai.id &&
    isKnown(other) && pickAiVote(other).targetId === getHuman().id);
}

// What they say when you tell them you think you're in trouble. Friends tell
// you what they know, and may offer to help. Enemies see that you're scared.
function answerTrouble(ai) {
  const trust = getRelationship(ai.id, getHuman().id);
  if (trust <= TALKS.dislikedFrom) return { type: "trouble", answer: "troubleCold" };
  if (trust < TALKS.gossipFrom) return { type: "trouble", answer: "troubleVague" };
  if (pickAiVote(ai).targetId === getHuman().id) return { type: "trouble", answer: "troubleItsMe" };

  const threats = findThreats(ai);
  const asked = getAskedTarget(ai);
  if (threats.length === 0) return { type: "trouble", answer: "troubleSafe" };
  // They'd rather not name anyone on their own side.
  const outsiders = threats.filter(other => !inSameAlliance(ai.id, other.id));
  if (outsiders.length === 0) return { type: "trouble", answer: "troubleMySide" };
  // If they've asked you to go after someone today, they don't change their mind.
  const helpWith = asked !== null ? outsiders.find(other => other.id === asked)
    : outsiders.find(other => agreesToVote(ai, other));
  if (helpWith) return { type: "pact", targetId: helpWith.id, isHelp: true };
  return { type: "trouble", answer: "troubleWarned", targetId: pickRandom(outsiders).id };
}

// Who this AI has asked you to vote for today, or null.
function getAskedTarget(ai) {
  const want = game.chats[ai.id] ? game.chats[ai.id].want : null;
  return want && want.type === "vote" && getPlayer(want.targetId).alive ? want.targetId : null;
}

// Who they plan to vote for. They won't admit it if it's you.
function answerPlan(ai) {
  const asked = getAskedTarget(ai);
  if (asked !== null) return { type: "plan", targetId: asked };
  const planned = pickAiVote(ai).targetId;
  const willSay = getRelationship(ai.id, getHuman().id) >= CHAT.sharePlanFrom;
  return willSay && planned !== getHuman().id ? { type: "plan", targetId: planned } : { type: "noPlan" };
}

// Gossip about anyone, or about one person if you pass aboutId.
function answerGossip(ai, aboutId) {
  if (getRelationship(ai.id, getHuman().id) < TALKS.gossipFrom) return { type: "refused" };
  const gossip = pickGossip(ai, getHuman(), aboutId);
  return gossip ? { type: "gossip", gossip: gossip } : { type: "nothing" };
}

// What they say about one person. The first time, it's the most useful thing they
// know. Ask again, and they explain how they feel.
//   theyDo: passes on gossip by the game's rules, and returns the line
function tellAbout(ai, other, theyDo) {
  if (getRelationship(ai.id, getHuman().id) < TALKS.gossipFrom) return theyDo({ type: "refused" });
  const chat = game.chats[ai.id];
  const key = "about" + other.id;
  const view = chat.done.includes(key) || isMainSuspect(ai, other) || Math.random() < SUSPICION_TALK ? getViewOf(ai, other) : null;
  if (view) {
    chat.done.push(key);
    return view;
  }
  if (chat.done.includes(key)) {
    const reason = findReason(ai, other);
    // Saying who they're with gives an alliance away.
    if (reason === "sameSide" || reason === "otherSide") revealGroup(pickAllianceToName(ai, other).memberIds, ai.id);
    return sayAbout(ai, other, reason);
  }
  chat.done.push(key);

  const seenCard = getSeenCard(ai, other);
  if (seenCard !== null) {
    theyDo({ type: "gossip", gossip: { kind: "claim", aboutId: other.id, card: seenCard } });
    return sayAbout(ai, other, "sawCard");
  }
  // Who they're with, if you don't know yet.
  const alliance = getAlliances(other.id).find(alliance => !isAllianceKnown(alliance));
  if (alliance && Math.random() < WEB.tellChance) {
    return tellAlliance(ai, other, alliance);
  }
  const answer = answerGossip(ai, other.id);
  if (answer.type === "gossip") return theyDo(answer);
  return sayAbout(ai, other, getOpinionKey(getRelationship(ai.id, other.id)));
}

// General gossip. It may be about an alliance that isn't in your web yet.
function tellGossip(ai, theyDo) {
  const willTell = getRelationship(ai.id, getHuman().id) >= TALKS.gossipFrom;
  const unknown = game.alliances.filter(alliance =>
    !alliance.memberIds.includes(ai.id) && !isAllianceKnown(alliance));
  if (willTell && unknown.length > 0 && Math.random() < WEB.tellChance) {
    const alliance = pickRandom(unknown);
    return tellAlliance(ai, getPlayer(pickRandom(alliance.memberIds)), alliance);
  }
  return theyDo(answerGossip(ai));
}

// Tells you which alliance somebody is in, and puts it in your web.
function tellAlliance(ai, other, alliance) {
  revealGroup([...alliance.memberIds], ai.id);
  const key = other.id === ai.id ? "ownGroup" : alliance.memberIds.includes(ai.id) ? "sameSide" : "inGroup";
  const members = joinNames(alliance.memberIds.filter(id => id !== other.id));
  return fillGaps(pickFreshLine(ABOUT_LINES[key]),
    { other: other.name, members: members, alliance: alliance.name }, ai);
}

// Who they're with, if they trust you enough to say.
function tellAllies(ai, theyDo) {
  if (getRelationship(ai.id, getHuman().id) < TALKS.gossipFrom) return theyDo({ type: "refused" });
  if (inSameAlliance(ai.id, getHuman().id)) {
    return fillGaps(pickFreshLine(ABOUT_LINES.ourGroup), {}, ai);
  }
  const alliance = getAlliance(ai.id);
  if (alliance) return tellAlliance(ai, ai, alliance);
  revealGroup([ai.id], ai.id);   // they're on their own
  return fillGaps(pickFreshLine(ABOUT_LINES.nobody), {}, ai);
}

// Would this AI agree to vote for someone because you asked?
function agreesToVote(ai, target) {
  if (hasSaidPlan(ai, target)) return true;
  if (isPossessedMode()) return agreesToHunt(ai, target);
  const trust = getRelationship(ai.id, getHuman().id);
  if (trust < 0 || areAllied(ai.id, target.id) || inSameAlliance(ai.id, target.id)) return false;
  if (findPromiseToday(ai.id, target.id)) return false;
  if (!getVoteTargets(ai).includes(target)) return false;
  return trust - getRelationship(ai.id, target.id) >= CHAT.agreeFrom;
}

// Has this AI told you today that it's already voting for this person?
function hasSaidPlan(ai, target) {
  return getTalksToday().some(talk => talk.speakerId === ai.id && talk.listenerId === getHuman().id &&
    talk.outcome.type === "plan" && talk.outcome.targetId === target.id);
}

// Is this AI looking out for someone? Only for an ally, a good friend, or someone
// it has promised not to vote for.
function isProtective(ai, other) {
  if (hasGivenUpOn(ai, other) || isMainSuspect(ai, other)) return false;
  return inSameAlliance(ai.id, other.id) || Boolean(findPromiseToday(ai.id, other.id)) ||
    getRelationship(ai.id, other.id) >= RELATIONSHIP.allyLevel;
}

// Does this AI like someone, even if not enough to stick up for them?
function isFondOf(ai, other) {
  return getRelationship(ai.id, other.id) > 0;
}

// ---------------------------------------------------------------
// SHARING INFORMATION
// ---------------------------------------------------------------

// You tell an AI something about another player. It can be true or made up.
// action: { type, targetId, card or withId }
function tellThem(ai, action) {
  const info = { kind: action.type, aboutId: action.targetId, card: action.card, withId: action.withId };
  const outcome = { type: "told", info: info, answer: judgeInfo(ai, info) };
  applyOutcome(getHuman(), ai, outcome, getHuman().id);
  const friendId = outcome.answer === "tellLoyal" ? findFriend(ai, info) : info.aboutId;
  if (outcome.answer === "tellLoyal") noticeLoyalty(ai.id, friendId);
  return fillLine(outcome.answer, { other: getPlayer(friendId).name }, ai, false);
}

// Lists the people you're speaking against. Cards and promises are just news.
function getAccused(info) {
  if (info.kind === "tellSuspicion") return [info.aboutId];
  return info.kind === "tellGroup" ? [info.aboutId, info.withId] : [];
}

// Finds someone you're speaking against who is close to this AI.
function findFriend(ai, info) {
  return getAccused(info).find(id => !isMainSuspect(ai, getPlayer(id)) &&
    (inSameAlliance(ai.id, id) || areAllied(ai.id, id)));
}

// Would this AI take your word over this person's?
function believesYouOver(ai, otherId) {
  return getRelationship(ai.id, getHuman().id) >= getRelationship(ai.id, otherId);
}

// Decides how an AI takes what you tell them. Returns a key from LINES.
function judgeInfo(ai, info) {
  if (findFriend(ai, info) !== undefined) return "tellLoyal";
  if (getRelationship(ai.id, getHuman().id) <= TALKS.dislikedFrom) return "tellDoubted";
  if (info.kind === "tellCard") {
    if (isKnownLie(ai, info.aboutId, info.card)) return "tellImpossible";
    const hasHeard = ai.memory.claims.some(claim =>
      claim.aboutId === info.aboutId && claim.card === info.card);
    return hasHeard || hasSeenCard(ai, getPlayer(info.aboutId)) ? "tellKnew" : "tellThanks";
  }
  if (info.kind === "tellPromise") {
    return ai.memory.promises.includes(findPromiseToday(info.aboutId, info.withId)) ? "tellKnew" : "tellThanks";
  }
  if (!getAccused(info).some(id => believesYouOver(ai, id))) return "tellUnmoved";
  return info.kind === "tellGroup" ? "tellThanks" : "tellAgrees";
}

// Makes what you told them count. Runs from applyOutcome().
function hearFromYou(ai, outcome) {
  const human = getHuman();
  const info = outcome.info;
  if (outcome.answer === "tellLoyal") {
    changeRelationship(findFriend(ai, info), human.id, RELATIONSHIP.wordGotBack);
  }
  if (outcome.answer === "tellImpossible") changeRelationship(ai.id, human.id, RELATIONSHIP.badInfo);
  if (outcome.answer !== "tellThanks" && outcome.answer !== "tellAgrees") return;

  if (info.kind === "tellCard") hearClaim(ai, info.aboutId, info.card, human.id);
  if (info.kind === "tellPromise") learnPromise(ai, findPromiseToday(info.aboutId, info.withId));
  for (const id of getAccused(info).filter(id => believesYouOver(ai, id))) {
    changeRelationship(ai.id, id, RELATIONSHIP.suspicion);
    if (isPossessedMode()) addDoubt(ai, id, SUSPICION.toldByYou);
  }
  // New information wins you some trust, but only once per conversation.
  const chat = game.chats[ai.id];
  if (outcome.answer === "tellThanks" && !chat.done.includes("usefulInfo")) {
    chat.done.push("usefulInfo");
    changeRelationship(ai.id, human.id, RELATIONSHIP.usefulInfo);
  }
}

// Have you already spoken against this person to this AI today?
function hasWarnedAbout(ai, otherId) {
  return getTalksToday().some(talk => talk.listenerId === ai.id && talk.outcome.type === "told" &&
    getAccused(talk.outcome.info).includes(otherId));
}

// Decides whether small talk wins them over.
function rollMood(ai) {
  const mood = getMood(getRelationship(ai.id, getHuman().id));
  return Math.random() < TALKS.chatChance[mood];
}

// Picks a reply to small talk, by how they feel about you.
function pickTopicLine(ai, topic) {
  const mood = getMood(getRelationship(ai.id, getHuman().id));
  const lines = isPossessedMode() && topic === "escape" ? POSSESSED_ESCAPE : TOPIC_LINES[topic];
  let line = pickFreshLine(lines[mood]);
  // Someone with a low card may give it away here (see TELLS).
  if (showsTell(ai, "good", false) && !TELLS[ai.tell].replace) line = addTell(line, "good", ai.tell);
  return fillGaps(line, { story: ai.past.story, target: getDoorTarget() }, ai);
}

// Turns a relationship score into a key for ABOUT_LINES.
function getOpinionKey(score) {
  if (score >= RELATIONSHIP.allyLevel) return "love";
  if (score > 0) return "like";
  if (score === 0) return "unsure";
  return score > TALKS.distrustFrom ? "dislike" : "hate";
}

// The alliance an AI means when it talks about someone: one they share, if any.
function pickAllianceToName(ai, other) {
  return findSharedAlliance(ai.id, other.id) || getAlliance(other.id);
}

// Says something about another player.
function sayAbout(ai, other, key) {
  const alliance = pickAllianceToName(ai, other);
  return fillGaps(pickFreshLine(ABOUT_LINES[key]), {
    other: other.name,
    card: getSeenCard(ai, other),
    alliance: alliance ? alliance.name : ""
  }, ai);
}

// Finds a true reason for how an AI feels about someone. Returns a key from
// ABOUT_LINES.
function findReason(ai, other) {
  const feeling = getRelationship(ai.id, other.id);
  if (inSameAlliance(ai.id, other.id)) return "sameSide";
  if (feeling > 0) return "keptWord";
  const votes = game.lastNight ? game.lastNight.votes : [];
  if (votes.some(vote => vote.voterId === other.id && vote.targetId === ai.id)) return "votedForMe";
  const seenCard = getSeenCard(ai, other);
  if (seenCard !== null && ai.memory.claims.some(claim => claim.aboutId === other.id &&
    claim.fromId === other.id && claim.card !== seenCard && !claim.wasTrue)) return "liedToMe";
  const isYours = inSameAlliance(getHuman().id, other.id);   // don't insult your own side
  return getAlliance(other.id) && !isYours ? "otherSide" : "badFeeling";
}

// ---------------------------------------------------------------
// DRAWING THE CONVERSATION (reads `game`, never changes it)
// ---------------------------------------------------------------

// The main panel while you're facing someone.
function renderTalkPanel(container) {
  const ai = getPlayer(game.talkingToId);
  const chat = getOpenChat();
  const trust = getRelationship(ai.id, getHuman().id);

  const heading = addBox(container, "heading-row");
  heading.append(makeElement("h2", ai.name));
  heading.append(makeElement("span",
    `Trust: ${getTrustWord(trust)} ${formatScore(trust)} · ${describeWhatTheyClaim(ai)}`, "muted small"));
  if (isPossessedMode()) {
    const isPartner = arePartners(ai, getHuman());
    container.append(makeElement("p", isPartner ? `${ai.name} is possessed, like you.`
      : `${ai.name} ${getSuspicionWord(getSuspicion(ai, getHuman()))}.`,
      isPartner || getSuspicion(ai, getHuman()) >= SUSPICION.strongFrom ? "blood small" : "small"));
  }
  container.append(makeElement("p", `${ai.past.job} ${ai.past.fear}`, "muted small"));

  // What's been said today, newest at the bottom.
  const log = addBox(container, "chat-log");
  log.setAttribute("role", "log");
  for (const message of chat.messages) {
    log.append(makeElement("p", message.text, `message ${message.from}`));
  }
  log.scrollTop = log.scrollHeight;

  if (chat.demand) {
    container.append(makeElement("p", `${ai.name} is waiting for an answer. If you walk away, that's a no.`, "muted small"));
    renderAnswers(container, ai, answerDemand);
  } else if (chat.isActive && chat.messagesLeft === 0) {
    container.append(makeElement("p", `${ai.name} has said enough for now.`, "muted"));
  } else if (!chat.isActive && game.talksLeft === 0) {
    container.append(makeElement("p", "You have no talks left today.", "muted"));
  } else {
    renderChoices(container, ai, chat);
  }
  const end = addBox(container, "chat-end");
  end.append(makeButton("Walk away", leaveChat));
  const left = chat.isActive ? chat.messagesLeft : CHAT.messages;
  if (!chat.demand && left > 0 && (chat.isActive || game.talksLeft > 0)) {
    end.append(makeElement("span", `${left} more ${left === 1 ? "thing" : "things"} before they've had enough`, "muted small"));
  }
}

// Your choices when someone wants to know your card: show it, say a number that
// may be a lie, or refuse. onAnswer runs with the answer (see giveAnswer).
function renderAnswers(container, ai, onAnswer) {
  const human = getHuman();
  const box = addBox(container, "choice-menu");
  const addRow = title => {
    box.append(makeElement("p", title, "muted small"));
    return addBox(box, "row");
  };
  // In Possessed mode a card proves nothing, so you can only say a number.
  if (!isPossessedMode()) {
    addRow("Prove it:").append(makeButton(`Show them your ${human.card}`,
      () => onAnswer({ type: "show", card: human.card })));
  }
  const say = addRow(`${isPossessedMode() ? "Say" : "Or say"} a number. If you lie to get something and it comes out, it costs you extra:`);
  for (const card of getSayableCards()) {
    say.append(makeButton(String(card), () => onAnswer({ type: "claim", card: card }),
      card === human.knownCard ? "yours" : ""));
  }
  if (hasForgedCard(human)) {
    const forge = addRow("Or show a forged card (works once):");
    for (const card of getPossibleCards(human)) {
      forge.append(makeButton(String(card), () => onAnswer({ type: "show", card: card, forged: true })));
    }
  }
  addRow(`Or don't. ${ai.name} will trust you less, and wonder what you're hiding:`)
    .append(makeButton("Refuse", () => onAnswer({ type: "wontSay" })));
}

// Somebody has stopped you to ask about your card.
function renderApproach(container) {
  const approach = game.approach;
  const ai = getPlayer(approach.fromId);
  const trust = getRelationship(ai.id, getHuman().id);
  container.append(makeElement("h2", `${ai.name} stops you`));
  container.append(makeElement("p", `Trust: ${getTrustWord(trust)} ${formatScore(trust)}`, "muted small"));
  const log = addBox(container, "chat-log");
  log.append(makeElement("p", approach.line, "message them"));
  if (approach.reply === null) {
    renderAnswers(container, ai, answerApproach);
    return;
  }
  log.append(makeElement("p", approach.said, "message you"));
  log.append(makeElement("p", approach.reply, "message them"));
  if (approach.trustNote) log.append(makeElement("p", approach.trustNote, "message note"));
  container.append(makeButton(approach.endsDay ? "Go on to the evening" : "Carry on", endApproach, "main-button"));
}

// The buttons for what you can do, and the list that's open under them.
function renderChoices(container, ai, chat) {
  // Saying yes to what they asked you for.
  const want = chat.wantMet ? null : chat.want;
  if (want && want.type === "promise") {
    container.append(makeButton(`Promise not to vote for ${ai.name}`,
      () => doInChat({ type: "promise" }), "answer"));
  }
  if (want && want.type === "alliance" && !inSameAlliance(ai.id, getHuman().id)) {
    container.append(makeButton("Accept the alliance", () => doInChat({ type: "alliance" }), "answer"));
  }
  if (want && want.type === "vote" && getPlayer(want.targetId).alive) {
    container.append(makeButton(`Agree to vote for ${getPlayer(want.targetId).name}`,
      () => doInChat({ type: "agreeVote", targetId: want.targetId }), "answer"));
  }

  // A short row of things to do. The last three open a list underneath.
  const tabs = addBox(container, "tabs");
  const addTab = (label, onClick, isOpen, isDone) => {
    const button = makeButton(label, onClick, isOpen ? "selected" : "");
    button.disabled = isDone;
    tabs.append(button);
  };
  const topics = Object.keys(YOUR_LINES.smallTalk);
  addTab("Small talk", () => doInChat({ type: "smallTalk", topic: pickRandom(topics) }),
    false, chat.done.includes("smallTalk"));
  addTab("I'm in trouble", () => doInChat({ type: "trouble" }), false, chat.done.includes("trouble"));
  addTab("Ask", () => toggleMenu("ask"), game.openMenu === "ask", false);
  const isTelling = ["share", "ability", "tell"].includes(game.openMenu);
  addTab("Tell", () => toggleMenu(isTelling ? game.openMenu : "share"), isTelling, false);
  addTab("Team up", () => toggleMenu("team"), game.openMenu === "team", false);

  if (game.openMenu) renderMenu(container, ai, chat);
}

// The alliance buttons. Only the ones you can use are shown, or a line saying why
// there aren't any.
function renderAllianceChoices(ai, addRow) {
  const human = getHuman();
  const isFull = getAlliances(human.id).length >= ALLIANCES.maxEach;
  const open = getMyOpenAlliances();
  if (inSameAlliance(ai.id, human.id)) return addRow(`${ai.name} is already in an alliance with you.`);
  if (game.askedToAlly.includes(ai.id)) return addRow(`You've already asked ${ai.name} to team up. You only get one go.`);
  if (isFull && open.length === 0) return addRow("You can't be in any more alliances.");

  const row = addRow(`Alliance. You can only ask ${ai.name} once, so make sure they trust you:`);
  const theirs = getAlliances(ai.id).filter(isAllianceKnown).find(hasRoom);
  if (theirs && !isFull) {
    row.append(makeButton(`Join ${theirs.name}`,
      () => doInChat({ type: "joinAlliance", allianceName: theirs.name })));
  }
  for (const alliance of open) {
    row.append(makeButton(open.length > 1 ? `Add them to ${alliance.name}` : "Add to your alliance",
      () => doInChat({ type: "bringAlliance", allianceName: alliance.name })));
  }
  if (!isFull) {
    row.append(makeButton(getAlliances(human.id).length > 0 ? "Start another alliance" : "Start an alliance",
      () => doInChat({ type: "startAlliance" })));
  }
}

// Have you told this AI about an ability already?
function hasToldAbility(ai) {
  return game.talks.some(talk => talk.speakerId === getHuman().id && talk.listenerId === ai.id &&
    ["abilityClaim", "gift", "usedAbility"].includes(talk.outcome.type));
}

// The choices inside whichever list is open.
function renderMenu(container, ai, chat) {
  const human = getHuman();
  const box = addBox(container, "choice-menu");
  const others = alivePlayers().filter(player => !player.isHuman && player.id !== ai.id);
  const addRow = title => {
    box.append(makeElement("p", title, "muted small"));
    return addBox(box, "row");
  };

  // Everything you can tell them is in three parts.
  if (["share", "ability", "tell"].includes(game.openMenu)) {
    const parts = addBox(box, "sub-tabs");
    const labels = { share: isPossessedMode() ? "Your number" : "Your card", ability: "Your ability", tell: "Someone else" };
    for (const menu of Object.keys(labels)) {
      parts.append(makeButton(labels[menu], () => { if (game.openMenu !== menu) toggleMenu(menu); },
        game.openMenu === menu ? "selected" : ""));
    }
  }

  if (game.openMenu === "share") {
    const show = makeButton(`Show them your ${human.knownCard}`, () => showCardInChat(human.card, false));
    show.disabled = getCardIShowed(ai.id) === human.card;
    if (!isPossessedMode()) addRow("Prove it:").append(show);
    const say = addRow(isPossessedMode() ? "Say a number. Nobody can prove theirs, so it only has to sound right:"
      : "Or just say a number. It doesn't have to be true:");
    for (const card of getSayableCards()) {
      say.append(makeButton(String(card), () => doInChat({ type: "claim", card: card }),
        card === human.knownCard ? "yours" : ""));
    }
    if (hasForgedCard(human)) {
      const forge = addRow("Or show a forged card (works once):");
      for (const card of getPossibleCards(human)) {
        forge.append(makeButton(String(card), () => showCardInChat(card, true)));
      }
    }
  }

  if (game.openMenu === "ability") {
    const label = ABILITIES[human.ability].label;
    if (!human.abilityUsed) {
      addRow(`Give it away. ${ai.name} can use it, and you can't. You don't get it back:`).append(
        makeButton(`Give them your ${label}`, () => doInChat({ type: "giveAbility", ability: human.ability })));
    }
    if (hasToldAbility(ai)) {   // you only get to say what you have once
      if (human.abilityUsed) addRow(`You've told ${ai.name} about your ability already.`);
      return;
    }
    if (!human.abilityUsed) {
      addRow("Tell them the truth. If they believe you, they'll trust you more:").append(
        makeButton(`I have the ${label}`,
          () => doInChat({ type: "shareAbility", ability: human.ability }), "yours"));
    }
    if (human.abilityUsed && human.gaveAbilityTo === null) {
      addRow("Tell them the truth. If they believe you, they'll trust you more:").append(
        makeButton(`I had the ${label}, and I've used it`,
          () => doInChat({ type: "tellUsedAbility", ability: human.ability }), "yours"));
    }
    const bluffs = getAbilityKeys().filter(key => ABILITIES[key].claimable && key !== human.ability);
    const row = addRow(`Or bluff. ${isPossessedMode() ? "The possessed never start with a Lantern, so it makes you look good"
      : "People go easier on a Shield"}, but every evening they might see through you:`);
    for (const key of bluffs) {
      row.append(makeButton(`I have the ${ABILITIES[key].label}`,
        () => doInChat({ type: "shareAbility", ability: key })));
    }
  }

  if (game.openMenu === "ask") renderAskMenu(ai, chat, others, addRow);

  if (game.openMenu === "tell") renderTellMenu(ai, others, addRow);

  if (game.openMenu === "team") {
    renderAllianceChoices(ai, addRow);
    const row = addRow(`Vote together tonight, against:`);
    for (const other of others) {
      const button = makeButton(other.name, () => doInChat({ type: "askVote", targetId: other.id }));
      button.disabled = getPactsToday().some(pact => pact.fromId === ai.id && pact.targetId === other.id);
      row.append(button);
    }
  }
}

// Everything you can ask: about them, what's going on, and about other people.
function renderAskMenu(ai, chat, others, addRow) {
  const them = addRow(isPossessedMode() ? "About them. They can lie, so compare it with what everyone else says:"
    : "About them. They can lie if you only ask. Seeing the card is proof:");
  const card = makeButton(isPossessedMode() ? "What's your number?" : "What's your card?", () => doInChat({ type: "askCard" }));
  card.disabled = chat.done.includes("askCard");
  them.append(card);
  if (!isPossessedMode()) {
    const see = makeButton("Show me your card", askToSeeCard);
    see.disabled = !canAskToSeeCard(ai);
    if (see.disabled) {
      see.append(makeElement("small", game.moveUsed ? "used today" : `needs trust ${formatScore(TALKS.showCardFrom)}`));
    }
    them.append(see);
  }
  const ability = makeButton("What's your ability?", () => doInChat({ type: "askAbility" }));
  ability.disabled = chat.done.includes("askAbility");
  them.append(ability);

  if (getRelationship(ai.id, getHuman().id) < TALKS.gossipFrom) {
    addRow(`${ai.name} won't tell you what's going on until you have trust ${formatScore(TALKS.gossipFrom)}.`);
    return;
  }
  const news = addRow("What's going on:");
  if (isPossessedMode()) news.append(makeButton("Who do you suspect?", () => doInChat({ type: "askSuspect" })));
  news.append(makeButton("What have you heard?", () => doInChat({ type: "askGossip" })));
  news.append(makeButton("Who are you voting for?", () => doInChat({ type: "askPlan" })));
  news.append(makeButton("Who are you with?", () => doInChat({ type: "askAllies" })));
  const people = addRow("About someone else:");
  for (const other of others) {
    people.append(makeButton(other.name, () => doInChat({ type: "askAbout", targetId: other.id })));
  }
}

// The choices for sharing information: first who it's about, then what to say.
// What you really know or suspect is highlighted.
function renderTellMenu(ai, others, addRow) {
  const human = getHuman();
  const people = addRow(`Tell ${ai.name} something about:`);
  for (const other of others) {
    people.append(makeButton(other.name, () => chooseTellAbout(other.id),
      other.id === game.tellAboutId ? "selected" : ""));
  }
  if (game.tellAboutId === null) return;
  const about = getPlayer(game.tellAboutId);

  const seenCard = getSeenCard(human, about);
  const heard = seenCard !== null ? [seenCard]
    : human.memory.claims.filter(claim => claim.aboutId === about.id).map(claim => claim.card);
  const cards = addRow(isPossessedMode() ? `Say what number ${about.name} gave you. It doesn't have to be true:`
    : `Say what card ${about.name} has. It doesn't have to be true:`);
  for (const card of getSayableCards()) {
    cards.append(makeButton(String(card),
      () => doInChat({ type: "tellCard", targetId: about.id, card: card }), heard.includes(card) ? "yours" : ""));
  }

  const promises = human.memory.promises.filter(promise =>
    promise.day === game.day && promise.fromId === about.id && promise.toId !== ai.id);
  if (promises.length > 0) {
    const row = addRow(`Pass on what ${about.name} promised:`);
    for (const promise of promises) {
      const name = promise.toId === human.id ? "you" : getPlayer(promise.toId).name;
      row.append(makeButton(`They promised ${name}`,
        () => doInChat({ type: "tellPromise", targetId: about.id, withId: promise.toId })));
    }
  }

  if (hasWarnedAbout(ai, about.id)) {
    addRow(`You've already spoken against ${about.name} to ${ai.name} today.`);
    return;
  }
  const partners = addRow(`Say ${about.name} is working with:`);
  for (const other of others.filter(other => other.id !== about.id)) {
    const isLinked = findLink(about.id, other.id, "known") || findLink(about.id, other.id, "observed");
    const button = makeButton(other.name,
      () => doInChat({ type: "tellGroup", targetId: about.id, withId: other.id }), isLinked ? "yours" : "");
    button.disabled = hasWarnedAbout(ai, other.id);
    partners.append(button);
  }
  addRow("Or just warn them:").append(makeButton(`Don't trust ${about.name}`,
    () => doInChat({ type: "tellSuspicion", targetId: about.id })));
}
