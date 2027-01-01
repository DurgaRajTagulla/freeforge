import { useEffect, useState } from 'react';
import {
  Play, Square, Plus, Search, X, AudioLines, Music2, Mic, Upload, Trash2,
  Loader2, VolumeX, FolderOpen, Scissors, Sparkles,
} from 'lucide-react';
import { SFX_CATEGORIES, SFX_LIST } from './sfxEngine';
import { SEARCH_EXAMPLES } from './sfxSearch';
import {
  CATEGORY_ICONS, CATEGORY_COLORS, getEffectIcon, CUSTOM_KINDS, rgba, formatTime,
  formatBytes,
} from './sfxHelpers';

const FILTERS = [{ id: 'all', name: 'All', color: '#94a3b8' }, ...SFX_CATEGORIES];
const SCENE_EXAMPLES = SEARCH_EXAMPLES.slice(0, 4);

export function SfxTeaser() {
  return (
    <section className="se-teaser">
      <div className="se-teaser-head">
        <h2><AudioLines size={18} /> Cut, join and mix — all in your browser</h2>
        <p>Edit the video timeline, pick a Shorts or Reels format, then add {SFX_LIST.length.toLocaleString()} built-in real recordings, your own audio and recorded voiceovers.</p>
      </div>
      <div className="se-teaser-features">
        <div className="se-teaser-feature">
          <span className="se-teaser-feature-ic video"><Scissors size={16} /></span>
          <div>
            <b>Edit the video timeline</b>
            <em>Trim, split, reorder and join clips, set a 60s Shorts / Reels limit, and download each cut with its own audio mix.</em>
          </div>
        </div>
        <div className="se-teaser-feature">
          <span className="se-teaser-feature-ic music"><Music2 size={16} /></span>
          <div>
            <b>Upload music &amp; sounds</b>
            <em>Add MP3, WAV, M4A or OGG files and layer them on the timeline.</em>
          </div>
        </div>
        <div className="se-teaser-feature">
          <span className="se-teaser-feature-ic voice"><Mic size={16} /></span>
          <div>
            <b>Voiceover dubbing</b>
            <em>Record dialogue over the playing video with your microphone.</em>
          </div>
        </div>
        <div className="se-teaser-feature">
          <span className="se-teaser-feature-ic mute"><VolumeX size={16} /></span>
          <div>
            <b>Mute or mix original audio</b>
            <em>Silence camera audio or lower it under music, effects and voice.</em>
          </div>
        </div>
      </div>
      <div className="se-teaser-cats-heading">Included sound effects</div>
      <div className="se-teaser-grid">
        {SFX_CATEGORIES.map(cat => {
          const items = SFX_LIST.filter(fx => fx.category === cat.id);
          const preview = items.slice(0, 12);
          return (
            <div
              key={cat.id}
              className="se-teaser-cat"
              style={{ borderColor: rgba(cat.color, 0.25) }}
            >
              <div className="se-teaser-cat-head" style={{ color: cat.color }}>
                <span className="se-teaser-dot" style={{ background: cat.color }} />
                {cat.name}
                <em className="se-teaser-cat-count">{items.length}</em>
              </div>
              <div className="se-teaser-chips">
                {preview.map(fx => (
                  <span key={fx.id} className="se-teaser-chip">{fx.name}</span>
                ))}
                {items.length > preview.length && (
                  <span className="se-teaser-chip more">+{items.length - preview.length} more</span>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}

export default function SfxLibrary({
  tab, onTabChange,
  query, onQueryChange, category, onCategoryChange, effects, searchMeta,
  customAssets, customCount,
  playingSampleId, onAudition, onAdd, onRemoveAsset,
  onUploadClick, onUploadFiles, onStartDub,
  hasVideo, busy, recording, decoding,
}) {
  const [dragAudio, setDragAudio] = useState(false);
  const [visibleCount, setVisibleCount] = useState(80);
  const mine = tab === 'mine';
  const canUseLibrary = hasVideo && !busy;
  const hasQuery = !mine && query.trim().length > 0;
  const activeConcepts = hasQuery ? (searchMeta?.concepts || []) : [];
  const isScene = hasQuery && searchMeta?.mode === 'scene';
  const resultCount = effects.length;

  useEffect(() => {
    setVisibleCount(80);
  }, [query, category, mine]);

  const handleDragOver = (e) => {
    if (!e.dataTransfer) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'copy';
    if (!dragAudio) setDragAudio(true);
  };

  const handleDragLeave = (e) => {
    if (!e.currentTarget.contains(e.relatedTarget)) setDragAudio(false);
  };

  const handleDrop = (e) => {
    e.preventDefault();
    e.stopPropagation();
    setDragAudio(false);
    const files = e.dataTransfer && e.dataTransfer.files;
    if (files && files.length) onUploadFiles(files);
  };

  return (
    <aside
      className={`se-library ${dragAudio ? 'drag' : ''}`}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
    >
      <div className="se-library-head">
        <div>
          <h2>{mine ? 'My Audio' : 'Sound Effects'}</h2>
          <p>
            {mine
              ? 'Upload music & sounds, or record a voiceover dub'
              : 'Tap + to place an effect at the playhead'}
          </p>
        </div>
        <span className="se-library-count">{mine ? customCount : SFX_LIST.length}</span>
      </div>

      <div className="se-lib-tabs" role="tablist" aria-label="Audio library source">
        <button
          type="button"
          role="tab"
          aria-selected={!mine}
          className={`se-lib-tab ${!mine ? 'active' : ''}`}
          onClick={() => onTabChange('sfx')}
        >
          <AudioLines size={13} /> Built-in SFX <em>{SFX_LIST.length}</em>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={mine}
          className={`se-lib-tab ${mine ? 'active' : ''}`}
          onClick={() => onTabChange('mine')}
        >
          <FolderOpen size={13} /> My Audio <em>{customCount}</em>
        </button>
      </div>

      <div className="se-lib-actions">
        <button
          type="button"
          className="se-btn ghost small"
          onClick={onUploadClick}
          disabled={busy || decoding || !hasVideo}
          title="Upload your own music or sound files"
        >
          {decoding ? <Loader2 size={13} className="se-spin" /> : <Upload size={13} />}
          {decoding ? 'Decoding…' : 'Upload audio'}
        </button>
        <button
          type="button"
          className="se-btn ghost small"
          onClick={onStartDub}
          disabled={busy || recording || !hasVideo}
          title="Record a voiceover over your video"
        >
          <Mic size={13} /> Record dub
        </button>
      </div>

      <div className="se-search">
        <Search size={15} />
        <input
          type="search"
          value={query}
          onChange={e => onQueryChange(e.target.value)}
          placeholder={mine ? 'Search your audio…' : 'Describe a scene or sound…'}
          aria-label={mine ? 'Search your audio' : 'Search sound effects by name or scene description'}
        />
        {query && (
          <button type="button" onClick={() => onQueryChange('')} aria-label="Clear search">
            <X size={13} />
          </button>
        )}
      </div>

      {!mine && !query.trim() && (
        <div className="se-scene-hint">
          <div className="se-scene-hint-title">
            <Sparkles size={11} /> Describe a moment, get matching sounds
          </div>
          <div className="se-scene-hint-list">
            {SCENE_EXAMPLES.map(example => (
              <button
                key={example}
                type="button"
                className="se-scene-example"
                onClick={() => onQueryChange(example)}
                title={`Search: ${example}`}
              >
                {example}
              </button>
            ))}
          </div>
        </div>
      )}

      {activeConcepts.length > 0 && (
        <div className={`se-scene-match ${isScene ? 'scene' : ''}`}>
          <div className="se-scene-match-head">
            <span className="se-scene-match-title">
              <Sparkles size={12} /> {isScene ? 'Scene search' : 'Related matches'}
            </span>
            <em>{resultCount} sound{resultCount === 1 ? '' : 's'}</em>
          </div>
          <div className="se-scene-chips">
            {activeConcepts.map(c => (
              <span
                key={c.id}
                className="se-scene-chip"
                style={{
                  borderColor: rgba(c.color, 0.42),
                  background: rgba(c.color, 0.14),
                }}
              >
                <i style={{ background: c.color }} />
                {c.shortLabel}
              </span>
            ))}
          </div>
          {isScene && (
            <p>Matched the actions, setting and mood in your description.</p>
          )}
        </div>
      )}

      {!mine && (
        <div className="se-cats" role="tablist" aria-label="Sound effect categories">
          {FILTERS.map(cat => {
            const Icon = cat.id === 'all' ? AudioLines : (CATEGORY_ICONS[cat.id] || AudioLines);
            const active = category === cat.id;
            return (
              <button
                key={cat.id}
                type="button"
                role="tab"
                aria-selected={active}
                className={`se-cat-chip ${active ? 'active' : ''}`}
                style={active ? { borderColor: cat.color, color: '#f8fafc', background: rgba(cat.color, 0.18) } : undefined}
                onClick={() => onCategoryChange(cat.id)}
              >
                <Icon size={12} />
                {cat.name}
              </button>
            );
          })}
        </div>
      )}

      <div className="se-fx-list">
        {!mine && effects.length === 0 && (
          <div className="se-fx-empty">
            <Search size={22} />
            <b>No sounds found</b>
            <span>
              {hasQuery
                ? 'Try fewer words or a simpler sound — like “rain”, “door” or “dog bark”.'
                : 'Try a different category.'}
            </span>
          </div>
        )}

        {!mine && effects.slice(0, visibleCount).map((fx, index) => {
          const Icon = getEffectIcon(fx);
          const color = CATEGORY_COLORS[fx.category] || '#64748b';
          const isPlayingSample = playingSampleId === fx.id;
          return (
            <div key={fx.id} className="se-fx-row" style={{ animationDelay: `${Math.min(index, 8) * 18}ms` }}>
              <span
                className="se-fx-icon"
                style={{ color, background: rgba(color, 0.14), borderColor: rgba(color, 0.32) }}
              >
                <Icon size={17} />
              </span>
              <div className="se-fx-info">
                <b>{fx.name}</b>
                <em title={fx.desc}>
                  {fx.desc}
                  {isScene && fx.matchReasons?.length > 0 && (
                    <span className="se-fx-reason"> · {fx.matchReasons.slice(0, 2).join(' / ')}</span>
                  )}
                </em>
              </div>
              <span className="se-fx-dur">{formatTime(fx.duration, 1)}</span>
              <button
                type="button"
                className={`se-icon-btn audition ${isPlayingSample ? 'playing' : ''}`}
                onClick={() => onAudition(fx.id)}
                disabled={busy}
                title={isPlayingSample ? 'Stop preview' : 'Preview sound'}
                aria-label={isPlayingSample ? `Stop preview of ${fx.name}` : `Preview ${fx.name}`}
              >
                {isPlayingSample
                  ? <Square size={11} fill="currentColor" />
                  : <Play size={13} fill="currentColor" />}
              </button>
              <button
                type="button"
                className="se-icon-btn add"
                onClick={() => onAdd(fx.id)}
                disabled={!canUseLibrary}
                title={hasVideo ? 'Add at playhead' : 'Upload a video first'}
                aria-label={`Add ${fx.name} to timeline`}
              >
                <Plus size={17} />
              </button>
            </div>
          );
        })}

        {!mine && effects.length > visibleCount && (
          <button
            type="button"
            className="se-fx-more"
            onClick={() => setVisibleCount(n => n + 120)}
          >
            Show more sounds ({effects.length - visibleCount} remaining)
          </button>
        )}

        {mine && customAssets.length === 0 && customCount === 0 && (
          <div className="se-fx-empty">
            <Music2 size={24} />
            <b>Your audio library is empty</b>
            <span>Upload music or sound files, or record a voiceover dub. They land on the timeline at the playhead.</span>
            <div className="se-fx-empty-actions">
              <button type="button" className="se-btn ghost small" onClick={onUploadClick} disabled={busy || decoding || !hasVideo}>
                <Upload size={13} /> Upload audio
              </button>
              <button type="button" className="se-btn ghost small" onClick={onStartDub} disabled={busy || recording || !hasVideo}>
                <Mic size={13} /> Record voiceover
              </button>
            </div>
          </div>
        )}

        {mine && customCount > 0 && customAssets.length === 0 && (
          <div className="se-fx-empty">
            <Search size={22} />
            <b>No audio matches</b>
            <span>Try a different search.</span>
          </div>
        )}

        {mine && customAssets.map((asset, index) => {
          const kind = CUSTOM_KINDS[asset.kind] || CUSTOM_KINDS.audio;
          const Icon = kind.icon;
          const color = kind.color;
          const isPlayingSample = playingSampleId === asset.id;
          return (
            <div key={asset.id} className="se-fx-row" style={{ animationDelay: `${Math.min(index, 8) * 18}ms` }}>
              <span
                className="se-fx-icon"
                style={{ color, background: rgba(color, 0.14), borderColor: rgba(color, 0.32) }}
              >
                <Icon size={17} />
              </span>
              <div className="se-fx-info">
                <b title={asset.name}>{asset.name}</b>
                <em>{kind.label}{asset.size ? ` · ${formatBytes(asset.size)}` : ''}</em>
              </div>
              <span className="se-fx-dur">{formatTime(asset.duration, 1)}</span>
              <button
                type="button"
                className={`se-icon-btn audition ${isPlayingSample ? 'playing' : ''}`}
                onClick={() => onAudition(asset.id)}
                disabled={busy}
                title={isPlayingSample ? 'Stop preview' : 'Preview audio'}
                aria-label={isPlayingSample ? `Stop preview of ${asset.name}` : `Preview ${asset.name}`}
              >
                {isPlayingSample
                  ? <Square size={11} fill="currentColor" />
                  : <Play size={13} fill="currentColor" />}
              </button>
              <button
                type="button"
                className="se-icon-btn add"
                onClick={() => onAdd(asset.id)}
                disabled={!canUseLibrary}
                title={hasVideo ? 'Add at playhead' : 'Upload a video first'}
                aria-label={`Add ${asset.name} to timeline`}
              >
                <Plus size={17} />
              </button>
              <button
                type="button"
                className="se-icon-btn remove"
                onClick={() => onRemoveAsset(asset.id)}
                disabled={busy}
                title="Remove from My Audio"
                aria-label={`Remove ${asset.name} from My Audio`}
              >
                <Trash2 size={13} />
              </button>
            </div>
          );
        })}

        {mine && customCount > 0 && (
          <div className="se-lib-tip">
            <Upload size={11} /> Drop MP3, WAV, M4A or OGG files here to add them
          </div>
        )}
      </div>

      {dragAudio && (
        <div className="se-lib-drop">
          <Upload size={18} />
          <span>Drop audio files to add them to My Audio</span>
        </div>
      )}
    </aside>
  );
}
