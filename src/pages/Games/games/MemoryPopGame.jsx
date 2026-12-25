import { useState, useRef, useEffect, useCallback } from 'react';
import { RotateCcw, Play, Trophy } from 'lucide-react';
import { sounds } from './sound';
import SoundToggle from './SoundToggle';
import './Games.css';

const STORAGE_KEY = 'freeforge_memorypop_high';
const START_LIVES = 3;
const EMOJIS = [
  '🍎', '🍌', '🍇', '🍓', '🍉', '🍒', '🍑', '🥝', '🍍', '🥑',
  '🍕', '🍩', '⭐', '🌈', '🎈', '🚀', '🐶', '🐱', '🐸', '🦊',
  '🐼', '🦁', '🐙', '🦋', '🦄',
];

function getHighScore() {
  try { return parseInt(localStorage.getItem(STORAGE_KEY) || '0', 10) || 0; } catch { return 0; }
}

function getLevelConfig(level) {
  if (level <= 2) {
    return {
      cols: 3,
      targets: 2 + level,
      showMs: 3000 - (level - 1) * 350,
      recallMs: 8000 - (level - 1) * 1000,
    };
  }
  if (level <= 5) {
    return {
      cols: 4,
      targets: Math.min(7, 2 + level),
      showMs: Math.max(1700, 3000 - (level - 1) * 300),
      recallMs: Math.max(5000, 9000 - (level - 1) * 700),
    };
  }
  return {
    cols: 5,
    targets: Math.min(9, 2 + level),
    showMs: Math.max(1500, 3200 - (level - 1) * 200),
    recallMs: Math.max(4500, 9000 - (level - 1) * 500),
  };
}

function shuffled(items) {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

export default function MemoryPopGame() {
  const [status, setStatus] = useState('menu'); // menu | playing | gameover
  const [phase, setPhase] = useState('memorize'); // memorize | recall | roundEnd
  const [level, setLevel] = useState(1);
  const [score, setScore] = useState(0);
  const [lives, setLives] = useState(START_LIVES);
  const [highScore, setHighScore] = useState(getHighScore);
  const [targets, setTargets] = useState([]);
  const [found, setFound] = useState([]);
  const [wrong, setWrong] = useState([]);
  const [revealAll, setRevealAll] = useState(true);
  const [timeLeft, setTimeLeft] = useState(0);
  const [roundId, setRoundId] = useState(0);
  const [banner, setBanner] = useState(null);

  const statusRef = useRef(status);
  const phaseRef = useRef(phase);
  const levelRef = useRef(level);
  const livesRef = useRef(lives);
  const advanceTimerRef = useRef(null);

  statusRef.current = status;
  phaseRef.current = phase;
  levelRef.current = level;
  livesRef.current = lives;

  const clearAdvanceTimer = useCallback(() => {
    if (advanceTimerRef.current) {
      clearTimeout(advanceTimerRef.current);
      advanceTimerRef.current = null;
    }
  }, []);

  const beginRound = useCallback((levelNum) => {
    const config = getLevelConfig(levelNum);
    const total = config.cols * config.cols;
    const indices = shuffled(Array.from({ length: total }, (_, i) => i)).slice(0, config.targets);
    const emojis = shuffled(EMOJIS).slice(0, config.targets);
    setTargets(indices.map((index, i) => ({ index, emoji: emojis[i] })));
    setFound([]);
    setWrong([]);
    setRevealAll(true);
    setBanner(null);
    phaseRef.current = 'memorize';
    setPhase('memorize');
    setRoundId(id => id + 1);
    sounds.memoryReveal();
  }, []);

  const startGame = useCallback(() => {
    clearAdvanceTimer();
    sounds.start();
    statusRef.current = 'playing';
    levelRef.current = 1;
    livesRef.current = START_LIVES;
    setStatus('playing');
    setLevel(1);
    setScore(0);
    setLives(START_LIVES);
    beginRound(1);
  }, [beginRound, clearAdvanceTimer]);

  // Persist high score whenever the score improves
  useEffect(() => {
    if (score > highScore) {
      setHighScore(score);
      try { localStorage.setItem(STORAGE_KEY, String(score)); } catch { /* ignore */ }
    }
  }, [score, highScore]);

  useEffect(() => () => clearAdvanceTimer(), [clearAdvanceTimer]);

  const handleTimeout = useCallback(() => {
    if (statusRef.current !== 'playing' || phaseRef.current !== 'recall') return;
    phaseRef.current = 'roundEnd';
    setRevealAll(true);
    setPhase('roundEnd');
    setBanner("Time's up! ⏰");

    const remainingLives = livesRef.current - 1;
    livesRef.current = remainingLives;
    setLives(remainingLives);

    if (remainingLives <= 0) {
      statusRef.current = 'gameover';
      setStatus('gameover');
      sounds.lose(0.15);
      return;
    }

    sounds.timesUp();
    clearAdvanceTimer();
    advanceTimerRef.current = setTimeout(() => {
      if (statusRef.current !== 'playing') return;
      beginRound(levelRef.current);
    }, 1500);
  }, [beginRound, clearAdvanceTimer]);

  // Phase timers: memorize window then recall countdown
  useEffect(() => {
    if (status !== 'playing') return undefined;
    const config = getLevelConfig(level);

    if (phase === 'memorize') {
      const duration = config.showMs;
      setTimeLeft(duration);
      const deadline = Date.now() + duration;
      const id = setInterval(() => {
        const remaining = deadline - Date.now();
        if (remaining <= 0) {
          clearInterval(id);
          setTimeLeft(0);
          setRevealAll(false);
          phaseRef.current = 'recall';
          setPhase('recall');
          sounds.memoryHide();
        } else {
          setTimeLeft(remaining);
        }
      }, 50);
      return () => clearInterval(id);
    }

    if (phase === 'recall') {
      const duration = config.recallMs;
      setTimeLeft(duration);
      const deadline = Date.now() + duration;
      const id = setInterval(() => {
        const remaining = deadline - Date.now();
        if (remaining <= 0) {
          clearInterval(id);
          setTimeLeft(0);
          handleTimeout();
        } else {
          setTimeLeft(remaining);
        }
      }, 50);
      return () => clearInterval(id);
    }

    return undefined;
  }, [status, phase, level, roundId, handleTimeout]);

  const handleTileTap = (index) => {
    if (status !== 'playing' || phase !== 'recall') return;
    if (found.includes(index) || wrong.includes(index)) return;

    const target = targets.find(t => t.index === index);
    if (target) {
      const nextFound = [...found, index];
      setFound(nextFound);
      setScore(s => s + 10);
      sounds.correct();

      if (nextFound.length === targets.length) {
        const bonus = 20 + Math.floor(Math.max(0, timeLeft) / 1000) * 5;
        setScore(s => s + bonus);
        phaseRef.current = 'roundEnd';
        setPhase('roundEnd');
        setRevealAll(true);
        setBanner('Great job! 🎉');
        sounds.win(0.06);

        const nextLevel = level + 1;
        clearAdvanceTimer();
        advanceTimerRef.current = setTimeout(() => {
          if (statusRef.current !== 'playing') return;
          levelRef.current = nextLevel;
          setLevel(nextLevel);
          beginRound(nextLevel);
        }, 1100);
      }
    } else {
      setWrong(prev => [...prev, index]);
      sounds.wrong();
      const remainingLives = livesRef.current - 1;
      livesRef.current = remainingLives;
      setLives(remainingLives);

      if (remainingLives <= 0) {
        phaseRef.current = 'roundEnd';
        statusRef.current = 'gameover';
        setStatus('gameover');
        setRevealAll(true);
        setPhase('roundEnd');
        sounds.lose(0.15);
      }
    }
  };

  const config = getLevelConfig(level);
  const cols = status === 'menu' ? 3 : config.cols;
  const totalCells = cols * cols;
  const showTimer = status === 'playing' && (phase === 'memorize' || phase === 'recall');
  const totalPhaseMs = phase === 'memorize' ? config.showMs : config.recallMs;
  const timePct = totalPhaseMs > 0 ? Math.max(0, Math.min(100, (timeLeft / totalPhaseMs) * 100)) : 0;
  const secondsLeft = Math.max(0, Math.ceil(timeLeft / 1000));

  return (
    <div className="game-container memory-pop-game">
      <div className="game-header">
        <h2 className="game-title">Memory Pop!</h2>
        <div className="game-controls">
          <span className="game-score">Score: {score}</span>
          <span className="game-high-score"><Trophy size={14} /> Best: {highScore}</span>
          <SoundToggle />
          <button
            type="button"
            className="game-icon-btn"
            onClick={startGame}
            title="New game"
            aria-label="New game"
          >
            <RotateCcw size={18} />
          </button>
        </div>
      </div>

      <div className="mp-status-row">
        <span className="mp-chip">Level {level}</span>
        <span className="mp-lives" aria-label={`${lives} lives left`}>
          {Array.from({ length: START_LIVES }, (_, i) => (
            <span key={i} className={`mp-heart ${i < lives ? 'full' : 'empty'}`}>
              {i < lives ? '❤️' : '🤍'}
            </span>
          ))}
        </span>
      </div>

      <div className="mp-board-wrap">
        <div className="mp-board" style={{ '--mp-cols': cols }}>
          {Array.from({ length: totalCells }, (_, i) => {
            const target = targets.find(t => t.index === i);
            const isFound = found.includes(i);
            const isWrong = wrong.includes(i);
            const showEmoji = Boolean(target && (revealAll || isFound));
            const isMissed = Boolean(
              target && revealAll && !isFound && (phase === 'roundEnd' || status === 'gameover')
            );
            const canTap = status === 'playing' && phase === 'recall' && !isFound && !isWrong;

            return (
              <button
                key={i}
                type="button"
                className={[
                  'mp-tile',
                  showEmoji ? 'revealed' : '',
                  isFound ? 'found' : '',
                  isWrong ? 'wrong' : '',
                  isMissed ? 'missed' : '',
                ].filter(Boolean).join(' ')}
                onClick={() => handleTileTap(i)}
                disabled={!canTap}
                aria-label={showEmoji ? `Tile with ${target.emoji}` : 'Hidden tile'}
              >
                <span className="mp-tile-face">
                  {showEmoji ? target.emoji : isWrong ? '❌' : ''}
                </span>
              </button>
            );
          })}
        </div>

        {status === 'menu' && (
          <div className="game-overlay mp-overlay">
            <h3>🧠 Memory Pop!</h3>
            <p>Watch the tiles pop up, then tap them from memory before the timer runs out!</p>
            <button type="button" className="game-start-btn" onClick={startGame}>
              <Play size={16} /> Start Game
            </button>
          </div>
        )}

        {status === 'gameover' && (
          <div className="game-overlay mp-overlay">
            <h3>Game Over!</h3>
            <p>Score: {score} · Level: {level} · Best: {highScore}</p>
            <button type="button" className="game-start-btn" onClick={startGame}>
              <RotateCcw size={16} /> Play Again
            </button>
          </div>
        )}
      </div>

      <div className="mp-timer" aria-hidden="true">
        <div
          className={[
            'mp-timer-fill',
            phase === 'memorize' ? 'memorize' : 'recall',
            showTimer && timeLeft < 3000 ? 'urgent' : '',
          ].filter(Boolean).join(' ')}
          style={{ width: showTimer ? `${timePct}%` : '0%' }}
        />
      </div>

      <div className={`mp-hint ${status === 'playing' && phase === 'recall' ? 'recall' : ''}`}>
        {status === 'playing' && phase === 'memorize' && (
          <>👀 Remember the tiles! <strong>{secondsLeft}s</strong></>
        )}
        {status === 'playing' && phase === 'recall' && (
          <>👆 Tap the tiles you remember! <strong>{secondsLeft}s</strong></>
        )}
        {status === 'playing' && phase === 'roundEnd' && (banner || '...')}
        {status === 'menu' && 'Watch, remember, and tap fast to train your memory!'}
        {status === 'gameover' && `You reached Level ${level} — great try!`}
      </div>

      <div className="game-info">
        <p>Remember the positions, not just the emojis — wrong taps cost a life ❤️</p>
      </div>
    </div>
  );
}
