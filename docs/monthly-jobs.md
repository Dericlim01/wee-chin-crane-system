# Monthly jobs

Use one **Jobs** list for daily and monthly hires. Create a job once, then manage its hire dates, cranes, workers, replacements and extensions inside that same job. There is no separate Bookings/Actual work switch.

Set the register's **Hire type** filter to **Monthly** to focus on monthly bookings.

When creating a job, select **Daily / one-off** or **Monthly**. Monthly means a continuous hire with exact start and end times; it does not have to follow a calendar month. For example, book 10 September at 08:00 through 10 October at 08:00. Drafts do not reserve resources. Scheduling starts the monthly assignment timeline.

## Replace a crane or worker

Open the monthly job and select **Change crane / workers**. Enter when the change takes effect, select the complete team and vehicles that will continue, and give a reason. Existing selections are filled in, so a crane can be replaced while retaining the same workers, or workers can change while retaining the crane. **Others** also supports an external crane or team, with optional details.

A change on 15 September at 08:00 creates these periods in the same job:

| Period | Crane | Worker |
| --- | --- | --- |
| 10 September 08:00 → 15 September 08:00 | Original crane | Original operator |
| 15 September 08:00 → 10 October 08:00 | Replacement crane | Original operator |

The original assignment and its identity are retained. Its reservation ends at the change time; the incoming resources are checked and reserved for their new period. The outgoing crane can be under repair. The same crane or worker can return in a later period. Add changes in date order, after the latest period starts and before the current booking ends.

## Extend a booking

Select **Extend monthly job**, enter a later end date and time, and give a reason. The latest team and crane continue through the extension, subject to availability checks. Earlier assignment periods and the job reference stay the same. Each extension is retained in job change history with its reason, old end and new end.

Scheduled monthly dates and assignments use these controls. **Edit job** still changes customer, site, title and notes. Cancelling retains the history and releases reservations. Daily jobs keep their existing scheduling workflow.

## Actual work and the former work register

The work register records the hours actually worked, including start, finish, location, corrections and voids. It is not required for extending a booking or replacing a crane.

Each job contains an optional, collapsed **Work records** section for offices that need actual daily hours. Open it to view existing records or record completed work. It is not part of creating a job, extending a hire, or changing a crane or worker. Existing work records, reports and permissions are preserved. Recording work inside a job keeps that job selected and offers both earlier and later registered resources for historical entries. Work times must match the crane and worker effective at that time; split a work record at a replacement boundary when its resources change. Truthful early starts and late finishes use the first or last assignment and retain the existing outside-window warning.

A replacement that would invalidate recorded or running work is rejected until that work is finished or corrected. Actual work never silently rewrites booking reservations. External resources selected as Others do not create worker/vehicle directory entries or actual work identities.

Accounts that can view actual work but cannot view office jobs retain their work-register entry. Existing work detail links from reports remain usable with the required work permissions.

## Database upgrade

Migration **016_monthly_jobs.sql** adds the hire type and assignment timeline, and allows a resource to have multiple reservation periods for the same job. Existing jobs default to daily, preserving their assignments, work, reservations and cancellation state. Apply pending migrations through the normal reviewed upgrade process before running this code against an existing database. This change does not apply migrations to the configured company database.

The Jobs API checks that this update is installed before reading jobs or saving changes. An incomplete setup returns a clear update message before saving any job, assignment, reservation or audit entry, rather than a generic server error.
