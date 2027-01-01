import { useNavigate } from 'react-router-dom';
import {
  Shield, Lock, ArrowRight, Check, Flame, FileText,
  Wifi, LandPlot, GraduationCap, BookOpen, Music, AudioWaveform, Droplets
} from 'lucide-react';
import './Dashboard.css';

function Dashboard() {
  const navigate = useNavigate();

  const featuredStudios = [
    {
      icon: AudioWaveform,
      label: 'Video Studio',
      path: '/sound-effects',
      desc: 'Edit video and audio in your browser. Trim, split, cut, add music/SFX, record voice, apply voice effects, and export — no uploads.',
      points: ['Video + audio editing modes', 'Trim / split / range cut', 'Voice FX & SFX library'],
    },
    {
      icon: Music,
      label: 'Music Room',
      path: '/music',
      desc: 'Play and create music with interactive instruments and a fun, hands-on music experience right in the browser.',
      points: ['Interactive instruments', 'Play & experiment', 'No install needed'],
    },
    {
      icon: LandPlot,
      label: 'Land Survey',
      path: '/land-survey',
      desc: 'Work with land survey tools and location-based utilities for practical field and map-related calculations.',
      points: ['Survey utilities', 'Map/location support', 'Quick field reference'],
    },
    {
      icon: Droplets,
      label: 'Ground Water',
      path: '/ground-water',
      desc: 'Explore ground-water related information and tools to understand levels, resources, and local water context.',
      points: ['Ground water insights', 'Useful local info', 'Simple visual view'],
    },
  ];

  return (
    <div className="dashboard-new">
      <main className="dashboard-main">
        <section className="hero-section">
          <div className="hero-content">
            <Flame className="hero-flame-icon" size={64} />
            <h1 className="hero-title">FreeForge</h1>
            <p className="hero-subtitle">
              Useful everyday tools in one place — edit videos, make music, explore land and water info, and more. No sign-ups, no servers — just your browser.
            </p>
            <div className="hero-actions">
            <button className="cta-button resume" onClick={() => navigate('/editor')}>
                <FileText size={20} />
                Build Resume
                <ArrowRight className="cta-icon" />
              </button>
              <button className="cta-button survey" onClick={() => navigate('/land-survey')}>
                <LandPlot size={20} />
                Land Survey
                <ArrowRight className="cta-icon" />
              </button>
              <button className="cta-button" onClick={() => navigate('/ground-water')} style={{background:'rgba(14,165,233,0.12)',border:'1px solid rgba(14,165,233,0.3)',color:'#7dd3fc'}}>
                <Droplets size={20} />
                Ground Water
                <ArrowRight className="cta-icon" />
              </button>
              <button className="cta-button kids" onClick={() => navigate('/kids')}>
                <GraduationCap size={20} />
                Kids Hub
                <ArrowRight className="cta-icon" />
              </button>
              <button className="cta-button students" onClick={() => navigate('/students-hub')}>
                <BookOpen size={20} />
                Students Hub
                <ArrowRight className="cta-icon" />
              </button>
              <button className="cta-button music" onClick={() => navigate('/music')}>
                <Music size={20} />
                Music Room
                <ArrowRight className="cta-icon" />
              </button>
              <button className="cta-button soundfx" onClick={() => navigate('/sound-effects')}>
                <AudioWaveform size={20} />
                Video Studio
                <ArrowRight className="cta-icon" />
              </button>
            </div>
          </div>
        </section>

        <section className="tools-preview-section featured-studios-section">
          <div className="section-header">
            <div>
              <h2 className="section-title">Explore FreeForge Studios</h2>
              <p className="section-subtitle">Create, learn, and explore with powerful browser-based tools</p>
            </div>
          </div>
          <div className="featured-studios-grid">
            {featuredStudios.map((item) => {
              const Icon = item.icon;
              return (
                <button type="button" className="featured-studio-card" key={item.path} onClick={() => navigate(item.path)}>
                  <div className="featured-studio-top">
                    <div className="tool-icon featured-studio-icon">
                      <Icon size={24} />
                    </div>
                    <span className="featured-studio-arrow"><ArrowRight size={16} /></span>
                  </div>
                  <h3 className="featured-studio-title">{item.label}</h3>
                  <p className="featured-studio-desc">{item.desc}</p>
                  <div className="featured-studio-points">
                    {item.points.map((point) => (
                      <span key={point} className="featured-studio-point"><Check size={12} /> {point}</span>
                    ))}
                  </div>
                </button>
              );
            })}
          </div>
        </section>

        <section className="features-section">
          <h2 className="section-title">Why Choose FreeForge?</h2>
          <p className="section-subtitle">Built with privacy at its core</p>
          <div className="features-grid">
            <div className="feature-card">
              <div className="feature-icon free">
                <Check className="icon" />
              </div>
              <h3 className="feature-title">100% Free</h3>
              <p className="feature-description">
                No hidden fees, no subscriptions. Everything is completely free, forever.
              </p>
            </div>
            <div className="feature-card">
              <div className="feature-icon secure">
                <Lock className="icon" />
              </div>
              <h3 className="feature-title">Secure & Private</h3>
              <p className="feature-description">
                Your data never leaves your browser. No servers, no storage, no tracking.
              </p>
            </div>
            <div className="feature-card">
              <div className="feature-icon private">
                <Shield className="icon" />
              </div>
              <h3 className="feature-title">No Data Collection</h3>
              <p className="feature-description">
                We don't collect, store, or share any of your personal information.
              </p>
            </div>
            <div className="feature-card">
              <div className="feature-icon offline">
                <Wifi className="icon" />
              </div>
              <h3 className="feature-title">Works Offline</h3>
              <p className="feature-description">
                Everything runs locally in your browser. No internet required after loading.
              </p>
            </div>
          </div>
        </section>

        <section className="privacy-section">
          <div className="privacy-card">
            <Shield className="privacy-icon" />
            <h3 className="privacy-title">Your Privacy Matters</h3>
            <p className="privacy-description">
              FreeForge is a completely standalone application. We have no API endpoints,
              no database, and no server-side storage. Your data stays in your browser
              and is never transmitted anywhere. When you close this tab, your data is gone
              unless you export it as JSON.
            </p>
          </div>
        </section>
      </main>

      <footer className="dashboard-footer">
        <p>FreeForge — Free All-in-One Tool Suite</p>
        <p>© {new Date().getFullYear()} FreeForge. All rights reserved. For inquiries, contact us at freeforge3@gmail.com.</p>
      </footer>
    </div>
  );
}

export default Dashboard;
