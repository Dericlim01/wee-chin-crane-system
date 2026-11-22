# Office Overview

The clerk's Overview opens with tomorrow's scheduled jobs in Malaysia time. Administrators and supervisors with the relevant viewing permissions use the same dashboard. Other accounts keep the existing welcome page.

- **Tomorrow's jobs** opens the next day's agenda. The calendar supports month navigation and selecting any date, with shortcuts for Today and Tomorrow.
- Calendar counts include every scheduled job overlapping that day, including overnight work and ongoing monthly hires. Drafts and cancelled bookings are excluded. A booking that ends at midnight does not occupy the next day.
- The daily agenda shows the site, assigned cranes and workers, and links to the existing job detail. Monthly assignments reflect the selected date, including both periods if resources change during that day. Ten jobs are shown per page, with full counts and pagination.
- **Expiring soon** shows current required document terms expiring today or within the next 30 days for active vehicles. **Overdue** is separate. Archived vehicles, superseded terms and documents marked not applicable are excluded. Five documents are shown per page, earliest expiry first. Each row opens its document detail.
- Documents without a recorded expiry remain in the document register. The dashboard does not establish vehicle compliance or change the existing 14-day/7-day reminder rules.

The read-only `/api/overview` endpoint checks `app.access`, then independently gates jobs with `jobs.all` and documents with both `vehicles.read` and `documents.read`. It returns no job data or document data for a section the account cannot access. Counts and lists come from one consistent database snapshot. Dates, paging and document views are validated on the server.

The dashboard has manual refresh, loading/error/empty states and responsive desktop/phone layouts. A failed refresh labels any retained data as the last loaded overview. It supports daily jobs on the migration 015 schema and uses monthly assignment timelines when migration 016 is installed. It does not apply migrations or modify company data.
