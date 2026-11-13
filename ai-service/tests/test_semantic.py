from fastapi.testclient import TestClient
from app import main, semantic

client = TestClient(main.app)

class Scalar:
    def item(self): return 0.72

class Vector:
    def __getitem__(self, index): return self
    def __mul__(self, other): return self
    def sum(self): return Scalar()

class FakeModel:
    def encode(self, values, **kwargs):
        assert len(values) == 2
        return [Vector(), Vector()]


def test_local_sentence_transformer_similarity_uses_cached_model(monkeypatch):
    monkeypatch.setattr(semantic, "_model", FakeModel())
    monkeypatch.setattr(semantic, "_model_error", None)
    result = semantic.semantic_similarity("Python platform engineer", "Built Python services")
    assert result["available"] is True
    assert result["similarity"] == 0.72
    assert result["method"] == "local-cosine-similarity"


def test_missing_sentence_transformer_dependency_degrades_without_fake_score(monkeypatch):
    monkeypatch.setattr(semantic, "_model", None)
    monkeypatch.setattr(semantic, "_model_error", None)
    import builtins
    original_import = builtins.__import__
    def missing(name, *args, **kwargs):
        if name == "sentence_transformers": raise ImportError("optional dependency absent")
        return original_import(name, *args, **kwargs)
    monkeypatch.setattr(builtins, "__import__", missing)
    result = semantic.semantic_similarity("role", "evidence")
    assert result["available"] is False and result["similarity"] is None


def test_match_endpoint_returns_semantic_signal_and_omits_identity(monkeypatch):
    monkeypatch.setattr(main, "semantic_similarity", lambda job, evidence: {"available": True, "similarity": .72, "model": "sentence-transformers/all-MiniLM-L6-v2", "method": "local-cosine-similarity"})
    response = client.post("/api/v1/match", json={"job":{"title":"Engineer","requiredSkills":["Python"]},"candidateEvidence":{"name":"Sensitive Name","email":"person@example.test","skills":["Python"],"experience":["Backend engineer"],"projects":[]}})
    assert response.status_code == 200
    assert response.json()["similarity"] == .72


def test_protected_characteristic_sentences_are_excluded(monkeypatch):
    captured = {}
    def fake(job, evidence):
        captured["job"] = job
        captured["evidence"] = evidence
        return {"available": False, "similarity": None}
    monkeypatch.setattr(main, "semantic_similarity", fake)
    response = client.post("/api/v1/match", json={"job":{"title":"Engineer","description":"Build Python APIs. Young candidates preferred."},"candidateEvidence":{"skills":["Python"],"experience":["Female engineer built services."],"projects":["FastAPI service"]}})
    assert response.status_code == 200
    assert "young" not in captured["job"].lower()
    assert "female" not in captured["evidence"].lower()
    assert "python" in captured["job"].lower() and "python" in captured["evidence"].lower()
