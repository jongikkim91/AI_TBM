from types import SimpleNamespace
import sys
from pathlib import Path

from fastapi.testclient import TestClient
from PIL import Image

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import ai_backend


def test_normalize_helmet_labels_to_canonical_names():
    assert ai_backend.normalize_helmet_label("No-Hardhat") == "no_helmet"
    assert ai_backend.normalize_helmet_label("no helmet") == "no_helmet"
    assert ai_backend.normalize_helmet_label("Hard Hat") == "helmet"


class FakeModel:
    def __init__(self, labels):
        self.labels = labels

    def predict(self, source, verbose=False):
        boxes = [
            SimpleNamespace(cls=[index], conf=[confidence])
            for index, confidence in self.labels
        ]
        return [SimpleNamespace(names={0: "helmet", 1: "no_helmet"}, boxes=boxes)]


def make_image_bytes():
    image = Image.new("RGB", (8, 8), (80, 80, 80))
    from io import BytesIO

    buffer = BytesIO()
    image.save(buffer, format="JPEG")
    return buffer.getvalue()


def test_health_exposes_explicit_model_states(monkeypatch):
    monkeypatch.setattr(ai_backend, "optional_models", {"helmet": FakeModel([])})
    monkeypatch.setattr(ai_backend, "model_load_errors", {})
    client = TestClient(ai_backend.app)

    response = client.get("/")

    assert response.status_code == 200
    assert response.json()["models"]["helmet"] == "ready"


def test_analyze_returns_helmet_summary_and_review_flag(monkeypatch):
    monkeypatch.setattr(ai_backend, "model", FakeModel([]))
    monkeypatch.setattr(ai_backend, "optional_models", {"helmet": FakeModel([(0, 0.91), (1, 0.42)])})
    monkeypatch.setattr(ai_backend, "model_load_errors", {})
    client = TestClient(ai_backend.app)

    response = client.post(
        "/analyze",
        files={"file": ("sample.jpg", make_image_bytes(), "image/jpeg")},
    )

    assert response.status_code == 200
    payload = response.json()
    assert payload["modelStatus"]["helmet"] == "ready"
    assert payload["helmetSummary"] == {
        "helmetCount": 1,
        "noHelmetCount": 1,
        "reviewRequired": True,
    }


def test_analyze_marks_missing_helmet_model_for_review(monkeypatch):
    monkeypatch.setattr(ai_backend, "model", FakeModel([]))
    monkeypatch.setattr(ai_backend, "optional_models", {})
    monkeypatch.setattr(ai_backend, "model_load_errors", {})
    client = TestClient(ai_backend.app)

    response = client.post(
        "/analyze",
        files={"file": ("sample.jpg", make_image_bytes(), "image/jpeg")},
    )

    assert response.status_code == 200
    payload = response.json()
    assert payload["modelStatus"]["helmet"] == "not_loaded"
    assert payload["helmetSummary"]["reviewRequired"] is True


def test_analyze_marks_empty_detection_result_for_review(monkeypatch):
    monkeypatch.setattr(ai_backend, "model", FakeModel([]))
    monkeypatch.setattr(ai_backend, "optional_models", {"helmet": FakeModel([])})
    monkeypatch.setattr(ai_backend, "model_load_errors", {})
    client = TestClient(ai_backend.app)

    response = client.post(
        "/analyze",
        files={"file": ("sample.jpg", make_image_bytes(), "image/jpeg")},
    )

    assert response.status_code == 200
    assert response.json()["helmetSummary"] == {
        "helmetCount": 0,
        "noHelmetCount": 0,
        "reviewRequired": True,
    }
