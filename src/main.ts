import './ui/styles.css';
import './ui/theme.css';
import { applyEdition } from './game/editions';
import { Game } from './game/engine';
import type { PlayerConfig, Settings } from './game/types';
import { GameApp, clearSave, loadSave } from './ui/app';
import { openModal } from './ui/modal';
import { dailySeed } from './ui/daily';
import { renderSetup, rulesHtml, type SetupResult } from './ui/setup';
import { loadWorld } from './ui/world';
import { tr } from './i18n';

const host = document.getElementById('app')!;
let app: GameApp | null = null;
let current: Game | null = null;

function rematchConfig(g: Game): SetupResult {
  const players: PlayerConfig[] = g.state.players.map((p) => ({
    name: p.name,
    token: p.token,
    color: p.color,
    ai: p.ai,
    difficulty: p.difficulty,
  }));
  const settings: Partial<Settings> = { ...g.state.settings };
  // A daily challenge rematch replays the same day (as practice).
  return { players, settings, seed: settings.daily ? dailySeed(settings.daily) : undefined };
}

type Memory = ConstructorParameters<typeof GameApp>[2];

async function launch(game: Game, mem: Memory = []) {
  const world = await loadWorld();
  app?.destroy();
  current = game;
  applyEdition(game.state.settings.edition);
  app = new GameApp(
    host,
    game,
    mem,
    (again) => {
      if (again && current) startNew(rematchConfig(current));
      else void showSetup();
    },
    world,
    () => void launch(game, mem),
  );
}

function startNew(r: SetupResult) {
  clearSave();
  void launch(Game.create(r.players, r.settings, r.seed));
}

async function showSetup() {
  app?.destroy();
  app = null;
  const draw = () =>
    renderSetup(host, {
      hasSave: !!loadSave(),
      onStart: startNew,
      onContinue: () => {
        const save = loadSave();
        if (save) void launch(new Game(save.state), save.mem);
        else void showSetup();
      },
      onRules: () => openModal({ title: tr('How to play'), html: rulesHtml(), cls: 'rules-modal' }),
    });
  // The menu is usable at once; the city appears behind it when it has loaded.
  const view = draw();
  const world = await loadWorld();
  if (world && !app) view.showWorld(world);
}

void showSetup();

if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    try {
      navigator.serviceWorker.register('./sw.js').catch(() => {});
    } catch {
      /* sandboxed page: play online only */
    }
  });
}
