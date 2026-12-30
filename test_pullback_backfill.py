import unittest
from datetime import date
from pullback_refresh import plan_chunks,completed
class TestBackfill(unittest.TestCase):
    def test_chunks(self):
        jobs=plan_chunks([{"key":"A","from":"2025-12-01","to":"2026-12-31"}],date(2026,12,30))
        self.assertEqual(jobs[0][1],"2025-12-01")
        self.assertEqual(jobs[-1][2],"2026-12-29")
        for _,start,end in jobs:
            self.assertLessEqual((date.fromisoformat(end)-date.fromisoformat(start)).days,79)
    def test_completed_overlapping(self):
        checked={"A":["2025-12-01/2026-01-05","2026-01-06/2026-02-01"]}
        self.assertTrue(completed(checked,("A","2026-01-01","2026-01-31")))
        self.assertFalse(completed(checked,("A","2026-01-01","2026-02-02")))
        self.assertFalse(completed({"A":["2026-01-01/2026-01-04","2026-01-06/2026-01-31"]},("A","2026-01-01","2026-01-31")))
if __name__=="__main__":unittest.main()
