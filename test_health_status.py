import unittest
from workflow_status import stage_history
class StageHistoryTests(unittest.TestCase):
    def test_stage_success_survives_failure_and_rollover(self):
        old={"slots":{"daily|2026-12-28T16:45":{"generated_at":"2026-12-28T17:00:00+05:30","slot":"2026-12-28T16:45","mode":"daily","stages":{"prices":"success","momentum":"success"},"run_id":"12"}}}
        result=stage_history(old,{"generated_at":"2026-12-29T17:00:00+05:30","mode":"daily","stages":{"prices":"failure","momentum":"skipped"},"run_id":"13"})
        self.assertEqual(result["prices"]["attempt"]["outcome"],"failure")
        self.assertEqual(result["prices"]["success"]["run_id"],"12")
        self.assertEqual(result["momentum"]["attempt"]["run_id"],"12")
        next_result=stage_history({"stage_history":result},{"generated_at":"2026-12-31T17:00:00+05:30","stages":{"analysis":"success","prices":"skipped"}})
        self.assertEqual(next_result["prices"],result["prices"])
        self.assertEqual(next_result["analysis"]["success"]["outcome"],"success")
    def test_bad_or_skipped_records_not_successes(self):
        self.assertEqual(stage_history({},{"generated_at":"bad","stages":{"prices":"success"}}),{})
        self.assertEqual(stage_history({},{"generated_at":"2026-12-31T17:00:00+05:30","stages":{"prices":"skipped"}}),{})
if __name__=="__main__":unittest.main()
