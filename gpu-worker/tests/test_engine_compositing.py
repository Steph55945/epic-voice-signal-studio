"""Exercise the actual engine/configuration path without downloading models or using a GPU."""
import os
import sys
import unittest
from types import SimpleNamespace
from unittest.mock import Mock

import numpy as np

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
from engine import FaceEngine, FaceTracker
from stream_settings import Settings, parse_settings_update


class EngineCompositingTests(unittest.TestCase):
    def setUp(self):
        self.original = np.full((100, 80, 3), 20, dtype=np.uint8)
        self.composite = self.original.copy()
        self.composite[20:80, 20:60] = 220
        self.face = SimpleNamespace(bbox=np.array([20, 20, 60, 80]), kps=np.array([[30, 35], [50, 35], [40, 50], [30, 65], [50, 65]]), normed_embedding=np.ones(4) / 2)
        self.engine = FaceEngine.__new__(FaceEngine)
        self.engine.detect = Mock(return_value=[self.face])
        self.engine.swapper = SimpleNamespace(get=Mock(return_value=self.composite))
        self.source = object()

    def test_defaults_return_exact_model_pasteback_and_keep_landmarks(self):
        result, count = self.engine.swap(self.original, self.source, FaceTracker(), Settings())
        self.assertIs(result, self.composite)
        self.assertEqual(count, 1)
        self.engine.swapper.get.assert_called_once_with(self.original, self.face, self.source, paste_back=True)

    def test_live_settings_reach_real_engine_pixels_once(self):
        settings, quality = parse_settings_update({"type": "settings", "quality": "high", "settings": {"strength": 50, "blending": 100, "preserve_expression": False}}, Settings(), "standard")
        result, count = self.engine.swap(self.original, self.source, FaceTracker(), settings)
        self.assertEqual(quality, "high")
        self.assertEqual(count, 1)
        self.assertEqual(int(result[50, 40, 0]), 120)  # Not 70: no second strength mix.
        self.assertEqual(int(result[20, 40, 0]), 20)
        self.assertGreater(int(result[22, 40, 0]), 20)
        self.assertLess(int(result[22, 40, 0]), 120)
        np.testing.assert_array_equal(result[:20], self.original[:20])
        np.testing.assert_array_equal(result[:, :20], self.original[:, :20])

    def test_no_detected_face_never_reports_a_transformation(self):
        self.engine.detect.return_value = []
        result, count = self.engine.swap(self.original, self.source, FaceTracker(), Settings())
        self.assertIs(result, self.original)
        self.assertEqual(count, 0)
        self.engine.swapper.get.assert_not_called()


if __name__ == "__main__":
    unittest.main()