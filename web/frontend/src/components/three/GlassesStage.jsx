import { useEffect, useMemo, useRef } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { ContactShadows, Environment, Float, Lightformer, OrbitControls, RoundedBox, Sparkles } from "@react-three/drei";
import * as THREE from "three";
import { GLASSES_PARTS } from "./parts";
import Anchors from "./Anchors";

/* Lunettes VisionAssist en 3D (chargées à la demande).
   Monture fine noir mat, verres fumés, micro-caméra, capteur de proximité et témoin lumineux.
   Géométrie procédurale : aucun fichier 3D externe. */

const TONE_COLORS = { success: "#34d399", warning: "#fbbf24", danger: "#f87171", neutral: "#7d93a8", brand: "#22d3ee" };
const MODEL_OFFSET = [0, -0.05, 0.3];

/** Contour « wayfarer » : haut droit, bas arrondi. */
function wayfarer(scale = 1) {
  const s = new THREE.Shape();
  const k = (x, y) => [x * scale, y * scale];
  s.moveTo(...k(-0.55, 0.3));
  s.lineTo(...k(0.55, 0.3));
  s.quadraticCurveTo(...k(0.6, 0.3), ...k(0.6, 0.23));
  s.bezierCurveTo(...k(0.6, -0.08), ...k(0.54, -0.3), ...k(0.28, -0.3));
  s.lineTo(...k(-0.28, -0.3));
  s.bezierCurveTo(...k(-0.54, -0.3), ...k(-0.6, -0.08), ...k(-0.6, 0.23));
  s.quadraticCurveTo(...k(-0.6, 0.3), ...k(-0.55, 0.3));
  return s;
}

function useAssets() {
  return useMemo(() => {
    const rimShape = wayfarer(1);
    rimShape.holes.push(wayfarer(0.88));
    const rim = new THREE.ExtrudeGeometry(rimShape, { depth: 0.07, bevelEnabled: true, bevelThickness: 0.014, bevelSize: 0.012, bevelSegments: 4, curveSegments: 32 });
    rim.translate(0, 0, -0.035);
    const lens = new THREE.ShapeGeometry(wayfarer(0.885), 32);
    const bridge = new THREE.TubeGeometry(
      new THREE.QuadraticBezierCurve3(new THREE.Vector3(-0.07, 0.17, 0), new THREE.Vector3(0, 0.23, 0.03), new THREE.Vector3(0.07, 0.17, 0)), 16, 0.032, 10,
    );
    const temple = (side) => new THREE.TubeGeometry(new THREE.CatmullRomCurve3([
      new THREE.Vector3(side * 1.25, 0.16, -0.1),
      new THREE.Vector3(side * 1.29, 0.15, -0.9),
      new THREE.Vector3(side * 1.29, 0.12, -1.8),
      new THREE.Vector3(side * 1.25, -0.04, -2.28),
      new THREE.Vector3(side * 1.21, -0.22, -2.42),
    ]), 64, 0.034, 12);
    const frame = new THREE.MeshPhysicalMaterial({ color: "#0d1114", roughness: 0.42, metalness: 0.25, clearcoat: 0.35, clearcoatRoughness: 0.5, sheen: 0.4, sheenColor: new THREE.Color("#2b3b40") });
    const lensMaterial = new THREE.MeshPhysicalMaterial({
      color: "#1a2c33", roughness: 0.06, metalness: 0.6, transparent: true, opacity: 0.8, clearcoat: 1, envMapIntensity: 3.2, side: THREE.DoubleSide,
    });
    const glow = (color, intensity = 1.2) => new THREE.MeshStandardMaterial({ color: "#05080a", emissive: color, emissiveIntensity: intensity, toneMapped: false });
    const partMaterials = Object.fromEntries(GLASSES_PARTS.map((part) => [part.id, glow(part.color, 1)]));
    const glass = new THREE.MeshPhysicalMaterial({ color: "#0a1418", roughness: 0.05, metalness: 0.9, clearcoat: 1, envMapIntensity: 3 });
    return { rim, lens, bridge, templeLeft: temple(-1), templeRight: temple(1), frame, lensMaterial, partMaterials, glass, led: glow("#22d3ee", 3) };
  }, []);
}

function GlassesModel({ selected, statusColor, animate }) {
  const a = useAssets();
  useEffect(() => { a.led.emissive.set(statusColor); }, [a.led, statusColor]);
  useEffect(() => () => {
    [a.rim, a.lens, a.bridge, a.templeLeft, a.templeRight].forEach((g) => g.dispose());
    [a.frame, a.lensMaterial, a.glass, a.led, ...Object.values(a.partMaterials)].forEach((m) => m.dispose());
  }, [a]);

  useFrame(({ clock }) => {
    const t = clock.getElapsedTime();
    for (const part of GLASSES_PARTS) {
      const material = a.partMaterials[part.id];
      const idle = 0.9 + (animate ? Math.sin(t * 2 + part.position[0]) * 0.35 : 0);
      const target = selected === part.id ? 3 + (animate ? Math.sin(t * 6) * 0.8 : 0) : selected ? 0.25 : idle;
      material.emissiveIntensity += (target - material.emissiveIntensity) * 0.12;
    }
    a.led.emissiveIntensity = animate ? 2.2 + Math.sin(t * 2.2) * 1.1 : 2.6;
  });

  return (
    <group position={MODEL_OFFSET}>
      {/* Face avant */}
      <mesh geometry={a.rim} material={a.frame} position={[-0.64, 0, 0]} />
      <mesh geometry={a.rim} material={a.frame} position={[0.64, 0, 0]} />
      <mesh geometry={a.lens} material={a.lensMaterial} position={[-0.64, 0, 0.004]} />
      <mesh geometry={a.lens} material={a.lensMaterial} position={[0.64, 0, 0.004]} />
      <mesh geometry={a.bridge} material={a.frame} />
      {/* Embouts et charnières */}
      {[-1, 1].map((side) => (
        <RoundedBox key={side} args={[0.12, 0.13, 0.16]} radius={0.035} smoothness={3} position={[side * 1.23, 0.16, -0.04]} material={a.frame} />
      ))}
      {/* Micro-caméra (coin gauche) */}
      <group position={[-1.2, 0.16, 0.05]}>
        <mesh rotation={[Math.PI / 2, 0, 0]} material={a.glass}>
          <cylinderGeometry args={[0.04, 0.04, 0.03, 32]} />
        </mesh>
        <mesh position={[0, 0, 0.017]} material={a.partMaterials.camera}>
          <torusGeometry args={[0.042, 0.005, 8, 40]} />
        </mesh>
      </group>
      {/* Capteur de proximité (coin droit) */}
      <group position={[1.2, 0.16, 0.05]}>
        <mesh rotation={[Math.PI / 2, 0, 0]} material={a.glass}>
          <cylinderGeometry args={[0.026, 0.026, 0.025, 24]} />
        </mesh>
        <mesh position={[0, 0, 0.014]} material={a.partMaterials.sensors}>
          <circleGeometry args={[0.014, 20]} />
        </mesh>
      </group>
      {/* Branches */}
      <mesh geometry={a.templeLeft} material={a.frame} />
      <mesh geometry={a.templeRight} material={a.frame} />
      {/* Boîtiers électroniques : GPS à gauche, audio Bluetooth à droite (avec le témoin lumineux) */}
      {[-1, 1].map((side) => (
        <group key={side} position={[side * 1.3, 0.14, -0.75]}>
          <RoundedBox args={[0.085, 0.13, 0.62]} radius={0.035} smoothness={4} material={a.frame} />
          <mesh position={[side * 0.044, 0, 0.12]} material={side < 0 ? a.partMaterials.gps : a.led}>
            <boxGeometry args={[0.003, 0.016, 0.2]} />
          </mesh>
          {side > 0 && (
            <mesh position={[side * 0.044, -0.03, -0.14]} material={a.partMaterials.bluetooth}>
              <circleGeometry args={[0.012, 16]} />
            </mesh>
          )}
        </group>
      ))}
      {/* Modules vibrants, côté intérieur des branches */}
      {[-1, 1].map((side) => (
        <mesh key={side} position={[side * 1.26, 0.1, -1.65]} rotation={[Math.PI / 2, 0, 0]} material={a.partMaterials.vibration}>
          <capsuleGeometry args={[0.03, 0.12, 6, 14]} />
        </mesh>
      ))}
    </group>
  );
}

/* ---------- Effets : un par composant ---------- */

function Ripple({ position, rotation = [0, 0, 0], color, period = 2.2, delay = 0, from = 0.1, to = 1.4, opacity = 0.6, travel }) {
  const mesh = useRef();
  useFrame(({ clock }) => {
    const t = ((clock.getElapsedTime() + delay) % period) / period;
    mesh.current.scale.setScalar(from + t * (to - from));
    mesh.current.material.opacity = (1 - t) * opacity;
    if (travel) mesh.current.position.z = position[2] + t * travel;
  });
  return (
    <mesh ref={mesh} position={position} rotation={rotation}>
      <ringGeometry args={[0.92, 1, 64]} />
      <meshBasicMaterial color={color} transparent opacity={opacity} blending={THREE.AdditiveBlending} depthWrite={false} side={THREE.DoubleSide} toneMapped={false} />
    </mesh>
  );
}

function CameraScan() {
  const beam = useRef();
  useFrame(({ clock }) => {
    const t = clock.getElapsedTime();
    beam.current.rotation.z = Math.sin(t * 1.4) * 0.35;
    beam.current.material.opacity = 0.14 + Math.sin(t * 3) * 0.05;
  });
  return (
    <group position={[-1.2 + MODEL_OFFSET[0], 0.16 + MODEL_OFFSET[1], 0.1 + MODEL_OFFSET[2]]}>
      <mesh ref={beam} position={[0, 0, 1.2]} rotation={[-Math.PI / 2, 0, 0]}>
        <coneGeometry args={[0.7, 2.4, 40, 1, true]} />
        <meshBasicMaterial color="#22d3ee" transparent opacity={0.14} blending={THREE.AdditiveBlending} depthWrite={false} side={THREE.DoubleSide} toneMapped={false} />
      </mesh>
    </group>
  );
}

function GpsRoute() {
  const dot = useRef();
  const curve = useMemo(() => new THREE.CatmullRomCurve3([
    new THREE.Vector3(-1.8, -0.74, 1.6), new THREE.Vector3(-0.6, -0.74, 0.9), new THREE.Vector3(0.2, -0.74, 1.5),
    new THREE.Vector3(1.1, -0.74, 0.6), new THREE.Vector3(1.9, -0.74, 1.2),
  ]), []);
  const tube = useMemo(() => new THREE.TubeGeometry(curve, 120, 0.018, 8), [curve]);
  useEffect(() => () => tube.dispose(), [tube]);
  useFrame(({ clock }) => {
    dot.current.position.copy(curve.getPointAt((clock.getElapsedTime() * 0.18) % 1));
  });
  return (
    <group>
      <mesh geometry={tube}><meshBasicMaterial color="#34d399" toneMapped={false} /></mesh>
      <mesh ref={dot}><sphereGeometry args={[0.06, 20, 20]} /><meshBasicMaterial color="#d1fae5" toneMapped={false} /></mesh>
      <Ripple position={[1.9, -0.73, 1.2]} rotation={[-Math.PI / 2, 0, 0]} color="#34d399" from={0.05} to={0.4} period={1.6} />
    </group>
  );
}

function Effects({ selected }) {
  const show = (id) => !selected || selected === id;
  const strong = (id) => selected === id;
  const o = MODEL_OFFSET;
  return (
    <group>
      {show("sensors") && [0, 0.7, 1.4].map((d) => (
        <Ripple key={d} position={[1.2 + o[0], 0.16 + o[1], 0.12 + o[2]]} color="#2dd4bf" delay={d} from={0.05} to={strong("sensors") ? 0.9 : 0.5} travel={strong("sensors") ? 1.6 : 0.9} opacity={strong("sensors") ? 0.8 : 0.35} />
      ))}
      {strong("camera") && <CameraScan />}
      {show("camera") && !strong("camera") && (
        <Ripple position={[-1.2 + o[0], 0.16 + o[1], 0.12 + o[2]]} color="#22d3ee" from={0.04} to={0.35} period={2.6} opacity={0.4} travel={0.6} />
      )}
      {strong("bluetooth") && [0, 0.5, 1].map((d) => (
        <Ripple key={d} position={[1.42, 0.09 + o[1], -0.75 + o[2]]} rotation={[0, Math.PI / 2, 0]} color="#5eead4" delay={d} from={0.05} to={0.7} period={1.5} opacity={0.75} />
      ))}
      {strong("vibration") && [-1, 1].flatMap((side) => [0, 0.45].map((d) => (
        <Ripple key={`${side}-${d}`} position={[side * 1.36, 0.05 + o[1], -1.65 + o[2]]} rotation={[0, Math.PI / 2, 0]} color="#fbbf24" delay={d + (side > 0 ? 0.2 : 0)} from={0.04} to={0.45} period={0.9} opacity={0.85} />
      )))}
      {strong("gps") && <GpsRoute />}
    </group>
  );
}

/** Les lunettes suivent légèrement le pointeur. */
function PointerTilt({ enabled, children }) {
  const group = useRef();
  useFrame(({ pointer }) => {
    if (!enabled) return;
    group.current.rotation.y += (pointer.x * 0.35 - group.current.rotation.y) * 0.05;
    group.current.rotation.x += (-pointer.y * 0.15 - group.current.rotation.x) * 0.05;
  });
  return <group ref={group}>{children}</group>;
}

function Halo({ color, animate }) {
  const ring = useRef();
  useFrame(({ clock }) => {
    if (!animate) return;
    ring.current.scale.setScalar(1 + Math.sin(clock.getElapsedTime() * 1.6) * 0.03);
  });
  return (
    <group position={[0, -0.8, -0.4]} rotation={[-Math.PI / 2, 0, 0]}>
      <mesh ref={ring}>
        <ringGeometry args={[1.7, 1.74, 128]} />
        <meshBasicMaterial color={color} transparent opacity={0.6} toneMapped={false} />
      </mesh>
      <mesh>
        <ringGeometry args={[1.25, 1.265, 128]} />
        <meshBasicMaterial color="#34d399" transparent opacity={0.3} />
      </mesh>
    </group>
  );
}

/** Recule la caméra sur les écrans étroits pour garder les lunettes entières. */
function FitCamera({ controls, fit }) {
  const { camera, size } = useThree();
  useEffect(() => {
    const aspect = size.width / Math.max(1, size.height);
    fit.current = Math.max(1, Math.pow(1.35 / aspect, 0.85));
    camera.position.setLength(Math.min(5.2 * fit.current, 9));
    controls.current?.update();
  }, [camera, size.width, size.height, controls, fit]);
  return null;
}

function CameraRig({ selected, controls, fit }) {
  const { camera, size } = useThree();
  const target = useRef(null);
  useEffect(() => {
    const part = GLASSES_PARTS.find((item) => item.id === selected);
    // Les points de vue sont mis à l'échelle du cadrage (écrans étroits = caméra plus éloignée).
    target.current = part ? new THREE.Vector3(...part.view).multiplyScalar(Math.min(fit.current, 2)) : null;
  }, [selected, fit, size.width, size.height]);
  useFrame((_, delta) => {
    if (!target.current) return;
    camera.position.lerp(target.current, 1 - Math.pow(0.002, delta));
    controls.current?.update();
    if (camera.position.distanceTo(target.current) < 0.02) target.current = null;
  });
  return null;
}

function Hotspot({ part, active, onSelect, register }) {
  const Icon = part.icon;
  return (
    <button
      ref={register}
      type="button"
      className={`va-hotspot ${active ? "active" : ""}`}
      style={{ "--c": part.color }}
      aria-pressed={active}
      aria-label={`${part.title} : ${part.summary}`}
      onClick={() => onSelect(active ? null : part.id)}
    >
      <span className="va-hotspot-dot"><Icon size={13} aria-hidden="true" /></span>
      <span className="va-hotspot-label">{part.label}</span>
    </button>
  );
}

const ANCHOR_POINTS = GLASSES_PARTS.map((part) => part.position);

export default function GlassesStage({
  selected = null, onSelect, hotspots = true, zoom = true, tone = "brand", reducedMotion = false, visible = true,
  pointer = true, effects = true, autoRotate = true,
}) {
  const controls = useRef();
  const fit = useRef(1);
  const hotspotElements = useRef([]);
  const statusColor = TONE_COLORS[tone] ?? TONE_COLORS.brand;
  const animate = !reducedMotion;
  return (
    <>
      <Canvas
        className="va-stage-canvas"
        dpr={[1, 1.75]}
        camera={{ position: [2.2, 1.0, 4.4], fov: 34 }}
        frameloop={visible ? (animate ? "always" : "demand") : "never"}
        gl={{ antialias: true, alpha: true, powerPreference: "high-performance" }}
        onPointerMissed={() => onSelect?.(null)}
        aria-hidden={!hotspots}
      >
        <ambientLight intensity={0.45} />
        <directionalLight position={[3, 5, 4]} intensity={1.6} color="#f2fffa" />
        <pointLight position={[-4, 1, 2]} intensity={16} color="#10b981" />
        <pointLight position={[4, -1, -2]} intensity={14} color="#22d3ee" />
        <pointLight position={[0, 3, -4]} intensity={8} color="#5eead4" />
        <Environment resolution={256} frames={1}>
          <Lightformer form="rect" intensity={3} color="#ffffff" position={[0, 4, 2]} scale={[8, 1.4, 1]} />
          <Lightformer form="rect" intensity={1.8} color="#6ee7b7" position={[-5, 0.5, 1]} rotation-y={Math.PI / 2} scale={[5, 1, 1]} />
          <Lightformer form="rect" intensity={1.6} color="#67e8f9" position={[5, 0.5, 1]} rotation-y={-Math.PI / 2} scale={[5, 1, 1]} />
          <Lightformer form="ring" intensity={1.2} color="#2dd4bf" position={[0, 1, -4]} scale={2.4} />
        </Environment>

        <PointerTilt enabled={pointer && animate}>
          <Float enabled={animate} speed={1.2} rotationIntensity={0.1} floatIntensity={0.35}>
            <GlassesModel selected={selected} statusColor={statusColor} animate={animate} />
            {effects && animate && <Effects selected={selected} />}
            {hotspots && (
              <group position={MODEL_OFFSET}>
                <Anchors points={ANCHOR_POINTS} targets={hotspotElements} />
              </group>
            )}
          </Float>
        </PointerTilt>
        <Halo color={statusColor} animate={animate} />
        <ContactShadows position={[0, -0.82, 0]} opacity={0.45} scale={7} blur={2.6} far={1.6} resolution={256} color="#062a26" frames={animate ? Infinity : 1} />
        {animate && <Sparkles count={30} scale={[6, 3, 5]} size={1.6} speed={0.25} opacity={0.55} color="#a7f3d0" />}

        <OrbitControls
          ref={controls}
          enablePan={false}
          enableZoom={zoom}
          minDistance={3.2}
          maxDistance={9.5}
          minPolarAngle={Math.PI * 0.2}
          maxPolarAngle={Math.PI * 0.6}
          autoRotate={autoRotate && animate && !selected}
          autoRotateSpeed={0.6}
          enableDamping
        />
        <FitCamera controls={controls} fit={fit} />
        <CameraRig selected={selected} controls={controls} fit={fit} />
      </Canvas>
      {hotspots && (
        <div className="va-hotspot-layer">
          {GLASSES_PARTS.map((part, index) => (
            <Hotspot
              key={part.id}
              part={part}
              active={selected === part.id}
              onSelect={onSelect ?? (() => {})}
              register={(node) => { hotspotElements.current[index] = node; }}
            />
          ))}
        </div>
      )}
    </>
  );
}
