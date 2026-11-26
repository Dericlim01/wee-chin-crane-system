// Format only after precise durations have been summed; do not sum rounded rows.
export function reportDuration(seconds: number): string {
  const minutes = Math.round(seconds / 60);
  return `${Math.floor(minutes / 60)} h ${minutes % 60} min`;
}
