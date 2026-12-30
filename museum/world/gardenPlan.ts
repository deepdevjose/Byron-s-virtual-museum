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
