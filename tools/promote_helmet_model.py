"""Promote a validated helmet model while keeping an archive of the old one."""

from __future__ import annotations

import argparse
import shutil
from datetime import datetime
from pathlib import Path


def promote_model(candidate: Path, target: Path) -> Path:
    candidate = Path(candidate)
    target = Path(target)
    if not candidate.exists():
        raise FileNotFoundError(candidate)
    target.parent.mkdir(parents=True, exist_ok=True)
    if target.exists():
        archive_dir = target.parent / "archive"
        archive_dir.mkdir(parents=True, exist_ok=True)
        stamp = datetime.now().strftime("%Y%m%d-%H%M%S")
        shutil.copy2(target, archive_dir / f"helmet-{stamp}.pt")
    shutil.copy2(candidate, target)
    return target


def main() -> None:
    parser = argparse.ArgumentParser(description="Promote a validated helmet model")
    parser.add_argument("candidate", type=Path)
    parser.add_argument("--target", type=Path, default=Path("models/helmet.pt"))
    args = parser.parse_args()
    print(promote_model(args.candidate, args.target))


if __name__ == "__main__":
    main()

