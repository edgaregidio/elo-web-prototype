import { useEffect } from 'react'
import { useLocation, type Location } from 'react-router-dom'

/** Reports every location the router commits, so tests can read the real URL. */
export function LocationProbe({ onLocation }: { onLocation: (location: Location) => void }) {
  const location = useLocation()
  useEffect(() => onLocation(location), [location, onLocation])
  return null
}
