import './styles.css';

const canvas = document.getElementById('game-canvas') as HTMLCanvasElement;
const uiRoot = document.getElementById('ui-root') as HTMLElement;
const query = new URLSearchParams(window.location.search);

if (canvas && uiRoot) {
  if (query.has('classic')) {
    document.title = 'MicroDuck: Pollen Valley';
    void import('./game/GameEngine').then(({ GameEngine }) => new GameEngine(canvas, uiRoot));
  } else {
    void import('./pollen/Game').then(({ Game }) => new Game(canvas, uiRoot));
  }
}
