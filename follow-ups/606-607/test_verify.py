"""One saved-data replay and altered copies as negative controls."""
import unittest
from unittest.mock import patch

from collect import rpc
from verify import compare, saved, verify


class TimelineTests(unittest.TestCase):
    def setUp(self):
        self.data = saved()
        self.rows = self.data["primary"]["rows"]

    def test_snapshot(self):
        runs, intervals = verify(self.data)
        self.assertEqual([(r[0], r[2] - r[1] + 1) for r in runs],
                         [(604, 139), (606, 140), (607, 2)])
        self.assertEqual(intervals, ["7:35:55", "7:17:38"])

    def test_direct_jump_if_both_sources_were_relabelled(self):
        for node in ("primary", "crosscheck"):
            for row in self.data[node]["rows"]:
                if row[4] == 606:
                    row[4:] = self.rows[-1][4:]
        with self.assertRaisesRegex(ValueError, "interval"):
            verify(self.data)

    def test_interior_gap(self):
        self.rows.pop(158)
        with self.assertRaisesRegex(ValueError, "incomplete"):
            verify(self.data)

    def test_wrong_parent(self):
        self.rows[170][2] = self.rows[0][1]
        with self.assertRaisesRegex(ValueError, "continuity"):
            verify(self.data)

    def test_changed_code_same_spec(self):
        self.rows[200][5] = self.rows[0][5]
        with self.assertRaisesRegex(ValueError, "code changed"):
            verify(self.data)

    def test_disagreeing_secondary(self):
        self.data["crosscheck"]["rows"][2][4] = 607
        with self.assertRaisesRegex(ValueError, "secondary"):
            verify(self.data)

    def test_wrong_code(self):
        self.data["code"]["9834082"]["blake2b256"] = self.rows[-1][5]
        with self.assertRaisesRegex(ValueError, "code hash"):
            verify(self.data)

    def test_wrong_tag(self):
        self.data["github"]["releases"][0]["commit"] = "0" * 40
        with self.assertRaisesRegex(ValueError, "tag / PR"):
            verify(self.data)

    def test_wrong_release_time(self):
        self.data["github"]["releases"][1]["published_at"] = "2026-12-30T18:22:39Z"
        with self.assertRaisesRegex(ValueError, "intervals"):
            verify(self.data)

    def test_wrong_pin(self):
        self.data["github"]["releases"][0]["risc0-zkvm"] = ["3.2.0"]
        with self.assertRaisesRegex(ValueError, "lockfile"):
            verify(self.data)

    def test_changed_lock_bytes(self):
        self.data["github"]["releases"][1]["lock_sha256"] = "a" * 64
        with self.assertRaisesRegex(ValueError, "github changed"):
            compare(saved(), self.data)

    def test_incomplete_reply(self):
        with patch("collect.read", return_value=b"[]"):
            with self.assertRaisesRegex(ValueError, "batch count"):
                rpc("unused", [("chain_getBlockHash", [9834082])])


if __name__ == "__main__":
    unittest.main()
