import { Float, MeshDistortMaterial, Sparkles, Torus } from "@react-three/drei";
import { Canvas } from "@react-three/fiber";
import { Suspense } from "react";

/** A small spinning 3D "genie" orb used as a loading indicator in place of a flat spinner, consistent with the
 * rest of the 3D theme. Kept tiny (no Environment map) so it is cheap to mount inline wherever data is loading. */
export function GenieLamp3D({ size = 56 }: { size?: number }) {
  return (
    <div style={{ width: size, height: size }} aria-hidden>
      <Canvas camera={{ position: [0, 0, 3.4], fov: 40 }} dpr={[1, 1.5]} gl={{ antialias: true, alpha: true }}>
        <Suspense fallback={null}>
          <ambientLight intensity={0.8} />
          <directionalLight position={[2, 3, 2]} intensity={1.2} color="#FFE8CC" />
          <Float speed={3} rotationIntensity={1.4} floatIntensity={1.6}>
            <Torus args={[0.75, 0.3, 24, 48]}><MeshDistortMaterial color="#FF9100" distort={0.5} speed={3} roughness={0.2} metalness={0.3} /></Torus>
          </Float>
          <Sparkles count={14} scale={2.4} size={2.5} speed={0.6} color="#FFCA28" />
        </Suspense>
      </Canvas>
    </div>
  );
}
