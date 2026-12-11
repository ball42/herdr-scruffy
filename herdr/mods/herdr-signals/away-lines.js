// The Discord away card's footer: a short line from the shown scene. Each scene
// has three for a stretch with someone waiting and one for when nobody is. Our
// own words, never a film's. Pure.
export const AWAY_LINES = {
  tatooine: { waiting: ["Both suns are down and the porch light is on.", "Sand in the vents. Still holding.", "Long shadows out here, and a short list."], clear: "Quiet dunes, two suns, no complaints." },
  endor: { waiting: ["The fireflies are keeping them company.", "Nothing moves under the trees until you do.", "Parked under a very tall tree."], clear: "All quiet under the canopy." },
  hoth: { waiting: ["Engines warm, everyone else freezing.", "Stamping their feet in the hangar.", "Holding position. Bring a coat."], clear: "Hangar doors shut, heaters on." },
  dagobah: { waiting: ["Sinking slowly. No rush. Some rush.", "Something in the swamp also has a question.", "The fog is patient. They are less so."], clear: "Nothing but frogs." },
  coruscant: { waiting: ["Circling the block in lane 4,000.", "The city never sleeps, and neither do they.", "Double-parked at level 1313."], clear: "Every lane is moving." },
  bespin: { waiting: ["On the landing pad, watching the sunset.", "Head in the clouds, hand in the air.", "Cleared to land as soon as you answer."], clear: "Clear skies over the platform." },
  naboo: { waiting: ["Waiting politely by the waterfall.", "Seated in the palace hall, hands folded.", "The fountain is nice. An answer is nicer."], clear: "Still water, open windows." },
  scarif: { waiting: ["Stuck outside the gate with a nice beach.", "Toes in the sand, work on hold.", "The tide is coming in on this one."], clear: "Low tide, calm lagoon." },
  kamino: { waiting: ["It's raining. It's always raining.", "Standing on the platform without an umbrella.", "Dripping on the clean white floor."], clear: "Still raining, but everyone's inside." },
  mustafar: { waiting: ["The floor is lava. Please hurry.", "Holding on the last cool rock.", "Warm seat, warmer walls."], clear: "Nobody is near the lava." },
  "asteroid-belt": { waiting: ["Parked in a cave. Probably a cave.", "Dodging rocks until you're back.", "Engines idling behind a big one."], clear: "Clear path through the rocks." },
  "small-moon": { waiting: ["Docked, and the paperwork is piling up.", "On hold at the far end of a long corridor.", "Every console is blinking at once."], clear: "All stations report ready." },
  lothal: { waiting: ["Out in the tall grass, waving.", "One speeder, one spire, one open question.", "The grass has stopped moving. So have they."], clear: "Nothing but wind in the grass." },
  crait: { waiting: ["Lines drawn in the salt. Your move.", "Leaving red footprints while they pace.", "Dug in behind the big door."], clear: "Fresh salt, no tracks." },
  yavin: { waiting: ["Lookout posted on top of the temple.", "Briefing paused. The chair at the front is yours.", "The jungle is loud. They're being polite."], clear: "The whole squadron is home." },
  hyperspace: { waiting: ["Course plotted. Hand on the lever.", "Dropped out of lightspeed to ask you this.", "All those stars and nowhere to go yet."], clear: "Smooth run, no stops." },
  kessel: { waiting: ["Taking the long way round until you answer.", "Holding at the edge of the maelstrom.", "The short route needs your say-so."], clear: "Through the fog without a scratch." },
  utapau: { waiting: ["Waiting on a ledge, not looking down.", "Their voice is echoing round the sinkhole.", "Windy on the rim. Lanterns lit."], clear: "Lanterns lit, nobody on the ledge." },
};

/**
 * The line for scene `key`, or null for a scene with none (an overlay's). It
 * hangs on when the stretch began, so an edit keeps the line the card had.
 */
export function awayLine(key, since, waiting) {
  const own = Object.hasOwn(AWAY_LINES, key) ? AWAY_LINES[key] : null;
  if (!own) return null;
  return waiting ? own.waiting[Math.floor(Math.abs(since) / 1000) % own.waiting.length] : own.clear;
}
