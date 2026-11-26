# Job pricing

Open a job and use the **Pricing** section under the job details. It works the same for daily and monthly jobs.

## Quotation

Each job has one quotation:

| Field | Meaning |
| --- | --- |
| Daily rate | What one working day is charged at, in RM. |
| OT rate per hour | The default overtime rate, in RM per hour. |
| Quotation reference | Optional, for example the quotation number sent to the customer. |
| Notes | Optional terms or remarks. |

## Daily charges

The job lists every calendar day it covers in Malaysia time, from the planned start to the planned end. A job ending exactly at midnight does not include that next day. Extending a monthly job adds its new days automatically.

Every day starts at the quotation's daily rate. Select **Edit** on a day to:

- set a **different price** for that day only;
- record a **deduction** with its reason, for example the crane broke down or the team arrived late. A reason is required;
- record **OT hours**. OT is charged as hours × the OT rate. The rate comes from the quotation unless you enter a different rate for that day;
- add a **note**.

Leave the day price or OT rate blank to keep using the quotation. **Reset to quotation** clears everything recorded for that day.

Day total = day price − deduction + OT hours × OT rate. The totals strip adds up day prices, deductions, overtime and the overall total for all days.

Changing the quotation later updates every day that still uses it. Days with their own price or OT rate keep them.

## Access

| Permission | Default roles | Allows |
| --- | --- | --- |
| `jobs.prices.read` | Admin, supervisor, clerk | See quotations, daily charges and totals. |
| `jobs.prices.edit` | Admin, supervisor | Change quotations and daily charges. |

Both also need **View all office jobs** (`jobs.all`). Workers and guests never see prices. Change the defaults on the **Permissions** page.

Cancelled jobs keep their prices for the record, but they can no longer be changed. Every change is recorded in the audit log (`job.price.quotation`, `job.price.day`, `job.price.day_reset`).

## Database upgrade

Migration **021_job_pricing.sql** adds the two permissions and grants them as listed above, then creates `job_quotations` and `job_day_charges`. Existing jobs have no quotation until one is added, so their totals start at RM 0.00. Apply it with `npm run migrate`.
