import { useContext } from 'react';
import { ActiveRideContext } from '../context/activeRideContext.js';

/**
 * Custom hook to access the active ride context.
 * Must be used within an ActiveRideProvider.
 */
export function useActiveRide() {
  const context = useContext(ActiveRideContext);
  if (!context) {
    throw new Error('useActiveRide must be used within an ActiveRideProvider');
  }
  return context;
}
