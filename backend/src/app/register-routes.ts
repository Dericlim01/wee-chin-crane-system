import type { Express } from 'express';
import type { AppConfig } from '../config/environment.js';
import { audit } from '../shared/audit.js';
import { installAdminRoutes } from './modules/admin/admin.routes.js';
import { installAuthRoutes } from './modules/auth/auth.routes.js';
import { requirePermission } from './modules/auth/auth.service.js';
import { installBreakdownRoutes } from './modules/breakdowns/index.js';
import { installDocumentRoutes } from './modules/documents/index.js';
import { installJobRoutes } from './modules/jobs/index.js';
import { installMaintenanceRoutes } from './modules/maintenance/index.js';
import { installNotificationRoutes } from './modules/notifications/index.js';
import { installReminderRoutes, type Clock } from './modules/reminders/index.js';
import { installRepairRoutes } from './modules/repairs/index.js';
import { installReportRoutes } from './modules/reports/index.js';
import { installVehicleTypeRoutes } from './modules/vehicle-types/index.js';
import { installVehicleRoutes } from './modules/vehicles/index.js';
import { installWorkRoutes } from './modules/work/index.js';
import { installWorkerRoutes } from './modules/workers/index.js';
import { installStaffRoutes } from './modules/staff/staff.routes.js';
import { installOverviewRoutes } from './modules/overview/overview.routes.js';

export function registerRoutes(app: Express, cfg: AppConfig, clock: Clock) {
  installAuthRoutes(app, cfg);
  installOverviewRoutes(app, clock);
  installAdminRoutes(app);
  installStaffRoutes(app);
  installWorkerRoutes(app, { requirePermission, audit });
  installJobRoutes(app, { requirePermission, audit });
  installWorkRoutes(app, { requirePermission, audit }, clock);
  installReportRoutes(app, { requirePermission }, clock);
  installBreakdownRoutes(app, { requirePermission, audit }, clock);
  installVehicleTypeRoutes(app, { requirePermission, audit });
  installVehicleRoutes(app, { requirePermission, audit });
  installRepairRoutes(app, { requirePermission, audit }, clock);
  installMaintenanceRoutes(app, { requirePermission, audit }, clock);
  installDocumentRoutes(app, { requirePermission, audit });
  installReminderRoutes(app, { requirePermission, audit }, clock);
  installNotificationRoutes(app, { requirePermission }, clock);
}
