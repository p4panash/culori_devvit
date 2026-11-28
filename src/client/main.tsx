import './styles/tokens.css';
import './styles/fonts.css';
import './styles/game.css';
import './styles/vote.css';

import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { api } from './state/api';
import type { ViewMode } from './state/devvit';
import { App } from './ui/App';

/** Mounts the game for one entrypoint (PLAN §3.1). */
export const mount = (entry: ViewMode): void => {
  const root = document.getElementById('root');
  if (root === null) return;
  // Ask for the plate before React renders, so the two overlap.
  const initial = api.init();
  createRoot(root).render(
    <StrictMode>
      <App entry={entry} initial={initial} />
    </StrictMode>
  );
};
