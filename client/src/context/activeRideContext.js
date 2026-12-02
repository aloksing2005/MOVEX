import { createContext } from 'react';

/**
 * MOVEX — ActiveRideContext definition
 * Provides application-wide state for the passenger's active ride.
 */
export const ActiveRideContext = createContext(null);

export const ACTIVE_RIDE_STATUSES = Object.freeze([
  'REQUESTED',
  'MATCHING',
  'ACCEPTED',
  'ARRIVING',
  'IN_PROGRESS',
]);

export const TERMINAL_RIDE_STATUSES = Object.freeze([
  'COMPLETED',
  'CANCELLED',
]);
