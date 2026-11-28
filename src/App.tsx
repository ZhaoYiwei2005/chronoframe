import { TimelineMode } from './shared/types';
import { LaunchHub } from './components/LaunchHub';
import { GameViewport } from './components/GameViewport';

function parseMode(): TimelineMode | null {
  const params = new URLSearchParams(window.location.search);
  const mode = params.get('mode');
  if (mode === 'past' || mode === 'present' || mode === 'future') {
    return mode;
  }
  return null;
}

export default function App() {
  const mode = parseMode();

  if (mode) {
    return <GameViewport mode={mode} />;
  }

  return <LaunchHub />;
}
