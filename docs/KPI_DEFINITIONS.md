# KPI definitions

| Measure | Calculation |
| --- | --- |
| Programmes | Distinct normalised activity names per activity date, summed across dates. |
| Attendances | Saved rows marked Attended in programme KPI categories. Each qualifying row counts once. |
| Unique seniors | Distinct effective member keys in qualifying rows. Rows with missing identity contribute to attendance counts but cannot contribute to unique figures. |
| IB and OB | Any valid Yes in the period is IB. Otherwise any valid No is OB. Unknown means no valid status. Is Client is the default. |
| Male and minority | Latest valid gender and known race in the selected period. Minority is any configured known canonical race other than Chinese. |
| Inactive | Highest valid AAP count at or below threshold, initially 2. For ranges crossing years, use each member’s latest observed calendar year in the range. No valid AAP value in that year means unknown. |
| New IB and New OB | Earliest attended qualifying programme observation of AAP = 1 with known IB/OB status for each distinct member and calendar year. A manual adjustment substitutes the count for that date in every reporting period that includes it. |
| Assessment and cafe | Distinct assessed or cafe participants across the period by default. Settings can use summed daily unique participants. Attendance entries are shown separately. |
| Shares | Category count divided by every unique programme senior. A zero denominator or wholly unknown source field displays N/A. Known race coverage is shown separately. |

Verify these defaults with centre staff before organisational use.

- The first reporting window is May–December 2026. The date range and KPI definitions can be changed in Settings.
- SPPB, Tanita, Courtyard Cafe and generic assessment names take precedence over regular GLOW programmes. Unmatched names stay unclassified pending a staff rule. Exact custom rules override contains rules. A reliable session identifier was not supplied.
- Name-only identity is a fallback and cannot distinguish two people sharing a name. Different IDs stay distinct. A manual verified mapping can link name-only history to an ID. The composite `Name/Member ID` header is treated as the exported identifier as a whole. Verify whether any additional real export formats use a different convention.
- For same-day source ties, records are ordered by source row and then stored record identifier. Treat contradictory first participation, race and gender observations as review items. If one date includes differing AAP counts, the quality check compares those values with earlier dates in the same year.
- Missing uploads display a dash, while a confirmed No Activities date can contribute zero. Recorded weekend attendance is included. Future dates do not produce missing-upload warnings. Monthly weeks begin Monday and the first partial week counts as week 1.
- Donations use the `Donation` collection category (legacy `Cafe donation` entries still count). Combined totals include other recorded collections. An actual zero and an unavailable amount stay distinct.
- Monthly attendance, percentages and collections cover the selected month through the Singapore reporting date. The worksheet's overall row uses the configured cumulative start and ends at the earliest of the configured cumulative end, the selected month end or the reporting date. Monthly and overall unique counts are calculated independently.
- A row with attendance and wholly unavailable demographic or AAP information shows N/A for that metric. Excel leaves the corresponding value cell empty. Known values yielding zero still export as numeric zero.
- Calendar-date text in `D/M/YYYY` is read as day/month/year. Verify the confirmed activity-date column before using bulk grouping.

