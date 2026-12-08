"""Offline spatial and end-to-end candidate checks."""
import argparse
import json
from pathlib import Path
import tempfile
import unittest

import pyarrow as pa
import pyarrow.parquet as pq
import shapely

from build_buildings import assign, prepare


class BuildingsTests(unittest.TestCase):
    def test_assignment_and_shared_border(self):
        boundaries = [shapely.box(0, 0, 1, 1), shapely.box(1, 0, 2, 1)]
        buildings = [shapely.box(.2, .2, .4, .4), shapely.box(.9, .2, 1.1, .4), shapely.box(3, 3, 4, 4)]
        assigned, matches = assign(buildings, boundaries)
        self.assertEqual(assigned.tolist(), [0, -1, -1])
        self.assertEqual(matches.tolist(), [1, 2, 0])

    def test_candidate_and_failed_rerun_preserve_output(self):
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary)
            raw = root / 'raw.parquet'
            pq.write_table(pa.Table.from_pylist([
                dict(id='b1', geometry=shapely.to_wkb(shapely.box(.2, .2, .4, .4)), sources=None),
                dict(id='outside', geometry=shapely.to_wkb(shapely.box(3, 3, 4, 4)), sources=None),
            ]), raw)
            (root / 'admin_boundaries.geoparquet').write_bytes(b'test boundary fingerprint')
            args = argparse.Namespace(release='2026-11-18.0', geography=root, output=root / 'output')
            prepare(args, raw, {}, [dict(geo_id='p1')], [shapely.box(0, 0, 1, 1)], 'fixture')
            candidate = next(args.output.iterdir())
            data = pq.read_table(candidate / 'building_footprints.geoparquet')
            self.assertEqual(data.num_rows, 1)
            self.assertEqual(data['sources_json'].to_pylist(), [None])
            manifest = json.loads((candidate / 'manifest.json').read_text())
            self.assertEqual(manifest['audit']['outside'], 1)
            original = (candidate / 'building_footprints.geoparquet').read_bytes()
            with self.assertRaises(ValueError):
                prepare(args, raw, {}, [dict(geo_id='p1')], [shapely.box(0, 0, 1, 1)], 'fixture')
            self.assertEqual(original, (candidate / 'building_footprints.geoparquet').read_bytes())


if __name__ == '__main__':
    unittest.main()
