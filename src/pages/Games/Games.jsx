import { useNavigate } from 'react-router-dom';
import { Zap, Brain, Hash } from 'lucide-react';
import './games/Games.css';
import '../Services/Services.css';

const categories = [
  {
    name: 'Games', icon: Zap, iconColor: '#22c55e',
    games: [
      { id: 'strike-ops', icon: '🎯', desc: '3D single-player FPS — shoot bots, survive waves' },
      { id: 'snake-game', icon: '🐍', desc: 'Obstacles, 3 levels, high scores' },
      { id: 'whack-a-mole', icon: '🔨', desc: 'Tap moles as they pop up in 30s' },
      { id: 'simon-says', icon: '🎨', desc: 'Remember and repeat color sequences' },
      { id: 'memory-pop', icon: '🧠', desc: 'Action memory: spot emojis, tap them fast!' },
      { id: 'block-blast', icon: '🧱', desc: 'Move falling blocks, clear rows & columns' },
      { id: 'memory-cards', icon: '🃏', desc: 'Flip and match pairs. 3 grid sizes' },
      { id: 'game-2048', icon: '🔢', desc: 'Merge tiles to 2048, undo support' },
    ],
  },
];

export default function Games() {
  const navigate = useNavigate();

  return (
    <div className="services-page">
      <div className="services-header">
        <h1>Games</h1>
        <p>Fun browser games — play instantly, no downloads needed</p>
      </div>

      {categories.map((cat, ci) => {
        const CatIcon = cat.icon;
        return (
          <section key={ci} className="tool-category">
            <h2 className="category-title">
              <CatIcon className="category-icon" style={{ color: cat.iconColor }} />
              {cat.name}
            </h2>
            <div className="tools-grid">
              {cat.games.map(game => (
                <button key={game.id} className="tool-card" onClick={() => navigate(`/games/${game.id}`)}>
                  <div className="tool-icon" style={{ background: 'linear-gradient(135deg, #22c55e, #16a34a)', fontSize: '28px' }}>
                    {game.icon}
                  </div>
                  <h3 className="tool-title" style={{ textTransform: 'capitalize' }}>{game.id.replace(/-/g, ' ')}</h3>
                  <p className="tool-desc">{game.desc}</p>
                </button>
              ))}
            </div>
          </section>
        );
      })}
    </div>
  );
}
