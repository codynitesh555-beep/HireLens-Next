"""Lazy, local-only semantic similarity. No candidate data leaves this AI service."""
from __future__ import annotations

import os
from threading import Lock
from typing import Any

MODEL_NAME = os.getenv("EMBEDDING_MODEL", "sentence-transformers/all-MiniLM-L6-v2")
_model: Any = None
_model_error: str | None = None
_model_lock = Lock()


def model_state() -> str:
    if _model is not None:
        return "loaded"
    if _model_error:
        return "unavailable"
    try:
        from sentence_transformers import SentenceTransformer  # noqa: F401
    except ImportError:
        return "dependency_missing"
    return "not_loaded"


def semantic_similarity(job_text: str, evidence_text: str) -> dict[str, Any]:
    global _model, _model_error
    if not job_text.strip() or not evidence_text.strip():
        return {"available": False, "similarity": None, "model": MODEL_NAME, "reason": "Job requirements or candidate evidence are empty."}
    try:
        with _model_lock:
            if _model is None:
                from sentence_transformers import SentenceTransformer
                _model = SentenceTransformer(MODEL_NAME)
            vectors = _model.encode([job_text, evidence_text], normalize_embeddings=True, convert_to_tensor=True)
            score = float((vectors[0] * vectors[1]).sum().item())
        return {"available": True, "similarity": max(0.0, min(1.0, score)), "model": MODEL_NAME, "method": "local-cosine-similarity"}
    except Exception as exc:
        _model_error = type(exc).__name__
        return {"available": False, "similarity": None, "model": MODEL_NAME, "reason": "The local embedding model is unavailable. Install requirements-ai.txt and ensure the model can be loaded."}
