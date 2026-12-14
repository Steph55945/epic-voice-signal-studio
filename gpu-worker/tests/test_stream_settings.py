import os
import sys
import unittest

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
from stream_settings import Settings, parse_settings_update  # noqa: E402


class StreamSettingsTests(unittest.TestCase):
    def test_update_changes_strength_blending_and_quality(self):
        current = Settings.from_input({"strength": 100, "blending": 0, "preserve_expression": False})
        updated, quality = parse_settings_update({
            "type": "settings",
            "quality": "high",
            "settings": {"strength": 82, "blending": 35, "preserve_expression": False},
        }, current, "standard")
        self.assertEqual(quality, "high")
        self.assertEqual(updated.as_input(), {
            "strength": 82,
            "blending": 35,
            "preserve_expression": False,
            "max_faces": 1,
        })

    def test_partial_update_preserves_current_values(self):
        current = Settings.from_input({"strength": 60, "blending": 45, "preserve_expression": False})
        updated, quality = parse_settings_update({
            "type": "settings", "quality": "low", "settings": {"strength": 90},
        }, current, "standard")
        self.assertEqual(quality, "low")
        self.assertEqual(updated.as_input(), {
            "strength": 90,
            "blending": 45,
            "preserve_expression": False,
            "max_faces": 1,
        })

    def test_rejects_unknown_quality_without_changing_settings(self):
        with self.assertRaisesRegex(ValueError, "quality"):
            parse_settings_update({"type": "settings", "quality": "ultra", "settings": {}}, Settings(), "standard")

    def test_rejects_non_boolean_expression_preference(self):
        with self.assertRaisesRegex(ValueError, "preserve_expression"):
            Settings.from_input({"preserve_expression": "yes"})

    def test_clamps_percentages_to_engine_range(self):
        settings = Settings.from_input({"strength": 150, "blending": -20})
        self.assertEqual(settings.strength, 1.0)
        self.assertEqual(settings.blending, 0.0)

    def test_defaults_keep_the_complete_model_composite(self):
        self.assertEqual(Settings.from_input({}).as_input(), {
            "strength": 100, "blending": 0, "preserve_expression": False, "max_faces": 1,
        })

    def test_expression_control_is_explicitly_rejected_not_silently_ignored(self):
        current = Settings()
        with self.assertRaisesRegex(ValueError, "unavailable"):
            parse_settings_update({"type": "settings", "settings": {"preserve_expression": True}}, current, "standard")
        self.assertFalse(current.preserve_expression)
        self.assertEqual(current.strength, 1.0)


if __name__ == "__main__":
    unittest.main()
