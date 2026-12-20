// home.js - the first screen: pick a kind of game, read how it works, and start.

// Picks which kind of game to play.
function chooseMode(mode) {
  game.mode = mode;
  render();
}

// Draws the whole home screen.
function renderHome(container) {
  const mode = MODES[game.mode];
  container.append(makeElement("p", isPossessedMode() ? POSSESSED_INTRO : INTRO, "quote home-intro"));

  const modes = addBox(container, "modes");
  for (const key of Object.keys(MODES)) {
    const button = makeButton("", () => chooseMode(key), `mode ${key}${key === game.mode ? " selected" : ""}`);
    button.setAttribute("aria-pressed", key === game.mode);
    button.append(makeElement("span", MODES[key].label, "mode-name"), makeElement("small", MODES[key].tagline));
    modes.append(button);
  }

  const columns = addBox(container, "columns");
  const how = addBox(columns, "panel");
  how.append(makeElement("h2", "How it works"));
  const steps = makeElement("ol", "", "steps");
  for (const step of mode.steps) steps.append(makeElement("li",
    step.replace("{turning}", canTurnPeople() ? TURNING_STEPS.big : TURNING_STEPS.small)));
  how.append(steps);
  renderStart(addBox(columns, "panel start"));

  renderAbilityList(addBox(container, "panel"));
}

// How many players, your name, and the button that starts the game.
function renderStart(panel) {
  panel.append(makeElement("h3", "How many are locked in?"));
  const choices = addBox(panel, "row");
  for (let count = SETTINGS.minPlayers; count <= SETTINGS.maxPlayers; count++) {
    choices.append(makeButton(String(count), () => choosePlayerCount(count),
      count === game.playerCount ? "selected" : ""));
  }
  const range = DECKS[game.playerCount];
  panel.append(makeElement("p", `You and ${game.playerCount - 1} others, with cards from ${range.lowest} to ${range.highest}. ` +
    (isPossessedMode() ? `The ${getDeck().slice(0, POSSESSED.startWith).join(" and the ")} are possessed.`
      : `The door opens at ${getDoorTarget()} or more.`), "muted"));

  // Your name is optional.
  const label = makeElement("label", "Your name (optional)", "name-label");
  const nameBox = makeElement("input");
  nameBox.id = "name-box";
  nameBox.maxLength = 16;
  nameBox.value = game.humanName;
  nameBox.addEventListener("input", () => setHumanName(nameBox.value));
  label.append(nameBox);
  panel.append(label);
  panel.append(makeButton("Turn over your card", startGame, "main-button"));
}

// Every ability in this kind of game, and how rare it is.
function renderAbilityList(panel) {
  panel.append(makeElement("h2", "Abilities"));
  panel.append(makeElement("p", "Everyone is dealt one, and it's a secret. You can use it once, tell people about it, or give it away.", "muted"));
  const list = addBox(panel, "ability-list");
  const order = ["common", "uncommon", "rare"];
  const keys = getAbilityKeys().sort((a, b) =>
    order.indexOf(ABILITIES[a].rarity) - order.indexOf(ABILITIES[b].rarity));
  for (const key of keys) {
    const ability = ABILITIES[key];
    const box = addBox(list, "ability-item");
    const heading = addBox(box, "heading-row");
    heading.append(makeElement("span", ability.label, "ability-name"), makeElement("span", ability.rarity, "muted small"));
    box.append(makeElement("p", ability.description, "small"));
  }
  if (isPossessedMode()) {
    const names = keys.filter(key => ABILITIES[key].forGood).map(key => ABILITIES[key].label);
    panel.append(makeElement("p", `The two who start out possessed are never dealt these: ${names.join(", ")}.`, "muted small"));
  }
}
