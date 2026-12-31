const TAU = Math.PI * 2;

/**
 * Pure periodic elevation profile for Asphalt-style rolling hills, overpass dips,
 * and mountain switchback climbs. Periodic on [0, 1) so track loops join seamlessly.
 */
export function getTrackElevation(trackId: string, progress: number): number {
  const p = ((progress % 1) + 1) % 1;
  switch (trackId) {
    case 'coastal':
      return 3.5 + Math.sin(p * TAU) * 3.8 + Math.sin(p * TAU * 2 + 0.6) * 1.9;
    case 'neon-city':
      return 2.0 + Math.sin(p * TAU * 2 - 0.5) * 4.2 + Math.cos(p * TAU * 3) * 1.4;
    case 'desert-canyon':
      return 5.0 + Math.sin(p * TAU * 2 + 0.2) * 6.0 + Math.sin(p * TAU * 3) * 2.2;
    case 'mountain-touge':
      return 8.5 + Math.sin(p * TAU) * 8.0 + Math.sin(p * TAU * 3 + 0.4) * 3.6;
    default:
      return 0;
  }
}

export function getTrackSlope(trackId: string, progress: number): number {
  const eps = 0.002;
  const h0 = getTrackElevation(trackId, progress - eps);
  const h1 = getTrackElevation(trackId, progress + eps);
  return (h1 - h0) / (eps * 2 * 600);
}

/**
 * Periodic 3D flight corridor altitude for Ace-Combat-style aerial gate loops.
 */
export function getJetAltitude(trackId: string, progress: number): number {
  const p = ((progress % 1) + 1) % 1;
  switch (trackId) {
    case 'archipelago':
      return 38 + Math.sin(p * TAU * 2) * 12 + Math.cos(p * TAU) * 6;
    case 'storm-valley':
      return 52 + Math.sin(p * TAU * 3 + 0.4) * 16 + Math.cos(p * TAU * 2) * 8;
    case 'orbital-canyon':
      return 64 + Math.sin(p * TAU * 2 - 0.3) * 18 + Math.sin(p * TAU * 4) * 7;
    default:
      return 40;
  }
}
