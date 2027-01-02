import { useState, useEffect, lazy, Suspense } from 'react';
import { HashRouter as Router, Routes, Route, useLocation, Link } from 'react-router-dom';
import { Flame, Menu, X, FileText, Wrench, Gamepad2, Briefcase, HelpCircle, Map, GraduationCap, Newspaper, LandPlot, BookOpen, Droplets, Music as MusicIcon, AudioWaveform } from 'lucide-react';
import './App.css';
import ChatBot from './components/ChatBot/ChatBot';
import './components/ChatBot/ChatBot.css';


const Dashboard = lazy(() => import('./pages/Dashboard/Dashboard'));
const Editor = lazy(() => import('./pages/Editor/Editor'));
const Games = lazy(() => import('./pages/Games/Games'));
const MusicPage = lazy(() => import('./pages/Music/Music'));
const Kids = lazy(() => import('./pages/Kids/Kids'));
const KidsActivityPage = lazy(() => import('./pages/Kids/kids/KidsActivityPage'));
const Services = lazy(() => import('./pages/Services/Services'));
const ServicePage = lazy(() => import('./pages/Services/ServicePage'));
const HelpPage = lazy(() => import('./pages/HelpPage/HelpPage'));
const CareerGuide = lazy(() => import('./pages/CareerGuide/CareerGuide'));
const NewsFeed = lazy(() => import('./pages/NewsFeed/NewsFeed'));
const TourGuide = lazy(() => import('./pages/TourGuide/TourGuide'));
const LandSurvey = lazy(() => import('./pages/LandSurvey/LandSurvey'));
const GroundWater = lazy(() => import('./pages/GroundWater/GroundWater'));
const SoundEffects = lazy(() => import('./pages/SoundEffects/SoundEffects'));
const FormulaHub = lazy(() => import('./pages/FormulaHub/FormulaHub'));
const PeriodicTable = lazy(() => import('./pages/PeriodicTable/PeriodicTable'));
const StudentsHub = lazy(() => import('./pages/StudentsHub/StudentsHub'));
const GraphPlotter = lazy(() => import('./pages/GraphPlotter/GraphPlotter'));
const LogicGateSimulator = lazy(() => import('./pages/LogicGateSimulator/LogicGateSimulator'));
const SFDBMDGenerator = lazy(() => import('./pages/SFDBMDGenerator/SFDBMDGenerator'));
const ECEHub = lazy(() => import('./pages/ECEHub/ECEHub'));
const ResistorColorCode = lazy(() => import('./pages/ResistorColorCode/ResistorColorCode'));
const Timer555 = lazy(() => import('./pages/Timer555/Timer555'));
const SignalPlotter = lazy(() => import('./pages/SignalPlotter/SignalPlotter'));
const OpAmpDesigner = lazy(() => import('./pages/OpAmpDesigner/OpAmpDesigner'));
const FilterDesignTool = lazy(() => import('./pages/FilterDesignTool/FilterDesignTool'));
const CodePlayground = lazy(() => import('./pages/CodePlayground/CodePlayground'));

const GAME_IDS = ['strike-ops','snake-game','game-2048','sudoku','minesweeper','hangman','word-search','simon-says','whack-a-mole','memory-pop','tic-tac-toe','block-blast','memory-cards','spin-wheel','dice-roller','coin-toss','truth-or-dare'];

function Loading() {
  return (
    <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', height: '60vh' }}>
      <div className="loading-ring">
        <Flame size={48} className="spin-fix" style={{ color: '#f97316', filter: 'drop-shadow(0 0 20px rgba(249, 115, 22, 0.4))' }} />
      </div>
    </div>
  );
}

function Navbar() {
  const location = useLocation();
  const [menuOpen, setMenuOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const toolId = location.pathname.replace('/service/', '');
  const isGameService = location.pathname.startsWith('/service/') && GAME_IDS.includes(toolId);

  const closeMenu = () => { setMenuOpen(false); setMoreOpen(false); };

  useEffect(() => {
    document.body.style.overflow = menuOpen ? 'hidden' : '';
    return () => { document.body.style.overflow = ''; };
  }, [menuOpen]);

  useEffect(() => {
    closeMenu();
  }, [location.pathname]);

  useEffect(() => {
    if (!moreOpen) return undefined;
    const onDocClick = (e) => {
      if (!e.target.closest('.nav-more')) setMoreOpen(false);
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, [moreOpen]);

  const isActive = (to) => {
    if (to === '/services') return location.pathname === '/services' || (location.pathname.startsWith('/service/') && !isGameService);
    if (to === '/games') return location.pathname === '/games' || isGameService;
    return location.pathname === to;
  };

  const navItems = [
    { to: '/editor', label: 'Resume Builder', icon: FileText },
    { to: '/services', label: 'Tools', icon: Wrench },
    { to: '/sound-effects', label: 'Video Studio', icon: AudioWaveform },
    { to: '/games', label: 'Games', icon: Gamepad2 },
    { to: '/career-guide', label: 'Career Guide', icon: Briefcase },
    { to: '/students-hub', label: 'Students Hub', icon: BookOpen },
    { to: '/kids', label: 'Kids Hub', icon: GraduationCap },
    { to: '/music', label: 'Music', icon: MusicIcon },
    { to: '/land-survey', label: 'Land Survey', icon: LandPlot },
    { to: '/ground-water', label: 'Ground Water', icon: Droplets },
    { to: '/tour-guide', label: 'Tour Guide', icon: Map },
    { to: '/news', label: 'News Feed', icon: Newspaper },
    { to: '/help', label: 'I Need Help', icon: HelpCircle },
  ];

  const primaryOrder = ['/editor', '/sound-effects', '/music', '/land-survey', '/ground-water', '/games', '/students-hub', '/kids'];
  const primaryIds = new Set(primaryOrder);
  const primaryItems = primaryOrder.map(id => navItems.find(item => item.to === id)).filter(Boolean);
  const moreItems = navItems.filter(item => !primaryIds.has(item.to));
  const moreActive = moreItems.some(item => isActive(item.to));

  const renderLink = (item, className = 'nav-link', onClick = closeMenu) => {
    const Icon = item.icon;
    return (
      <Link key={item.to} to={item.to} className={`${className} ${isActive(item.to) ? 'active' : ''}`} onClick={onClick}>
        <Icon size={16} />
        {item.label}
      </Link>
    );
  };

  return (
    <>
      <nav className="navbar">
        <div className="navbar-left">
          <Link to="/" className="navbar-logo" onClick={closeMenu}>
            <Flame className="navbar-logo-icon" size={22} />
            FreeForge
          </Link>
          <div className="navbar-links">
            {primaryItems.map(item => renderLink(item))}
            <div className={`nav-more ${moreOpen ? 'open' : ''}`}>
              <button
                type="button"
                className={`nav-link nav-more-btn ${moreActive ? 'active' : ''}`}
                onClick={(e) => { e.stopPropagation(); setMoreOpen(v => !v); }}
                aria-expanded={moreOpen}
                aria-haspopup="menu"
              >
                <Menu size={16} />
                More
                <svg className={`dropdown-arrow ${moreOpen ? 'open' : ''}`} width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="m6 9 6 6 6-6"/></svg>
              </button>
              {moreOpen && (
                <div className="nav-more-menu" role="menu">
                  {moreItems.map(item => renderLink(item, 'nav-more-item', closeMenu))}
                </div>
              )}
            </div>
          </div>
        </div>
        <button className="hamburger-btn" onClick={() => setMenuOpen(!menuOpen)}>
          {menuOpen ? <X size={22} /> : <Menu size={22} />}
        </button>
      </nav>
      {menuOpen && (
        <>
          <div className="mobile-menu-overlay" onClick={closeMenu}></div>
          <div className="mobile-menu">
            <div className="mobile-menu-header">
              <Flame className="navbar-logo-icon" size={20} />
              <span style={{ fontWeight: 700, fontSize: 16 }}>FreeForge</span>
            </div>
            {navItems.map(item => renderLink(item, 'nav-link', closeMenu))}
          </div>
        </>
      )}
    </>
  );
}

function App() {
  return (
    <Router>
      <div className="app">
        <Navbar />
        <main className="main-content full-content">
          <Suspense fallback={<Loading />}>
            <Routes>
              <Route path="/" element={<Dashboard />} />
              <Route path="/editor" element={<Editor />} />
              <Route path="/formula-hub" element={<FormulaHub />} />
              <Route path="/periodic-table" element={<PeriodicTable />} />
              <Route path="/students-hub" element={<StudentsHub />} />
              <Route path="/graph-plotter" element={<GraphPlotter />} />
              <Route path="/logic-gate-simulator" element={<LogicGateSimulator />} />
              <Route path="/sfd-bmd-generator" element={<SFDBMDGenerator />} />
              <Route path="/ece-hub" element={<ECEHub />} />
              <Route path="/resistor-color-code" element={<ResistorColorCode />} />
              <Route path="/timer-555" element={<Timer555 />} />
              <Route path="/signal-plotter" element={<SignalPlotter />} />
              <Route path="/op-amp-designer" element={<OpAmpDesigner />} />
              <Route path="/filter-design-tool" element={<FilterDesignTool />} />
              <Route path="/code-playground" element={<CodePlayground />} />
              <Route path="/games" element={<Games />} />
              <Route path="/music" element={<MusicPage />} />
              <Route path="/games/:toolId" element={<ServicePage />} />
              <Route path="/services" element={<Services />} />
              <Route path="/kids" element={<Kids />} />
              <Route path="/help" element={<HelpPage />} />
              <Route path="/career-guide" element={<CareerGuide />} />
              <Route path="/news" element={<NewsFeed />} />
              <Route path="/land-survey" element={<LandSurvey />} />
              <Route path="/ground-water" element={<GroundWater />} />
              <Route path="/sound-effects" element={<SoundEffects />} />
              <Route path="/tour-guide" element={<TourGuide />} />
              <Route path="/kids/activity/:activityId" element={<KidsActivityPage />} />
              <Route path="/service/:toolId" element={<ServicePage />} />
            </Routes>
          </Suspense>
        </main>
        <ChatBot />
      </div>
    </Router>
  );
}

export default App;
