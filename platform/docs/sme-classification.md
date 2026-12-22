# Turnover-based SME classification

Display help only (`src/lib/sme-class.ts`, shown beside "yearly sales" in Find help). Reference: SME Corp. Malaysia, "Guideline for SME Definition", March 2024 (owner decision).
Manufacturing: Micro < RM300,000; Small RM300,000 to < RM15 million; Medium RM15 million to RM50 million. Services and other sectors: Micro < RM300,000; Small RM300,000 to < RM3 million; Medium RM3 million to RM20 million.
Employee counts are not collected, so the label is always "Turnover-based SME classification". Above the Medium ceiling shows neutral text only; it is never stored, never an ineligibility flag and never read by matching or scoring.
The SME Corp site returned 403 to automated fetch: re-check the figures against the PDF before release.
