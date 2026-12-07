// Metres along the plaza. The museum entrance is at the low-Z end.
export const mosaicNearZ = 19.8;
export const mosaicWidth = 14.45;
// After the quarter turn, the source image's horizontal axis runs along the path.
export const mosaicDepth = mosaicWidth * (1940 / 811);
export const mosaicFarZ = mosaicNearZ + mosaicDepth;
export const gardenExtension = mosaicFarZ - 35;

export const poolZ = mosaicFarZ + 4.2;
export const poolWidth = 13.6;
export const poolDepth = 7.3;
export const walkEndZ = poolZ + 8.3;
