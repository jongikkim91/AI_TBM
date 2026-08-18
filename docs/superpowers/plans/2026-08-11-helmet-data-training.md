# 안전모 데이터 자동 확장·재학습 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 공개 라이선스 데이터와 현재 라벨 데이터를 안전하게 통합하고, 검증을 통과한 안전모/미착용 YOLO 모델만 V2 분석 화면에 연결한다.

**Architecture:** 데이터 수집·정규화·검사는 별도 Python 스크립트로 분리한다. 학습은 기존 `train_safety_model.py`를 확장해 실행별 결과와 평가 게이트를 남기고, FastAPI는 승격된 모델만 로드한다. V2는 API의 모델 상태와 검토 필요 여부를 표시하며 모델이 없거나 기준 미달이면 예시/대기 상태로 표시한다.

**Tech Stack:** Python 3.13, Ultralytics YOLO, FastAPI, pytest, Node.js test runner, 기존 정적 V2 HTML.

## Global Constraints

- 클래스는 `0: helmet`, `1: no_helmet` 두 개만 사용한다.
- 낮은 신뢰도 임계값으로 검출 수를 인위적으로 늘리지 않는다.
- 공개 데이터는 라이선스와 출처가 기록된 경우에만 사용한다.
- 검증 기준 미달 모델은 `models/helmet.pt`로 승격하지 않는다.
- 기존 V1과 현재 V2 화면을 손상시키지 않는다.
- 모델 결과는 데모/보조 판단이며 현장 안전 절차를 대체하지 않는다.
- 웹 브라우저 접속만으로 데이터 다운로드나 학습이 자동 실행되지 않는다.

---

### Task 1: 공개 데이터 수집과 출처 기록

**Files:**
- Create: `tools/download_helmet_dataset.py`
- Create: `datasets/helmet/sources.json`
- Create: `tests/helmet_dataset_tools.test.py`

**Interfaces:**
- Consumes: 데이터셋 다운로드 URL, `datasets/helmet/raw/` 대상 폴더
- Produces: `sources.json`의 출처 기록과 정해진 raw 데이터 폴더

- [ ] **Step 1: Write the failing test**

```python
def test_source_record_contains_url_license_and_download_date(tmp_path):
    record = build_source_record(
        url="https://universe.roboflow.com/joseph-nelson/hard-hat-workers/dataset/8",
        license_name="Public Domain",
        version="8",
    )
    assert record["url"].startswith("https://")
    assert record["license"] == "Public Domain"
    assert record["version"] == "8"
    assert record["downloadedAt"]
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `.\.venv\Scripts\pytest.exe tests\helmet_dataset_tools.test.py::test_source_record_contains_url_license_and_download_date -q`

Expected: FAIL because `tools/download_helmet_dataset.py` does not exist yet.

- [ ] **Step 3: Implement the minimal acquisition module**

Implement `build_source_record(url: str, license_name: str, version: str) -> dict` and a CLI that:

1. Creates `datasets/helmet/raw/`.
2. Accepts a manually supplied ZIP URL or downloaded ZIP path; it must not scrape arbitrary image URLs.
3. Extracts only into `datasets/helmet/raw/<source-name>/`.
4. Writes URL, license, version, download time, and SHA-256 of the archive to `datasets/helmet/sources.json`.
5. Stops with a clear error when URL, license, or archive path is missing.

- [ ] **Step 4: Run the test to verify it passes**

Run: `.\.venv\Scripts\pytest.exe tests\helmet_dataset_tools.test.py::test_source_record_contains_url_license_and_download_date -q`

Expected: PASS.

- [ ] **Step 5: Commit**

```powershell
git add tools/download_helmet_dataset.py datasets/helmet/sources.json tests/helmet_dataset_tools.test.py
git commit -m "feat: record helmet dataset sources"
```

### Task 2: YOLO 라벨 정규화와 데이터 품질 검사

**Files:**
- Create: `tools/prepare_helmet_dataset.py`
- Modify: `datasets/helmet/data.yaml`
- Create: `tests/helmet_dataset_tools.test.py`

**Interfaces:**
- Consumes: `datasets/helmet/raw/` and existing `datasets/helmet/images/train`, `datasets/helmet/labels/train`
- Produces: `datasets/helmet/images/{train,val,test}`, `datasets/helmet/labels/{train,val,test}`, `datasets/helmet/dataset-report.json`
- Function: `validate_yolo_label(path: Path, class_count: int) -> list[str]`
- Function: `prepare_dataset(source_dir: Path, output_dir: Path, seed: int = 42) -> dict`

- [ ] **Step 1: Write failing tests**

```python
def test_validate_yolo_label_rejects_invalid_class_and_coordinates(tmp_path):
    label = tmp_path / "bad.txt"
    label.write_text("2 1.2 0.5 0.0 0.4\n", encoding="utf-8")
    errors = validate_yolo_label(label, class_count=2)
    assert "class_out_of_range" in errors
    assert "coordinate_out_of_range" in errors
    assert "box_size_invalid" in errors


def test_prepare_dataset_keeps_both_classes_and_is_reproducible(tmp_path):
    report = prepare_dataset(tmp_path / "raw", tmp_path / "prepared", seed=42)
    assert report["classes"] == {"0": "helmet", "1": "no_helmet"}
    assert report["splits"]["train"] > 0
    assert report["splits"]["val"] > 0
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `.\.venv\Scripts\pytest.exe tests\helmet_dataset_tools.test.py -q`

Expected: FAIL because validation and preparation functions are not implemented.

- [ ] **Step 3: Implement validation and preparation**

Implement the following behavior:

1. Read only YOLO text labels with five fields per box.
2. Reject class IDs other than 0/1, coordinates outside 0~1, and zero-sized boxes.
3. Copy current manually labeled files into the same normalized pool.
4. Apply explicit source mappings such as `helmet`/`hat` → `helmet` only when the source metadata confirms the meaning; never guess `person` → `no_helmet`.
5. Use SHA-256 to remove duplicate images.
6. Split deterministically with seed 42 into train 70%, val 20%, test 10%, while ensuring both classes appear in val/test when the available data permits.
7. Write counts, rejected files, class distribution, source records, and split seed to `dataset-report.json`.
8. Write `data.yaml` with the absolute project path and exactly the two class names.

- [ ] **Step 4: Run tests and inspect the report**

Run: `.\.venv\Scripts\pytest.exe tests\helmet_dataset_tools.test.py -q`

Expected: PASS; `datasets/helmet/dataset-report.json` lists accepted/rejected counts and both classes.

- [ ] **Step 5: Commit**

```powershell
git add tools/prepare_helmet_dataset.py datasets/helmet/data.yaml datasets/helmet/dataset-report.json tests/helmet_dataset_tools.test.py
git commit -m "feat: normalize and validate helmet dataset"
```

### Task 3: 학습·평가 게이트와 모델 승격

**Files:**
- Modify: `train_safety_model.py`
- Create: `tools/promote_helmet_model.py`
- Create: `tests/helmet_training_gate.test.py`

**Interfaces:**
- Consumes: prepared `data.yaml`, YOLO base model, run metrics
- Produces: `runs/helmet-training/<run-id>/`, `models/archive/`, promoted `models/helmet.pt` only on pass
- Function: `meets_promotion_gate(metrics: dict) -> tuple[bool, list[str]]`

- [ ] **Step 1: Write failing gate tests**

```python
def test_promotion_gate_rejects_missing_no_helmet_quality():
    ok, reasons = meets_promotion_gate({
        "helmet": {"precision": 0.8, "recall": 0.8},
        "no_helmet": {"precision": 0.1, "recall": 0.1},
    })
    assert not ok
    assert "no_helmet" in " ".join(reasons)


def test_promotion_gate_accepts_both_classes_at_threshold():
    ok, reasons = meets_promotion_gate({
        "helmet": {"precision": 0.6, "recall": 0.7},
        "no_helmet": {"precision": 0.6, "recall": 0.6},
    })
    assert ok
    assert reasons == []
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `.\.venv\Scripts\pytest.exe tests\helmet_training_gate.test.py -q`

Expected: FAIL because the promotion gate is not implemented.

- [ ] **Step 3: Implement the training and promotion flow**

1. Add CLI options `--run-name`, `--epochs`, `--imgsz`, and `--promote` to `train_safety_model.py`.
2. Save every run under `runs/helmet-training/<run-name>` instead of overwriting a fixed run.
3. After validation, write `metrics.json` with per-class precision, recall, mAP50, dataset report path, and training parameters.
4. Implement `meets_promotion_gate` with precision and recall >= 0.50 for both classes and explicit existence checks.
5. `promote_helmet_model.py` must archive the current model with a timestamp before copying `best.pt` to `models/helmet.pt`.
6. If the gate fails, return nonzero and leave the current model untouched.

- [ ] **Step 4: Run tests and a small training smoke test**

Run: `.\.venv\Scripts\pytest.exe tests\helmet_training_gate.test.py -q`

Then run: `.\.venv\Scripts\python.exe train_safety_model.py --data datasets/helmet/data.yaml --epochs 1 --imgsz 320 --run-name smoke-test`

Expected: tests PASS; smoke run writes a new run directory without replacing `models/helmet.pt` unless `--promote` is supplied and the gate passes.

- [ ] **Step 5: Commit**

```powershell
git add train_safety_model.py tools/promote_helmet_model.py tests/helmet_training_gate.test.py
git commit -m "feat: gate helmet model promotion by metrics"
```

### Task 4: API 상태와 안전모 요약 개선

**Files:**
- Modify: `ai_backend.py`
- Create: `tests/helmet-api.test.py`

**Interfaces:**
- Consumes: `models/helmet.pt` and promotion metadata
- Produces: `/health` and `/analyze` fields `helmetSummary`, `modelStatus.helmet`, and `reviewRequired`

- [ ] **Step 1: Write failing API tests**

```python
def test_health_reports_helmet_ready_when_promoted_model_exists():
    response = client.get("/")
    assert response.json()["models"]["helmet"] in {"ready", "not_loaded", "failed"}


def test_analyze_includes_helmet_summary(monkeypatch):
    response = client.post("/analyze", files={"file": ("sample.jpg", b"fake-image", "image/jpeg")})
    body = response.json()
    assert "helmetSummary" in body
    assert {"helmetCount", "noHelmetCount", "reviewRequired"} <= body["helmetSummary"].keys()
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `.\.venv\Scripts\pytest.exe tests\helmet-api.test.py -q`

Expected: FAIL because `helmetSummary` is not part of the current API response.

- [ ] **Step 3: Implement the response contract**

1. Load only `models/helmet.pt` as the promoted helmet model.
2. Add model states `ready`, `not_loaded`, `failed`, and `demo`.
3. Count only detections at the configured normal confidence threshold.
4. Return `helmetSummary.helmetCount`, `noHelmetCount`, and `reviewRequired`.
5. Preserve the existing `optionalDetections.helmet` list for V2 compatibility.
6. Return a clear error response for unreadable uploads instead of an empty notification payload.

- [ ] **Step 4: Run API tests and local server checks**

Run: `.\.venv\Scripts\pytest.exe tests\helmet-api.test.py -q`

Then start the server on port 8001 and verify:

```powershell
Invoke-RestMethod http://127.0.0.1:8001/
```

Expected: JSON includes the helmet state; `/analyze` includes a non-empty `helmetSummary` object even when the model is unavailable.

- [ ] **Step 5: Commit**

```powershell
git add ai_backend.py tests/helmet-api.test.py
git commit -m "feat: expose helmet model state and summary"
```

### Task 5: V2 화면 연결과 전체 검증

**Files:**
- Modify: `v2/index.html`
- Modify: `tests/version2-ai-fusion.test.mjs`
- Create: `tests/helmet-e2e.test.mjs`

**Interfaces:**
- Consumes: `/analyze` response from Task 4
- Produces: visible model state, counts, review warning, and selected-image scan result

- [ ] **Step 1: Write failing UI assertions**

```javascript
test('renders helmet summary and review warning from the API', async () => {
  const html = await readFile('v2/index.html', 'utf8');
  assert.match(html, /helmetSummary/);
  assert.match(html, /reviewRequired/);
  assert.match(html, /안전모 AI 분석/);
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `node --test tests/helmet-e2e.test.mjs`

Expected: FAIL until the new response fields and safe-state copy are wired into the page.

- [ ] **Step 3: Implement the V2 rendering changes**

1. Keep the existing selected-image preview behavior.
2. Render `helmetCount` and `noHelmetCount` from `helmetSummary`, not from guessed UI values.
3. When `modelStatus.helmet !== 'ready'`, show `AI 모델 검증 대기` or `예시 결과` and do not label the result as a confirmed safety judgment.
4. When `reviewRequired` is true, show `사람 확인 필요` in the same card.
5. Ensure a failed request produces a visible text notification with the error reason.
6. Keep V1 untouched.

- [ ] **Step 4: Run focused and full tests**

Run: `node --test tests/helmet-e2e.test.mjs tests/version2-ai-fusion.test.mjs tests/scan-camera-runtime.test.mjs`

Expected: PASS.

- [ ] **Step 5: Run end-to-end smoke verification**

1. Start AI backend on port 8001.
2. Start V2 static server on port 8766.
3. Select a helmet image in the page.
4. Click scan.
5. Confirm the selected image remains visible, counts are shown, model state is visible, and no blank notification box appears.
6. Repeat once with a no-helmet image.

- [ ] **Step 6: Commit**

```powershell
git add v2/index.html tests/version2-ai-fusion.test.mjs tests/helmet-e2e.test.mjs
git commit -m "feat: connect helmet model results to v2 scan UI"
```

## Final Verification Checklist

- [ ] `pytest` dataset and training tests pass.
- [ ] Node V2 tests pass.
- [ ] `/health` reports the actual model state.
- [ ] `/analyze` returns `helmetSummary` for selected images.
- [ ] Models below the metric gate are not promoted.
- [ ] V2 distinguishes confirmed model analysis, review required, demo result, and waiting state.
- [ ] V1 remains unchanged.
