// Horizontal plan coordinates along the plaza. The museum entrance is at the low-Z end.
export const mosaicNearZ = 19.8;
export const mosaicWidth = 14.45;
// After the quarter turn, the source image's horizontal axis runs along the path.
export const mosaicDepth = mosaicWidth * (1940 / 811);
export const mosaicFarZ = mosaicNearZ + mosaicDepth;
export const mosaicCenterZ = (mosaicNearZ + mosaicFarZ) / 2;
export const gardenExtension = mosaicFarZ - 35;

export const poolZ = mosaicFarZ + 4.2;
export const poolWidth = 13.6;
export const poolDepth = 7.3;
// On the paved strip between the east rim of the fountain and the benches.
export const flightStand = { x: poolWidth / 2 + 1.47, z: poolZ - 0.62 };
export const droneDock = { x: flightStand.x, z: flightStand.z + 0.93 };
export const backArcadeZ = poolZ + 12.7;
export const rearWalkStart = backArcadeZ - 1.75;
export const walkEndZ = backArcadeZ + 1.72;
export const arcadeColumns = [-16.4, -11.7, -7.0, -2.34, 2.34, 7.0, 11.7, 16.4];
export const sideArcadeStart = backArcadeZ - 16.25;

// Seating bays flank the clear pedestrian strip on either side of the artwork.
export const benchX = mosaicWidth / 2 + 1.61;
export const seatingBays = Array.from({ length: 9 }, (_, i) => mosaicNearZ + 1.8 + i * 4.85);
export const bollardOffset = 1.16;
export const sculptureX = 1.5;
export const avenueLightX = 9.45;
export const avenueLightZ = [17.7, mosaicCenterZ, poolZ + 0.8];
export const planterHalfWidth = 0.695,
    planterHalfLength = 2.185;
export const planterX = benchX + 1.12;

// The falling flowers share the exact canopy centres and spreads.
export const jacarandaSites = [
    [9.1, 14.1, 6.7, 4.3],
    [-11.6, mosaicNearZ + 1.4, 7.1, 4.2],
    [11.3, mosaicNearZ + 7.1, 6.8, 4.0],
    [-11.5, mosaicNearZ + 12.3, 7.2, 4.5],
    [12.6, mosaicNearZ + 18.8, 7.7, 4.6],
    [-12.4, mosaicCenterZ + 8.5, 6.2, 3.8],
    [12.6, mosaicCenterZ + 9.5, 6.55, 3.65],
    [-10.9, mosaicFarZ - 0.6, 7.2, 4.2],
    [11.8, mosaicFarZ + 0.1, 7.6, 4.6],
    [-11.9, poolZ + 6.3, 6.1, 3.6],
    [12.6, poolZ + 7.6, 6.8, 3.9],
    [-22, poolZ + 0.8, 6.2, 3.7],
    [21.5, poolZ + 2.8, 6.7, 3.9],
] as const;
