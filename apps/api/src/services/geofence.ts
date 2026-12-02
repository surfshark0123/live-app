/**
 * Location checks for Live.
 * v1 product rule: answers must be taken in Hong Kong (bounding box).
 * checkHkDisneylandGeofence remains for S4 unit smoke (Taipei vs park).
 */
export const HK_DISNEYLAND_GEOFENCE = {
  venue: "hk_disneyland" as const,
  latitude: 22.3130,
  longitude: 114.0413,
  /** ~2.5 km covers park + immediate surrounds for M1 stub */
  radiusMeters: 2500,
};

const EARTH_RADIUS_M = 6_371_000;

function toRad(deg: number): number {
  return (deg * Math.PI) / 180;
}

/** Great-circle distance in meters between two WGS84 points. */
export function haversineMeters(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number,
): number {
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return 2 * EARTH_RADIUS_M * Math.asin(Math.sqrt(a));
}

export type GeofenceCheck = {
  ok: boolean;
  distanceMeters: number;
  radiusMeters: number;
  center: { latitude: number; longitude: number };
};

export function checkHkDisneylandGeofence(
  latitude: number,
  longitude: number,
): GeofenceCheck {
  const { latitude: clat, longitude: clon, radiusMeters } =
    HK_DISNEYLAND_GEOFENCE;
  const distanceMeters = haversineMeters(clat, clon, latitude, longitude);
  return {
    ok: distanceMeters <= radiusMeters,
    distanceMeters: Math.round(distanceMeters),
    radiusMeters,
    center: { latitude: clat, longitude: clon },
  };
}

/** Inclusive WGS84 box covering Hong Kong (incl. Lantau, outlying islands). */
export const HONG_KONG_BOUNDS = {
  minLat: 22.13,
  maxLat: 22.57,
  minLng: 113.82,
  maxLng: 114.51,
} as const;

export type HongKongBoundsCheck = {
  ok: boolean;
  latitude: number;
  longitude: number;
  bounds: typeof HONG_KONG_BOUNDS;
};

export function checkHongKongBounds(
  latitude: number,
  longitude: number,
): HongKongBoundsCheck {
  const ok =
    latitude >= HONG_KONG_BOUNDS.minLat &&
    latitude <= HONG_KONG_BOUNDS.maxLat &&
    longitude >= HONG_KONG_BOUNDS.minLng &&
    longitude <= HONG_KONG_BOUNDS.maxLng;
  return { ok, latitude, longitude, bounds: HONG_KONG_BOUNDS };
}
