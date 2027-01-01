import type { AvailabilityReading } from './api';
import type { Service, Uptime } from './verdict';

export type ServiceState = 'up' | 'not-up' | 'switched-off' | 'not-known';
export type ServiceAvailability = AvailabilityReading | { kind: 'pending' };

export const SERVICE_STATE_WORD: Record<ServiceState, string> = {
  up: 'up',
  'not-up': 'not up',
  'switched-off': 'switched off',
  'not-known': 'not known',
};

export function serviceStateOf(
  service: Service,
  now: Date,
  availability: ServiceAvailability | null = null,
): ServiceState {
  if (availability !== null) return availabilityStateOf(availability);
  if (isSwitchedOff(service, now)) return 'switched-off';
  return uptimeStateOf(service, now);
}

function availabilityStateOf(availability: ServiceAvailability): ServiceState {
  if (availability.kind === 'silent') return 'not-up';
  if (availability.kind !== 'answer') return 'not-known';
  if (availability.availability.state === 'up') return 'up';
  if (availability.availability.state === 'down') return 'not-up';
  return 'not-known';
}

/**
 * A platform service is switched off while a fresh feature reading says
 * `off`. The switched-off state is shown only while the flag
 * `undercurrent.cockpit-platform-cards` is on.
 */
function isSwitchedOff(service: Service, now: Date): boolean {
  return (
    service.platform === true &&
    service.features.some(
      (feature) =>
        isFreshFeature(feature.asOf, now) &&
        Object.values(feature.cells).some((cell) => cell?.cell === 'off'),
    )
  );
}

function uptimeStateOf(service: Service, now: Date): ServiceState {
  const readings = Object.values(service.uptime).filter(
    (reading): reading is Uptime => reading !== undefined,
  );
  if (readings.length === 0) return 'not-known';
  let unknown = false;
  for (const reading of readings) {
    if (!isFreshUptime(reading.asOf, now)) {
      unknown = true;
    } else if (reading.state === 'down') {
      return 'not-up';
    } else if (reading.state !== 'up') {
      unknown = true;
    }
  }
  return unknown ? 'not-known' : 'up';
}

const UPTIME_STALE_AFTER_MS = 6 * 60_000;
const FEATURES_STALE_AFTER_MS = 15 * 60_000;

function isFreshUptime(asOf: string, now: Date): boolean {
  const asOfMs = Date.parse(asOf);
  return !Number.isNaN(asOfMs) && now.getTime() - asOfMs <= UPTIME_STALE_AFTER_MS;
}

function isFreshFeature(asOf: string, now: Date): boolean {
  const asOfMs = Date.parse(asOf);
  return !Number.isNaN(asOfMs) && now.getTime() - asOfMs <= FEATURES_STALE_AFTER_MS;
}
