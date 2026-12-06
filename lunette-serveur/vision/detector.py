"""
VisionAssist - Module 1 : détecteur YOLO léger (onnxruntime, SANS PyTorch).

- Fonctionne sur PC (Windows/Linux/Mac), sur le serveur cloud et sur Raspberry Pi 3 (OS 64 bits).
- Compatible avec les deux formats de sortie ONNX d'Ultralytics :
    * classique (YOLOv8, YOLO11, YOLO26) -> (1, 4+nc, N) : on applique la NMS nous-mêmes
    * "end-to-end"                       -> (1, 300, 6)  : déjà filtrée, sans NMS
- Pour chaque objet : classe, label français, score, boîte, centre,
  position (gauche / centre / droite) et indicateur "proche".
"""
from __future__ import annotations

import ast
import time
from dataclasses import dataclass, asdict

import cv2
import numpy as np
import onnxruntime as ort

from .labels_fr import traduire, est_critique


@dataclass
class Detection:
    classe: str            # nom anglais renvoyé par le modèle (ex : "person")
    label_fr: str          # nom français (ex : "personne")
    score: float           # confiance 0..1
    box: tuple             # (x1, y1, x2, y2) en pixels dans l'image d'origine
    centre: tuple          # (cx, cy) en pixels
    position: str          # "gauche" | "centre" | "droite"
    ratio_hauteur: float   # hauteur de la boîte / hauteur de l'image (0..1)
    proche: bool           # True si l'objet semble proche (grande boîte)
    critique: bool         # True si c'est un obstacle dangereux

    def to_dict(self) -> dict:
        d = asdict(self)
        d["score"] = round(self.score, 3)
        d["ratio_hauteur"] = round(self.ratio_hauteur, 3)
        d["box"] = [int(v) for v in self.box]
        d["centre"] = [int(v) for v in self.centre]
        return d


class YoloDetector:
    def __init__(
        self,
        model_path: str,
        conf: float = 0.40,
        iou: float = 0.45,
        threads: int = 4,
        seuil_proche: float = 0.45,
        limite_gauche: float = 1 / 3,
        limite_droite: float = 2 / 3,
        classes_autorisees: list[str] | None = None,
    ):
        options = ort.SessionOptions()
        options.intra_op_num_threads = threads
        options.graph_optimization_level = ort.GraphOptimizationLevel.ORT_ENABLE_ALL
        self.session = ort.InferenceSession(
            str(model_path), options, providers=["CPUExecutionProvider"]
        )
        entree = self.session.get_inputs()[0]
        self.input_name = entree.name
        h, w = entree.shape[2], entree.shape[3]
        self.imgsz = (int(h) if isinstance(h, int) else 320, int(w) if isinstance(w, int) else 320)

        # Les noms des classes sont stockés par Ultralytics dans les métadonnées ONNX
        meta = self.session.get_modelmeta().custom_metadata_map
        if "names" in meta:
            self.names = {int(k): v for k, v in ast.literal_eval(meta["names"]).items()}
        else:
            self.names = {}

        self.conf = conf
        self.iou = iou
        self.seuil_proche = seuil_proche
        self.limite_gauche = limite_gauche
        self.limite_droite = limite_droite
        self.classes_autorisees = set(classes_autorisees) if classes_autorisees else None

    # ------------------------------------------------------------------ prétraitement
    def _letterbox(self, img: np.ndarray):
        """Redimensionne en gardant les proportions + bandes grises (comme Ultralytics)."""
        h, w = img.shape[:2]
        th, tw = self.imgsz
        r = min(th / h, tw / w)
        nw, nh = int(round(w * r)), int(round(h * r))
        resized = cv2.resize(img, (nw, nh), interpolation=cv2.INTER_LINEAR)
        pad_w, pad_h = (tw - nw) / 2, (th - nh) / 2
        top, bottom = int(round(pad_h - 0.1)), int(round(pad_h + 0.1))
        left, right = int(round(pad_w - 0.1)), int(round(pad_w + 0.1))
        out = cv2.copyMakeBorder(resized, top, bottom, left, right,
                                 cv2.BORDER_CONSTANT, value=(114, 114, 114))
        return out, r, (left, top)

    def _preparer(self, img_bgr: np.ndarray):
        lb, r, pad = self._letterbox(img_bgr)
        blob = cv2.cvtColor(lb, cv2.COLOR_BGR2RGB).transpose(2, 0, 1)[None]
        blob = np.ascontiguousarray(blob, dtype=np.float32) / 255.0
        return blob, r, pad

    # ------------------------------------------------------------------ post-traitement
    def _decoder(self, sortie: np.ndarray):
        """Retourne boxes (xyxy, repère 320x320), scores, classes."""
        if sortie.ndim == 3 and sortie.shape[2] == 6:
            # Export end-to-end : [x1, y1, x2, y2, score, classe] déjà filtrés
            pred = sortie[0]
            garder = pred[:, 4] >= self.conf
            pred = pred[garder]
            return pred[:, :4], pred[:, 4], pred[:, 5].astype(int)

        # Format classique : (1, 4+nc, N) -> on transpose en (N, 4+nc)
        pred = sortie[0].T
        scores_classes = pred[:, 4:]
        classes = scores_classes.argmax(axis=1)
        scores = scores_classes[np.arange(len(classes)), classes]
        garder = scores >= self.conf
        pred, scores, classes = pred[garder], scores[garder], classes[garder]
        if len(pred) == 0:
            return np.zeros((0, 4)), scores, classes

        cx, cy, bw, bh = pred[:, 0], pred[:, 1], pred[:, 2], pred[:, 3]
        boxes = np.stack([cx - bw / 2, cy - bh / 2, cx + bw / 2, cy + bh / 2], axis=1)

        # NMS par classe (astuce : on décale les boîtes de chaque classe)
        decalage = classes[:, None] * 4096.0
        b = boxes + decalage
        rects = [[float(x1), float(y1), float(x2 - x1), float(y2 - y1)] for x1, y1, x2, y2 in b]
        idx = cv2.dnn.NMSBoxes(rects, scores.astype(float).tolist(), self.conf, self.iou)
        idx = np.array(idx).reshape(-1).astype(int) if len(idx) else np.array([], dtype=int)
        return boxes[idx], scores[idx], classes[idx]

    def _position(self, cx: float, largeur: int) -> str:
        x = cx / largeur
        if x < self.limite_gauche:
            return "gauche"
        if x > self.limite_droite:
            return "droite"
        return "centre"

    # ------------------------------------------------------------------ API publique
    def detecter(self, img_bgr: np.ndarray):
        """Analyse une image BGR (OpenCV). Retourne (liste de Detection, temps_inference_ms)."""
        if img_bgr is None or img_bgr.size == 0:
            raise ValueError("Image vide ou invalide")
        H, W = img_bgr.shape[:2]
        blob, r, (pad_x, pad_y) = self._preparer(img_bgr)

        t0 = time.perf_counter()
        sortie = self.session.run(None, {self.input_name: blob})[0]
        t_inf = (time.perf_counter() - t0) * 1000

        boxes, scores, classes = self._decoder(sortie)
        detections: list[Detection] = []
        for (x1, y1, x2, y2), s, c in zip(boxes, scores, classes):
            # Retour aux coordonnées de l'image d'origine
            x1 = float(np.clip((x1 - pad_x) / r, 0, W)); x2 = float(np.clip((x2 - pad_x) / r, 0, W))
            y1 = float(np.clip((y1 - pad_y) / r, 0, H)); y2 = float(np.clip((y2 - pad_y) / r, 0, H))
            nom = self.names.get(int(c), str(int(c)))
            if self.classes_autorisees and nom not in self.classes_autorisees:
                continue
            cx, cy = (x1 + x2) / 2, (y1 + y2) / 2
            ratio_h = (y2 - y1) / H
            detections.append(Detection(
                classe=nom, label_fr=traduire(nom), score=float(s),
                box=(x1, y1, x2, y2), centre=(cx, cy),
                position=self._position(cx, W), ratio_hauteur=ratio_h,
                proche=ratio_h >= self.seuil_proche, critique=est_critique(nom),
            ))
        detections.sort(key=lambda d: d.score, reverse=True)
        return detections, t_inf


def dessiner_detections(img_bgr: np.ndarray, detections: list[Detection]) -> np.ndarray:
    """Dessine les boîtes + lignes gauche/centre/droite (pour l'affichage sur PC)."""
    out = img_bgr.copy()
    H, W = out.shape[:2]
    for x in (W // 3, 2 * W // 3):
        cv2.line(out, (x, 0), (x, H), (200, 200, 200), 1)
    for d in detections:
        x1, y1, x2, y2 = map(int, d.box)
        couleur = (0, 0, 255) if (d.critique and d.proche) else (0, 200, 0)
        cv2.rectangle(out, (x1, y1), (x2, y2), couleur, 2)
        texte = f"{d.label_fr} {d.score:.0%} [{d.position}]"
        cv2.putText(out, texte, (x1, max(15, y1 - 6)), cv2.FONT_HERSHEY_SIMPLEX, 0.5, couleur, 2)
    return out
