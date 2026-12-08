"""Scores muzzle/face identification on a folder of REAL, CONSENTED photos (BL-3.14, MV-3.3).

Layout:
  <dir>/enrolled/<animal_id>/*.jpg   (first --refs photos per animal become references,
                                       the rest are queries)
  <dir>/strangers/*.jpg              (animals NOT enrolled: must be rejected)
Usage: pashumitra/bin/python scripts/eval_identification.py <dir> [--refs 2]
Needs models/dinov2-small-int8.onnx (scripts/fetch_model.sh). Prints metrics per threshold.
It says nothing about field accuracy unless the photos are real field photos.
"""

import argparse
import sys
from pathlib import Path

import numpy as np
import onnxruntime as ort
from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "backend"))
from app.evaluation.metrics import IdTrial, evaluate_identification  # noqa: E402

MODEL = ROOT / "models" / "dinov2-small-int8.onnx"
MEAN = np.array([0.485, 0.456, 0.406], dtype=np.float32)
STD = np.array([0.229, 0.224, 0.225], dtype=np.float32)


def preprocess(path: Path) -> np.ndarray:
    img = Image.open(path).convert("RGB").resize((224, 224), Image.BICUBIC)
    arr = (np.asarray(img, dtype=np.float32) / 255.0 - MEAN) / STD
    return arr.transpose(2, 0, 1)[None]


def embed(session: ort.InferenceSession, path: Path) -> np.ndarray:
    out = session.run(None, {"pixel_values": preprocess(path)})[0]
    vec = out[0, 0]  # CLS token
    return vec / (np.linalg.norm(vec) + 1e-12)


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("dir", type=Path)
    ap.add_argument("--refs", type=int, default=2)
    args = ap.parse_args()
    session = ort.InferenceSession(str(MODEL))
    exts = {".jpg", ".jpeg", ".png"}
    refs: dict[str, list[np.ndarray]] = {}
    queries: list[tuple[str | None, np.ndarray]] = []
    for animal in sorted((args.dir / "enrolled").iterdir()):
        files = sorted(p for p in animal.iterdir() if p.suffix.lower() in exts)
        for i, f in enumerate(files):
            vec = embed(session, f)
            if i < args.refs:
                refs.setdefault(animal.name, []).append(vec)
            else:
                queries.append((animal.name, vec))
    stranger_dir = args.dir / "strangers"
    if stranger_dir.exists():
        for f in sorted(p for p in stranger_dir.iterdir() if p.suffix.lower() in exts):
            queries.append((None, embed(session, f)))
    if not refs or not queries:
        sys.exit("Need enrolled animals with more photos than --refs, plus optional strangers.")

    scored = []
    for truth, vec in queries:
        best = max(((a, max(float(vec @ r) for r in rs)) for a, rs in refs.items()), key=lambda x: x[1])
        scored.append((truth, best[0], best[1]))
    print(f"{len(refs)} enrolled animals, {len(queries)} query photos")
    for th in (0.5, 0.6, 0.7, 0.8, 0.9):
        trials = [IdTrial(t, a if s >= th else None, s) for t, a, s in scored]
        r = evaluate_identification(trials)
        print(
            f"threshold {th:.1f}: top1={r.top1_accuracy:.2f} false_accept={r.false_accept_rate:.2f} "
            f"false_reject={r.false_reject_rate:.2f} stranger_rejected={r.unknown_rejection_rate:.2f}"
        )


if __name__ == "__main__":
    main()
