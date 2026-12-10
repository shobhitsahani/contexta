"use client";

import * as React from "react";
import * as THREE from "three";
import { type Theme } from "@/lib/theme";

interface ThreeBackdropProps {
  theme: Theme;
  scrollProgressRef: React.MutableRefObject<number>;
  pointerRef: React.MutableRefObject<{ x: number; y: number }>;
  webActiveRef: React.MutableRefObject<boolean>;
  reducedMotion: boolean;
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

/**
 * Fixed full-viewport WebGL background: 5 architectural wireframe document
 * planes and 1 outer cyan web-search ring driven smoothly by scroll and
 * pointer parallax. Disposes every GPU resource on unmount.
 */
export function ThreeBackdrop({
  theme,
  scrollProgressRef,
  pointerRef,
  webActiveRef,
  reducedMotion,
}: ThreeBackdropProps) {
  const canvasRef = React.useRef<HTMLCanvasElement | null>(null);
  const centerMatRef = React.useRef<THREE.LineBasicMaterial | null>(null);
  const outerMatsRef = React.useRef<THREE.LineBasicMaterial[]>([]);
  const ringMatRef = React.useRef<THREE.MeshBasicMaterial | null>(null);
  const themeRef = React.useRef(theme);
  themeRef.current = theme;

  // Sync palette changes without tearing down the WebGL context.
  React.useEffect(() => {
    const isLight = theme === "light";
    if (centerMatRef.current) {
      centerMatRef.current.color.setHex(isLight ? 0x7c3aed : 0xa855f7);
    }
    for (const mat of outerMatsRef.current) {
      mat.color.setHex(isLight ? 0xc4b8e6 : 0x3b3352);
    }
    if (ringMatRef.current) {
      ringMatRef.current.color.setHex(isLight ? 0x0284c7 : 0x38bdf8);
    }
  }, [theme]);

  React.useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
    } catch {
      return;
    }

    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(window.innerWidth, window.innerHeight);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(
      42,
      window.innerWidth / window.innerHeight,
      0.1,
      100,
    );
    camera.position.set(0, 0, 11);

    const planesGroup = new THREE.Group();
    scene.add(planesGroup);

    const planeGeo = new THREE.PlaneGeometry(3.4, 4.4);
    const edgesGeo = new THREE.EdgesGeometry(planeGeo);
    const lineMaterials: THREE.LineBasicMaterial[] = [];
    const planeMeshes: THREE.LineSegments[] = [];
    const outerMats: THREE.LineBasicMaterial[] = [];

    const isLightInit = themeRef.current === "light";
    for (let i = 0; i < 5; i += 1) {
      const isCenter = i === 2;
      const lineMat = new THREE.LineBasicMaterial({
        color: isCenter
          ? isLightInit
            ? 0x7c3aed
            : 0xa855f7
          : isLightInit
            ? 0xc4b8e6
            : 0x3b3352,
        transparent: true,
        opacity: isCenter ? 0.55 : 0.24,
      });
      lineMaterials.push(lineMat);
      if (isCenter) {
        centerMatRef.current = lineMat;
      } else {
        outerMats.push(lineMat);
      }

      const wire = new THREE.LineSegments(edgesGeo, lineMat);
      wire.position.z = (i - 2) * 0.6;
      planesGroup.add(wire);
      planeMeshes.push(wire);
    }
    outerMatsRef.current = outerMats;

    const ringGeo = new THREE.RingGeometry(4.5, 4.525, 96);
    const ringMat = new THREE.MeshBasicMaterial({
      color: isLightInit ? 0x0284c7 : 0x38bdf8,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.08,
    });
    ringMatRef.current = ringMat;
    const webRing = new THREE.Mesh(ringGeo, ringMat);
    webRing.rotation.x = Math.PI * 0.38;
    planesGroup.add(webRing);

    const handleResize = () => {
      camera.aspect = window.innerWidth / window.innerHeight;
      camera.updateProjectionMatrix();
      renderer.setSize(window.innerWidth, window.innerHeight);
    };
    window.addEventListener("resize", handleResize);

    if (reducedMotion) {
      renderer.render(scene, camera);
      return () => {
        window.removeEventListener("resize", handleResize);
        planeGeo.dispose();
        edgesGeo.dispose();
        ringGeo.dispose();
        ringMat.dispose();
        for (const mat of lineMaterials) mat.dispose();
        renderer.dispose();
        centerMatRef.current = null;
        outerMatsRef.current = [];
        ringMatRef.current = null;
      };
    }

    let rafId = 0;
    const renderFrame = () => {
      rafId = requestAnimationFrame(renderFrame);
      const p = scrollProgressRef.current;
      const pointer = pointerRef.current;

      planesGroup.rotation.y = lerp(
        planesGroup.rotation.y,
        p * Math.PI * 1.15 + pointer.x * 0.25,
        0.08,
      );
      planesGroup.rotation.x = lerp(
        planesGroup.rotation.x,
        Math.sin(p * Math.PI) * 0.25 + pointer.y * 0.15,
        0.08,
      );
      camera.position.z = lerp(11, 8.2, Math.sin(p * Math.PI));

      const fanSpread = Math.sin(p * Math.PI) * 1.35;
      planeMeshes.forEach((mesh, idx) => {
        const offset = idx - 2;
        mesh.position.x = lerp(mesh.position.x, offset * fanSpread * 0.65, 0.1);
        mesh.position.z = lerp(mesh.position.z, offset * (0.55 + fanSpread * 0.35), 0.1);
        mesh.rotation.y = lerp(mesh.rotation.y, offset * fanSpread * 0.12, 0.1);
      });

      ringMat.opacity = lerp(ringMat.opacity, webActiveRef.current ? 0.55 : 0.08, 0.08);
      renderer.render(scene, camera);
    };

    rafId = requestAnimationFrame(renderFrame);

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener("resize", handleResize);
      planeGeo.dispose();
      edgesGeo.dispose();
      ringGeo.dispose();
      ringMat.dispose();
      for (const mat of lineMaterials) mat.dispose();
      renderer.dispose();
      centerMatRef.current = null;
      outerMatsRef.current = [];
      ringMatRef.current = null;
    };
  }, [pointerRef, reducedMotion, scrollProgressRef, webActiveRef]);

  return <canvas ref={canvasRef} className="lp-canvas" aria-hidden="true" />;
}
