import os
from pathlib import Path
from tempfile import NamedTemporaryFile

from fastapi import FastAPI, File, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from ultralytics import YOLO

from nvidia_advisor import request_safety_advice


BASE_DIR = Path(__file__).resolve().parent
MODEL_PATH = BASE_DIR / os.getenv("YOLO_PERSON_MODEL", "yolo11n.pt")
OPTIONAL_MODEL_PATHS = {
    "helmet": BASE_DIR / os.getenv("YOLO_HELMET_MODEL", "models/helmet.pt"),
    "fireSmoke": BASE_DIR / os.getenv("YOLO_FIRE_MODEL", "models/fire-smoke.pt"),
    "obstruction": BASE_DIR / os.getenv("YOLO_OBSTRUCTION_MODEL", "models/obstruction.pt"),
}
HELMET_CONFIDENCE_REVIEW_THRESHOLD = 0.50
# The model is allowed to propose lower-confidence detections so that missed
# no-helmet cases can be reviewed.  Class-specific filtering keeps helmet
# detections conservative while giving no-helmet recall a fair chance.
HELMET_MIN_DETECTION_CONFIDENCE = float(os.getenv("HELMET_MIN_DETECTION_CONFIDENCE", "0.35"))
NO_HELMET_MIN_DETECTION_CONFIDENCE = float(os.getenv("NO_HELMET_MIN_DETECTION_CONFIDENCE", "0.25"))

app = FastAPI(title="오늘의 TBM.ai - AI 현장 분석")
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

model = YOLO(str(MODEL_PATH))
optional_models = {}
model_load_errors = {}
for key, path in OPTIONAL_MODEL_PATHS.items():
    if not path.exists():
        continue
    try:
        optional_models[key] = YOLO(str(path))
    except Exception as error:  # keep the API alive when an optional model is bad
        model_load_errors[key] = str(error)


def optional_model_state(key: str) -> str:
    if key in optional_models:
        return "ready"
    if key in model_load_errors:
        return "failed"
    return "not_loaded"


def normalize_helmet_label(label: str) -> str:
    """Map common PPE dataset/model spellings to the app's two labels."""
    normalized = " ".join(str(label).strip().lower().replace("_", " ").replace("-", " ").split())
    if any(token in normalized for token in ("no helmet", "no hardhat", "no hard hat", "without helmet", "without hardhat")):
        return "no_helmet"
    if normalized in {"helmet", "hardhat", "hard hat", "with helmet", "with hardhat", "person with helmet"}:
        return "helmet"
    return str(label)


def keep_helmet_detection(label: str, confidence: float) -> bool:
    threshold = NO_HELMET_MIN_DETECTION_CONFIDENCE if label == "no_helmet" else HELMET_MIN_DETECTION_CONFIDENCE
    return confidence >= threshold


def helmet_summary(detections: list[dict], state: str) -> dict:
    helmet_count = sum(item["label"] == "helmet" for item in detections)
    no_helmet_count = sum(item["label"] == "no_helmet" for item in detections)
    low_confidence = any(
        float(item.get("confidence", 0)) < HELMET_CONFIDENCE_REVIEW_THRESHOLD
        for item in detections
    )
    return {
        "helmetCount": helmet_count,
        "noHelmetCount": no_helmet_count,
        "reviewRequired": state != "ready" or low_confidence or not detections,
    }


@app.get("/")
def health_check():
    return {
        "status": "ok",
        "message": "AI 현장 분석 서버가 실행 중입니다.",
        "models": {
            "person": "ready",
            **{key: optional_model_state(key) for key in OPTIONAL_MODEL_PATHS},
        },
        "helmetInference": {
            "modelPath": str(OPTIONAL_MODEL_PATHS["helmet"]),
            "helmetMinConfidence": HELMET_MIN_DETECTION_CONFIDENCE,
            "noHelmetMinConfidence": NO_HELMET_MIN_DETECTION_CONFIDENCE,
        },
    }


@app.post("/analyze")
async def analyze_image(file: UploadFile = File(...)):
    suffix = Path(file.filename or "image.jpg").suffix or ".jpg"
    image_bytes = await file.read()

    with NamedTemporaryFile(delete=False, suffix=suffix) as temp_file:
        temp_file.write(image_bytes)
        temp_path = Path(temp_file.name)

    try:
        try:
            results = model.predict(source=str(temp_path), verbose=False)
        except Exception as error:
            raise HTTPException(status_code=422, detail=f"이미지를 분석할 수 없습니다: {error}") from error
        detections = []
        for result in results:
            names = result.names
            for box in result.boxes:
                class_id = int(box.cls[0])
                confidence = float(box.conf[0])
                detections.append(
                    {
                        "label": names[class_id],
                        "confidence": round(confidence, 3),
                    }
                )

        person_count = sum(item["label"] == "person" for item in detections)
        optional_results = {key: [] for key in OPTIONAL_MODEL_PATHS}
        optional_errors = {}
        for key, optional_model in optional_models.items():
            try:
                for result in optional_model.predict(source=str(temp_path), verbose=False):
                    for box in result.boxes:
                        class_id = int(box.cls[0])
                        confidence = float(box.conf[0])
                        label = normalize_helmet_label(result.names[class_id]) if key == "helmet" else result.names[class_id]
                        if key == "helmet" and not keep_helmet_detection(label, confidence):
                            continue
                        optional_results[key].append({"label": label, "confidence": round(confidence, 3)})
            except Exception as error:
                optional_errors[key] = str(error)

        helmet_state = "failed" if "helmet" in optional_errors else optional_model_state("helmet")
        helmet_detections = optional_results["helmet"]
        helmet_count = sum(item["label"] == "helmet" for item in helmet_detections)
        no_helmet_count = sum(item["label"] == "no_helmet" for item in helmet_detections)
        confidence_values = [float(item["confidence"]) for item in helmet_detections]
        average_confidence = (
            sum(confidence_values) / len(confidence_values) if confidence_values else 0.0
        )
        nvidia_advice = await request_safety_advice(
            person_count=person_count,
            helmet_count=helmet_count,
            no_helmet_count=no_helmet_count,
            confidence=average_confidence,
        )

        return {
            "source": "YOLOv11 demo model",
            "demo": True,
            "personCount": person_count,
            "detections": detections,
            "optionalDetections": optional_results,
            "modelStatus": {
                "person": "ready",
                **{key: optional_model_state(key) for key in OPTIONAL_MODEL_PATHS},
                "helmet": helmet_state,
            },
            "helmetSummary": helmet_summary(helmet_detections, helmet_state),
            "nvidiaAdvice": nvidia_advice,
            "analysisWarnings": optional_errors,
            "safetyStatus": "확인 필요" if detections else "추가 확인 필요",
            "note": "안전모·화재·적치물은 전용 학습모델을 models 폴더에 추가하면 분석됩니다. 가스·산소·온도·분진은 환경센서 연동 항목입니다.",
        }
    finally:
        temp_path.unlink(missing_ok=True)
