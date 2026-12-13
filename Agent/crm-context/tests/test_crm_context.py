"""Unit tests for the persistent crm-context operation memory (no Django/nanobot).

Run: python -m unittest discover -s Agent/crm-context/tests -v
"""

import os
import shutil
import sys
import tempfile
import threading
import unittest
from pathlib import Path

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from config import DEFAULT_HOT_N, load_config  # noqa: E402
from document import (  # noqa: E402
    doc_paths,
    format_entry,
    parse_operations,
    read_operations,
    validate_identifier,
)
from store import append_operation, consolidate  # noqa: E402


class DummySettings:
    AGENT_OP_CONTEXT_ENABLED = True
    AGENT_OP_CONTEXT_STORE_ROOT = ""
    AGENT_OP_CONTEXT_HOT_N = 5
    AGENT_OP_CONTEXT_ARCHIVE_SCHEDULE = "weekly"


class ConfigTests(unittest.TestCase):
    def test_defaults(self):
        c = load_config(object())
        self.assertFalse(c.enabled)
        self.assertEqual(c.hot_n, DEFAULT_HOT_N)
        self.assertEqual(c.archive_schedule, "daily")

    def test_injected_settings(self):
        c = load_config(DummySettings())
        self.assertTrue(c.enabled)
        self.assertEqual(c.hot_n, 5)
        self.assertEqual(c.archive_schedule, "weekly")

    def test_invalid_n_falls_back(self):
        class Bad:
            AGENT_OP_CONTEXT_ENABLED = True
            AGENT_OP_CONTEXT_HOT_N = -3

        self.assertEqual(load_config(Bad()).hot_n, DEFAULT_HOT_N)


class PathGuardTests(unittest.TestCase):
    def test_valid_ids(self):
        p, archive = doc_paths(Path("/s"), "u-1", "o_2")
        self.assertEqual(p, Path("/s/u-1/o_2/operations.md"))
        self.assertEqual(archive, Path("/s/u-1/o_2/archive"))

    def test_traversal_rejected(self):
        for bad in ("../etc", "a/b", "..", "", "a.b"):
            with self.assertRaises(ValueError):
                validate_identifier(bad, "uid")


class FormatTests(unittest.TestCase):
    def test_entry_zh(self):
        line = format_entry({
            "action": "UPDATE", "entity_type": "Lead", "entity_id": "abc",
            "entity_name": "3456互娱", "created_at": "2026-12-12 02:20",
        }, "zh")
        self.assertIn("更新", line)
        self.assertIn("线索", line)
        self.assertIn("3456互娱", line)
        self.assertIn("abc", line)

    def test_entry_raw_passthrough(self):
        self.assertEqual(format_entry({"_raw": "[t] X"}, "zh"), "[t] X")


class AppendConsolidateTests(unittest.TestCase):
    def setUp(self):
        self.root = Path(tempfile.mkdtemp())

    def tearDown(self):
        shutil.rmtree(self.root, ignore_errors=True)

    def _entry(self, i):
        return {"action": "UPDATE", "entity_type": "Lead", "entity_id": str(i),
                "entity_name": f"lead-{i}", "created_at": "2026-12-12 02:20"}

    def test_append_creates_document(self):
        self.assertTrue(append_operation(self.root, "u1", "o1", self._entry(1)))
        text = read_operations(self.root, "u1", "o1")
        self.assertIn("lead-1", text)
        self.assertIn("更新", text)

    def test_separate_user_org(self):
        append_operation(self.root, "u1", "o1", self._entry(1))
        append_operation(self.root, "u1", "o2", self._entry(2))
        append_operation(self.root, "u2", "o1", self._entry(3))
        self.assertIn("lead-1", read_operations(self.root, "u1", "o1"))
        self.assertIn("lead-2", read_operations(self.root, "u1", "o2"))
        self.assertIn("lead-3", read_operations(self.root, "u2", "o1"))
        self.assertNotIn("lead-2", read_operations(self.root, "u1", "o1"))

    def test_concurrent_appends_all_present(self):
        def worker(i):
            append_operation(self.root, "cu", "co", self._entry(i))

        threads = [threading.Thread(target=worker, args=(i,)) for i in range(20)]
        for t in threads:
            t.start()
        for t in threads:
            t.join()
        text = read_operations(self.root, "cu", "co")
        for i in range(20):
            self.assertIn(f"lead-{i}", text)
        self.assertEqual(len(parse_operations(text.splitlines())), 20)
        self.assertNotIn("暂无操作记录", text)

    def test_consolidate_keeps_hot_and_archives(self):
        for i in range(60):
            append_operation(self.root, "u", "o", self._entry(i))
        self.assertEqual(len(parse_operations(read_operations(self.root, "u", "o").splitlines())), 60)
        self.assertTrue(consolidate(self.root, "u", "o", 50))
        text = read_operations(self.root, "u", "o")
        self.assertEqual(len(parse_operations(text.splitlines())), 50)
        archives = list((self.root / "u" / "o" / "archive").iterdir())
        self.assertEqual(len(archives), 1)
        self.assertIn("lead-0", archives[0].read_text(encoding="utf-8"))

    def test_consolidate_idempotent(self):
        for i in range(3):
            append_operation(self.root, "u", "o", self._entry(i))
        self.assertFalse(consolidate(self.root, "u", "o", 50))

    def test_missing_document_reads_empty(self):
        self.assertEqual(read_operations(self.root, "ghost", "o"), "")


if __name__ == "__main__":
    unittest.main()
