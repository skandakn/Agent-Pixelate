"use client";

import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";

/** Interactive studio-only character showcase; it is not captured in exported videos. */
export function NamasteModelShowcase() {
  const hostRef = useRef<HTMLDivElement>(null);
  const [loadError, setLoadError] = useState(false);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;

    const scene = new THREE.Scene();
    scene.background = null;
    scene.add(new THREE.HemisphereLight(0xffffff, 0x9a7555, 2.2));
    const key = new THREE.DirectionalLight(0xfff3d5, 3.0);
    key.position.set(3, 5, 5);
    scene.add(key);
    const camera = new THREE.PerspectiveCamera(32, 1, 0.1, 100);
    camera.position.set(0, 1.15, 5.6);
    camera.lookAt(0, -0.15, 0);
    const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.setClearColor(0x000000, 0);
    host.appendChild(renderer.domElement);

    let model: THREE.Group | null = null;
    let frame = 0;
    let dragging = false;
    let lastX = 0;
    let targetRotation = 0;
    const resize = () => {
      const width = host.clientWidth;
      const height = host.clientHeight;
      if (!width || !height) return;
      renderer.setSize(width, height, false);
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
    };
    const observer = new ResizeObserver(resize);
    observer.observe(host);
    resize();

    new GLTFLoader().load("/models/yellow-coat-girl-namaste.gltf", (gltf) => {
      model = gltf.scene;
      model.traverse((node) => {
        if (node instanceof THREE.Light || node instanceof THREE.Camera) node.removeFromParent();
      });
      const bounds = new THREE.Box3().setFromObject(model);
      const size = bounds.getSize(new THREE.Vector3());
      if (!Number.isFinite(size.y) || size.y <= 0) {
        setLoadError(true);
        return;
      }
      model.scale.setScalar(2.45 / size.y);
      const scaled = new THREE.Box3().setFromObject(model);
      const center = scaled.getCenter(new THREE.Vector3());
      model.position.set(-center.x, -1.45 - scaled.min.y, -center.z);
      scene.add(model);
    }, undefined, () => setLoadError(true));

    const animate = () => {
      frame = requestAnimationFrame(animate);
      if (model) model.rotation.y += (targetRotation - model.rotation.y) * 0.08;
      renderer.render(scene, camera);
    };
    animate();
    const pointerDown = (event: PointerEvent) => {
      dragging = true;
      lastX = event.clientX;
      host.setPointerCapture(event.pointerId);
    };
    const pointerMove = (event: PointerEvent) => {
      if (!dragging) return;
      targetRotation += (event.clientX - lastX) * 0.012;
      lastX = event.clientX;
    };
    const pointerUp = () => { dragging = false; };
    host.addEventListener("pointerdown", pointerDown);
    host.addEventListener("pointermove", pointerMove);
    host.addEventListener("pointerup", pointerUp);
    host.addEventListener("pointercancel", pointerUp);

    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      host.removeEventListener("pointerdown", pointerDown);
      host.removeEventListener("pointermove", pointerMove);
      host.removeEventListener("pointerup", pointerUp);
      host.removeEventListener("pointercancel", pointerUp);
      scene.traverse((node) => {
        if (node instanceof THREE.Mesh) {
          node.geometry.dispose();
          const materials = Array.isArray(node.material) ? node.material : [node.material];
          materials.forEach((material) => material.dispose());
        }
      });
      renderer.dispose();
      renderer.domElement.remove();
    };
  }, []);

  return (
    <section className="relative mt-5 overflow-hidden rounded-2xl border border-emerald-200/80 bg-gradient-to-b from-white/80 to-emerald-50/70 shadow-sm">
      <div className="px-4 pt-3 text-center">
        <p className="text-xs font-semibold text-neutral-800">Namaste Studio Host</p>
        <p className="mt-0.5 text-[10px] text-neutral-500">Drag to interact · Studio preview only</p>
      </div>
      <div ref={hostRef} aria-label="Interactive 3D Namaste host model" role="img" className="h-[270px] w-full cursor-grab touch-pan-y active:cursor-grabbing" />
      {loadError && <p className="absolute inset-x-3 bottom-3 rounded-lg bg-white/90 px-3 py-2 text-center text-xs text-rose-700">The 3D host could not load. Refresh to retry.</p>}
    </section>
  );
}
