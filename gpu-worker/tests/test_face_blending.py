import os
import sys
import unittest
import cv2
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
        swapped = original.copy()
        swapped[2:18, 2:18] = 220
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

    def test_strength_is_one_attenuation_of_the_model_composite(self):
        original = np.full((40, 40, 3), 20, dtype=np.uint8)
        swapped = original.copy()
        swapped[8:32, 8:32] = 220
        for strength, expected in [(0, 20), (0.25, 70), (0.5, 120), (1, 220)]:
            with self.subTest(strength=strength):
                result = blend_face_edges(original, swapped, [[8, 8, 32, 32]], 0, strength)
                self.assertEqual(int(result[20, 20, 0]), expected)
                np.testing.assert_array_equal(result[:8], original[:8])

    def test_aligned_face_contour_not_box_controls_edges_and_background(self):
        rng = np.random.default_rng(7)
        original = rng.integers(0, 100, (100, 80, 3), dtype=np.uint8)
        support = np.zeros((100, 80), dtype=np.uint8)
        cv2.ellipse(support, (40, 50), (20, 34), 25, 0, 360, 1, -1)
        swapped = original.copy()
        swapped[support == 1] += 100
        # Intentionally tight bbox: must not chop the model's aligned forehead/jaw.
        result = blend_face_edges(original, swapped, [[28, 30, 52, 70]], 0.5)
        np.testing.assert_array_equal(result[support == 0], original[support == 0])
        np.testing.assert_array_equal(result[45:55, 35:45], swapped[45:55, 35:45])
        self.assertTrue(np.any(result[:30] != original[:30]))
        self.assertTrue(np.any(result[70:] != original[70:]))
        difference = result.astype(int) - original.astype(int)
        self.assertTrue(np.any((difference > 0) & (difference < 100)))

    def test_unchanged_skin_detail_hole_does_not_create_internal_seam(self):
        original = np.zeros((60, 60, 3), dtype=np.uint8)
        swapped = original.copy()
        swapped[5:55, 5:55] = 200
        swapped[30, 30] = 0
        result = blend_face_edges(original, swapped, [[5, 5, 55, 55]], 1)
        self.assertEqual(int(result[30, 31, 0]), 200)
        self.assertEqual(int(result[30, 30, 0]), 0)

    def test_multiple_faces_and_portrait_dimensions_preserve_background(self):
        original = np.full((1280, 720, 3), 30, dtype=np.uint8)
        swapped = original.copy()
        swapped[100:200, 100:200] = 200
        swapped[500:700, 400:600] = 180
        result = blend_face_edges(original, swapped, [[100, 100, 200, 200], [400, 500, 600, 700]], 1, 0.5)
        self.assertEqual(result.shape, (1280, 720, 3))
        np.testing.assert_array_equal(result[np.all(swapped == original, axis=2)], original[np.all(swapped == original, axis=2)])
        self.assertEqual(int(result[150, 150, 0]), 115)
        self.assertEqual(int(result[600, 500, 0]), 105)

    def test_no_faces_or_no_changed_pixels_is_safe(self):
        original = np.zeros((20, 20, 3), dtype=np.uint8)
        np.testing.assert_array_equal(blend_face_edges(original, original.copy(), [], 1), original)

    def test_rejects_mismatched_frame_dimensions(self):
        with self.assertRaisesRegex(ValueError, "matching"):
            blend_face_edges(np.zeros((10, 10, 3), np.uint8), np.zeros((20, 10, 3), np.uint8), [], 1)

if __name__ == "__main__":
    unittest.main()
