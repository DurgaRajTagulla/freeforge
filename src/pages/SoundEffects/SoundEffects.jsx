import { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import {
  Upload, Download, Play, Pause, Trash2, ZoomIn, ZoomOut, Film, Loader2, FileVideo,
  CheckCircle2, X, RotateCcw, AudioWaveform, Headphones, Info, AlertTriangle,
  GripVertical, SkipBack, CloudUpload, Plus,
  Volume2, VolumeX, Mic, Repeat, Square, Scissors, Crop, ChevronLeft, ChevronRight, Timer,
  SlidersHorizontal, MousePointer2, Brackets, Captions, Gauge,
} from 'lucide-react';
import './SoundEffects.css';
import { SFX_LIST, SFX_MAP, getSfxBuffer } from './sfxEngine';
import {
  MIN_CLIP, MAX_ZOOM, SNAP, RULER_STEPS, CATEGORY_COLORS, clamp, formatTime, rulerLabel,
  formatBytes, pickRecordingMime, nextClipId, nextAssetId, customAssetDef,
  looksLikeAudioFile, cleanAudioName, AUDIO_ACCEPT, rgba,
} from './sfxHelpers';
import {
  MIN_VIDEO_CLIP, ASPECT_PRESETS, TIMELINE_LIMITS, VIDEO_FILTER_PRESETS,
  aspectPreset, timelineLimitPreset, normalizeVideoAdjustments, normalizeTextOverlay, normalizeChromaKey, normalizeVfxOverlay, videoFilterCss,
  computeOutputDims, totalVideoDuration, videoClipStarts, locateVideoClip, clipSourceTime,
  insertionAtTime, drawVideoFrame, loadVideoInfo, nextVideoAssetId, nextVideoClipId,
} from './videoEdit';
import SfxLibrary, { SfxTeaser } from './SfxLibrary';
import { ClipBlock, TimeField, VideoClipBlock, SourceTrimPanel, AudioTrimPanel } from './SfxClip';
import { searchSfx } from './sfxSearch';
import {
  DEFAULT_VOICE_FX, VOICE_FX_PRESETS, buildVoiceFxChain, isVoiceFxActive,
  matchVoiceFxPreset, normalizeVoiceFx, voiceRate, ensurePitchWorklet, isPitchWorkletReady,
  voicePitchLatencySamples,
} from './voiceFx';
import {
  normalizeCaption, parseSubtitleFile, buildSrt,
} from './captions';

function stopScheduledSources(map) {
  if (!map) return;
  map.forEach(src => {
    try { src.stop(); } catch { /* already ended */ }
    try { src.disconnect(); } catch { /* ignore */ }
  });
  map.clear();
}

function decodeAudioBuffer(ctx, arrayBuffer) {
  return new Promise((resolve, reject) => {
    let settled = false;
    const ok = (buffer) => { if (!settled) { settled = true; resolve(buffer); } };
    const fail = (err) => { if (!settled) { settled = true; reject(err || new Error('Could not decode audio')); } };
    try {
      const p = ctx.decodeAudioData(arrayBuffer, ok, fail);
      if (p && typeof p.then === 'function') p.then(ok, fail);
    } catch (err) {
      fail(err);
    }
  });
}

function clipEnvelopeAt(clip, t) {
  const g = clip.gain;
  const fi = Math.max(0, Math.min(clip.fadeIn || 0, clip.duration));
  const fo = Math.max(0, Math.min(clip.fadeOut || 0, clip.duration));
  if (fi > 0 && t < fi) return g * Math.max(0, t / fi);
  if (fo > 0 && t > clip.duration - fo) return g * Math.max(0, (clip.duration - t) / fo);
  return g;
}

function applyClipEnvelope(param, clip, when, clipTime, segDur) {
  const g = clip.gain;
  const fi = Math.max(0, Math.min(clip.fadeIn || 0, clip.duration));
  const fo = Math.max(0, Math.min(clip.fadeOut || 0, clip.duration));
  const endT = Math.min(clip.duration, clipTime + segDur);
  try {
    param.cancelScheduledValues(when);
    param.setValueAtTime(clipEnvelopeAt(clip, clipTime), when);
    if (fi > 0 && clipTime < fi) {
      const rampEnd = Math.min(fi, endT);
      if (rampEnd > clipTime) {
        param.linearRampToValueAtTime(g, when + Math.max(0.001, rampEnd - clipTime));
      }
    }
    const foStart = clip.duration - fo;
    if (fo > 0 && endT > foStart) {
      const startT = Math.max(clipTime, foStart);
      if (startT > clipTime) param.setValueAtTime(g, when + (startT - clipTime));
      if (endT > startT) {
        const endGain = g * Math.max(0, (clip.duration - endT) / fo);
        param.linearRampToValueAtTime(endGain, when + Math.max(0.002, endT - clipTime));
      }
    }
  } catch { /* ignore invalid automation */ }
}

function scheduleClipPlayback(ctx, clip, buffer, { when, fromTime, dest, duckRanges = [] }) {
  if (!ctx || !buffer || !dest) return null;
  const clipEnd = clip.start + clip.duration;
  if (clipEnd <= fromTime + 0.005) return null;
  const intoClip = Math.max(0, fromTime - clip.start);
  const playDur = clip.duration - intoClip;
  if (playDur <= 0.01) return null;
  const rawFx = clip.voiceFx ? normalizeVoiceFx(clip.voiceFx) : DEFAULT_VOICE_FX;
  const preserveShift = rawFx.pitchMode === 'preserve' && Math.abs(rawFx.pitch) > 0.001;
  const canShift = preserveShift && isPitchWorkletReady(ctx);
  const fx = preserveShift && !canShift ? { ...rawFx, pitch: 0 } : rawFx;
  const rate = fx.pitchMode === 'preserve' ? 1 : voiceRate(fx);
  const preserveLatency = canShift ? voicePitchLatencySamples(fx) / (ctx.sampleRate || 44100) : 0;
  // The granular pitch shifter delays its output. Pre-roll the source when the
  // clip starts far enough ahead so audio stays aligned with the timeline.
  const preRoll = preserveLatency > 0 && when - preserveLatency >= ctx.currentTime + 0.01;
  const appliedLatency = preserveLatency > 0 && !preRoll ? preserveLatency : 0;
  const sourceWhen = preRoll ? when - preserveLatency : when;
  const envWhen = when + appliedLatency;
  const loop = Boolean(clip.loop && buffer.duration > 0.005);
  let segDur;
  let offset;
  if (loop) {
    segDur = playDur;
    offset = ((clip.offset || 0) + intoClip * rate) % buffer.duration;
  } else {
    offset = (clip.offset || 0) + intoClip * rate;
    if (offset < 0 || offset >= buffer.duration) return null;
    const available = (buffer.duration - offset) / rate;
    segDur = Math.min(playDur, available);
  }
  if (segDur <= 0.005 || offset < 0 || offset >= buffer.duration) return null;

  const src = ctx.createBufferSource();
  src.buffer = buffer;
  try { src.playbackRate.value = rate; } catch { /* keep default rate */ }
  if (loop) {
    src.loop = true;
    src.loopStart = 0;
    src.loopEnd = buffer.duration;
  }

  const gain = ctx.createGain();
  applyClipEnvelope(gain.gain, clip, envWhen, intoClip, segDur);
  const duckGain = ctx.createGain();
  duckGain.gain.value = 1;
  let fxMeta = { nodes: [], sources: [] };
  try {
    fxMeta = buildVoiceFxChain(ctx, src, gain, fx, envWhen);
    gain.connect(duckGain);
    duckGain.connect(dest);
  } catch {
    try { src.disconnect(); } catch { /* ignore */ }
    try { gain.disconnect(); } catch { /* ignore */ }
    try { duckGain.disconnect(); } catch { /* ignore */ }
    return null;
  }

  // Auto-duck background audio while a designated voice clip is playing.
  if (duckRanges.length && !clip.duckSource) {
    const T0 = clip.start + intoClip;
    const T1 = T0 + segDur;
    const LEVEL = 0.28;
    const PRE = 0.15;
    const POST = 0.35;
    const active = duckRanges
      .map(r => ({ s: Math.max(T0, r.start), e: Math.min(T1, r.end) }))
      .filter(r => r.e > r.s + 0.001);
    if (active.length) {
      const duckAt = (t) => {
        let val = 1;
        for (const r of active) {
          const ds = r.s - PRE;
          const de = r.e + POST;
          if (t <= ds || t >= de) continue;
          let v = 1;
          if (t < r.s) v = 1 - (1 - LEVEL) * ((t - ds) / PRE);
          else if (t <= r.e) v = LEVEL;
          else v = LEVEL + (1 - LEVEL) * ((t - r.e) / POST);
          if (v < val) val = v;
        }
        return Math.max(0, Math.min(1, val));
      };
      const times = new Set([T0, T1]);
      for (const r of active) {
        for (const t of [r.s - PRE, r.s, r.e, r.e + POST]) {
          if (t > T0 + 0.0001 && t < T1 - 0.0001) times.add(Number(t.toFixed(4)));
        }
      }
      const sorted = [...times].sort((a, b) => a - b);
      try {
        duckGain.gain.cancelScheduledValues(envWhen);
        duckGain.gain.setValueAtTime(duckAt(T0), envWhen);
        for (const t of sorted.slice(1)) {
          duckGain.gain.linearRampToValueAtTime(duckAt(t), envWhen + Math.max(0.001, t - T0));
        }
      } catch { /* ignore invalid automation */ }
    }
  }

  const nodes = [gain, duckGain, ...fxMeta.nodes];
  const sources = [src, ...fxMeta.sources];
  const fxTail = fx.reverb > 0.001 ? 2.45 : fx.echo > 0.001 ? 1.85 : 0;
  const handle = {
    ringUntil: envWhen + segDur + fxTail + 0.02,
    stop() {
      for (const node of sources) {
        try { node.stop(); } catch { /* already ended */ }
      }
    },
    disconnect() {
      for (const node of nodes) {
        try { node.disconnect(); } catch { /* ignore */ }
      }
    },
  };

  try {
    src.start(sourceWhen, offset);
    // Stop after the shifter's output window, not its input window, so the
    // latency-compensated tail is not truncated.
    const stopAt = envWhen + segDur + 0.03;
    try { src.stop(stopAt); } catch { /* ignore */ }
    const oscStop = stopAt;
    for (const osc of fxMeta.sources) {
      try { osc.stop(oscStop); } catch { /* ignore */ }
    }
  } catch {
    handle.disconnect();
    handle.stop();
    return null;
  }
  return handle;
}

const VOICE_PRESET_STORAGE_KEY = 'freeforge.voiceFxPresets.v1';

function loadSavedVoicePresets() {
  try {
    const raw = window.localStorage.getItem(VOICE_PRESET_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(p => p && typeof p.name === 'string' && p.defaults)
      .slice(0, 40)
      .map((p, i) => ({
        id: String(p.id || `user-${i}`),
        name: String(p.name).slice(0, 28),
        color: typeof p.color === 'string' && p.color ? p.color : '#22d3ee',
        defaults: normalizeVoiceFx(p.defaults),
      }));
  } catch {
    return [];
  }
}

function persistSavedVoicePresets(list) {
  try {
    window.localStorage.setItem(VOICE_PRESET_STORAGE_KEY, JSON.stringify(list));
  } catch { /* storage unavailable */ }
}

let captionCounter = 0;
function nextCaptionId() {
  captionCounter += 1;
  return `cap-${Date.now().toString(36)}-${captionCounter}`;
}

export default function SoundEffects() {
  const [videoAssets, setVideoAssets] = useState([]);
  const [videoClips, setVideoClips] = useState([]);
  const [audioProjectDuration, setAudioProjectDuration] = useState(0);
  const [audioProjectName, setAudioProjectName] = useState('');
  const audioProjectDurationRef = useRef(0);
  const [videoAdjustments, setVideoAdjustments] = useState(() => normalizeVideoAdjustments({}));
  const [textOverlay, setTextOverlay] = useState(() => normalizeTextOverlay({ text: '', enabled: false, size: 42, color: '#ffffff', bg: 'rgba(0,0,0,0.35)', x: 50, y: 82 }));
  const [chromaKey, setChromaKey] = useState(() => normalizeChromaKey({ enabled: false, color: '#00ff00', similarity: 28, softness: 14, spill: 0.4 }));
  const [chromaBg, setChromaBg] = useState({ type: 'transparent', color: '#000000', imageSrc: '', imageName: '' });
  const [vfxOverlays, setVfxOverlays] = useState([]);
  const [particleEffect, setParticleEffect] = useState('none');
  const [captions, setCaptions] = useState([]);
  const [dictating, setDictating] = useState(false);
  const videoAdjustmentsRef = useRef(videoAdjustments);
  const textOverlayRef = useRef(textOverlay);
  const chromaKeyRef = useRef(chromaKey);
  const chromaBgRef = useRef(chromaBg);
  const vfxOverlaysRef = useRef(vfxOverlays);
  const particleEffectRef = useRef(particleEffect);
  const captionsRef = useRef(captions);
  const dictationRef = useRef(null);
  const vfxImageCacheRef = useRef(new Map());
  const chromaBgImageRef = useRef(null);
  const [selectedVideoClipId, setSelectedVideoClipId] = useState(null);
  const [projectAspect, setProjectAspect] = useState('original');
  const [editMode, setEditMode] = useState('video');
  const [trimPanelOpen, setTrimPanelOpen] = useState(false);
  const [audioTrimOpen, setAudioTrimOpen] = useState(false);
  const [audioCaptionsOpen, setAudioCaptionsOpen] = useState(false);
  const [rangeMode, setRangeMode] = useState(false);
  const [audioRange, setAudioRange] = useState(null);
  const [lookPanelOpen, setLookPanelOpen] = useState(false);
  const [loadingVideo, setLoadingVideo] = useState(false);
  const [clips, setClips] = useState([]);
  const [selectedId, setSelectedId] = useState(null);
  const [savedVoicePresets, setSavedVoicePresets] = useState(loadSavedVoicePresets);
  const [category, setCategory] = useState('all');
  const [query, setQuery] = useState('');
  const [zoom, setZoom] = useState(1);
  const [isPlaying, setIsPlaying] = useState(false);
  const [auditionId, setAuditionId] = useState(null);
  const [dragOver, setDragOver] = useState(false);
  const [toast, setToast] = useState(null);
  const [exporting, setExporting] = useState(false);
  const [exportProgress, setExportProgress] = useState(0);
  const [exportResult, setExportResult] = useState(null);
  const [exportError, setExportError] = useState('');
  const [exportJob, setExportJob] = useState(null);
  const [cutResults, setCutResults] = useState([]);
  const [limitId, setLimitId] = useState('none');
  const [customLimit, setCustomLimit] = useState('45');
  const [customAssets, setCustomAssets] = useState([]);
  const [libTab, setLibTab] = useState('sfx');
  const [decodingAudio, setDecodingAudio] = useState(false);
  const [videoMuted, setVideoMuted] = useState(false);
  const [videoVolume, setVideoVolume] = useState(1);
  const [dubState, setDubState] = useState('idle');
  const [dubCountdown, setDubCountdown] = useState(0);
  const [dubElapsed, setDubElapsed] = useState(0);
  const [dubHear, setDubHear] = useState(false);

  const video = videoAssets[0] || null;
  const previewCanvasRef = useRef(null);
  const fileInputRef = useRef(null);
  const clipInputRef = useRef(null);
  const audioInputRef = useRef(null);
  const timelineContentRef = useRef(null);
  const sourceTrimRef = useRef(null);
  const audioTrimRef = useRef(null);
  const playheadRef = useRef(null);
  const curTimeRef = useRef(null);
  const audioCtxRef = useRef(null);
  const origGainRef = useRef(null);
  const monitorGainRef = useRef(null);
  const exportDestRef = useRef(null);
  const buffersRef = useRef(new Map());
  const auditionRef = useRef({ source: null, id: null });
  const auditionSeqRef = useRef(0);
  const clipsRef = useRef(clips);
  const durationRef = useRef(0);
  const dragCleanupRef = useRef(null);
  const toastTimerRef = useRef(0);
  const exportAbortRef = useRef(null);
  const exportingRef = useRef(false);
  const cutResultUrlsRef = useRef(new Set());
  const customRef = useRef([]);
  const videoMutedRef = useRef(false);
  const videoVolumeRef = useRef(1);
  const dubStateRef = useRef('idle');
  const dubHearRef = useRef(false);
  const micStreamRef = useRef(null);
  const dubCaptureRef = useRef({ source: null, processor: null, sink: null, chunks: [], sampleRate: 0 });
  const dubStartTimeRef = useRef(0);
  const dubCountdownTimerRef = useRef(0);
  const dubElapsedTimerRef = useRef(0);
  const dubElapsedStartRef = useRef(0);
  const monitorBeforeDubRef = useRef(1);

  /* video timeline refs */
  const videoElsRef = useRef(new Map());
  const videoAudioRef = useRef(new Map());
  const videoClipsRef = useRef([]);
  const videoAssetsRef = useRef([]);
  const projectAspectRef = useRef('original');
  const playingRef = useRef(false);
  const timelineTimeRef = useRef(0);
  const playRafRef = useRef(0);
  const lastFrameMsRef = useRef(0);
  const activeClipIdRef = useRef(null);
  const activeAssetIdRef = useRef(null);
  const switchTokenRef = useRef(0);
  const previewSchedRef = useRef(new Map());
  const exportModeRef = useRef(null);
  const videoRefCbsRef = useRef(new Map());

  const dubActive = dubState !== 'idle';
  const locked = exporting || dubActive;

  useEffect(() => {
    clipsRef.current = clips;
  }, [clips]);

  useEffect(() => {
    audioProjectDurationRef.current = audioProjectDuration;
    if (videoClipsRef.current.length === 0 && audioProjectDuration > 0) {
      durationRef.current = audioProjectDuration;
    }
  }, [audioProjectDuration]);

  useEffect(() => { videoAdjustmentsRef.current = videoAdjustments; if (!playingRef.current && !exportModeRef.current) drawPreviewAt(timelineTimeRef.current); }, [videoAdjustments]);
  useEffect(() => { textOverlayRef.current = textOverlay; if (!playingRef.current && !exportModeRef.current) drawPreviewAt(timelineTimeRef.current); }, [textOverlay]);
  useEffect(() => { chromaKeyRef.current = chromaKey; if (!playingRef.current && !exportModeRef.current) drawPreviewAt(timelineTimeRef.current); }, [chromaKey]);
  useEffect(() => { chromaBgRef.current = chromaBg; if (!playingRef.current && !exportModeRef.current) drawPreviewAt(timelineTimeRef.current); }, [chromaBg]);
  useEffect(() => { vfxOverlaysRef.current = vfxOverlays; if (!playingRef.current && !exportModeRef.current) drawPreviewAt(timelineTimeRef.current); }, [vfxOverlays]);
  useEffect(() => { particleEffectRef.current = particleEffect; if (!playingRef.current && !exportModeRef.current) drawPreviewAt(timelineTimeRef.current); }, [particleEffect]);
  useEffect(() => { captionsRef.current = captions; if (!playingRef.current && !exportModeRef.current) drawPreviewAt(timelineTimeRef.current); }, [captions]);

  useEffect(() => {
    const onKeyDown = (e) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const tag = (e.target?.tagName || '').toLowerCase();
      if (tag === 'input' || tag === 'textarea' || tag === 'select' || e.target?.isContentEditable) return;
      if (!durationRef.current) return;
      const k = e.key.toLowerCase();
      if (k === ' ' || e.code === 'Space') { e.preventDefault(); handlePlayPause(); return; }
      if (k === 's') { e.preventDefault(); if (editMode === 'audio') handleSplitAudio(); else handleSplitVideo(); return; }
      if (k === 'delete' || k === 'backspace') {
        e.preventDefault();
        if (editMode === 'audio') { if (selectedId) deleteSelectedAudio(); }
        else if (selectedVideoClipId && videoClipsRef.current.length > 1) deleteVideoClip(selectedVideoClipId);
        return;
      }
      if (k === 'd' && editMode !== 'audio') { e.preventDefault(); duplicateSelectedVideoClip(); return; }
      if (k === 'm') { e.preventDefault(); handleToggleMute(); return; }
      if (k === 'arrowleft') { e.preventDefault(); seekTo((timelineTimeRef.current || 0) - (e.shiftKey ? 1 : 0.1)); return; }
      if (k === 'arrowright') { e.preventDefault(); seekTo((timelineTimeRef.current || 0) + (e.shiftKey ? 1 : 0.1)); }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [editMode, selectedId, selectedVideoClipId, locked]);

  useEffect(() => {
    videoClipsRef.current = videoClips;
    durationRef.current = videoClips.length
      ? totalVideoDuration(videoClips)
      : (audioProjectDurationRef.current || 0);
  }, [videoClips]);

  useEffect(() => {
    videoAssetsRef.current = videoAssets;
  }, [videoAssets]);

  useEffect(() => {
    projectAspectRef.current = projectAspect;
  }, [projectAspect]);

  const registerVideoEl = useCallback((assetId, el) => {
    const map = videoElsRef.current;
    const nodes = videoAudioRef.current;
    if (el) {
      map.set(assetId, el);
      // A media element can only ever own one MediaElementSource, so reuse
      // the node if this element was detached and re-attached (StrictMode).
      if (nodes.has(assetId)) return;
      const ctx = audioCtxRef.current;
      const orig = origGainRef.current;
      if (ctx && orig) {
        try {
          const source = ctx.createMediaElementSource(el);
          source.connect(orig);
          nodes.set(assetId, source);
        } catch { /* ignore */ }
      }
    } else {
      map.delete(assetId);
    }
  }, []);

  const videoElRef = useCallback((assetId) => {
    const cache = videoRefCbsRef.current;
    let cb = cache.get(assetId);
    if (!cb) {
      cb = (el) => registerVideoEl(assetId, el);
      cache.set(assetId, cb);
    }
    return cb;
  }, [registerVideoEl]);

  useEffect(() => {
    if (playingRef.current || exportModeRef.current) return undefined;
    if (!videoClipsRef.current.length) return undefined;
    const raf = window.requestAnimationFrame(() => {
      if (!playingRef.current && !exportModeRef.current) syncPreviewToTime(timelineTimeRef.current);
    });
    return () => window.cancelAnimationFrame(raf);
  }, [videoClips, projectAspect, videoAssets]);

  useEffect(() => {
    dubHearRef.current = dubHear;
    if (dubStateRef.current === 'recording' && monitorGainRef.current) {
      try { monitorGainRef.current.gain.value = dubHear ? 1 : 0; } catch { /* ignore */ }
    }
  }, [dubHear]);

  /* ------------------------------------------------------------ lifecycle */

  useEffect(() => {
    if (!exportResult || !exportResult.url) return undefined;
    const url = exportResult.url;
    return () => URL.revokeObjectURL(url);
  }, [exportResult]);

  useEffect(() => {
    const live = new Set(cutResults.map(r => r.url));
    cutResultUrlsRef.current.forEach(u => {
      if (!live.has(u)) {
        try { URL.revokeObjectURL(u); } catch { /* ignore */ }
      }
    });
    cutResultUrlsRef.current = live;
  }, [cutResults]);

  useEffect(() => {
    return () => {
      window.clearTimeout(toastTimerRef.current);
      if (dragCleanupRef.current) dragCleanupRef.current();
      if (exportAbortRef.current) {
        exportAbortRef.current.cancelled = true;
        try { exportAbortRef.current.finish?.(); } catch { /* ignore */ }
      }
      window.clearInterval(dubCountdownTimerRef.current);
      window.clearInterval(dubElapsedTimerRef.current);
      const dict = dictationRef.current;
      if (dict) {
        dict.stopped = true;
        if (dict.timer) window.clearTimeout(dict.timer);
        try { dict.rec.onresult = null; dict.rec.onerror = null; dict.rec.onend = null; dict.rec.abort(); } catch { /* ignore */ }
        dictationRef.current = null;
      }
      disconnectDubCapture();
      stopMicStream();
      playingRef.current = false;
      window.cancelAnimationFrame(playRafRef.current);
      videoElsRef.current.forEach(el => { try { el.pause(); } catch { /* ignore */ } });
      stopScheduledSources(previewSchedRef.current);
      if (exportModeRef.current) stopScheduledSources(exportModeRef.current.scheduled);
      videoAssetsRef.current.forEach(a => { if (a.url) URL.revokeObjectURL(a.url); });
      cutResultUrlsRef.current.forEach(u => { try { URL.revokeObjectURL(u); } catch { /* ignore */ } });
      const cur = auditionRef.current;
      if (cur.source) {
        cur.source.onended = null;
        try { cur.source.stop(); } catch { /* ignore */ }
      }
      try {
        const closing = audioCtxRef.current?.close();
        if (closing && closing.catch) closing.catch(() => {});
      } catch { /* ignore */ }
      document.body.classList.remove('se-dragging');
    };
  }, []);

  const paintTime = useCallback((t) => {
    const dur = durationRef.current || 0;
    const safe = Number.isFinite(t) ? Math.max(0, t) : 0;
    const pct = dur > 0 ? clamp(safe / dur, 0, 1) * 100 : 0;
    if (playheadRef.current) {
      playheadRef.current.style.left = `clamp(0px, calc(${pct}% - 1px), calc(100% - 2px))`;
      playheadRef.current.classList.toggle('at-start', pct <= 0.2);
      playheadRef.current.classList.toggle('at-end', pct >= 99.8);
    }
    if (curTimeRef.current) curTimeRef.current.textContent = formatTime(safe, 1);
  }, []);

  /* ---------------------------------------------------------------- toast */

  function showToast(message, type = 'info') {
    window.clearTimeout(toastTimerRef.current);
    setToast({ message, type, key: Date.now() });
    toastTimerRef.current = window.setTimeout(() => setToast(null), 3600);
  }

  /* ---------------------------------------------------------------- audio */

  function ensureAudioGraph() {
    if (audioCtxRef.current) return audioCtxRef.current;
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) {
      showToast('Web Audio is not supported in this browser.', 'error');
      return null;
    }
    const ctx = new Ctx();
    audioCtxRef.current = ctx;
    ensurePitchWorklet(ctx);
    try {
      const orig = ctx.createGain();
      orig.gain.value = videoMutedRef.current ? 0 : videoVolumeRef.current;
      origGainRef.current = orig;
      const monitor = ctx.createGain();
      monitor.gain.value = 1;
      monitorGainRef.current = monitor;
      orig.connect(monitor);
      monitor.connect(ctx.destination);
      const exportDest = ctx.createMediaStreamDestination();
      exportDestRef.current = exportDest;
      orig.connect(exportDest);
      videoElsRef.current.forEach((el, assetId) => {
        if (videoAudioRef.current.has(assetId)) return;
        try {
          const source = ctx.createMediaElementSource(el);
          source.connect(orig);
          videoAudioRef.current.set(assetId, source);
        } catch { /* ignore */ }
      });
    } catch {
      // If element sources cannot be created, native media audio still works.
    }
    return ctx;
  }

  function applyOrigGain() {
    const g = origGainRef.current;
    if (!g) return;
    const val = videoMutedRef.current ? 0 : videoVolumeRef.current;
    try { g.gain.value = val; } catch { /* ignore */ }
  }

  function handleToggleMute() {
    if (locked) return;
    const next = !videoMutedRef.current;
    videoMutedRef.current = next;
    setVideoMuted(next);
    applyOrigGain();
    showToast(next ? 'Original video audio muted.' : 'Original video audio unmuted.', 'info');
  }

  function handleVideoVolumeChange(value) {
    if (locked) return;
    const safe = Number(clamp(Number.isFinite(value) ? value : 1, 0, 2).toFixed(2));
    videoVolumeRef.current = safe;
    setVideoVolume(safe);
    applyOrigGain();
  }

  function stopPreviewSources() {
    stopScheduledSources(previewSchedRef.current);
  }

  function stopAudition(clearState = true) {
    auditionSeqRef.current += 1;
    const cur = auditionRef.current;
    if (cur.source) {
      cur.source.onended = null;
      try { cur.source.stop(); } catch { /* ignore */ }
      try { cur.source.disconnect(); } catch { /* ignore */ }
    }
    auditionRef.current = { source: null, id: null };
    if (clearState) setAuditionId(null);
  }

  async function handleAudition(sfxId) {
    if (locked) return;
    if (auditionRef.current.id === sfxId) {
      stopAudition();
      return;
    }
    stopAudition();
    const seq = auditionSeqRef.current;
    auditionRef.current = { source: null, id: sfxId };
    setAuditionId(sfxId);
    const ctx = ensureAudioGraph();
    if (!ctx) {
      auditionRef.current = { source: null, id: null };
      setAuditionId(null);
      return;
    }
    if (ctx.state !== 'running') {
      try { await ctx.resume(); } catch { /* ignore */ }
    }
    let buffer;
    try {
      buffer = buffersRef.current.get(sfxId) || await getSfxBuffer(sfxId);
      buffersRef.current.set(sfxId, buffer);
    } catch {
      if (seq === auditionSeqRef.current) {
        auditionRef.current = { source: null, id: null };
        setAuditionId(null);
        showToast('Could not preview that sound.', 'error');
      }
      return;
    }
    if (seq !== auditionSeqRef.current) return;
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    const gain = ctx.createGain();
    gain.gain.value = 0.9;
    src.connect(gain);
    gain.connect(monitorGainRef.current || ctx.destination);
    src.onended = () => {
      if (auditionRef.current.source === src) {
        auditionRef.current = { source: null, id: null };
        auditionSeqRef.current += 1;
        setAuditionId(null);
      }
    };
    auditionRef.current = { source: src, id: sfxId };
    try {
      src.start();
    } catch {
      auditionRef.current = { source: null, id: null };
      setAuditionId(null);
    }
  }

  /* Schedules audio clips that start inside a short lookahead window and
     cleans up ones that have ended. Used by both preview and export clocks. */
  function scheduleAudioWindow(t, map, dest) {
    const ctx = audioCtxRef.current;
    if (!ctx || !dest || !map) return;
    const list = clipsRef.current;
    const ids = new Set(list.map(c => c.id));
    map.forEach((src, id) => {
      if (ids.has(id)) return;
      try { src.stop(); } catch { /* ignore */ }
      try { src.disconnect(); } catch { /* ignore */ }
      map.delete(id);
    });
    const lookahead = 0.2;
    const duckSources = list
      .filter(c => c.duckSource && c.start + c.duration > t + 0.01)
      .map(c => ({ id: c.id, start: c.start, end: c.start + c.duration }));
    for (const clip of list) {
      const end = clip.start + clip.duration;
      if (end <= t + 0.01) {
        const done = map.get(clip.id);
        if (done) {
          // Let echo / reverb tails ring out briefly after the clip ends.
          if (ctx.currentTime < (done.ringUntil || 0)) continue;
          try { done.stop(); } catch { /* ignore */ }
          try { done.disconnect(); } catch { /* ignore */ }
          map.delete(clip.id);
        }
        continue;
      }
      if (clip.start > t + lookahead || map.has(clip.id)) continue;
      const buffer = buffersRef.current.get(clip.sfxId);
      if (!buffer) continue;
      const when = ctx.currentTime + 0.015 + Math.max(0, clip.start - t);
      const duckRanges = clip.duckSource ? [] : duckSources.filter(r => r.id !== clip.id);
      const src = scheduleClipPlayback(ctx, clip, buffer, { when, fromTime: t, dest, duckRanges });
      if (src) map.set(clip.id, src);
    }
  }

  function reschedulePreviewIfPlaying() {
    if (!playingRef.current || exportModeRef.current) return;
    stopScheduledSources(previewSchedRef.current);
  }

  function scheduleClipNow() {
    reschedulePreviewIfPlaying();
  }

  /* ---------------------------------------------------- video timeline player */

  function pauseAllVideoEls() {
    videoElsRef.current.forEach(el => {
      if (!el.paused) { try { el.pause(); } catch { /* ignore */ } }
    });
  }

  function seekVideoEl(el, target) {
    return new Promise(resolve => {
      let done = false;
      const finish = () => {
        if (done) return;
        done = true;
        window.clearTimeout(timer);
        el.removeEventListener('seeked', finish);
        el.removeEventListener('loadeddata', finish);
        resolve();
      };
      const timer = window.setTimeout(finish, 700);
      el.addEventListener('seeked', finish, { once: true });
      el.addEventListener('loadeddata', finish, { once: true });
      try { el.currentTime = target; } catch { finish(); }
    });
  }

  function preloadNextVideoClip(index) {
    const next = videoClipsRef.current[index + 1];
    if (!next || activeAssetIdRef.current === next.assetId) return;
    const el = videoElsRef.current.get(next.assetId);
    if (!el) return;
    if (Math.abs(el.currentTime - next.in) > 0.05 || el.readyState < 2) {
      try {
        el.pause();
        el.currentTime = next.in;
      } catch { /* ignore */ }
    }
  }

  async function switchActiveVideoClip(loc, t, token, autoplay) {
    const clip = loc.clip;
    activeClipIdRef.current = clip.id;
    const el = videoElsRef.current.get(clip.assetId);
    if (!el) return;
    const rate = clamp(Number(clip.speed || 1), 0.25, 4);
    try { el.playbackRate = rate; } catch { /* ignore */ }
    const target = clipSourceTime(clip, loc.local);
    const sameAsset = activeAssetIdRef.current === clip.assetId;
    if (!autoplay) {
      activeAssetIdRef.current = clip.assetId;
      if (!el.paused) { try { el.pause(); } catch { /* ignore */ } }
      if (Math.abs(el.currentTime - target) > 0.015) {
        try { el.currentTime = target; } catch { /* ignore */ }
      }
      return;
    }
    const drift = Math.abs(el.currentTime - target);
    videoElsRef.current.forEach((other, aid) => {
      if (aid !== clip.assetId && !other.paused) {
        try { other.pause(); } catch { /* ignore */ }
      }
    });
    activeAssetIdRef.current = clip.assetId;
    if (sameAsset && !el.paused && drift < 0.25) {
      preloadNextVideoClip(loc.index);
      return;
    }
    try {
      // The timeline clock always runs on real wall time; seek/play run in the
      // background and the tick loop corrects drift, so playback and export
      // stay in sync even if starting a source takes a moment.
      if (drift > 0.04 || el.readyState < 2) {
        try { el.currentTime = target; } catch { /* ignore */ }
      }
      if (el.paused) await el.play();
      if (token !== switchTokenRef.current) return;
      if (!playingRef.current) {
        try { el.pause(); } catch { /* ignore */ }
        return;
      }
      preloadNextVideoClip(loc.index);
    } catch { /* play may be rejected if another switch took over */ }
  }

  function getVideoDrawOpts(t) {
    const adj = videoAdjustmentsRef.current || normalizeVideoAdjustments({});
    const total = durationRef.current || totalVideoDuration(videoClipsRef.current) || 0;
    let fadeAlpha = 0;
    const fi = Number(adj.fadeIn || 0);
    const fo = Number(adj.fadeOut || 0);
    if (fi > 0 && t < fi) fadeAlpha = Math.max(fadeAlpha, 1 - (t / fi));
    if (fo > 0 && total > 0 && t > total - fo) fadeAlpha = Math.max(fadeAlpha, (t - (total - fo)) / fo);
    const bg = chromaBgRef.current || { type:'transparent', color:'#000000', imageSrc:'' };
    return {
      filter: videoFilterCss(adj),
      textOverlay: textOverlayRef.current,
      vfxOverlays: vfxOverlaysRef.current,
      captions: captionsRef.current,
      chromaKey: chromaKeyRef.current,
      chromaBg: { type: bg.type, color: bg.color, imageEl: chromaBgImageRef.current },
      particleEffect: particleEffectRef.current,
      imageCache: vfxImageCacheRef.current,
      vignette: adj.vignette || 0,
      time: t,
      fadeAlpha,
    };
  }

  function drawPreviewAt(t) {
    const canvas = previewCanvasRef.current;
    if (!canvas) return;
    const c2d = canvas.getContext('2d');
    if (!c2d) return;
    const clips = videoClipsRef.current;
    if (!clips.length) {
      c2d.fillStyle = '#000';
      c2d.fillRect(0, 0, canvas.width, canvas.height);
      return;
    }
    const total = totalVideoDuration(clips);
    const loc = locateVideoClip(clips, Math.min(t, Math.max(0, total - 0.001)));
    if (!loc) return;
    const el = videoElsRef.current.get(loc.clip.assetId);
    if (el && el.readyState >= 2) {
      drawVideoFrame(c2d, canvas.width, canvas.height, el, loc.clip, getVideoDrawOpts(t));
    }
  }

  function syncPreviewToTime(t) {
    const clips = videoClipsRef.current;
    if (!clips.length) {
      drawPreviewAt(0);
      return;
    }
    const total = totalVideoDuration(clips);
    const safe = clamp(t, 0, total);
    const loc = locateVideoClip(clips, Math.min(safe, Math.max(0, total - 0.001)));
    if (!loc) {
      drawPreviewAt(safe);
      return;
    }
    const clip = loc.clip;
    activeClipIdRef.current = clip.id;
    activeAssetIdRef.current = clip.assetId;
    videoElsRef.current.forEach((node, aid) => {
      if (aid !== clip.assetId && !node.paused) {
        try { node.pause(); } catch { /* ignore */ }
      }
    });
    const el = videoElsRef.current.get(clip.assetId);
    if (!el) {
      drawPreviewAt(safe);
      return;
    }
    if (!el.paused) { try { el.pause(); } catch { /* ignore */ } }
    const target = clipSourceTime(clip, loc.local);
    try { el.playbackRate = clamp(Number(clip.speed || 1), 0.25, 4); } catch { /* ignore */ }
    const redraw = () => {
      if (!playingRef.current && !exportModeRef.current) drawPreviewAt(timelineTimeRef.current);
    };
    if (Math.abs(el.currentTime - target) > 0.02) {
      try { el.currentTime = target; } catch { /* ignore */ }
      el.addEventListener('seeked', redraw, { once: true });
      el.addEventListener('loadeddata', redraw, { once: true });
    } else if (el.readyState >= 2) {
      window.requestAnimationFrame(redraw);
    } else {
      el.addEventListener('loadeddata', redraw, { once: true });
    }
    drawPreviewAt(safe);
  }

  function tickTimeline(now) {
    if (!playingRef.current) return;
    const dur = durationRef.current || 0;
    const mode = exportModeRef.current;
    const rangeEnd = mode ? Math.min(dur, mode.rangeEnd) : dur;
    // Advance by real wall-clock time (with a generous cap for stalls) so slow
    // frames on large canvases never make real-time exports play in slow motion.
    const maxDt = mode ? 1.5 : 0.5;
    const dt = Math.min(maxDt, Math.max(0, (now - lastFrameMsRef.current) / 1000));
    lastFrameMsRef.current = now;
    const t = Math.min(rangeEnd, timelineTimeRef.current + dt);
    timelineTimeRef.current = t;
    paintTime(t);

    const clips = videoClipsRef.current;
    const loc = locateVideoClip(clips, Math.min(t, Math.max(0, rangeEnd - 0.0005)));
    if (loc) {
      if (loc.clip.id !== activeClipIdRef.current) {
        const token = ++switchTokenRef.current;
        switchActiveVideoClip(loc, t, token, true);
      }
      const el = videoElsRef.current.get(loc.clip.assetId);
      if (el && el.readyState >= 2) {
        if (!el.paused) {
          const expected = clipSourceTime(loc.clip, t - loc.start);
          if (Math.abs(el.currentTime - expected) > (mode ? 0.14 : 0.28)) {
            try { el.currentTime = expected; } catch { /* ignore */ }
          }
        }
        const drawOpts = getVideoDrawOpts(t);
        if (mode) {
          drawVideoFrame(mode.c2d, mode.canvas.width, mode.canvas.height, el, loc.clip, drawOpts);
        } else {
          // Only paint the preview canvas while previewing; the export has its
          // own canvas, and skipping this halves canvas work during recording.
          const pcanvas = previewCanvasRef.current;
          if (pcanvas) {
            const p2d = pcanvas.getContext('2d');
            if (p2d) drawVideoFrame(p2d, pcanvas.width, pcanvas.height, el, loc.clip, drawOpts);
          }
        }
      }
    }
    const ctx = audioCtxRef.current;
    if (mode) {
      if (ctx) scheduleAudioWindow(t, mode.scheduled, mode.sfxBus);
      if (mode.onProgress) {
        const span = Math.max(0.001, mode.rangeEnd - mode.rangeStart);
        mode.onProgress(clamp((t - mode.rangeStart) / span, 0, 1));
      }
    } else if (ctx) {
      scheduleAudioWindow(t, previewSchedRef.current, monitorGainRef.current || ctx.destination);
    }

    if (t >= rangeEnd - 0.0005) {
      timelineTimeRef.current = rangeEnd;
      paintTime(rangeEnd);
      playingRef.current = false;
      if (playRafRef.current) {
        window.cancelAnimationFrame(playRafRef.current);
        playRafRef.current = 0;
      }
      activeClipIdRef.current = null;
      pauseAllVideoEls();
      if (mode) {
        stopScheduledSources(mode.scheduled);
        if (mode.onEnd) mode.onEnd();
      } else {
        stopScheduledSources(previewSchedRef.current);
        setIsPlaying(false);
        if (dubStateRef.current === 'recording') stopDubbing(false);
      }
      return;
    }
    playRafRef.current = window.requestAnimationFrame(tickTimeline);
  }

  function stopTimelinePlayback(draw = true) {
    playingRef.current = false;
    switchTokenRef.current += 1;
    if (playRafRef.current) {
      window.cancelAnimationFrame(playRafRef.current);
      playRafRef.current = 0;
    }
    activeClipIdRef.current = null;
    pauseAllVideoEls();
    stopScheduledSources(previewSchedRef.current);
    setIsPlaying(false);
    if (draw && !exportModeRef.current) syncPreviewToTime(timelineTimeRef.current);
  }

  function beginTimelinePlayback({ resetIfAtEnd = true } = {}) {
    const clips = videoClipsRef.current;
    const total = clips.length ? totalVideoDuration(clips) : (durationRef.current || audioProjectDurationRef.current || 0);
    if (!clips.length && total > 0 && !durationRef.current) durationRef.current = total;
    if (!total || playingRef.current) return;
    if (resetIfAtEnd && timelineTimeRef.current >= total - 0.03) {
      timelineTimeRef.current = 0;
      paintTime(0);
    }
    stopScheduledSources(previewSchedRef.current);
    activeClipIdRef.current = null;
    activeAssetIdRef.current = null;
    switchTokenRef.current += 1;
    playingRef.current = true;
    setIsPlaying(true);
    lastFrameMsRef.current = performance.now();
    const t0 = timelineTimeRef.current;
    const loc = clips.length ? locateVideoClip(clips, Math.min(t0, Math.max(0, total - 0.001))) : null;
    if (loc) {
      const token = ++switchTokenRef.current;
      switchActiveVideoClip(loc, t0, token, true);
    }
    playRafRef.current = window.requestAnimationFrame(tickTimeline);
  }

  /* ------------------------------------------------------------- playback */

  async function handlePlayPause() {
    const dur = durationRef.current || audioProjectDurationRef.current || 0;
    if (!dur || locked) return;
    if (!durationRef.current) durationRef.current = dur;
    if (playingRef.current) {
      stopTimelinePlayback(true);
      return;
    }
    stopAudition();
    const ctx = ensureAudioGraph();
    if (ctx && ctx.state !== 'running') {
      try {
        const p = ctx.resume();
        if (p && p.catch) p.catch(() => {});
      } catch { /* ignore */ }
    }
    if (ctx) await ensurePitchWorklet(ctx);
    beginTimelinePlayback();
  }

  function seekTo(t) {
    const dur = durationRef.current || audioProjectDurationRef.current || 0;
    if (!dur || locked) return;
    if (!durationRef.current) durationRef.current = dur;
    if (playingRef.current) stopTimelinePlayback(false);
    stopScheduledSources(previewSchedRef.current);
    const safe = clamp(t, 0, dur);
    timelineTimeRef.current = safe;
    paintTime(safe);
    syncPreviewToTime(safe);
  }

  /* -------------------------------------------------------------- effects */

  function getDef(id) {
    const asset = customRef.current.find(a => a.id === id);
    if (asset) return customAssetDef(asset);
    return SFX_MAP[id] || null;
  }

  function commitCustomAssets(next) {
    customRef.current = next;
    setCustomAssets(next);
  }

  function clipMaxDuration(clip) {
    const dur = durationRef.current || 0;
    if (clip.loop) return Math.max(MIN_CLIP, dur - clip.start);
    const buffer = buffersRef.current.get(clip.sfxId);
    const def = getDef(clip.sfxId);
    const sourceDur = buffer ? buffer.duration : (def ? def.duration : clip.duration + (clip.offset || 0));
    const rate = voiceRate(clip.voiceFx || DEFAULT_VOICE_FX);
    const available = Math.max(0, sourceDur - (clip.offset || 0)) / rate;
    return Math.max(MIN_CLIP, Math.min(available, dur - clip.start));
  }

  function getAudioSourceInfo(clip) {
    const buffer = buffersRef.current.get(clip.sfxId);
    const def = getDef(clip.sfxId);
    const rate = voiceRate(clip.voiceFx || DEFAULT_VOICE_FX);
    const sourceDur = buffer ? buffer.duration : (def ? def.duration : 0);
    const room = Math.max(0, (durationRef.current || 0) - clip.start);
    return { buffer, def, rate, sourceDur, room };
  }

  function updateAudioClipSourceTrim(id, { sourceStart, sourceEnd }) {
    if (locked) return;
    setClips(prev => prev.map(c => {
      if (c.id !== id || c.loop) return c;
      const { rate, sourceDur, room } = getAudioSourceInfo(c);
      if (!(sourceDur > 0.01) || room < MIN_CLIP) return c;
      const oldStart = clamp(c.offset || 0, 0, sourceDur);
      const minSrcLen = Math.min(sourceDur, MIN_CLIP * rate);
      const oldEnd = clamp(
        oldStart + c.duration * rate,
        Math.min(sourceDur, oldStart + minSrcLen),
        sourceDur
      );
      let nextStart = oldStart;
      let nextEnd = oldEnd;
      if (sourceStart != null) {
        const minStart = Math.max(0, oldEnd - room * rate);
        const maxStart = Math.max(minStart, oldEnd - minSrcLen);
        nextStart = clamp(sourceStart, minStart, maxStart);
        nextEnd = oldEnd;
      } else if (sourceEnd != null) {
        const minEnd = Math.min(sourceDur, oldStart + minSrcLen);
        const maxEnd = Math.max(minEnd, Math.min(sourceDur, oldStart + room * rate));
        nextEnd = clamp(sourceEnd, minEnd, maxEnd);
        nextStart = oldStart;
      }
      const nextDur = Number(clamp((nextEnd - nextStart) / rate, MIN_CLIP, Math.max(MIN_CLIP, room)).toFixed(3));
      if (Math.abs(nextStart - oldStart) < 0.0005 && Math.abs(nextDur - c.duration) < 0.0005) return c;
      let fadeIn = Math.min(c.fadeIn || 0, nextDur);
      let fadeOut = Math.min(c.fadeOut || 0, nextDur);
      if (fadeIn + fadeOut > nextDur) fadeOut = Math.max(0, nextDur - fadeIn);
      return {
        ...c,
        offset: Number(nextStart.toFixed(3)),
        duration: nextDur,
        fadeIn: Number(fadeIn.toFixed(2)),
        fadeOut: Number(fadeOut.toFixed(2)),
      };
    }));
  }

  async function addEffect(sfxId) {
    if (exporting) {
      showToast('Wait for the export to finish before editing.', 'info');
      return;
    }
    if (dubActive) {
      showToast('Finish or cancel the voiceover first.', 'info');
      return;
    }
    const dur = durationRef.current;
    if (!dur) {
      showToast('Upload a video or audio file first.', 'info');
      return;
    }
    const def = getDef(sfxId);
    if (!def) return;
    const rawStart = clamp(timelineTimeRef.current || 0, 0, Math.max(0, dur - MIN_CLIP));
    if (!buffersRef.current.has(sfxId)) {
      if (!SFX_MAP[sfxId]) {
        showToast('That audio asset is no longer available.', 'error');
        return;
      }
      try {
        const buffer = await getSfxBuffer(sfxId);
        buffersRef.current.set(sfxId, buffer);
      } catch {
        showToast('Could not load this sound effect.', 'error');
        return;
      }
    }
    const buffer = buffersRef.current.get(sfxId);
    const sourceDur = buffer ? buffer.duration : def.duration;
    const start = Math.min(rawStart, Math.max(0, dur - MIN_CLIP));
    const clipDuration = Math.max(MIN_CLIP, Math.min(sourceDur, dur - start));
    const clip = {
      id: nextClipId(),
      sfxId,
      start: Number(start.toFixed(3)),
      offset: 0,
      duration: Number(clipDuration.toFixed(3)),
      gain: 1,
      fadeIn: 0,
      fadeOut: 0,
      loop: false,
      duckSource: def.kind === 'voice',
    };
    setClips(prev => [...prev, clip]);
    setSelectedId(clip.id);
    setSelectedVideoClipId(null);
    scheduleClipNow();
    showToast(`${def.name} added at ${formatTime(start, 1)}`, 'success');
  }

  function deleteClip(id) {
    if (locked) return;
    setClips(prev => prev.filter(c => c.id !== id));
    setSelectedId(sel => (sel === id ? null : sel));
    reschedulePreviewIfPlaying();
  }

  function clearClips() {
    if (locked) return;
    clipsRef.current = [];
    setClips([]);
    setSelectedId(null);
    setAudioRange(null);
    setAudioTrimOpen(false);
    reschedulePreviewIfPlaying();
    showToast('Audio timeline cleared.', 'info');
  }

  function setClipStart(id, value) {
    if (locked) return;
    setClips(prev => prev.map(c => {
      if (c.id !== id) return c;
      const maxStart = Math.max(0, durationRef.current - c.duration);
      return { ...c, start: Number(clamp(value, 0, maxStart).toFixed(3)) };
    }));
    reschedulePreviewIfPlaying();
  }

  function setClipDuration(id, value) {
    if (locked) return;
    setClips(prev => prev.map(c => {
      if (c.id !== id) return c;
      const maxLen = clipMaxDuration(c);
      const nextDur = Number(clamp(value, MIN_CLIP, maxLen).toFixed(3));
      let fadeIn = Math.min(c.fadeIn || 0, nextDur);
      let fadeOut = Math.min(c.fadeOut || 0, nextDur);
      if (fadeIn + fadeOut > nextDur) fadeOut = Math.max(0, nextDur - fadeIn);
      return {
        ...c,
        duration: nextDur,
        fadeIn: Number(fadeIn.toFixed(2)),
        fadeOut: Number(fadeOut.toFixed(2)),
      };
    }));
    reschedulePreviewIfPlaying();
  }

  function setClipGain(id, value) {
    if (locked) return;
    setClips(prev => prev.map(c => (
      c.id === id ? { ...c, gain: Number(clamp(value, 0, 2).toFixed(2)) } : c
    )));
    reschedulePreviewIfPlaying();
  }

  function setClipFade(id, field, value) {
    if (locked) return;
    setClips(prev => prev.map(c => {
      if (c.id !== id) return c;
      const maxFade = Math.min(3, c.duration);
      const val = Number(clamp(Number.isFinite(value) ? value : 0, 0, maxFade).toFixed(2));
      let fadeIn = c.fadeIn || 0;
      let fadeOut = c.fadeOut || 0;
      if (field === 'fadeIn') {
        fadeIn = val;
        if (fadeIn + fadeOut > c.duration) fadeOut = Math.max(0, c.duration - fadeIn);
      } else {
        fadeOut = val;
        if (fadeIn + fadeOut > c.duration) fadeIn = Math.max(0, c.duration - fadeOut);
      }
      return {
        ...c,
        fadeIn: Number(fadeIn.toFixed(2)),
        fadeOut: Number(fadeOut.toFixed(2)),
      };
    }));
    reschedulePreviewIfPlaying();
  }

  function setClipDuckSource(id, value) {
    if (locked) return;
    setClips(prev => prev.map(c => c.id === id ? { ...c, duckSource: Boolean(value) } : c));
    reschedulePreviewIfPlaying();
  }

  function normalizeClipLevel(id) {
    if (locked) return;
    const clip = clipsRef.current.find(c => c.id === id);
    const buffer = clip && buffersRef.current.get(clip.sfxId);
    if (!clip || !buffer) {
      showToast('Audio is not ready yet — play or add the clip first.', 'info');
      return;
    }
    const rate = voiceRate(clip.voiceFx || DEFAULT_VOICE_FX);
    const sr = buffer.sampleRate || 44100;
    const startSec = Math.max(0, clip.offset || 0);
    const endSec = Math.min(buffer.duration, startSec + (clip.duration || 0) * rate);
    if (endSec <= startSec) return;
    const s0 = Math.floor(startSec * sr);
    const s1 = Math.min(buffer.length, Math.ceil(endSec * sr));
    const total = Math.max(1, s1 - s0);
    const stride = Math.max(1, Math.floor(total / 120000));
    let sumSq = 0;
    let count = 0;
    let peak = 0;
    for (let ch = 0; ch < buffer.numberOfChannels; ch += 1) {
      const data = buffer.getChannelData(ch);
      for (let i = s0; i < s1; i += stride) {
        const v = data[i];
        const a = Math.abs(v);
        if (a > peak) peak = a;
        sumSq += v * v;
        count += 1;
      }
    }
    if (count === 0 || peak < 0.0005) {
      showToast('That clip is silent — nothing to normalize.', 'info');
      return;
    }
    const rms = Math.sqrt(sumSq / count);
    const targetRms = 0.12; // roughly -18 dBFS speech level
    const maxGainByPeak = 0.96 / peak;
    const nextGain = Number(clamp(Math.min(targetRms / Math.max(rms, 0.0001), maxGainByPeak), 0.05, 2).toFixed(2));
    setClips(prev => prev.map(c => (c.id === id ? { ...c, gain: nextGain } : c)));
    reschedulePreviewIfPlaying();
    showToast(`Level matched to ${Math.round(nextGain * 100)}% clip volume.`, 'success');
  }

  function saveSelectedVoicePreset() {
    if (locked || !selectedClip || !selectedClipFx) return;
    const fallback = selectedFxPreset ? selectedFxPreset.name : 'My voice';
    let raw = '';
    try {
      raw = window.prompt('Name this voice preset:', fallback) || '';
    } catch {
      raw = fallback;
    }
    const name = raw.trim().slice(0, 28);
    if (!name) return;
    const item = {
      id: `user-${Date.now().toString(36)}`,
      name,
      color: '#22d3ee',
      defaults: normalizeVoiceFx(selectedClipFx),
    };
    setSavedVoicePresets(prev => {
      const next = [...prev, item];
      persistSavedVoicePresets(next);
      return next;
    });
    showToast(`Voice preset "${name}" saved.`, 'success');
  }

  function removeSavedVoicePreset(id) {
    if (locked) return;
    setSavedVoicePresets(prev => {
      const next = prev.filter(p => p.id !== id);
      persistSavedVoicePresets(next);
      return next;
    });
  }

  function setClipLoop(id, loop) {
    if (locked) return;
    setClips(prev => prev.map(c => {
      if (c.id !== id) return c;
      if (loop) return { ...c, loop: true };
      const buffer = buffersRef.current.get(c.sfxId);
      const rate = voiceRate(c.voiceFx || DEFAULT_VOICE_FX);
      const maxLen = buffer
        ? Math.max(MIN_CLIP, Math.min(c.duration, Math.max(0, buffer.duration - (c.offset || 0)) / rate))
        : c.duration;
      const nextDur = Number(clamp(maxLen, MIN_CLIP, c.duration).toFixed(3));
      let fadeIn = Math.min(c.fadeIn || 0, nextDur);
      let fadeOut = Math.min(c.fadeOut || 0, nextDur);
      if (fadeIn + fadeOut > nextDur) fadeOut = Math.max(0, nextDur - fadeIn);
      return {
        ...c,
        loop: false,
        duration: nextDur,
        fadeIn: Number(fadeIn.toFixed(2)),
        fadeOut: Number(fadeOut.toFixed(2)),
      };
    }));
    reschedulePreviewIfPlaying();
  }

  function setClipVoiceFx(id, patch) {
    if (locked) return;
    const audioOnly = videoClipsRef.current.length === 0;
    let extendTo = 0;
    setClips(prev => prev.map(c => {
      if (c.id !== id) return c;
      const oldFx = normalizeVoiceFx(c.voiceFx);
      const nextFx = normalizeVoiceFx({ ...oldFx, ...patch });
      const oldRate = voiceRate(oldFx);
      const newRate = voiceRate(nextFx);
      let duration = c.duration;
      let fadeIn = c.fadeIn || 0;
      let fadeOut = c.fadeOut || 0;
      // Pitch uses tape-style speed change. Keep the same slice of source audio
      // by scaling timeline length, clamped to the source and timeline room.
      if (!c.loop && Math.abs(newRate - oldRate) > 0.0001) {
        const buffer = buffersRef.current.get(c.sfxId);
        let desired = c.duration * (oldRate / newRate);
        if (buffer) {
          const sourceRemain = Math.max(0, buffer.duration - (c.offset || 0));
          desired = Math.min(desired, sourceRemain / newRate);
        }
        const room = audioOnly
          ? Math.max(MIN_CLIP, desired)
          : Math.max(MIN_CLIP, (durationRef.current || 0) - c.start);
        duration = Number(clamp(desired, MIN_CLIP, room).toFixed(3));
        fadeIn = Math.min(fadeIn, duration);
        fadeOut = Math.min(fadeOut, duration);
        if (fadeIn + fadeOut > duration) fadeOut = Math.max(0, duration - fadeIn);
      }
      if (audioOnly) extendTo = Math.max(extendTo, c.start + duration);
      return {
        ...c,
        duration,
        fadeIn: Number(fadeIn.toFixed(2)),
        fadeOut: Number(fadeOut.toFixed(2)),
        voiceFx: isVoiceFxActive(nextFx) ? nextFx : undefined,
      };
    }));
    if (audioOnly && extendTo > (durationRef.current || 0) + 0.001) {
      const nextDur = Number(extendTo.toFixed(3));
      durationRef.current = nextDur;
      setAudioProjectDuration(nextDur);
    }
    reschedulePreviewIfPlaying();
  }

  /* --------------------------------------------------------- custom audio */

  function handleTabChange(tab) {
    setLibTab(tab);
    setQuery('');
  }

  async function addCustomAudioFiles(fileList) {
    const files = Array.from(fileList || []).filter((f) => {
      if (looksLikeAudioFile(f)) return true;
      const name = (f?.name || '').toLowerCase();
      return /\.(webm|mp4|m4v|mov|ogv)$/i.test(name); // ambiguous containers: try decoding as audio
    });
    if (!files.length) {
      showToast('Choose audio files (MP3, WAV, M4A, OGG…).', 'error');
      return;
    }
    if (exporting) {
      showToast('Wait for the export to finish before editing.', 'info');
      return;
    }
    if (dubActive) {
      showToast('Finish or cancel the voiceover first.', 'info');
      return;
    }
    let dur = durationRef.current;
    if (!dur) {
      // No project yet: start an audio-only project from the first file.
      if (files.length > 0) {
        await loadAudioProjectFile(files[0]);
        const rest = files.slice(1);
        if (rest.length) {
          // Add remaining files after project initializes.
          setTimeout(() => { addCustomAudioFiles(rest); }, 0);
        }
      } else {
        showToast('Upload a video or audio file first.', 'info');
      }
      return;
    }
    const ctx = ensureAudioGraph();
    if (!ctx) return;
    if (ctx.state !== 'running') {
      try { await ctx.resume(); } catch { /* ignore */ }
    }
    setDecodingAudio(true);
    const added = [];
    const failed = [];
    for (const file of files) {
      try {
        if (file.size > 300 * 1024 * 1024) throw new Error('file too large');
        const arr = await file.arrayBuffer();
        const buffer = await decodeAudioBuffer(ctx, arr);
        if (!buffer || !buffer.duration || buffer.duration < 0.02) throw new Error('empty audio');
        const asset = {
          id: nextAssetId(),
          name: cleanAudioName(file.name),
          kind: 'audio',
          duration: buffer.duration,
          size: file.size || 0,
          mime: file.type || '',
          createdAt: Date.now(),
        };
        buffersRef.current.set(asset.id, buffer);
        added.push(asset);
      } catch {
        failed.push(file.name || 'file');
      }
    }
    setDecodingAudio(false);
    if (!added.length) {
      showToast('Could not decode that audio. Try MP3, WAV, M4A or OGG.', 'error');
      return;
    }
    commitCustomAssets([...customRef.current, ...added]);
    setLibTab('mine');
    setQuery('');
    const maxStart = Math.max(0, dur - MIN_CLIP);
    const playhead = clamp(timelineTimeRef.current || 0, 0, maxStart);
    const vPlaying = playingRef.current && !exportModeRef.current;
    const newClips = added.map(asset => {
      const buffer = buffersRef.current.get(asset.id);
      const start = Math.min(playhead, maxStart);
      const clipDur = Math.max(MIN_CLIP, Math.min(buffer.duration, dur - start));
      return {
        id: nextClipId(),
        sfxId: asset.id,
        start: Number(start.toFixed(3)),
        offset: 0,
        duration: Number(clipDur.toFixed(3)),
        gain: 1,
        fadeIn: 0,
        fadeOut: 0,
        loop: false,
      };
    });
    setClips(prev => [...prev, ...newClips]);
    setSelectedId(newClips[0] ? newClips[0].id : null);
    setSelectedVideoClipId(null);
    // Extend audio-only project duration if needed.
    if (videoClipsRef.current.length === 0) {
      const endMax = Math.max(dur, ...newClips.map(c => c.start + c.duration));
      if (endMax > dur + 0.01) {
        const nextDur = Number(endMax.toFixed(3));
        durationRef.current = nextDur;
        setAudioProjectDuration(nextDur);
      }
    }
    if (vPlaying) reschedulePreviewIfPlaying();
    if (failed.length) {
      showToast(`${added.length} audio file${added.length === 1 ? '' : 's'} added · ${failed.length} could not be decoded (${failed[0]}).`, 'info');
    } else {
      showToast(
        added.length === 1
          ? `${added[0].name} added at ${formatTime(newClips[0].start, 1)}`
          : `${added.length} audio files added at ${formatTime(newClips[0].start, 1)}`,
        'success'
      );
    }
  }

  function handleAudioInput(e) {
    const files = e.target.files ? Array.from(e.target.files) : [];
    e.target.value = '';
    if (files.length) addCustomAudioFiles(files);
  }

  function removeCustomAsset(id) {
    if (locked) return;
    const asset = customRef.current.find(a => a.id === id);
    if (!asset) return;
    const next = customRef.current.filter(a => a.id !== id);
    commitCustomAssets(next);
    buffersRef.current.delete(id);
    const nextClips = clipsRef.current.filter(c => c.sfxId !== id);
    clipsRef.current = nextClips;
    setClips(nextClips);
    setSelectedId(sel => (nextClips.some(c => c.id === sel) ? sel : null));
    if (auditionRef.current.id === id) stopAudition();
    reschedulePreviewIfPlaying();
    showToast(`Removed "${asset.name}" from My Audio.`, 'info');
  }

  /* --------------------------------------------------------------- dubbing */

  function updateDubState(next) {
    dubStateRef.current = next;
    setDubState(next);
  }

  function clearDubTimers() {
    window.clearInterval(dubCountdownTimerRef.current);
    dubCountdownTimerRef.current = 0;
    window.clearInterval(dubElapsedTimerRef.current);
    dubElapsedTimerRef.current = 0;
  }

  function stopMicStream() {
    const stream = micStreamRef.current;
    micStreamRef.current = null;
    if (stream) {
      try { stream.getTracks().forEach(t => t.stop()); } catch { /* ignore */ }
    }
  }

  function disconnectDubCapture() {
    const cap = dubCaptureRef.current;
    cap.live = false;
    if (cap.source) { try { cap.source.disconnect(); } catch { /* ignore */ } }
    if (cap.processor) {
      try { cap.processor.onaudioprocess = null; } catch { /* ignore */ }
      try { cap.processor.disconnect(); } catch { /* ignore */ }
    }
    if (cap.sink) { try { cap.sink.disconnect(); } catch { /* ignore */ } }
    dubCaptureRef.current = { source: null, processor: null, sink: null, chunks: [], sampleRate: 0, live: false };
  }

  function restoreMonitorAfterDub() {
    if (monitorGainRef.current) {
      try { monitorGainRef.current.gain.value = monitorBeforeDubRef.current; } catch { /* ignore */ }
    }
  }

  function cancelPendingDub() {
    clearDubTimers();
    stopMicStream();
    disconnectDubCapture();
    restoreMonitorAfterDub();
    updateDubState('idle');
    setDubCountdown(0);
    setDubElapsed(0);
  }

  async function startDubbing() {
    if (exporting || dubStateRef.current !== 'idle') return;
    if (!videoClipsRef.current.length || !durationRef.current) {
      showToast('Upload a video first, then record a voiceover.', 'info');
      return;
    }
    if (typeof navigator === 'undefined' || !navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      showToast('Microphone recording is not supported in this browser.', 'error');
      return;
    }
    const ctx = ensureAudioGraph();
    if (!ctx) return;
    if (ctx.state !== 'running') {
      try { await ctx.resume(); } catch { /* ignore */ }
    }
    stopAudition();
    if (playingRef.current) stopTimelinePlayback(true);
    stopPreviewSources();
    setDubHear(false);
    dubHearRef.current = false;
    setDubElapsed(0);
    setDubCountdown(3);
    updateDubState('arming');
    let stream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
      });
    } catch (err) {
      updateDubState('idle');
      setDubCountdown(0);
      const denied = err && (err.name === 'NotAllowedError' || err.name === 'SecurityError');
      showToast(
        denied
          ? 'Microphone permission denied. Allow mic access in your browser and try again.'
          : 'No microphone available. Connect a mic and try again.',
        'error'
      );
      return;
    }
    if (dubStateRef.current !== 'arming') {
      try { stream.getTracks().forEach(t => t.stop()); } catch { /* ignore */ }
      return;
    }
    micStreamRef.current = stream;
    updateDubState('countdown');
    let left = 3;
    setDubCountdown(left);
    dubCountdownTimerRef.current = window.setInterval(() => {
      left -= 1;
      if (left <= 0) {
        window.clearInterval(dubCountdownTimerRef.current);
        dubCountdownTimerRef.current = 0;
        startRecordingNow();
      } else {
        setDubCountdown(left);
      }
    }, 1000);
  }

  async function startRecordingNow() {
    const stream = micStreamRef.current;
    if (!videoClipsRef.current.length || !stream) {
      cancelPendingDub();
      return;
    }
    const ctx = ensureAudioGraph();
    if (!ctx) {
      cancelPendingDub();
      return;
    }
    if (ctx.state !== 'running') {
      try { await ctx.resume(); } catch { /* ignore */ }
    }
    if (dubStateRef.current !== 'countdown') return;
    stopAudition();
    stopPreviewSources();
    const totalDur = durationRef.current;
    if (timelineTimeRef.current >= totalDur - 0.05) {
      timelineTimeRef.current = 0;
      paintTime(0);
    }
    syncPreviewToTime(timelineTimeRef.current);
    monitorBeforeDubRef.current = monitorGainRef.current ? monitorGainRef.current.gain.value : 1;
    if (monitorGainRef.current) {
      try { monitorGainRef.current.gain.value = dubHearRef.current ? 1 : 0; } catch { /* ignore */ }
    }
    // Raw PCM capture keeps the voiceover aligned with the video clock without
    // encoding/decoding delays.
    const source = ctx.createMediaStreamSource(stream);
    const processor = ctx.createScriptProcessor(4096, 1, 1);
    const sink = ctx.createGain();
    sink.gain.value = 0;
    const chunks = [];
    processor.onaudioprocess = (ev) => {
      const cap = dubCaptureRef.current;
      if (!cap.live || dubStateRef.current !== 'recording') return;
      const data = ev.inputBuffer.getChannelData(0);
      cap.chunks.push(new Float32Array(data));
    };
    source.connect(processor);
    processor.connect(sink);
    sink.connect(ctx.destination);
    dubCaptureRef.current = { source, processor, sink, chunks, sampleRate: ctx.sampleRate, live: false };
    updateDubState('recording');
    setDubElapsed(0);
    dubStartTimeRef.current = clamp(timelineTimeRef.current, 0, Math.max(0, totalDur - 0.01));
    beginTimelinePlayback();
    if (dubStateRef.current !== 'recording') return;
    dubCaptureRef.current.live = true;
    dubElapsedStartRef.current = performance.now();
    dubElapsedTimerRef.current = window.setInterval(() => {
      setDubElapsed((performance.now() - dubElapsedStartRef.current) / 1000);
    }, 100);
  }

  async function finishDubKeep(chunks, sampleRate, startTime) {
    try {
      const total = chunks.reduce((sum, c) => sum + c.length, 0);
      if (total < 32) throw new Error('empty recording');
      const ctx = ensureAudioGraph();
      if (!ctx) throw new Error('no audio context');
      const buffer = ctx.createBuffer(1, total, sampleRate);
      const target = buffer.getChannelData(0);
      let pos = 0;
      for (const chunk of chunks) {
        target.set(chunk, pos);
        pos += chunk.length;
      }
      const count = customRef.current.filter(a => a.kind === 'voice').length + 1;
      const asset = {
        id: nextAssetId(),
        name: `Voiceover ${count}`,
        kind: 'voice',
        duration: buffer.duration,
        size: total * 2,
        mime: 'audio/pcm',
        createdAt: Date.now(),
      };
      buffersRef.current.set(asset.id, buffer);
      commitCustomAssets([...customRef.current, asset]);
      const dur = durationRef.current || 0;
      const start = clamp(startTime, 0, Math.max(0, dur - MIN_CLIP));
      const room = Math.max(MIN_CLIP, dur - start);
      const clipDur = Number(Math.max(MIN_CLIP, Math.min(buffer.duration, room)).toFixed(3));
      const clip = {
        id: nextClipId(),
        sfxId: asset.id,
        start: Number(start.toFixed(3)),
        offset: 0,
        duration: clipDur,
        gain: 1,
        fadeIn: 0,
        fadeOut: 0,
        loop: false,
        duckSource: true,
      };
      setClips(prev => [...prev, clip]);
      setSelectedId(clip.id);
      setSelectedVideoClipId(null);
      setLibTab('mine');
      setQuery('');
      updateDubState('idle');
      showToast(`Voiceover added at ${formatTime(start, 1)}`, 'success');
    } catch {
      updateDubState('idle');
      showToast('Could not save the voiceover recording. Try again.', 'error');
    }
  }

  function stopDubbing(cancel = false) {
    const st = dubStateRef.current;
    if (st === 'idle' || st === 'processing') return;
    if (st === 'arming' || st === 'countdown') {
      cancelPendingDub();
      showToast('Dubbing cancelled.', 'info');
      return;
    }
    clearDubTimers();
    if (playingRef.current) stopTimelinePlayback(true);
    const cap = dubCaptureRef.current;
    const chunks = cap.chunks;
    const sampleRate = cap.sampleRate || (audioCtxRef.current ? audioCtxRef.current.sampleRate : 44100);
    const startTime = dubStartTimeRef.current;
    disconnectDubCapture();
    stopMicStream();
    restoreMonitorAfterDub();
    setDubElapsed(0);
    if (cancel) {
      updateDubState('idle');
      showToast('Dubbing discarded.', 'info');
      return;
    }
    updateDubState('processing');
    finishDubKeep(chunks, sampleRate, startTime);
  }

  /* ----------------------------------------------------------- clip drag */

  function clearDrag() {
    const fn = dragCleanupRef.current;
    dragCleanupRef.current = null;
    if (fn) fn();
  }

  function beginDrag(onMove, onEnd) {
    clearDrag();
    document.body.classList.add('se-dragging');
    const move = (ev) => onMove(ev);
    const end = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', end);
      window.removeEventListener('pointercancel', end);
      document.body.classList.remove('se-dragging');
      if (dragCleanupRef.current === end) dragCleanupRef.current = null;
      if (onEnd) {
        try { onEnd(); } catch { /* ignore */ }
      }
    };
    dragCleanupRef.current = end;
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', end);
    window.addEventListener('pointercancel', end);
  }

  function startMoveClip(e, clip) {
    if (locked) return;
    const content = timelineContentRef.current;
    const dur = durationRef.current;
    if (!content || !dur) return;
    if (playingRef.current) stopTimelinePlayback(true);
    const rect = content.getBoundingClientRect();
    if (!rect.width) return;
    const startX = e.clientX;
    const startSec = clip.start;
    const maxStart = Math.max(0, dur - clip.duration);
    beginDrag((ev) => {
      let next = startSec + ((ev.clientX - startX) / rect.width) * dur;
      next = Math.round(next / SNAP) * SNAP;
      next = clamp(next, 0, maxStart);
      setClips(prev => prev.map(c => (
        c.id === clip.id ? { ...c, start: Number(next.toFixed(3)) } : c
      )));
    });
  }

  function startTrimClip(e, clip) {
    if (locked) return;
    const content = timelineContentRef.current;
    const dur = durationRef.current;
    if (!content || !dur || !getDef(clip.sfxId)) return;
    const rect = content.getBoundingClientRect();
    if (!rect.width) return;
    if (playingRef.current) stopTimelinePlayback(true);
    const startX = e.clientX;
    const startDur = clip.duration;
    const maxLen = clipMaxDuration(clip);
    beginDrag((ev) => {
      let next = startDur + ((ev.clientX - startX) / rect.width) * dur;
      next = Math.round(next / SNAP) * SNAP;
      next = clamp(next, MIN_CLIP, maxLen);
      setClips(prev => prev.map(c => {
        if (c.id !== clip.id) return c;
        let fadeIn = Math.min(c.fadeIn || 0, next);
        let fadeOut = Math.min(c.fadeOut || 0, next);
        if (fadeIn + fadeOut > next) fadeOut = Math.max(0, next - fadeIn);
        return {
          ...c,
          duration: Number(next.toFixed(3)),
          fadeIn: Number(fadeIn.toFixed(2)),
          fadeOut: Number(fadeOut.toFixed(2)),
        };
      }));
    });
  }

  function startTrimClipLeft(e, clip) {
    if (locked) return;
    const content = timelineContentRef.current;
    const dur = durationRef.current;
    if (!content || !dur || !getDef(clip.sfxId)) return;
    const rect = content.getBoundingClientRect();
    if (!rect.width) return;
    if (playingRef.current) stopTimelinePlayback(true);
    const startX = e.clientX;
    const origStart = clip.start;
    const origDur = clip.duration;
    const origOffset = clip.offset || 0;
    const { rate } = getAudioSourceInfo(clip);
    const loop = Boolean(clip.loop);
    const origEnd = origStart + origDur;
    beginDrag((ev) => {
      let delta = ((ev.clientX - startX) / rect.width) * dur;
      delta = Math.round(delta / SNAP) * SNAP;
      // The clip's timeline end stays fixed while trimming from the start.
      const minStart = loop ? 0 : Math.max(0, origStart - origOffset / rate);
      const maxStart = Math.max(minStart, origEnd - MIN_CLIP);
      const nextStart = clamp(origStart + delta, minStart, maxStart);
      const actualDelta = nextStart - origStart;
      const nextDur = Number(Math.max(MIN_CLIP, origDur - actualDelta).toFixed(3));
      if (Math.abs(actualDelta) < 1e-4) return;
      setClips(prev => prev.map(c => {
        if (c.id !== clip.id) return c;
        const nextOffset = loop ? origOffset : Math.max(0, origOffset + actualDelta * rate);
        let fadeIn = Math.min(c.fadeIn || 0, nextDur);
        let fadeOut = Math.min(c.fadeOut || 0, nextDur);
        if (fadeIn + fadeOut > nextDur) fadeOut = Math.max(0, nextDur - fadeIn);
        return {
          ...c,
          start: Number(nextStart.toFixed(3)),
          offset: Number(nextOffset.toFixed(3)),
          duration: nextDur,
          fadeIn: Number(fadeIn.toFixed(2)),
          fadeOut: Number(fadeOut.toFixed(2)),
        };
      }));
    });
  }

  function setAudioClipSourceStart(id, value) {
    if (locked) return;
    updateAudioClipSourceTrim(id, { sourceStart: value });
    reschedulePreviewIfPlaying();
  }

  function setAudioClipSourceEnd(id, value) {
    if (locked) return;
    updateAudioClipSourceTrim(id, { sourceEnd: value });
    reschedulePreviewIfPlaying();
  }

  function resetAudioClipSourceTrim(id) {
    if (locked) return;
    setClips(prev => prev.map(c => {
      if (c.id !== id || c.loop) return c;
      const { rate, sourceDur, room } = getAudioSourceInfo(c);
      if (!(sourceDur > 0.01) || room < MIN_CLIP) return c;
      const sourceLen = Math.min(sourceDur, room * rate);
      const duration = Number(clamp(sourceLen / rate, MIN_CLIP, Math.max(MIN_CLIP, room)).toFixed(3));
      let fadeIn = Math.min(c.fadeIn || 0, duration);
      let fadeOut = Math.min(c.fadeOut || 0, duration);
      if (fadeIn + fadeOut > duration) fadeOut = Math.max(0, duration - fadeIn);
      return {
        ...c,
        offset: 0,
        duration,
        fadeIn: Number(fadeIn.toFixed(2)),
        fadeOut: Number(fadeOut.toFixed(2)),
      };
    }));
    reschedulePreviewIfPlaying();
    showToast('Audio trim reset.', 'info');
  }

  function startAudioSourceTrim(e, clip, edge) {
    if (locked || clip.loop) return;
    if (e.button != null && e.button !== 0) return;
    e.preventDefault();
    if (playingRef.current) stopTimelinePlayback(true);
    const track = audioTrimRef.current;
    if (!track) return;
    const rect = track.getBoundingClientRect();
    if (!rect.width) return;
    const { rate, sourceDur } = getAudioSourceInfo(clip);
    if (!(sourceDur > 0.01)) return;
    const startX = e.clientX;
    const origStart = clamp(clip.offset || 0, 0, sourceDur);
    const origEnd = origStart + clip.duration * rate;
    beginDrag((ev) => {
      const delta = ((ev.clientX - startX) / rect.width) * sourceDur;
      let snapped = Math.round(delta / SNAP) * SNAP;
      if (edge === 'start') {
        updateAudioClipSourceTrim(clip.id, { sourceStart: origStart + snapped });
      } else {
        updateAudioClipSourceTrim(clip.id, { sourceEnd: origEnd + snapped });
      }
    });
  }

  function nudgeAudioSourceTrim(clip, edge, delta) {
    if (locked || clip.loop) return;
    if (playingRef.current) stopTimelinePlayback(true);
    const { rate, sourceDur } = getAudioSourceInfo(clip);
    if (!(sourceDur > 0.01)) return;
    const start = clamp(clip.offset || 0, 0, sourceDur);
    const end = start + clip.duration * rate;
    if (edge === 'start') updateAudioClipSourceTrim(clip.id, { sourceStart: start + delta });
    else updateAudioClipSourceTrim(clip.id, { sourceEnd: end + delta });
    reschedulePreviewIfPlaying();
  }

  function switchEditMode(mode) {
    if (mode !== 'video' && mode !== 'audio' && mode !== 'vfx') return;
    if (mode === editMode) return;
    if (locked) return;
    setEditMode(mode);
    if (mode === 'audio') {
      setTrimPanelOpen(false);
      setLookPanelOpen(false);
      if (!selectedId && clipsRef.current.length) {
        setSelectedId(clipsRef.current[0].id);
        setSelectedVideoClipId(null);
      }
    } else {
      setAudioTrimOpen(false);
      setRangeMode(false);
      if (!selectedVideoClipId && videoClipsRef.current.length) {
        setSelectedVideoClipId(videoClipsRef.current[0].id);
        setSelectedId(null);
      }
    }
  }

  function makeAudioSplitPieces(clip, t) {
    const local = t - clip.start;
    if (local <= MIN_CLIP + 1e-6 || clip.duration - local <= MIN_CLIP + 1e-6) return null;
    const leftDur = Number(local.toFixed(3));
    const rightDur = Number((clip.duration - local).toFixed(3));
    if (leftDur < MIN_CLIP || rightDur < MIN_CLIP) return null;
    const rate = voiceRate(clip.voiceFx || DEFAULT_VOICE_FX);
    const buffer = buffersRef.current.get(clip.sfxId);
    const def = getDef(clip.sfxId);
    const sourceDur = buffer ? buffer.duration : (def ? def.duration : 0);
    let rightOffset = (clip.offset || 0) + local * rate;
    if (clip.loop && sourceDur > 0.01) rightOffset %= sourceDur;
    const left = {
      ...clip,
      duration: leftDur,
      fadeIn: Number(Math.min(clip.fadeIn || 0, leftDur).toFixed(2)),
      fadeOut: 0,
    };
    const right = {
      ...clip,
      id: nextClipId(),
      start: Number(t.toFixed(3)),
      offset: Number(rightOffset.toFixed(3)),
      duration: rightDur,
      fadeIn: 0,
      fadeOut: Number(Math.min(clip.fadeOut || 0, rightDur).toFixed(2)),
    };
    return [left, right];
  }

  function splitAudioClipListAt(list, t) {
    let changed = false;
    const out = [];
    for (const clip of list) {
      const pieces = makeAudioSplitPieces(clip, t);
      if (pieces) {
        out.push(...pieces);
        changed = true;
      } else {
        out.push(clip);
      }
    }
    return changed ? out : null;
  }

  function handleSplitAudio() {
    if (locked) return;
    if (playingRef.current) stopTimelinePlayback(true);
    const t = timelineTimeRef.current;
    const list = clipsRef.current;
    if (!list.length) {
      showToast('Add audio first, then split it at the playhead.', 'info');
      return;
    }
    let target = null;
    if (selectedId) {
      const sel = list.find(c => c.id === selectedId);
      if (sel && makeAudioSplitPieces(sel, t)) target = sel;
    }
    if (!target) {
      target = list.find(c => makeAudioSplitPieces(c, t)) || null;
    }
    if (!target) {
      showToast('Move the playhead inside an audio clip (not on an edge) to split it.', 'info');
      return;
    }
    const pieces = makeAudioSplitPieces(target, t);
    const idx = list.findIndex(c => c.id === target.id);
    const right = pieces[1];
    const next = [
      ...list.slice(0, idx),
      pieces[0],
      right,
      ...list.slice(idx + 1),
    ];
    clipsRef.current = next;
    setClips(next);
    setSelectedId(right.id);
    setSelectedVideoClipId(null);
    reschedulePreviewIfPlaying();
    showToast(`Audio split at ${formatTime(t, 1)}`, 'success');
  }

  function deleteSelectedAudio() {
    if (locked || !selectedId) return;
    const next = clipsRef.current.filter(c => c.id !== selectedId);
    if (next.length === clipsRef.current.length) return;
    clipsRef.current = next;
    setClips(next);
    setSelectedId(null);
    reschedulePreviewIfPlaying();
    showToast('Audio clip deleted.', 'info');
  }

  function startAudioRangeSelect(e) {
    if (locked) return;
    if (e.button != null && e.button !== 0) return;
    const content = timelineContentRef.current;
    const dur = durationRef.current;
    if (!content || !dur) return;
    const rect = content.getBoundingClientRect();
    if (!rect.width) return;
    e.preventDefault();
    if (playingRef.current) stopTimelinePlayback(true);
    const timeAt = (clientX) => clamp(((clientX - rect.left) / rect.width) * dur, 0, dur);
    const anchor = timeAt(e.clientX);
    let last = anchor;
    let moved = false;
    setSelectedId(null);
    setSelectedVideoClipId(null);
    setAudioRange({ start: anchor, end: anchor });
    beginDrag((ev) => {
      const cur = timeAt(ev.clientX);
      if (Math.abs(cur - anchor) >= 0.03) moved = true;
      last = cur;
      setAudioRange({ start: Math.min(anchor, cur), end: Math.max(anchor, cur) });
    }, () => {
      if (!moved || Math.abs(last - anchor) < 0.03) {
        setAudioRange(null);
        seekTo(anchor);
        return;
      }
      const start = Number(Math.min(anchor, last).toFixed(3));
      const end = Number(Math.max(anchor, last).toFixed(3));
      setAudioRange({ start, end });
      seekTo(start);
    });
  }

  function setAudioRangeEdge(edge, value) {
    const dur = durationRef.current || 0;
    if (!Number.isFinite(value) || dur <= 0) return;
    const v = clamp(value, 0, dur);
    setAudioRange(prev => {
      if (!prev) return prev;
      let start = edge === 'start' ? v : prev.start;
      let end = edge === 'end' ? v : prev.end;
      if (end < start) {
        if (edge === 'start') end = start;
        else start = end;
      }
      return {
        start: Number(clamp(start, 0, dur).toFixed(3)),
        end: Number(clamp(end, 0, dur).toFixed(3)),
      };
    });
  }

  function useSelectedClipForRange() {
    if (locked) return;
    const clip = clipsRef.current.find(c => c.id === selectedId);
    if (!clip) {
      showToast('Select an audio clip first.', 'info');
      return;
    }
    const dur = durationRef.current || 0;
    const start = Number(clamp(clip.start, 0, dur).toFixed(3));
    const end = Number(clamp(clip.start + clip.duration, start, dur).toFixed(3));
    if (end - start < 0.03) return;
    setAudioRange({ start, end });
    showToast('Range set from the selected audio clip.', 'info');
  }

  function splitAudioAtRange() {
    if (locked) return;
    const range = audioRange;
    if (!range || range.end - range.start < 0.03) {
      showToast('Select a range on the timeline first.', 'info');
      return;
    }
    if (playingRef.current) stopTimelinePlayback(true);
    const list = clipsRef.current;
    let next = splitAudioClipListAt(list, range.start);
    next = splitAudioClipListAt(next || list, range.end);
    if (!next) {
      showToast('No audio clip crosses the range edges.', 'info');
      return;
    }
    clipsRef.current = next;
    setClips(next);
    setSelectedId(sel => (sel && next.some(c => c.id === sel) ? sel : null));
    reschedulePreviewIfPlaying();
    showToast(`Audio split at ${formatTime(range.start, 1)} and ${formatTime(range.end, 1)}`, 'success');
  }

  function deleteAudioRange() {
    if (locked) return;
    const range = audioRange;
    if (!range || range.end - range.start < 0.03) {
      showToast('Select a range on the timeline first.', 'info');
      return;
    }
    if (playingRef.current) stopTimelinePlayback(true);
    const start = range.start;
    const end = range.end;
    const list = clipsRef.current;
    const out = [];
    let changed = false;
    for (const clip of list) {
      const cStart = clip.start;
      const cEnd = clip.start + clip.duration;
      if (cEnd <= start + 1e-4 || cStart >= end - 1e-4) {
        out.push(clip);
        continue;
      }
      changed = true;
      const rate = voiceRate(clip.voiceFx || DEFAULT_VOICE_FX);
      const buffer = buffersRef.current.get(clip.sfxId);
      const def = getDef(clip.sfxId);
      const sourceDur = buffer ? buffer.duration : (def ? def.duration : 0);
      const leftDur = Number((start - cStart).toFixed(3));
      const rightDur = Number((cEnd - end).toFixed(3));
      const keepLeft = leftDur >= MIN_CLIP;
      const keepRight = rightDur >= MIN_CLIP;
      if (keepLeft) {
        const fadeIn = Math.min(clip.fadeIn || 0, leftDur);
        const fadeOut = Math.min(clip.fadeOut || 0, leftDur);
        out.push({
          ...clip,
          duration: leftDur,
          fadeIn: Number(Math.min(fadeIn, leftDur).toFixed(2)),
          fadeOut: Number(Math.min(fadeOut, Math.max(0, leftDur - fadeIn)).toFixed(2)),
        });
      }
      if (keepRight) {
        let rightOffset = (clip.offset || 0) + (end - cStart) * rate;
        if (clip.loop && sourceDur > 0.01) rightOffset %= sourceDur;
        const fadeIn = Math.min(clip.fadeIn || 0, rightDur);
        const fadeOut = Math.min(clip.fadeOut || 0, rightDur);
        out.push({
          ...clip,
          id: keepLeft ? nextClipId() : clip.id,
          start: Number(end.toFixed(3)),
          offset: Number(rightOffset.toFixed(3)),
          duration: rightDur,
          fadeIn: Number(Math.min(fadeIn, rightDur).toFixed(2)),
          fadeOut: Number(Math.min(fadeOut, Math.max(0, rightDur - fadeIn)).toFixed(2)),
        });
      }
    }
    if (!changed) {
      showToast('No audio clips inside the selected range.', 'info');
      return;
    }
    clipsRef.current = out;
    setClips(out);
    setSelectedId(prev => (prev && out.some(c => c.id === prev) ? prev : null));
    reschedulePreviewIfPlaying();
    showToast(`Deleted ${formatTime(end - start, 1)} of audio in the selected range.`, 'info');
  }

  function clearAudioRange() {
    setAudioRange(null);
    setRangeMode(false);
  }

  function handleTimelinePointerDown(e) {
    if (locked) return;
    if (e.button != null && e.button !== 0) return;
    if (e.target.closest('button') || e.target.closest('input')) return;
    if (editMode === 'audio' && (rangeMode || e.shiftKey)) {
      startAudioRangeSelect(e);
      return;
    }
    if (e.target.closest('.se-clip') || e.target.closest('.se-vclip')) return;
    const content = timelineContentRef.current;
    const dur = durationRef.current;
    if (!content || !dur) return;
    const rect = content.getBoundingClientRect();
    if (!rect.width) return;
    setSelectedId(null);
    setSelectedVideoClipId(null);
    const timeAt = (clientX) => clamp(((clientX - rect.left) / rect.width) * dur, 0, dur);
    seekTo(timeAt(e.clientX));
    beginDrag((ev) => {
      const x = clamp(ev.clientX - rect.left, 0, rect.width);
      seekTo(Math.min((x / rect.width) * dur, Math.max(0, dur - 0.001)));
    });
  }

  /* ------------------------------------------------------ video timeline ops */

  function getVideoAsset(assetId) {
    return videoAssetsRef.current.find(a => a.id === assetId) || null;
  }

  function makeVideoClip(asset) {
    return {
      id: nextVideoClipId(),
      assetId: asset.id,
      in: 0,
      duration: Number(asset.duration.toFixed(3)),
      speed: 1,
      zoom: 1,
      offsetX: 0,
      offsetY: 0,
      rotate: 0,
      flipX: false,
      flipY: false,
    };
  }

  function clampAudioClipsToTimeline(total) {
    if (total <= 0) {
      if (clipsRef.current.length) {
        clipsRef.current = [];
        setClips([]);
        setSelectedId(null);
      }
      return;
    }
    let changed = false;
    const next = [];
    for (const c of clipsRef.current) {
      if (c.start >= total - 0.001) {
        changed = true;
        continue;
      }
      let start = c.start;
      let duration = Math.min(c.duration, total - start);
      if (duration < MIN_CLIP) {
        start = Math.max(0, Math.min(start, total - MIN_CLIP));
        duration = Math.min(c.duration, total - start);
      }
      if (duration < MIN_CLIP) {
        changed = true;
        continue;
      }
      if (Math.abs(start - c.start) > 1e-4 || Math.abs(duration - c.duration) > 1e-4) {
        changed = true;
        let fadeIn = Math.min(c.fadeIn || 0, duration);
        let fadeOut = Math.min(c.fadeOut || 0, duration);
        if (fadeIn + fadeOut > duration) fadeOut = Math.max(0, duration - fadeIn);
        next.push({
          ...c,
          start: Number(start.toFixed(3)),
          duration: Number(duration.toFixed(3)),
          fadeIn: Number(fadeIn.toFixed(2)),
          fadeOut: Number(fadeOut.toFixed(2)),
        });
      } else {
        next.push(c);
      }
    }
    if (changed) {
      clipsRef.current = next;
      setClips(next);
      setSelectedId(sel => (next.some(c => c.id === sel) ? sel : null));
      stopScheduledSources(previewSchedRef.current);
    }
  }

  function commitVideoClips(next, { selectId, seekAt, message, messageType = 'info' } = {}) {
    videoClipsRef.current = next;
    const total = totalVideoDuration(next);
    durationRef.current = total;
    setVideoClips(next);
    if (typeof seekAt === 'number') {
      timelineTimeRef.current = clamp(seekAt, 0, total);
    } else if (timelineTimeRef.current > total) {
      timelineTimeRef.current = total;
    }
    if (selectId !== undefined) setSelectedVideoClipId(selectId);
    if (selectId) setSelectedId(null);
    clampAudioClipsToTimeline(total);
    setAudioRange(prev => {
      if (!prev) return prev;
      const max = Math.max(0, total);
      const start = clamp(Math.min(prev.start, prev.end), 0, max);
      const end = clamp(Math.max(prev.start, prev.end), 0, max);
      if (end - start < 0.05) return null;
      return { start: Number(start.toFixed(3)), end: Number(end.toFixed(3)) };
    });
    paintTime(timelineTimeRef.current);
    if (message) showToast(message, messageType);
  }

  function selectVideoClip(id) {
    setSelectedVideoClipId(id);
    if (id) setSelectedId(null);
  }

  function selectAudioClip(id) {
    setSelectedId(id);
    if (id) setSelectedVideoClipId(null);
  }

  function splitVideoClipAt(t, { selectRight = true } = {}) {
    const clips = videoClipsRef.current;
    const loc = locateVideoClip(clips, t);
    if (!loc) return null;
    const { clip, index, local } = loc;
    if (local <= MIN_VIDEO_CLIP || clip.duration - local <= MIN_VIDEO_CLIP) return null;
    const leftDur = Number(local.toFixed(3));
    const rightDur = Number((clip.duration - local).toFixed(3));
    if (leftDur < MIN_VIDEO_CLIP || rightDur < MIN_VIDEO_CLIP) return null;
    const left = { ...clip, duration: leftDur };
    const right = {
      ...clip,
      id: nextVideoClipId(),
      in: Number((clip.in + local).toFixed(3)),
      duration: rightDur,
    };
    const next = [...clips.slice(0, index), left, right, ...clips.slice(index + 1)];
    commitVideoClips(next, { selectId: selectRight ? right.id : left.id });
    return right;
  }

  function handleSplitVideo() {
    if (locked) return;
    if (playingRef.current) stopTimelinePlayback(true);
    const ok = splitVideoClipAt(timelineTimeRef.current);
    if (!ok) showToast('Move the playhead inside a clip (not on an edge) to split it.', 'info');
    else showToast(`Clip split at ${formatTime(timelineTimeRef.current, 1)}`, 'success');
  }

  function updateVideoClip(id, updater, opts = {}) {
    if (locked) return;
    if (playingRef.current) stopTimelinePlayback(false);
    const next = videoClipsRef.current.map(c => {
      if (c.id !== id) return c;
      const updated = updater(c);
      return updated || c;
    });
    commitVideoClips(next, opts);
  }

  function trimVideoClipStart(id, newIn) {
    if (locked) return;
    if (playingRef.current) stopTimelinePlayback(false);
    const next = videoClipsRef.current.map(c => {
      if (c.id !== id) return c;
      const asset = getVideoAsset(c.assetId);
      if (!asset) return c;
      const sourceEnd = Math.min(asset.duration, c.in + c.duration);
      const maxIn = Math.max(0, sourceEnd - MIN_VIDEO_CLIP);
      const inPoint = clamp(Number.isFinite(newIn) ? newIn : c.in, 0, maxIn);
      const duration = Math.max(MIN_VIDEO_CLIP, sourceEnd - inPoint);
      return { ...c, in: Number(inPoint.toFixed(3)), duration: Number(duration.toFixed(3)) };
    });
    commitVideoClips(next);
  }

  function setVideoClipTrimEnd(id, value) {
    if (locked) return;
    if (playingRef.current) stopTimelinePlayback(false);
    const next = videoClipsRef.current.map(c => {
      if (c.id !== id) return c;
      const asset = getVideoAsset(c.assetId);
      const minEnd = c.in + MIN_VIDEO_CLIP;
      const maxEnd = Math.max(minEnd, asset ? asset.duration : c.in + c.duration);
      const end = clamp(Number.isFinite(value) ? value : c.in + c.duration, minEnd, maxEnd);
      return { ...c, duration: Number(Math.max(MIN_VIDEO_CLIP, end - c.in).toFixed(3)) };
    });
    commitVideoClips(next);
  }

  function resetVideoClipTrim(id) {
    if (locked) return;
    if (playingRef.current) stopTimelinePlayback(false);
    const target = videoClipsRef.current.find(c => c.id === id);
    if (!target) return;
    const asset = getVideoAsset(target.assetId);
    if (!asset) return;
    const next = videoClipsRef.current.map(c => (
      c.id === id ? { ...c, in: 0, duration: Number(asset.duration.toFixed(3)) } : c
    ));
    commitVideoClips(next, {
      message: `Trim reset — full ${formatTime(asset.duration, 1)} original restored.`,
      messageType: 'info',
    });
  }

  function startSourceTrim(e, clip, edge) {
    if (locked) return;
    if (e.button != null && e.button !== 0) return;
    e.preventDefault();
    if (playingRef.current) stopTimelinePlayback(true);
    const track = sourceTrimRef.current;
    if (!track) return;
    const rect = track.getBoundingClientRect();
    if (!rect.width) return;
    const asset = getVideoAsset(clip.assetId);
    if (!asset) return;
    const full = Math.max(MIN_VIDEO_CLIP, asset.duration);
    const startX = e.clientX;
    const startIn = clamp(clip.in, 0, full);
    const startOut = clamp(clip.in + clip.duration, startIn + MIN_VIDEO_CLIP, full);
    beginDrag((ev) => {
      const delta = ((ev.clientX - startX) / rect.width) * full;
      const snap = (v) => Math.round(v / SNAP) * SNAP;
      let nextIn = startIn;
      let nextOut = startOut;
      if (edge === 'start') {
        nextIn = clamp(snap(startIn + delta), 0, Math.max(0, startOut - MIN_VIDEO_CLIP));
      } else {
        nextOut = clamp(snap(startOut + delta), Math.min(full, startIn + MIN_VIDEO_CLIP), full);
      }
      const nextDur = Math.max(MIN_VIDEO_CLIP, Math.min(full - nextIn, nextOut - nextIn));
      const next = videoClipsRef.current.map(c => (
        c.id === clip.id
          ? { ...c, in: Number(nextIn.toFixed(3)), duration: Number(nextDur.toFixed(3)) }
          : c
      ));
      videoClipsRef.current = next;
      durationRef.current = totalVideoDuration(next);
      if (timelineTimeRef.current > durationRef.current) timelineTimeRef.current = durationRef.current;
      setVideoClips(next);
      paintTime(timelineTimeRef.current);
    }, finishVideoDrag);
  }

  function nudgeSourceTrim(clip, edge, delta) {
    if (locked) return;
    if (playingRef.current) stopTimelinePlayback(false);
    const asset = getVideoAsset(clip.assetId);
    if (!asset) return;
    const full = Math.max(MIN_VIDEO_CLIP, asset.duration);
    const startIn = clamp(clip.in, 0, full);
    const startOut = clamp(clip.in + clip.duration, startIn + MIN_VIDEO_CLIP, full);
    const snap = (v) => Math.round(v / SNAP) * SNAP;
    let nextIn = startIn;
    let nextOut = startOut;
    if (edge === 'start') {
      nextIn = clamp(snap(startIn + delta), 0, Math.max(0, startOut - MIN_VIDEO_CLIP));
    } else {
      nextOut = clamp(snap(startOut + delta), Math.min(full, startIn + MIN_VIDEO_CLIP), full);
    }
    const nextDur = Math.max(MIN_VIDEO_CLIP, Math.min(full - nextIn, nextOut - nextIn));
    if (Math.abs(nextIn - startIn) < 1e-4 && Math.abs(nextDur - (startOut - startIn)) < 1e-4) return;
    const next = videoClipsRef.current.map(c => (
      c.id === clip.id
        ? { ...c, in: Number(nextIn.toFixed(3)), duration: Number(nextDur.toFixed(3)) }
        : c
    ));
    commitVideoClips(next);
  }

  function setVideoClipDuration(id, value) {
    if (locked) return;
    if (playingRef.current) stopTimelinePlayback(false);
    const next = videoClipsRef.current.map(c => {
      if (c.id !== id) return c;
      const asset = getVideoAsset(c.assetId);
      const maxDur = asset ? Math.max(MIN_VIDEO_CLIP, asset.duration - c.in) : c.duration;
      const dur = clamp(Number.isFinite(value) ? value : c.duration, MIN_VIDEO_CLIP, maxDur);
      return { ...c, duration: Number(dur.toFixed(3)) };
    });
    commitVideoClips(next);
  }

  function setVideoClipFraming(id, field, value) {
    if (locked) return;
    const next = videoClipsRef.current.map(c => {
      if (c.id !== id) return c;
      if (field === 'zoom') return { ...c, zoom: Number(clamp(value, 1, 3).toFixed(2)) };
      return { ...c, [field]: Number(clamp(value, -1, 1).toFixed(2)) };
    });
    commitVideoClips(next);
  }

  function resetVideoClipFraming(id) {
    updateVideoClip(id, c => ({ ...c, zoom: 1, offsetX: 0, offsetY: 0 }));
  }

  function setVideoClipSpeed(id, speed) {
    if (locked) return;
    const nextSpeed = clamp(Number(speed) || 1, 0.25, 4);
    if (playingRef.current) stopTimelinePlayback(false);
    const next = videoClipsRef.current.map(c => {
      if (c.id !== id) return c;
      const curSpeed = clamp(Number(c.speed || 1), 0.25, 4);
      const sourceSpan = c.duration * curSpeed;
      const duration = Number(Math.max(MIN_VIDEO_CLIP, sourceSpan / nextSpeed).toFixed(3));
      return { ...c, speed: nextSpeed, duration };
    });
    commitVideoClips(next, { selectId: id });
  }

  function rotateVideoClip(id, delta = 90) {
    updateVideoClip(id, c => ({ ...c, rotate: (((Number(c.rotate || 0) + delta) % 360) + 360) % 360 }), { keepPlayback: true });
  }

  function toggleVideoFlip(id, axis = 'x') {
    updateVideoClip(id, c => axis === 'y' ? ({ ...c, flipY: !c.flipY }) : ({ ...c, flipX: !c.flipX }), { keepPlayback: true });
  }

  function duplicateSelectedVideoClip() {
    if (locked) return;
    const clip = selectedVideoClip || videoClipsRef.current[0];
    if (!clip) return;
    const idx = videoClipsRef.current.findIndex(c => c.id === clip.id);
    const copy = { ...clip, id: nextVideoClipId() };
    const next = [...videoClipsRef.current.slice(0, idx + 1), copy, ...videoClipsRef.current.slice(idx + 1)];
    commitVideoClips(next, { selectId: copy.id, message: 'Clip duplicated.', messageType: 'success' });
  }

  function snapshotFrame() {
    const c = previewCanvasRef.current;
    if (!c || !hasVideo) {
      showToast('Add a video first to capture a frame.', 'info');
      return;
    }
    try {
      const a = document.createElement('a');
      a.href = c.toDataURL('image/png');
      a.download = `frame-${Math.round(timelineTimeRef.current * 1000)}ms.png`;
      a.click();
      showToast('Frame snapshot downloaded.', 'success');
    } catch {
      showToast('Could not capture this frame.', 'error');
    }
  }

  function ensureVfxImage(src) {
    if (!src) return null;
    const cache = vfxImageCacheRef.current;
    const existing = cache.get(src);
    if (existing) return existing;
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => { if (!playingRef.current && !exportModeRef.current) drawPreviewAt(timelineTimeRef.current); };
    img.src = src;
    cache.set(src, img);
    return img;
  }

  function addVfxOverlay(type = 'text') {
    if (locked) return;
    const id = `vfx-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    const item = normalizeVfxOverlay({
      id,
      type,
      text: type === 'sticker' ? '🔥' : type === 'image' ? 'Image' : 'Your title here',
      x: 50,
      y: type === 'sticker' ? 28 : type === 'image' ? 50 : 80,
      size: type === 'sticker' ? 64 : type === 'image' ? 28 : 42,
      color: '#ffffff',
      bg: type === 'sticker' || type === 'image' ? 'transparent' : 'rgba(0,0,0,0.35)',
      opacity: 1,
      rotate: 0,
      enabled: true,
    });
    setVfxOverlays(prev => [...prev, item]);
  }

  async function addVfxImageOverlay(file) {
    if (!file || locked) return;
    const src = URL.createObjectURL(file);
    ensureVfxImage(src);
    const id = `vfx-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    setVfxOverlays(prev => [...prev, normalizeVfxOverlay({ id, type: 'image', src, name: file.name || 'Image overlay', x: 50, y: 50, size: 28, opacity: 1, rotate: 0, enabled: true })]);
  }

  async function setChromaBackgroundImage(file) {
    if (!file) return;
    const src = URL.createObjectURL(file);
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => {
      chromaBgImageRef.current = img;
      setChromaBg(prev => ({ ...prev, type: 'image', imageSrc: src, imageName: file.name || 'Background' }));
    };
    img.src = src;
  }

  function updateVfxOverlay(id, patch) {
    setVfxOverlays(prev => prev.map(o => o.id === id ? normalizeVfxOverlay({ ...o, ...patch }) : o));
  }

  function removeVfxOverlay(id) {
    setVfxOverlays(prev => prev.filter(o => o.id !== id));
  }

  /* ------------------------------------------------- captions / subtitles */

  function addCaptionAtPlayhead() {
    if (locked) return;
    const total = Math.max(0.5, durationRef.current || 0);
    const raw = timelineTimeRef.current || 0;
    const start = Number(clamp(raw >= total - 0.05 ? 0 : raw, 0, Math.max(0, total - 0.2)).toFixed(2));
    const end = Number(Math.min(total, start + 2.5).toFixed(2));
    const item = normalizeCaption({
      id: nextCaptionId(),
      start,
      end: Math.max(start + 0.1, end),
      text: 'New caption',
      enabled: true,
    });
    setCaptions(prev => [...prev, item].sort((a, b) => a.start - b.start || a.end - b.end));
  }

  function updateCaption(id, patch) {
    if (locked) return;
    setCaptions(prev => prev
      .map(c => (c.id === id ? normalizeCaption({ ...c, ...patch }) : c))
      .sort((a, b) => a.start - b.start || a.end - b.end));
  }

  function removeCaption(id) {
    if (locked) return;
    setCaptions(prev => prev.filter(c => c.id !== id));
  }

  function importSubtitleFile(file) {
    if (!file || locked) return;
    const reader = new FileReader();
    reader.onload = () => {
      const parsed = parseSubtitleFile(String(reader.result || ''));
      if (!parsed.length) {
        showToast('No captions found in that file. Use an SRT or VTT file.', 'error');
        return;
      }
      setCaptions(prev => [...prev, ...parsed].sort((a, b) => a.start - b.start || a.end - b.end));
      showToast(`Imported ${parsed.length} caption${parsed.length === 1 ? '' : 's'}.`, 'success');
    };
    reader.onerror = () => showToast('Could not read that caption file.', 'error');
    reader.readAsText(file);
  }

  function downloadSrt() {
    const srt = buildSrt(captionsRef.current);
    if (!srt.trim()) {
      showToast('Add at least one caption before exporting SRT.', 'info');
      return;
    }
    try {
      const blob = new Blob([srt], { type: 'application/x-subrip;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'freeforge-captions.srt';
      a.click();
      window.setTimeout(() => { try { URL.revokeObjectURL(url); } catch { /* ignore */ } }, 2000);
      showToast('Captions exported as SRT.', 'success');
    } catch {
      showToast('Could not export captions.', 'error');
    }
  }

  function stopDictation(announce = false) {
    const session = dictationRef.current;
    if (!session) {
      setDictating(false);
      return;
    }
    dictationRef.current = null;
    session.stopped = true;
    if (session.timer) window.clearTimeout(session.timer);
    try {
      session.rec.onresult = null;
      session.rec.onerror = null;
      session.rec.onend = null;
      session.rec.stop();
    } catch { /* ignore */ }
    if (session.startedPlayback && playingRef.current) stopTimelinePlayback(true);
    setDictating(false);
    if (announce) {
      if (session.count > 0) showToast(`Captured ${session.count} live caption${session.count === 1 ? '' : 's'}.`, 'success');
      else showToast('No speech was recognized. Speak clearly while the timeline plays.', 'info');
    }
  }

  function startDictation() {
    if (locked) return;
    if (dictationRef.current) {
      stopDictation(true);
      return;
    }
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR) {
      showToast('Speech recognition is not supported in this browser. Import an SRT file or add captions manually.', 'error');
      return;
    }
    const total = durationRef.current || 0;
    if (total <= 0.05) {
      showToast('Add a video or audio clip first.', 'info');
      return;
    }
    if (timelineTimeRef.current >= total - 0.05) {
      timelineTimeRef.current = 0;
      paintTime(0);
    }
    let rec;
    try {
      rec = new SR();
    } catch {
      showToast('Speech recognition is unavailable right now.', 'error');
      return;
    }
    rec.continuous = true;
    rec.interimResults = true;
    rec.lang = navigator.language && navigator.language.toLowerCase().startsWith('en')
      ? navigator.language
      : 'en-US';
    const session = {
      rec,
      stopped: false,
      phraseStart: clamp(timelineTimeRef.current, 0, total),
      startedPlayback: false,
      count: 0,
      timer: 0,
    };
    dictationRef.current = session;
    const appendCaption = (text, start, end) => {
      const clean = String(text || '').replace(/\s+/g, ' ').trim();
      if (!clean) return;
      const s = clamp(Number(start) || 0, 0, Math.max(0, total - 0.1));
      const e = clamp(Number(end) || (s + 1), s + 0.2, total);
      const item = normalizeCaption({
        id: nextCaptionId(),
        start: s,
        end: e,
        text: clean,
        enabled: true,
      });
      setCaptions(prev => [...prev, item].sort((a, b) => a.start - b.start || a.end - b.end));
      session.count += 1;
    };
    rec.onresult = (event) => {
      if (session.stopped) return;
      const now = clamp(timelineTimeRef.current, session.phraseStart, total);
      for (let i = event.resultIndex; i < event.results.length; i += 1) {
        const result = event.results[i];
        const text = result && result[0] ? result[0].transcript : '';
        if (result && result.isFinal) {
          const end = Math.max(now, session.phraseStart + 0.2);
          appendCaption(text, session.phraseStart, end);
          session.phraseStart = Math.min(total, end);
        }
      }
    };
    rec.onerror = (event) => {
      if (session.stopped) return;
      const code = event && event.error;
      if (code === 'not-allowed' || code === 'service-not-allowed') {
        showToast('Microphone permission is needed for live captions.', 'error');
        stopDictation(false);
      } else if (code === 'no-speech' || code === 'aborted') {
        /* keep listening */
      } else if (code === 'network') {
        showToast('Browser speech recognition needs a network connection in this browser.', 'error');
      } else {
        showToast(`Live captions error: ${code || 'recognition error'}.`, 'error');
      }
    };
    rec.onend = () => {
      if (dictationRef.current === session) stopDictation(true);
    };
    try {
      rec.start();
    } catch {
      dictationRef.current = null;
      showToast('Could not start live captions.', 'error');
      return;
    }
    setDictating(true);
    const remaining = Math.max(0, total - timelineTimeRef.current);
    session.timer = window.setTimeout(() => {
      if (dictationRef.current === session) stopDictation(true);
    }, Math.max(1500, remaining * 1000 + 1200));
    if (!playingRef.current) {
      session.startedPlayback = true;
      handlePlayPause();
    }
    showToast('Live captions listening — speak while the timeline plays. Click Stop to finish.', 'info');
  }

  function seekToCutStart(index) {
    const clip = videoClipsRef.current[index];
    if (!clip) return false;
    const starts = videoClipStarts(videoClipsRef.current);
    const total = durationRef.current || 0;
    const start = clamp(starts[index] || 0, 0, Math.max(0, total - 0.001));
    seekTo(start);
    return true;
  }

  function handleCutAudioUpload(index) {
    if (locked) return;
    if (!seekToCutStart(index)) return;
    showToast(`Choose an audio file — it will be mixed into cut ${index + 1}.`, 'info');
    audioInputRef.current?.click();
  }

  function handleCutDub(index) {
    if (locked) return;
    if (!seekToCutStart(index)) return;
    startDubbing();
  }

  function announceLimitSeconds(secs) {
    const total = durationRef.current || 0;
    if (!secs) {
      showToast('Enter a limit in seconds to mark the cut-off.', 'info');
      return;
    }
    if (total > secs + 0.001) {
      showToast(`Limit set to ${formatTime(secs, 0)} — timeline is ${formatTime(total - secs, 1)} over. Trim or split at the limit.`, 'info');
    } else {
      showToast(`Limit set to ${formatTime(secs, 0)} — your timeline fits.`, 'success');
    }
  }

  function handleLimitChange(nextId) {
    if (locked) return;
    setLimitId(nextId);
    if (nextId === 'none') {
      showToast('Timeline limit off — full length allowed.', 'info');
      return;
    }
    if (nextId === 'custom') {
      showToast('Custom limit — enter seconds to set the cut-off.', 'info');
      return;
    }
    announceLimitSeconds(timelineLimitPreset(nextId).seconds);
  }

  function handleCustomLimitBlur() {
    const parsed = Number.parseFloat(customLimit);
    const clean = (!Number.isFinite(parsed) || parsed <= 0)
      ? 45
      : Math.min(3600, Math.max(1, Math.round(parsed)));
    setCustomLimit(String(clean));
    if (limitId === 'custom') announceLimitSeconds(clean);
  }

  function applyTimelineLimit() {
    if (locked) return;
    const limit = activeLimit;
    if (!limit) return;
    const clips = videoClipsRef.current;
    const total = totalVideoDuration(clips);
    if (total <= limit + 0.001) {
      showToast(`Timeline already fits within ${limitLabel}.`, 'info');
      return;
    }
    if (playingRef.current) stopTimelinePlayback(true);
    const next = [];
    let acc = 0;
    for (const c of clips) {
      if (acc >= limit - 1e-4) break;
      const room = limit - acc;
      if (c.duration <= room + 1e-4) {
        next.push(c);
        acc += c.duration;
      } else {
        const dur = Number(Math.max(MIN_VIDEO_CLIP, room).toFixed(3));
        next.push({ ...c, duration: dur });
        acc += dur;
        break;
      }
    }
    if (!next.length) return;
    const trimmed = next[next.length - 1];
    const nextTotal = totalVideoDuration(next);
    commitVideoClips(next, {
      selectId: trimmed.id,
      seekAt: Math.min(timelineTimeRef.current, nextTotal),
      message: `Timeline trimmed to ${limitLabel}.`,
      messageType: 'success',
    });
  }

  function splitAtTimelineLimit() {
    if (locked) return;
    const limit = activeLimit;
    if (!limit) return;
    const total = totalVideoDuration(videoClipsRef.current);
    if (total <= limit + 0.001) {
      showToast(`Timeline already fits within ${limitLabel}.`, 'info');
      return;
    }
    if (playingRef.current) stopTimelinePlayback(true);
    const safe = Math.min(limit, total - 0.001);
    timelineTimeRef.current = safe;
    paintTime(safe);
    syncPreviewToTime(safe);
    const right = splitVideoClipAt(safe, { selectRight: true });
    if (right) {
      showToast(`Split at ${limitLabel} — pick the clip after the limit and delete it if you don't need it.`, 'success');
    } else {
      showToast('The limit falls on a clip edge — select the clips after it to delete them.', 'info');
    }
  }

  function moveVideoClip(id, direction) {
    if (locked) return;
    if (playingRef.current) stopTimelinePlayback(true);
    const clips = videoClipsRef.current;
    const idx = clips.findIndex(c => c.id === id);
    const target = idx + direction;
    if (idx < 0 || target < 0 || target >= clips.length) return;
    const next = [...clips];
    const [item] = next.splice(idx, 1);
    next.splice(target, 0, item);
    const starts = videoClipStarts(next);
    commitVideoClips(next, { selectId: id, seekAt: starts[target], message: direction < 0 ? 'Clip moved earlier.' : 'Clip moved later.' });
  }

  function deleteVideoClip(id) {
    if (locked) return;
    const clips = videoClipsRef.current;
    if (clips.length <= 1) {
      showToast('Keep at least one clip — trim it or replace the video instead.', 'info');
      return;
    }
    if (playingRef.current) stopTimelinePlayback(true);
    const idx = clips.findIndex(c => c.id === id);
    if (idx < 0) return;
    const next = clips.filter(c => c.id !== id);
    const neighbor = next[Math.min(idx, next.length - 1)];
    commitVideoClips(next, {
      selectId: neighbor ? neighbor.id : null,
      seekAt: Math.min(timelineTimeRef.current, totalVideoDuration(next)),
      message: 'Clip removed from the timeline.',
      messageType: 'success',
    });
  }

  function finishVideoDrag() {
    clampAudioClipsToTimeline(durationRef.current);
    paintTime(timelineTimeRef.current);
  }

  function startVideoTrimStart(e, clip) {
    if (locked) return;
    if (playingRef.current) stopTimelinePlayback(true);
    const content = timelineContentRef.current;
    const dur = durationRef.current;
    if (!content || !dur) return;
    const rect = content.getBoundingClientRect();
    if (!rect.width) return;
    const asset = getVideoAsset(clip.assetId);
    if (!asset) return;
    const startX = e.clientX;
    const startIn = clip.in;
    const sourceEnd = Math.min(asset.duration, clip.in + clip.duration);
    beginDrag((ev) => {
      const delta = ((ev.clientX - startX) / rect.width) * dur;
      let nextIn = clamp(startIn + delta, 0, Math.max(0, sourceEnd - MIN_VIDEO_CLIP));
      nextIn = Math.round(nextIn / SNAP) * SNAP;
      nextIn = clamp(nextIn, 0, Math.max(0, sourceEnd - MIN_VIDEO_CLIP));
      const nextDur = Math.max(MIN_VIDEO_CLIP, sourceEnd - nextIn);
      const next = videoClipsRef.current.map(c => (
        c.id === clip.id
          ? { ...c, in: Number(nextIn.toFixed(3)), duration: Number(nextDur.toFixed(3)) }
          : c
      ));
      videoClipsRef.current = next;
      durationRef.current = totalVideoDuration(next);
      if (timelineTimeRef.current > durationRef.current) timelineTimeRef.current = durationRef.current;
      setVideoClips(next);
      paintTime(timelineTimeRef.current);
    }, finishVideoDrag);
  }

  function startVideoTrimEnd(e, clip) {
    if (locked) return;
    if (playingRef.current) stopTimelinePlayback(true);
    const content = timelineContentRef.current;
    const dur = durationRef.current;
    if (!content || !dur) return;
    const rect = content.getBoundingClientRect();
    if (!rect.width) return;
    const asset = getVideoAsset(clip.assetId);
    if (!asset) return;
    const startX = e.clientX;
    const startDur = clip.duration;
    const maxDur = Math.max(MIN_VIDEO_CLIP, asset.duration - clip.in);
    beginDrag((ev) => {
      const delta = ((ev.clientX - startX) / rect.width) * dur;
      const nextDur = clamp(Math.round((startDur + delta) / SNAP) * SNAP, MIN_VIDEO_CLIP, maxDur);
      const next = videoClipsRef.current.map(c => (
        c.id === clip.id ? { ...c, duration: Number(nextDur.toFixed(3)) } : c
      ));
      videoClipsRef.current = next;
      durationRef.current = totalVideoDuration(next);
      if (timelineTimeRef.current > durationRef.current) timelineTimeRef.current = durationRef.current;
      setVideoClips(next);
      paintTime(timelineTimeRef.current);
    }, finishVideoDrag);
  }

  function startReorderVideoClip(e, clip) {
    if (locked) return;
    if (e.button != null && e.button !== 0) return;
    if (e.target.closest('.se-vclip-handle')) return;
    if (playingRef.current) stopTimelinePlayback(true);
    selectVideoClip(clip.id);
    const content = timelineContentRef.current;
    if (!content) return;
    const rect = content.getBoundingClientRect();
    if (!rect.width) return;
    const baseClips = videoClipsRef.current.slice();
    const total = totalVideoDuration(baseClips);
    if (!total) return;
    const starts = videoClipStarts(baseClips);
    const origIndex = baseClips.findIndex(c => c.id === clip.id);
    if (origIndex < 0) return;
    let lastTarget = origIndex;
    let moved = false;
    beginDrag((ev) => {
      const x = clamp((ev.clientX - rect.left) / rect.width, 0, 0.9999) * total;
      let slot = baseClips.length - 1;
      for (let i = 0; i < baseClips.length; i++) {
        if (x < starts[i] + baseClips[i].duration) { slot = i; break; }
      }
      if (slot === lastTarget) return;
      lastTarget = slot;
      moved = true;
      const current = videoClipsRef.current.slice();
      const from = current.findIndex(c => c.id === clip.id);
      if (from < 0) return;
      const [item] = current.splice(from, 1);
      current.splice(clamp(slot, 0, current.length), 0, item);
      videoClipsRef.current = current;
      setVideoClips(current);
    }, () => {
      if (moved) {
        durationRef.current = totalVideoDuration(videoClipsRef.current);
        paintTime(timelineTimeRef.current);
        showToast('Clip reordered.', 'info');
      }
    });
  }

  function handleAspectChange(next) {
    if (locked) return;
    if (next === projectAspectRef.current) return;
    projectAspectRef.current = next;
    setProjectAspect(next);
    const preset = aspectPreset(next);
    showToast(
      next === 'original'
        ? 'Format: original source ratio.'
        : `Format: ${preset.label} · ${preset.hint}. Frame each clip from the clip inspector.`,
      'info'
    );
  }

  function hasVideoEdits() {
    if (projectAspectRef.current !== 'original') return true;
    const clips = videoClipsRef.current;
    if (clips.length !== 1) return true;
    const c = clips[0];
    const asset = c ? getVideoAsset(c.assetId) : null;
    if (!c || !asset) return false;
    if (c.in > 0.001) return true;
    if (Math.abs(c.duration - asset.duration) > 0.02) return true;
    if (Math.abs((c.zoom || 1) - 1) > 0.001) return true;
    if (Math.abs(c.offsetX || 0) > 0.001 || Math.abs(c.offsetY || 0) > 0.001) return true;
    return false;
  }

  async function createVideoAsset(file) {
    const url = URL.createObjectURL(file);
    try {
      const info = await loadVideoInfo(url);
      return {
        id: nextVideoAssetId(),
        name: file.name || 'video',
        size: file.size || 0,
        url,
        duration: info.duration,
        width: info.width,
        height: info.height,
        thumb: info.thumb || '',
      };
    } catch (err) {
      URL.revokeObjectURL(url);
      throw err;
    }
  }

  /* ---------------------------------------------------------- video file */

  async function loadAudioProjectFile(file) {
    if (!file) return;
    if (exporting || dubActive) {
      showToast('Finish the current action first.', 'info');
      return;
    }
    stopAudition();
    stopPreviewSources();
    clearDrag();
    if (playingRef.current) stopTimelinePlayback(false);
    setLoadingVideo(true);
    try {
      const ctx = ensureAudioGraph();
      if (!ctx) throw new Error('Web Audio is not supported in this browser.');
      const buf = await file.arrayBuffer();
      const audioBuffer = await decodeAudioBuffer(ctx, buf.slice(0));
      if (!(audioBuffer.duration > 0.05)) throw new Error('Could not read that audio file.');
      const asset = {
        id: nextAssetId(),
        name: cleanAudioName(file.name),
        kind: 'audio',
        duration: audioBuffer.duration,
        size: file.size || 0,
        mime: file.type || 'audio/*',
        createdAt: Date.now(),
      };
      buffersRef.current.set(asset.id, audioBuffer);
      // reset video/project state
      videoAssetsRef.current.forEach(a => { if (a.url) URL.revokeObjectURL(a.url); });
      videoAudioRef.current.forEach(node => { try { node.disconnect(); } catch { /* ignore */ } });
      videoAudioRef.current.clear();
      videoRefCbsRef.current.clear();
      customRef.current.forEach(a => buffersRef.current.delete(a.id));
      commitCustomAssets([asset]);
      videoMutedRef.current = false;
      videoVolumeRef.current = 1;
      setVideoMuted(false);
      setVideoVolume(1);
      applyOrigGain();
      videoAssetsRef.current = [];
      videoClipsRef.current = [];
      setVideoAssets([]);
      setVideoClips([]);
      setSelectedVideoClipId(null);
      const dur = Number(Math.max(0.1, audioBuffer.duration).toFixed(3));
      durationRef.current = dur;
      audioProjectDurationRef.current = dur;
      setAudioProjectDuration(dur);
      setAudioProjectName(asset.name);
      projectAspectRef.current = 'original';
      setProjectAspect('original');
      setLimitId('none');
      setCustomLimit('45');
      setEditMode('audio');
      setTrimPanelOpen(false);
      setAudioTrimOpen(false);
      setRangeMode(false);
      setAudioRange(null);
      const clip = {
        id: nextClipId(),
        sfxId: asset.id,
        start: 0,
        offset: 0,
        duration: Number(Math.max(MIN_CLIP, audioBuffer.duration).toFixed(3)),
        gain: 1,
        fadeIn: 0,
        fadeOut: 0,
        loop: false,
      };
      clipsRef.current = [clip];
      setClips([clip]);
      setSelectedId(clip.id);
      timelineTimeRef.current = 0;
      paintTime(0);
      setIsPlaying(false);
      setZoom(1);
      setLibTab('mine');
      setQuery('');
      setExportError('');
      setExportResult(null);
      setCutResults([]);
      setExportProgress(0);
      setDragOver(false);
      showToast(`"${asset.name}" loaded — audio editing ready.`, 'success');
    } catch (err) {
      showToast((err && err.message) || 'Could not load this audio file.', 'error');
    } finally {
      setLoadingVideo(false);
    }
  }

  async function loadVideoFile(file) {
    if (!file || loadingVideo) return;
    if (looksLikeAudioFile(file)) {
      if (videoClipsRef.current.length > 0) {
        showToast('This project already has video. Use Add audio in the studio.', 'info');
        return;
      }
      await loadAudioProjectFile(file);
      return;
    }
    const looksVideo = (file.type && file.type.startsWith('video/'))
      || /\.(mp4|m4v|mov|webm|ogv|mkv|3gp)$/i.test(file.name || '');
    if (!looksVideo) {
      showToast('Please choose a video file (MP4, WebM, MOV…).', 'error');
      return;
    }
    if (exporting) {
      showToast('Wait for the current export to finish.', 'info');
      return;
    }
    if (dubActive) {
      showToast('Finish or cancel the voiceover first.', 'info');
      return;
    }
    stopAudition();
    stopPreviewSources();
    clearDrag();
    if (playingRef.current) stopTimelinePlayback(false);
    setLoadingVideo(true);
    let asset;
    try {
      asset = await createVideoAsset(file);
    } catch (err) {
      // Some containers (.webm/.ogg/.mp4) can be audio-only. Fall back to audio.
      const name = (file.name || '').toLowerCase();
      const maybeAudio = looksLikeAudioFile(file)
        || /\.(webm|ogg|oga|opus|mp3|wav|m4a|aac|flac|weba)$/i.test(name)
        || (file.type || '').startsWith('audio/');
      if (maybeAudio) {
        if (videoClipsRef.current.length > 0) {
          setLoadingVideo(false);
          showToast('This file looks like audio. Use "Add audio" in the studio to add it to this video project.', 'info');
          return;
        }
        setLoadingVideo(false);
        await loadAudioProjectFile(file);
        return;
      }
      setLoadingVideo(false);
      showToast((err && err.message) || 'Could not load this video. Try another file.', 'error');
      return;
    }
    setLoadingVideo(false);
    const hadAudioProject = videoClipsRef.current.length === 0 && (clipsRef.current.length > 0 || customRef.current.length > 0);
    const keepClips = hadAudioProject ? [...clipsRef.current] : [];
    const keepCustom = hadAudioProject ? [...customRef.current] : [];
    const keepSelectedAudio = hadAudioProject ? selectedId : null;
    videoAssetsRef.current.forEach(a => { if (a.url) URL.revokeObjectURL(a.url); });
    videoAudioRef.current.forEach(node => { try { node.disconnect(); } catch { /* ignore */ } });
    videoAudioRef.current.clear();
    videoRefCbsRef.current.clear();
    if (!hadAudioProject) {
      customRef.current.forEach(a => buffersRef.current.delete(a.id));
      commitCustomAssets([]);
    } else {
      commitCustomAssets(keepCustom);
    }
    videoMutedRef.current = false;
    videoVolumeRef.current = 1;
    setVideoMuted(false);
    setVideoVolume(1);
    applyOrigGain();
    setLibTab(hadAudioProject ? 'mine' : 'sfx');
    setQuery('');
    const clip = makeVideoClip(asset);
    const nextClips = [clip];
    videoAssetsRef.current = [asset];
    videoClipsRef.current = nextClips;
    durationRef.current = totalVideoDuration(nextClips);
    setVideoAssets([asset]);
    setVideoClips(nextClips);
    setAudioProjectDuration(0);
    setAudioProjectName('');
    setVideoAdjustments(normalizeVideoAdjustments({}));
    setTextOverlay(normalizeTextOverlay({ text: '', enabled: false, size: 42, color: '#ffffff', bg: 'rgba(0,0,0,0.35)', x: 50, y: 82 }));
    setChromaKey(normalizeChromaKey({ enabled: false, color: '#00ff00', similarity: 28, softness: 14, spill: 0.4 }));
    setChromaBg({ type: 'transparent', color: '#000000', imageSrc: '', imageName: '' });
    chromaBgImageRef.current = null;
    setVfxOverlays([]);
    setParticleEffect('none');
    stopDictation(false);
    setCaptions([]);
    projectAspectRef.current = 'original';
    setProjectAspect('original');
    setLimitId('none');
    setCustomLimit('45');
    setEditMode('video');
    setTrimPanelOpen(false);
    setAudioTrimOpen(false);
    setRangeMode(false);
    setAudioRange(null);
    setSelectedVideoClipId(clip.id);
    // keep existing audio clips from audio-only project; clamp to video duration
    const videoDur = totalVideoDuration(nextClips);
    const mergedClips = keepClips
      .map(c => {
        const start = clamp(c.start || 0, 0, Math.max(0, videoDur - MIN_CLIP));
        const maxDur = Math.max(MIN_CLIP, videoDur - start);
        const duration = Number(clamp(c.duration || MIN_CLIP, MIN_CLIP, maxDur).toFixed(3));
        return { ...c, start: Number(start.toFixed(3)), duration };
      })
      .filter(c => c.start < videoDur - 0.001);
    clipsRef.current = mergedClips;
    setClips(mergedClips);
    setSelectedId(keepSelectedAudio && mergedClips.some(c => c.id === keepSelectedAudio) ? keepSelectedAudio : null);
    timelineTimeRef.current = 0;
    paintTime(0);
    setIsPlaying(false);
    setZoom(1);
    setExportError('');
    setExportResult(null);
    setCutResults([]);
    setExportProgress(0);
    setDragOver(false);
    showToast(
      hadAudioProject
        ? `"${asset.name}" added — your audio clips were kept.`
        : `"${asset.name}" loaded — trim, split or add more clips below.`,
      'success'
    );
  }

  async function addVideoClips(fileList) {
    if (loadingVideo) return;
    const files = Array.from(fileList || []);
    const videoFiles = files.filter(f => (f.type && f.type.startsWith('video/'))
      || /\.(mp4|m4v|mov|webm|ogv|mkv|3gp)$/i.test(f.name || ''));
    if (!videoFiles.length) {
      showToast('Choose video files to add (MP4, WebM, MOV…).', 'error');
      return;
    }
    if (exporting) {
      showToast('Wait for the export to finish before editing.', 'info');
      return;
    }
    if (dubActive) {
      showToast('Finish or cancel the voiceover first.', 'info');
      return;
    }
    if (!videoClipsRef.current.length) {
      loadVideoFile(videoFiles[0]);
      return;
    }
    if (playingRef.current) stopTimelinePlayback(true);
    stopAudition();
    clearDrag();
    setLoadingVideo(true);
    const created = [];
    const failed = [];
    for (const file of videoFiles) {
      try {
        created.push(await createVideoAsset(file));
      } catch {
        failed.push(file.name || 'video');
      }
    }
    setLoadingVideo(false);
    if (!created.length) {
      showToast('Could not read those video files. Try MP4 (H.264) or WebM.', 'error');
      return;
    }
    const nextAssets = [...videoAssetsRef.current, ...created];
    videoAssetsRef.current = nextAssets;
    setVideoAssets(nextAssets);
    const clips = videoClipsRef.current;
    const t = clamp(timelineTimeRef.current, 0, totalVideoDuration(clips));
    const pos = insertionAtTime(clips, t);
    const newClips = created.map(a => makeVideoClip(a));
    let next;
    if (pos.splitIndex >= 0) {
      const cur = clips[pos.splitIndex];
      const leftDur = Number(pos.splitLocal.toFixed(3));
      const rightDur = Number((cur.duration - leftDur).toFixed(3));
      const left = { ...cur, duration: leftDur };
      const right = {
        ...cur,
        id: nextVideoClipId(),
        in: Number((cur.in + leftDur).toFixed(3)),
        duration: rightDur,
      };
      next = [
        ...clips.slice(0, pos.splitIndex),
        left,
        ...newClips,
        right,
        ...clips.slice(pos.splitIndex + 1),
      ];
    } else {
      next = [...clips.slice(0, pos.index), ...newClips, ...clips.slice(pos.index)];
    }
    commitVideoClips(next, { selectId: newClips[0].id, seekAt: t });
    if (failed.length) {
      showToast(`${created.length} clip${created.length === 1 ? '' : 's'} added · ${failed.length} could not be read (${failed[0]}).`, 'info');
    } else if (created.length === 1) {
      showToast(`"${created[0].name}" added at ${formatTime(t, 1)}`, 'success');
    } else {
      showToast(`${created.length} clips added at ${formatTime(t, 1)}`, 'success');
    }
  }

  function handleFileInput(e) {
    const file = e.target.files && e.target.files[0];
    e.target.value = '';
    if (file) loadVideoFile(file);
  }

  function handleVideoClipInput(e) {
    const files = e.target.files ? Array.from(e.target.files) : [];
    e.target.value = '';
    if (files.length) addVideoClips(files);
  }

  function handleVideoAssetLoaded() {
    if (!playingRef.current && !exportModeRef.current) {
      syncPreviewToTime(timelineTimeRef.current);
    }
  }

  function handleDragOver(e) {
    e.preventDefault();
    if (e.dataTransfer) e.dataTransfer.dropEffect = 'copy';
    setDragOver(true);
  }

  function handleDragLeave(e) {
    if (!e.currentTarget.contains(e.relatedTarget)) setDragOver(false);
  }

  function handleDrop(e) {
    e.preventDefault();
    e.stopPropagation();
    setDragOver(false);
    const file = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
    if (file) loadVideoFile(file);
  }

  function handleCancelExport() {
    const abort = exportAbortRef.current;
    if (!abort) return;
    abort.cancelled = true;
    if (abort.finish) abort.finish();
  }

  function ensureExportSupport() {
    if (
      typeof window.MediaRecorder === 'undefined'
      || typeof HTMLCanvasElement === 'undefined'
      || !HTMLCanvasElement.prototype.captureStream
    ) {
      const msg = 'Your browser cannot record video in real time. Try Chrome, Edge, or Firefox.';
      setExportError(msg);
      showToast(msg, 'error');
      return false;
    }
    return true;
  }

  /* Renders one time range [start, end] of the timeline. For a full mixed
     export this is the whole timeline; for a split cut it is just that clip,
     mixed with any sound/voice clips overlapping the range. */
  async function exportOne(job) {
    const start = clamp(job.start || 0, 0, Math.max(0, durationRef.current));
    const end = Math.max(start + 0.05, Math.min(job.end, durationRef.current));
    let canvasStream = null;
    let recorder = null;
    let exportScheduled = null;
    let sfxBus = null;
    let endTimer = 0;
    let monitorPrev = monitorGainRef.current ? monitorGainRef.current.gain.value : 1;
    let mime = '';
    let finalizing = false;
    let cleaned = false;
    let resolveStopped;
    const stoppedPromise = new Promise(resolve => { resolveStopped = resolve; });
    const chunks = [];
    const abort = { cancelled: false, finish: null };
    exportAbortRef.current = abort;
    let resolveOutcome;
    const outcome = new Promise(resolve => { resolveOutcome = resolve; });

    const cleanup = () => {
      if (cleaned) return;
      cleaned = true;
      window.clearTimeout(endTimer);
      playingRef.current = false;
      switchTokenRef.current += 1;
      if (playRafRef.current) {
        window.cancelAnimationFrame(playRafRef.current);
        playRafRef.current = 0;
      }
      exportModeRef.current = null;
      pauseAllVideoEls();
      if (exportScheduled) stopScheduledSources(exportScheduled);
      if (sfxBus) {
        try { sfxBus.disconnect(); } catch { /* ignore */ }
        sfxBus = null;
      }
      if (monitorGainRef.current) monitorGainRef.current.gain.value = monitorPrev;
      stopScheduledSources(previewSchedRef.current);
      setIsPlaying(false);
    };

    const resetPreview = () => {
      try {
        timelineTimeRef.current = 0;
        paintTime(0);
        syncPreviewToTime(0);
      } catch { /* ignore */ }
    };

    const failExport = (message) => {
      if (finalizing) return;
      finalizing = true;
      cleanup();
      resetPreview();
      if (recorder) {
        try {
          recorder.ondataavailable = null;
          recorder.onstop = null;
          recorder.onerror = null;
        } catch { /* ignore */ }
        if (recorder.state !== 'inactive') {
          try { recorder.stop(); } catch { /* ignore */ }
        }
      }
      if (canvasStream) {
        canvasStream.getVideoTracks().forEach(track => {
          try { track.stop(); } catch { /* ignore */ }
        });
      }
      if (exportAbortRef.current === abort) exportAbortRef.current = null;
      if (resolveStopped) resolveStopped();
      resolveOutcome({ ok: false, error: message });
    };

    const finishExport = async () => {
      if (finalizing) return;
      finalizing = true;
      cleanup();
      resetPreview();
      if (recorder && recorder.state !== 'inactive') {
        try {
          recorder.stop();
        } catch {
          if (resolveStopped) resolveStopped();
        }
      } else if (resolveStopped) {
        resolveStopped();
      }
      try { await stoppedPromise; } catch { /* ignore */ }
      if (canvasStream) {
        // Only stop the canvas video track; the audio track belongs to the
        // shared export destination and is reused for the next export.
        canvasStream.getVideoTracks().forEach(track => {
          try { track.stop(); } catch { /* ignore */ }
        });
      }
      if (exportAbortRef.current === abort) exportAbortRef.current = null;
      if (abort.cancelled) {
        resolveOutcome({ ok: false, cancelled: true });
        return;
      }
      const blob = new Blob(chunks, { type: mime });
      if (!blob.size) {
        resolveOutcome({ ok: false, error: 'Recording produced no video data. Try a shorter video or another browser.' });
        return;
      }
      const url = URL.createObjectURL(blob);
      const ext = mime.includes('mp4') ? 'mp4' : 'webm';
      const base = ((videoAssetsRef.current[0] && videoAssetsRef.current[0].name) || 'video')
        .replace(/\.[^.]+$/, '');
      const outName = job.kind === 'cut'
        ? `${base}-cut-${job.cutIndex || 1}.${ext}`
        : `${base}-mixed.${ext}`;
      resolveOutcome({
        ok: true,
        result: {
          url,
          name: outName,
          size: blob.size,
          mime,
          kind: job.kind,
          cutIndex: job.cutIndex || 0,
        },
      });
    };
    abort.finish = () => { finishExport(); };

    (async () => {
      try {
        const ctx = ensureAudioGraph();
        if (!ctx) throw new Error('Web Audio is not supported in this browser.');
        if (ctx.state !== 'running') {
          try { await ctx.resume(); } catch { /* ignore */ }
        }
        await ensurePitchWorklet(ctx);
        if (abort.cancelled || finalizing) return;
        for (const clip of clipsRef.current) {
          if (buffersRef.current.has(clip.sfxId)) continue;
          if (SFX_MAP[clip.sfxId]) {
            const buffer = await getSfxBuffer(clip.sfxId);
            if (abort.cancelled || finalizing) return;
            buffersRef.current.set(clip.sfxId, buffer);
          }
        }
        if (abort.cancelled || finalizing) return;

        const clips = videoClipsRef.current;
        if (!clips.length) throw new Error('Add at least one video clip before exporting.');
        const baseAsset = clips[0] ? getVideoAsset(clips[0].assetId) : null;
        const dims = computeOutputDims(projectAspectRef.current, baseAsset);
        const exportCanvas = document.createElement('canvas');
        exportCanvas.width = dims.w;
        exportCanvas.height = dims.h;
        const c2d = exportCanvas.getContext('2d');
        if (!c2d) throw new Error('Canvas is not supported in this browser.');
        c2d.fillStyle = '#000';
        c2d.fillRect(0, 0, dims.w, dims.h);
        mime = pickRecordingMime();
        if (!mime) throw new Error('No supported recording format found in this browser.');
        const exportDest = exportDestRef.current;
        if (!exportDest) throw new Error('Audio export is not available in this browser.');

        timelineTimeRef.current = start;
        paintTime(start);
        const totalDur = totalVideoDuration(clips);
        const firstLoc = locateVideoClip(clips, Math.min(start, Math.max(0, totalDur - 0.0005)));
        if (!firstLoc) throw new Error('Add at least one video clip before exporting.');
        const firstEl = videoElsRef.current.get(firstLoc.clip.assetId);
        if (!firstEl) throw new Error('Video is not ready yet. Wait a moment and try again.');
        if (!firstEl.paused) { try { firstEl.pause(); } catch { /* ignore */ } }
        const firstTarget = clipSourceTime(firstLoc.clip, Math.max(0, start - firstLoc.start));
        if (Math.abs(firstEl.currentTime - firstTarget) > 0.03 || firstEl.readyState < 2) {
          await seekVideoEl(firstEl, firstTarget);
        }
        if (abort.cancelled || finalizing) return;
        drawVideoFrame(c2d, dims.w, dims.h, firstEl, firstLoc.clip, getVideoDrawOpts(start));

        canvasStream = exportCanvas.captureStream(30);
        const audioTrack = exportDest.stream.getAudioTracks()[0];
        if (audioTrack) canvasStream.addTrack(audioTrack);
        monitorPrev = monitorGainRef.current ? monitorGainRef.current.gain.value : 1;
        if (monitorGainRef.current) monitorGainRef.current.gain.value = 0;
        sfxBus = ctx.createGain();
        sfxBus.gain.value = 1;
        sfxBus.connect(exportDest);
        exportScheduled = new Map();
        const bitrate = Math.round(clamp(dims.w * dims.h * 4, 2_000_000, 10_000_000));
        recorder = new window.MediaRecorder(canvasStream, {
          mimeType: mime,
          videoBitsPerSecond: bitrate,
          audioBitsPerSecond: 128000,
        });
        recorder.ondataavailable = (event) => {
          if (event.data && event.data.size) chunks.push(event.data);
        };
        recorder.onstop = () => { if (resolveStopped) resolveStopped(); };
        recorder.onerror = () => { finishExport(); };

        exportModeRef.current = {
          canvas: exportCanvas,
          c2d,
          sfxBus,
          scheduled: exportScheduled,
          rangeStart: start,
          rangeEnd: end,
          onProgress: (p) => { if (!cleaned) setExportProgress(p); },
          onEnd: () => {
            if (cleaned || finalizing) return;
            setExportProgress(1);
            endTimer = window.setTimeout(() => { finishExport(); }, 80);
          },
        };
        recorder.start(200);
        beginTimelinePlayback({ resetIfAtEnd: false });
      } catch (err) {
        if (!finalizing) {
          failExport((err && err.message) || 'Export failed. Please try again.');
        }
      }
    })();

    return outcome;
  }

  async function runExportQueue(jobs) {
    if (exportingRef.current || !jobs.length) return;
    const queueKind = jobs.some(j => j.kind === 'mix') ? 'mix' : 'cut';
    exportingRef.current = true;
    setExporting(true);
    setExportError('');
    if (queueKind === 'mix') setExportResult(null);
    stopAudition();
    stopPreviewSources();
    applyOrigGain();
    if (playingRef.current) stopTimelinePlayback(false);
    setExportProgress(0);
    let cancelled = false;
    let error = '';
    let completed = 0;
    let lastCutIndex = jobs[0].cutIndex || 1;
    for (let i = 0; i < jobs.length; i++) {
      const job = jobs[i];
      lastCutIndex = job.cutIndex || lastCutIndex;
      setExportProgress(0);
      setExportJob({ index: i + 1, total: jobs.length, kind: job.kind, cutIndex: job.cutIndex || 0 });
      const outcome = await exportOne(job);
      if (outcome.cancelled) { cancelled = true; break; }
      if (!outcome.ok) { error = outcome.error || 'Export failed. Please try again.'; break; }
      completed += 1;
      if (job.kind === 'cut') {
        const item = {
          ...outcome.result,
          uid: `cut-${job.cutIndex}-${Date.now()}-${i}`,
        };
        setCutResults(prev => {
          const rest = prev.filter(r => r.cutIndex !== job.cutIndex);
          return [...rest, item].sort((a, b) => (a.cutIndex || 0) - (b.cutIndex || 0));
        });
      } else {
        setExportResult(outcome.result);
      }
    }
    exportingRef.current = false;
    setExporting(false);
    setExportJob(null);
    if (cancelled) {
      setExportProgress(0);
      showToast('Export cancelled.', 'info');
      return;
    }
    if (error) {
      setExportError(error);
      setExportProgress(0);
      showToast(error, 'error');
      return;
    }
    if (queueKind === 'mix') {
      setExportProgress(1);
      showToast('Export ready — download your video above.', 'success');
    } else if (completed > 0) {
      setExportProgress(1);
      showToast(
        completed === 1
          ? `Cut ${lastCutIndex} ready — download it above.`
          : `${completed} cut videos ready — download them above.`,
        'success'
      );
    }
  }

  async function handleExport() {
    if (exportingRef.current || exporting) return;
    const dur = durationRef.current;
    if (dubActive) {
      showToast('Finish or cancel the voiceover before exporting.', 'info');
      return;
    }
    if (!videoClipsRef.current.length || !dur) {
      showToast('Upload a video first.', 'info');
      return;
    }
    if (!ensureExportSupport()) return;
    const hasClips = clipsRef.current.length > 0;
    const origChanged = videoMutedRef.current || Math.abs(videoVolumeRef.current - 1) > 0.001;
    if (!hasClips && !origChanged && !hasVideoEdits()) {
      showToast('Edit the video (split, trim, add clips, change format) or add audio first.', 'info');
      return;
    }
    await runExportQueue([{ kind: 'mix', start: 0, end: dur }]);
  }

  async function handleExportCut(index) {
    if (exportingRef.current || exporting) return;
    if (dubActive) {
      showToast('Finish or cancel the voiceover before exporting.', 'info');
      return;
    }
    if (!ensureExportSupport()) return;
    const clips = videoClipsRef.current;
    const clip = clips[index];
    if (!clip) return;
    const starts = videoClipStarts(clips);
    const start = starts[index] || 0;
    await runExportQueue([{
      kind: 'cut',
      cutIndex: index + 1,
      start,
      end: start + clip.duration,
    }]);
  }

  async function handleExportAllCuts() {
    if (exportingRef.current || exporting) return;
    if (dubActive) {
      showToast('Finish or cancel the voiceover before exporting.', 'info');
      return;
    }
    if (!ensureExportSupport()) return;
    const clips = videoClipsRef.current;
    if (!clips.length) {
      showToast('Add a video clip first.', 'info');
      return;
    }
    const starts = videoClipStarts(clips);
    const jobs = clips.map((c, i) => ({
      kind: 'cut',
      cutIndex: i + 1,
      start: starts[i] || 0,
      end: (starts[i] || 0) + c.duration,
    }));
    setCutResults([]);
    await runExportQueue(jobs);
  }

  /* --------------------------------------------------------------- render */

  const searchResult = useMemo(
    () => searchSfx(SFX_LIST, query, { category }),
    [category, query]
  );
  const filteredEffects = searchResult.results;

  const videoTimelineDuration = useMemo(() => totalVideoDuration(videoClips), [videoClips]);
  const timelineDuration = videoClips.length > 0 ? videoTimelineDuration : audioProjectDuration;
  const firstClip = videoClips[0] || null;
  const firstAsset = firstClip
    ? (videoAssets.find(a => a.id === firstClip.assetId) || null)
    : null;
  const outputDims = useMemo(
    () => computeOutputDims(projectAspect, firstAsset),
    [projectAspect, firstAsset]
  );
  const meta = useMemo(
    () => ({ duration: timelineDuration, width: outputDims.w, height: outputDims.h }),
    [timelineDuration, outputDims]
  );
  const videoStarts = useMemo(() => videoClipStarts(videoClips), [videoClips]);
  const videoAssetMap = useMemo(() => {
    const map = {};
    videoAssets.forEach(a => { map[a.id] = a; });
    return map;
  }, [videoAssets]);
  const selectedVideoClip = useMemo(
    () => videoClips.find(c => c.id === selectedVideoClipId) || null,
    [videoClips, selectedVideoClipId]
  );
  const selectedVideoAsset = selectedVideoClip
    ? (videoAssetMap[selectedVideoClip.assetId] || null)
    : null;
  const selectedVideoIndex = selectedVideoClip
    ? videoClips.findIndex(c => c.id === selectedVideoClip.id)
    : -1;
  const trimClip = selectedVideoClip || videoClips[0] || null;
  const trimAsset = trimClip ? (videoAssetMap[trimClip.assetId] || null) : null;
  const trimClipIndex = trimClip ? videoClips.findIndex(c => c.id === trimClip.id) : -1;
  const trimClipIsTrimmed = Boolean(
    trimClip && trimAsset && (
      (trimClip.in || 0) > 0.011
      || trimClip.duration < trimAsset.duration - 0.02
    )
  );
  const totalVideoSize = useMemo(
    () => videoAssets.reduce((sum, a) => sum + (a.size || 0), 0),
    [videoAssets]
  );
  const aspectInfo = aspectPreset(projectAspect);
  const activeLimit = useMemo(() => {
    if (limitId === 'none') return 0;
    if (limitId === 'custom') {
      const parsed = Number.parseFloat(customLimit);
      if (!Number.isFinite(parsed) || parsed <= 0) return 0;
      return Math.min(3600, Math.max(1, parsed));
    }
    return timelineLimitPreset(limitId).seconds;
  }, [limitId, customLimit]);
  const limitLabel = activeLimit > 0
    ? (limitId === 'custom' ? `${Math.round(activeLimit * 10) / 10}s` : timelineLimitPreset(limitId).label)
    : 'No limit';
  const limitOver = activeLimit > 0 && timelineDuration > activeLimit + 0.001;
  const limitPct = activeLimit > 0 && timelineDuration > 0
    ? clamp(activeLimit / timelineDuration, 0, 1) * 100
    : 0;

  const ticks = useMemo(() => {
    const dur = meta.duration;
    if (!dur) return { step: 1, list: [] };
    const count = Math.max(5, Math.round(10 * zoom));
    const raw = dur / count;
    const step = RULER_STEPS.find(s => s >= raw) || raw;
    const list = [];
    for (let i = 0; i * step <= dur + 1e-6 && i < 200; i++) {
      list.push(Math.min(dur, i * step));
    }
    return { step, list };
  }, [meta.duration, zoom]);

  const filteredCustom = useMemo(() => {
    const q = query.trim().toLowerCase();
    return customAssets.filter(a => {
      if (!q) return true;
      const label = a.kind === 'voice'
        ? 'voiceover dubbing voice dialogue mic'
        : 'music audio sound song track';
      return a.name.toLowerCase().includes(q) || label.includes(q);
    });
  }, [customAssets, query]);

  const customAssetMap = useMemo(() => {
    const map = {};
    customAssets.forEach(a => { map[a.id] = customAssetDef(a); });
    return map;
  }, [customAssets]);

  const selectedClip = useMemo(
    () => clips.find(c => c.id === selectedId) || null,
    [clips, selectedId]
  );
  const selectedDef = selectedClip
    ? (customAssetMap[selectedClip.sfxId] || SFX_MAP[selectedClip.sfxId] || null)
    : null;
  const canLoop = Boolean(selectedDef && selectedDef.category === 'custom' && selectedDef.kind === 'audio');
  const selectedIsCustom = Boolean(selectedDef && selectedDef.category === 'custom');
  const selectedClipFx = selectedIsCustom && selectedClip
    ? normalizeVoiceFx(selectedClip.voiceFx)
    : null;
  const selectedFxActive = Boolean(selectedClipFx && isVoiceFxActive(selectedClipFx));
  const selectedFxPresetId = selectedClipFx ? matchVoiceFxPreset(selectedClipFx) : 'none';
  const selectedFxPreset = VOICE_FX_PRESETS.find(p => p.id === selectedFxPresetId) || null;
  const activeSavedPresetId = selectedClipFx
    ? (savedVoicePresets.find(p => (
      JSON.stringify(normalizeVoiceFx(p.defaults)) === JSON.stringify(selectedClipFx)
    )) || {}).id || null
    : null;
  const selectedFxLabel = !selectedFxActive
    ? 'Natural'
    : (selectedFxPreset ? selectedFxPreset.name : 'Custom');
  const selectedFxRate = selectedClipFx ? voiceRate(selectedClipFx) : 1;
  const selectedAudioBuffer = selectedClip ? (buffersRef.current.get(selectedClip.sfxId) || null) : null;
  const selectedAudioSourceDur = selectedAudioBuffer
    ? selectedAudioBuffer.duration
    : (selectedDef ? (selectedDef.duration || 0) : 0);
  const selectedAudioSourceStart = selectedClip ? (selectedClip.offset || 0) : 0;
  const selectedAudioSourceEnd = selectedClip
    ? (selectedAudioSourceStart + (selectedClip.duration || 0) * selectedFxRate)
    : 0;
  const selectedAudioTrimmed = Boolean(
    selectedClip && !selectedClip.loop && (
      selectedAudioSourceStart > 0.011
      || selectedAudioSourceEnd < selectedAudioSourceDur - 0.02
    )
  );
  const audioRangeSafe = (audioRange && meta.duration > 0)
    ? {
      start: clamp(Math.min(audioRange.start, audioRange.end), 0, meta.duration),
      end: clamp(Math.max(audioRange.start, audioRange.end), 0, meta.duration),
    }
    : null;
  const audioRangeActive = Boolean(audioRangeSafe && audioRangeSafe.end - audioRangeSafe.start >= 0.02);

  const laneLayout = useMemo(() => {
    const sorted = [...clips].sort((a, b) => a.start - b.start || a.duration - b.duration);
    const laneEnds = [];
    const map = new Map();
    let maxLane = 1;
    sorted.forEach(clip => {
      let lane = laneEnds.findIndex(end => end <= clip.start + 0.0001);
      if (lane === -1) {
        lane = laneEnds.length;
        laneEnds.push(0);
      }
      laneEnds[lane] = clip.start + clip.duration;
      map.set(clip.id, lane);
      if (lane + 1 > maxLane) maxLane = lane + 1;
    });
    return { map, count: maxLane };
  }, [clips]);

  const hasVideo = videoClips.length > 0;
  const hasAudioProject = !hasVideo && audioProjectDuration > 0;
  const ready = Boolean(timelineDuration > 0 && (hasVideo || hasAudioProject));
  const videoFilter = useMemo(() => videoFilterCss(videoAdjustments), [videoAdjustments]);
  const videoFadeIn = Number(videoAdjustments.fadeIn || 0);
  const videoFadeOut = Number(videoAdjustments.fadeOut || 0);
  const labelEvery = zoom >= 2 ? 1 : 2;

  function changeZoom(factor) {
    setZoom(z => clamp(Number((z * factor).toFixed(2)), 1, MAX_ZOOM));
  }

  const captionsPanel = (
            <div className="se-vfx-overlays se-vfx-captions">
              <div className="se-vfx-card-head">
                <b><Captions size={13} /> Captions &amp; subtitles ({captions.length})</b>
                <div className="se-caption-actions">
                  <button type="button" className="se-btn ghost small" onClick={addCaptionAtPlayhead} disabled={locked}>+ Caption</button>
                  <label className="se-btn ghost small" style={{ cursor: locked ? 'not-allowed' : 'pointer' }}>
                    Import SRT/VTT
                    <input
                      type="file"
                      accept=".srt,.vtt,text/vtt,application/x-subrip"
                      style={{ display: 'none' }}
                      disabled={locked}
                      onChange={e => { const f = e.target.files?.[0]; if (f) importSubtitleFile(f); e.target.value = ''; }}
                    />
                  </label>
                  <button type="button" className="se-btn ghost small" onClick={downloadSrt} disabled={captions.length === 0} title="Download captions as an SRT subtitle file">Export SRT</button>
                  <button
                    type="button"
                    className={`se-btn small ${dictating ? 'danger-ghost' : 'ghost'}`}
                    onClick={startDictation}
                    disabled={locked || !hasVideo}
                    title="Browser speech recognition (where supported) listens to your mic while the timeline plays and creates timed captions"
                  >
                    {dictating ? <Square size={12} /> : <Mic size={12} />}
                    {dictating ? 'Stop captions' : 'Live captions'}
                  </button>
                </div>
              </div>
              <p className="se-vfx-note">
                Captions are burned into preview/export and can be exported as SRT. Live captions use browser speech recognition when available — speak while the timeline plays.
              </p>
              {captions.length === 0 ? (
                <div className="se-vfx-empty">No captions yet. Add one at the playhead, import an SRT/VTT file, or use Live captions.</div>
              ) : (
                <div className="se-vfx-overlay-list">
                  {captions.map((c, idx) => (
                    <div key={c.id} className="se-vfx-overlay-row">
                      <div className="se-vfx-overlay-row-top">
                        <b>Caption {idx + 1} · {formatTime(c.start, 1)}–{formatTime(c.end, 1)}</b>
                        <div style={{ display: 'flex', gap: 6 }}>
                          <button type="button" className="se-btn ghost small" disabled={locked} onClick={() => updateCaption(c.id, { enabled: !c.enabled })}>{c.enabled ? 'Hide' : 'Show'}</button>
                          <button type="button" className="se-btn danger-ghost small" disabled={locked} onClick={() => removeCaption(c.id)}>Remove</button>
                        </div>
                      </div>
                      <div className="se-vfx-caption-grid">
                        <label className="se-field se-look-text-field">
                          <span>Caption text</span>
                          <input type="text" value={c.text} maxLength={240} disabled={locked} onChange={e => updateCaption(c.id, { text: e.target.value })} />
                        </label>
                        <label className="se-field">
                          <span>Start (s)</span>
                          <input className="se-caption-time" type="number" min="0" step="0.1" value={c.start} disabled={locked} onChange={e => updateCaption(c.id, { start: Number.parseFloat(e.target.value) })} />
                        </label>
                        <label className="se-field">
                          <span>End (s)</span>
                          <input className="se-caption-time" type="number" min="0.1" step="0.1" value={c.end} disabled={locked} onChange={e => updateCaption(c.id, { end: Number.parseFloat(e.target.value) })} />
                        </label>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
  );

  return (
    <div className="se-page">
      <input
        ref={fileInputRef}
        type="file"
        accept="video/*,.mkv,.mov,.m4v,audio/*,.mp3,.wav,.m4a,.aac,.ogg,.flac"
        hidden
        onChange={handleFileInput}
      />
      <input
        ref={audioInputRef}
        type="file"
        accept={AUDIO_ACCEPT}
        multiple
        hidden
        onChange={handleAudioInput}
      />
      <input
        ref={clipInputRef}
        type="file"
        accept="video/*,.mkv,.mov,.m4v"
        multiple
        hidden
        onChange={handleVideoClipInput}
      />

      <header className="se-head">
        <div className="se-head-main">
          <span className="se-kicker"><AudioWaveform size={14} /> Video editor · Sound effects · Music · Voice dubbing</span>
          <h1 className="se-title">Video &amp; Audio Studio</h1>
          <p className="se-desc">
            Upload a video, cut and join clips, trim the timeline, frame for Shorts, Reels or
            YouTube, then layer built-in sound effects, your own music and recorded voiceovers.
            Set a 60-second Shorts or Reels limit, download each cut with its own mixed audio,
            mute or lower the original audio, and export the finished video. All of it runs on
            your device.
          </p>
        </div>
        <div className="se-head-badges">
          <span><CheckCircle2 size={13} /> No server uploads</span>
          <span><CheckCircle2 size={13} /> Trim, split, join &amp; reorder clips</span>
          <span><CheckCircle2 size={13} /> Shorts · Reels timeline limits</span>
          <span><CheckCircle2 size={13} /> Download cuts with your own audio</span>
          <span><CheckCircle2 size={13} /> {SFX_LIST.length.toLocaleString()} real SFX + music + voice dubbing</span>
        </div>
      </header>

      {!ready && (
        <>
          <section
            className={`se-uploader ${dragOver ? 'drag' : ''}`}
            onDragOver={handleDragOver}
            onDragLeave={handleDragLeave}
            onDrop={handleDrop}
            onClick={() => fileInputRef.current?.click()}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                fileInputRef.current?.click();
              }
            }}
            role="button"
            tabIndex={0}
            aria-label="Upload a video or audio file"
          >
            <div className="se-upload-icon"><CloudUpload size={36} /></div>
            <h2>Drop a video or audio file here, or click to browse</h2>
            <p>Video (MP4, WebM, MOV) or audio (MP3, WAV, M4A, OGG) · processed locally in your browser · nothing leaves this device</p>
            <span className="se-upload-btn">
              {loadingVideo ? <Loader2 size={15} className="se-spin" /> : <Upload size={15} />}
              {loadingVideo ? 'Loading…' : 'Choose video or audio'}
            </span>
            <div className="se-upload-points">
              <span><CheckCircle2 size={13} /> Drop video for video + audio editing</span>
              <span><CheckCircle2 size={13} /> Drop audio for audio editing</span>
              <span><CheckCircle2 size={13} /> Trim, split, delete &amp; range-select</span>
              <span><CheckCircle2 size={13} /> Voice FX, music &amp; SFX</span>
              <span><CheckCircle2 size={13} /> No server uploads</span>
            </div>
          </section>
          <SfxTeaser />
        </>
      )}

      {ready && (
        <section className="se-studio">
          <div className="se-topbar">
            <div className="se-file">
              <span className="se-file-icon"><FileVideo size={19} /></span>
              <div className="se-file-meta">
                <b title={hasVideo ? (firstAsset?.name || 'Video project') : audioProjectName}>{hasVideo ? (firstAsset?.name || 'Video project') : (audioProjectName || 'Audio project')}</b>
                <em>
                  {ready
                    ? (hasVideo
                      ? `${formatTime(meta.duration)} · ${meta.width}×${meta.height} · ${videoClips.length} clip${videoClips.length === 1 ? '' : 's'} · ${formatBytes(totalVideoSize)}`
                      : `${formatTime(meta.duration)} · audio project · ${clips.length} clip${clips.length === 1 ? '' : 's'}`)
                    : (loadingVideo ? 'Loading…' : 'Preparing timeline…')}
                </em>
              </div>
            </div>
            <div className="se-top-actions">
              <button
                type="button"
                className="se-btn ghost"
                onClick={() => clipInputRef.current?.click()}
                disabled={locked || loadingVideo}
                title={hasVideo ? "Insert another video clip at the playhead" : "Add a video to this audio project"}
              >
                {loadingVideo ? <Loader2 size={14} className="se-spin" /> : <Plus size={14} />} {hasVideo ? 'Add clip' : 'Add video'}
              </button>
              <button
                type="button"
                className="se-btn ghost"
                onClick={() => fileInputRef.current?.click()}
                disabled={locked || loadingVideo}
                title="Replace the project with another video or audio file"
              >
                <Upload size={14} /> Replace
              </button>
              {hasVideo && firstAsset && (
                <a
                  className={`se-btn ghost ${locked ? 'disabled' : ''}`}
                  href={firstAsset.url}
                  download={firstAsset.name}
                  title="Download the original video file, untouched"
                  onClick={(e) => { if (locked) e.preventDefault(); }}
                >
                  <Download size={14} /> Original
                </a>
              )}
              {videoClips.length > 1 && (
                <button
                  type="button"
                  className="se-btn ghost"
                  onClick={handleExportAllCuts}
                  disabled={locked || !ready}
                  title="Export every split cut as its own video, each with its mixed audio"
                >
                  {exporting && exportJob && exportJob.kind === 'cut' && exportJob.total > 1
                    ? <Loader2 size={14} className="se-spin" />
                    : <Scissors size={14} />} Download cuts
                </button>
              )}
              <button
                type="button"
                className="se-btn primary"
                onClick={handleExport}
                disabled={locked || !ready || !hasVideo}
                title={hasVideo ? "Render and download the mixed video" : "Add a video to export a mixed video (audio-only export not available)"}
              >
                {exporting ? <Loader2 size={15} className="se-spin" /> : <Download size={15} />}
                {exporting ? `Exporting ${Math.round(exportProgress * 100)}%` : 'Export video'}
              </button>
            </div>
          </div>

          {dubActive && (
            <div className={`se-dub-bar ${dubState === 'recording' ? 'recording' : ''}`}>
              <div className="se-dub-row">
                <span className="se-dub-status">
                  {dubState === 'arming' && (
                    <><Loader2 size={15} className="se-spin" /> Waiting for microphone permission…</>
                  )}
                  {dubState === 'countdown' && (
                    <><Mic size={15} /> Recording starts in <b>{dubCountdown}</b>…</>
                  )}
                  {dubState === 'recording' && (
                    <><span className="se-rec-dot" /> Recording voiceover · <b>{formatTime(dubElapsed, 1)}</b></>
                  )}
                  {dubState === 'processing' && (
                    <><Loader2 size={15} className="se-spin" /> Saving voiceover…</>
                  )}
                </span>
                <div className="se-dub-actions">
                  {(dubState === 'countdown' || dubState === 'recording') && (
                    <label className="se-dub-hear">
                      <input
                        type="checkbox"
                        checked={dubHear}
                        onChange={e => setDubHear(e.target.checked)}
                      />
                      Hear video <em>(use headphones)</em>
                    </label>
                  )}
                  {dubState === 'recording' && (
                    <button type="button" className="se-btn primary small" onClick={() => stopDubbing(false)}>
                      <Square size={12} fill="currentColor" /> Stop &amp; keep
                    </button>
                  )}
                  {dubState !== 'processing' && (
                    <button
                      type="button"
                      className="se-btn danger-ghost small"
                      onClick={() => stopDubbing(true)}
                    >
                      <X size={13} /> Cancel
                    </button>
                  )}
                </div>
              </div>
              <div className="se-dub-hint">
                <Info size={12} />
                {dubState === 'recording'
                  ? 'The video plays in real time while your mic records. Stop when the line is done, or let the video finish.'
                  : 'Position the playhead where the dialogue should start — recording begins after the countdown.'}
              </div>
            </div>
          )}

          {exporting && (
            <div className="se-export-bar">
              <div className="se-export-row">
                <span className="se-export-label">
                  <Loader2 size={14} className="se-spin" />
                  {exportJob && exportJob.kind === 'cut'
                    ? (exportJob.total > 1
                      ? `Exporting cut ${exportJob.index} of ${exportJob.total}… keep this tab open.`
                      : `Exporting cut ${exportJob.cutIndex}… keep this tab open.`)
                    : 'Recording in real time… keep this tab open.'}
                </span>
                <b>{Math.round(exportProgress * 100)}%</b>
                <button type="button" className="se-btn danger-ghost small" onClick={handleCancelExport}>
                  Cancel
                </button>
              </div>
              <div className="se-export-track">
                <span style={{ width: `${Math.round(exportProgress * 100)}%` }} />
              </div>
            </div>
          )}

          {exportError && (
            <div className="se-banner error" role="alert">
              <AlertTriangle size={16} />
              <span>{exportError}</span>
              <button type="button" className="se-banner-x" onClick={() => setExportError('')} aria-label="Dismiss error">
                <X size={14} />
              </button>
            </div>
          )}

          {exportResult && (
            <div className="se-result" role="status">
              <span className="se-result-icon"><CheckCircle2 size={19} /></span>
              <div className="se-result-txt">
                <b>Your mixed video is ready</b>
                <em>
                  {exportResult.name} · {formatBytes(exportResult.size)} · {exportResult.mime.includes('mp4') ? 'MP4' : 'WebM'}
                </em>
              </div>
              <a className="se-btn primary" href={exportResult.url} download={exportResult.name}>
                <Download size={15} /> Download video
              </a>
              <button
                type="button"
                className="se-icon-btn"
                onClick={() => setExportResult(null)}
                aria-label="Dismiss export result"
              >
                <X size={14} />
              </button>
            </div>
          )}

          {cutResults.length > 0 && (
            <div className="se-cuts-result" role="status">
              <div className="se-cuts-result-head">
                <span className="se-result-icon"><CheckCircle2 size={19} /></span>
                <div className="se-result-txt">
                  <b>Your cut videos are ready</b>
                  <em>
                    {cutResults.length} cut{cutResults.length === 1 ? '' : 's'} · each cut includes the original video and its mixed audio
                  </em>
                </div>
                <button
                  type="button"
                  className="se-icon-btn"
                  onClick={() => setCutResults([])}
                  aria-label="Dismiss cut videos"
                >
                  <X size={14} />
                </button>
              </div>
              <div className="se-cuts-result-list">
                {cutResults.map(r => (
                  <div className="se-cut-result" key={r.uid}>
                    <span className="se-cut-result-txt">
                      <b>Cut {r.cutIndex}</b>
                      <em>{r.name} · {formatBytes(r.size)} · {r.mime.includes('mp4') ? 'MP4' : 'WebM'}</em>
                    </span>
                    <a
                      className="se-btn primary small"
                      href={r.url}
                      download={r.name}
                      data-cut-index={r.cutIndex}
                    >
                      <Download size={13} /> Download
                    </a>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="se-work">
            <div className="se-preview-card">
              <div
                className={`se-video-wrap ${outputDims.h > outputDims.w ? 'portrait' : ''} ${!hasVideo ? 'audio-only' : ''}`}
                style={hasVideo ? { aspectRatio: `${outputDims.w} / ${outputDims.h}` } : undefined}
              >
                {hasVideo ? (
                  <canvas
                    ref={previewCanvasRef}
                    className="se-preview-canvas"
                    width={outputDims.w}
                    height={outputDims.h}
                    onClick={handlePlayPause}
                    aria-label="Video preview"
                  />
                ) : (
                  <div className="se-audio-project-preview" onClick={handlePlayPause} role="button" tabIndex={0} onKeyDown={(e)=>{ if(e.key==='Enter'||e.key===' ') { e.preventDefault(); handlePlayPause(); } }}>
                    <div className="se-audio-project-preview-inner">
                      <span className="se-audio-project-preview-ic"><AudioWaveform size={28} /></span>
                      <b>Audio project</b>
                      <em>{clips.length} clip{clips.length === 1 ? '' : 's'} · {formatTime(meta.duration, 1)} · use the timeline below to trim, split, and edit</em>
                    </div>
                  </div>
                )}
                {!ready && (
                  <div className="se-video-overlay">
                    <Loader2 size={26} className="se-spin" />
                    <span>Preparing video preview…</span>
                  </div>
                )}
                {ready && !isPlaying && !locked && (
                  <button type="button" className="se-big-play" onClick={handlePlayPause} aria-label="Play video">
                    <Play size={26} fill="currentColor" />
                  </button>
                )}
                {ready && (videoMuted || videoVolume === 0) && !exporting && !dubActive && (
                  <span className="se-muted-badge"><VolumeX size={12} /> Original muted</span>
                )}
                {ready && (
                  <span className="se-format-badge" title={aspectInfo.hint}>
                    <Crop size={11} /> {aspectInfo.label} · {outputDims.w}×{outputDims.h}
                  </span>
                )}
                {exporting && (
                  <span className="se-rec-badge"><span className="se-rec-dot" /> REC</span>
                )}
                {dubState === 'recording' && (
                  <span className="se-rec-badge dub"><span className="se-rec-dot" /> REC · DUB</span>
                )}
              </div>
              <div className="se-transport">
                <button
                  type="button"
                  className="se-transport-btn"
                  onClick={() => seekTo(0)}
                  disabled={!ready || locked}
                  title="Back to start"
                  aria-label="Back to start"
                >
                  <SkipBack size={16} />
                </button>
                <button
                  type="button"
                  className="se-transport-btn play"
                  onClick={handlePlayPause}
                  disabled={!ready || locked}
                  aria-label={isPlaying ? 'Pause' : 'Play'}
                >
                  {isPlaying
                    ? <Pause size={17} fill="currentColor" />
                    : <Play size={17} fill="currentColor" />}
                </button>
                <span className="se-time">
                  <b ref={curTimeRef}>{formatTime(0, 1)}</b>
                  <em>/ {ready ? formatTime(meta.duration, 1) : '0:00.0'}</em>
                </span>
                <span className="se-transport-hint">
                  <Headphones size={14} /> Preview cuts, original audio, effects and voiceover together
                </span>
              </div>
              {hasVideo ? (
                <div className={`se-mixbar ${videoMuted ? 'muted' : ''}`}>
                  <button
                    type="button"
                    className={`se-mute-btn ${videoMuted ? 'muted' : ''}`}
                    onClick={handleToggleMute}
                    disabled={!ready || locked}
                    aria-pressed={videoMuted}
                    title={videoMuted ? 'Unmute original video audio' : 'Mute original video audio'}
                  >
                    {videoMuted ? <VolumeX size={15} /> : <Volume2 size={15} />}
                    <span>{videoMuted ? 'Original muted' : 'Original audio'}</span>
                  </button>
                  <input
                    type="range"
                    className="se-mix-range"
                    min="0"
                    max="2"
                    step="0.05"
                    value={videoVolume}
                    disabled={!ready || locked || videoMuted}
                    onChange={e => handleVideoVolumeChange(Number.parseFloat(e.target.value))}
                    aria-label="Original video audio volume"
                  />
                  <span className="se-mix-val">{videoMuted ? 'Muted' : `${Math.round(videoVolume * 100)}%`}</span>
                </div>
              ) : (
                <div className="se-audio-project-note">
                  <Info size={13} /> Audio-only project. Add a video anytime to export a mixed video.
                </div>
              )}
            </div>

            <SfxLibrary
              tab={libTab}
              onTabChange={handleTabChange}
              query={query}
              onQueryChange={setQuery}
              category={category}
              onCategoryChange={setCategory}
              effects={filteredEffects}
              searchMeta={searchResult}
              customAssets={filteredCustom}
              customCount={customAssets.length}
              playingSampleId={auditionId}
              onAudition={handleAudition}
              onAdd={addEffect}
              onRemoveAsset={removeCustomAsset}
              onUploadClick={() => audioInputRef.current?.click()}
              onUploadFiles={addCustomAudioFiles}
              onStartDub={startDubbing}
              hasVideo={ready}
              busy={locked}
              recording={dubActive}
              decoding={decodingAudio}
            />
          </div>

          <div className="se-timeline-card">
            <div className="se-timeline-head">
              <div className="se-timeline-title">
                <span className="se-timeline-ic"><Film size={16} /></span>
                <div>
                  <b>Video &amp; sound timeline</b>
                  <em>
                    {videoClips.length} video clip{videoClips.length === 1 ? '' : 's'} ·{' '}
                    {clips.length
                      ? `${clips.length} sound clip${clips.length === 1 ? '' : 's'}`
                      : 'no sound yet'} · {formatTime(meta.duration)}
                  </em>
                </div>
              </div>
              <div className="se-timeline-tools">
                <div className="se-mode-tabs" role="tablist" aria-label="Editing mode">
                  <button
                    type="button"
                    role="tab"
                    aria-selected={editMode === 'video'}
                    className={`se-mode-tab ${editMode === 'video' ? 'active' : ''}`}
                    onClick={() => switchEditMode('video')}
                    disabled={locked}
                    title="Video editing: cut, split, trim and frame video clips"
                  >
                    <Film size={13} /> Video
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={editMode === 'audio'}
                    className={`se-mode-tab audio ${editMode === 'audio' ? 'active' : ''}`}
                    onClick={() => switchEditMode('audio')}
                    disabled={locked}
                    title="Audio editing: trim, split, delete and range-select audio"
                  >
                    <AudioWaveform size={13} /> Audio
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={editMode === 'vfx'}
                    className={`se-mode-tab ${editMode === 'vfx' ? 'active' : ''}`}
                    onClick={() => switchEditMode('vfx')}
                    disabled={locked}
                    title="VFX: text/stickers, green screen, particles"
                  >
                    <SlidersHorizontal size={13} /> VFX
                  </button>
                </div>
                <div className="se-zoom">
                  <button
                    type="button"
                    onClick={() => changeZoom(1 / 1.5)}
                    disabled={zoom <= 1}
                    aria-label="Zoom out"
                    title="Zoom out"
                  >
                    <ZoomOut size={14} />
                  </button>
                  <span>{zoom.toFixed(1)}×</span>
                  <button
                    type="button"
                    onClick={() => changeZoom(1.5)}
                    disabled={zoom >= MAX_ZOOM}
                    aria-label="Zoom in"
                    title="Zoom in"
                  >
                    <ZoomIn size={14} />
                  </button>
                  {zoom > 1 && (
                    <button
                      type="button"
                      className="se-zoom-reset"
                      onClick={() => setZoom(1)}
                      aria-label="Reset zoom"
                      title="Reset zoom"
                    >
                      <RotateCcw size={13} />
                    </button>
                  )}
                </div>
                {clips.length > 0 && (
                  <button
                    type="button"
                    className="se-btn danger-ghost small"
                    onClick={clearClips}
                    disabled={locked}
                  >
                    <Trash2 size={13} /> Clear audio
                  </button>
                )}
              </div>
            </div>

            <div className={`se-mode-hint ${editMode}`}>
              {(editMode === 'video' || editMode === 'vfx') ? (
                <><Film size={13} /><span><b>Video mode.</b> Split, trim, reorder and frame video clips. Switch to <button type="button" className="se-inline-link" onClick={() => switchEditMode('audio')} disabled={locked}>Audio</button> or <button type="button" className="se-inline-link" onClick={() => switchEditMode('vfx')} disabled={locked}>VFX</button>.</span></>
              ) : editMode === 'audio' ? (
                <><AudioWaveform size={13} /><span><b>Audio mode.</b> Split, trim, delete and range-select audio. Drag on the timeline (or use Select range) to mark a section.</span></>
              ) : (
                <><SlidersHorizontal size={13} /><span><b>VFX mode.</b> Add text/stickers, green screen (chroma key), and particle effects. Preview/export will include them.</span></>
              )}
            </div>

            {(editMode === 'video' || editMode === 'vfx') ? (
              <div className={`se-vedit-bar ${locked ? 'locked' : ''}`}>
                <div className="se-vedit-actions">
                  <button
                    type="button"
                    className="se-btn ghost small"
                    onClick={() => clipInputRef.current?.click()}
                    disabled={locked || loadingVideo}
                    title="Insert a video clip at the playhead (splits the current clip if needed)"
                  >
                    {loadingVideo ? <Loader2 size={13} className="se-spin" /> : <Plus size={13} />} Add clip
                  </button>
                  <button
                    type="button"
                    className="se-btn ghost small"
                    onClick={handleSplitVideo}
                    disabled={locked}
                    title="Split the clip under the playhead"
                  >
                    <Scissors size={13} /> Split at playhead
                  </button>
                  {trimClip && trimAsset && (
                    <button
                      type="button"
                      className={`se-btn ghost small se-trim-toggle ${trimPanelOpen ? 'active' : ''}`}
                      onClick={() => setTrimPanelOpen(v => !v)}
                      disabled={locked}
                      aria-expanded={trimPanelOpen}
                      aria-controls="se-source-trim-panel"
                      title={trimPanelOpen
                        ? 'Hide the source trim controls'
                        : 'Open the visual trim controls for the full original video'}
                    >
                      {trimPanelOpen ? <X size={13} /> : <Scissors size={13} />}
                      {trimPanelOpen ? 'Close trim' : 'Trim video'}
                      {!trimPanelOpen && trimClipIsTrimmed && (
                        <span className="se-trim-toggle-dot" title="Current clip is trimmed" />
                      )}
                    </button>
                  )}
                  <button
                    type="button"
                    className="se-btn ghost small"
                    onClick={() => selectedVideoClip && deleteVideoClip(selectedVideoClip.id)}
                    disabled={locked || !selectedVideoClip || videoClips.length <= 1}
                    title={videoClips.length <= 1 ? 'Split first, then delete the part you do not want' : 'Delete the selected video clip'}
                  >
                    <Trash2 size={13} /> Delete clip
                  </button>
                  <button
                    type="button"
                    className={`se-btn ghost small se-trim-toggle ${lookPanelOpen ? 'active' : ''}`}
                    onClick={() => setLookPanelOpen(v => !v)}
                    disabled={locked}
                    aria-expanded={lookPanelOpen}
                    aria-controls="se-look-panel"
                    title="Color filters, fades, and text overlay"
                  >
                    <SlidersHorizontal size={13} /> {lookPanelOpen ? 'Close look' : 'Look & text'}
                  </button>
                  <button type="button" className="se-btn ghost small" onClick={duplicateSelectedVideoClip} disabled={locked || !selectedVideoClip} title="Duplicate selected video clip (D)">Duplicate</button>
                  <button type="button" className="se-btn ghost small" onClick={snapshotFrame} disabled={locked || !hasVideo} title="Save current frame as PNG">Snapshot</button>
                </div>
                <div className="se-format-bar" role="group" aria-label="Video format">
                  <span className="se-format-label"><Crop size={13} /> Format</span>
                  {ASPECT_PRESETS.map(p => (
                    <button
                      key={p.id}
                      type="button"
                      className={`se-format-btn ${projectAspect === p.id ? 'active' : ''}`}
                      onClick={() => handleAspectChange(p.id)}
                      disabled={locked}
                      title={p.hint}
                    >
                      {p.label}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              <div className={`se-vedit-bar se-aedit-bar ${locked ? 'locked' : ''}`}>
                <div className="se-vedit-actions">
                  <button
                    type="button"
                    className="se-btn ghost small"
                    onClick={() => { setLibTab('mine'); audioInputRef.current?.click(); }}
                    disabled={locked || !ready}
                    title="Upload your own audio or music file"
                  >
                    <Upload size={13} /> Add audio
                  </button>
                  <button
                    type="button"
                    className="se-btn ghost small"
                    onClick={startDubbing}
                    disabled={locked || !ready}
                    title="Record a voiceover starting at the playhead"
                  >
                    <Mic size={13} /> Record voice
                  </button>
                  <button
                    type="button"
                    className="se-btn ghost small"
                    onClick={handleSplitAudio}
                    disabled={locked || clips.length === 0}
                    title="Split the audio clip under the playhead"
                  >
                    <Scissors size={13} /> Split audio
                  </button>
                  {selectedClip && (
                    <button
                      type="button"
                      className={`se-btn ghost small se-trim-toggle audio ${audioTrimOpen ? 'active' : ''}`}
                      onClick={() => setAudioTrimOpen(v => !v)}
                      disabled={locked}
                      aria-expanded={audioTrimOpen}
                      aria-controls="se-audio-trim-panel"
                      title={audioTrimOpen ? 'Hide audio source trim controls' : 'Open visual trim controls for the selected audio clip'}
                    >
                      {audioTrimOpen ? <X size={13} /> : <AudioWaveform size={13} />}
                      {audioTrimOpen ? 'Close trim' : 'Trim audio'}
                      {!audioTrimOpen && selectedAudioTrimmed && (
                        <span className="se-trim-toggle-dot" title="This audio clip is trimmed" />
                      )}
                    </button>
                  )}
                  <button
                    type="button"
                    className={`se-btn ghost small ${audioCaptionsOpen ? 'active' : ''}`}
                    onClick={() => setAudioCaptionsOpen(v => !v)}
                    disabled={locked}
                    aria-expanded={audioCaptionsOpen}
                    title={audioCaptionsOpen ? 'Hide captions and subtitles' : 'Open captions and subtitles'}
                  >
                    <Captions size={13} /> {audioCaptionsOpen ? 'Close captions' : 'Captions'}{captions.length ? ` (${captions.length})` : ''}
                  </button>
                  <button
                    type="button"
                    className="se-btn danger-ghost small"
                    onClick={deleteSelectedAudio}
                    disabled={locked || !selectedClip}
                    title="Delete the selected audio clip"
                  >
                    <Trash2 size={13} /> Delete audio
                  </button>
                </div>
                <div className="se-audio-range-tools">
                  <button
                    type="button"
                    className={`se-btn ghost small se-range-toggle ${rangeMode ? 'active' : ''}`}
                    onClick={() => setRangeMode(v => !v)}
                    disabled={locked}
                    aria-pressed={rangeMode}
                    title={rangeMode ? 'Range selection on: drag on the timeline to mark a section' : 'Turn on range selection, then drag on the timeline to mark a section'}
                  >
                    <Brackets size={13} /> {rangeMode ? 'Selecting range…' : 'Select range'}
                  </button>
                  {selectedClip && (
                    <button
                      type="button"
                      className="se-btn ghost small"
                      onClick={useSelectedClipForRange}
                      disabled={locked}
                      title="Use the selected audio clip's start and end as the range"
                    >
                      <MousePointer2 size={13} /> Clip range
                    </button>
                  )}
                </div>
              </div>
            )}

            {editMode === 'audio' && (
              <div className={`se-range-bar ${locked ? 'locked' : ''} ${audioRangeActive ? 'active' : ''}`}>
                <div className="se-range-main">
                  <span className="se-range-label"><Brackets size={13} /> Audio range</span>
                  {audioRangeActive ? (
                    <>
                      <TimeField
                        label="Range start"
                        value={audioRangeSafe.start}
                        min={0}
                        max={audioRangeSafe.end}
                        onChange={v => setAudioRangeEdge('start', v)}
                        disabled={locked}
                      />
                      <TimeField
                        label="Range end"
                        value={audioRangeSafe.end}
                        min={audioRangeSafe.start}
                        max={meta.duration}
                        onChange={v => setAudioRangeEdge('end', v)}
                        disabled={locked}
                      />
                      <span className="se-range-dur">
                        Length <b>{formatTime(audioRangeSafe.end - audioRangeSafe.start, 1)}</b>
                      </span>
                    </>
                  ) : (
                    <span className="se-range-empty">
                      Drag on the timeline to select a range, or press <b>Clip range</b> for the selected audio clip. You can also hold <b>Shift</b> and drag.
                    </span>
                  )}
                </div>
                <div className="se-range-actions">
                  <button
                    type="button"
                    className="se-btn ghost small"
                    onClick={splitAudioAtRange}
                    disabled={locked || !audioRangeActive}
                    title="Split audio clips at the range start and end"
                  >
                    <Scissors size={13} /> Split range
                  </button>
                  <button
                    type="button"
                    className="se-btn danger-ghost small"
                    onClick={deleteAudioRange}
                    disabled={locked || !audioRangeActive}
                    title="Delete audio inside the selected range"
                  >
                    <Trash2 size={13} /> Delete range
                  </button>
                  {audioRangeActive && (
                    <button
                      type="button"
                      className="se-btn ghost small"
                      onClick={clearAudioRange}
                      disabled={locked}
                      title="Clear the selected range"
                    >
                      <X size={13} /> Clear
                    </button>
                  )}
                </div>
              </div>
            )}

            {editMode === 'audio' && audioCaptionsOpen && (
              <div className="se-look-panel se-captions-panel">
                <div className="se-look-head">
                  <div>
                    <b>Captions &amp; subtitles</b>
                    <em>Transcribe with live captions, import SRT/VTT, or add timed captions. Burned into video export and exportable as SRT.</em>
                  </div>
                </div>
                {captionsPanel}
              </div>
            )}

            {(editMode === 'video' || editMode === 'vfx') && (
              <div className={`se-limit-bar ${limitOver ? 'over' : ''} ${locked ? 'locked' : ''}`}>
                <div className="se-limit-main">
                  <span className="se-limit-label"><Timer size={13} /> Timeline limit</span>
                  <select
                    className="se-limit-select"
                    value={limitId}
                    disabled={locked}
                    onChange={e => handleLimitChange(e.target.value)}
                    aria-label="Timeline duration limit"
                  >
                    {TIMELINE_LIMITS.map(l => (
                      <option key={l.id} value={l.id}>
                        {l.id === 'none' ? 'No limit' : l.id === 'custom' ? 'Custom…' : `${l.label} — ${l.hint}`}
                      </option>
                    ))}
                  </select>
                  {limitId === 'custom' && (
                    <label className="se-limit-custom">
                      <input
                        type="number"
                        min="1"
                        max="3600"
                        step="1"
                        value={customLimit}
                        disabled={locked}
                        onChange={e => setCustomLimit(e.target.value)}
                        onBlur={handleCustomLimitBlur}
                        onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur(); }}
                        aria-label="Custom timeline limit in seconds"
                      />
                      <em>s</em>
                    </label>
                  )}
                  <span className={`se-limit-status ${limitOver ? 'over' : activeLimit > 0 ? 'ok' : ''}`}>
                    {activeLimit > 0
                      ? (limitOver
                        ? `${formatTime(timelineDuration, 1)} / ${limitLabel} · ${(timelineDuration - activeLimit).toFixed(1)}s over limit`
                        : `${formatTime(timelineDuration, 1)} / ${limitLabel} · fits the limit`)
                      : 'No limit set · pick 60s for Shorts / Reels'}
                  </span>
                </div>
                {activeLimit > 0 && limitOver && (
                  <div className="se-limit-actions">
                    <button
                      type="button"
                      className="se-btn danger-ghost small"
                      onClick={applyTimelineLimit}
                      disabled={locked}
                      title={`Trim the timeline down to ${limitLabel}`}
                    >
                      <Scissors size={13} /> Trim to {limitLabel}
                    </button>
                    <button
                      type="button"
                      className="se-btn ghost small"
                      onClick={splitAtTimelineLimit}
                      disabled={locked}
                      title={`Split the clip at ${limitLabel}`}
                    >
                      Split at {limitLabel}
                    </button>
                  </div>
                )}
              </div>
            )}

            {trimPanelOpen && trimClip && trimAsset && (
              <div id="se-source-trim-panel" className="se-trim-wrap">
                <SourceTrimPanel
                  clip={trimClip}
                  asset={trimAsset}
                  clipIndex={trimClipIndex}
                  clipCount={videoClips.length}
                  selected={trimClip.id === selectedVideoClipId}
                  locked={locked}
                  trackRef={sourceTrimRef}
                  onSelect={selectVideoClip}
                  onTrimStart={(e, clip) => startSourceTrim(e, clip, 'start')}
                  onTrimEnd={(e, clip) => startSourceTrim(e, clip, 'end')}
                  onNudge={nudgeSourceTrim}
                  onReset={resetVideoClipTrim}
                />
              </div>
            )}

            {editMode === 'vfx' && (
              <div className="se-look-panel se-vfx-panel">
                <div className="se-look-head">
                  <div>
                    <b>VFX Studio</b>
                    <em>Green screen (chroma key), text/sticker overlays, and particle effects. Included in preview/export.</em>
                  </div>
                  <div style={{display:'flex',gap:8,flexWrap:'wrap'}}>
                    <button type="button" className="se-btn ghost small" onClick={() => addVfxOverlay('text')} disabled={locked}>+ Text</button>
                    <button type="button" className="se-btn ghost small" onClick={() => addVfxOverlay('sticker')} disabled={locked}>+ Sticker</button>
                    <label className="se-btn ghost small" style={{cursor: locked ? 'not-allowed' : 'pointer'}}>
                      + Image/Logo
                      <input type="file" accept="image/*" style={{display:'none'}} disabled={locked} onChange={e => { const f = e.target.files?.[0]; if (f) addVfxImageOverlay(f); e.target.value=''; }} />
                    </label>
                    <button type="button" className="se-btn ghost small" onClick={() => { setChromaKey(normalizeChromaKey({ enabled: false, color:'#00ff00', similarity:28, softness:14, spill:0.4 })); setChromaBg({type:'transparent',color:'#000000',imageSrc:'',imageName:''}); chromaBgImageRef.current=null; setVfxOverlays([]); setParticleEffect('none'); stopDictation(false); setCaptions([]); }} disabled={locked}>Reset VFX</button>
                  </div>
                </div>

                <div className="se-vfx-grid">
                  <div className="se-vfx-card">
                    <div className="se-vfx-card-head"><b>Green screen (Chroma key)</b><label className="se-vfx-check"><input type="checkbox" checked={!!chromaKey.enabled} disabled={locked} onChange={e => setChromaKey(k => ({...k, enabled: e.target.checked}))} /> Enable</label></div>
                    <div className="se-look-grid">
                      <label className="se-field se-look-color"><span>Key color</span><input type="color" value={chromaKey.color || '#00ff00'} disabled={locked} onChange={e => setChromaKey(k => ({...k, color:e.target.value}))} /></label>
                      <label className="se-field"><span>Similarity <b>{chromaKey.similarity}</b></span><input type="range" min="1" max="80" value={chromaKey.similarity} disabled={locked} onChange={e => setChromaKey(k => ({...k, similarity:Number(e.target.value)}))} /></label>
                      <label className="se-field"><span>Softness <b>{chromaKey.softness}</b></span><input type="range" min="0" max="60" value={chromaKey.softness} disabled={locked} onChange={e => setChromaKey(k => ({...k, softness:Number(e.target.value)}))} /></label>
                      <label className="se-field"><span>Spill <b>{Math.round((chromaKey.spill||0)*100)}%</b></span><input type="range" min="0" max="100" value={Math.round((chromaKey.spill||0)*100)} disabled={locked} onChange={e => setChromaKey(k => ({...k, spill:Number(e.target.value)/100}))} /></label>
                    </div>
                    <div className="se-look-grid" style={{marginTop:8}}>
                      <label className="se-field"><span>Background</span>
                        <select className="se-speed-select" value={chromaBg.type} disabled={locked} onChange={e => setChromaBg(prev => ({ ...prev, type: e.target.value }))}>
                          <option value="transparent">Transparent / Black</option>
                          <option value="color">Solid color</option>
                          <option value="image">Image</option>
                        </select>
                      </label>
                      <label className="se-field se-look-color"><span>BG color</span><input type="color" value={chromaBg.color || '#000000'} disabled={locked || chromaBg.type!=='color'} onChange={e => setChromaBg(prev => ({ ...prev, color: e.target.value }))} /></label>
                      <label className="se-field" style={{gridColumn:'span 2'}}>
                        <span>BG image {chromaBg.imageName ? <b>{chromaBg.imageName}</b> : null}</span>
                        <input type="file" accept="image/*" disabled={locked} onChange={e => { const f=e.target.files?.[0]; if (f) setChromaBackgroundImage(f); e.target.value=''; }} />
                      </label>
                    </div>
                    <p className="se-vfx-note">Tip: use a solid green/blue background. Keyed area can be replaced with a color or image.</p>
                  </div>

                  <div className="se-vfx-card">
                    <div className="se-vfx-card-head"><b>Particles</b></div>
                    <div className="se-look-presets">
                      {[
                        {id:'none',label:'None'},
                        {id:'confetti',label:'Confetti'},
                        {id:'snow',label:'Snow'},
                        {id:'sparkle',label:'Sparkles'},
                      ].map(p => (
                        <button key={p.id} type="button" className={`se-look-preset ${particleEffect===p.id?'active':''}`} disabled={locked} onClick={() => setParticleEffect(p.id)}>{p.label}</button>
                      ))}
                    </div>
                  </div>
                </div>

                <div className="se-vfx-overlays">
                  <div className="se-vfx-card-head"><b>Overlays ({vfxOverlays.length})</b><span className="se-vfx-note">Text and stickers are rendered on preview/export.</span></div>
                  {vfxOverlays.length === 0 ? (
                    <div className="se-vfx-empty">No overlays yet. Add a title or sticker.</div>
                  ) : (
                    <div className="se-vfx-overlay-list">
                      {vfxOverlays.map((o, idx) => (
                        <div key={o.id} className="se-vfx-overlay-row">
                          <div className="se-vfx-overlay-row-top">
                            <b>{o.type === 'sticker' ? 'Sticker' : 'Text'} {idx + 1}</b>
                            <div style={{display:'flex',gap:6}}>
                              <button type="button" className="se-btn ghost small" disabled={locked} onClick={() => updateVfxOverlay(o.id, { enabled: !o.enabled })}>{o.enabled ? 'Hide' : 'Show'}</button>
                              <button type="button" className="se-btn danger-ghost small" disabled={locked} onClick={() => removeVfxOverlay(o.id)}>Remove</button>
                            </div>
                          </div>
                          <div className="se-vfx-overlay-grid">
                            {o.type === 'image' ? (
                              <label className="se-field se-look-text-field"><span>Image</span><div style={{fontSize:12,color:'#cbd5e1',padding:'8px 0'}}>{o.name || 'Image overlay'}</div></label>
                            ) : (
                              <label className="se-field se-look-text-field"><span>{o.type === 'sticker' ? 'Sticker' : 'Text'}</span><input type="text" value={o.text} maxLength={120} disabled={locked} onChange={e => updateVfxOverlay(o.id, { text: e.target.value })} /></label>
                            )}
                            {o.type !== 'image' ? (
                              <label className="se-field se-look-color"><span>Color</span><input type="color" value={o.color || '#ffffff'} disabled={locked} onChange={e => updateVfxOverlay(o.id, { color: e.target.value })} /></label>
                            ) : <div />}
                            <label className="se-field"><span>X <b>{o.x}%</b></span><input type="range" min="0" max="100" value={o.x} disabled={locked} onChange={e => updateVfxOverlay(o.id, { x: Number(e.target.value) })} /></label>
                            <label className="se-field"><span>Y <b>{o.y}%</b></span><input type="range" min="0" max="100" value={o.y} disabled={locked} onChange={e => updateVfxOverlay(o.id, { y: Number(e.target.value) })} /></label>
                            <label className="se-field"><span>Size <b>{o.size}</b></span><input type="range" min="8" max="160" value={o.size} disabled={locked} onChange={e => updateVfxOverlay(o.id, { size: Number(e.target.value) })} /></label>
                            <label className="se-field"><span>Opacity <b>{Math.round(o.opacity*100)}%</b></span><input type="range" min="10" max="100" value={Math.round(o.opacity*100)} disabled={locked} onChange={e => updateVfxOverlay(o.id, { opacity: Number(e.target.value)/100 })} /></label>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {captionsPanel}
              </div>
            )}

            {(editMode === 'video' || editMode === 'vfx') && lookPanelOpen && (
              <div id="se-look-panel" className="se-look-panel">
                <div className="se-look-head">
                  <div>
                    <b>Look &amp; text</b>
                    <em>Color adjustments, fades, and a simple title overlay (applied to preview/export).</em>
                  </div>
                  <button type="button" className="se-btn ghost small" onClick={() => { setVideoAdjustments(normalizeVideoAdjustments({})); setTextOverlay(normalizeTextOverlay({ text: '', enabled: false })); }} disabled={locked}>Reset</button>
                </div>
                <div className="se-look-presets">
                  {VIDEO_FILTER_PRESETS.map(p => (
                    <button
                      key={p.id}
                      type="button"
                      className={`se-look-preset ${videoAdjustments.brightness===p.filter.brightness && videoAdjustments.contrast===p.filter.contrast && videoAdjustments.saturate===p.filter.saturate && videoAdjustments.sepia===p.filter.sepia && videoAdjustments.grayscale===p.filter.grayscale && videoAdjustments.hue===p.filter.hue ? 'active' : ''}`}
                      onClick={() => setVideoAdjustments(a => normalizeVideoAdjustments({ ...a, ...p.filter }))}
                      disabled={locked}
                    >{p.label}</button>
                  ))}
                </div>
                <div className="se-look-grid">
                  <label className="se-field"><span>Brightness <b>{videoAdjustments.brightness}%</b></span><input type="range" min="50" max="150" value={videoAdjustments.brightness} disabled={locked} onChange={e => setVideoAdjustments(a => ({...a, brightness: Number(e.target.value)}))} /></label>
                  <label className="se-field"><span>Contrast <b>{videoAdjustments.contrast}%</b></span><input type="range" min="50" max="160" value={videoAdjustments.contrast} disabled={locked} onChange={e => setVideoAdjustments(a => ({...a, contrast: Number(e.target.value)}))} /></label>
                  <label className="se-field"><span>Saturation <b>{videoAdjustments.saturate}%</b></span><input type="range" min="0" max="200" value={videoAdjustments.saturate} disabled={locked} onChange={e => setVideoAdjustments(a => ({...a, saturate: Number(e.target.value)}))} /></label>
                  <label className="se-field"><span>Blur <b>{Number(videoAdjustments.blur||0).toFixed(1)}px</b></span><input type="range" min="0" max="10" step="0.5" value={videoAdjustments.blur||0} disabled={locked} onChange={e => setVideoAdjustments(a => ({...a, blur: Number(e.target.value)}))} /></label>
                  <label className="se-field"><span>Vignette <b>{Math.round(videoAdjustments.vignette||0)}%</b></span><input type="range" min="0" max="100" value={videoAdjustments.vignette||0} disabled={locked} onChange={e => setVideoAdjustments(a => ({...a, vignette: Number(e.target.value)}))} /></label>
                  <label className="se-field"><span>Fade in <b>{Number(videoAdjustments.fadeIn||0).toFixed(1)}s</b></span><input type="range" min="0" max="5" step="0.1" value={videoAdjustments.fadeIn||0} disabled={locked} onChange={e => setVideoAdjustments(a => ({...a, fadeIn: Number(e.target.value)}))} /></label>
                  <label className="se-field"><span>Fade out <b>{Number(videoAdjustments.fadeOut||0).toFixed(1)}s</b></span><input type="range" min="0" max="5" step="0.1" value={videoAdjustments.fadeOut||0} disabled={locked} onChange={e => setVideoAdjustments(a => ({...a, fadeOut: Number(e.target.value)}))} /></label>
                </div>
                <div className="se-look-text">
                  <label className="se-field se-look-text-field"><span>Text overlay</span><input type="text" value={textOverlay.text} maxLength={120} placeholder="Add a title or caption..." disabled={locked} onChange={e => setTextOverlay(o => ({...o, text: e.target.value, enabled: e.target.value.trim().length > 0}))} /></label>
                  <label className="se-field se-look-color"><span>Color</span><input type="color" value={textOverlay.color || '#ffffff'} disabled={locked} onChange={e => setTextOverlay(o => ({...o, color: e.target.value}))} /></label>
                  <label className="se-field"><span>Size <b>{textOverlay.size}px</b></span><input type="range" min="18" max="96" value={textOverlay.size} disabled={locked} onChange={e => setTextOverlay(o => ({...o, size: Number(e.target.value)}))} /></label>
                  <label className="se-field"><span>Vertical <b>{textOverlay.y}%</b></span><input type="range" min="5" max="95" value={textOverlay.y} disabled={locked} onChange={e => setTextOverlay(o => ({...o, y: Number(e.target.value)}))} /></label>
                </div>
              </div>
            )}

            {editMode === 'audio' && audioTrimOpen && selectedClip && selectedDef && (
              <div id="se-audio-trim-panel" className="se-trim-wrap">
                <AudioTrimPanel
                  clip={selectedClip}
                  effect={selectedDef}
                  buffer={selectedAudioBuffer}
                  rate={selectedFxRate}
                  fullDuration={selectedAudioSourceDur}
                  selected={true}
                  locked={locked}
                  trackRef={audioTrimRef}
                  onSelect={selectAudioClip}
                  onTrimStart={(e, clip) => startAudioSourceTrim(e, clip, 'start')}
                  onTrimEnd={(e, clip) => startAudioSourceTrim(e, clip, 'end')}
                  onNudge={nudgeAudioSourceTrim}
                  onReset={resetAudioClipSourceTrim}
                />
              </div>
            )}

            <div className={`se-timeline-scroll ${locked ? 'locked' : ''}`}>
              <div
                ref={timelineContentRef}
                className={`se-timeline-content ${locked ? 'locked' : ''} ${editMode === 'audio' && rangeMode ? 'range-pick' : ''}`}
                style={{ width: `${zoom * 100}%` }}
                onPointerDown={handleTimelinePointerDown}
              >
                <div className="se-ruler">
                  {meta.duration > 0 && ticks.list.map((t, i) => (
                    <span
                      key={i}
                      className={`se-tick ${i === 0 ? 'first' : ''}`}
                      style={{ left: `${(t / meta.duration) * 100}%` }}
                    >
                      {i % labelEvery === 0 && <em>{rulerLabel(t, ticks.step)}</em>}
                    </span>
                  ))}
                </div>
                <div className={`se-video-track ${locked ? 'locked' : ''}`}>
                  {videoClips.map((clip, i) => (
                    <VideoClipBlock
                      key={clip.id}
                      clip={clip}
                      asset={videoAssetMap[clip.assetId] || null}
                      start={videoStarts[i] || 0}
                      totalDuration={meta.duration || 1}
                      selected={clip.id === selectedVideoClipId}
                      locked={locked}
                      onSelect={selectVideoClip}
                      onDragStart={startReorderVideoClip}
                      onTrimStart={startVideoTrimStart}
                      onTrimEnd={startVideoTrimEnd}
                    />
                  ))}
                  {(videoMuted || videoVolume === 0) && (
                    <span className="se-video-muted-tag" aria-label="Original audio muted">
                      <VolumeX size={11} /> muted
                    </span>
                  )}
                </div>
                <div
                  className="se-audio-track"
                  style={{ height: `${laneLayout.count * 54 + 8}px` }}
                >
                  {clips.length === 0 && (
                    <div className="se-track-empty">
                      <Plus size={14} /> Add effects, music or a voiceover from the library — it lands at the playhead
                    </div>
                  )}
                  {clips.map(clip => {
                    const def = customAssetMap[clip.sfxId] || SFX_MAP[clip.sfxId];
                    if (!def) return null;
                    return (
                      <ClipBlock
                        key={clip.id}
                        clip={clip}
                        effect={def}
                        buffer={buffersRef.current.get(clip.sfxId)}
                        selected={clip.id === selectedId}
                        videoDuration={meta.duration || 1}
                        locked={locked}
                        lane={laneLayout.map.get(clip.id) || 0}
                        rangePick={editMode === 'audio' && rangeMode}
                        onSelect={selectAudioClip}
                        onMoveStart={startMoveClip}
                        onTrimStart={startTrimClip}
                        onTrimLeft={startTrimClipLeft}
                        onDelete={deleteClip}
                      />
                    );
                  })}
                </div>
                {activeLimit > 0 && meta.duration > activeLimit && (
                  <>
                    <span
                      className="se-limit-shade"
                      style={{ left: `${limitPct}%` }}
                      aria-hidden="true"
                    />
                    <span
                      className={`se-limit-line ${limitPct > 86 ? 'near-end' : ''}`}
                      style={{ left: `${limitPct}%` }}
                      aria-hidden="true"
                    >
                      <em>{limitLabel} limit</em>
                    </span>
                  </>
                )}
                {audioRangeActive && meta.duration > 0 && (
                  <div className="se-audio-range-overlay" aria-hidden="true">
                    <span className="se-audio-range-dim left" style={{ width: `${(audioRangeSafe.start / meta.duration) * 100}%` }} />
                    <span
                      className="se-audio-range-window"
                      style={{
                        left: `${(audioRangeSafe.start / meta.duration) * 100}%`,
                        width: `${((audioRangeSafe.end - audioRangeSafe.start) / meta.duration) * 100}%`,
                      }}
                    >
                      <em>{formatTime(audioRangeSafe.end - audioRangeSafe.start, 1)}</em>
                    </span>
                    <span className="se-audio-range-dim right" style={{ left: `${(audioRangeSafe.end / meta.duration) * 100}%` }} />
                    <span className="se-audio-range-line start" style={{ left: `${(audioRangeSafe.start / meta.duration) * 100}%` }} />
                    <span className="se-audio-range-line end" style={{ left: `${(audioRangeSafe.end / meta.duration) * 100}%` }} />
                  </div>
                )}
                <div ref={playheadRef} className="se-playhead" style={{ left: '0%' }}>
                  <span className="se-playhead-knob" />
                </div>
              </div>
            </div>

            <div className={`se-timeline-foot ${locked ? 'locked' : ''}`}>
              {editMode === 'video' ? (
                <>
                  <span><GripVertical size={12} /> Drag video clips to reorder · drag clip edges to trim</span>
                  <span><Scissors size={12} /> Split at playhead, then delete what you do not need</span>
                  <span><Crop size={12} /> Use Trim video for visual source trim · 9:16 for Shorts</span>
                </>
              ) : (
                <>
                  <span><GripVertical size={12} /> Drag audio clips to move · drag left/right edges to trim</span>
                  <span><Scissors size={12} /> Split audio at playhead, or split/delete a selected range</span>
                  <span><Brackets size={12} /> Select range then delete/split · Trim audio opens the source waveform</span>
                </>
              )}
              <span><Download size={12} /> Export mixes video + audio cuts together</span>
            </div>

            {selectedVideoClip && selectedVideoAsset ? (
              <div className={`se-inspector ${locked ? 'locked' : ''}`}>
                <div className="se-inspector-head">
                  <span className="se-inspector-dot" style={{ background: '#60a5fa' }} />
                  <div className="se-inspector-title">
                    <b>{selectedVideoAsset.name}</b>
                    <em>
                      Video clip {selectedVideoIndex + 1} of {videoClips.length} · starts at {formatTime(videoStarts[selectedVideoIndex] || 0, 1)} · {selectedVideoClip.duration.toFixed(2)}s long · trim {selectedVideoClip.in.toFixed(2)}s–{Math.min(selectedVideoAsset.duration, selectedVideoClip.in + selectedVideoClip.duration).toFixed(2)}s
                    </em>
                  </div>
                  <div className="se-inspector-actions">
                    <button
                      type="button"
                      className="se-icon-btn"
                      onClick={() => moveVideoClip(selectedVideoClip.id, -1)}
                      disabled={locked || selectedVideoIndex <= 0}
                      title="Move clip earlier"
                      aria-label="Move clip earlier"
                    >
                      <ChevronLeft size={15} />
                    </button>
                    <button
                      type="button"
                      className="se-icon-btn"
                      onClick={() => moveVideoClip(selectedVideoClip.id, 1)}
                      disabled={locked || selectedVideoIndex >= videoClips.length - 1}
                      title="Move clip later"
                      aria-label="Move clip later"
                    >
                      <ChevronRight size={15} />
                    </button>
                    <button
                      type="button"
                      className="se-btn ghost small"
                      onClick={() => handleExportCut(selectedVideoIndex)}
                      disabled={locked}
                      title="Download only this cut with the audio mixed into it"
                    >
                      {exporting && exportJob && exportJob.kind === 'cut'
                        ? <Loader2 size={13} className="se-spin" />
                        : <Download size={13} />} Download cut
                    </button>
                    <button
                      type="button"
                      className="se-btn danger-ghost small"
                      onClick={() => deleteVideoClip(selectedVideoClip.id)}
                      disabled={locked || videoClips.length <= 1}
                    >
                      <Trash2 size={13} /> Remove
                    </button>
                  </div>
                </div>
                <div className="se-inspector-grid">
                  <TimeField
                    label="Trim start"
                    value={selectedVideoClip.in}
                    min={0}
                    max={Math.max(0, selectedVideoClip.in + selectedVideoClip.duration - MIN_VIDEO_CLIP)}
                    onChange={value => trimVideoClipStart(selectedVideoClip.id, value)}
                    disabled={locked}
                  />
                  <TimeField
                    label="Trim end"
                    value={Math.min(selectedVideoAsset.duration, selectedVideoClip.in + selectedVideoClip.duration)}
                    min={Math.min(selectedVideoAsset.duration, selectedVideoClip.in + MIN_VIDEO_CLIP)}
                    max={selectedVideoAsset.duration}
                    onChange={value => setVideoClipTrimEnd(selectedVideoClip.id, value)}
                    disabled={locked}
                  />
                  <TimeField
                    label="Trimmed length"
                    value={selectedVideoClip.duration}
                    min={MIN_VIDEO_CLIP}
                    max={Math.max(MIN_VIDEO_CLIP, selectedVideoAsset.duration - selectedVideoClip.in)}
                    onChange={value => setVideoClipDuration(selectedVideoClip.id, value)}
                    disabled={locked}
                  />
                  <label className="se-field se-field-compact">
                    <span>Speed <b>{Number(selectedVideoClip.speed || 1).toFixed(2).replace(/\.00$/,'').replace(/(\..*?)0+$/,'$1')}×</b></span>
                    <select className="se-speed-select" value={String(selectedVideoClip.speed || 1)} disabled={locked} onChange={e => setVideoClipSpeed(selectedVideoClip.id, Number(e.target.value))}>
                      {[0.25,0.5,0.75,1,1.25,1.5,2,3,4].map(v => <option key={v} value={v}>{v}×</option>)}
                    </select>
                  </label>
                  <label className="se-field se-field-compact">
                    <span>Zoom <b>{Math.round((selectedVideoClip.zoom || 1) * 100)}%</b></span>
                    <input
                      type="range"
                      min="1"
                      max="3"
                      step="0.05"
                      value={selectedVideoClip.zoom || 1}
                      disabled={locked}
                      onChange={e => setVideoClipFraming(selectedVideoClip.id, 'zoom', Number.parseFloat(e.target.value))}
                    />
                  </label>
                  <label className="se-field se-field-compact">
                    <span>Horizontal framing <b>{Math.round((selectedVideoClip.offsetX || 0) * 100)}%</b></span>
                    <input
                      type="range"
                      min="-1"
                      max="1"
                      step="0.05"
                      value={selectedVideoClip.offsetX || 0}
                      disabled={locked}
                      onChange={e => setVideoClipFraming(selectedVideoClip.id, 'offsetX', Number.parseFloat(e.target.value))}
                    />
                  </label>
                  <label className="se-field se-field-compact">
                    <span>Vertical framing <b>{Math.round((selectedVideoClip.offsetY || 0) * 100)}%</b></span>
                    <input
                      type="range"
                      min="-1"
                      max="1"
                      step="0.05"
                      value={selectedVideoClip.offsetY || 0}
                      disabled={locked}
                      onChange={e => setVideoClipFraming(selectedVideoClip.id, 'offsetY', Number.parseFloat(e.target.value))}
                    />
                  </label>
                  <button
                    type="button"
                    className="se-btn ghost small se-reframe-btn"
                    onClick={() => resetVideoClipFraming(selectedVideoClip.id)}
                    disabled={locked}
                  >
                    <RotateCcw size={13} /> Reset framing
                  </button>
                  <button type="button" className="se-btn ghost small" onClick={() => rotateVideoClip(selectedVideoClip.id, 90)} disabled={locked} title="Rotate 90°">Rotate 90°</button>
                  <button type="button" className="se-btn ghost small" onClick={() => toggleVideoFlip(selectedVideoClip.id, 'x')} disabled={locked} title="Flip horizontal">Flip H</button>
                  <button type="button" className="se-btn ghost small" onClick={() => toggleVideoFlip(selectedVideoClip.id, 'y')} disabled={locked} title="Flip vertical">Flip V</button>
                  <button type="button" className="se-btn ghost small" onClick={duplicateSelectedVideoClip} disabled={locked} title="Duplicate selected clip">Duplicate</button>
                  <button type="button" className="se-btn ghost small" onClick={snapshotFrame} disabled={locked || !hasVideo} title="Save current frame as PNG">Snapshot</button>
                </div>
                <div className="se-cut-audio-row">
                  <span className="se-cut-audio-label"><Mic size={12} /> Add your own audio to this cut</span>
                  <button
                    type="button"
                    className="se-btn ghost small"
                    onClick={() => handleCutAudioUpload(selectedVideoIndex)}
                    disabled={locked}
                    title="Upload music or a voice recording and place it at this cut's start"
                  >
                    <Upload size={13} /> Upload audio
                  </button>
                  <button
                    type="button"
                    className="se-btn ghost small"
                    onClick={() => handleCutDub(selectedVideoIndex)}
                    disabled={locked}
                    title="Record a voiceover starting at this cut"
                  >
                    <Mic size={13} /> Record voice
                  </button>
                </div>
                <div className="se-inspector-note">
                  <Info size={12} />
                  Framing is baked into the export. Pick 9:16 for Shorts / Reels, then zoom and pan this clip to fill the frame.
                  Audio placed at this cut&apos;s start is mixed into its cut download.
                </div>
              </div>
            ) : selectedClip && selectedDef ? (
              <div className={`se-inspector ${locked ? 'locked' : ''}`}>
                <div className="se-inspector-head">
                  <span
                    className="se-inspector-dot"
                    style={{ background: selectedDef.color || CATEGORY_COLORS[selectedDef.category] || '#64748b' }}
                  />
                  <div className="se-inspector-title">
                    <b>{selectedDef.name}</b>
                    <em>
                      {selectedDef.category === 'custom' ? `${selectedDef.desc} · ` : ''}
                      Starts at {formatTime(selectedClip.start, 1)} · {selectedClip.duration.toFixed(2)}s long
                      {selectedClip.loop ? ' · looping' : ''}
                    </em>
                  </div>
                  <button
                    type="button"
                    className="se-btn danger-ghost small"
                    onClick={() => deleteClip(selectedClip.id)}
                    disabled={locked}
                  >
                    <Trash2 size={13} /> Remove
                  </button>
                </div>
                <div className="se-inspector-grid">
                  <TimeField
                    label="Start time"
                    value={selectedClip.start}
                    min={0}
                    max={Math.max(0, meta.duration - selectedClip.duration)}
                    onChange={value => setClipStart(selectedClip.id, value)}
                    disabled={locked}
                  />
                  <TimeField
                    label="Length"
                    value={selectedClip.duration}
                    min={MIN_CLIP}
                    max={Math.max(MIN_CLIP, clipMaxDuration(selectedClip))}
                    onChange={value => setClipDuration(selectedClip.id, value)}
                    disabled={locked}
                  />
                  <TimeField
                    label="Fade in"
                    value={selectedClip.fadeIn || 0}
                    min={0}
                    max={Math.min(3, selectedClip.duration)}
                    onChange={value => setClipFade(selectedClip.id, 'fadeIn', value)}
                    disabled={locked}
                  />
                  <TimeField
                    label="Fade out"
                    value={selectedClip.fadeOut || 0}
                    min={0}
                    max={Math.min(3, selectedClip.duration)}
                    onChange={value => setClipFade(selectedClip.id, 'fadeOut', value)}
                    disabled={locked}
                  />
                  <label className="se-field se-field-volume">
                    <span>Volume <b>{Math.round(selectedClip.gain * 100)}%</b></span>
                    <input
                      type="range"
                      min="0"
                      max="2"
                      step="0.05"
                      value={selectedClip.gain}
                      disabled={locked}
                      onChange={e => setClipGain(selectedClip.id, Number.parseFloat(e.target.value))}
                    />
                  </label>
                  {canLoop && (
                    <label className="se-loop-toggle">
                      <input
                        type="checkbox"
                        checked={Boolean(selectedClip.loop)}
                        disabled={locked}
                        onChange={e => setClipLoop(selectedClip.id, e.target.checked)}
                      />
                      <Repeat size={13} />
                      <span>Loop this audio to fill the timeline</span>
                    </label>
                  )}
                </div>

                <div className="se-audio-tools">
                  <button
                    type="button"
                    className="se-btn ghost small"
                    onClick={() => normalizeClipLevel(selectedClip.id)}
                    disabled={locked || !selectedAudioBuffer}
                    title="Match this clip to a steady speech level so it sits evenly in the mix"
                  >
                    <Gauge size={13} /> Normalize level
                  </button>
                  <label
                    className="se-vfx-check se-duck-toggle"
                    title="Automatically lower other audio clips while this clip plays"
                  >
                    <input
                      type="checkbox"
                      checked={Boolean(selectedClip.duckSource)}
                      disabled={locked}
                      onChange={e => setClipDuckSource(selectedClip.id, e.target.checked)}
                    />
                    <Headphones size={13} />
                    <span>Duck other audio under this clip</span>
                  </label>
                </div>

                {!selectedClip.loop && selectedAudioSourceDur > 0.01 && (
                  <div className="se-audio-source-fields">
                    <div className="se-audio-source-head">
                      <span className="se-audio-source-label"><AudioWaveform size={12} /> Audio source trim</span>
                      <button
                        type="button"
                        className="se-btn ghost small"
                        onClick={() => resetAudioClipSourceTrim(selectedClip.id)}
                        disabled={locked || !selectedAudioTrimmed}
                        title="Restore full original audio"
                      >
                        <RotateCcw size={12} /> Reset source
                      </button>
                    </div>
                    <div className="se-inspector-grid se-audio-source-grid">
                      <TimeField
                        label="Source start"
                        value={selectedAudioSourceStart}
                        min={0}
                        max={Math.max(0, selectedAudioSourceEnd - MIN_CLIP * selectedFxRate)}
                        onChange={value => setAudioClipSourceStart(selectedClip.id, value)}
                        disabled={locked}
                      />
                      <TimeField
                        label="Source end"
                        value={Math.min(selectedAudioSourceDur, selectedAudioSourceEnd)}
                        min={Math.min(selectedAudioSourceDur, selectedAudioSourceStart + MIN_CLIP * selectedFxRate)}
                        max={selectedAudioSourceDur}
                        onChange={value => setAudioClipSourceEnd(selectedClip.id, value)}
                        disabled={locked}
                      />
                      <div className="se-audio-source-meta">
                        <span>Source length <b>{formatTime(selectedAudioSourceDur, 1)}</b></span>
                        <span>Selected <b>{formatTime(Math.max(0, Math.min(selectedAudioSourceDur, selectedAudioSourceEnd) - selectedAudioSourceStart), 1)}</b></span>
                        {Math.abs(selectedFxRate - 1) > 0.001 && <span>Pitch speed <b>{selectedFxRate.toFixed(2)}×</b></span>}
                      </div>
                    </div>
                  </div>
                )}

                {selectedIsCustom && selectedClipFx && (
                  <section className="se-voice-fx" aria-label="Voice modulation">
                    <div className="se-voice-fx-head">
                      <div className="se-voice-fx-title">
                        <span className="se-voice-fx-ic"><SlidersHorizontal size={14} /></span>
                        <div>
                          <b>Voice modulation</b>
                          <em>Voice &amp; singing effects for this clip — non-destructive and baked into exports.</em>
                        </div>
                      </div>
                      <button
                        type="button"
                        className="se-voice-fx-reset"
                        onClick={() => setClipVoiceFx(selectedClip.id, DEFAULT_VOICE_FX)}
                        disabled={locked || !selectedFxActive}
                        title="Reset voice modulation to natural"
                      >
                        <RotateCcw size={12} /> Reset
                      </button>
                    </div>

                    <div className="se-voice-presets" role="group" aria-label="Voice effect presets">
                      {VOICE_FX_PRESETS.map(preset => {
                        const active = selectedFxPresetId === preset.id;
                        return (
                          <button
                            key={preset.id}
                            type="button"
                            className={`se-voice-preset ${active ? 'active' : ''}`}
                            style={active ? {
                              borderColor: preset.color,
                              background: rgba(preset.color, 0.18),
                              color: '#f8fafc',
                            } : undefined}
                            onClick={() => setClipVoiceFx(selectedClip.id, preset.defaults)}
                            disabled={locked}
                            aria-pressed={active}
                            title={preset.desc}
                          >
                            <i style={{ background: active ? preset.color : rgba(preset.color, 0.72) }} />
                            {preset.name}
                          </button>
                        );
                      })}
                    </div>

                    <div className="se-voice-fx-note">
                      <span>
                        <b>{selectedFxLabel}</b>
                        {' · '}
                        {selectedFxPreset ? selectedFxPreset.desc : 'Custom mix of pitch, echo, reverb, tone, gate and level'}
                      </span>
                      {Math.abs(selectedClipFx.pitch) > 0.001 && (
                        <em>
                          {selectedClipFx.pitch > 0 ? '+' : ''}{selectedClipFx.pitch} st · {selectedClipFx.pitchMode === 'tape'
                            ? `${selectedFxRate.toFixed(2)}× tape speed`
                            : 'length preserved'}
                        </em>
                      )}
                    </div>

                    <div className="se-voice-mode">
                      <span className="se-voice-mode-label">Pitch mode</span>
                      <div className="se-voice-mode-btns" role="group" aria-label="Pitch mode">
                        <button
                          type="button"
                          className={`se-voice-mode-btn ${selectedClipFx.pitchMode !== 'tape' ? 'active' : ''}`}
                          onClick={() => setClipVoiceFx(selectedClip.id, { pitchMode: 'preserve' })}
                          disabled={locked}
                          aria-pressed={selectedClipFx.pitchMode !== 'tape'}
                          title="Shift pitch without changing the clip length or timeline timing"
                        >
                          Preserve clip length
                        </button>
                        <button
                          type="button"
                          className={`se-voice-mode-btn ${selectedClipFx.pitchMode === 'tape' ? 'active' : ''}`}
                          onClick={() => setClipVoiceFx(selectedClip.id, { pitchMode: 'tape' })}
                          disabled={locked}
                          aria-pressed={selectedClipFx.pitchMode === 'tape'}
                          title="Classic tape effect: pitch also speeds up or slows down the clip"
                        >
                          Tape speed (changes length)
                        </button>
                      </div>
                    </div>

                    <div className="se-voice-sliders">
                      <label className="se-voice-slider">
                        <span>
                          Pitch
                          <b>{selectedClipFx.pitch > 0 ? '+' : ''}{selectedClipFx.pitch} st</b>
                        </span>
                        <input
                          type="range"
                          min="-6"
                          max="6"
                          step="0.5"
                          value={selectedClipFx.pitch}
                          disabled={locked}
                          onChange={e => setClipVoiceFx(selectedClip.id, { pitch: Number.parseFloat(e.target.value) })}
                          aria-label="Voice pitch in semitones"
                          title={selectedClipFx.pitchMode === 'tape'
                            ? 'Tape-style pitch: also speeds up or slows down the clip'
                            : 'Pitch shift while preserving clip length and timing'}
                        />
                      </label>
                      <label className="se-voice-slider">
                        <span>
                          Echo
                          <b>{Math.round(selectedClipFx.echo * 100)}%</b>
                        </span>
                        <input
                          type="range"
                          min="0"
                          max="0.7"
                          step="0.05"
                          value={selectedClipFx.echo}
                          disabled={locked}
                          onChange={e => setClipVoiceFx(selectedClip.id, { echo: Number.parseFloat(e.target.value) })}
                          aria-label="Voice echo amount"
                        />
                      </label>
                      <label className="se-voice-slider">
                        <span>
                          Reverb
                          <b>{Math.round(selectedClipFx.reverb * 100)}%</b>
                        </span>
                        <input
                          type="range"
                          min="0"
                          max="0.7"
                          step="0.05"
                          value={selectedClipFx.reverb}
                          disabled={locked}
                          onChange={e => setClipVoiceFx(selectedClip.id, { reverb: Number.parseFloat(e.target.value) })}
                          aria-label="Voice reverb amount"
                        />
                      </label>
                      <label className="se-voice-slider">
                        <span>
                          Clarity
                          <b>{Math.round((selectedClipFx.clarity || 0) * 100)}%</b>
                        </span>
                        <input
                          type="range"
                          min="0"
                          max="1"
                          step="0.05"
                          value={selectedClipFx.clarity || 0}
                          disabled={locked}
                          onChange={e => setClipVoiceFx(selectedClip.id, { clarity: Number.parseFloat(e.target.value) })}
                          aria-label="Voice clarity and presence"
                          title="Removes mud, boosts presence, and gently compresses the voice"
                        />
                      </label>
                      <label className="se-voice-slider">
                        <span>
                          Warmth
                          <b>{Math.round((selectedClipFx.warmth || 0) * 100)}%</b>
                        </span>
                        <input
                          type="range"
                          min="0"
                          max="1"
                          step="0.05"
                          value={selectedClipFx.warmth || 0}
                          disabled={locked}
                          onChange={e => setClipVoiceFx(selectedClip.id, { warmth: Number.parseFloat(e.target.value) })}
                          aria-label="Voice warmth and body"
                          title="Adds low-end body and smooths harsh low-mids"
                        />
                      </label>
                      <label className="se-voice-slider">
                        <span>
                          Boost
                          <b>{Math.round((selectedClipFx.boost || 1) * 100)}%</b>
                        </span>
                        <input
                          type="range"
                          min="0.5"
                          max="2"
                          step="0.05"
                          value={selectedClipFx.boost || 1}
                          disabled={locked}
                          onChange={e => setClipVoiceFx(selectedClip.id, { boost: Number.parseFloat(e.target.value) })}
                          aria-label="Voice output boost"
                          title="Output gain for this clip"
                        />
                      </label>
                      <label className="se-voice-slider">
                        <span>
                          Noise gate
                          <b>{Math.round((selectedClipFx.gate || 0) * 100)}%</b>
                        </span>
                        <input
                          type="range"
                          min="0"
                          max="1"
                          step="0.05"
                          value={selectedClipFx.gate || 0}
                          disabled={locked}
                          onChange={e => setClipVoiceFx(selectedClip.id, { gate: Number.parseFloat(e.target.value) })}
                          aria-label="Noise gate strength"
                          title="Silences quiet background noise between words"
                        />
                      </label>
                    </div>

                    <div className="se-voice-saved">
                      <div className="se-voice-saved-head">
                        <span>My presets</span>
                        <button
                          type="button"
                          className="se-btn ghost small"
                          onClick={saveSelectedVoicePreset}
                          disabled={locked}
                          title="Save the current voice settings as a reusable preset"
                        >
                          <Plus size={11} /> Save current
                        </button>
                      </div>
                      {savedVoicePresets.length === 0 ? (
                        <em className="se-voice-saved-empty">Save a custom voice chain to reuse it on other clips.</em>
                      ) : (
                        <div className="se-voice-presets">
                          {savedVoicePresets.map(preset => {
                            const active = activeSavedPresetId === preset.id;
                            return (
                              <span key={preset.id} className={`se-voice-saved-item ${active ? 'active' : ''}`}>
                                <button
                                  type="button"
                                  className={`se-voice-preset ${active ? 'active' : ''}`}
                                  style={active ? {
                                    borderColor: preset.color,
                                    background: rgba(preset.color, 0.18),
                                    color: '#f8fafc',
                                  } : undefined}
                                  onClick={() => setClipVoiceFx(selectedClip.id, preset.defaults)}
                                  disabled={locked}
                                  aria-pressed={active}
                                  title={`Apply saved preset "${preset.name}"`}
                                >
                                  <i style={{ background: active ? preset.color : rgba(preset.color, 0.72) }} />
                                  {preset.name}
                                </button>
                                <button
                                  type="button"
                                  className="se-voice-saved-remove"
                                  onClick={() => removeSavedVoicePreset(preset.id)}
                                  disabled={locked}
                                  aria-label={`Delete saved preset ${preset.name}`}
                                  title="Delete this saved preset"
                                >
                                  <X size={10} />
                                </button>
                              </span>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  </section>
                )}
              </div>
            ) : (
              <div className="se-inspector-empty">
                <Info size={14} />
                {editMode === 'audio'
                  ? 'Select an audio clip to trim, split, move, fade, or change voice effects. Use Select range to delete or split a section.'
                  : 'Select a video clip to trim or frame it, or switch to Audio mode to edit sound clips.'}
              </div>
            )}
          </div>

          <div className="se-src-pool" aria-hidden="true">
            {videoAssets.map(a => (
              <video
                key={a.id}
                ref={videoElRef(a.id)}
                src={a.url}
                playsInline
                preload="auto"
                tabIndex={-1}
                onLoadedData={handleVideoAssetLoaded}
              />
            ))}
          </div>
        </section>
      )}

      {toast && (
        <div key={toast.key} className={`se-toast ${toast.type}`} role="status">
          {toast.type === 'error'
            ? <AlertTriangle size={15} />
            : toast.type === 'success'
              ? <CheckCircle2 size={15} />
              : <Info size={15} />}
          <span>{toast.message}</span>
        </div>
      )}
    </div>
  );
}
