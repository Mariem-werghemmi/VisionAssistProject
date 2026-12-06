import { useMemo, useRef, useState } from "react";
import { Canvas, useFrame } from "@react-three/fiber";
import { Grid, OrbitControls } from "@react-three/drei";
import * as THREE from "three";
import { describe, geometryOf, SCENE_OBJECTS, VIEWER } from "./perception";
import Anchors from "./Anchors";

/* Visualisation spatiale : comment les lunettes perçoivent une scène (démonstration). */

const RISK_COLORS = { danger: "#ff8a7a", obstacle: "#ffbf5a", info: "#2fe3f0" };
const BEAM_WIDTH = 0.36; // radians
const SWEEP = 1.05; // amplitude du balayage, en radians

function ObjectMesh({ object, detected, selected, onSelect }) {
  const color = RISK_COLORS[object.risk];
  const material = useMemo(() => new THREE.MeshStandardMaterial({
    color: "#1a2650", emissive: color, emissiveIntensity: 0.15, metalness: 0.3, roughness: 0.5, transparent: true, opacity: 0.92,
  }), [color]);
  useFrame(() => {
    const target = selected ? 1.6 : detected ? 1.1 : 0.12;
    material.emissiveIntensity += (target - material.emissiveIntensity) * 0.15;
  });
  const shapes = {
    pole: <mesh position={[0, 1.2, 0]} material={material}><cylinderGeometry args={[0.07, 0.07, 2.4, 20]} /></mesh>,
    sign: <group>
      <mesh position={[0, 0.85, 0]} material={material}><cylinderGeometry args={[0.035, 0.035, 1.7, 12]} /></mesh>
      <mesh position={[0, 1.75, 0]} material={material}><boxGeometry args={[0.9, 0.42, 0.05]} /></mesh>
    </group>,
    step: <mesh position={[0, 0.06, 0]} material={material}><boxGeometry args={[2.2, 0.12, 0.6]} /></mesh>,
    person: <group>
      <mesh position={[0, 0.8, 0]} material={material}><capsuleGeometry args={[0.22, 0.95, 6, 16]} /></mesh>
      <mesh position={[0, 1.62, 0]} material={material}><sphereGeometry args={[0.17, 20, 20]} /></mesh>
    </group>,
    door: <mesh position={[0, 1.1, 0]} material={material}><boxGeometry args={[1.1, 2.2, 0.12]} /></mesh>,
    bench: <group>
      <mesh position={[0, 0.42, 0]} material={material}><boxGeometry args={[1.3, 0.08, 0.45]} /></mesh>
      <mesh position={[0, 0.2, 0]} material={material}><boxGeometry args={[1.1, 0.4, 0.06]} /></mesh>
    </group>,
  };
  return (
    <group position={object.position} onClick={(event) => { event.stopPropagation(); onSelect(object.id); }}>
      {shapes[object.kind]}
      {object.risk === "danger" && (
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.01, 0]}>
          <ringGeometry args={[0.85, 0.95, 48]} />
          <meshBasicMaterial color={color} transparent opacity={detected || selected ? 0.75 : 0.3} toneMapped={false} />
        </mesh>
      )}
    </group>
  );
}

const LABEL_HEIGHT = { pole: 2.6, sign: 2.2, step: 0.6, person: 2.1, door: 2.5, bench: 0.9 };
const LABEL_POINTS = SCENE_OBJECTS.map((o) => [o.position[0], LABEL_HEIGHT[o.kind], o.position[2]]);

function Beam({ playing, onSweep }) {
  const group = useRef();
  const angle = useRef(0);
  useFrame((_, delta) => {
    if (playing) angle.current += delta * 0.7;
    const yaw = Math.sin(angle.current) * SWEEP;
    group.current.rotation.y = -yaw;
    onSweep(yaw);
  });
  return (
    <group ref={group} position={VIEWER}>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.02, 0]}>
        <circleGeometry args={[6.2, 48, Math.PI / 2 - BEAM_WIDTH / 2, BEAM_WIDTH]} />
        <meshBasicMaterial color="#2fe3f0" transparent opacity={0.16} blending={THREE.AdditiveBlending} depthWrite={false} side={THREE.DoubleSide} />
      </mesh>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.03, 0]}>
        <circleGeometry args={[6.2, 48, Math.PI / 2 - 0.01, 0.02]} />
        <meshBasicMaterial color="#9ef6ff" transparent opacity={0.8} blending={THREE.AdditiveBlending} depthWrite={false} side={THREE.DoubleSide} />
      </mesh>
    </group>
  );
}

function Viewer() {
  const ring = useRef();
  useFrame(({ clock }) => {
    const t = (clock.getElapsedTime() % 1.8) / 1.8;
    ring.current.scale.setScalar(0.4 + t * 1.4);
    ring.current.material.opacity = (1 - t) * 0.6;
  });
  return (
    <group position={VIEWER}>
      <mesh position={[0, 0.85, 0]}>
        <capsuleGeometry args={[0.2, 0.9, 6, 16]} />
        <meshStandardMaterial color="#3d7bff" emissive="#3d7bff" emissiveIntensity={0.6} transparent opacity={0.55} />
      </mesh>
      <mesh position={[0, 1.6, -0.1]}>
        <boxGeometry args={[0.34, 0.06, 0.06]} />
        <meshStandardMaterial color="#0a1020" emissive="#2fe3f0" emissiveIntensity={2.5} toneMapped={false} />
      </mesh>
      <mesh ref={ring} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.02, 0]}>
        <ringGeometry args={[0.5, 0.55, 48]} />
        <meshBasicMaterial color="#3d7bff" transparent opacity={0.5} toneMapped={false} />
      </mesh>
    </group>
  );
}

export default function PerceptionStage({ playing, selected, onSelect, onDetect, visible = true }) {
  const [detected, setDetected] = useState(() => new Set());
  const current = useRef(new Set());
  const tags = useRef([]);
  const handleSweep = (yaw) => {
    const inBeam = SCENE_OBJECTS
      .filter((object) => Math.abs(geometryOf(object).angle - yaw) < BEAM_WIDTH / 2)
      .map((object) => object.id);
    const changed = inBeam.length !== current.current.size || inBeam.some((id) => !current.current.has(id));
    if (!changed) return;
    for (const id of inBeam) if (!current.current.has(id)) onDetect(id);
    current.current = new Set(inBeam);
    setDetected(current.current);
  };
  return (
    <>
    <Canvas
      className="va-stage-canvas"
      dpr={[1, 1.6]}
      camera={{ position: [0, 5.4, 4.8], fov: 42 }}
      frameloop={visible ? (playing ? "always" : "demand") : "never"}
      gl={{ antialias: true, alpha: true }}
      onPointerMissed={() => onSelect(null)}
    >
      <ambientLight intensity={0.5} />
      <directionalLight position={[3, 6, 4]} intensity={1.2} />
      <pointLight position={[0, 3, 1]} intensity={12} color="#2fe3f0" />
      <fog attach="fog" args={["#070e24", 7, 14]} />
      <Grid
        position={[0, 0, -2]}
        args={[16, 16]}
        cellSize={0.5}
        cellThickness={0.6}
        cellColor="#1d3270"
        sectionSize={2}
        sectionThickness={1}
        sectionColor="#3d7bff"
        fadeDistance={13}
        fadeStrength={1.4}
        infiniteGrid
      />
      <Viewer />
      <Beam playing={playing} onSweep={handleSweep} />
      {SCENE_OBJECTS.map((object) => (
        <ObjectMesh
          key={object.id}
          object={object}
          detected={detected.has(object.id)}
          selected={selected === object.id}
          onSelect={onSelect}
        />
      ))}
      <Anchors points={LABEL_POINTS} targets={tags} />
      <OrbitControls target={[0, 0.5, -2]} enablePan={false} minDistance={4} maxDistance={10} maxPolarAngle={Math.PI * 0.45} />
    </Canvas>
    <div className="va-hotspot-layer">
      {SCENE_OBJECTS.map((object, index) => (
        <button
          key={object.id}
          ref={(node) => { tags.current[index] = node; }}
          type="button"
          className={`va-scene-tag risk-${object.risk} ${detected.has(object.id) ? "detected" : ""} ${selected === object.id ? "selected" : ""}`}
          onClick={() => onSelect(object.id)}
          aria-pressed={selected === object.id}
        >
          {object.label}<span className="va-mono">{describe(object).meters} m</span>
        </button>
      ))}
    </div>
    </>
  );
}
