# Manage vehicle types

Open **Vehicles → Manage vehicle types**, beside **Add vehicle**. This control requires an authenticated administrator with `app.access` and `settings.manage`.

The **Vehicle types** screen shows the catalogue at `/vehicles/types`. Choose **Add vehicle type** for the separate form at `/vehicles/types/new`, or **Edit** on a type for `/vehicles/types/:code/edit`. Saving returns to the refreshed list. **Discard** and **Back to vehicle types** leave the form without saving. Refresh types is available on the list. Browser Back/Forward and page refresh restore the addressed list or form; unknown type links show a not-found message.

Administrators can add a type, rename it, change its active status, choose its measurement field, and configure its subtype choices. Names are required, limited to 80 characters, and unique without regard to case. Internal type codes are stable and are not editable.

The five existing types are retained: Crane, Truck, Pickup / Hilux, Forklift, and Other. New and renamed types appear in vehicle forms, the vehicle register/filter, and repair filters. Vehicle history translates type codes using the catalogue.

Deactivating a type hides it from new-vehicle choices. Existing vehicles retain it and can still be edited without changing type. Inactive types remain available in filters so older vehicles can be found. Reactivating a type makes it selectable again. Types are deactivated rather than deleted through the app.

**Measurement** offers **None**, **Lifting capacity (tonnes)**, or **Working height (metres)**. Choose working height for a Skylift, then enter values such as 40 or 80 in the vehicle form. Vehicle lists and details show the matching unit. Tonnes and metres are stored in separate fields; switching a vehicle to a different measurement clears the incompatible input rather than converting it. The API and database enforce these settings. The measurement cannot be disabled or its unit changed while any vehicle of the type, including an archived vehicle, has a recorded value. Existing document-applicability defaults are preserved; enabling capacity does not change document settings.

**Subtypes** are optional choices configured separately for each type. Set a field label (for example, **Boom type**) and enter one option per line (**Straight**, **Bend**). The vehicle form offers only that type's options, and the selected value appears in the register, details and history. Up to 30 case-insensitively unique options of 80 characters each are supported. The field label may have up to 60 characters. Leave the list empty to hide the subtype field.

Options already used by any vehicle, including archived vehicles, cannot be removed or renamed. Add a replacement option, update affected vehicles, then remove the old option if needed. Changing a vehicle's type clears its subtype selection. Older clients omitting subtype fields preserve the recorded value when the vehicle type stays the same.

For example, configure Crane with tonnes, Skylift with metres and Straight/Bend choices, and a future Scissor lift with metres and its own optional choices. The application uses the saved settings; no vehicle-name branches or application-code changes are needed when adding a type.

Changes use optimistic version checks, fresh authorization inside transactions, and audit events (`vehicle_type.created` / `vehicle_type.updated`). Duplicate names and stale saves preserve entered values. Stale edits offer an explicit reload that discards edits.

## Database upgrade

The feature adds **012_vehicle_types.sql** after migrations 001–011. It creates and seeds the catalogue, replaces the fixed type constraint with a foreign key, and enforces capacity compatibility. Existing vehicle codes, records, capacities, document settings, sessions, permissions, and audit history are preserved. There is no data reset or down migration.

**013_vehicle_measurements.sql** adds the measurement unit to vehicle types and a separate optional working height in metres to vehicles. Existing types default to tonnes, and all existing capacity values are preserved. Configure empty Skylift types to use metres in Manage vehicle types.

**014_vehicle_subtypes.sql** adds optional type labels/options and a nullable subtype to vehicles. Existing measurements and type settings are preserved; existing vehicles start with no subtype assigned. The API and database enforce the configured choices and protect options already in use.

012 is a new vehicle-type migration, separate from the archived document-category candidate with a different 012 filename. Migration filenames must match the intended release; do not interchange the archived candidate and this checkout.

Verify the target and take an integrity-checked backup before applying pending migrations to an existing environment. Container startup continues to use the existing migration runner. The development server does not automatically migrate its database.

## Verification

The new application tests cover catalogue creation/renaming, deactivation/reactivation, tonnes and metre types, height creation/editing/history, wrong-unit rejection, custom subtype configuration and validation, cross-type option rejection, preservation of used options, database guards, duplicate names, stale edits, permissions, CSRF, audit rollback, and preservation of populated 011, 012 and 013 databases. Browser checks cover the management workflow, vehicle form/filter integration, hidden management controls for ordinary vehicle users, and desktop/phone layouts.
