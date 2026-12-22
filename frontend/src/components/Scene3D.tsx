import { Environment, Float, MeshDistortMaterial, MeshWobbleMaterial, RoundedBox, Sphere, Torus, TorusKnot } from "@react-three/drei";
import { Canvas, useFrame } from "@react-three/fiber";
import { Suspense, useRef } from "react";
import type { Group } from "three";

/** One floating "dish": a low-poly shape with a warm food-inspired material, gently rotating on its own axis
 * inside a drei <Float> so the whole group bobs. No textures/images are loaded — pure procedural geometry,
 * so this has nothing to fetch and nothing to break. */
function Plate({ position, color, shape, scale = 1, speed = 1 }: { position: [number, number, number]; color: string; shape: "knot" | "torus" | "sphere" | "box"; scale?: number; speed?: number }) {
  const ref = useRef<Group>(null);
  useFrame((_, dt) => { if (ref.current) ref.current.rotation.y += dt * 0.25 * speed; });
  return (
    <Float speed={1.4 * speed} rotationIntensity={0.6} floatIntensity={1.2} position={position}>
      <group ref={ref} scale={scale}>
        {shape === "knot" && <TorusKnot args={[0.62, 0.2, 128, 24]}><MeshDistortMaterial color={color} distort={0.25} speed={1.4} roughness={0.25} metalness={0.15} /></TorusKnot>}
        {shape === "torus" && <Torus args={[0.7, 0.26, 32, 64]}><MeshWobbleMaterial color={color} factor={0.3} speed={1.2} roughness={0.3} metalness={0.1} /></Torus>}
        {shape === "sphere" && <Sphere args={[0.6, 48, 48]}><MeshDistortMaterial color={color} distort={0.35} speed={1.6} roughness={0.2} metalness={0.2} /></Sphere>}
        {shape === "box" && <RoundedBox args={[0.9, 0.9, 0.9]} radius={0.18} smoothness={6}><MeshWobbleMaterial color={color} factor={0.2} speed={1} roughness={0.35} metalness={0.1} /></RoundedBox>}
      </group>
    </Float>
  );
}

const PLATES: Array<Parameters<typeof Plate>[0]> = [
  { position: [-2.4, 0.6, 0], color: "#FF9100", shape: "knot", scale: 1.05, speed: 1 },
  { position: [2.3, -0.5, -1], color: "#EF3F36", shape: "torus", scale: 0.95, speed: 1.3 },
  { position: [0.3, 1.3, -1.6], color: "#FFB800", shape: "sphere", scale: 0.8, speed: 0.8 },
  { position: [-1.1, -1.4, -0.8], color: "#FFDD66", shape: "box", scale: 0.68, speed: 1.1 },
  { position: [2.6, 1.5, -2.2], color: "#FFCA28", shape: "sphere", scale: 0.55, speed: 1.5 },
];

/** Hero 3D scene: floating food-inspired shapes with soft studio lighting. Fully decorative (aria-hidden) —
 * the page around it carries all real content, so this never affects accessibility or SEO. */
export function Hero3D({ className = "" }: { className?: string }) {
  return (
    <div className={className} aria-hidden>
      <Canvas camera={{ position: [0, 0, 6.2], fov: 42 }} dpr={[1, 1.6]} gl={{ antialias: true, alpha: true }}>
        <Suspense fallback={null}>
          <ambientLight intensity={0.6} />
          <directionalLight position={[4, 6, 5]} intensity={1.4} color="#FFE8CC" />
          <pointLight position={[-4, -2, -3]} intensity={0.6} color="#FF9100" />
          {PLATES.map((p, i) => <Plate key={i} {...p} />)}
          <Environment preset="city" />
        </Suspense>
      </Canvas>
    </div>
  );
}

/** Lightweight ambient scene for secondary surfaces (auth pages): fewer shapes, slower motion. */
export function Ambient3D({ className = "" }: { className?: string }) {
  return (
    <div className={className} aria-hidden>
      <Canvas camera={{ position: [0, 0, 7], fov: 38 }} dpr={[1, 1.4]} gl={{ antialias: true, alpha: true }}>
        <Suspense fallback={null}>
          <ambientLight intensity={0.7} />
          <directionalLight position={[3, 5, 4]} intensity={1.1} color="#FFE8CC" />
          <Plate position={[1.6, 0.8, -1]} color="#FF9100" shape="knot" scale={0.9} speed={0.7} />
          <Plate position={[-1.8, -0.9, -1.4]} color="#FFB800" shape="torus" scale={0.7} speed={0.9} />
        </Suspense>
      </Canvas>
    </div>
  );
}
