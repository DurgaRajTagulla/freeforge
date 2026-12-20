import { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { MapContainer, TileLayer, Marker, Circle, CircleMarker, Polyline, Popup, useMap, useMapEvents } from 'react-leaflet';
import L from 'leaflet';
import {
  Droplets, Search, Layers, Info, X, LocateFixed, ExternalLink, Map as MapIcon,
  Satellite, Mountain, Loader2, AlertTriangle, ChevronDown, ChevronUp, Crosshair, Building2, MapPin, CheckCircle2,
  Footprints, Play, Square, Download, Star
} from 'lucide-react';
import 'leaflet/dist/leaflet.css';
import './GroundWater.css';
import { WMS_URL, BHUVAN_GWIS_URL, GW_STATES, SYM_CLASSES, GWQ_PARAMS } from './gwData';

delete L.Icon.Default.prototype._getIconUrl;
L.Icon.Default.mergeOptions({
  iconRetinaUrl: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/images/marker-icon-2x.png',
  iconUrl: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/images/marker-icon.png',
  shadowUrl: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/images/marker-shadow.png',
});

const INDIA_CENTER = [22.8, 79.5];
const PROXY = 'https://r.jina.ai/';

// Regions where ISRO does not publish ground water prospect polygons
const EXCLUDED = [
  { name: 'Gujarat', bbox: [68.1, 20.1, 74.6, 24.9] },
];

// colours for walked probe points
const TONE_COLOR = {
  good: '#22c55e',
  fair: '#f59e0b',
  poor: '#ef4444',
  unknown: '#64748b',
};

const BASE_LAYERS = {
  map: {
    label: 'Map', icon: MapIcon,
    url: 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
  },
  satellite: {
    label: 'Satellite', icon: Satellite,
    url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
    attribution: 'Tiles &copy; Esri &mdash; Source: Esri, Maxar, Earthstar Geographics',
  },
  hybrid: {
    label: 'Hybrid', icon: Layers,
    url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
    attribution: 'Tiles &copy; Esri &mdash; Source: Esri, Maxar, Earthstar Geographics',
    overlay: 'https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}',
  },
  terrain: {
    label: 'Terrain', icon: Mountain,
    url: 'https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png',
    attribution: 'Map data &copy; OpenStreetMap contributors, SRTM | Map style &copy; OpenTopoMap',
  },
};

/* ---------------------------------------------------------------- helpers */

function stateAt(lat, lng) {
  let best = null;
  let bestArea = Infinity;
  for (const [code, s] of Object.entries(GW_STATES)) {
    const [x1, y1, x2, y2] = s.bbox;
    if (lng >= x1 && lng <= x2 && lat >= y1 && lat <= y2) {
      const area = (x2 - x1) * (y2 - y1);
      if (area < bestArea) { bestArea = area; best = code; }
    }
  }
  return best;
}

function excludedAt(lat, lng) {
  return EXCLUDED.find(e => lng >= e.bbox[0] && lng <= e.bbox[2] && lat >= e.bbox[1] && lat <= e.bbox[3]) || null;
}

function haversineKm(lat1, lon1, lat2, lon2) {
  const R = 6371, toRad = d => d * Math.PI / 180;
  const dLat = toRad(lat2 - lat1), dLon = toRad(lon2 - lon1);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
}

// Turn coordinates into a readable place name (village, district, state)
async function reverseGeocode(lat, lng) {
  const res = await fetch(
    `https://nominatim.openstreetmap.org/reverse?format=jsonv2&zoom=14&lat=${lat}&lon=${lng}`
  );
  const data = await res.json();
  const a = (data && data.address) || {};
  const parts = [
    a.village || a.hamlet || a.town || a.municipality || a.suburb || a.city || '',
    a.county || a.state_district || a.state || '',
    a.state || '',
  ].filter(Boolean);
  return [...new Set(parts)].join(', ') || (data && data.display_name) || '';
}

function legendUrl(layer) {
  return `${WMS_URL}?service=WMS&version=1.1.1&request=GetLegendGraphic&format=image/png&layer=${layer}` +
    `&LEGEND_OPTIONS=bgColor:0x0F172A;fontColor:0xE2E8F0;fontSize:14;forceLabels:on`;
}

// NRSC's GeoServer sends no CORS headers, so GetFeatureInfo goes through a
// CORS-friendly text proxy. Tiles/legend images are plain <img> loads and
// need no proxy at all.
async function fetchViaProxy(targetUrl) {
  const res = await fetch(PROXY + encodeURIComponent(targetUrl));
  if (!res.ok) throw new Error(`Proxy returned ${res.status}`);
  const text = await res.text();
  const idx = text.indexOf('Markdown Content:');
  return (idx >= 0 ? text.slice(idx + 'Markdown Content:'.length) : text).trim();
}

function wmsInfoUrl(layer, lat, lng, radius, format, count = 1) {
  const bbox = `${(lng - radius).toFixed(6)},${(lat - radius).toFixed(6)},${(lng + radius).toFixed(6)},${(lat + radius).toFixed(6)}`;
  return `${WMS_URL}?service=WMS&version=1.1.1&request=GetFeatureInfo&SRS=EPSG:4326` +
    `&BBOX=${bbox}&WIDTH=1&HEIGHT=1&X=0&Y=0` +
    `&LAYERS=${layer}&QUERY_LAYERS=${layer}&INFO_FORMAT=${format}&FEATURE_COUNT=${count}`;
}

function parseProspect(body) {
  if (!body || /no features/i.test(body)) return null;
  const grab = re => { const m = body.match(re); return m && m[1] ? m[1].trim() : ''; };
  const sym = parseInt(grab(/SYM_CODE\s*=\s*(\d+)/), 10);
  const rock = grab(/LG_1\s*=\s*(.*)/);
  const landform = grab(/LG_2\s*=\s*(.*)/);
  const unit = grab(/ALNUM_CODE\s*=\s*(.*)/);
  if (!sym && !rock && !landform) return null;
  return { sym: sym || null, rock, landform, unit };
}

function parseQuality(body) {
  if (!body || /no features/i.test(body)) return null;
  try {
    const data = JSON.parse(body);
    const f = data.features && data.features[0];
    if (!f) return null;
    return { props: f.properties || {}, coords: f.geometry && f.geometry.coordinates };
  } catch {
    return null;
  }
}

function describeClass(sym) {
  const c = SYM_CLASSES[sym];
  if (!c) return null;
  const t = c.title;
  let depth = '';
  if (/<\s*30/.test(t)) depth = 'Well depth < 30 m';
  else if (/30\s*(?:to|-)\s*80/.test(t)) depth = 'Well depth 30 – 80 m';
  else if (/>\s*80/.test(t)) depth = 'Well depth > 80 m';
  let yieldLabel = '';
  const y = t.match(/(\d+\s*to\s*\d+|>\s*\d+)\s*LPM/i);
  if (y) yieldLabel = `Yield ${y[1].replace(/\s+/g, ' ')} LPM`;
  return { ...c, depth, yieldLabel };
}

/* --------------------------------------------------- in-app legend table */

function depthOf(title) {
  if (/<\s*30/.test(title)) return 'Well depth < 30 m';
  if (/30\s*(?:to|-)\s*80/.test(title)) return 'Well depth 30 – 80 m';
  if (/>?\s*80/.test(title) && />/.test(title)) return 'Well depth > 80 m';
  return '';
}

/* --------------------------------------- walk-mode probe classification */
// Tone for a single walked point: is there likely water here?
//   good  = expected yield >= 100 LPM   (green)
//   fair  = 10 – 100 LPM / waterbody    (amber)
//   poor  = No Yield or < 10 LPM        (red)
//   unknown = no ISRO polygon here      (grey)
function probeTone(sym) {
  const c = SYM_CLASSES[sym];
  if (!c) return { tone: 'unknown', band: 'Not mapped', detail: 'No prospect polygon here', rank: -1 };
  const t = c.title;
  if (/waterbody/i.test(t)) {
    return { tone: 'fair', band: 'Waterbody', detail: /wet/i.test(t) ? 'Surface water present' : 'Dry waterbody', rank: 60 };
  }
  if (/snow/i.test(t)) return { tone: 'unknown', band: 'Snow covered', detail: 'Glacial area', rank: -1 };
  if (/no yield/i.test(t)) return { tone: 'poor', band: 'No Yield', detail: 'Not suitable for wells', rank: 0 };

  let max = null;
  let range = '';
  let m = t.match(/(\d+\s*to\s*\d+|>\s*\d+)\s*LPM/i);
  if (m) {
    range = m[1].replace(/\s+/g, ' ');
    const nums = range.match(/\d+/g) || [];
    max = nums.length ? Math.max(...nums.map(Number)) : null;
  }
  if (max === null) {
    return { tone: 'fair', band: 'Valley portions', detail: depthOf(t) || 'Valley floor — check locally', rank: 50 };
  }
  const tone = max >= 100 ? 'good' : max >= 10 ? 'fair' : 'poor';
  return { tone, band: `${range} LPM`, detail: depthOf(t) || 'Expected well yield', rank: max };
}

function hatchFor(mark) {
  if (!mark) return 'none';
  const line = 'rgba(0,0,0,.55) 0 1.5px, transparent 1.5px 5px';
  if (mark.includes('backslash')) return `repeating-linear-gradient(135deg, ${line})`;
  if (mark.includes('slash')) return `repeating-linear-gradient(45deg, ${line})`;
  if (mark.includes('vertline')) return `repeating-linear-gradient(90deg, ${line})`;
  if (mark.includes('horline')) return `repeating-linear-gradient(0deg, ${line})`;
  if (mark.includes('times')) return `repeating-linear-gradient(45deg, ${line}), repeating-linear-gradient(135deg, ${line})`;
  return 'none';
}

const BAND_ORDER = [
  '> 800 LPM', '400 to 800 LPM', '200 to 400 LPM', '100 to 200 LPM',
  '50 to 100 LPM', '30 to 50 LPM', '20 to 30 LPM', '10 to 20 LPM',
  'No Yield', 'Valley portions only', 'Waterbody', 'Snow covered',
];

function buildLegendGroups() {
  const groups = {};
  for (const [code, c] of Object.entries(SYM_CLASSES)) {
    const t = c.title;
    const y = t.match(/(\d+\s*to\s*\d+|>\s*\d+)\s*LPM/i);
    let band, label;
    if (y) {
      band = `${y[1].replace(/\s+/g, ' ')} LPM`;
      label = depthOf(t);
    } else if (/no yield/i.test(t)) {
      band = 'No Yield';
      label = 'Not suitable for dug / bore wells';
    } else if (/snow/i.test(t)) {
      band = 'Snow covered';
      label = 'Glacial valley';
    } else if (/valley/i.test(t)) {
      band = 'Valley portions only';
      label = depthOf(t) || t;
    } else if (/waterbody/i.test(t)) {
      band = 'Waterbody';
      label = /wet/i.test(t) ? 'Wet' : 'Dry';
    } else {
      band = 'Other';
      label = t;
    }
    if (!groups[band]) groups[band] = [];
    groups[band].push({ code, color: c.color, hatch: hatchFor(c.mark), label });
  }
  const order = [
    ...BAND_ORDER.filter(b => groups[b]),
    ...Object.keys(groups).filter(b => !BAND_ORDER.includes(b)),
  ];
  return order.map(band => ({ band, rows: groups[band] }));
}

/* ------------------------------------------------------------ leaflet bits */

function WmsLayer({ layer, opacity = 1, zIndex = 200, attribution = 'Ground water data &copy; ISRO-NRSC' }) {
  const map = useMap();
  useEffect(() => {
    const tile = L.tileLayer.wms(WMS_URL, {
      layers: layer,
      format: 'image/png',
      transparent: true,
      version: '1.1.1',
      opacity,
      zIndex,
      attribution,
      maxZoom: 18,
    });
    tile.addTo(map);
    return () => { map.removeLayer(tile); };
  }, [map, layer, opacity, zIndex, attribution]);
  return null;
}

function MapEvents({ onMoveEnd, onMapClick }) {
  useMapEvents({
    moveend(e) { onMoveEnd(e.target.getCenter()); },
    click(e) { onMapClick(e.latlng); },
  });
  return null;
}

function LocateButton() {
  const map = useMap();
  const btnRef = useRef(null);
  useEffect(() => {
    // keep clicks on this button from reaching the map's click handler
    if (btnRef.current) L.DomEvent.disableClickPropagation(btnRef.current);
  }, []);
  return (
    <button
      ref={btnRef}
      className="gw-locate-btn"
      title="My location"
      onClick={() => map.locate({ setView: true, maxZoom: 14 })}
    >
      <LocateFixed size={18} />
    </button>
  );
}

/* ------------------------------------------------------------- the page */

export default function GroundWater() {
  const mapRef = useRef(null);
  const reqIdRef = useRef(0);

  // walk-mode refs (kept out of state so the GPS watcher never re-registers)
  const watchIdRef = useRef(null);
  const lastProbePosRef = useRef(null);
  const lastProbeTimeRef = useRef(0);
  const probeIdRef = useRef(0);
  const probeCacheRef = useRef(new Map());   // ~100 m cell -> result, avoids refetching
  const stateCodeRef = useRef(null);

  const [base, setBase] = useState('map');
  const [baseLoading, setBaseLoading] = useState(false);
  const [autoCode, setAutoCode] = useState(() => stateAt(INDIA_CENTER[0], INDIA_CENTER[1]));
  const [autoCenter, setAutoCenter] = useState(INDIA_CENTER);
  const [manualCode, setManualCode] = useState(null);
  const [showProspects, setShowProspects] = useState(true);
  const [showStructures, setShowStructures] = useState(false);
  const [quality, setQuality] = useState('none');

  const [query, setQuery] = useState('');
  const [results, setResults] = useState([]);
  const [searching, setSearching] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);

  const [info, setInfo] = useState(null); // { loading, latlng, prospect, quality, error }
  const [clickMarker, setClickMarker] = useState(null);
  const [legendOpen, setLegendOpen] = useState(true);
  const [legendModalOpen, setLegendModalOpen] = useState(false);
  const [officialLegend, setOfficialLegend] = useState(false);
  const [layersOpen, setLayersOpen] = useState(true);
  const [infoOpen, setInfoOpen] = useState(true);
  const [locationOpen, setLocationOpen] = useState(true);

  // user location (auto-detected) + manual coordinate entry
  const [userPos, setUserPos] = useState(null);
  const [userAccuracy, setUserAccuracy] = useState(null);
  const [geoStatus, setGeoStatus] = useState('idle'); // idle | locating | granted | denied | unsupported
  const [coordLat, setCoordLat] = useState('');
  const [coordLon, setCoordLon] = useState('');
  const [coordError, setCoordError] = useState('');

  // "walk for water" field survey mode
  const [walkActive, setWalkActive] = useState(false);
  const [walkError, setWalkError] = useState('');
  const [walkOpen, setWalkOpen] = useState(true);
  const [trail, setTrail] = useState([]);        // [[lat, lng], ...] GPS track
  const [probes, setProbes] = useState([]);      // checked points + result
  const [lastProbe, setLastProbe] = useState(null);

  const stateCode = manualCode || autoCode;
  const state = stateCode ? GW_STATES[stateCode] : null;
  const excludedRegion = state ? null : excludedAt(autoCenter[0], autoCenter[1]);
  stateCodeRef.current = stateCode;

  const onMoveEnd = useCallback((center) => {
    setAutoCode(stateAt(center.lat, center.lng));
    setAutoCenter([center.lat, center.lng]);
  }, []);

  /* ---------------------------------------------------------- map click */
  const handleMapClick = useCallback(async (latlng) => {
    const { lat, lng } = latlng;
    const reqId = ++reqIdRef.current;
    setClickMarker([lat, lng]);
    setInfoOpen(true);
    setInfo({ loading: true, latlng: [lat, lng], prospect: null, quality: null, error: null });

    const code = stateCode;
    const st = stateCode ? GW_STATES[stateCode] : null;
    const out = { loading: false, latlng: [lat, lng], stateCode: code, address: '', prospect: null, quality: null, error: null };

    // place name + the layer queries all run in parallel
    const jobs = [
      reverseGeocode(lat, lng)
        .then(a => { out.address = a; })
        .catch(() => {})
    ];
    let layerJobs = 0;

    if (st && showProspects) {
      layerJobs++;
      jobs.push(
        fetchViaProxy(wmsInfoUrl(st.lgeom, lat, lng, 0.004, 'text/plain'))
          .then(body => { out.prospect = parseProspect(body); })
          .catch(() => { out.prospectError = true; })
      );
    }

    if (st && quality !== 'none' && st[quality]) {
      layerJobs++;
      jobs.push((async () => {
        const radii = [0.03, 0.15, 0.6];
        for (const r of radii) {
          try {
            const body = await fetchViaProxy(wmsInfoUrl(st[quality], lat, lng, r, 'application/json'));
            const q = parseQuality(body);
            if (q) {
              out.quality = q;
              if (q.coords) {
                out.qualityDistance = haversineKm(lat, lng, q.coords[1], q.coords[0]);
              }
              return;
            }
          } catch { /* try next radius */ }
        }
        out.quality = null;
        out.qualityNone = true;
      })());
    }

    await Promise.all(jobs);
    if (reqId !== reqIdRef.current) return;

    if (layerJobs === 0) {
      out.error = !st
        ? 'No ground water prospects data for this location.'
        : 'Enable a layer (Prospects or Water Quality) to see details here.';
      setInfo(out);
      return;
    }

    if (!out.prospect && !out.quality && !out.prospectError) {
      out.error = st
        ? 'No ground water prospects mapped at this exact point — try tapping a nearby coloured area.'
        : 'No ground water prospects data for this location.';
    } else if (out.prospectError && !out.quality) {
      out.error = 'Could not reach the ISRO map service. Please try again.';
    }
    setInfo(out);
  }, [showProspects, quality, stateCode]);

  // keep a ref so the one-shot location effect can call the latest handler
  const clickRef = useRef(handleMapClick);
  useEffect(() => { clickRef.current = handleMapClick; }, [handleMapClick]);

  const goToUser = useCallback(() => {
    if (!navigator.geolocation) { setGeoStatus('unsupported'); return; }
    setGeoStatus('locating');
    navigator.geolocation.getCurrentPosition(
      pos => {
        const { latitude, longitude, accuracy } = pos.coords;
        setUserPos([latitude, longitude]);
        setUserAccuracy(accuracy);
        setGeoStatus('granted');
        setCoordLat(latitude.toFixed(6));
        setCoordLon(longitude.toFixed(6));
        setCoordError('');
        mapRef.current?.flyTo([latitude, longitude], 14, { duration: 1.4 });
        clickRef.current(L.latLng(latitude, longitude));
      },
      err => { setGeoStatus(err && err.code === 1 ? 'denied' : 'unsupported'); },
      { enableHighAccuracy: false, timeout: 12000, maximumAge: 60000 }
    );
  }, []);

  // detect the user's location automatically as soon as the page opens
  useEffect(() => {
    goToUser();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const gotoCoords = useCallback(() => {
    const lat = parseFloat(String(coordLat).trim());
    const lng = parseFloat(String(coordLon).trim());
    if (Number.isNaN(lat) || Number.isNaN(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) {
      setCoordError('Enter valid coordinates — latitude −90…90, longitude −180…180.');
      return;
    }
    setCoordError('');
    mapRef.current?.flyTo([lat, lng], 13, { duration: 1.1 });
    setQuery(`${lat.toFixed(5)}, ${lng.toFixed(5)}`);
    clickRef.current(L.latLng(lat, lng));
  }, [coordLat, coordLon]);

  /* ------------------------------------------------------------- search */
  const runSearch = useCallback(async (q) => {
    setQuery(q);
    if (q.trim().length < 3) { setResults([]); setSearchOpen(false); return; }
    setSearching(true);
    try {
      const res = await fetch(`https://nominatim.openstreetmap.org/search?format=jsonv2&limit=6&q=${encodeURIComponent(q)}`);
      const data = await res.json();
      setResults(data || []);
      setSearchOpen(true);
    } catch {
      setResults([]);
    }
    setSearching(false);
  }, []);

  const pickResult = useCallback((r) => {
    const lat = parseFloat(r.lat), lng = parseFloat(r.lon);
    setQuery(r.display_name.split(',').slice(0, 3).join(', '));
    setSearchOpen(false);
    setResults([]);
    const map = mapRef.current;
    if (map) map.flyTo([lat, lng], 13, { duration: 1.1 });
  }, []);

  const locateMe = useCallback(() => {
    if (!navigator.geolocation) return;
    navigator.geolocation.getCurrentPosition(
      pos => {
        const { latitude, longitude } = pos.coords;
        mapRef.current?.flyTo([latitude, longitude], 13, { duration: 1.1 });
        handleMapClick(L.latLng(latitude, longitude));
      },
      () => {}
    );
  }, [handleMapClick]);

  /* --------------------------------------------------- walk for water */
  // Check ISRO's prospect layer for the point the farmer is standing on.
  const probePoint = useCallback(async (lat, lng) => {
    const st = stateCodeRef.current ? GW_STATES[stateCodeRef.current] : null;
    const id = ++probeIdRef.current;
    const base = { id, latlng: [lat, lng], ts: Date.now(), status: 'loading' };
    setProbes(p => [...p, base]);
    setLastProbe(base);

    const finish = (extra) => {
      const done = { ...base, ...extra, status: 'done' };
      setProbes(p => p.map(x => (x.id === id ? done : x)));
      setLastProbe(done);
    };

    if (!st) {
      finish({ tone: 'unknown', band: 'No data', detail: 'No ISRO layer for this area', error: false });
      return;
    }

    // ~100 m cache cell — walking back and forth never refetches
    const key = `${lat.toFixed(3)},${lng.toFixed(3)}`;
    let prospect = probeCacheRef.current.get(key);
    if (prospect === undefined) {
      try {
        const body = await fetchViaProxy(wmsInfoUrl(st.lgeom, lat, lng, 0.004, 'text/plain'));
        prospect = parseProspect(body);
      } catch {
        prospect = 'ERR';
      }
      probeCacheRef.current.set(key, prospect);
    }

    if (prospect === 'ERR') {
      finish({ tone: 'unknown', band: 'Check failed', detail: 'Could not reach ISRO — try again', error: true, sym: null });
      return;
    }
    const t = probeTone(prospect ? prospect.sym : null);
    finish({
      ...t,
      error: false,
      sym: prospect ? prospect.sym : null,
      rock: prospect ? prospect.rock : '',
      landform: prospect ? prospect.landform : '',
    });
  }, []);

  const startWalk = useCallback(() => {
    if (!navigator.geolocation) {
      setWalkError('Geolocation is not available in this browser.');
      return;
    }
    setWalkError('');
    setTrail([]);
    setProbes([]);
    setLastProbe(null);
    probeCacheRef.current = new Map();
    lastProbePosRef.current = null;
    lastProbeTimeRef.current = 0;
    setShowProspects(true);

    watchIdRef.current = navigator.geolocation.watchPosition(
      pos => {
        const { latitude: lat, longitude: lng } = pos.coords;
        setTrail(t => {
          const last = t[t.length - 1];
          if (!last || haversineKm(last[0], last[1], lat, lng) * 1000 > 3) return [...t, [lat, lng]];
          return t;
        });
        // probe every ~15 m walked or every 20 s, whichever comes first
        const now = Date.now();
        const lastP = lastProbePosRef.current;
        const moved = lastP ? haversineKm(lastP[0], lastP[1], lat, lng) * 1000 : Infinity;
        if (moved > 15 || now - lastProbeTimeRef.current > 20000) {
          lastProbePosRef.current = [lat, lng];
          lastProbeTimeRef.current = now;
          probePoint(lat, lng);
        }
      },
      err => {
        setWalkActive(false);
        setWalkError(
          err && err.code === 1
            ? 'Location permission denied — allow location access for this site and start again.'
            : 'Could not get a GPS fix. Go outdoors, wait a few seconds and try again.'
        );
      },
      { enableHighAccuracy: true, maximumAge: 0, timeout: 20000 }
    );
    setWalkActive(true);
  }, [probePoint]);

  const stopWalk = useCallback(() => {
    if (watchIdRef.current != null) navigator.geolocation.clearWatch(watchIdRef.current);
    watchIdRef.current = null;
    setWalkActive(false);
  }, []);

  // stop the watcher when the page is left
  useEffect(() => () => {
    if (watchIdRef.current != null) navigator.geolocation.clearWatch(watchIdRef.current);
  }, []);

  // legend popup: Escape closes it, background scroll is locked
  useEffect(() => {
    if (!legendModalOpen) return undefined;
    const onKey = (e) => { if (e.key === 'Escape') setLegendModalOpen(false); };
    document.addEventListener('keydown', onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = prev;
    };
  }, [legendModalOpen]);

  const walkDistance = useMemo(() => {
    let m = 0;
    for (let i = 1; i < trail.length; i++) {
      m += haversineKm(trail[i - 1][0], trail[i - 1][1], trail[i][0], trail[i][1]) * 1000;
    }
    return m;
  }, [trail]);

  const walkSummary = useMemo(() => {
    const done = probes.filter(p => p.status === 'done');
    if (!done.length) return null;
    const counts = { good: 0, fair: 0, poor: 0, unknown: 0, error: 0 };
    done.forEach(p => { if (p.error) counts.error++; else counts[p.tone] = (counts[p.tone] || 0) + 1; });
    const rankable = done.filter(p => !p.error && (p.tone === 'good' || p.tone === 'fair'));
    const best = rankable.reduce((a, b) => (!a || b.rank > a.rank ? b : a), null);
    return { total: done.length, counts, best };
  }, [probes]);

  const downloadWalkCsv = useCallback(() => {
    const rows = [['no', 'latitude', 'longitude', 'result', 'yield_class', 'rock_type', 'landform', 'checked_at']];
    probes.filter(p => p.status === 'done').forEach((p, i) => {
      rows.push([
        i + 1,
        p.latlng[0].toFixed(6),
        p.latlng[1].toFixed(6),
        p.error ? 'error' : p.tone,
        p.error ? '' : p.band || '',
        p.rock || '',
        p.landform || '',
        new Date(p.ts).toISOString(),
      ]);
    });
    const csv = rows.map(r => r.map(v => `"${String(v).replace(/"/g, '""')}"`).join(',')).join('\n');
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = 'ground-water-walk.csv';
    a.click();
    URL.revokeObjectURL(url);
  }, [probes]);

  const flyToProbe = useCallback((p) => {
    mapRef.current?.flyTo(p.latlng, 16, { duration: 1 });
    setClickMarker(p.latlng);
    clickRef.current(L.latLng(p.latlng[0], p.latlng[1]));
  }, []);

  /* ------------------------------------------------------------ legend */
  const legendLayer = useMemo(() => {
    if (quality !== 'none' && state && state[quality]) return state[quality];
    if (state && showProspects) return state.lgeom;
    if (state && showStructures && state.stru) return state.stru;
    return null;
  }, [quality, state, showProspects, showStructures]);

  const legendGroups = useMemo(() => buildLegendGroups(), []);

  const legendAlt = quality !== 'none'
    ? `Ground water quality legend (${quality === 'pre' ? 'Pre-monsoon' : 'Post-monsoon'})`
    : 'Ground water prospects legend';

  // Legend content — shown inline under the map on desktop, and inside a
  // popup on mobile (same markup, one source of truth).
  const legendBody = quality !== 'none' ? (
    legendLayer ? (
      <img
        className="gw-legend-img"
        src={legendUrl(legendLayer)}
        alt={legendAlt}
        onError={e => { e.target.style.display = 'none'; }}
      />
    ) : (
      <div className="gw-empty small">
        <p>Select a layer to see its legend.</p>
      </div>
    )
  ) : (
    <>
      <div className="gw-legend-list">
        {legendGroups.map(g => (
          <div className="lg-group" key={g.band}>
            <div className="lg-band">
              <span className="lg-sw" style={{ backgroundColor: g.rows[0].color }} />
              <b>{g.band}</b>
            </div>
            <ul>
              {g.rows.map(r => (
                <li key={r.code}>
                  <span
                    className="lg-sw sm"
                    style={{ backgroundColor: r.color, backgroundImage: r.hatch }}
                  />
                  <span className="lg-label">{r.label}</span>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>

      <div className="gw-lpm-note">
        <b>LPM = Litres Per Minute.</b> Every class tells how much water a well
        there is expected to yield — <i>100 to 200 LPM</i> means 100–200 litres of
        water per minute. The three rows inside each colour are the recommended
        drilling depth: &lt; 30 m, 30–80 m and &gt; 80 m.
      </div>

      <button
        className="gw-official-toggle"
        onClick={() => setOfficialLegend(o => !o)}
      >
        {officialLegend ? 'Hide' : 'Show'} official ISRO legend
        <ChevronDown size={14} className={officialLegend ? 'gw-flip' : ''} />
      </button>

      {officialLegend && legendLayer && (
        <div className="gw-legend-scroll">
          <img
            src={legendUrl(legendLayer)}
            alt={legendAlt}
            onError={e => { e.target.parentNode.style.display = 'none'; }}
          />
        </div>
      )}
    </>
  );

  /* ------------------------------------------------------------- render */
  const qualityAvailable = state && (state.pre || state.post);

  return (
    <div className="gw-page">
      <div className="gw-header">
        <div className="gw-header-top">
          <div>
            <h1 className="gw-title">
              <Droplets size={28} />
              Ground Water Prospects
            </h1>
            <p className="gw-desc">
              Search any village or town in India and see the ground water prospects, well yield
              potential and water quality for that area — the same data ISRO publishes on the
              Bhuvan-Bhujal portal.
            </p>
          </div>
          <a className="gw-portal-btn" href={BHUVAN_GWIS_URL} target="_blank" rel="noreferrer">
            <ExternalLink size={15} />
            <span>Open on Bhuvan</span>
          </a>
        </div>
        <div className="gw-source-note">
          <Info size={13} />
          Data source: National Remote Sensing Centre (ISRO), Ministry of Drinking Water &amp; Sanitation.
          Tap anywhere on the map for details at that point.
        </div>
      </div>

      <div className="gw-grid">
        {/* ---------------------------------------------------- map column */}
        <div className="gw-map-column">
          <div className="gw-map-box">
            <MapContainer
              center={INDIA_CENTER}
              zoom={5}
              className="gw-map"
              zoomControl={true}
              ref={mapRef}
            >
              {/* Base map — key forces a clean tile-layer swap on every mode change */}
              <TileLayer
                key={`base-${base}`}
                url={BASE_LAYERS[base].url}
                attribution={BASE_LAYERS[base].attribution}
                eventHandlers={{
                  loading: () => setBaseLoading(true),
                  load: () => setBaseLoading(false),
                  tileerror: () => setBaseLoading(false),
                }}
              />
              {base === 'hybrid' && (
                <TileLayer
                  key="hybrid-labels"
                  url={BASE_LAYERS.hybrid.overlay}
                  attribution="Labels &copy; Esri"
                  zIndex={2}
                />
              )}

              <MapEvents onMoveEnd={onMoveEnd} onMapClick={handleMapClick} />
              <LocateButton />

              {state && showProspects && state.lgeom && (
                <WmsLayer key={`prospects-${stateCode}`} layer={state.lgeom} zIndex={200} />
              )}
              {state && showStructures && state.stru && (
                <WmsLayer key={`struct-${stateCode}`} layer={state.stru} zIndex={250} opacity={0.9} />
              )}
              {state && quality !== 'none' && state[quality] && (
                <WmsLayer key={`qual-${stateCode}-${quality}`} layer={state[quality]} zIndex={300} />
              )}

              {clickMarker && <Marker position={clickMarker} />}

              {/* walk-for-water: GPS trail + probe results */}
              {trail.length > 1 && (
                <Polyline
                  positions={trail}
                  pathOptions={{ color: '#3b82f6', weight: 3, opacity: 0.85, dashArray: '6 8' }}
                />
              )}
              {probes.filter(p => p.status === 'done').map(p => (
                <CircleMarker
                  key={p.id}
                  center={p.latlng}
                  radius={8}
                  pathOptions={{
                    color: '#0f172a',
                    weight: 2,
                    fillColor: TONE_COLOR[p.tone] || '#64748b',
                    fillOpacity: 0.95,
                  }}
                >
                  <Popup>
                    <b>{p.band}</b><br />
                    {p.detail}
                    {p.rock ? (<><br />Rock: {p.rock}</>) : null}
                    {p.landform ? (<><br />Landform: {p.landform}</>) : null}
                  </Popup>
                </CircleMarker>
              ))}
              {userPos && (
                <Marker
                  position={userPos}
                  icon={L.divIcon({
                    className: 'gw-user-marker',
                    html: '<div class="gw-user-dot"></div>',
                    iconSize: [18, 18],
                    iconAnchor: [9, 9],
                  })}
                />
              )}
              {userPos && userAccuracy ? (
                <Circle
                  center={userPos}
                  radius={userAccuracy}
                  pathOptions={{ color: '#3b82f6', fillColor: '#3b82f6', fillOpacity: 0.08, weight: 1 }}
                />
              ) : null}
            </MapContainer>

            {/* base layer switch */}
            <div className="gw-base-switch">
              {baseLoading && (
                <span className="gw-base-loading" title="Loading map tiles…">
                  <Loader2 size={12} className="gw-spin" />
                </span>
              )}
              {Object.entries(BASE_LAYERS).map(([key, b]) => {
                const Icon = b.icon;
                return (
                  <button
                    key={key}
                    type="button"
                    className={`gw-base-btn ${base === key ? 'active' : ''}`}
                    aria-pressed={base === key}
                    onClick={() => {
                      if (key !== base) {
                        setBaseLoading(true);
                        setBase(key);
                      }
                    }}
                    title={b.label}
                  >
                    <Icon size={13} />
                    <span>{b.label}</span>
                  </button>
                );
              })}
            </div>

            {/* search overlay */}
            <div className="gw-search-overlay">
              <div className="gw-search-box">
                <Search size={16} className="gw-search-icon" />
                <input
                  value={query}
                  onChange={e => runSearch(e.target.value)}
                  onFocus={() => results.length && setSearchOpen(true)}
                  placeholder="Search village, town or city…"
                  aria-label="Search a place"
                />
                {searching && <Loader2 size={15} className="gw-spin" />}
                {!searching && query && (
                  <button className="gw-search-clear" onClick={() => { setQuery(''); setResults([]); setSearchOpen(false); }}>
                    <X size={14} />
                  </button>
                )}
                {searchOpen && results.length > 0 && (
                  <ul className="gw-search-results">
                    {results.map((r, i) => (
                      <li key={i} onClick={() => pickResult(r)}>
                        <MapIcon size={13} />
                        <span>{r.display_name}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
              <button className="gw-locate-overlay" onClick={locateMe} title="My location">
                <LocateFixed size={16} />
              </button>
            </div>

            {info?.loading && (
              <div className="gw-map-loading">
                <Loader2 size={16} className="gw-spin" />
                Reading ground water data…
              </div>
            )}

            {/* live walk-for-water feedback */}
            {lastProbe && (walkActive || probes.length > 0) && (
              <div className={`gw-walk-badge ${lastProbe.status === 'loading' ? 'loading' : lastProbe.tone || 'unknown'}`}>
                {lastProbe.status === 'loading'
                  ? <Loader2 size={15} className="gw-spin" />
                  : <span className="gw-walk-dot big" style={{ background: TONE_COLOR[lastProbe.tone] || '#64748b' }} />}
                <div>
                  <b>{lastProbe.status === 'loading' ? 'Checking this spot…' : lastProbe.band}</b>
                  {lastProbe.status === 'done' && <em>{lastProbe.detail}</em>}
                </div>
              </div>
            )}

            {/* legend button — mobile only (inline legend is hidden there) */}
            <button
              className="gw-legend-fab"
              onClick={() => setLegendModalOpen(true)}
              aria-label="Open legend"
            >
              <Droplets size={16} />
              Legend
            </button>
          </div>

          <div className="gw-map-footer">
            <span>
              <Building2 size={13} />
              Showing: <b>{state ? state.name : '—'}</b>
              {manualCode ? ' (manual selection)' : ''}
            </span>
            <span className="gw-map-footer-hint">
              Ground water layers © ISRO-NRSC · Base map © OpenStreetMap / Esri
            </span>
          </div>

          {/* legend — inline under the map (desktop); popup on mobile */}
          <section className="gw-card gw-legend-inline">
            <button className="gw-card-head" onClick={() => setLegendOpen(o => !o)}>
              <span><Droplets size={15} /> Legend</span>
              {legendOpen ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
            </button>
            {legendOpen && (
              <div className="gw-card-body">
                {legendBody}
              </div>
            )}
          </section>
        </div>

        {/* --------------------------------------------------- side column */}
        <aside className="gw-side">
          {/* location: auto-detect + manual lat/long */}
          <section className="gw-card">
            <button className="gw-card-head" onClick={() => setLocationOpen(o => !o)}>
              <span><MapPin size={15} /> My Location</span>
              {locationOpen ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
            </button>
            {locationOpen && (
              <div className="gw-card-body">
                <div className={`gw-geo-status ${geoStatus}`}>
                  {geoStatus === 'locating' && <Loader2 size={14} className="gw-spin" />}
                  {geoStatus === 'granted' && <CheckCircle2 size={14} />}
                  {(geoStatus === 'denied' || geoStatus === 'unsupported') && <AlertTriangle size={14} />}
                  <span>
                    {geoStatus === 'idle' && 'Location not detected yet.'}
                    {geoStatus === 'locating' && 'Detecting your location…'}
                    {geoStatus === 'granted' && userAccuracy
                      ? `Location detected (accuracy ±${Math.round(userAccuracy)} m) — map moved to you.`
                      : geoStatus === 'granted' && 'Location detected — map moved to you.'}
                    {geoStatus === 'denied' && 'Location access denied — allow it in your browser, or type the coordinates below.'}
                    {geoStatus === 'unsupported' && 'Geolocation is not available here — type the coordinates below.'}
                  </span>
                </div>

                <div className="gw-coord-row">
                  <label>
                    <span>Latitude</span>
                    <input
                      type="text"
                      inputMode="decimal"
                      placeholder="14.591361"
                      value={coordLat}
                      onChange={e => { setCoordLat(e.target.value); setCoordError(''); }}
                      onKeyDown={e => e.key === 'Enter' && gotoCoords()}
                    />
                  </label>
                  <label>
                    <span>Longitude</span>
                    <input
                      type="text"
                      inputMode="decimal"
                      placeholder="79.460873"
                      value={coordLon}
                      onChange={e => { setCoordLon(e.target.value); setCoordError(''); }}
                      onKeyDown={e => e.key === 'Enter' && gotoCoords()}
                    />
                  </label>
                  <button className="gw-go-btn" onClick={gotoCoords}>Go</button>
                </div>

                {coordError && (
                  <div className="gw-warn small">
                    <AlertTriangle size={13} />
                    <span>{coordError}</span>
                  </div>
                )}

                <button className="gw-detect-btn" onClick={goToUser}>
                  <LocateFixed size={14} />
                  {geoStatus === 'granted' ? 'Update my location' : 'Detect my location automatically'}
                </button>

                <p className="gw-hint">
                  The browser asks for permission once. Nothing is stored or sent anywhere except
                  the map services used for this tool.
                </p>
              </div>
            )}
          </section>

          {/* walk for water — field survey mode */}
          <section className="gw-card gw-walk-card">
            <button className="gw-card-head" onClick={() => setWalkOpen(o => !o)}>
              <span><Footprints size={15} /> Walk for Water</span>
              {walkOpen ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
            </button>
            {walkOpen && (
              <div className="gw-card-body">
                <p className="gw-hint">
                  Walking your field? Press start and walk the boundary. Every ~15 metres we check
                  ISRO's prospect data for where you are standing and colour the path:
                  {' '}<b className="gw-t-good">green</b> = water likely,
                  {' '}<b className="gw-t-fair">amber</b> = moderate,
                  {' '}<b className="gw-t-poor">red</b> = no yield.
                </p>

                {!walkActive ? (
                  <button className="gw-walk-start" onClick={startWalk}>
                    <Play size={14} />
                    {probes.length ? 'Start a new walk' : 'Start walking survey'}
                  </button>
                ) : (
                  <button className="gw-walk-stop" onClick={stopWalk}>
                    <Square size={12} /> Stop &amp; review results
                  </button>
                )}

                {walkError && (
                  <div className="gw-warn small">
                    <AlertTriangle size={13} />
                    <span>{walkError}</span>
                  </div>
                )}

                {(walkActive || probes.length > 0) && (
                  <div className="gw-walk-stats">
                    <div><b>{Math.round(walkDistance)}</b><span>metres walked</span></div>
                    <div><b>{probes.length}</b><span>points checked</span></div>
                    <div><b className="gw-t-good">{walkSummary ? walkSummary.counts.good : 0}</b><span>water likely</span></div>
                    <div><b className="gw-t-poor">{walkSummary ? walkSummary.counts.poor : 0}</b><span>no yield</span></div>
                  </div>
                )}

                {walkActive && (
                  <p className="gw-walk-live">
                    <Loader2 size={12} className="gw-spin" />
                    Live — keep the screen on while you walk.
                  </p>
                )}

                {walkSummary && !walkActive && (
                  <>
                    <div className={`gw-walk-verdict ${walkSummary.counts.good > 0 ? 'yes' : 'no'}`}>
                      {walkSummary.counts.good > 0 ? (
                        <>
                          <Star size={14} />
                          Water likely in {walkSummary.counts.good} of {walkSummary.total} spots checked
                        </>
                      ) : (
                        <>
                          <AlertTriangle size={14} />
                          No good yield found on this walk — try another part of the field
                        </>
                      )}
                    </div>

                    {walkSummary.best && (
                      <button className="gw-best-btn" onClick={() => flyToProbe(walkSummary.best)}>
                        <Star size={14} />
                        Best spot: {walkSummary.best.band} — tap to view on map
                      </button>
                    )}

                    <div className="gw-walk-list">
                      {probes.filter(p => p.status === 'done').map((p, i) => (
                        <button key={p.id} className="gw-walk-row" onClick={() => flyToProbe(p)}>
                          <span
                            className="gw-walk-dot"
                            style={{ background: TONE_COLOR[p.tone] || '#64748b' }}
                          />
                          <span className="gw-walk-idx">{i + 1}</span>
                          <span className="gw-walk-txt">
                            <b>{p.band}</b>
                            <em>{p.latlng[0].toFixed(5)}, {p.latlng[1].toFixed(5)}</em>
                          </span>
                        </button>
                      ))}
                    </div>

                    <button className="gw-official-toggle" onClick={downloadWalkCsv}>
                      <Download size={14} /> Download results (CSV)
                    </button>
                  </>
                )}
              </div>
            )}
          </section>

          {/* state selector */}
          <section className="gw-card">
            <button className="gw-card-head" onClick={() => setLayersOpen(o => !o)}>
              <span><Layers size={15} /> Area &amp; Layers</span>
              {layersOpen ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
            </button>
            {layersOpen && (
              <div className="gw-card-body">
                <label className="gw-field">
                  <span>State / UT layer</span>
                  <select
                    value={stateCode || ''}
                    onChange={e => setManualCode(e.target.value || null)}
                  >
                    <option value="">— Auto detect (from map centre) —</option>
                    {Object.entries(GW_STATES)
                      .sort((a, b) => a[1].name.localeCompare(b[1].name))
                      .map(([code, s]) => (
                        <option key={code} value={code}>{s.name}</option>
                      ))}
                  </select>
                </label>

                {!state && (
                  <div className="gw-warn">
                    <AlertTriangle size={14} />
                    <span>
                      {excludedRegion
                        ? `Ground water prospect maps are not published for ${excludedRegion.name} under the Bhuvan-Bhujal programme.`
                        : 'No prospect polygons for this area. Snow-covered and international border regions are not covered by the Bhuvan-Bhujal programme.'}
                    </span>
                  </div>
                )}

                <label className="gw-check">
                  <input
                    type="checkbox"
                    checked={showProspects}
                    onChange={e => setShowProspects(e.target.checked)}
                  />
                  <span className="gw-check-swatch prospects" />
                  Ground Water Prospects
                </label>

                <label className={`gw-check ${state && !state.stru ? 'disabled' : ''}`}>
                  <input
                    type="checkbox"
                    checked={showStructures}
                    disabled={!state || !state.stru}
                    onChange={e => setShowStructures(e.target.checked)}
                  />
                  <span className="gw-check-swatch structures" />
                  Geological Structures
                  {state && !state.stru && <em className="gw-na">n/a</em>}
                </label>

                <div className="gw-quality-group">
                  <span className="gw-group-label">Water Quality Layer</span>
                  {['none', 'pre', 'post'].map(opt => (
                    <label
                      key={opt}
                      className={`gw-radio ${opt !== 'none' && !qualityAvailable ? 'disabled' : ''}`}
                    >
                      <input
                        type="radio"
                        name="gwq"
                        value={opt}
                        checked={quality === opt}
                        disabled={opt !== 'none' && !qualityAvailable}
                        onChange={() => setQuality(opt)}
                      />
                      <span>
                        {opt === 'none' ? 'Off' : opt === 'pre' ? 'Pre-monsoon' : 'Post-monsoon'}
                      </span>
                    </label>
                  ))}
                  {quality !== 'none' && !qualityAvailable && (
                    <div className="gw-warn small">
                      <AlertTriangle size={13} />
                      Quality stations not published for this state.
                    </div>
                  )}
                </div>
              </div>
            )}
          </section>

          {/* layer info */}
          <section className="gw-card">
            <button className="gw-card-head" onClick={() => setInfoOpen(o => !o)}>
              <span><Info size={15} /> Layer Info</span>
              {infoOpen ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
            </button>
            {infoOpen && (
              <div className="gw-card-body">
                {!info && (
                  <div className="gw-empty">
                    <Crosshair size={20} />
                    <p>Tap any point on the map to read the ground water prospects there —
                      rock type, landform and expected well yield.</p>
                  </div>
                )}
                {info?.loading && (
                  <div className="gw-empty">
                    <Loader2 size={20} className="gw-spin" />
                    <p>Fetching data from ISRO-NRSC…</p>
                  </div>
                )}
                {info && !info.loading && (
                  <div className="gw-info">
                    <div className="gw-info-coords">
                      <span>{info.latlng[0].toFixed(5)}, {info.latlng[1].toFixed(5)}</span>
                      {info.stateCode && <b>{GW_STATES[info.stateCode].name}</b>}
                    </div>

                    {info.address && (
                      <div className="gw-info-address">
                        <MapPin size={13} />
                        <span>{info.address}</span>
                      </div>
                    )}

                    {info.error && (
                      <div className="gw-warn">
                        <AlertTriangle size={14} />
                        <span>{info.error}</span>
                      </div>
                    )}

                    {info.prospect && (
                      <div className="gw-block">
                        <h4>Ground Water Prospects</h4>
                        {(() => {
                          const c = describeClass(info.prospect.sym);
                          return c ? (
                            <div className="gw-class-chip">
                              <span
                                className="gw-class-swatch"
                                style={{
                                  background: c.color,
                                  backgroundImage: c.mark
                                    ? `repeating-linear-gradient(${c.mark.includes('vert') ? '90deg' : c.mark.includes('hor') ? '0deg' : '45deg'}, rgba(0,0,0,.55) 0 1px, transparent 1px 4px)`
                                    : 'none',
                                }}
                              />
                              <div>
                                <strong>{c.yieldLabel || c.title}</strong>
                                {c.depth && <em>{c.depth}</em>}
                              </div>
                            </div>
                          ) : null;
                        })()}
                        <dl className="gw-dl">
                          <dt>Rock type</dt>
                          <dd>{info.prospect.rock || '—'}</dd>
                          <dt>Landform</dt>
                          <dd>{info.prospect.landform || '—'}</dd>
                          <dt>Mapping unit</dt>
                          <dd>{info.prospect.unit || '—'}</dd>
                        </dl>
                      </div>
                    )}

                    {info.quality && (
                      <div className="gw-block">
                        <h4>
                          Water Quality Station
                          {typeof info.qualityDistance === 'number' && (
                            <em className="gw-dist">{info.qualityDistance.toFixed(1)} km away</em>
                          )}
                        </h4>
                        <div className={`gw-potability ${/non/i.test(info.quality.props.GWQ || '') ? 'bad' : 'good'}`}>
                          {info.quality.props.GWQ || 'Unknown'}
                        </div>
                        <dl className="gw-dl two">
                          {GWQ_PARAMS.filter(p => p.key !== 'GWQ').map(p => {
                            const v = info.quality.props[p.key];
                            if (v === undefined || v === null || v === '') return null;
                            return (
                              <div key={p.key} className="gw-dl-pair">
                                <dt>{p.label}</dt>
                                <dd>{v}</dd>
                              </div>
                            );
                          })}
                        </dl>
                      </div>
                    )}

                    {info.qualityNone && (
                      <div className="gw-warn small">
                        <AlertTriangle size={13} />
                        <span>No water quality station found within 60 km of this point.</span>
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}
          </section>

        </aside>
      </div>

      {/* legend popup (mobile) */}
      {legendModalOpen && (
        <div className="gw-modal-backdrop" onClick={() => setLegendModalOpen(false)}>
          <div
            className="gw-modal"
            role="dialog"
            aria-modal="true"
            aria-label="Ground water legend"
            onClick={e => e.stopPropagation()}
          >
            <div className="gw-modal-head">
              <span><Droplets size={16} /> Legend</span>
              <button
                className="gw-modal-close"
                onClick={() => setLegendModalOpen(false)}
                aria-label="Close legend"
              >
                <X size={19} />
              </button>
            </div>
            <div className="gw-modal-body">
              {legendBody}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
