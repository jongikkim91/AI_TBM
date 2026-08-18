import unittest

from nvidia_advisor import build_safety_prompt


class NvidiaAdvisorTests(unittest.TestCase):
    def test_prompt_contains_detection_summary(self):
        prompt = build_safety_prompt(
            person_count=3,
            helmet_count=2,
            no_helmet_count=1,
            confidence=0.81,
        )

        self.assertIn("작업자 3명", prompt)
        self.assertIn("안전모 착용 2명", prompt)
        self.assertIn("안전모 미착용 1명", prompt)
        self.assertIn("조치사항", prompt)


if __name__ == "__main__":
    unittest.main()
