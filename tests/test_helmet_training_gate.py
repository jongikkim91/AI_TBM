import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parents[1]))

from train_safety_model import meets_promotion_gate


def test_promotion_gate_rejects_missing_no_helmet_quality():
    ok, reasons = meets_promotion_gate(
        {
            "helmet": {"precision": 0.8, "recall": 0.8},
            "no_helmet": {"precision": 0.1, "recall": 0.1},
        }
    )

    assert not ok
    assert "no_helmet" in " ".join(reasons)


def test_promotion_gate_accepts_both_classes_at_threshold():
    ok, reasons = meets_promotion_gate(
        {
            "helmet": {"precision": 0.6, "recall": 0.7},
            "no_helmet": {"precision": 0.6, "recall": 0.6},
        }
    )

    assert ok
    assert reasons == []

