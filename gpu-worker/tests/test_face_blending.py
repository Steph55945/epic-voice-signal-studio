import os
import sys
import unittest
import numpy as np
sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
from face_blending import blend_face_edges

class FaceBlendingTests(unittest.TestCase):
    def test_zero_blending_preserves_real_swap(self):
        original = np.zeros((20, 20, 3), dtype=np.uint8)
        swapped = np.full_like(original, 200)
        self.assertIs(blend_face_edges(original, swapped, [[2, 2, 18, 18]], 0), swapped)

    def test_full_blending_softens_edges_but_preserves_center(self):
        original = np.full((20, 20, 3), 20, dtype=np.uint8)
        swapped = np.full_like(original, 220)
        result = blend_face_edges(original, swapped, [[2, 2, 18, 18]], 1)
        self.assertEqual(int(result[10, 10, 0]), 220)
        self.assertEqual(int(result[2, 10, 0]), 20)
        self.assertGreater(int(result[3, 10, 0]), 20)
        self.assertLess(int(result[3, 10, 0]), 220)
        self.assertEqual(int(result[0, 0, 0]), 20)

    def test_slider_value_changes_actual_pixels(self):
        original = np.zeros((40, 40, 3), dtype=np.uint8)
        swapped = np.full_like(original, 200)
        boxes = [[0, 0, 40, 40]]
        low = blend_face_edges(original, swapped, boxes, 0.25)
        high = blend_face_edges(original, swapped, boxes, 1)
        self.assertGreater(int(low[2, 20, 0]), int(high[2, 20, 0]))

if __name__ == "__main__":
    unittest.main()
