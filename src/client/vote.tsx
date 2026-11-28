/**
 * The vote post's entrypoint (PLAN §9.62, `vote` in `devvit.json`): the
 * week's colour vote on its own, without the game. The post's `postData`
 * names its week, which the server reads, so an old vote post keeps
 * showing its own result.
 */
import './styles/tokens.css';
import './styles/fonts.css';
import './styles/game.css';
import './styles/vote.css';

import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { GAME_NAME } from '../shared/config';
import { Vote } from './ui/Vote';

const root = document.getElementById('root');
if (root !== null) {
  createRoot(root).render(
    <StrictMode>
      <div className="app-wrap" data-mode="inline">
        <div className="app vote-app" data-mode="inline">
          <header className="hd">
            <span className="wordmark">{GAME_NAME}</span>
          </header>
          <Vote loggedIn={null} />
        </div>
      </div>
    </StrictMode>
  );
}
