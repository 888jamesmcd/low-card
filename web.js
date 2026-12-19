// web.js - what you know about who is with whom. The real alliances are in
// game.alliances, but you only see your own. Your web is made of links, and a
// link stays once you have it. There are three kinds:
//   - known:    you were in it, or somebody told you
//   - old:      it was known, but you've since learned it's over
//   - observed: you saw two people talking a lot, or one stuck up for the other.
//               It's only a guess, so it goes if you find out it was wrong
//
// game.web.links holds { idA, idB, kind, day, tellerId, count, days, defenderId }.

// Returns the link of one kind between two people, or undefined.
function findLink(idA, idB, kind) {
  return game.web.links.find(link => link.kind === kind &&
    ((link.idA === idA && link.idB === idB) || (link.idA === idB && link.idB === idA)));
}

// Returns every pair in a list of ids: [1, 2, 3] gives [1,2], [1,3] and [2,3].
function getPairs(ids) {
  return ids.flatMap((idA, index) => ids.slice(index + 1).map(idB => [idA, idB]));
}

// Is this whole alliance in your web already? Yours always is.
function isAllianceKnown(alliance) {
  return alliance.memberIds.includes(getHuman().id) ||
    getPairs(alliance.memberIds).every(([idA, idB]) => findLink(idA, idB, "known"));
}

// Puts a group in your web. If news about these people shows that somebody they
// used to be with isn't with them any more, that link becomes old. Someone can
// still be in another group as well.
// Returns true if any of it was new.
function learnGroup(memberIds, tellerId) {
  for (const link of game.web.links) {
    const isBroken = memberIds.includes(link.idA) !== memberIds.includes(link.idB);
    if (link.kind === "known" && isBroken && !inSameAlliance(link.idA, link.idB)) link.kind = "old";
  }
  let isNews = false;
  for (const [idA, idB] of getPairs(memberIds)) {
    if (findLink(idA, idB, "known")) continue;
    isNews = true;
    // This replaces a guess, or an old link between the same two people.
    const replaced = [findLink(idA, idB, "observed"), findLink(idA, idB, "old")];
    game.web.links = game.web.links.filter(link => !replaced.includes(link));
    game.web.links.push({ idA: idA, idB: idB, kind: "known", day: game.day, tellerId: tellerId });
  }
  return isNews;
}

// Keeps your own alliances up to date in your web. Because the links are stored,
// you still know who your old allies were with after you leave them.
function updateMyLinks() {
  const human = getHuman();
  if (!human || !human.alive) return;
  learnGroup([human.id], human.id);   // anyone you're no longer with
  for (const mine of getAlliances(human.id)) learnGroup([...mine.memberIds], human.id);
}

// Somebody tells you who is together. Guesses that turn out to be wrong go.
//   memberIds: everyone in the group, or just one person if they're on their own
function revealGroup(memberIds, tellerId) {
  if (memberIds.includes(getHuman().id)) return;   // you know your own already
  const isWrong = link => link.kind === "observed" &&
    memberIds.includes(link.idA) !== memberIds.includes(link.idB) && !inSameAlliance(link.idA, link.idB);
  for (const link of game.web.links.filter(isWrong)) {
    game.web.news.push(`Crossed off your web: ${joinNames([link.idA, link.idB])}.`);
  }
  game.web.links = game.web.links.filter(link => !isWrong(link));
  for (const id of memberIds) game.web.settledOn[id] = game.day;

  if (learnGroup(memberIds, tellerId)) {
    game.web.news.push(`Added to your web: ${joinNames(memberIds)} are together.`);
  }
}

// Someone stuck up for another person in front of you. That makes you wonder.
function noticeLoyalty(defenderId, otherId) {
  if (findLink(defenderId, otherId, "known")) return;
  let link = findLink(defenderId, otherId, "observed");
  if (link && link.defenderId !== undefined) return;   // you'd noticed already
  if (!link) {
    link = { idA: defenderId, idB: otherId, kind: "observed", day: game.day, count: 0, days: 0 };
    game.web.links.push(link);
  }
  link.defenderId = defenderId;
  game.web.news.push(`On your web: ${joinNames([defenderId, otherId])} may be working together.`);
}

// Have you had more than one sign that these two are together?
function isStrongGuess(link) {
  return link.days + (link.defenderId !== undefined ? 1 : 0) > 1;
}

// In the evening, you notice who kept talking to each other. Seeing the same
// two people again makes the guess stronger.
function observeTalks() {
  const human = getHuman();
  if (!human || !human.alive) return;
  // Anyone who told you today who they're with isn't a mystery.
  const isSettled = id => game.web.settledOn[id] === game.day;
  const pairs = getTalkPairs().filter(pair =>
    pair.idA !== human.id && pair.idB !== human.id && pair.count >= WEB.minTalks &&
    !findLink(pair.idA, pair.idB, "known") && !isSettled(pair.idA) && !isSettled(pair.idB));
  for (const pair of pairs.slice(0, WEB.maxObserved)) {
    const old = findLink(pair.idA, pair.idB, "observed");
    if (old) {
      old.count += pair.count;
      old.days++;
    } else {
      game.web.links.push({ idA: pair.idA, idB: pair.idB, kind: "observed",
        day: game.day, count: pair.count, days: 1 });
    }
  }
}

// ---------------------------------------------------------------
// DRAWING THE WEB (reads `game`, never changes it)
// ---------------------------------------------------------------

// Sorts the known links into groups: lists of ids who are all together. Someone
// who is in two alliances turns up in two groups.
function getKnownGroups() {
  const alive = alivePlayers().map(player => player.id);
  const groups = [];
  for (const [idA, idB] of getPairs(alive)) {
    if (!findLink(idA, idB, "known")) continue;
    if (groups.some(group => group.includes(idA) && group.includes(idB))) continue;
    const group = [idA, idB];
    for (const id of alive) {
      if (!group.includes(id) && group.every(memberId => findLink(id, memberId, "known"))) group.push(id);
    }
    groups.push(group.sort((a, b) => a - b));
  }
  return groups;
}

// Makes an SVG element, such as a line or a circle, with some attributes.
function makeSvg(tag, attributes, text) {
  const element = document.createElementNS("http://www.w3.org/2000/svg", tag);
  for (const name of Object.keys(attributes)) element.setAttribute(name, attributes[name]);
  if (text) element.textContent = text;
  return element;
}

// The panel: the web itself, what the lines mean, and how you know.
function renderWeb(container) {
  const human = getHuman();
  const mine = human.alive ? getAlliances(human.id) : [];
  const panel = addBox(container, "panel web");
  panel.append(makeElement("h3", "Who's with whom"));
  panel.append(drawWeb());

  const key = addBox(panel, "web-key");
  key.append(makeElement("span", "Your alliance", "mine"));
  key.append(makeElement("span", "Known", "known"));
  key.append(makeElement("span", "Over", "old"));
  key.append(makeElement("span", "Your observations", "observed"));

  for (const alliance of mine) renderMyAlliance(panel, alliance);
  if (mine.length > 1) {
    panel.append(makeElement("p", `You're in ${mine.length} alliances, and none of them know. ` +
      `${describeFoundOutChance()}. They'd all ` +
      `throw you out (${formatScore(ALLIANCES.foundOut)} trust), and everyone would hear.`, "warning small"));
  }
  panel.append(makeList([...game.allianceNews, ...describeWeb()], "muted small"));
}

// One of your alliances: who's in it, who they want gone, and the way out.
function renderMyAlliance(panel, alliance) {
  const human = getHuman();
  const box = addBox(panel, "my-alliance");
  const target = alliance.targetId === null ? null : getPlayer(alliance.targetId);
  box.append(makeElement("p", `You're in ${alliance.name}, with ` +
    `${joinNames(alliance.memberIds.filter(id => id !== human.id))}.`));
  if (target && target.alive) box.append(makeElement("p", `They want ${target.name} gone tonight.`, "gold"));
  if (["day", "evening"].includes(game.screen)) {
    box.append(makeButton(`Leave (${formatScore(ALLIANCES.walkedOut)} trust)`,
      () => leaveAlliance(alliance), "small-button"));
  }
}

// Puts the web into words, for the list under it.
function describeWeb() {
  const human = getHuman();
  const notes = [];
  for (const group of getKnownGroups().filter(group => !group.includes(human.id))) {
    const link = findLink(group[0], group[1], "known");
    const source = link.tellerId === human.id ? "You were with them"
      : `${getPlayer(link.tellerId).name} told you`;
    notes.push(`${joinNames(group)} are together. ${source} on day ${link.day}.`);
  }
  const stillHere = link => getPlayer(link.idA).alive && getPlayer(link.idB).alive;
  for (const link of game.web.links.filter(link => link.kind === "observed" && stillHere(link))) {
    const signs = [];
    if (link.defenderId !== undefined) {
      const otherId = link.idA === link.defenderId ? link.idB : link.idA;
      signs.push(`${getPlayer(link.defenderId).name} stuck up for ${getPlayer(otherId).name}.`);
    }
    if (link.count > 0) {
      signs.push(`${joinNames([link.idA, link.idB])} talked ${link.count} times` +
        (link.days > 1 ? ` over ${link.days} days.` : "."));
    }
    notes.push(`${signs.join(" ")} ${isStrongGuess(link) ? "Probably something." : "Maybe nothing."}`);
  }
  if (game.web.links.length === 0) {
    notes.push("Nothing yet. Ask people for info, and watch who they talk to.");
  }
  return notes;
}

// Draws everyone in a ring, with you at the top. Each known group is one shape,
// and everything else is a line between two people.
function drawWeb() {
  const svg = makeSvg("svg", { viewBox: "0 0 340 270", role: "img",
    "aria-label": "A web of who is with whom. The list below puts it into words." });
  const place = id => {
    const angle = (id / game.players.length) * 2 * Math.PI - Math.PI / 2;
    return { x: 170 + 112 * Math.cos(angle), y: 135 + 98 * Math.sin(angle),
      sideways: Math.cos(angle), down: Math.sin(angle) };
  };
  const addShape = (ids, className) => svg.append(makeSvg("polygon", {
    points: ids.map(id => `${place(id).x},${place(id).y}`).join(" "), class: className }));

  // Oldest news first, so that what matters now is drawn on top of it.
  for (const link of game.web.links) {
    const isGone = !getPlayer(link.idA).alive || !getPlayer(link.idB).alive;
    if (link.kind === "old" || (link.kind === "known" && isGone)) addShape([link.idA, link.idB], "old");
    if (link.kind === "observed" && !isGone) {
      addShape([link.idA, link.idB], isStrongGuess(link) ? "observed often" : "observed");
    }
  }
  for (const group of getKnownGroups()) {
    addShape(group, group.includes(getHuman().id) ? "mine" : "known");
  }

  for (const player of game.players) {
    const at = place(player.id);
    const className = player.isHuman ? "you" : player.alive ? "" : "out";
    svg.append(makeSvg("circle", { cx: at.x, cy: at.y, r: 7, class: className }));
    // Names go on the outside of the ring.
    const isMiddle = Math.abs(at.sideways) < 0.2;
    svg.append(makeSvg("text", {
      x: at.x + (isMiddle ? 0 : Math.sign(at.sideways) * 13),
      y: at.y + (isMiddle ? (at.down < 0 ? -14 : 24) : 4),
      "text-anchor": isMiddle ? "middle" : at.sideways > 0 ? "start" : "end",
      class: className
    }, player.name));
  }
  return svg;
}
