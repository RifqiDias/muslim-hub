const KAABA_LATITUDE = 21.422487;
const KAABA_LONGITUDE = 39.826206;
const EARTH_RADIUS_KM = 6371;

function toRad(deg: number): number {
  return (deg * Math.PI) / 180;
}

function toDeg(rad: number): number {
  return (rad * 180) / Math.PI;
}

export function qiblaBearingFrom(latitude: number, longitude: number): number {
  const phi = toRad(latitude);
  const phiKaaba = toRad(KAABA_LATITUDE);
  const deltaLon = toRad(KAABA_LONGITUDE - longitude);
  const y = Math.sin(deltaLon);
  const x = Math.cos(phi) * Math.tan(phiKaaba) - Math.sin(phi) * Math.cos(deltaLon);
  return (toDeg(Math.atan2(y, x)) + 360) % 360;
}

export function distanceToKaabaKm(latitude: number, longitude: number): number {
  const phi1 = toRad(latitude);
  const phi2 = toRad(KAABA_LATITUDE);
  const dPhi = toRad(KAABA_LATITUDE - latitude);
  const dLon = toRad(KAABA_LONGITUDE - longitude);
  const a =
    Math.sin(dPhi / 2) * Math.sin(dPhi / 2) +
    Math.cos(phi1) * Math.cos(phi2) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
  return EARTH_RADIUS_KM * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export function normalizeAngle(deg: number): number {
  return ((deg % 360) + 360) % 360;
}

export function angularDelta(from: number, to: number): number {
  const d = normalizeAngle(to - from);
  return d > 180 ? d - 360 : d;
}

export function formatBearing(deg: number): string {
  return `${Math.round(normalizeAngle(deg))}°`;
}
