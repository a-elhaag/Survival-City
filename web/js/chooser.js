// The card that opens beside a district: the player picks the units and equipment the call asks for.
import { state, UNIT_TYPES, UPGRADES, teamMatches, waitingAt } from "./api.js";

const describe = (entry) => {
  const [type, equipment] = entry.split("+");
  return `${UNIT_TYPES[type]}${equipment ? ` + ${equipment}` : ""}`;
};
const make = (tag, className, text, onclick) => Object.assign(document.createElement(tag), { className, textContent: text ?? "", onclick: onclick ?? null });
const free = (type) => state.garage.filter((unit) => unit.type === type && !unit.busy).length;

// What the player still has to change before the team matches, in plain words.
export function stillNeeded(team, needs) {
  const spare = [...team];
  // Put aside everything that is already exactly right.
  const open = needs.filter((entry) => {
    const at = spare.indexOf(entry);
    if (at >= 0) spare.splice(at, 1);
    return at < 0;
  });
  const steps = [];
  for (const entry of open) {
    const [type, equipment] = entry.split("+");
    const at = spare.findIndex((one) => one.split("+")[0] === type); // the right vehicle, wrongly equipped
    if (at < 0) {
      steps.push(`add ${UNIT_TYPES[type]}${equipment ? ` with ${equipment}` : ""}`);
      continue;
    }
    const carried = spare.splice(at, 1)[0].split("+")[1];
    steps.push(equipment ? `give the ${UNIT_TYPES[type]} ${equipment}` : `take the ${carried} off the ${UNIT_TYPES[type]}`);
  }
  for (const entry of spare) steps.push(`remove the extra ${UNIT_TYPES[entry.split("+")[0]]}`);
  return steps;
}

export function createChooser(root, { onSend }) {
  const card = make("div", "chooser");
  card.hidden = true;
  root.append(card);
  let district = null; // the district being helped, or null when the card is closed
  let team = [];
  let selected = -1; // which team member the equipment buttons change
  let drawn = ""; // what is on screen now, so buttons are not rebuilt under the pointer

  function close() {
    root.classList.remove("choosing");
    district = null;
    drawn = "";
    card.hidden = true;
  }
  function open(id) {
    if (district !== id) {
      team = [];
      selected = -1;
    }
    district = id;
    drawn = "";
    update();
  }

  function draw(incident) {
    const head = make("div", "c-head");
    head.append(make("b", "", `${district} · ${incident.severe ? "SEVERE " : ""}${incident.type}`), make("button", "c-close", "×", close));

    // The checklist: what the call asks for, ticked as the team fills it.
    const needs = make("ul", "c-needs");
    for (const entry of new Set(incident.needs)) {
      const wanted = incident.needs.filter((one) => one === entry).length;
      const have = team.filter((one) => one === entry).length;
      needs.append(make("li", have === wanted ? "done" : "", `${describe(entry)}${wanted > 1 ? ` × ${wanted}` : ""} · ${have === wanted ? "ready" : `${have} of ${wanted}`}`));
    }

    const add = make("div", "c-row");
    for (const type of Object.keys(UNIT_TYPES)) {
      const left = free(type) - team.filter((one) => one.split("+")[0] === type).length;
      const button = make("button", "", `${UNIT_TYPES[type]} (${left})`, () => {
        team.push(type);
        selected = team.length - 1;
        update();
      });
      button.title = `Add a ${UNIT_TYPES[type]}`;
      button.disabled = left <= 0;
      add.append(button);
    }

    const chosen = make("div", "c-team");
    team.forEach((entry, i) => {
      const chip = make("span", i === selected ? "on" : "");
      chip.append(
        make("button", "c-pick", describe(entry), () => { selected = i; update(); }),
        make("button", "c-drop", "×", () => { team.splice(i, 1); selected = team.length - 1; update(); }),
      );
      chosen.append(chip);
    });
    if (!team.length) chosen.append(make("small", "", "Add a unit, then give it equipment."));

    const gear = make("div", "c-row");
    for (const name of UPGRADES) {
      const [type, equipment] = (team[selected] ?? "").split("+");
      const button = make("button", equipment === name ? "on" : "", name, () => {
        team[selected] = equipment === name ? type : `${type}+${name}`;
        update();
      });
      button.disabled = !type;
      gear.append(button);
    }

    // Vehicles still out on another call cannot be picked yet.
    const short = Object.keys(UNIT_TYPES).find((type) => incident.needs.filter((one) => one.split("+")[0] === type).length > free(type));
    const send = make("button", "c-send", "Send", () => {
      const to = district;
      const sent = [...team];
      close();
      onSend(to, sent);
    });
    send.disabled = !teamMatches(team, incident.needs) || Boolean(short);

    card.classList.toggle("severe", Boolean(incident.severe));
    card.replaceChildren(head, needs, make("small", "", "Add units"), add, chosen, make("small", "", "Equipment"), gear);
    if (short) card.append(make("p", "c-wait", `Not enough ${UNIT_TYPES[short]} units at home. Wait, or build one in the Garage.`));
    else if (incident.severe) card.append(make("p", "c-tip", "Short of vehicles? Add one in the Garage."));
    const steps = stillNeeded(team, incident.needs);
    if (steps.length && !short) card.append(make("p", "c-missing", `Still needed: ${steps.join(", ")}.`));
    card.append(send);
  }

  // Keeps the card beside the district's label while the city turns.
  function place() {
    const tag = root.querySelector(`.tag[data-district="${district}"]`);
    if (!tag) return;
    const area = root.getBoundingClientRect();
    const box = tag.getBoundingClientRect();
    // The card stays between the top bar and the plan cards. A small screen has no room for both,
    // so the plan cards and Undo step aside while it is open.
    const small = area.width <= 760 || area.height <= 560;
    root.classList.toggle("choosing", small);
    const bars = [...root.querySelectorAll(".stats, .tools")].map((bar) => bar.getBoundingClientRect().bottom - area.top);
    const top = Math.max(...bars) + 8;
    const playbook = root.querySelector(".playbook");
    const bottom = small || !playbook ? area.height - 8 : playbook.getBoundingClientRect().top - area.top - 8;
    card.style.maxHeight = `${bottom - top}px`;
    const width = card.offsetWidth;
    let x = box.right - area.left + 12;
    if (x + width > area.width - 8) x = box.left - area.left - width - 12;
    card.style.left = `${Math.max(8, Math.min(x, area.width - width - 8))}px`;
    card.style.top = `${Math.max(top, Math.min(box.top - area.top - 40, bottom - card.offsetHeight))}px`;
  }

  function update() {
    if (!district) return;
    const incident = waitingAt(district);
    if (!incident) return close(); // rescued, lost or already helped
    const signature = [incident.id, team.join(), selected, ...Object.keys(UNIT_TYPES).map(free)].join("|");
    if (signature !== drawn) {
      drawn = signature;
      draw(incident);
    }
    card.hidden = false;
    place();
  }

  return { open, close, update, isOpen: () => district !== null };
}
