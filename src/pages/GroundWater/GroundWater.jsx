import { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { MapContainer, TileLayer, Marker, Circle, CircleMarker, Polyline, Popup, useMap, useMapEvents } from 'react-leaflet';
import L from 'leaflet';
import {
  Droplets, Search, Layers, Info, X, LocateFixed, ExternalLink, Map as MapIcon,
  Satellite, Mountain, Loader2, AlertTriangle, ChevronDown, ChevronUp, Crosshair, Building2, MapPin, CheckCircle2,
  Footprints, Play, Square, Download, Star, Radar, ArrowUp, Navigation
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

/* ------------------------------------------ nearby scan (50–100 m circle) */

function destinationPoint(lat, lng, bearingDeg, distanceM) {
  const R = 6371000;
  const d = distanceM / R;
  const brng = (bearingDeg * Math.PI) / 180;
  const lat1 = (lat * Math.PI) / 180;
  const lng1 = (lng * Math.PI) / 180;
  const lat2 = Math.asin(
    Math.sin(lat1) * Math.cos(d) + Math.cos(lat1) * Math.sin(d) * Math.cos(brng)
  );
  const lng2 = lng1 + Math.atan2(
    Math.sin(brng) * Math.sin(d) * Math.cos(lat1),
    Math.cos(d) - Math.sin(lat1) * Math.sin(lat2)
  );
  return [(lat2 * 180) / Math.PI, ((((lng2 * 180) / Math.PI) + 540) % 360) - 180];
}

const COMPASS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];

function bearingBetween(lat1, lng1, lat2, lng2) {
  const toRad = d => (d * Math.PI) / 180;
  const p1 = toRad(lat1);
  const p2 = toRad(lat2);
  const dl = toRad(lng2 - lng1);
  const y = Math.sin(dl) * Math.cos(p2);
  const x = Math.cos(p1) * Math.sin(p2) - Math.sin(p1) * Math.cos(p2) * Math.cos(dl);
  return ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
}

function compassLabel(deg) {
  return COMPASS[Math.round((((deg % 360) + 360) % 360) / 45) % 8];
}

function googleWalkUrl(lat, lng) {
  return `https://www.google.com/maps/dir/?api=1&destination=${lat.toFixed(6)},${lng.toFixed(6)}&travelmode=walking`;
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
  const scanIdRef = useRef(0);
  const scanCacheRef = useRef(new Map());    // nearby scan point -> result
  const navWatchIdRef = useRef(null);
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

  // nearby scan around one standing point (50–100 m)
  const [scanOpen, setScanOpen] = useState(true);
  const [scanRadius, setScanRadius] = useState(100);
  const [scan, setScan] = useState(null);        // { status, center, radius, results, ... }
  const [scanLocating, setScanLocating] = useState(false);
  const [scanError, setScanError] = useState('');

  // live walking navigation to a scanned spot
  const [navTarget, setNavTarget] = useState(null);
  const [navPos, setNavPos] = useState(null);        // live [lat, lng]
  const [navStatus, setNavStatus] = useState('idle'); // idle | locating | active | arrived | error
  const [navError, setNavError] = useState('');
  const [navHeading, setNavHeading] = useState(null); // compass heading 0–360 (optional)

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
    if (navWatchIdRef.current != null && navigator.geolocation) {
      navigator.geolocation.clearWatch(navWatchIdRef.current);
    }
  }, []);

  // optional phone compass heading while navigating
  useEffect(() => {
    if (!navTarget) return undefined;
    const onOrient = (e) => {
      let heading = null;
      if (typeof e.webkitCompassHeading === 'number' && Number.isFinite(e.webkitCompassHeading)) {
        heading = e.webkitCompassHeading;
      } else if (
        (e.type === 'deviceorientationabsolute' || e.absolute) &&
        typeof e.alpha === 'number' && Number.isFinite(e.alpha)
      ) {
        heading = (360 - e.alpha) % 360;
      }
      if (heading != null) setNavHeading(heading);
    };
    window.addEventListener('deviceorientationabsolute', onOrient, true);
    window.addEventListener('deviceorientation', onOrient, true);
    return () => {
      window.removeEventListener('deviceorientationabsolute', onOrient, true);
      window.removeEventListener('deviceorientation', onOrient, true);
    };
  }, [navTarget]);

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

  const scanSummary = useMemo(() => {
    if (!scan || !scan.results) return null;
    const done = scan.results.filter(r => r.status === 'done');
    if (!done.length) return null;
    const counts = { good: 0, fair: 0, poor: 0, unknown: 0, error: 0 };
    done.forEach(r => {
      if (r.error) counts.error += 1;
      else counts[r.tone] = (counts[r.tone] || 0) + 1;
    });
    const score = r => (r.tone === 'good' ? 1e6 : 0) + (typeof r.rank === 'number' ? r.rank : -1);
    const viable = done
      .filter(r => !r.error && (r.tone === 'good' || r.tone === 'fair'))
      .sort((a, b) => (score(b) - score(a)) || (a.distance - b.distance));
    return { counts, best: viable[0] || null, viable };
  }, [scan]);

  const navInfo = useMemo(() => {
    if (!navTarget || !navPos) return null;
    const distance = haversineKm(navPos[0], navPos[1], navTarget.latlng[0], navTarget.latlng[1]) * 1000;
    const bearing = bearingBetween(navPos[0], navPos[1], navTarget.latlng[0], navTarget.latlng[1]);
    return { distance, bearing, dir: compassLabel(bearing) };
  }, [navTarget, navPos]);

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

  /* ------------------------------------------------- nearby water scan */
  const clearNavWatch = useCallback(() => {
    if (navWatchIdRef.current != null && navigator.geolocation) {
      navigator.geolocation.clearWatch(navWatchIdRef.current);
    }
    navWatchIdRef.current = null;
  }, []);

  const stopNavigation = useCallback(() => {
    clearNavWatch();
    setNavTarget(null);
    setNavPos(null);
    setNavStatus('idle');
    setNavError('');
    setNavHeading(null);
  }, [clearNavWatch]);

  const runScan = useCallback(async (center, source = 'location', radiusArg) => {
    const [clat, clng] = center;
    const radius = radiusArg || scanRadius;
    const id = ++scanIdRef.current;
    setScanError('');
    stopNavigation();

    const code = manualCode || stateAt(clat, clng) || stateCodeRef.current;
    const st = code ? GW_STATES[code] : null;
    if (!st) {
      setScan(null);
      const ex = excludedAt(clat, clng);
      setScanError(
        ex
          ? `Ground water prospect maps are not published for ${ex.name} under the Bhuvan-Bhujal programme.`
          : 'No ground water prospects data for this location. Snow-covered and border regions are not covered.'
      );
      return;
    }

    const dirs = COMPASS.map((label, i) => ({ label, bearing: i * 45 }));
    const points = [
      { latlng: [clat, clng], distance: 0, bearing: 0, dir: '', ring: 'center' },
      ...dirs.map(d => ({
        latlng: destinationPoint(clat, clng, d.bearing, radius / 2),
        distance: radius / 2, bearing: d.bearing, dir: d.label, ring: 'inner',
      })),
      ...dirs.map(d => ({
        latlng: destinationPoint(clat, clng, d.bearing, radius),
        distance: radius, bearing: d.bearing, dir: d.label, ring: 'outer',
      })),
    ];

    setShowProspects(true);
    setScan({
      status: 'scanning', center, radius, source, layer: st.lgeom,
      results: [], done: 0, total: points.length,
    });
    mapRef.current?.flyTo(center, radius >= 100 ? 17 : 18, { duration: 1.1 });

    const results = points.map((p, i) => ({ ...p, id: i, status: 'pending' }));
    let doneCount = 0;

    const pushResult = (idx, extra) => {
      if (scanIdRef.current !== id) return;
      results[idx] = { ...results[idx], ...extra, status: 'done' };
      doneCount += 1;
      setScan(prev => (prev && prev.status === 'scanning'
        ? { ...prev, results: results.filter(r => r.status === 'done'), done: doneCount }
        : prev));
    };

    const cache = scanCacheRef.current;
    const fetchPoint = async (p) => {
      const key = `${st.lgeom}|${p.latlng[0].toFixed(5)}|${p.latlng[1].toFixed(5)}`;
      if (cache.has(key)) return cache.get(key);
      let lastErr = null;
      for (let attempt = 0; attempt < 2; attempt++) {
        try {
          const body = await fetchViaProxy(
            wmsInfoUrl(st.lgeom, p.latlng[0], p.latlng[1], 0.00015, 'text/plain')
          );
          const res = { prospect: parseProspect(body) };
          cache.set(key, res);
          return res;
        } catch (e) {
          lastErr = e;
          if (attempt === 0) await new Promise(r => setTimeout(r, 700));
        }
      }
      throw lastErr || new Error('fetch failed');
    };

    const queue = results.slice();
    const worker = async () => {
      while (queue.length && scanIdRef.current === id) {
        const p = queue.shift();
        try {
          const res = await fetchPoint(p);
          if (scanIdRef.current !== id) return;
          const t = probeTone(res.prospect ? res.prospect.sym : null);
          pushResult(p.id, {
            ...t,
            error: false,
            sym: res.prospect ? res.prospect.sym : null,
            rock: res.prospect ? res.prospect.rock : '',
            landform: res.prospect ? res.prospect.landform : '',
            unit: res.prospect ? res.prospect.unit : '',
          });
        } catch {
          if (scanIdRef.current !== id) return;
          pushResult(p.id, {
            tone: 'unknown', band: 'Check failed', detail: 'Could not reach ISRO — try again',
            rank: -1, error: true, sym: null, rock: '', landform: '', unit: '',
          });
        }
      }
    };

    await Promise.all(Array.from({ length: Math.min(6, queue.length) }, () => worker()));
    if (scanIdRef.current !== id) return;
    setScan(prev => (prev ? { ...prev, status: 'done', done: doneCount } : prev));
  }, [manualCode, scanRadius, stopNavigation]);

  const scanAroundMe = useCallback(() => {
    if (!navigator.geolocation) {
      setScanError('Geolocation is not available in this browser. Tap your spot on the map and use “Scan tapped point”.');
      return;
    }
    setScanError('');
    setScanLocating(true);
    navigator.geolocation.getCurrentPosition(
      pos => {
        setScanLocating(false);
        const { latitude, longitude, accuracy } = pos.coords;
        setUserPos([latitude, longitude]);
        setUserAccuracy(accuracy);
        setGeoStatus('granted');
        setCoordLat(latitude.toFixed(6));
        setCoordLon(longitude.toFixed(6));
        setCoordError('');
        runScan([latitude, longitude], 'location');
      },
      err => {
        setScanLocating(false);
        setScanError(
          err && err.code === 1
            ? 'Location permission denied — allow location access, or tap a point on the map and use “Scan tapped point”.'
            : 'Could not get a GPS fix. Go outdoors and try again, or tap a point on the map.'
        );
      },
      { enableHighAccuracy: true, maximumAge: 0, timeout: 15000 }
    );
  }, [runScan]);

  const scanTappedPoint = useCallback(() => {
    if (!clickMarker) return;
    runScan(clickMarker, 'tapped');
  }, [clickMarker, runScan]);

  const changeScanRadius = useCallback((r) => {
    setScanRadius(r);
    if (scan?.center && scan.status !== 'scanning') {
      runScan(scan.center, scan.source, r);
    }
  }, [scan, runScan]);

  const flyToScanPoint = useCallback((r) => {
    mapRef.current?.flyTo(r.latlng, 18, { duration: 0.8 });
  }, []);

  const startNavigation = useCallback((spot) => {
    if (!navigator.geolocation) {
      setNavTarget(spot);
      setNavPos(null);
      setNavHeading(null);
      setNavStatus('error');
      setNavError('Geolocation is not available — open walking directions in Google Maps instead.');
      return;
    }

    clearNavWatch();
    setNavError('');
    setNavTarget(spot);
    setNavPos(null);
    setNavHeading(null);
    setNavStatus('locating');

    // bring the map into view on small screens
    const el = mapRef.current?.getContainer();
    if (el) {
      const rect = el.getBoundingClientRect();
      if (rect.top < 0 || rect.bottom > window.innerHeight) {
        el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
    }

    // ask for compass permission on iOS (best-effort, must happen in the tap)
    try {
      if (
        typeof DeviceOrientationEvent !== 'undefined' &&
        typeof DeviceOrientationEvent.requestPermission === 'function'
      ) {
        DeviceOrientationEvent.requestPermission().catch(() => {});
      }
    } catch { /* compass is optional */ }

    const targetLat = spot.latlng[0];
    const targetLng = spot.latlng[1];
    let fitted = false;

    navWatchIdRef.current = navigator.geolocation.watchPosition(
      pos => {
        const { latitude: lat, longitude: lng, accuracy } = pos.coords;
        setNavPos([lat, lng]);
        setUserPos([lat, lng]);
        setUserAccuracy(accuracy);
        setNavError('');

        if (!fitted) {
          fitted = true;
          const map = mapRef.current;
          if (map) {
            const bounds = L.latLngBounds([[lat, lng], [targetLat, targetLng]]);
            map.fitBounds(bounds.pad(0.35), { maxZoom: 18, padding: [40, 40] });
          }
        }

        const remaining = haversineKm(lat, lng, targetLat, targetLng) * 1000;
        if (remaining <= 8) {
          clearNavWatch();
          setNavStatus('arrived');
        } else {
          setNavStatus('active');
        }
      },
      err => {
        clearNavWatch();
        setNavStatus('error');
        setNavError(
          err && err.code === 1
            ? 'Location permission denied — allow location or open Google Maps directions.'
            : 'Could not get a GPS fix. Go outdoors or open Google Maps directions.'
        );
      },
      { enableHighAccuracy: true, maximumAge: 0, timeout: 20000 }
    );
  }, [clearNavWatch]);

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
  const scanBusy = scanLocating || scan?.status === 'scanning';
  const navArrowAngle = navInfo
    ? (navHeading != null ? navInfo.bearing - navHeading : navInfo.bearing)
    : 0;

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

              {/* nearby scan: range rings, sampled points and best-spot hint */}
              {scan?.center && (
                <>
                  <Circle
                    center={scan.center}
                    radius={scan.radius}
                    pathOptions={{ color: '#38bdf8', weight: 1.5, dashArray: '5 6', fillColor: '#38bdf8', fillOpacity: 0.04, interactive: false }}
                  />
                  <Circle
                    center={scan.center}
                    radius={scan.radius / 2}
                    pathOptions={{ color: '#38bdf8', weight: 1, dashArray: '2 6', fillColor: '#38bdf8', fillOpacity: 0, interactive: false }}
                  />
                  <CircleMarker
                    center={scan.center}
                    radius={4}
                    pathOptions={{ color: '#fff', weight: 2, fillColor: '#38bdf8', fillOpacity: 1 }}
                    interactive={false}
                  />
                </>
              )}
              {scan?.results?.filter(r => r.status === 'done').map(r => {
                const isBest = scanSummary?.best?.id === r.id;
                return (
                  <CircleMarker
                    key={`scan-${r.id}`}
                    center={r.latlng}
                    radius={isBest ? 8 : 5.5}
                    pathOptions={{
                      color: isBest ? '#facc15' : '#0f172a',
                      weight: isBest ? 3 : 1.5,
                      fillColor: TONE_COLOR[r.tone] || '#64748b',
                      fillOpacity: 0.95,
                    }}
                  >
                    <Popup>
                      <b>{r.distance === 0 ? 'Scanned centre' : `${Math.round(r.distance)} m ${r.dir}`}</b><br />
                      {r.band} — {r.detail}
                      {r.rock ? (<><br />Rock: {r.rock}</>) : null}
                      {r.landform ? (<><br />Landform: {r.landform}</>) : null}
                    </Popup>
                  </CircleMarker>
                );
              })}
              {scan?.center && scanSummary?.best && !navTarget && scanSummary.best.distance > 0 && (
                <Polyline
                  positions={[scan.center, scanSummary.best.latlng]}
                  pathOptions={{ color: '#facc15', weight: 2.5, opacity: 0.9, dashArray: '5 7' }}
                />
              )}

              {/* walking route to the selected navigation spot */}
              {navTarget && (
                <>
                  {navPos && (
                    <Polyline
                      positions={[navPos, navTarget.latlng]}
                      pathOptions={{ color: '#facc15', weight: 3, opacity: 0.95, dashArray: '8 8' }}
                    />
                  )}
                  <CircleMarker
                    center={navTarget.latlng}
                    radius={14}
                    pathOptions={{ color: '#facc15', weight: 2, fillColor: '#facc15', fillOpacity: 0.12 }}
                    interactive={false}
                  />
                  <CircleMarker
                    center={navTarget.latlng}
                    radius={5}
                    pathOptions={{ color: '#0f172a', weight: 2, fillColor: '#facc15', fillOpacity: 1 }}
                    interactive={false}
                  />
                </>
              )}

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

            {/* live walking navigation HUD */}
            {navTarget && (
              <div className={`gw-nav-hud ${navStatus}`} role="status" aria-live="polite">
                <span className="gw-nav-arrow">
                  {navStatus === 'arrived'
                    ? <CheckCircle2 size={20} />
                    : navStatus === 'locating'
                      ? <Loader2 size={18} className="gw-spin" />
                      : navStatus === 'error'
                        ? <AlertTriangle size={18} />
                        : <ArrowUp size={20} style={{ transform: `rotate(${navArrowAngle}deg)` }} />}
                </span>
                <div className="gw-nav-txt">
                  {navStatus === 'locating' && (
                    <>
                      <b>Finding your location…</b>
                      <em>
                        {navTarget.distance < 1 ? 'Scan centre' : `${Math.round(navTarget.distance)} m ${navTarget.dir}`}
                        {' · '}{navTarget.band}
                      </em>
                    </>
                  )}
                  {navStatus === 'active' && navInfo && (
                    <>
                      <b>
                        {navInfo.distance < 20
                          ? `${Math.max(1, Math.round(navInfo.distance))} m`
                          : `${Math.round(navInfo.distance / 5) * 5} m`}
                        {' '}{navInfo.dir} to spot
                      </b>
                      <em>
                        {navHeading != null
                          ? 'Arrow follows your phone direction'
                          : 'Arrow shows compass bearing · use Maps for turn-by-turn'}
                        {navTarget.band ? ` · ${navTarget.band}` : ''}
                      </em>
                    </>
                  )}
                  {navStatus === 'arrived' && (
                    <>
                      <b>You reached the spot!</b>
                      <em>{navTarget.band} · {navTarget.detail}</em>
                    </>
                  )}
                  {navStatus === 'error' && (
                    <>
                      <b>Navigation unavailable</b>
                      <em>{navError}</em>
                    </>
                  )}
                </div>
                <div className="gw-nav-actions">
                  <a
                    href={googleWalkUrl(navTarget.latlng[0], navTarget.latlng[1])}
                    target="_blank"
                    rel="noreferrer"
                    title="Open walking directions in Google Maps"
                    aria-label="Open walking directions in Google Maps"
                  >
                    <ExternalLink size={14} />
                  </a>
                  <button type="button" onClick={stopNavigation} title="Stop navigation" aria-label="Stop navigation">
                    <X size={15} />
                  </button>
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

          {/* nearby scan — find water within 50–100 m around one spot */}
          <section className="gw-card gw-scan-card">
            <button className="gw-card-head" onClick={() => setScanOpen(o => !o)}>
              <span><Radar size={15} /> Scan Nearby (50–100 m)</span>
              {scanOpen ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
            </button>
            {scanOpen && (
              <div className="gw-card-body">
                <p className="gw-hint">
                  Stand at one spot and scan the circle around you. We check ISRO&apos;s prospect
                  data at the centre, 8 directions at half-radius and 8 at full-radius
                  ({scanRadius === 50 ? '25 & 50' : scanRadius === 75 ? '38 & 75' : '50 & 100'} m),
                  then point to where groundwater is most likely.
                </p>

                <div className="gw-scan-radius-row">
                  <span className="gw-group-label">Radius</span>
                  <div className="gw-scan-radii" role="group" aria-label="Scan radius">
                    {[50, 75, 100].map(r => (
                      <button
                        key={r}
                        type="button"
                        className={`gw-scan-radius ${scanRadius === r ? 'active' : ''}`}
                        aria-pressed={scanRadius === r}
                        disabled={scanBusy}
                        onClick={() => changeScanRadius(r)}
                      >
                        {r} m
                      </button>
                    ))}
                  </div>
                </div>

                <button
                  className="gw-scan-start"
                  onClick={scanAroundMe}
                  disabled={scanBusy}
                >
                  {scanBusy
                    ? <Loader2 size={15} className="gw-spin" />
                    : <Radar size={15} />}
                  {scanLocating
                    ? 'Finding your location…'
                    : scan?.status === 'scanning'
                      ? `Scanning ${scan.done}/${scan.total}…`
                      : 'Scan around my location'}
                </button>

                <button
                  className="gw-scan-secondary"
                  onClick={scanTappedPoint}
                  disabled={!clickMarker || scanBusy}
                >
                  <Crosshair size={14} />
                  Scan last tapped / typed point
                </button>

                {!clickMarker && (
                  <p className="gw-hint">
                    Tip: tap your standing spot on the map to scan a chosen point instead of GPS.
                  </p>
                )}

                {scanError && (
                  <div className="gw-warn small">
                    <AlertTriangle size={13} />
                    <span>{scanError}</span>
                  </div>
                )}

                {scan?.status === 'scanning' && (
                  <div className="gw-scan-progress">
                    <div className="gw-scan-bar">
                      <span style={{ width: `${Math.round((scan.done / scan.total) * 100)}%` }} />
                    </div>
                    <span>Checking ISRO data · {scan.done} / {scan.total} points</span>
                  </div>
                )}

                {scan?.status === 'done' && scanSummary && (
                  <>
                    {scanSummary.best ? (
                      <div className={`gw-scan-best ${scanSummary.best.tone}`}>
                        <span className="gw-scan-best-arrow">
                          {scanSummary.best.distance < 1 ? (
                            <Star size={17} />
                          ) : (
                            <ArrowUp
                              size={18}
                              style={{ transform: `rotate(${scanSummary.best.bearing}deg)` }}
                            />
                          )}
                        </span>
                        <div>
                          <span className="gw-scan-best-label">Best chance of groundwater</span>
                          <b>
                            {scanSummary.best.distance < 1
                              ? 'Right where you stand'
                              : `${Math.round(scanSummary.best.distance)} m ${scanSummary.best.dir} away`}
                          </b>
                          <em>{scanSummary.best.band} · {scanSummary.best.detail}</em>
                        </div>
                      </div>
                    ) : (
                      <div className="gw-walk-verdict no">
                        <AlertTriangle size={14} />
                        <span>
                          No groundwater prospect found in this {scan.radius} m area — try a
                          wider radius or another spot.
                        </span>
                      </div>
                    )}

                    {scanSummary.best && (
                      <div className="gw-scan-best-actions">
                        <button
                          type="button"
                          className={`gw-scan-nav-btn ${navTarget?.id === scanSummary.best.id && navStatus !== 'idle' ? 'active' : ''}`}
                          onClick={() => startNavigation(scanSummary.best)}
                        >
                          <Navigation size={14} />
                          {navTarget?.id === scanSummary.best.id && navStatus !== 'idle'
                            ? (navStatus === 'arrived' ? 'Reached ✓' : 'Navigating…')
                            : 'Navigate to best spot'}
                        </button>
                        <a
                          className="gw-scan-ext-btn"
                          href={googleWalkUrl(scanSummary.best.latlng[0], scanSummary.best.latlng[1])}
                          target="_blank"
                          rel="noreferrer"
                          title="Open walking directions in Google Maps"
                        >
                          <ExternalLink size={13} /> Google Maps
                        </a>
                      </div>
                    )}

                    {scanSummary.best && (scanSummary.best.rock || scanSummary.best.landform) && (
                      <div className="gw-scan-geo">
                        {scanSummary.best.rock && <span><b>Rock:</b> {scanSummary.best.rock}</span>}
                        {scanSummary.best.landform && <span><b>Landform:</b> {scanSummary.best.landform}</span>}
                      </div>
                    )}

                    <div className="gw-walk-stats">
                      <div><b className="gw-t-good">{scanSummary.counts.good}</b><span>water likely</span></div>
                      <div><b className="gw-t-fair">{scanSummary.counts.fair}</b><span>moderate</span></div>
                      <div><b className="gw-t-poor">{scanSummary.counts.poor}</b><span>no yield</span></div>
                      <div><b>{scanSummary.counts.unknown}</b><span>not mapped</span></div>
                    </div>

                    {scanSummary.viable.length > 0 && (
                      <div className="gw-scan-list">
                        <span className="gw-group-label">Best spots in this circle</span>
                        <div className="gw-walk-list">
                          {scanSummary.viable.slice(0, 5).map(r => (
                            <div key={r.id} className="gw-scan-spot">
                              <button
                                type="button"
                                className="gw-walk-row"
                                onClick={() => flyToScanPoint(r)}
                              >
                                <span
                                  className="gw-walk-dot"
                                  style={{ background: TONE_COLOR[r.tone] || '#64748b' }}
                                />
                                <span className="gw-walk-txt">
                                  <b>
                                    {r.distance < 1
                                      ? 'At your spot'
                                      : `${Math.round(r.distance)} m ${r.dir}`}
                                    {' · '}{r.band}
                                  </b>
                                  <em>{r.detail}{r.rock ? ` · ${r.rock.split(',')[0]}` : ''}</em>
                                </span>
                              </button>
                              <button
                                type="button"
                                className={`gw-scan-spot-btn nav ${navTarget?.id === r.id && navStatus !== 'idle' ? 'active' : ''}`}
                                onClick={() => startNavigation(r)}
                                title="Navigate to this spot"
                                aria-label={`Navigate to ${r.band}`}
                              >
                                <Navigation size={13} />
                                <span>Go</span>
                              </button>
                              <a
                                className="gw-scan-spot-btn"
                                href={googleWalkUrl(r.latlng[0], r.latlng[1])}
                                target="_blank"
                                rel="noreferrer"
                                title="Open walking directions in Google Maps"
                                aria-label="Open in Google Maps"
                              >
                                <ExternalLink size={13} />
                              </a>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    <p className="gw-hint">
                      ISRO maps show regional prospects, not an exact drilling point. Confirm with
                      a local hydrogeologist or test bore before drilling.
                    </p>
                  </>
                )}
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
