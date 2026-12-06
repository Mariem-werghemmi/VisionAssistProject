import { lazy, Suspense, useCallback, useRef, useState } from "react";
import { AudioLines, Pause, Play, ScanEye, TriangleAlert } from "lucide-react";
import { describe, geometryOf, SCENE_OBJECTS } from "./perception";
import { hasWebGL, SceneBoundary, useInView, useReducedMotion } from "./support";

const PerceptionStage = lazy(() => import("./PerceptionStage"));

const RISK_LABELS = { danger: "Zone dangereuse", obstacle: "Obstacle", info: "Élément reconnu" };

/** Vue radar 2D utilisée sans WebGL : mêmes objets, mêmes distances. */
function RadarFallback({ selected, onSelect }) {
  return (
    <div className="va-radar">
      <svg viewBox="-60 -70 120 80" aria-hidden="true">
        {[15, 30, 45, 60].map((r) => <circle key={r} cx="0" cy="6" r={r} className="va-radar-ring" />)}
        <path d="M0 6 L-52 -24 A60 60 0 0 1 52 -24 Z" className="va-radar-fov" />
        <g className="va-radar-sweep"><path d="M0 6 L-6 -54 A60 60 0 0 1 6 -54 Z" /></g>
        <circle cx="0" cy="6" r="3" fill="#3d7bff" />
      </svg>
      {SCENE_OBJECTS.map((object) => {
        const { distance, angle } = geometryOf(object);
        const x = 50 + Math.sin(angle) * distance * 9;
        const y = 82 - Math.cos(angle) * distance * 13;
        return (
          <button
            key={object.id}
            type="button"
            className={`va-scene-tag risk-${object.risk} ${selected === object.id ? "selected" : ""}`}
            style={{ left: `${x}%`, top: `${y}%` }}
            onClick={() => onSelect(object.id)}
            aria-pressed={selected === object.id}
          >
            {object.label}<span className="va-mono">{describe(object).meters} m</span>
          </button>
        );
      })}
    </div>
  );
}

export default function PerceptionDemo() {
  const wrapper = useRef(null);
  const visible = useInView(wrapper);
  const reducedMotion = useReducedMotion();
  const [playing, setPlaying] = useState(!reducedMotion);
  const [selected, setSelected] = useState(null);
  const [transcript, setTranscript] = useState([]);
  const webgl = hasWebGL();

  const onDetect = useCallback((id) => {
    const object = SCENE_OBJECTS.find((item) => item.id === id);
    if (!object) return;
    setTranscript((lines) => [{ key: `${id}-${Date.now()}`, object, text: describe(object).phrase }, ...lines].slice(0, 4));
  }, []);

  const focus = SCENE_OBJECTS.find((object) => object.id === selected);
  const radar = <RadarFallback selected={selected} onSelect={setSelected} />;

  return (
    <div className="va-perception">
      <div ref={wrapper} className="va-perception-stage" role="group" aria-label="Démonstration : visualisation de la perception des lunettes">
        {webgl ? (
          <SceneBoundary fallback={radar}>
            <Suspense fallback={<div className="va-stage-loading" aria-hidden="true"><span className="va-loader" /></div>}>
              <PerceptionStage playing={playing} selected={selected} onSelect={setSelected} onDetect={onDetect} visible={visible} />
            </Suspense>
          </SceneBoundary>
        ) : radar}
        <span className="va-demo-badge"><ScanEye size={14} aria-hidden="true" /> Scène simulée · démonstration</span>
        {webgl && (
          <button type="button" className="va-button secondary small va-perception-toggle" onClick={() => setPlaying(!playing)} aria-pressed={playing}>
            {playing ? <Pause size={15} /> : <Play size={15} />}
            {playing ? "Pause du balayage" : "Lancer le balayage"}
          </button>
        )}
      </div>

      <aside className="va-perception-side">
        <div className="va-voice">
          <div className="va-voice-head">
            <span className="va-voice-icon"><AudioLines size={18} aria-hidden="true" /></span>
            <div>
              <strong>Description vocale</strong>
              <small>Ce que le porteur entendrait</small>
            </div>
          </div>
          <ol className="va-voice-lines">
            {transcript.length === 0 && <li className="va-voice-placeholder">{webgl ? "Lancez le balayage ou choisissez un élément de la scène." : "Choisissez un élément de la scène."}</li>}
            {transcript.map((line) => (
              <li key={line.key} className={`risk-${line.object.risk}`}>« {line.text} »</li>
            ))}
          </ol>
        </div>

        <div className="va-perception-detail" aria-live="polite">
          {focus ? <>
            <span className={`va-pill ${focus.risk === "danger" ? "danger" : focus.risk === "obstacle" ? "warning" : "info"}`}><i />{RISK_LABELS[focus.risk]}</span>
            <h3>{focus.label}</h3>
            <dl>
              <div><dt>Distance estimée</dt><dd className="va-mono">{describe(focus).meters} m</dd></div>
              <div><dt>Direction</dt><dd>{describe(focus).side}</dd></div>
            </dl>
            <p>« {describe(focus).phrase} »</p>
          </> : <>
            <TriangleAlert size={20} aria-hidden="true" />
            <p>Les éléments à hauteur de visage et les marches sont signalés en priorité : ce sont les obstacles que la canne ne détecte pas.</p>
          </>}
        </div>

        <ul className="va-perception-legend">
          <li className="risk-danger">Zone dangereuse</li>
          <li className="risk-obstacle">Obstacle identifié</li>
          <li className="risk-info">Élément reconnu</li>
        </ul>
      </aside>
    </div>
  );
}
