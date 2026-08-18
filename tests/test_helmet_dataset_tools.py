import json
import sys
import hashlib
from pathlib import Path
from zipfile import ZipFile

from PIL import Image

sys.path.insert(0, str(Path(__file__).parents[1]))

from tools.download_helmet_dataset import build_source_record, download_and_record
from tools.prepare_helmet_dataset import (
    build_augmented_training_set,
    collect_no_helmet_examples,
    prepare_dataset,
    validate_yolo_label,
)


def _split_hashes(root: Path, split: str) -> set[str]:
    return {
        hashlib.sha256(path.read_bytes()).hexdigest()
        for path in (root / "images" / split).iterdir()
    }


def test_source_record_contains_url_license_and_download_date():
    record = build_source_record(
        url="https://universe.roboflow.com/joseph-nelson/hard-hat-workers/dataset/8",
        license_name="Public Domain",
        version="8",
    )

    assert record["url"].startswith("https://")
    assert record["license"] == "Public Domain"
    assert record["version"] == "8"
    assert record["downloadedAt"]


def test_download_and_record_extracts_archive_and_writes_source(tmp_path):
    archive = tmp_path / "helmet.zip"
    with ZipFile(archive, "w") as zipped:
        zipped.writestr("images/example.jpg", b"image")
        zipped.writestr("labels/example.txt", "0 0.5 0.5 0.2 0.2\n")

    output = tmp_path / "raw"
    source_file = tmp_path / "sources.json"
    result = download_and_record(
        archive_path=archive,
        output_dir=output,
        source_file=source_file,
        url="https://example.test/hard-hat.zip",
        license_name="Public Domain",
        version="test",
    )

    assert (output / "helmet" / "images" / "example.jpg").exists()
    assert result["archiveSha256"]
    records = json.loads(source_file.read_text(encoding="utf-8"))
    assert records[0]["version"] == "test"


def test_download_and_record_extracts_long_zip_paths_without_windows_path_error(tmp_path):
    archive = tmp_path / "long-name.zip"
    long_name = "a" * 240 + ".jpg"
    with ZipFile(archive, "w") as zipped:
        zipped.writestr(f"dataset/train/images/{long_name}", b"image")

    result = download_and_record(
        archive_path=archive,
        output_dir=tmp_path / "raw",
        source_file=tmp_path / "sources.json",
        url="https://example.test/long-name.zip",
        license_name="CC BY 4.0",
        version="test",
    )

    assert result["archiveSha256"]
    assert (tmp_path / "raw" / "long-name").exists()


def test_validate_yolo_label_rejects_invalid_class_and_coordinates(tmp_path):
    label = tmp_path / "bad.txt"
    label.write_text("2 1.2 0.5 0.0 0.4\n", encoding="utf-8")

    errors = validate_yolo_label(label, class_count=2)

    assert "class_out_of_range" in errors
    assert "coordinate_out_of_range" in errors
    assert "box_size_invalid" in errors


def test_prepare_dataset_keeps_both_classes_and_splits_deterministically(tmp_path):
    raw = tmp_path / "raw"
    images = raw / "dataset" / "images" / "train"
    labels = raw / "dataset" / "labels" / "train"
    images.mkdir(parents=True)
    labels.mkdir(parents=True)
    for index, class_id in enumerate([0, 1, 0, 1, 0, 1, 0, 1, 0, 1]):
        Image.new("RGB", (32, 32), color=(index * 10, 20, 30)).save(images / f"sample-{index}.jpg")
        (labels / f"sample-{index}.txt").write_text(
            f"{class_id} 0.5 0.5 0.2 0.2\n", encoding="utf-8"
        )

    report = prepare_dataset(raw, tmp_path / "prepared", seed=42)

    assert report["classes"] == {"0": "helmet", "1": "no_helmet"}
    assert report["splits"]["train"] > 0
    assert report["splits"]["val"] > 0
    assert report["splits"]["test"] > 0


def test_collect_no_helmet_examples_uses_only_explicit_no_helmet_class(tmp_path):
    source = tmp_path / "source"
    (source / "train" / "images").mkdir(parents=True)
    (source / "train" / "labels").mkdir(parents=True)
    (source / "data.yaml").write_text(
        "names:\n- Helmet\n- No Helmet\n- Worker\n",
        encoding="utf-8",
    )
    Image.new("RGB", (32, 32)).save(source / "train" / "images" / "sample.jpg")
    (source / "train" / "labels" / "sample.txt").write_text(
        "0 0.2 0.2 0.1 0.1\n1 0.5 0.5 0.2 0.2\n2 0.8 0.8 0.1 0.1\n",
        encoding="utf-8",
    )

    report = collect_no_helmet_examples(source, tmp_path / "augmented")

    assert report["accepted"] == 1
    assert (tmp_path / "augmented" / "labels" / "sample.txt").read_text(encoding="utf-8") == (
        "1 0.5 0.5 0.2 0.2\n"
    )


def test_build_augmented_training_set_keeps_validation_and_test_unchanged(tmp_path):
    prepared = tmp_path / "prepared"
    for split, color in (("train", (255, 0, 0)), ("val", (0, 255, 0)), ("test", (0, 0, 255))):
        (prepared / "images" / split).mkdir(parents=True)
        (prepared / "labels" / split).mkdir(parents=True)
        Image.new("RGB", (32, 32), color=color).save(prepared / "images" / split / f"{split}.jpg")
        (prepared / "labels" / split / f"{split}.txt").write_text("0 0.5 0.5 0.2 0.2\n", encoding="utf-8")
    augmented = tmp_path / "augmented"
    (augmented / "images").mkdir(parents=True)
    (augmented / "labels").mkdir(parents=True)
    Image.new("RGB", (32, 32), color=(128, 128, 128)).save(augmented / "images" / "extra.jpg")
    (augmented / "labels" / "extra.txt").write_text("1 0.5 0.5 0.2 0.2\n", encoding="utf-8")
    before = {split: _split_hashes(prepared, split) for split in ("val", "test")}

    report = build_augmented_training_set(prepared, augmented, tmp_path / "combined")

    assert report["splits"]["train"] == 2
    assert {split: _split_hashes(tmp_path / "combined", split) for split in ("val", "test")} == before
