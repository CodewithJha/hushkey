import { Suspense, useEffect, useMemo, useRef, type RefObject } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import { Float, Sparkles, Torus, View } from '@react-three/drei';
import * as THREE from 'three';

/**
 * React Three Fiber 9 still constructs THREE.Clock, which Three.js r183
 * marks deprecated. Scene motion uses THREE.Timer. The Clock warning from
 * the renderer internals is filtered so the page console stays clean.
 */
const CLOCK_WARN = 'Clock: This module has been deprecated';
THREE.setConsoleFunction((type, message, ...params) => {
  if (typeof message === 'string' && message.includes(CLOCK_WARN)) return;
  const fn = type === 'warn' ? console.warn : type === 'error' ? console.error : console.log;
  fn(message, ...params);
});

function useSceneTimer() {
  const timer = useMemo(() => {
    const t = new THREE.Timer();
    if (typeof document !== 'undefined') t.connect(document);
    return t;
  }, []);
  useEffect(() => () => timer.dispose(), [timer]);
  return timer;
}

/**
 * Shared WebGL context (Aayamika single-canvas pattern): one fixed <Canvas>
 * hosts three <View> portals placed in the hero, "How it works" and privacy
 * sections. Geometry and materials come from Three.js built-in primitives and
 * Drei components (Torus, Float, Sparkles); nothing is loaded from a CDN.
 */

const BREATH_PERIOD = 7; // seconds, a calm resting breath cycle

function useReducedMotion() {
  return useMemo(
    () => typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches,
    [],
  );
}

/** 0..1 breath curve: inhale, brief hold, longer exhale. */
function breath(t: number) {
  const p = (t % BREATH_PERIOD) / BREATH_PERIOD;
  if (p < 0.4) return 0.5 - 0.5 * Math.cos((p / 0.4) * Math.PI);
  if (p < 0.5) return 1;
  return 0.5 + 0.5 * Math.cos(((p - 0.5) / 0.5) * Math.PI);
}

function Lights() {
  return (
    <>
      <ambientLight intensity={0.35} color="#9adcf0" />
      <directionalLight position={[4, 5, 6]} intensity={2.2} color="#e8f6fb" />
      <pointLight position={[-5, -2, 3]} intensity={18} color="#ffc857" distance={14} />
      <pointLight position={[3, -4, -2]} intensity={12} color="#2f7fa8" distance={14} />
    </>
  );
}

/** Moment 1: hero breath ring — a glass torus that swells and settles with a calm breath. */
function BreathRing({ reduced }: { reduced: boolean }) {
  const group = useRef<THREE.Group>(null);
  const mat = useRef<THREE.MeshPhysicalMaterial>(null);
  const timer = useSceneTimer();
  useFrame(({ pointer }) => {
    const g = group.current;
    if (!g) return;
    timer.update();
    const elapsed = timer.getElapsed();
    const b = reduced ? 0.6 : breath(elapsed);
    const s = 0.72 + b * 0.12;
    g.scale.setScalar(s);
    if (!reduced) {
      g.rotation.x = 0.9 + Math.sin(elapsed * 0.15) * 0.12 + pointer.y * 0.15;
      g.rotation.y = elapsed * 0.08 + pointer.x * 0.25;
    }
    if (mat.current) mat.current.emissiveIntensity = 0.15 + b * 0.45;
  });
  return (
    <group ref={group} rotation={[0.9, 0, 0.3]}>
      <Torus args={[1.55, 0.42, 64, 160]}>
        <meshPhysicalMaterial
          ref={mat}
          color="#7fcbe3"
          roughness={0.18}
          metalness={0.05}
          transmission={0.72}
          thickness={1.4}
          ior={1.35}
          clearcoat={1}
          attenuationColor="#1d5f86"
          attenuationDistance={2.2}
          emissive="#2a7fa3"
          emissiveIntensity={0.3}
        />
      </Torus>
      <Torus args={[2.25, 0.012, 12, 200]} rotation={[0.2, 0.1, 0]}>
        <meshBasicMaterial color="#ffc857" transparent opacity={0.55} />
      </Torus>
    </group>
  );
}

/** Moment 2: three small rings = signal, confidence gate, switch action, turning as the page scrolls. */
function PipelineStages({ reduced, scroll }: { reduced: boolean; scroll: RefObject<number> }) {
  const group = useRef<THREE.Group>(null);
  const colors = ['#9adcf0', '#ffc857', '#8fd1a8'];
  const timer = useSceneTimer();
  useFrame(() => {
    const g = group.current;
    if (!g) return;
    timer.update();
    const elapsed = timer.getElapsed();
    const p = scroll.current ?? 0;
    g.rotation.y = reduced ? -0.4 : -0.6 + p * 1.4;
    g.rotation.x = 0.35;
    g.children.forEach((child, i) => {
      const local = THREE.MathUtils.clamp(p * 3 - i, 0, 1);
      const pulse = reduced ? 0 : Math.sin(elapsed * 1.2 - i * 0.9) * 0.04;
      child.scale.setScalar(0.8 + local * 0.25 + pulse);
      child.rotation.z = reduced ? 0 : elapsed * (0.2 + i * 0.1);
    });
  });
  return (
    <group ref={group}>
      {colors.map((c, i) => (
        <Torus key={c} args={[0.75, 0.2, 40, 120]} position={[(i - 1) * 2.1, (i - 1) * 0.35, 0]}>
          <meshPhysicalMaterial color={c} roughness={0.3} metalness={0.2} clearcoat={0.8} emissive={c} emissiveIntensity={0.12} />
        </Torus>
      ))}
    </group>
  );
}

/** Moment 3: privacy close-up — a calm nested pair of rings, slowly turning, nothing leaves the centre. */
function PrivacyRings({ reduced }: { reduced: boolean }) {
  const group = useRef<THREE.Group>(null);
  const timer = useSceneTimer();
  useFrame(() => {
    const g = group.current;
    if (!g || reduced) return;
    timer.update();
    const elapsed = timer.getElapsed();
    g.rotation.y = elapsed * 0.12;
    g.rotation.z = Math.sin(elapsed * 0.2) * 0.2;
    const b = breath(elapsed);
    g.scale.setScalar(0.96 + b * 0.06);
  });
  return (
    <group ref={group}>
      <Torus args={[1.5, 0.08, 32, 160]}>
        <meshStandardMaterial color="#9adcf0" metalness={0.6} roughness={0.25} />
      </Torus>
      <Torus args={[1.05, 0.3, 48, 140]} rotation={[Math.PI / 2.4, 0.4, 0]}>
        <meshPhysicalMaterial color="#dce8ee" roughness={0.12} transmission={0.6} thickness={1} ior={1.4} />
      </Torus>
      <mesh>
        <icosahedronGeometry args={[0.42, 3]} />
        <meshStandardMaterial color="#ffc857" emissive="#ffc857" emissiveIntensity={0.5} roughness={0.4} />
      </mesh>
    </group>
  );
}

export interface ScenesProps {
  hero: RefObject<HTMLElement | null>;
  pipeline: RefObject<HTMLElement | null>;
  privacy: RefObject<HTMLElement | null>;
  pipelineScroll: RefObject<number>;
}

export function Scenes({ hero, pipeline, privacy, pipelineScroll }: ScenesProps) {
  const reduced = useReducedMotion();
  return (
    <Canvas
      className="!fixed inset-0 z-0"
      style={{ position: 'fixed', inset: 0, zIndex: 0, pointerEvents: 'none' }}
      dpr={[1, 1.75]}
      camera={{ position: [0, 0, 7.2], fov: 38 }}
      gl={{ antialias: true, alpha: true, powerPreference: 'high-performance' }}
      frameloop={reduced ? 'demand' : 'always'}
      eventSource={typeof document !== 'undefined' ? document.body : undefined}
      eventPrefix="client"
    >
      <Suspense fallback={null}>
        <View track={hero as RefObject<HTMLElement>}>
          <Lights />
          <Float speed={reduced ? 0 : 1.1} rotationIntensity={0.15} floatIntensity={0.5}>
            <BreathRing reduced={reduced} />
          </Float>
          <Sparkles count={70} scale={[8, 5, 3]} size={2.2} speed={reduced ? 0 : 0.25} color="#cfeef8" opacity={0.6} />
        </View>
        <View track={pipeline as RefObject<HTMLElement>}>
          <Lights />
          <PipelineStages reduced={reduced} scroll={pipelineScroll} />
          <Sparkles count={30} scale={[8, 3, 2]} size={1.6} speed={reduced ? 0 : 0.2} color="#ffc857" opacity={0.4} />
        </View>
        <View track={privacy as RefObject<HTMLElement>}>
          <Lights />
          <PrivacyRings reduced={reduced} />
          <Sparkles count={40} scale={[6, 6, 2]} size={1.8} speed={reduced ? 0 : 0.15} color="#8fd1a8" opacity={0.45} />
        </View>
      </Suspense>
      <View.Port />
    </Canvas>
  );
}
