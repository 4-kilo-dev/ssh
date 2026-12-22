export type PreviewState = "loading" | "failed" | "empty" | "populated";

export function previewState(loading: boolean, failed: boolean, count: number): PreviewState {
  if (loading) return "loading";
  if (failed) return "failed";
  return count === 0 ? "empty" : "populated";
}

export function activeSupportTickets<T extends { status: string }>(tickets: T[]): T[] {
  return tickets.filter((ticket) => ticket.status === "open" || ticket.status === "in_progress");
}
