# QA harness

The scripts behind `docs/SUBAH_QA_TEST_CASES.md` and `docs/SUBAH_END_TO_END_QA_REPORT.pdf`. They run against the local stack, which must be up first: the API on :5001 seeded with `npm run seed:demo`, the admin panel on :5173, and the release APK installed on `emulator-5554`. They use demo credentials only.

```bash
npm i                                  # puppeteer-core (uses the system Google Chrome)
python3 qa_api.py                      # API regression (CUT-* expect the time to be after 12:00 IST)
node qa_web.mjs                        # admin panel UI
python3 qa_mobile_consumer.py          # consumer app UI (MOB-01..11, 22)
python3 qa_mobile_2.py rider|lockout   # rider app UI (MOB-15..20) / lockout (MOB-21)
python3 qa_mobile_2.py cutoff          # MOB-12..14: set the order cutoff to 12:00 first, run after 12:00 IST
python3 gen_report.py && node pdf.mjs ../../docs/SUBAH_END_TO_END_QA_REPORT.pdf
```

Re-seed between suites: several of them change data. `gen_report.py` also reads `vitest.json`, `flutter_tests.json` and the `logs/` folder, which are produced by the regression run (see the report).
