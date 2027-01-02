import { useState, useEffect, useRef, useCallback } from 'react';
import {
  Play, Pause, RotateCcw, Home, Volume2, VolumeX, Maximize, Minimize,
  Heart, Target, Trophy, Skull, Crosshair, Timer, DollarSign, Bomb, Wind,
  ShoppingCart, Keyboard, Map as MapIcon, X, Shield, Star,
} from 'lucide-react';
import { StrikeGame, WEAPONS, DEFAULT_OWNED } from './engine';
import { MAPS } from './world';
import { loadKeys, saveKeys, assignKey, DEFAULT_KEYS, KEY_GROUPS, keyLabel } from './keys';
import {
  readCareer, rankInfo, readMap, saveMap, readStartWeapon, saveStartWeapon,
  START_MONEY, KILL_MONEY, HEADSHOT_BONUS,
} from './profile';
import './StrikeOps.css';

const BEST_KEY = 'freeforge_strike_ops_best';

function readBest() {
  try {
    const raw = localStorage.getItem(BEST_KEY);
    if (raw) {
      const b = JSON.parse(raw);
      return { score: b?.score || 0, wave: b?.wave || 0 };
    }
  } catch { /* ignore */ }
  return { score: 0, wave: 0 };
}

function normalizeMap(id) {
  return MAPS.some((m) => m.id === id) ? id : 'dust';
}

function detectTouch() {
  if (typeof window === 'undefined') return false;
  try {
    return window.matchMedia('(pointer: coarse)').matches || ('ontouchstart' in window && navigator.maxTouchPoints > 0);
  } catch {
    return false;
  }
}

function fmtTime(sec) {
  const s = Math.max(0, Math.floor(sec || 0));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${m}:${String(r).padStart(2, '0')}`;
}

const INITIAL_HUD = {
  health: 100,
  ammo: 30,
  reserve: 90,
  weapon: 'AK-47',
  weaponId: 'rifle',
  reloading: false,
  ads: false,
  score: 0,
  wave: 1,
  enemies: 0,
  kills: 0,
  money: START_MONEY,
  frag: 1,
  smoke: 1,
  owned: { rifle: true, smg: true, pistol: true },
  scope: false,
  targetKills: 0,
  killsDone: 0,
  timeLeft: 0,
  timeLimit: 0,
};

export default function StrikeOps() {
  const canvasRef = useRef(null);
  const rootRef = useRef(null);
  const gameRef = useRef(null);
  const phaseRef = useRef('menu');
  const pendingActionRef = useRef(null); // 'start' | 'resume' | 'nextwave'
  const bannerTimerRef = useRef(null);
  const hitTimerRef = useRef(null);
  const feedIdRef = useRef(0);
  const lookIdRef = useRef(null);
  const lookLastRef = useRef({ x: 0, y: 0 });
  const joyIdRef = useRef(null);
  const joyCenterRef = useRef({ x: 0, y: 0 });
  const joyKnobRef = useRef(null);
  const adsRef = useRef(false);

  const [isTouch] = useState(detectTouch);
  const [phase, setPhase] = useState('menu');
  const [hud, setHud] = useState(INITIAL_HUD);
  const [banner, setBanner] = useState(null);
  const [hit, setHit] = useState(null);
  const [damageId, setDamageId] = useState(0);
  const [feed, setFeed] = useState([]);
  const [gameStats, setGameStats] = useState(null);
  const [best, setBest] = useState(readBest);
  const [career, setCareer] = useState(readCareer);
  const [mapId, setMapId] = useState(() => normalizeMap(readMap()));
  const [startWeapon, setStartWeapon] = useState(readStartWeapon);
  const [keys, setKeys] = useState(loadKeys);
  const [keyModal, setKeyModal] = useState(false);
  const [listening, setListening] = useState(null);
  const [shop, setShop] = useState(null);
  const [muted, setMuted] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);
  const [adsOn, setAdsOn] = useState(false);
  const [crouchOn, setCrouchOn] = useState(false);
  const [hint, setHint] = useState('');
  const [glError, setGlError] = useState(false);

  const changePhase = useCallback((p) => {
    phaseRef.current = p;
    setPhase(p);
  }, []);

  const showHint = useCallback((text) => {
    setHint(text);
    window.clearTimeout(showHint._t);
    showHint._t = window.setTimeout(() => setHint(''), 2600);
  }, []);

  // ---------- Mount engine ----------
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return undefined;

    let game;
    try {
      game = new StrikeGame(canvas, {
        isTouch,
        mobile: isTouch || window.innerWidth < 860,
        mapId: normalizeMap(readMap()),
        startWeapon: readStartWeapon(),
        keys: loadKeys(),
        onHud: (h) => setHud((prev) => ({ ...prev, ...h })),
        onEvent: (evt) => {
          if (evt.type === 'banner') {
            setBanner({ ...evt, id: Math.random() });
            window.clearTimeout(bannerTimerRef.current);
            bannerTimerRef.current = window.setTimeout(() => setBanner(null), 2300);
          } else if (evt.type === 'hit') {
            setHit({ id: Math.random(), headshot: evt.headshot, kill: evt.kill });
            window.clearTimeout(hitTimerRef.current);
            hitTimerRef.current = window.setTimeout(() => setHit(null), 180);
          } else if (evt.type === 'kill') {
            const id = ++feedIdRef.current;
            setFeed((f) => [...f.slice(-4), {
              id, name: evt.name, headshot: evt.headshot, points: evt.points,
              money: evt.money || 0, cause: evt.cause || 'gun',
            }]);
            window.setTimeout(() => setFeed((f) => f.filter((x) => x.id !== id)), 3200);
          } else if (evt.type === 'damage') {
            setDamageId((n) => n + 1);
          } else if (evt.type === 'hint') {
            showHint(evt.text || '');
          } else if (evt.type === 'shop') {
            if (evt.open) {
              setShop(evt.state || null);
              // free the cursor for the armory; drop touch/hold inputs
              adsRef.current = false;
              setAdsOn(false);
              setCrouchOn(false);
              game?.setTouchAds(false);
              if (document.pointerLockElement) document.exitPointerLock();
            } else {
              setShop(null);
            }
          }
        },
        onGameOver: (stats) => {
          setGameStats(stats);
          setBest({ score: stats.bestScore, wave: stats.bestWave });
          setCareer(readCareer());
          setShop(null);
          changePhase('gameover');
          if (document.pointerLockElement) document.exitPointerLock();
        },
      });
    } catch (err) {
      console.error('Strike Zone failed to start (WebGL unavailable?)', err);
      setGlError(true);
      return undefined;
    }

    gameRef.current = game;
    if (import.meta.env.DEV) window.__strikeGame = game;
    setMuted(game.sfx.muted);

    return () => {
      window.clearTimeout(bannerTimerRef.current);
      window.clearTimeout(hitTimerRef.current);
      game.dispose();
      gameRef.current = null;
      if (import.meta.env.DEV && window.__strikeGame === game) window.__strikeGame = null;
    };
  }, [isTouch, changePhase, showHint]);

  // ---------- Sync keybindings to engine ----------
  useEffect(() => {
    gameRef.current?.setKeys(keys);
  }, [keys]);

  // ---------- Pointer lock lifecycle (desktop) ----------
  useEffect(() => {
    const onLockChange = () => {
      const locked = document.pointerLockElement === canvasRef.current;
      const game = gameRef.current;
      if (!game) return;
      if (locked) {
        const action = pendingActionRef.current;
        pendingActionRef.current = null;
        if (action === 'start') {
          game.startRun();
          changePhase('playing');
        } else if (action === 'resume') {
          game.resume();
          changePhase('playing');
        } else if (action === 'nextwave') {
          if (game.shopOpen) game.closeShop();
          changePhase('playing');
        } else if (game.phase === 'paused') {
          game.resume();
          changePhase('playing');
        }
      } else {
        // Armory open: losing pointer lock is expected, not a pause
        if (game.shopOpen) return;
        if (game.phase === 'playing' && phaseRef.current === 'playing' && !isTouch) {
          game.pause();
          changePhase('paused');
          setAdsOn(false);
          setCrouchOn(false);
        }
      }
    };

    const onLockError = () => {
      pendingActionRef.current = null;
      showHint('Click again to capture your mouse');
    };

    document.addEventListener('pointerlockchange', onLockChange);
    document.addEventListener('pointerlockerror', onLockError);

    return () => {
      document.removeEventListener('pointerlockchange', onLockChange);
      document.removeEventListener('pointerlockerror', onLockError);
    };
  }, [isTouch, changePhase, showHint]);

  // ---------- Auto-pause on tab hidden / window blur ----------
  useEffect(() => {
    const doPause = () => {
      const game = gameRef.current;
      if (!game || phaseRef.current !== 'playing' || game.shopOpen) return;
      game.pause();
      changePhase('paused');
      setAdsOn(false);
      setCrouchOn(false);
      adsRef.current = false;
      if (document.pointerLockElement) document.exitPointerLock();
    };
    const onVis = () => { if (document.hidden) doPause(); };
    const onBlur = () => { if (!isTouch) doPause(); };
    document.addEventListener('visibilitychange', onVis);
    window.addEventListener('blur', onBlur);
    return () => {
      document.removeEventListener('visibilitychange', onVis);
      window.removeEventListener('blur', onBlur);
    };
  }, [isTouch, changePhase]);

  // ---------- Fullscreen state ----------
  useEffect(() => {
    const onFs = () => setFullscreen(!!document.fullscreenElement);
    document.addEventListener('fullscreenchange', onFs);
    return () => document.removeEventListener('fullscreenchange', onFs);
  }, []);

  // ---------- Keybind capture ----------
  useEffect(() => {
    if (!listening) return undefined;
    const onKey = (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (e.repeat) return;
      if (e.code === 'Escape') {
        setListening(null);
        return;
      }
      const code = (e.code === 'Backspace' || e.code === 'Delete') ? '' : e.code;
      setKeys((prev) => {
        const next = assignKey(prev, listening, code);
        saveKeys(next);
        return next;
      });
      setListening(null);
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [listening]);

  useEffect(() => {
    if (!keyModal || listening) return undefined;
    const onKey = (e) => {
      if (e.code === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        setKeyModal(false);
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [keyModal, listening]);

  // ---------- Action handlers ----------
  const requestLock = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    try {
      const p = canvas.requestPointerLock?.();
      if (p && typeof p.catch === 'function') p.catch(() => {});
    } catch { /* ignore */ }
  };

  const resetTransient = () => {
    setFeed([]);
    setBanner(null);
    setGameStats(null);
    setHit(null);
    setShop(null);
    setAdsOn(false);
    setCrouchOn(false);
    adsRef.current = false;
  };

  const handleStart = () => {
    const game = gameRef.current;
    if (!game) return;
    game.sfx.ensure();
    game.sfx.uiClick();
    resetTransient();
    if (isTouch) {
      game.startRun();
      changePhase('playing');
    } else {
      pendingActionRef.current = 'start';
      requestLock();
    }
  };

  const handleResume = () => {
    const game = gameRef.current;
    if (!game) return;
    game.sfx.ensure();
    game.sfx.uiClick();
    if (isTouch) {
      game.resume();
      changePhase('playing');
    } else {
      pendingActionRef.current = 'resume';
      requestLock();
    }
  };

  const handleRestart = () => {
    const game = gameRef.current;
    if (!game) return;
    game.sfx.ensure();
    game.sfx.uiClick();
    resetTransient();
    if (isTouch) {
      game.startRun();
      changePhase('playing');
    } else {
      pendingActionRef.current = 'start';
      requestLock();
    }
  };

  const handleMenu = () => {
    const game = gameRef.current;
    if (!game) return;
    game.sfx.uiClick();
    if (document.pointerLockElement) document.exitPointerLock();
    game.toMenu();
    setBest(readBest());
    setCareer(readCareer());
    setGameStats(null);
    setFeed([]);
    setBanner(null);
    setShop(null);
    setHint('');
    changePhase('menu');
  };

  const handlePause = () => {
    const game = gameRef.current;
    if (!game || phaseRef.current !== 'playing' || game.shopOpen) return;
    game.sfx.uiClick();
    game.pause();
    changePhase('paused');
    setAdsOn(false);
    setCrouchOn(false);
    adsRef.current = false;
    if (document.pointerLockElement) document.exitPointerLock();
  };

  const handleMute = () => {
    const game = gameRef.current;
    if (!game) return;
    setMuted(!!game.sfx.toggleMute());
  };

  const toggleFullscreen = () => {
    const el = rootRef.current;
    if (!el) return;
    try {
      if (!document.fullscreenElement) el.requestFullscreen?.().catch(() => {});
      else document.exitFullscreen?.().catch(() => {});
    } catch { /* ignore */ }
  };

  // ---------- Menu: map / loadout / keybinds ----------
  const handleMap = (id) => {
    if (id === mapId || phaseRef.current !== 'menu') return;
    const game = gameRef.current;
    game?.sfx.ensure();
    game?.sfx.uiClick();
    saveMap(id);
    setMapId(id);
    game?.setMap(id);
  };

  const handleStartWeapon = (id) => {
    if (id === startWeapon || phaseRef.current !== 'menu') return;
    const game = gameRef.current;
    game?.sfx.ensure();
    game?.sfx.uiClick();
    saveStartWeapon(id);
    setStartWeapon(id);
    game?.setStartWeapon(id);
  };

  const openKeybinds = () => {
    gameRef.current?.sfx.uiClick();
    setListening(null);
    setKeyModal(true);
  };

  const closeKeybinds = () => {
    setListening(null);
    setKeyModal(false);
  };

  const resetKeys = () => {
    const next = { ...DEFAULT_KEYS };
    saveKeys(next);
    setKeys(next);
    setListening(null);
    gameRef.current?.sfx.uiClick();
  };

  // ---------- Armory ----------
  const handleBuy = (item) => {
    const game = gameRef.current;
    if (!game || !game.shopOpen) return;
    game.sfx.ensure();
    const res = game.buyItem(item);
    if (res && !res.ok && res.reason) showHint(res.reason);
  };

  const handleNextWave = () => {
    const game = gameRef.current;
    if (!game || !game.shopOpen) return;
    game.sfx.ensure();
    game.sfx.uiClick();
    if (isTouch) {
      game.closeShop();
      changePhase('playing');
    } else {
      pendingActionRef.current = 'nextwave';
      requestLock();
    }
  };

  // ---------- Touch handlers ----------
  const onLookDown = (e) => {
    if (lookIdRef.current !== null) return;
    lookIdRef.current = e.pointerId;
    lookLastRef.current = { x: e.clientX, y: e.clientY };
    try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* ignore */ }
  };
  const onLookMove = (e) => {
    if (e.pointerId !== lookIdRef.current) return;
    const dx = e.clientX - lookLastRef.current.x;
    const dy = e.clientY - lookLastRef.current.y;
    lookLastRef.current = { x: e.clientX, y: e.clientY };
    gameRef.current?.touchLook(dx, dy);
  };
  const onLookUp = (e) => {
    if (e.pointerId === lookIdRef.current) lookIdRef.current = null;
  };

  const updateJoy = (e) => {
    const c = joyCenterRef.current;
    let dx = e.clientX - c.x;
    let dy = e.clientY - c.y;
    const maxR = 42;
    const len = Math.hypot(dx, dy);
    if (len > maxR) { dx = (dx / len) * maxR; dy = (dy / len) * maxR; }
    if (joyKnobRef.current) joyKnobRef.current.style.transform = `translate(${dx}px, ${dy}px)`;
    const nx = dx / maxR;
    const ny = -dy / maxR;
    gameRef.current?.setTouchMove(nx, ny);
  };
  const onJoyDown = (e) => {
    if (joyIdRef.current !== null) return;
    joyIdRef.current = e.pointerId;
    const rect = e.currentTarget.getBoundingClientRect();
    joyCenterRef.current = { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
    try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* ignore */ }
    updateJoy(e);
  };
  const onJoyMove = (e) => {
    if (e.pointerId !== joyIdRef.current) return;
    updateJoy(e);
  };
  const onJoyUp = (e) => {
    if (e.pointerId !== joyIdRef.current) return;
    joyIdRef.current = null;
    if (joyKnobRef.current) joyKnobRef.current.style.transform = 'translate(0px, 0px)';
    gameRef.current?.setTouchMove(0, 0);
  };

  const onFireDown = (e) => {
    e.preventDefault();
    try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* ignore */ }
    gameRef.current?.setTouchFiring(true);
  };
  const onFireUp = () => {
    gameRef.current?.setTouchFiring(false);
  };
  const onAdsToggle = () => {
    const next = !adsRef.current;
    adsRef.current = next;
    setAdsOn(next);
    gameRef.current?.setTouchAds(next);
  };
  const onCrouchToggle = () => {
    const game = gameRef.current;
    if (!game) return;
    const next = game.toggleTouchCrouch();
    setCrouchOn(!!next);
  };
  const onSwap = () => {
    gameRef.current?.cycleWeapon(1);
  };

  const bestAtMenu = best;
  const rank = rankInfo(career.xp || 0);
  const showMenu = phase === 'menu' && !glError;
  const showPause = phase === 'paused';
  const showOver = phase === 'gameover';
  const playing = phase === 'playing';
  const showArmory = playing && !!shop;
  const fmtKey = (action) => keyLabel(keys[action]);

  return (
    <div ref={rootRef} className={`strike-ops so-phase-${phase} ${isTouch ? 'so-touch-device' : ''}`}>
      <canvas ref={canvasRef} className="so-canvas" />
      {hint && phase !== 'paused' && <div className="so-hint">{hint}</div>}

      {/* ================= LIVE HUD ================= */}
      {playing && (
        <>
          {hud.scope && (
            <div className="so-scope">
              <i className="so-scope-h" />
              <i className="so-scope-v" />
              <span className="so-scope-ring" />
            </div>
          )}
          {damageId > 0 && <div key={damageId} className="so-damage" />}
          {hud.health <= 30 && <div className="so-lowhealth" />}

          <div className={`so-crosshair ${hud.ads ? 'ads' : ''} ${hud.reloading || hud.scope ? 'hidden' : ''}`}>
            <span className="so-ch so-ch-t" />
            <span className="so-ch so-ch-b" />
            <span className="so-ch so-ch-l" />
            <span className="so-ch so-ch-r" />
            <span className="so-ch-dot" />
          </div>
          {hit && (
            <div className="so-hit-layer">
              <div
                key={hit.id}
                className={`so-hitmarker ${hit.headshot ? 'head' : ''} ${hit.kill ? 'kill' : ''}`}
              >
                <i /><i /><i /><i />
              </div>
            </div>
          )}

          <div className="so-hud-tl">
            <div className="so-wave-box">
              <span className="so-label">LEVEL</span>
              <span className="so-wave-num">{hud.wave}</span>
            </div>
            <div className="so-meta">
              <div className="so-meta-row">
                <Target size={14} />
                <span>Objective</span>
                <b>{hud.killsDone}/{hud.targetKills || '—'}</b>
              </div>
              <div className={`so-meta-row ${hud.timeLeft <= 10 && hud.timeLeft > 0 ? 'so-meta-urgent' : ''}`}>
                <Timer size={14} />
                <span>Time</span>
                <b>{hud.timeLeft}s</b>
              </div>
              <div className="so-meta-row so-meta-cash">
                <DollarSign size={14} />
                <span>Budget</span>
                <b>{Number(hud.money || 0)}</b>
              </div>
              <div className="so-meta-row">
                <Trophy size={14} />
                <span>Score</span>
                <b>{Number(hud.score || 0).toLocaleString()}</b>
              </div>
            </div>
          </div>

          <div className="so-hud-bl">
            <div className={`so-health ${hud.health <= 30 ? 'low' : ''}`}>
              <Heart size={20} />
              <div className="so-health-info">
                <div className="so-health-num">{hud.health}</div>
                <div className="so-health-bar">
                  <span style={{ width: `${Math.max(0, Math.min(100, hud.health))}%` }} />
                </div>
              </div>
            </div>
          </div>

          <div className="so-hud-br">
            <div className="so-weapon-name">{hud.weapon}</div>
            <div className="so-ammo">
              <span className={`so-ammo-mag ${hud.ammo <= 6 ? 'low' : ''}`}>{hud.ammo}</span>
              <span className="so-ammo-res">/ {hud.reserve}</span>
            </div>
            {hud.reloading && <div className="so-reloading">RELOADING…</div>}
            {!hud.reloading && hud.ammo === 0 && (
              <div className="so-reloading low">
                {isTouch ? 'EMPTY — TAP RLD' : `EMPTY — PRESS ${fmtKey('reload')}`}
              </div>
            )}
            <div className="so-nade-row">
              <span className={`so-nade-chip ${hud.frag === 0 ? 'empty' : ''}`} title="Frag grenades">
                <Bomb size={12} /> {hud.frag}
              </span>
              <span className={`so-nade-chip smoke ${hud.smoke === 0 ? 'empty' : ''}`} title="Smoke grenades">
                <Wind size={12} /> {hud.smoke}
              </span>
            </div>
          </div>

          {feed.length > 0 && (
            <div className="so-killfeed">
              {feed.map((k) => (
                <div key={k.id} className={`so-feed-item ${k.headshot ? 'head' : ''}`}>
                  {k.cause === 'frag' ? <Bomb size={12} /> : <Crosshair size={12} />}
                  <span>YOU</span>
                  <em>▸</em>
                  <span>{k.name}</span>
                  {k.headshot && <strong>HEADSHOT</strong>}
                  {k.cause === 'frag' && <strong className="frag">FRAG</strong>}
                  <b>+{k.points}</b>
                  {k.money > 0 && <i className="so-feed-cash">+${k.money}</i>}
                </div>
              ))}
            </div>
          )}

          {banner && (
            <div key={banner.id} className={`so-banner ${banner.tone || 'danger'}`}>
              <div className="so-banner-title">{banner.title}</div>
              <div className="so-banner-sub">{banner.sub}</div>
            </div>
          )}

          {!isTouch && !showArmory && (
            <div className="so-esc-hint">
              ESC — pause • {fmtKey('frag')} frag • {fmtKey('smoke')} smoke • {fmtKey('swap')} swap
            </div>
          )}

          {/* ---------- Touch controls ---------- */}
          {isTouch && !showArmory && (
            <div className="so-touch">
              <div
                className="so-look-zone"
                onPointerDown={onLookDown}
                onPointerMove={onLookMove}
                onPointerUp={onLookUp}
                onPointerCancel={onLookUp}
              />
              <div
                className="so-joystick"
                onPointerDown={onJoyDown}
                onPointerMove={onJoyMove}
                onPointerUp={onJoyUp}
                onPointerCancel={onJoyUp}
              >
                <div className="so-joy-knob" ref={joyKnobRef} />
              </div>

              <div className="so-touch-actions">
                <button
                  className={`so-tbtn small so-tb-crouch ${crouchOn ? 'active' : ''}`}
                  onPointerDown={(e) => { e.preventDefault(); onCrouchToggle(); }}
                >
                  CRCH
                </button>
                <button
                  className="so-tbtn small so-tb-jump"
                  onPointerDown={(e) => { e.preventDefault(); gameRef.current?.touchJump(); }}
                >
                  JUMP
                </button>
                <button
                  className="so-tbtn small so-tb-reload"
                  onPointerDown={(e) => { e.preventDefault(); gameRef.current?.startReload(); }}
                >
                  RLD
                </button>
                <button
                  className="so-tbtn small so-tb-swap"
                  onPointerDown={(e) => { e.preventDefault(); onSwap(); }}
                >
                  SWAP
                </button>
                <button
                  className={`so-tbtn small so-tb-ads ${adsOn ? 'active' : ''}`}
                  onPointerDown={(e) => { e.preventDefault(); onAdsToggle(); }}
                >
                  ADS
                </button>
                <button
                  className={`so-tbtn small so-tb-frag ${hud.frag === 0 ? 'empty' : ''}`}
                  onPointerDown={(e) => { e.preventDefault(); gameRef.current?.throwGrenade('frag'); }}
                >
                  FRG·{hud.frag}
                </button>
                <button
                  className={`so-tbtn small so-tb-smoke ${hud.smoke === 0 ? 'empty' : ''}`}
                  onPointerDown={(e) => { e.preventDefault(); gameRef.current?.throwGrenade('smoke'); }}
                >
                  SMK·{hud.smoke}
                </button>
                <button
                  className="so-tbtn fire so-tb-fire"
                  onPointerDown={onFireDown}
                  onPointerUp={onFireUp}
                  onPointerCancel={onFireUp}
                >
                  FIRE
                </button>
              </div>

              <button className="so-touch-pause" onPointerDown={(e) => { e.preventDefault(); handlePause(); }}>
                <Pause size={18} />
              </button>
            </div>
          )}
        </>
      )}

      {/* ================= ARMORY ================= */}
      {showArmory && (
        <div className="so-overlay so-dim so-armory-overlay">
          <div className="so-armory">
            <div className="so-armory-head">
              <div className="so-armory-title-wrap">
                <div className="so-panel-icon"><ShoppingCart size={22} /></div>
                <div>
                  <h2 className="so-armory-title">ARMORY</h2>
                  <p className="so-armory-sub">Level {shop.wave} cleared — gear up before the next assault</p>
                </div>
              </div>
              <div className="so-budget">
                <span>BUDGET</span>
                <b><DollarSign size={18} />{shop.money}</b>
              </div>
            </div>

            <div className="so-armory-body">
              <div className="so-sec-label">WEAPONS</div>
              <div className="so-weapon-grid">
                {shop.weapons.map((w) => {
                  const canBuy = shop.money >= w.price;
                  const btnClass = w.equipped ? 'ghost' : (!w.owned && !canBuy) ? 'locked' : w.owned ? '' : 'buy';
                  return (
                    <div key={w.id} className={`so-shop-weapon ${w.owned ? 'owned' : ''} ${w.equipped ? 'equipped' : ''}`}>
                      <div className="so-sw-top">
                        <b>{w.name}</b>
                        {w.equipped && <span className="so-eq-badge">EQUIPPED</span>}
                      </div>
                      <div className="so-sw-cls">{w.cls}</div>
                      <p className="so-sw-blurb">{w.blurb}</p>
                      <div className="so-sw-stats">
                        <span>DMG <b>{w.dmg}{w.pellets > 1 ? `×${w.pellets}` : ''}</b></span>
                        <span>HEAD <b>{w.head}</b></span>
                        <span>MAG <b>{w.mag}</b></span>
                        <span>RPM <b>{w.rpm}</b></span>
                      </div>
                      <button
                        className={`so-btn sm ${btnClass}`}
                        disabled={w.equipped}
                        onClick={() => handleBuy(w.id)}
                      >
                        {w.equipped ? 'Equipped' : w.owned ? 'Equip' : (<><DollarSign size={13} />{w.price}</>)}
                      </button>
                    </div>
                  );
                })}
              </div>

              <div className="so-sec-label">SUPPLIES</div>
              <div className="so-supply-grid">
                <button
                  className={`so-supply ${shop.nades.frag >= shop.maxNades ? 'maxed' : ''}`}
                  onClick={() => handleBuy('frag')}
                >
                  <Bomb size={18} />
                  <div className="so-supply-info">
                    <b>Frag Grenade</b>
                    <span>Carried {shop.nades.frag}/{shop.maxNades} • Lethal blast</span>
                  </div>
                  <em>${shop.prices.frag}</em>
                </button>
                <button
                  className={`so-supply smoke ${shop.nades.smoke >= shop.maxNades ? 'maxed' : ''}`}
                  onClick={() => handleBuy('smoke')}
                >
                  <Wind size={18} />
                  <div className="so-supply-info">
                    <b>Smoke Grenade</b>
                    <span>Carried {shop.nades.smoke}/{shop.maxNades} • Blocks bot sight</span>
                  </div>
                  <em>${shop.prices.smoke}</em>
                </button>
                <button
                  className={`so-supply ${shop.ammoFull ? 'maxed' : ''}`}
                  onClick={() => handleBuy('ammo')}
                >
                  <Crosshair size={18} />
                  <div className="so-supply-info">
                    <b>Ammo Crate</b>
                    <span>Refill mags &amp; reserves for every owned gun</span>
                  </div>
                  <em>${shop.prices.ammo}</em>
                </button>
                <button
                  className={`so-supply ${shop.healthFull ? 'maxed' : ''}`}
                  onClick={() => handleBuy('medkit')}
                >
                  <Heart size={18} />
                  <div className="so-supply-info">
                    <b>Medkit</b>
                    <span>Restore 50 health • You have {shop.health}/{shop.maxHealth}</span>
                  </div>
                  <em>${shop.prices.medkit}</em>
                </button>
              </div>
            </div>

            <div className="so-armory-foot">
              <div className="so-armory-hint">
                <DollarSign size={12} /> {KILL_MONEY} per kill • +{HEADSHOT_BONUS} headshot bonus • wave clear bonus
              </div>
              <button className="so-btn primary" onClick={handleNextWave}>
                <Play size={18} /> DEPLOY LEVEL {shop.wave + 1}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ================= KEYBINDS MODAL ================= */}
      {keyModal && (
        <div className="so-overlay so-dim so-modal-overlay">
          <div className="so-panel so-key-panel">
            <div className="so-armory-head">
              <div className="so-armory-title-wrap">
                <div className="so-panel-icon"><Keyboard size={22} /></div>
                <div className="so-key-head-text">
                  <h2 className="so-panel-title so-left">CONTROLS</h2>
                  <p className="so-armory-sub">Click a binding, then press a key. Esc cancels • Backspace clears • Conflicts swap keys.</p>
                </div>
              </div>
              <button className="so-x-btn" onClick={closeKeybinds} aria-label="Close keybinds">
                <X size={18} />
              </button>
            </div>
            <div className="so-key-grid">
              {KEY_GROUPS.map((group) => (
                <div className="so-key-group" key={group.title}>
                  <h3>{group.title}</h3>
                  {group.actions.map((a) => (
                    <button
                      key={a.id}
                      className={`so-key-row ${listening === a.id ? 'listening' : ''} ${!keys[a.id] ? 'unbound' : ''}`}
                      onClick={() => setListening(a.id)}
                    >
                      <span>{a.label}</span>
                      <kbd>{listening === a.id ? 'Press a key…' : keyLabel(keys[a.id])}</kbd>
                    </button>
                  ))}
                </div>
              ))}
            </div>
            <div className="so-key-foot">
              <button className="so-btn" onClick={resetKeys}>
                <RotateCcw size={15} /> Reset Defaults
              </button>
              <button className="so-btn primary sm-primary" onClick={closeKeybinds}>
                Done
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ================= WEBGL UNAVAILABLE ================= */}
      {glError && (
        <div className="so-overlay so-dim">
          <div className="so-panel">
            <div className="so-panel-icon danger"><Skull size={28} /></div>
            <h2 className="so-panel-title">3D NOT AVAILABLE</h2>
            <p className="so-over-sub">
              Your browser could not start WebGL, which this 3D game needs.
              Try enabling hardware acceleration in your browser settings, updating your browser, or opening the game on another device.
            </p>
          </div>
        </div>
      )}

      {/* ================= MENU ================= */}
      {showMenu && (
        <div className="so-overlay so-menu">
          <div className="so-menu-card so-menu-wide">
            <div className="so-tag">3D SINGLE-PLAYER SHOOTER</div>
            <h1 className="so-title">STRIKE <span>ZONE</span></h1>
            <p className="so-desc">
              Clear timed levels across five battlegrounds. Hit the kill target before the clock runs out, earn ${KILL_MONEY} a kill, then rearm in the Armory.
              {isTouch ? ' Move, aim, fire and throw with touch controls.' : ' Tight recoil, headshots, frags, smoke and a real gun in your hands.'}
            </p>

            <div className="so-career">
              <div className="so-rank">
                <div className="so-rank-badge"><Shield size={16} /></div>
                <div className="so-rank-info">
                  <div className="so-rank-line">
                    <b>{rank.name}</b>
                    <span>LVL {rank.level}</span>
                    <em><Star size={11} /> {rank.xp} XP</em>
                  </div>
                  <div className="so-rank-bar"><span style={{ width: `${Math.round(rank.progress * 100)}%` }} /></div>
                  <div className="so-rank-next">
                    {rank.isMax ? 'Max rank reached' : `${rank.nextXp - rank.xp} XP to ${rank.nextName}`}
                  </div>
                </div>
              </div>
              <div className="so-career-stats">
                <div className="so-best-chip">
                  <Trophy size={14} />
                  <span>Best</span>
                  <b>{bestAtMenu.score.toLocaleString()}</b>
                </div>
                <div className="so-best-chip">
                  <Skull size={14} />
                  <span>Wave</span>
                  <b>{bestAtMenu.wave}</b>
                </div>
                <div className="so-best-chip">
                  <Crosshair size={14} />
                  <span>Kills</span>
                  <b>{(career.kills || 0).toLocaleString()}</b>
                </div>
                <div className="so-best-chip">
                  <DollarSign size={14} />
                  <span>Earned</span>
                  <b>${(career.earned || 0).toLocaleString()}</b>
                </div>
              </div>
            </div>

            <div className="so-sec-label"><MapIcon size={12} /> SELECT MAP</div>
            <div className="so-map-grid">
              {MAPS.map((m) => (
                <button
                  key={m.id}
                  className={`so-map-card ${mapId === m.id ? 'active' : ''}`}
                  onClick={() => handleMap(m.id)}
                  title={m.desc}
                >
                  <span
                    className="so-map-swatch"
                    style={{ background: `linear-gradient(135deg, ${m.swatch[0]} 0%, ${m.swatch[1]} 55%, ${m.swatch[2]} 100%)` }}
                  />
                  <span className="so-map-name">{m.name}</span>
                  <span className="so-map-tag">{m.tag}</span>
                </button>
              ))}
            </div>

            <div className="so-loadout-row">
              <div className="so-loadout-main">
                <span className="so-sec-label">STARTING WEAPON</span>
                <div className="so-chip-row">
                  {DEFAULT_OWNED.map((id) => {
                    const w = WEAPONS[id];
                    return (
                      <button
                        key={id}
                        className={`so-pick-chip ${startWeapon === id ? 'active' : ''}`}
                        onClick={() => handleStartWeapon(id)}
                      >
                        <b>{w.name}</b>
                        <span>{w.cls}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
              <button className="so-btn so-key-open" onClick={openKeybinds}>
                <Keyboard size={16} /> Keybinds
              </button>
            </div>

            <div className="so-menu-note">
              <ShoppingCart size={12} /> Each level is timed — hit the kill target before time runs out. Spend your budget in the Armory between levels to unlock M-870, M-249 SAW and AWM, plus frags &amp; smokes.
            </div>

            <div className="so-controls-grid">
              {isTouch ? (
                <>
                  <div><kbd>Left stick</kbd><span>Move</span></div>
                  <div><kbd>Right drag</kbd><span>Aim</span></div>
                  <div><kbd>FIRE / ADS</kbd><span>Shoot / aim</span></div>
                  <div><kbd>FRG / SMK</kbd><span>Throw grenades</span></div>
                  <div><kbd>RLD / SWAP</kbd><span>Reload / cycle guns</span></div>
                  <div><kbd>JUMP / CRCH</kbd><span>Jump / crouch</span></div>
                </>
              ) : (
                <>
                  <div><kbd>{fmtKey('forward')}{fmtKey('left')}{fmtKey('back')}{fmtKey('right')}</kbd><span>Move</span></div>
                  <div><kbd>Mouse</kbd><span>Aim</span></div>
                  <div><kbd>Left click</kbd><span>Fire</span></div>
                  <div><kbd>Right click</kbd><span>Aim down sights</span></div>
                  <div><kbd>{fmtKey('reload')}</kbd><span>Reload</span></div>
                  <div><kbd>{fmtKey('weapon1')}–{fmtKey('weapon6')} / {fmtKey('swap')}</kbd><span>Switch weapon</span></div>
                  <div><kbd>{fmtKey('frag')} / {fmtKey('smoke')}</kbd><span>Frag / smoke grenade</span></div>
                  <div><kbd>{fmtKey('sprint')}</kbd><span>Sprint</span></div>
                  <div><kbd>{fmtKey('jump')} / {fmtKey('crouch')}</kbd><span>Jump / crouch</span></div>
                  <div><kbd>{fmtKey('ads')}</kbd><span>ADS (keyboard)</span></div>
                </>
              )}
            </div>

            <button className="so-btn primary" onClick={handleStart}>
              <Play size={20} />
              DEPLOY
            </button>
            <div className="so-menu-foot">
              {isTouch ? 'Tap DEPLOY to start • Fullscreen recommended' : 'Click DEPLOY to capture mouse • ESC releases it'}
            </div>
          </div>
        </div>
      )}

      {/* ================= PAUSED ================= */}
      {showPause && (
        <div className="so-overlay so-dim">
          <div className="so-panel">
            <div className="so-panel-icon"><Pause size={26} /></div>
            <h2 className="so-panel-title">PAUSED</h2>
            {hint && <div className="so-panel-hint">{hint}</div>}
            <div className="so-panel-actions">
              <button className="so-btn primary" onClick={handleResume}>
                <Play size={18} /> RESUME
              </button>
              <div className="so-btn-row">
                <button className="so-btn" onClick={handleRestart}>
                  <RotateCcw size={16} /> Restart
                </button>
                <button className="so-btn" onClick={handleMenu}>
                  <Home size={16} /> Main Menu
                </button>
              </div>
              <div className="so-btn-row">
                <button className="so-btn icon" onClick={handleMute} title="Sound">
                  {muted ? <VolumeX size={16} /> : <Volume2 size={16} />}
                  {muted ? 'Muted' : 'Sound On'}
                </button>
                <button className="so-btn icon" onClick={toggleFullscreen} title="Fullscreen">
                  {fullscreen ? <Minimize size={16} /> : <Maximize size={16} />}
                  {fullscreen ? 'Exit Full' : 'Fullscreen'}
                </button>
              </div>
            </div>
            {!isTouch && (
              <div className="so-panel-note">Mouse look resumes when your pointer is captured.</div>
            )}
          </div>
        </div>
      )}

      {/* ================= GAME OVER ================= */}
      {showOver && gameStats && (
        <div className="so-overlay so-dim so-over">
          <div className="so-panel so-over-panel">
            <div className="so-panel-icon danger"><Skull size={28} /></div>
            <h2 className="so-panel-title">{gameStats.failReason === 'Time ran out' ? 'TIME UP' : 'ELIMINATED'}</h2>
            <p className="so-over-sub">
              {gameStats.failReason === 'Time ran out'
                ? `You ran out of time on level ${gameStats.wave} in ${gameStats.mapName || 'the arena'}.`
                : `You held ${gameStats.mapName || 'the arena'} until level ${gameStats.wave}.`}
              {gameStats.isNewBest ? ' New personal best!' : ''}
            </p>

            <div className="so-stats-grid">
              <div className="so-stat">
                <span>Score</span>
                <b>{gameStats.score.toLocaleString()}</b>
              </div>
              <div className="so-stat">
                <span>Level</span>
                <b>{gameStats.wave}</b>
              </div>
              <div className="so-stat">
                <span>Kills</span>
                <b>{gameStats.kills}</b>
              </div>
              <div className="so-stat">
                <span>Headshots</span>
                <b>{gameStats.headshots}</b>
              </div>
              <div className="so-stat">
                <span>Accuracy</span>
                <b>{gameStats.accuracy}%</b>
              </div>
              <div className="so-stat">
                <span><Timer size={12} /> Time</span>
                <b>{fmtTime(gameStats.time)}</b>
              </div>
            </div>

            <div className="so-reward-line">
              <span><DollarSign size={13} /> Earned <b>${(gameStats.earned || 0).toLocaleString()}</b></span>
              {gameStats.career && (
                <span><Star size={13} /> +{gameStats.career.xpGained} XP → <b>{gameStats.career.rank.name}</b></span>
              )}
            </div>

            <div className="so-best-line">
              <Trophy size={14} /> Best: <b>{Number(best.score || 0).toLocaleString()}</b> pts
              <span>•</span> Wave <b>{best.wave || 0}</b>
              {gameStats.isNewBest && <em>NEW BEST</em>}
            </div>

            <div className="so-panel-actions">
              <button className="so-btn primary" onClick={handleRestart}>
                <RotateCcw size={18} /> PLAY AGAIN
              </button>
              <div className="so-btn-row">
                <button className="so-btn" onClick={handleMenu}>
                  <Home size={16} /> Main Menu
                </button>
                <button className="so-btn icon" onClick={handleMute}>
                  {muted ? <VolumeX size={16} /> : <Volume2 size={16} />}
                  {muted ? 'Muted' : 'Sound On'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
