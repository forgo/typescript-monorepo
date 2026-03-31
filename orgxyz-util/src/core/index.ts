/**
 * Format a duration in milliseconds to a human-readable string.
 * Examples: "2h 15m", "45s", "3d 1h"
 */
export function formatDuration(ms: number): string {
  if (ms < 0) return formatDuration(-ms);
  if (ms < 1000) return `${ms}ms`;

  const seconds = Math.floor(ms / 1000);
  const minutes = Math.floor(seconds / 60);
  const hours = Math.floor(minutes / 60);
  const days = Math.floor(hours / 24);

  if (days > 0) return `${days}d ${hours % 24}h`;
  if (hours > 0) return `${hours}h ${minutes % 60}m`;
  if (minutes > 0) return `${minutes}m ${seconds % 60}s`;
  return `${seconds}s`;
}

/**
 * Format a Date to a relative time string (e.g., "2 hours ago", "in 3 days").
 */
export function formatRelativeTime(date: Date, now: Date = new Date()): string {
  const diffMs = date.getTime() - now.getTime();
  const absDiff = Math.abs(diffMs);
  const isFuture = diffMs > 0;

  const seconds = Math.floor(absDiff / 1000);
  const minutes = Math.floor(seconds / 60);
  const hours = Math.floor(minutes / 60);
  const days = Math.floor(hours / 24);

  let label: string;
  if (days > 0) label = `${days} day${days === 1 ? "" : "s"}`;
  else if (hours > 0) label = `${hours} hour${hours === 1 ? "" : "s"}`;
  else if (minutes > 0) label = `${minutes} minute${minutes === 1 ? "" : "s"}`;
  else label = "just now";

  if (label === "just now") return label;
  return isFuture ? `in ${label}` : `${label} ago`;
}

/**
 * Type-safe no-op function. Useful as a default callback.
 */
export function noop(): void {}

/**
 * Identity function. Returns the value passed to it.
 */
export function identity<T>(value: T): T {
  return value;
}

/**
 * Clamp a number between a minimum and maximum.
 */
export function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}
