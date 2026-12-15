# Staff user guide

**Monthly Summary** opens first. Pick a month to see attendance and totals next to the weekly collections. The sheet scales to fit the window. Choose **Screenshot view** for a clean capture and press **Escape** to return. Select an imported date to open its Daily Report, or choose **Record donation** to enter a collection. **More** contains the detailed summary, exports and other tools.

Use **Customize** to show all calendar dates, add an individual reporting date, choose reporting columns or create a text column for entries such as event notes. Save the layout, then select a custom cell to enter text. The workspace stores the layout and custom entries with its backup. Extra dates and text columns leave attendance and donation totals unchanged.

Type directly into **New IB**, **New OB** or a donation amount. Press **Enter** or leave the cell to save. Press **Escape** to cancel an edit. On imported attendance dates, clearing a New IB or New OB cell restores its calculated count. In donations, enter `0.00` for a recorded zero or clear the amount to mark it as unrecorded. To change individual entries on a date with multiple donations, select the combined amount to open **Cafe & Donations**.

## Import and verify attendance

1. Open **Import Data** and choose the XLSX or CSV export. You can also paste Excel rows with headers.
2. Confirm the worksheet, header row and actual activity date for every file. Register Date is shown as a reference. If a file contains an actual activity date column, confirm that explicitly and select it for grouping.
3. Review mappings, excluded statuses and possible duplicate rows. The preview summarises the queued rows. Existing records and earlier annual participation observations can change final saved KPIs.
4. If the date already exists, choose **Replace** to remove the displayed number of records or **Append** for additional activity records. Replacement applies to all attendance batches on that date, including separate assessment or cafe files. Check that the replacement contains the complete date before saving.
5. Save and open the daily report. Under Import History, **View details** shows a batch and its mappings. **Delete saved batch** removes that batch. Replacing an import or saving a correction recalculates affected views.

## Report to management

Open **Daily Report**, choose the activity date, reporting month and cutoff, and check programme and collection figures. Save prepared-by and management observations if needed. Keep identifying details out of free-text notes. Use **Print / Save as PDF** for landscape (full report) or portrait (daily snapshot), or download PNG, Excel or standalone HTML. Browser print settings control headers, footers and page numbering. Choose **More → Detailed Summary & Export** for date-range Excel exports and local attendance details.

## Donations, quality and backup

- Open **Cafe & Donations** and add a collection. Use **Cafe donation** for normal donations. Enter an amount of `0.00` for a recorded zero and use a tracking status for unavailable information.
- Open **Data Quality** and select the reporting period to review. Review issues or save separate corrections against source rows. Compare optional historical member lists with attendance. The **Unique Seniors** page can link verified historical name-only identities to existing IDs.
- In **Settings**, confirm working days and imported calendar dates. Calendar CSV accepts `Date,Type,Description` and dates in `YYYY-MM-DD`. Weekly recurrence is available for manually created exceptions.
- In **Settings**, enter a backup password and select **Create backup**. To restore, enter the password, select the file and verify the preview before confirming replacement.
- **Load Demo Data** uses a separate workspace. **Exit demo mode** returns to production.

