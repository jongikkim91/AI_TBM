"""Safely download/extract a licensed helmet dataset and record its provenance."""

from __future__ import annotations

import argparse
import hashlib
import json
import re
import shutil
import tempfile
import urllib.request
from datetime import datetime, timezone
from pathlib import Path
from zipfile import ZipFile


def build_source_record(url: str, license_name: str, version: str) -> dict:
    if not url.startswith(("http://", "https://")):
        raise ValueError("url must use http:// or https://")
    if not license_name.strip():
        raise ValueError("license_name is required")
    if not version.strip():
        raise ValueError("version is required")
    return {
        "url": url,
        "license": license_name.strip(),
        "version": version.strip(),
        "downloadedAt": datetime.now(timezone.utc).isoformat(),
    }


def _sha256(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as stream:
        for chunk in iter(lambda: stream.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def _safe_member_path(root: Path, member_name: str) -> Path:
    candidate = (root / member_name).resolve()
    if candidate != root.resolve() and root.resolve() not in candidate.parents:
        raise ValueError(f"archive contains an unsafe path: {member_name}")
    return candidate


def _windows_open_path(path: Path) -> str:
    """Use the Windows extended path prefix for long archive member paths."""
    resolved = str(path.resolve())
    if len(resolved) < 240 or resolved.startswith("\\\\?\\"):
        return resolved
    return "\\\\?\\" + resolved


def _portable_member_name(member_name: str) -> str:
    """Keep archive paths under Windows limits while preserving image/label stems."""
    path = Path(member_name)
    if len(member_name) <= 150:
        return member_name
    portable_stem = hashlib.sha256(path.stem.encode("utf-8")).hexdigest()[:24]
    return str(path.with_name(portable_stem + path.suffix)).replace("\\", "/")


def _extract_zip(archive_path: Path, destination: Path) -> None:
    if destination.exists():
        shutil.rmtree(destination)
    destination.mkdir(parents=True, exist_ok=True)
    with ZipFile(archive_path) as zipped:
        for member in zipped.infolist():
            target = _safe_member_path(destination, _portable_member_name(member.filename))
            if member.is_dir():
                target.mkdir(parents=True, exist_ok=True)
                continue
            target.parent.mkdir(parents=True, exist_ok=True)
            with zipped.open(member) as source, open(_windows_open_path(target), "wb") as output:
                shutil.copyfileobj(source, output)


def _source_name(archive_path: Path) -> str:
    value = re.sub(r"[^a-zA-Z0-9_-]+", "-", archive_path.stem).strip("-")
    return value or "helmet-dataset"


def _append_record(source_file: Path, record: dict) -> None:
    source_file.parent.mkdir(parents=True, exist_ok=True)
    if source_file.exists():
        records = json.loads(source_file.read_text(encoding="utf-8"))
        if not isinstance(records, list):
            raise ValueError("source file must contain a JSON list")
    else:
        records = []
    records.append(record)
    source_file.write_text(json.dumps(records, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def download_and_record(
    *,
    archive_path: Path,
    output_dir: Path,
    source_file: Path,
    url: str,
    license_name: str,
    version: str,
) -> dict:
    archive_path = Path(archive_path)
    if not archive_path.exists():
        raise FileNotFoundError(archive_path)
    record = build_source_record(url, license_name, version)
    record["archiveSha256"] = _sha256(archive_path)
    source_dir = output_dir / _source_name(archive_path)
    _extract_zip(archive_path, source_dir)
    _append_record(source_file, record)
    return record


def _download(url: str, target: Path) -> Path:
    target.parent.mkdir(parents=True, exist_ok=True)
    urllib.request.urlretrieve(url, target)
    return target


def main() -> None:
    parser = argparse.ArgumentParser(description="Download and record a licensed helmet dataset")
    parser.add_argument("--url", required=True, help="Direct ZIP URL")
    parser.add_argument("--license", required=True, dest="license_name")
    parser.add_argument("--version", required=True)
    parser.add_argument("--archive", type=Path, help="Existing ZIP path; skips download")
    parser.add_argument("--output", type=Path, default=Path("datasets/helmet/raw"))
    parser.add_argument("--sources", type=Path, default=Path("datasets/helmet/sources.json"))
    args = parser.parse_args()

    temporary = None
    archive = args.archive
    try:
        if archive is None:
            temporary = tempfile.TemporaryDirectory(prefix="helmet-dataset-")
            archive = _download(args.url, Path(temporary.name) / "dataset.zip")
        record = download_and_record(
            archive_path=archive,
            output_dir=args.output,
            source_file=args.sources,
            url=args.url,
            license_name=args.license_name,
            version=args.version,
        )
        print(json.dumps(record, ensure_ascii=False, indent=2))
    finally:
        if temporary is not None:
            temporary.cleanup()


if __name__ == "__main__":
    main()
