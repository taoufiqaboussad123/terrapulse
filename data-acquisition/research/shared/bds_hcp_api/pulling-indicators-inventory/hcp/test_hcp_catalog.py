import json
from argparse import Namespace
from pathlib import Path
import threading
import tempfile
import unittest
from urllib.error import URLError
from unittest import mock

import hcp_catalog


class StubResponse:
    def __init__(self, body):
        self.body = body

    def __enter__(self):
        return self

    def __exit__(self, exc_type, exc_value, traceback):
        return False

    def getcode(self):
        return 200

    def read(self):
        return self.body


class HcpCatalogTests(unittest.TestCase):
    def test_fetch_runs_codes_concurrently(self):
        barrier = threading.Barrier(2)
        with tempfile.TemporaryDirectory() as temporary:
            args = Namespace(
                codes=["I1", "I2"],
                archive_dir=Path(temporary),
                timeout=1,
                attempts=1,
                retry_delay=0,
                refresh=False,
                workers=2,
            )
            manifest = {"records": {}}

            def fake_fetch_one(**kwargs):
                barrier.wait(timeout=3)
                return {"code": kwargs["code"], "outcome": "downloaded"}

            with mock.patch.object(
                hcp_catalog,
                "load_catalog",
                return_value=({"I1": {}, "I2": {}}, 2),
            ):
                with mock.patch.object(
                    hcp_catalog, "load_manifest", return_value=manifest
                ):
                    with mock.patch.object(
                        hcp_catalog, "fetch_one", side_effect=fake_fetch_one
                    ):
                        result = hcp_catalog.run_fetch(args)

            self.assertEqual(result, 0)

    def test_i4166_fixture_coverage_is_interpreted(self):
        fixture_path = Path(__file__).with_name("output_I4166.json")
        if not fixture_path.is_file():
            self.skipTest("Optional local I4166 source snapshot is unavailable")
        code, payload, _, problem = hcp_catalog.load_fixture(fixture_path)

        self.assertEqual(code, "I4166")
        self.assertIsNone(problem)
        self.assertIsNotNone(payload)
        coverage = hcp_catalog.make_coverage(payload)
        self.assertEqual(len(payload["periods"]), 113)
        self.assertEqual(len(payload["dimensions"]), 2)
        self.assertEqual(coverage["data_entry_count"], 310072)
        self.assertEqual(coverage["observed_period_count"], 113)
        self.assertEqual(coverage["interpreted_entry_count"], 310072)
        self.assertEqual(coverage["uninterpreted_entry_count"], 0)
        self.assertEqual(
            hcp_catalog.output_format(payload, coverage)["example"],
            {
                "key": "962.986_2024M8",
                "entry": {"value": "108.6", "footNote": None},
            },
        )

    def test_period_only_keys_are_interpreted_for_dimensionless_indicators(self):
        payload = {
            "periods": ["2007", "2008"],
            "dimensions": [],
            "data": {
                "2007": {"value": "12.5", "footNote": None},
                "2008": {"value": None, "footNote": "provisoire"},
            },
        }

        coverage = hcp_catalog.make_coverage(payload)

        self.assertEqual(coverage["interpreted_entry_count"], 2)
        self.assertEqual(coverage["observed_key_pattern_counts"], {"period_only": 2})
        self.assertEqual(coverage["value_null_count"], 1)
        self.assertEqual(coverage["distinct_footnotes"], [None, "provisoire"])
        self.assertEqual(
            hcp_catalog.output_format(payload, coverage)["status"],
            "interpreted_keyed_data_map",
        )

    def test_failed_refresh_preserves_a_valid_archive(self):
        with tempfile.TemporaryDirectory() as temporary:
            archive_dir = Path(temporary)
            archive_path = archive_dir / "I1587.json"
            original = (
                b'{"code":"I1587","data":{"2007":{"value":"1","footNote":null}}}'
            )
            archive_path.write_bytes(original)
            manifest = {"schema_version": 1, "records": {}}
            manifest_path = archive_dir / "manifest.json"

            with mock.patch.object(
                hcp_catalog, "urlopen", side_effect=URLError("offline")
            ):
                result = hcp_catalog.fetch_one(
                    code="I1587",
                    archive_dir=archive_dir,
                    manifest_path=manifest_path,
                    manifest=manifest,
                    timeout=1,
                    attempts=1,
                    retry_delay=0,
                    refresh=True,
                )

            self.assertEqual(result["outcome"], "failed")
            self.assertTrue(result["archive_available"])
            self.assertEqual(archive_path.read_bytes(), original)
            self.assertEqual(result["archive"]["bytes"], len(original))
            self.assertEqual(
                json.loads(manifest_path.read_text(encoding="utf-8"))["records"][
                    "I1587"
                ]["outcome"],
                "failed",
            )

    def test_code_mismatch_is_preserved_as_unexpected_not_archived(self):
        with tempfile.TemporaryDirectory() as temporary:
            archive_dir = Path(temporary)
            body = json.dumps(
                {"code": "I9999", "data": {"2007": {"value": "1"}}}
            ).encode("utf-8")
            manifest = {"schema_version": 1, "records": {}}

            with mock.patch.object(
                hcp_catalog, "urlopen", return_value=StubResponse(body)
            ):
                result = hcp_catalog.fetch_one(
                    code="I1587",
                    archive_dir=archive_dir,
                    manifest_path=archive_dir / "manifest.json",
                    manifest=manifest,
                    timeout=1,
                    attempts=1,
                    retry_delay=0,
                    refresh=False,
                )

            self.assertEqual(result["outcome"], "code_mismatch")
            self.assertFalse((archive_dir / "I1587.json").exists())
            unexpected = Path(result["unexpected_response_path"])
            self.assertEqual(unexpected.read_bytes(), body)


if __name__ == "__main__":
    unittest.main()
