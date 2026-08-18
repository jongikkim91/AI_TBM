"""Normalize helmet datasets to a two-class YOLO dataset."""

from __future__ import annotations

import argparse
import hashlib
import json
import random
import re
import shutil
from pathlib import Path

from PIL import Image


CLASS_NAMES = {"0": "helmet", "1": "no_helmet"}
DEFAULT_SOURCE_CLASS_MAP = {0: 0, 7: 1}
IMAGE_EXTENSIONS = {".jpg", ".jpeg", ".png", ".bmp", ".webp"}


def validate_yolo_label(path: Path, class_count: int = 2) -> list[str]:
    errors: list[str] = []
    try:
        lines = path.read_text(encoding="utf-8").splitlines()
    except (OSError, UnicodeDecodeError):
        return ["label_unreadable"]
    for line in lines:
        values = line.strip().split()
        if not values:
            continue
        if len(values) != 5:
            errors.append("field_count_invalid")
            continue
        try:
            class_id = int(values[0])
            coordinates = [float(value) for value in values[1:]]
        except ValueError:
            errors.append("value_invalid")
            continue
        if class_id < 0 or class_id >= class_count:
            errors.append("class_out_of_range")
        if any(value < 0 or value > 1 for value in coordinates):
            errors.append("coordinate_out_of_range")
        if coordinates[2] <= 0 or coordinates[3] <= 0:
            errors.append("box_size_invalid")
    return sorted(set(errors))


def _image_is_readable(path: Path) -> bool:
    try:
        with Image.open(path) as image:
            image.verify()
        return True
    except (OSError, ValueError):
        return False


def _image_hash(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as stream:
        for chunk in iter(lambda: stream.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def _find_images(root: Path) -> dict[str, list[Path]]:
    images: dict[str, list[Path]] = {}
    for path in root.rglob("*"):
        if path.is_file() and path.suffix.lower() in IMAGE_EXTENSIONS:
            images.setdefault(path.stem, []).append(path)
    return images


def _find_label_image(label: Path, image_index: dict[str, list[Path]]) -> Path | None:
    candidates = image_index.get(label.stem, [])
    return candidates[0] if candidates else None


def _source_class_map(source_dir: Path) -> dict[int, int]:
    yaml_files = list(source_dir.rglob("data.yaml"))
    yaml_text = yaml_files[0].read_text(encoding="utf-8") if yaml_files else ""
    if "7: no_helmet" in yaml_text:
        return DEFAULT_SOURCE_CLASS_MAP
    return {0: 0, 1: 1}


def _normalize_label(path: Path, class_map: dict[int, int]) -> tuple[list[str], list[str]]:
    errors: list[str] = []
    output: list[str] = []
    try:
        lines = path.read_text(encoding="utf-8").splitlines()
    except (OSError, UnicodeDecodeError):
        return [], ["label_unreadable"]
    for line in lines:
        values = line.strip().split()
        if not values:
            continue
        if len(values) != 5:
            errors.append("field_count_invalid")
            continue
        try:
            source_class = int(values[0])
            coordinates = [float(value) for value in values[1:]]
        except ValueError:
            errors.append("value_invalid")
            continue
        if source_class not in class_map:
            # Construction-PPE contains gloves, vests, boots, and goggles too.
            # They are intentionally omitted from this two-class helmet dataset.
            continue
        if any(value < 0 or value > 1 for value in coordinates):
            errors.append("coordinate_out_of_range")
            continue
        if coordinates[2] <= 0 or coordinates[3] <= 0:
            errors.append("box_size_invalid")
            continue
        output.append(f"{class_map[source_class]} " + " ".join(values[1:]))
    return output, sorted(set(errors))


def _no_helmet_class_ids(source_dir: Path) -> set[int]:
    """Return only class IDs whose YAML name explicitly means no helmet."""
    yaml_files = list(source_dir.rglob("data.yaml"))
    if not yaml_files:
        raise FileNotFoundError(f"data.yaml not found below {source_dir}")
    yaml_text = yaml_files[0].read_text(encoding="utf-8")
    names: list[str] = []
    inline = re.search(r"names:\s*\[([^]]+)\]", yaml_text, flags=re.DOTALL)
    if inline:
        names = [item.strip().strip("'\\\"") for item in inline.group(1).split(",")]
    else:
        for line in yaml_text.splitlines():
            match = re.match(r"\s*-\s*['\"]?(.+?)['\"]?\s*$", line)
            if match:
                names.append(match.group(1).strip().strip("'\\\""))
    return {
        index
        for index, name in enumerate(names)
        if re.sub(r"[^a-z0-9]", "", name.lower()) == "nohelmet"
    }


def collect_no_helmet_examples(source_dir: Path, target_dir: Path, limit: int | None = None) -> dict:
    """Copy images containing an explicitly named no-helmet class as class 1 only."""
    source_dir = Path(source_dir)
    target_dir = Path(target_dir)
    no_helmet_ids = _no_helmet_class_ids(source_dir)
    if not no_helmet_ids:
        raise ValueError("source data.yaml has no explicitly named No Helmet class")
    if target_dir.exists():
        shutil.rmtree(target_dir)
    images_dir = target_dir / "images"
    labels_dir = target_dir / "labels"
    images_dir.mkdir(parents=True)
    labels_dir.mkdir(parents=True)
    image_index = _find_images(source_dir)
    accepted = 0
    rejected: list[dict] = []
    seen_hashes: set[str] = set()
    for label in sorted(source_dir.rglob("*.txt")):
        image = _find_label_image(label, image_index)
        if image is None or not _image_is_readable(image):
            continue
        normalized, errors = _normalize_label(label, {source_id: 1 for source_id in no_helmet_ids})
        if errors or not normalized:
            if errors:
                rejected.append({"image": str(image), "label": str(label), "reason": errors})
            continue
        image_hash = _image_hash(image)
        if image_hash in seen_hashes:
            continue
        seen_hashes.add(image_hash)
        output_stem = image.stem
        target_image = images_dir / f"{output_stem}{image.suffix.lower()}"
        target_label = labels_dir / f"{output_stem}.txt"
        if target_image.exists():
            output_stem = image_hash[:16]
            target_image = images_dir / f"{output_stem}{image.suffix.lower()}"
            target_label = labels_dir / f"{output_stem}.txt"
        shutil.copy2(image, target_image)
        target_label.write_text("\n".join(normalized) + "\n", encoding="utf-8")
        accepted += 1
        if limit is not None and accepted >= limit:
            break
    report = {
        "source": str(source_dir),
        "noHelmetSourceClassIds": sorted(no_helmet_ids),
        "accepted": accepted,
        "rejected": rejected,
        "limit": limit,
    }
    (target_dir / "report.json").write_text(
        json.dumps(report, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
    )
    return report


def build_augmented_training_set(prepared_dir: Path, augmented_dir: Path, output_dir: Path) -> dict:
    """Copy fixed evaluation splits and add no-helmet examples only to training."""
    prepared_dir = Path(prepared_dir)
    augmented_dir = Path(augmented_dir)
    output_dir = Path(output_dir)
    if output_dir.exists():
        shutil.rmtree(output_dir)
    class_counts = {"helmet": 0, "no_helmet": 0}
    split_counts: dict[str, int] = {}
    for split in ("train", "val", "test"):
        image_dir = output_dir / "images" / split
        label_dir = output_dir / "labels" / split
        image_dir.mkdir(parents=True, exist_ok=True)
        label_dir.mkdir(parents=True, exist_ok=True)
        count = 0
        for image in sorted((prepared_dir / "images" / split).iterdir()):
            if not image.is_file():
                continue
            label = prepared_dir / "labels" / split / f"{image.stem}.txt"
            if not label.exists():
                continue
            shutil.copy2(image, image_dir / image.name)
            shutil.copy2(label, label_dir / label.name)
            count += 1
            for line in label.read_text(encoding="utf-8").splitlines():
                if line.strip():
                    class_counts[CLASS_NAMES[line.split()[0]]] += 1
        split_counts[split] = count
    for image in sorted((augmented_dir / "images").iterdir()):
        if not image.is_file():
            continue
        label = augmented_dir / "labels" / f"{image.stem}.txt"
        if not label.exists():
            continue
        target_stem = f"aug-{_image_hash(image)[:16]}"
        target_image = output_dir / "images" / "train" / f"{target_stem}{image.suffix.lower()}"
        target_label = output_dir / "labels" / "train" / f"{target_stem}.txt"
        shutil.copy2(image, target_image)
        shutil.copy2(label, target_label)
        split_counts["train"] += 1
        for line in label.read_text(encoding="utf-8").splitlines():
            if line.strip():
                class_counts[CLASS_NAMES[line.split()[0]]] += 1
    report = {"classes": CLASS_NAMES, "splits": split_counts, "classCounts": class_counts}
    (output_dir / "dataset-report.json").write_text(
        json.dumps(report, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
    )
    (output_dir / "data.yaml").write_text(
        "path: " + str(output_dir.resolve()).replace("\\", "/") + "\n"
        "train: images/train\n"
        "val: images/val\n"
        "test: images/test\n\n"
        "names:\n"
        "  0: helmet\n"
        "  1: no_helmet\n",
        encoding="utf-8",
    )
    return report


def _iter_sources(source_dir: Path, extra_image_dir: Path | None, extra_label_dir: Path | None):
    roots = []
    source_map = _source_class_map(source_dir)
    for image_root, label_root, class_map, source in [
        (source_dir, source_dir, source_map, "construction-ppe"),
    ]:
        if image_root.exists():
            images = _find_images(image_root)
            for label in label_root.rglob("*.txt"):
                image = _find_label_image(label, images)
                if image is not None:
                    roots.append((image, label, class_map, source))
    if extra_image_dir and extra_label_dir and extra_image_dir.exists() and extra_label_dir.exists():
        images = _find_images(extra_image_dir)
        for label in extra_label_dir.rglob("*.txt"):
            image = _find_label_image(label, images)
            if image is not None:
                roots.append((image, label, {0: 0, 1: 1}, "manual"))
    return roots


def prepare_dataset(
    source_dir: Path,
    output_dir: Path,
    seed: int = 42,
    extra_image_dir: Path | None = None,
    extra_label_dir: Path | None = None,
) -> dict:
    source_dir = Path(source_dir)
    output_dir = Path(output_dir)
    if not source_dir.exists():
        raise FileNotFoundError(source_dir)
    if output_dir.exists():
        shutil.rmtree(output_dir)
    for split in ("train", "val", "test"):
        (output_dir / "images" / split).mkdir(parents=True, exist_ok=True)
        (output_dir / "labels" / split).mkdir(parents=True, exist_ok=True)

    accepted: list[tuple[Path, list[str], str]] = []
    rejected: list[dict] = []
    seen_hashes: set[str] = set()
    for image, label, class_map, source in _iter_sources(source_dir, extra_image_dir, extra_label_dir):
        if not _image_is_readable(image):
            rejected.append({"image": str(image), "reason": "image_unreadable"})
            continue
        image_hash = _image_hash(image)
        if image_hash in seen_hashes:
            rejected.append({"image": str(image), "reason": "duplicate_image"})
            continue
        normalized, errors = _normalize_label(label, class_map)
        if errors or not normalized:
            rejected.append({"image": str(image), "label": str(label), "reason": errors or ["no_valid_boxes"]})
            continue
        seen_hashes.add(image_hash)
        accepted.append((image, normalized, source))

    random.Random(seed).shuffle(accepted)
    total = len(accepted)
    train_end = max(1, round(total * 0.70)) if total else 0
    val_end = min(total, train_end + max(1, round(total * 0.20))) if total else 0
    split_items = {
        "train": accepted[:train_end],
        "val": accepted[train_end:val_end],
        "test": accepted[val_end:],
    }
    class_counts = {"helmet": 0, "no_helmet": 0}
    source_counts: dict[str, int] = {}
    for split, items in split_items.items():
        for index, (image, normalized, source) in enumerate(items):
            output_stem = f"{_image_hash(image)[:16]}-{index}"
            target_image = output_dir / "images" / split / f"{output_stem}{image.suffix.lower()}"
            target_label = output_dir / "labels" / split / f"{output_stem}.txt"
            shutil.copy2(image, target_image)
            target_label.write_text("\n".join(normalized) + "\n", encoding="utf-8")
            source_counts[source] = source_counts.get(source, 0) + 1
            for line in normalized:
                class_counts[CLASS_NAMES[line.split()[0]]] += 1

    report = {
        "classes": CLASS_NAMES,
        "seed": seed,
        "acceptedImages": len(accepted),
        "rejectedImages": len(rejected),
        "rejected": rejected,
        "classCounts": class_counts,
        "sourceCounts": source_counts,
        "splits": {split: len(items) for split, items in split_items.items()},
    }
    (output_dir / "dataset-report.json").write_text(
        json.dumps(report, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
    )
    (output_dir / "data.yaml").write_text(
        "path: " + str(output_dir.resolve()).replace("\\", "/") + "\n"
        "train: images/train\n"
        "val: images/val\n"
        "test: images/test\n\n"
        "names:\n"
        "  0: helmet\n"
        "  1: no_helmet\n",
        encoding="utf-8",
    )
    return report


def main() -> None:
    parser = argparse.ArgumentParser(description="Prepare a two-class helmet YOLO dataset")
    parser.add_argument("--source", type=Path, default=Path("datasets/helmet/raw"))
    parser.add_argument("--output", type=Path, default=Path("datasets/helmet/prepared"))
    parser.add_argument("--extra-images", type=Path, default=Path("datasets/helmet/images/train"))
    parser.add_argument("--extra-labels", type=Path, default=Path("datasets/helmet/labels/train"))
    parser.add_argument("--seed", type=int, default=42)
    parser.add_argument("--collect-no-helmet", type=Path)
    parser.add_argument("--target", type=Path)
    parser.add_argument("--limit", type=int)
    parser.add_argument("--prepared", type=Path)
    parser.add_argument("--augmented", type=Path)
    parser.add_argument("--combine-output", type=Path)
    args = parser.parse_args()
    if args.collect_no_helmet:
        if not args.target:
            parser.error("--target is required with --collect-no-helmet")
        print(json.dumps(
            collect_no_helmet_examples(args.collect_no_helmet, args.target, args.limit),
            ensure_ascii=False,
            indent=2,
        ))
        return
    if args.prepared or args.augmented or args.combine_output:
        if not (args.prepared and args.augmented and args.combine_output):
            parser.error("--prepared, --augmented, and --combine-output must be used together")
        print(json.dumps(
            build_augmented_training_set(args.prepared, args.augmented, args.combine_output),
            ensure_ascii=False,
            indent=2,
        ))
        return
    report = prepare_dataset(
        args.source,
        args.output,
        seed=args.seed,
        extra_image_dir=args.extra_images,
        extra_label_dir=args.extra_labels,
    )
    print(json.dumps(report, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
