# Job resource selections

For monthly extensions and crane or worker replacements that retain earlier assignments, see [Monthly jobs](monthly-jobs.md).

Click or focus **Search workers by name** or **Search vehicles by registration number** to open a scrollable dropdown. Typing filters workers by name or vehicles by registration number; click choices to select or remove multiple resources while keeping the dropdown open. Arrow keys move through the results and Enter toggles a choice. Escape, Tab, or clicking outside closes the dropdown and preserves selections. Selected names or registration numbers remain visible below the search field.

Show more loads further results inside the dropdown.

The vehicle dropdown accepts multiple selections in one field. Up to 30 workers and 30 registered vehicles may be assigned. All existing assignments reopen in their respective dropdowns.

Required job fields have a red asterisk before their label. The date format remains visible in the date input placeholder; dates still accept typing and calendar selection. Date validation errors appear below the input when needed.

**Others** appears below the **Selected** summary for both workers and vehicles. It is an alternative to the registered selections for each category. Selecting it clears that category's registered selections, fills its disabled search field with **Others**, and offers an optional details field (up to 2,000 characters). A scheduled job must have dates and either registered selections or Others for both workers and vehicles. Other workers can be combined with registered vehicles, and registered workers with Other vehicles.

Only registered selections receive availability checks and reservations. Others does not create directory entries or reservations for unnamed resources. It cannot be used to remove a registered assignment with running work. Choice changes require scheduling permission, use version checks, and are audited in the job transaction. Existing clients omitting the new fields preserve them when editing an existing job.

Migration **015_job_other_assignments.sql** adds the two choice flags and details fields. Existing jobs, assignments, snapshots and reservations are preserved. Take a verified backup and apply pending migrations before using this feature in an existing environment.
