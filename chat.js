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
    wantMet: false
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
  if (!chat) return false;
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
  if (chat.want && !chat.wantMet) {
    // They asked you for something and you avoided it.
    changeRelationship(ai.id, getHuman().id, RELATIONSHIP.dodgedQuestion);
    game.reply = { fromId: ai.id, line: fillLine("dodged", {}, ai, false) };
    chat.want = null;   // they won't ask again today
  }
  runTalkRound();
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
  const knowsMyCard = getSeenCard(ai, human) !== null || getToldCards(ai, human.id).length > 0;
  if (!knowsMyCard) options.push({ type: "card" });
  if (!findPromiseToday(human.id, ai.id)) options.push({ type: "promise" });
  const rival = getRival(ai.id);
  if (rival && !rival.isHuman) options.push({ type: "vote", targetId: rival.id });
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
// menu: "share", "askCard", "info", "tell" or "vote"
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
      meetWant(ai, "vote");
      return line;
    }
    case "alliance": {
      const agrees = agreesToAlliance(ai);
      const isSwitch = agrees && wouldSwitch(ai);
      const line = theyDo({ type: agrees ? "alliance" : "noAlliance" });
      // game.web.news is shown as notes under their answer.
      if (isSwitch) game.web.news.push(game.allianceNews.find(text => text.startsWith("You walked out")));
      meetWant(ai, "alliance");
      return line;
    }
    case "askCard": return theyDo(answerCard(ai));
    case "askAbility": {
      const answer = answerAbility(ai);
      if (answer.ability) {
        const ability = ABILITIES[answer.ability];
        game.web.news.push(`${ability.label}. ${ability.description}`);
      }
      return theyDo(answer);
    }
    case "trouble": return theyDo(answerTrouble(ai));
    case "askPlan": return theyDo(answerPlan(ai));
    case "askVote": {
      const target = getPlayer(action.targetId);
      if (agreesToVote(ai, target)) return theyDo({ type: "pact", targetId: target.id });
      const isProtecting = isProtective(ai, target);
      if (isProtecting) noticeLoyalty(ai.id, target.id);
      return theyDo({ type: "noPact", targetId: target.id, isProtecting: isProtecting });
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
  const isSensitive = claim === ai.card && getCardThird(ai.card) === "low" && trust < TALKS.likedFrom;
  if (isSensitive || Math.random() < TALKS.refuseCardChance[getMood(trust)]) {
    return { type: "refused", isAboutCard: true };
  }
  return { type: "claim", card: claim };
}

// What they say when you ask for their ability. If they trust you, it's the
// truth. If not, they keep quiet, or make a claim that may be a bluff.
function answerAbility(ai) {
  const human = getHuman();
  if (getRelationship(ai.id, human.id) >= CHAT.abilityFrom || inSameAlliance(ai.id, human.id)) {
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
  if (threats.length === 0) return { type: "trouble", answer: "troubleSafe" };
  // They'd rather not name anyone on their own side.
  const outsiders = threats.filter(other => !inSameAlliance(ai.id, other.id));
  if (outsiders.length === 0) return { type: "trouble", answer: "troubleMySide" };
  const helpWith = outsiders.find(other => agreesToVote(ai, other));
  if (helpWith) return { type: "pact", targetId: helpWith.id, isHelp: true };
  return { type: "trouble", answer: "troubleWarned", targetId: pickRandom(outsiders).id };
}

// Who they plan to vote for. They won't admit it if it's you.
function answerPlan(ai) {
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
  if (chat.done.includes(key)) {
    const reason = findReason(ai, other);
    // Saying who they're with gives an alliance away.
    if (reason === "sameSide" || reason === "otherSide") revealGroup(getAlliance(other.id).memberIds, ai.id);
    return sayAbout(ai, other, reason);
  }
  chat.done.push(key);

  const seenCard = getSeenCard(ai, other);
  if (seenCard !== null) {
    theyDo({ type: "gossip", gossip: { kind: "claim", aboutId: other.id, card: seenCard } });
    return sayAbout(ai, other, "sawCard");
  }
  // Who they're with, if you don't know yet.
  const alliance = getAlliance(other.id);
  if (alliance && !isAllianceKnown(alliance) && Math.random() < WEB.tellChance) {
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
  const trust = getRelationship(ai.id, getHuman().id);
  if (trust < 0 || areAllied(ai.id, target.id) || inSameAlliance(ai.id, target.id)) return false;
  if (findPromiseToday(ai.id, target.id)) return false;
  if (!getVoteTargets(ai).includes(target)) return false;
  return trust - getRelationship(ai.id, target.id) >= CHAT.agreeFrom;
}

// Is this AI looking out for someone?
function isProtective(ai, other) {
  return inSameAlliance(ai.id, other.id) || getRelationship(ai.id, other.id) > 0 ||
    Boolean(findPromiseToday(ai.id, other.id));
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
  return getAccused(info).find(id => inSameAlliance(ai.id, id) || areAllied(ai.id, id));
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
  let line = pickFreshLine(TOPIC_LINES[topic][mood]);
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

// Says something about another player.
function sayAbout(ai, other, key) {
  const alliance = getAlliance(other.id);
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
  if (seenCard !== null && getToldCards(ai, other.id).some(card => card !== seenCard)) return "liedToMe";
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
  container.append(makeElement("p", `${ai.past.job} ${ai.past.fear}`, "muted small"));

  // What's been said today, newest at the bottom.
  const log = addBox(container, "chat-log");
  log.setAttribute("role", "log");
  for (const message of chat.messages) {
    log.append(makeElement("p", message.text, `message ${message.from}`));
  }
  log.scrollTop = log.scrollHeight;

  if (chat.isActive && chat.messagesLeft === 0) {
    container.append(makeElement("p", `${ai.name} has said enough for now.`, "muted"));
  } else if (!chat.isActive && game.talksLeft === 0) {
    container.append(makeElement("p", "You have no talks left today.", "muted"));
  } else {
    renderChoices(container, ai, chat);
  }
  addBox(container, "row").append(makeButton("Walk away", leaveChat));
}

// The buttons for what you can do, and the list that's open under them.
function renderChoices(container, ai, chat) {
  const left = chat.isActive ? chat.messagesLeft : CHAT.messages;
  container.append(makeElement("p",
    `You can do ${left} more ${left === 1 ? "thing" : "things"} in this conversation.`, "muted small"));

  // Saying yes to what they asked you for.
  const want = chat.wantMet ? null : chat.want;
  if (want && want.type === "promise") {
    container.append(makeButton(`Promise not to vote for ${ai.name}`,
      () => doInChat({ type: "promise" }), "answer"));
  }
  if (want && want.type === "vote" && getPlayer(want.targetId).alive) {
    container.append(makeButton(`Agree to vote for ${getPlayer(want.targetId).name}`,
      () => doInChat({ type: "agreeVote", targetId: want.targetId }), "answer"));
  }

  const row = addBox(container, "choices");
  // Adds a button. note is small text that says why you can't use it, or null.
  const addChoice = (label, onClick, note, isOpen) => {
    const button = makeButton(label, onClick, isOpen ? "selected" : "");
    button.disabled = Boolean(note);
    if (note) button.append(makeElement("small", note));
    row.append(button);
  };
  const addMenu = (label, menu, note) =>
    addChoice(label, () => toggleMenu(menu), note, game.openMenu === menu);

  const topics = Object.keys(YOUR_LINES.smallTalk);
  addChoice("Small talk", () => doInChat({ type: "smallTalk", topic: pickRandom(topics) }),
    chat.done.includes("smallTalk") ? "once per conversation" : null);
  addMenu("Reveal a card", "share", null);
  addMenu("Ask for their card", "askCard", null);
  addChoice("Ask for their ability", () => doInChat({ type: "askAbility" }),
    chat.done.includes("askAbility") ? "you've asked" : null);
  addChoice(want && want.type === "alliance" ? "Accept the alliance" : "Ask for an alliance",
    () => doInChat({ type: "alliance" }),
    inSameAlliance(ai.id, getHuman().id) ? "you're allies already"
      : chat.done.includes("alliance") ? "you've asked" : null);
  const trusts = getRelationship(ai.id, getHuman().id) >= TALKS.gossipFrom;
  // If it means leaving your allies, say so before you click.
  if (wouldSwitch(ai) && !chat.done.includes("alliance")) {
    row.lastChild.append(makeElement("small",
      `you'd walk out on your allies (${formatScore(ALLIANCES.walkedOut)} trust)`));
  }
  addMenu("Ask for info", "info", trusts ? null : `needs trust ${formatScore(TALKS.gossipFrom)}`);
  addMenu("Share information", "tell", null);
  addMenu("Propose a vote", "vote", null);
  addChoice("\"I think I'm in trouble\"", () => doInChat({ type: "trouble" }),
    chat.done.includes("trouble") ? "you've told them" : null);

  if (game.openMenu) renderMenu(container, ai, chat);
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

  if (game.openMenu === "share") {
    const show = makeButton(`Show them your ${human.knownCard}`, () => showCardInChat(human.card, false));
    show.disabled = getCardIShowed(ai.id) === human.card;
    addRow("Prove it:").append(show);
    const say = addRow("Or just say a number. It doesn't have to be true:");
    for (const card of getDeck()) {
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

  if (game.openMenu === "askCard") {
    const row = addRow("They can lie if you only ask. Seeing it is proof:");
    const tell = makeButton("What card do you have?", () => doInChat({ type: "askCard" }));
    tell.disabled = chat.done.includes("askCard");
    const see = makeButton("Show me your card", askToSeeCard);
    see.disabled = !canAskToSeeCard(ai);
    see.append(makeElement("small", game.moveUsed ? "used today"
      : `once a day, needs trust ${formatScore(TALKS.showCardFrom)}`));
    row.append(tell, see);
  }

  if (game.openMenu === "info") {
    const row = addRow("Ask them:");
    row.append(makeButton("What have you heard?", () => doInChat({ type: "askGossip" })));
    row.append(makeButton("Who are you voting for?", () => doInChat({ type: "askPlan" })));
    row.append(makeButton("Who are you with?", () => doInChat({ type: "askAllies" })));
    const people = addRow("Or ask about someone:");
    for (const other of others) {
      people.append(makeButton(other.name, () => doInChat({ type: "askAbout", targetId: other.id })));
    }
  }

  if (game.openMenu === "tell") renderTellMenu(ai, others, addRow);

  if (game.openMenu === "vote") {
    const row = addRow(`Ask ${ai.name} to vote with you tonight, against:`);
    for (const other of others) {
      const button = makeButton(other.name, () => doInChat({ type: "askVote", targetId: other.id }));
      button.disabled = getPactsToday().some(pact => pact.fromId === ai.id && pact.targetId === other.id);
      row.append(button);
    }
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
  const cards = addRow(`Say what card ${about.name} has. It doesn't have to be true:`);
  for (const card of getDeck()) {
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
