// Fake data for now. Swap these for calls to the C++ engine later.
export const state = {
  saved: 120,
  units: 5,
  incidents: [
    { district: "D5", type: "Fire" },
    { district: "D1", type: "Earthquake" },
  ],
};

const districts = ["D1", "D2", "D3", "D4", "D5", "D6"];

// Replaces both incidents with ones in two districts that are currently calm.
export function simulateDisaster() {
  const calm = districts.filter(
    (id) => !state.incidents.some((incident) => incident.district === id),
  );
  const take = () => calm.splice(Math.floor(Math.random() * calm.length), 1)[0];
  state.incidents = [
    { district: take(), type: "Fire" },
    { district: take(), type: "Earthquake" },
  ];
  return state;
}
