# No-Helmet 데이터 보강 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** CC0 PPE 데이터의 `No-Helmet` 사례를 현재 안전모 데이터셋에 안전하게 추가하고, 고정 평가셋에서 다시 학습·평가한다.

**Architecture:** Kaggle에서 사용자가 직접 받은 ZIP의 출처와 무결성을 먼저 기록한다. 원본 YAML의 클래스 이름에서 `No-Helmet`을 명시적으로 찾아 두 클래스 라벨로 변환하고, 기존 검증·시험 데이터는 유지하며 새 데이터는 학습 데이터에만 추가한다.

**Tech Stack:** Python 3.13, pathlib, PyYAML, Pillow, Ultralytics YOLO, pytest.

## Global Constraints

- 클래스는 `0: helmet`, `1: no_helmet`만 사용한다.
- 원본 클래스 이름이 정확히 `No-Helmet` 또는 `no_helmet`인 라벨만 클래스 1로 매핑한다.
- `person`, `head`, `none` 등의 다른 라벨을 미착용으로 추정하지 않는다.
- 출처 URL, CC0 라이선스, 버전/다운로드 날짜, ZIP SHA-256을 기록한다.
- 기존 `prepared/images/val`, `prepared/images/test`와 각 라벨은 보존한다.
- `helmet`과 `no_helmet` 모두 정밀도·재현율 0.50 이상일 때만 운영 모델을 승격한다.
- 승격 실패 시 `models/helmet.pt`를 변경하지 않는다.

---

### Task 1: CC0 데이터 수령 및 출처 기록

**Files:**
- Modify: `datasets/helmet/sources.json`
- Create: `datasets/helmet/raw/ppe-detection-v1/`
- Test: `tests/helmet_dataset_tools.test.py`

**Interfaces:**
- Consumes: 사용자가 내려받은 `PPE_Detection_V1` ZIP 파일
- Produces: 안전하게 압축 해제된 원본과 출처 기록

- [ ] **Step 1: ZIP 파일을 프로젝트에 배치한다**

사용자는 Kaggle `PPE_Detection_V1` 페이지에서 데이터셋을 직접 내려받고 ZIP 파일을 아래 경로에 둔다.

```text
datasets/helmet/PPE_Detection_V1.zip
```

- [ ] **Step 2: 아카이브 기록 테스트를 실행한다**

Run:

```powershell
.\.venv\Scripts\pytest.exe tests\helmet_dataset_tools.test.py -q
```

Expected: PASS. 기존 출처 기록·압축 해제 기능이 계속 동작한다.

- [ ] **Step 3: 출처를 기록하고 안전하게 압축 해제한다**

Run:

```powershell
.\.venv\Scripts\python.exe tools\download_helmet_dataset.py `
  --archive datasets\helmet\PPE_Detection_V1.zip `
  --url https://www.kaggle.com/datasets/beyzakucuk/ppe-detection-v1 `
  --license CC0-1.0 `
  --version kaggle-current `
  --output datasets\helmet\raw `
  --sources datasets\helmet\sources.json
```

Expected: `datasets/helmet/raw/PPE_Detection_V1/`가 생성되고 `sources.json`에 URL·라이선스·SHA-256이 추가된다.

- [ ] **Step 4: 압축 해제 결과를 점검한다**

Run:

```powershell
Get-ChildItem datasets\helmet\raw\PPE_Detection_V1 -Recurse -File | Select-Object -First 20 FullName
Get-Content datasets\helmet\sources.json -Raw
```

Expected: 이미지, YOLO 라벨, 원본 데이터 YAML이 존재한다.

- [ ] **Step 5: Commit**

```powershell
git add datasets/helmet/sources.json
git commit -m "data: record CC0 no-helmet dataset source"
```

### Task 2: 명시적 No-Helmet 매핑 및 학습셋 보강

**Files:**
- Modify: `tools/prepare_helmet_dataset.py`
- Modify: `tests/helmet_dataset_tools.test.py`
- Create: `datasets/helmet/augmented/`

**Interfaces:**
- Consumes: `datasets/helmet/raw/PPE_Detection_V1/` 및 기존 `datasets/helmet/prepared/`
- Produces: `collect_no_helmet_examples(source_dir: Path, target_dir: Path) -> dict`

- [ ] **Step 1: 실패하는 매핑 테스트를 작성한다**

```python
def test_collect_no_helmet_examples_uses_only_named_no_helmet_class(tmp_path):
    report = collect_no_helmet_examples(tmp_path / "source", tmp_path / "target")
    assert report["accepted"] == 1
    assert (tmp_path / "target" / "labels" / "sample.txt").read_text() == "1 0.5 0.5 0.2 0.2\n"
```

테스트 데이터 YAML에는 `No-Helmet`과 `Person`을 함께 두고, `Person` 라벨이 결과에 포함되지 않는지도 검증한다.

- [ ] **Step 2: 테스트가 실패하는지 확인한다**

Run:

```powershell
.\.venv\Scripts\pytest.exe tests\helmet_dataset_tools.test.py::test_collect_no_helmet_examples_uses_only_named_no_helmet_class -q
```

Expected: FAIL. 함수가 아직 존재하지 않는다.

- [ ] **Step 3: 최소 보강 함수를 구현한다**

`tools/prepare_helmet_dataset.py`에 아래 동작을 구현한다.

```python
def collect_no_helmet_examples(source_dir: Path, target_dir: Path) -> dict:
    """Copy readable images that contain an explicitly named no-helmet class."""
```

구현 규칙:

1. 원본 `data.yaml`의 `names`에서 대소문자·하이픈을 정규화한 값이 `nohelmet`인 클래스 ID만 찾는다.
2. 그 클래스의 정상 YOLO 상자만 클래스 1로 변환한다.
3. `person` 등 나머지 상자는 출력 라벨에서 제외한다.
4. 상자가 하나도 남지 않는 이미지는 제외한다.
5. 이미지 SHA-256 중복은 한 번만 복사한다.
6. `target_dir/images`, `target_dir/labels`, `target_dir/report.json`을 작성한다.

- [ ] **Step 4: 보강 함수 테스트를 통과시킨다**

Run:

```powershell
.\.venv\Scripts\pytest.exe tests\helmet_dataset_tools.test.py -q
```

Expected: PASS.

- [ ] **Step 5: 실제 추가 데이터셋을 생성한다**

Run:

```powershell
.\.venv\Scripts\python.exe tools\prepare_helmet_dataset.py `
  --collect-no-helmet datasets\helmet\raw\PPE_Detection_V1 `
  --target datasets\helmet\augmented
```

Expected: `datasets/helmet/augmented/report.json`에 수락·제외 수가 기록된다.

- [ ] **Step 6: Commit**

```powershell
git add tools/prepare_helmet_dataset.py tests/helmet_dataset_tools.test.py
git commit -m "feat: collect explicit no-helmet training examples"
```

### Task 3: 고정 평가셋 유지 재학습

**Files:**
- Modify: `tools/prepare_helmet_dataset.py`
- Modify: `train_safety_model.py`
- Create: `runs/helmet-training/no-helmet-augmented-50ep/`

**Interfaces:**
- Consumes: 기존 `prepared` 검증·시험 세트와 `augmented` 학습 예시
- Produces: 새 학습 데이터 YAML, 성능 `metrics.json`, 승격 여부

- [ ] **Step 1: 고정 평가셋 보존 테스트를 작성한다**

```python
def test_augment_training_set_does_not_change_validation_or_test_hashes(tmp_path):
    before = split_hashes(tmp_path / "prepared", ("val", "test"))
    build_augmented_training_set(tmp_path / "prepared", tmp_path / "augmented", tmp_path / "combined")
    assert split_hashes(tmp_path / "combined", ("val", "test")) == before
```

- [ ] **Step 2: 테스트가 실패하는지 확인한다**

Run:

```powershell
.\.venv\Scripts\pytest.exe tests\helmet_dataset_tools.test.py::test_augment_training_set_does_not_change_validation_or_test_hashes -q
```

Expected: FAIL. 결합 함수가 아직 존재하지 않는다.

- [ ] **Step 3: 결합 학습셋을 구현한다**

`build_augmented_training_set(prepared_dir, augmented_dir, output_dir)`는:

1. 기존 `train` 이미지·라벨을 복사한다.
2. `augmented`의 미착용 이미지·라벨을 `train`에 추가한다.
3. 기존 `val`, `test`는 해시까지 동일하게 복사한다.
4. `data.yaml`과 `dataset-report.json`에 각 분할·클래스 수를 기록한다.

- [ ] **Step 4: 데이터셋 테스트를 통과시킨다**

Run:

```powershell
.\.venv\Scripts\pytest.exe tests\helmet_dataset_tools.test.py -q
```

Expected: PASS.

- [ ] **Step 5: 결합 학습 데이터셋을 생성한다**

Run:

```powershell
.\.venv\Scripts\python.exe tools\prepare_helmet_dataset.py `
  --prepared datasets\helmet\prepared `
  --augmented datasets\helmet\augmented `
  --combine-output datasets\helmet\combined
```

Expected: `combined`의 `val`, `test` 수가 기존 267·134와 같고, `train`의 `no_helmet` 상자가 증가한다.

- [ ] **Step 6: 50 epoch 후보 모델을 학습하고 게이트를 적용한다**

Run:

```powershell
.\.venv\Scripts\python.exe train_safety_model.py `
  --data datasets\helmet\combined\data.yaml `
  --epochs 50 `
  --imgsz 640 `
  --run-name no-helmet-augmented-50ep `
  --promote
```

Expected: `metrics.json`에 두 클래스 성능과 승격 결과가 기록된다. 미착용 정밀도·재현율이 모두 0.50 이상일 때만 `models/helmet.pt`가 변경된다.

- [ ] **Step 7: 운영 모델 보호와 최종 결과를 검증한다**

Run:

```powershell
Get-Content runs\detect\runs\helmet-training\no-helmet-augmented-50ep\metrics.json -Raw
Get-FileHash models\helmet.pt -Algorithm SHA256
```

Expected: 승격 실패 시 기존 모델 해시가 유지되고, 성공 시 아카이브 사본이 `models/archive/`에 생성된다.

- [ ] **Step 8: Commit**

```powershell
git add tools/prepare_helmet_dataset.py tests/helmet_dataset_tools.test.py train_safety_model.py
git commit -m "feat: train with fixed-evaluation no-helmet augmentation"
```
