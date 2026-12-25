import unittest

from frames import HEIGHT, WIDTH, judge


def frame(background, ink=None, columns=range(WIDTH)):
    """A plain frame, with every fifth row carrying text-like pixels in the given columns."""
    pixels = bytearray([background]) * (WIDTH * HEIGHT)
    if ink is not None:
        for y in range(0, HEIGHT, 5):
            for x in columns:
                if x % 3 == 0:
                    pixels[y * WIDTH + x] = ink
    return bytes(pixels)


class JudgeTest(unittest.TestCase):
    def test_rendered_screens_pass(self):
        self.assertIsNone(judge(frame(255, 120), "light"))
        self.assertIsNone(judge(frame(0, 160), "dark"))

    def test_blank_screens_fail(self):
        self.assertIn("blank", judge(frame(255), "light"))
        self.assertIn("blank", judge(frame(0), "dark"))

    def test_white_flash_in_dark_mode_fails(self):
        self.assertEqual(judge(frame(255, 0), "dark"), "bright")

    def test_half_blank_screen_during_slide_fails(self):
        self.assertEqual(judge(frame(255, 120, range(0, WIDTH // 2)), "light"), "blank right half")


if __name__ == "__main__":
    unittest.main()
