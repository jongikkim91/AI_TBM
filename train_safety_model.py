"""Train and evaluate a two-class safety-helmet YOLO model."""

import argparse
import json
from pathlib import Path

from ultralytics import YOLO


PROMOTION_THRESHOLD = 0.50


def meets_promotion_gate(metrics: dict, threshold: float = PROMOTION_THRESHOLD) -> tuple[bool, list[str]]:
    reasons: list[str] = []
    for class_name in ("helmet", "no_helmet"):
        values = metrics.get(class_name)
        if not isinstance(values, dict):
            reasons.append(f"{class_name} metrics missing")
            continue
        for metric_name in ("precision", "recall"):
            value = values.get(metric_name)
            if not isinstance(value, (int, float)) or value < threshold:
                reasons.append(f"{class_name} {metric_name} below {threshold:.2f}")
    return not reasons, reasons


def _as_float_list(values) -> list[float]:
    if values is None:
        return []
    if hasattr(values, "tolist"):
        values = values.tolist()
    if isinstance(values, (int, float)):
        return [float(values)]
    return [float(value) for value in values]


def metrics_from_validation(validation, names: dict | list) -> dict:
    box = getattr(validation, "box", validation)
    precision = _as_float_list(getattr(box, "p", None))
    recall = _as_float_list(getattr(box, "r", None))
    map50 = _as_float_list(getattr(box, "ap50", None))
    if isinstance(names, list):
        names = {index: name for index, name in enumerate(names)}
    output = {}
    for index, name in names.items():
        index = int(index)
        output[str(name)] = {
            "precision": precision[index] if index < len(precision) else 0.0,
            "recall": recall[index] if index < len(recall) else 0.0,
            "map50": map50[index] if index < len(map50) else 0.0,
        }
    return output


def main() -> None:
    parser = argparse.ArgumentParser(description="Train helmet / no-helmet detection model")
    parser.add_argument("--data", default="datasets/helmet/data.yaml")
    parser.add_argument("--epochs", type=int, default=50)
    parser.add_argument("--imgsz", type=int, default=640)
    parser.add_argument("--model", default="yolo11n.pt")
    parser.add_argument("--run-name", default="yolo11n-helmet")
    parser.add_argument("--promote", action="store_true")
    args = parser.parse_args()

    data_path = Path(args.data)
    if not data_path.exists():
        raise SystemExit(
            f"Dataset not found: {data_path}\n"
            "Create datasets/helmet/data.yaml and add labeled train/val images first."
        )

    model = YOLO(args.model)
    train_results = model.train(
        data=str(data_path),
        epochs=args.epochs,
        imgsz=args.imgsz,
        project="runs/helmet-training",
        name=args.run_name,
        exist_ok=False,
    )
    run_dir = Path(getattr(train_results, "save_dir", f"runs/helmet-training/{args.run_name}"))
    validation = model.val(data=str(data_path), imgsz=args.imgsz, split="val")
    metrics = metrics_from_validation(validation, model.names)
    metrics_payload = {
        "data": str(data_path.resolve()),
        "model": args.model,
        "epochs": args.epochs,
        "imgsz": args.imgsz,
        "runName": args.run_name,
        "classes": metrics,
    }
    run_dir.mkdir(parents=True, exist_ok=True)
    (run_dir / "metrics.json").write_text(
        json.dumps(metrics_payload, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
    )
    ok, reasons = meets_promotion_gate(metrics)
    print(json.dumps({"metrics": metrics, "promotionGate": ok, "reasons": reasons}, ensure_ascii=False, indent=2))
    if args.promote and ok:
        from tools.promote_helmet_model import promote_model

        promoted = promote_model(run_dir / "weights" / "best.pt", Path("models/helmet.pt"))
        print(f"Promoted model: {promoted}")
    elif args.promote:
        raise SystemExit("Promotion gate failed; existing models/helmet.pt was left unchanged.")


if __name__ == "__main__":
    main()
