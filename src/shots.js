// shots.js — deterministic staged scenes for the screenshots (?shot=<name>).
// Each scene drives the real simulation with the autopilot at the wheel, so
// every screenshot is a genuine render of the game's own code mid-race:
//   title   — the field on the grid under the title card
//   race    — lap 1, mid-corner, the pack fighting
//   reverse — lap 2: direction flipped, the ghost on track, banner up
//   end     — the finish panel after a won race (rivals run a touch slower in
//             this staged scene only, so the panel reads VICTORY)

export function stageShot(race, name, renderer) {
  const STEP = 1 / 60;
  const run = (seconds) => {
    const n = Math.round(seconds / STEP);
    for (let i = 0; i < n; i += 1) race.update(STEP, null, null);
  };
  const runUntil = (fn, maxSeconds) => {
    let t = 0;
    while (!fn() && t < maxSeconds) {
      race.update(STEP, null, null);
      t += STEP;
    }
  };

  if (name === 'title') {
    race.mode = 'title';
  } else if (name === 'race') {
    race.startRace(null);
    race.mode = 'racing';
    race.autopilot = true;
    run(8.5);
    race.effects.smoke(race.player.x, race.player.y);
  } else if (name === 'reverse') {
    race.startRace(null);
    race.mode = 'racing';
    race.autopilot = true;
    runUntil(() => race.player.lapsDone >= 1, 70);
    run(6.5);
    race.setBanner('LAP 2 — REVERSE!', 'The track runs backwards. Your ghost joins the race.', '#ff5964', 9999);
    race.banner.t = 0.5;
  } else if (name === 'end') {
    for (const car of race.cars) if (car.ai) car.ai.topFactor *= 0.93;
    race.playerAiProfile.topFactor = 1.03;
    race.playerAiProfile.caution = 0.9;
    race.startRace(null);
    race.mode = 'racing';
    race.autopilot = true;
    runUntil(() => race.mode === 'finish', 160);
  }

  const draw = () => {
    race.effects.update(1 / 60, name === 'end' && race.raining, 1280, 720);
    renderer.draw(race.view(true));
    requestAnimationFrame(draw);
  };
  requestAnimationFrame(draw);
  setTimeout(() => { window.__shotReady = true; }, 450);
}
