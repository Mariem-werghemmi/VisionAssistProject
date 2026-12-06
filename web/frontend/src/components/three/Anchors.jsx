import { useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";

const v = new THREE.Vector3();

/**
 * Points d'ancrage 3D dont la position écran est recopiée, à chaque image, sur des éléments
 * DOM ordinaires (`targets`). Évite les racines React séparées créées par drei <Html>.
 */
export default function Anchors({ points, targets }) {
  const anchors = useRef([]);
  const { camera, size } = useThree();
  useFrame(() => {
    points.forEach((_, index) => {
      const anchor = anchors.current[index];
      const element = targets.current[index];
      if (!anchor || !element) return;
      anchor.getWorldPosition(v).project(camera);
      const hidden = v.z > 1;
      const x = ((v.x + 1) / 2) * size.width;
      const y = ((1 - v.y) / 2) * size.height;
      element.style.transform = `translate(${x}px, ${y}px) translate(-50%, -50%)`;
      element.style.visibility = hidden ? "hidden" : "visible";
    });
  });
  return points.map((point, index) => (
    <group key={index} position={point} ref={(node) => { anchors.current[index] = node; }} />
  ));
}
