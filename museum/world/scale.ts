// Floor plans, map pins and the original architectural meshes share these drawing
// coordinates. The renderer, camera, lights and visitor distances use metres.
export const metresPerPlanUnit = 2;

// Include the last mountain crest from either end of the flight corridor.
export const landscapeFar = 3000;

export function worldPoint(point: readonly number[]): [number, number, number] {
    return [point[0] * metresPerPlanUnit, point[1], point[2] * metresPerPlanUnit];
}
