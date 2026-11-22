import { pageLabel } from './navigation';
import type { RouteSelection } from './routes';

/** The parts of the current route the breadcrumb trail is built from. */
type CrumbRoute = RouteSelection & { page?: string | null };

const viewCrumbs: Record<string, string[]> = {
  new: ['New'],
  edit: ['Edit'],
  types: ['Vehicle types'],
  'type-new': ['Vehicle types', 'New type'],
  'type-edit': ['Vehicle types', 'Edit type'],
  accounts: ['Accounts'],
  documents: ['Documents'],
  maintenance: ['Maintenance'],
  repairs: ['Repairs'],
  breakdowns: ['Breakdowns & Repairs'],
};

const sentence = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

function actionCrumb(action: string) {
  return sentence(action.replace('repair/', 'repair ').replaceAll('-', ' '));
}

function documentName(code: string) {
  const words = code.replaceAll('_', ' ');
  return words.length <= 4 ? words.toUpperCase() : sentence(words);
}

/**
 * One trail for every page: Fleet office / Company Operations / Page / record / action.
 * "Fleet office" is drawn by the top bar itself.
 */
export function breadcrumbsFor(
  page: string,
  route: CrumbRoute,
  context: {
    vehicle: { vehicleId: string; registrationNumber: string } | null;
    job: { id: string; reference: string } | null;
  },
) {
  const trail = ['Company Operations'];
  const vehicleName =
    context.vehicle && context.vehicle.vehicleId === route.recordId
      ? context.vehicle.registrationNumber
      : null;

  // A vehicle's documents are reached from Vehicles or Documents; both show the vehicle path.
  if (
    (page === 'Documents' && route.documentType) ||
    (page === 'Vehicles' && route.view === 'documents')
  ) {
    trail.push('Vehicles', vehicleName ?? 'Details', 'Documents');
    if (route.documentType) trail.push(documentName(route.documentType));
    if (route.documentAction)
      trail.push(
        route.documentAction === 'add'
          ? 'Add'
          : route.documentAction === 'correct'
            ? 'Edit details'
            : 'Renew',
      );
    return trail;
  }

  trail.push(pageLabel(page));
  if (route.recordId) {
    const jobName =
      page === 'Jobs' && context.job?.id === route.recordId ? context.job.reference : null;
    // Vehicle-type edits use the record id for the type code, not a record page.
    if (route.view !== 'type-edit')
      trail.push(jobName ?? (page === 'Vehicles' ? vehicleName : null) ?? 'Details');
  }
  if (route.view && viewCrumbs[route.view]) trail.push(...viewCrumbs[route.view]);
  if (route.recordAction) trail.push(actionCrumb(route.recordAction));
  return trail;
}
