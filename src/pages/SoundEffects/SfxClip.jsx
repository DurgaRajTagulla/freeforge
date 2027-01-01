import { useEffect, useMemo, useState } from 'react';
import { X, GripVertical, Music2, Film, RotateCcw, Scissors, AudioWaveform, Repeat } from 'lucide-react';
import {
  EFFECT_ICONS, CATEGORY_ICONS, CATEGORY_COLORS, computePeaks, pickPeaksFallback, rgba,
  clamp, formatTime,
} from './sfxHelpers';
import { MIN_VIDEO_CLIP } from './videoEdit';
import { VOICE_FX_PRESETS, isVoiceFxActive, matchVoiceFxPreset, voiceRate } from './voiceFx';

const LANE_HEIGHT = 54;

export function ClipBlock({
  clip, effect, buffer, selected, videoDuration, locked, lane = 0, rangePick = false,
  onSelect, onMoveStart, onTrimStart, onTrimLeft, onDelete,
}) {
  const Icon = effect.icon || EFFECT_ICONS[effect.id] || CATEGORY_ICONS[effect.category] || Music2;
  const color = effect.color || CATEGORY_COLORS[effect.category] || '#64748b';
  const rate = voiceRate(clip.voiceFx);
  const fxActive = isVoiceFxActive(clip.voiceFx);
  const fxPresetId = fxActive ? matchVoiceFxPreset(clip.voiceFx) : 'none';
  const fxPreset = fxActive ? VOICE_FX_PRESETS.find(p => p.id === fxPresetId) || null : null;
  const fxName = fxPreset ? fxPreset.name : 'Custom';

  const peaks = useMemo(() => {
    if (buffer) {
      const span = Math.max(0.01, Math.min(
        Math.max(0.01, buffer.duration - (clip.offset || 0)),
        clip.duration * rate,
      ));
      const value = computePeaks(buffer, clip.offset, span, 26);
      if (value.length) return value;
    }
    return pickPeaksFallback(clip.start * 10);
  }, [buffer, clip.offset, clip.duration, clip.start, rate]);

  const left = videoDuration > 0 ? (clip.start / videoDuration) * 100 : 0;
  const width = videoDuration > 0 ? (clip.duration / videoDuration) * 100 : 0;

  const handleDown = (e) => {
    if (locked) return;
    if (e.button != null && e.button !== 0) return;
    if (e.target.closest('.se-clip-del') || e.target.closest('.se-clip-handle')) return;
    e.stopPropagation();
    e.preventDefault();
    onSelect(clip.id);
    if (rangePick) return;
    onMoveStart(e, clip);
  };

  const handleTrimDown = (e, fn) => {
    if (locked || !fn) return;
    if (e.button != null && e.button !== 0) return;
    e.stopPropagation();
    e.preventDefault();
    onSelect(clip.id);
    if (rangePick) return;
    fn(e, clip);
  };

  return (
    <div
      className={`se-clip ${selected ? 'selected' : ''} ${locked ? 'locked' : ''}`}
      style={{
        left: `${left}%`,
        width: `${width}%`,
        top: 7 + lane * LANE_HEIGHT,
        background: `linear-gradient(180deg, ${rgba(color, 0.34)}, ${rgba(color, 0.17)})`,
        borderColor: selected ? color : rgba(color, 0.55),
        boxShadow: selected
          ? `0 0 0 2px ${rgba(color, 0.3)}, 0 6px 18px rgba(0,0,0,0.45)`
          : '0 3px 10px rgba(0,0,0,0.3)',
      }}
      onPointerDown={handleDown}
      title={`${effect.name}${fxActive ? ` · ${fxName} voice FX` : ''} · starts at ${clip.start.toFixed(2)}s · ${clip.duration.toFixed(2)}s`}
    >
      <div className="se-clip-head">
        <span className="se-clip-name">
          <Icon size={11} />
          <span>{effect.name}</span>
          {fxActive && (
            <em
              className="se-clip-fx"
              title={`Voice modulation: ${fxName}`}
              style={{
                color: fxPreset ? fxPreset.color : '#c4b5fd',
                borderColor: rgba(fxPreset ? fxPreset.color : '#a78bfa', 0.45),
                background: rgba(fxPreset ? fxPreset.color : '#8b5cf6', 0.2),
              }}
            >
              FX
            </em>
          )}
        </span>
        <button
          type="button"
          className="se-clip-del"
          onPointerDown={e => e.stopPropagation()}
          onClick={(e) => { e.stopPropagation(); onDelete(clip.id); }}
          aria-label={`Remove ${effect.name}`}
          title="Remove from timeline"
        >
          <X size={11} />
        </button>
      </div>
      <div className="se-clip-wave" aria-hidden="true">
        {peaks.map((p, i) => (
          <span key={i} style={{ height: `${Math.round(p * 100)}%` }} />
        ))}
      </div>
      <span
        className="se-clip-handle left"
        onPointerDown={e => handleTrimDown(e, onTrimLeft)}
        title="Drag to trim from the start"
      >
        <GripVertical size={9} />
      </span>
      <span
        className="se-clip-handle"
        onPointerDown={e => handleTrimDown(e, onTrimStart)}
        title="Drag to trim from the end"
      >
        <GripVertical size={9} />
      </span>
    </div>
  );
}

export function VideoClipBlock({
  clip, asset, start, totalDuration, selected, locked,
  onSelect, onDragStart, onTrimStart, onTrimEnd,
}) {
  const left = totalDuration > 0 ? (start / totalDuration) * 100 : 0;
  const width = totalDuration > 0 ? (clip.duration / totalDuration) * 100 : 0;

  const bodyDown = (e) => {
    if (locked) return;
    if (e.button != null && e.button !== 0) return;
    if (e.target.closest('.se-vclip-handle')) return;
    e.stopPropagation();
    e.preventDefault();
    onSelect(clip.id);
    onDragStart(e, clip);
  };
  const handleDown = (e, fn) => {
    if (locked) return;
    if (e.button != null && e.button !== 0) return;
    e.stopPropagation();
    e.preventDefault();
    onSelect(clip.id);
    fn(e, clip);
  };

  return (
    <div
      className={`se-vclip ${selected ? 'selected' : ''} ${locked ? 'locked' : ''}`}
      style={{
        left: `${left}%`,
        width: `${width}%`,
        backgroundImage: asset && asset.thumb ? `url(${asset.thumb})` : undefined,
      }}
      onPointerDown={bodyDown}
      title={`${asset ? asset.name : 'Video clip'} · ${clip.duration.toFixed(2)}s · drag to reorder, edges to trim`}
    >
      <span className="se-vclip-shade" />
      <span className="se-vclip-label">
        <Film size={11} />
        <span>{asset ? asset.name : 'Video clip'}</span>
      </span>
      <span className="se-vclip-dur">{clip.duration.toFixed(1)}s</span>
      <span
        className="se-vclip-handle left"
        onPointerDown={e => handleDown(e, onTrimStart)}
        title="Drag to trim the start"
      >
        <GripVertical size={9} />
      </span>
      <span
        className="se-vclip-handle right"
        onPointerDown={e => handleDown(e, onTrimEnd)}
        title="Drag to trim the end"
      >
        <GripVertical size={9} />
      </span>
    </div>
  );
}


export function SourceTrimPanel({
  clip, asset, clipIndex = 0, clipCount = 1, selected = false, locked = false,
  trackRef, onSelect, onTrimStart, onTrimEnd, onNudge, onReset,
}) {
  const full = Math.max(0.001, asset?.duration || 0);
  const start = clamp(clip.in || 0, 0, full);
  const end = clamp(start + (clip.duration || 0), start + MIN_VIDEO_CLIP, full);
  const length = Math.max(0, Math.min(full, end - start));
  const startPct = full > 0 ? (start / full) * 100 : 0;
  const endPct = full > 0 ? (end / full) * 100 : 100;
  const lengthPct = full > 0 ? (length / full) * 100 : 100;
  const removed = Math.max(0, full - length);
  const keptPct = full > 0 ? Math.max(0, Math.min(100, Math.round((length / full) * 100))) : 100;
  const isTrimmed = start > 0.011 || length < full - 0.02;
  const tight = endPct - startPct < 14;
  const filmStyle = asset && asset.thumb ? { backgroundImage: `url(${asset.thumb})` } : undefined;
  const tickDecimals = full >= 60 ? 0 : 1;
  const axis = [0, 0.25, 0.5, 0.75, 1].map(f => Math.min(full, full * f));

  const gripDown = (e, edge) => {
    if (locked || (e.button != null && e.button !== 0)) return;
    e.stopPropagation();
    onSelect(clip.id);
    if (edge === 'start') onTrimStart(e, clip);
    else onTrimEnd(e, clip);
  };

  const gripKey = (e, edge) => {
    if (locked || !onNudge) return;
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    e.preventDefault();
    e.stopPropagation();
    const step = e.shiftKey ? 0.5 : 0.1;
    onNudge(clip, edge, e.key === 'ArrowLeft' ? -step : step);
  };

  return (
    <section className={`se-trim-panel ${selected ? 'selected' : ''} ${locked ? 'locked' : ''}`}>
      <div className="se-trim-head">
        <div className="se-trim-title">
          <span className="se-trim-title-ic"><Scissors size={16} /></span>
          <div>
            <b>Trim original video</b>
            <em>
              Drag the Start and End lines anywhere on the full original video.
              {clipCount > 1 && asset ? ` Editing clip ${clipIndex + 1} of ${clipCount} · ${asset.name}` : ''}
            </em>
          </div>
        </div>
        <div className="se-trim-stats" role="status" aria-live="polite">
          <div className="se-trim-len">
            <span>Trimmed length</span>
            <strong>{formatTime(length, 1)}</strong>
          </div>
          <div className="se-trim-meter" aria-hidden="true">
            <span style={{ width: `${keptPct}%` }} />
          </div>
          <div className="se-trim-sub">
            <span>{keptPct}% kept</span>
            <span>{removed > 0.05 ? `${formatTime(removed, 1)} removed` : 'full original'}</span>
          </div>
          <button
            type="button"
            className="se-trim-reset"
            onClick={() => onReset(clip.id)}
            disabled={locked || !isTrimmed}
            title="Restore the full original video"
          >
            <RotateCcw size={12} /> Reset trim
          </button>
        </div>
      </div>

      <div className="se-trim-row-head">
        <span className="se-trim-row-tag original"><Film size={12} /> Original video track</span>
        <span className="se-trim-row-meta">
          Full video {formatTime(full, 1)} · keep {formatTime(start, 1)} → {formatTime(end, 1)}
        </span>
      </div>
      <div
        ref={trackRef}
        className={`se-trim-original ${tight ? 'tight' : ''} ${locked ? 'locked' : ''}`}
      >
        <div className="se-trim-inner">
          <div className="se-trim-film" style={filmStyle} />
          <span className="se-trim-dim left" style={{ width: `${startPct}%` }} />
          <span className="se-trim-dim right" style={{ left: `${endPct}%` }} />
          <span
            className="se-trim-keep"
            style={{ left: `${startPct}%`, width: `${Math.max(0, endPct - startPct)}%` }}
          >
            <span className="se-trim-keep-badge">{formatTime(length, 1)} kept</span>
          </span>
        </div>
        <button
          type="button"
          className="se-trim-grip start"
          style={{ left: `${startPct}%` }}
          disabled={locked}
          onPointerDown={e => gripDown(e, 'start')}
          onKeyDown={e => gripKey(e, 'start')}
          aria-label={`Trim start ${formatTime(start, 1)}. Drag or use arrow keys to change start.`}
          title="Drag (or arrow keys) to choose where the trimmed video starts"
        >
          <span className="se-trim-flag">Start {formatTime(start, 1)}</span>
          <span className="se-trim-grip-bar" />
          <span className="se-trim-grip-knob"><GripVertical size={12} /></span>
        </button>
        <button
          type="button"
          className="se-trim-grip end"
          style={{ left: `${endPct}%` }}
          disabled={locked}
          onPointerDown={e => gripDown(e, 'end')}
          onKeyDown={e => gripKey(e, 'end')}
          aria-label={`Trim end ${formatTime(end, 1)}. Drag or use arrow keys to change end.`}
          title="Drag (or arrow keys) to choose where the trimmed video ends"
        >
          <span className="se-trim-flag">End {formatTime(end, 1)}</span>
          <span className="se-trim-grip-bar" />
          <span className="se-trim-grip-knob"><GripVertical size={12} /></span>
        </button>
      </div>
      <div className="se-trim-axis" aria-hidden="true">
        {axis.map((t, i) => (
          <span key={i}>{formatTime(t, tickDecimals)}</span>
        ))}
      </div>

      <div className="se-trim-row-head output">
        <span className="se-trim-row-tag trimmed"><Scissors size={12} /> Trimmed video track</span>
        <span className="se-trim-row-meta">Output length {formatTime(length, 1)} · {keptPct}% of original</span>
      </div>
      <div className="se-trim-output">
        <div
          className="se-trim-output-clip"
          style={{ width: `${Math.max(0, Math.min(100, lengthPct))}%` }}
        >
          <div className="se-trim-output-film" style={filmStyle} />
          <span className="se-trim-output-shade" />
          <span className="se-trim-output-label">
            <Scissors size={11} />
            <strong>{formatTime(length, 1)}</strong>
            <em>trimmed clip</em>
          </span>
          <span className="se-trim-output-range">{formatTime(start, 1)} → {formatTime(end, 1)}</span>
        </div>
        {removed > 0.05 && (
          <span className="se-trim-output-removed">
            {formatTime(removed, 1)} trimmed out
          </span>
        )}
      </div>
    </section>
  );
}


export function AudioTrimPanel({
  clip, effect, buffer, rate = 1, fullDuration = 0, selected = false, locked = false,
  trackRef, onSelect, onTrimStart, onTrimEnd, onNudge, onReset,
}) {
  const full = Math.max(0.001, fullDuration || (buffer ? buffer.duration : 0) || 1);
  const looping = Boolean(clip.loop);
  const start = clamp(clip.offset || 0, 0, full);
  const rawEnd = start + Math.max(0, clip.duration || 0) * rate;
  const end = clamp(rawEnd, start, full);
  const length = Math.max(0, end - start);
  const timelineLength = rate > 0 ? length / rate : length;
  const startPct = full > 0 ? (start / full) * 100 : 0;
  const endPct = full > 0 ? (end / full) * 100 : 100;
  const lengthPct = full > 0 ? (length / full) * 100 : 100;
  const removed = Math.max(0, full - length);
  const keptPct = full > 0 ? Math.max(0, Math.min(100, Math.round((length / full) * 100))) : 100;
  const isTrimmed = start > 0.011 || end < full - 0.02;
  const tight = endPct - startPct < 14;
  const tickDecimals = full >= 60 ? 0 : 1;
  const axis = [0, 0.25, 0.5, 0.75, 1].map(f => Math.min(full, full * f));
  const lockedTrim = locked || looping;

  const fullPeaks = useMemo(() => {
    if (buffer) {
      const value = computePeaks(buffer, 0, buffer.duration, 92);
      if (value.length) return value;
    }
    return pickPeaksFallback((clip.start || 0) * 10);
  }, [buffer, clip.start]);

  const keptPeaks = useMemo(() => {
    if (buffer && length > 0.001) {
      const value = computePeaks(buffer, start, length, 56);
      if (value.length) return value;
    }
    return pickPeaksFallback((clip.start || 0) * 10 + 3);
  }, [buffer, start, length, clip.start]);

  const gripDown = (e, edge) => {
    if (lockedTrim || (e.button != null && e.button !== 0)) return;
    e.stopPropagation();
    e.preventDefault();
    onSelect(clip.id);
    if (edge === 'start') onTrimStart(e, clip);
    else onTrimEnd(e, clip);
  };

  const gripKey = (e, edge) => {
    if (lockedTrim || !onNudge) return;
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    e.preventDefault();
    e.stopPropagation();
    const stepSource = (e.shiftKey ? 0.5 : 0.1) * Math.max(0.25, rate || 1);
    onNudge(clip, edge, e.key === 'ArrowLeft' ? -stepSource : stepSource);
  };

  return (
    <section className={`se-trim-panel se-atrim-panel ${selected ? 'selected' : ''} ${locked ? 'locked' : ''}`}>
      <div className="se-trim-head">
        <div className="se-trim-title">
          <span className="se-trim-title-ic"><AudioWaveform size={16} /></span>
          <div>
            <b>Trim audio source</b>
            <em>
              Drag the Start and End lines on the waveform to select which part of
              {' '}{effect?.name || 'this audio'} plays in the clip.
            </em>
          </div>
        </div>
        <div className="se-trim-stats" role="status" aria-live="polite">
          <div className="se-trim-len">
            <span>Clip length</span>
            <strong>{formatTime(timelineLength, 1)}</strong>
          </div>
          <div className="se-trim-meter" aria-hidden="true">
            <span style={{ width: `${keptPct}%` }} />
          </div>
          <div className="se-trim-sub">
            <span>{keptPct}% kept</span>
            <span>{removed > 0.05 ? `${formatTime(removed, 1)} trimmed out` : 'full source'}</span>
          </div>
          <button
            type="button"
            className="se-trim-reset"
            onClick={() => onReset(clip.id)}
            disabled={lockedTrim || !isTrimmed}
            title="Restore the full original audio clip"
          >
            <RotateCcw size={12} /> Reset trim
          </button>
        </div>
      </div>

      {looping && (
        <div className="se-atrim-loop-note">
          <Repeat size={12} />
          <span>Loop is on for this clip. Turn off Loop in the clip settings to trim its original audio.</span>
        </div>
      )}

      <div className="se-trim-row-head">
        <span className="se-trim-row-tag original"><AudioWaveform size={12} /> Original audio track</span>
        <span className="se-trim-row-meta">
          Full audio {formatTime(full, 1)} · keep {formatTime(start, 1)} → {formatTime(end, 1)}
        </span>
      </div>
      <div
        ref={trackRef}
        className={`se-trim-original se-atrim-track ${tight ? 'tight' : ''} ${lockedTrim ? 'locked' : ''}`}
      >
        <div className="se-trim-inner se-atrim-inner">
          <div className="se-atrim-wave" aria-hidden="true">
            {fullPeaks.map((p, i) => (
              <span key={i} style={{ height: `${Math.max(4, Math.round(p * 100))}%` }} />
            ))}
          </div>
          <span className="se-trim-dim left" style={{ width: `${startPct}%` }} />
          <span className="se-trim-dim right" style={{ left: `${endPct}%` }} />
          <span
            className="se-trim-keep"
            style={{ left: `${startPct}%`, width: `${Math.max(0, endPct - startPct)}%` }}
          >
            <span className="se-trim-keep-badge">{formatTime(timelineLength, 1)} kept</span>
          </span>
        </div>
        <button
          type="button"
          className="se-trim-grip start"
          style={{ left: `${startPct}%` }}
          disabled={lockedTrim}
          onPointerDown={e => gripDown(e, 'start')}
          onKeyDown={e => gripKey(e, 'start')}
          aria-label={`Audio trim start ${formatTime(start, 1)}. Drag or use arrow keys to change start.`}
          title="Drag (or arrow keys) to choose where the audio starts"
        >
          <span className="se-trim-flag">Start {formatTime(start, 1)}</span>
          <span className="se-trim-grip-bar" />
          <span className="se-trim-grip-knob"><GripVertical size={12} /></span>
        </button>
        <button
          type="button"
          className="se-trim-grip end"
          style={{ left: `${endPct}%` }}
          disabled={lockedTrim}
          onPointerDown={e => gripDown(e, 'end')}
          onKeyDown={e => gripKey(e, 'end')}
          aria-label={`Audio trim end ${formatTime(end, 1)}. Drag or use arrow keys to change end.`}
          title="Drag (or arrow keys) to choose where the audio ends"
        >
          <span className="se-trim-flag">End {formatTime(end, 1)}</span>
          <span className="se-trim-grip-bar" />
          <span className="se-trim-grip-knob"><GripVertical size={12} /></span>
        </button>
      </div>
      <div className="se-trim-axis" aria-hidden="true">
        {axis.map((t, i) => (
          <span key={i}>{formatTime(t, tickDecimals)}</span>
        ))}
      </div>

      <div className="se-trim-row-head output">
        <span className="se-trim-row-tag trimmed"><Scissors size={12} /> Trimmed audio clip</span>
        <span className="se-trim-row-meta">
          Output length {formatTime(timelineLength, 1)}
          {Math.abs(rate - 1) > 0.001 ? ` · ${rate.toFixed(2)}× voice pitch speed` : ` · ${keptPct}% of original`}
        </span>
      </div>
      <div className="se-trim-output">
        <div
          className="se-trim-output-clip se-atrim-output-clip"
          style={{ width: `${Math.max(0, Math.min(100, lengthPct))}%` }}
        >
          <div className="se-atrim-wave compact" aria-hidden="true">
            {keptPeaks.map((p, i) => (
              <span key={i} style={{ height: `${Math.max(4, Math.round(p * 100))}%` }} />
            ))}
          </div>
          <span className="se-trim-output-shade" />
          <span className="se-trim-output-label">
            <AudioWaveform size={11} />
            <strong>{formatTime(timelineLength, 1)}</strong>
            <em>trimmed clip</em>
          </span>
          <span className="se-trim-output-range">{formatTime(start, 1)} → {formatTime(end, 1)}</span>
        </div>
        {removed > 0.05 && (
          <span className="se-trim-output-removed">
            {formatTime(removed, 1)} trimmed out
          </span>
        )}
      </div>
    </section>
  );
}


export function TimeField({ label, value, min, max, step = 0.05, onChange, disabled = false }) {
  const [draft, setDraft] = useState(value.toFixed(2));

  useEffect(() => {
    setDraft(value.toFixed(2));
  }, [value]);

  const commit = () => {
    const parsed = Number.parseFloat(draft);
    if (Number.isFinite(parsed)) {
      const safe = Math.min(Math.max(parsed, min), max);
      onChange(Number(safe.toFixed(2)));
      setDraft(safe.toFixed(2));
    } else {
      setDraft(value.toFixed(2));
    }
  };

  return (
    <label className="se-field">
      <span>{label}</span>
      <div className="se-field-input">
        <input
          type="number"
          value={draft}
          min={min}
          max={max}
          step={step}
          disabled={disabled}
          onChange={e => setDraft(e.target.value)}
          onBlur={commit}
          onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur(); }}
        />
        <em>s</em>
      </div>
    </label>
  );
}
