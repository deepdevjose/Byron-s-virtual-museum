import { MathUtils } from 'three';

export const walkSpeed = 2.4;
export const sprintSpeed = 5.35;

type Footfall = -1 | 0 | 1;
export type GaitFrame = { speed: number; footfall: Footfall; phase?: number };

export function runningBlend(speed: number) {
    return MathUtils.smoothstep(speed, walkSpeed, sprintSpeed);
}

export class Footfalls {
    // Each full unit is one footfall. Two units are one left/right cycle.
    phase = 0.3;

    advance(distance: number, speed: number): Footfall {
        if (speed < 0.1) return 0;
        const stepLength = MathUtils.lerp(1.03, 1.60, runningBlend(speed));
        const phase = this.phase + distance / stepLength;
        const step = Math.floor(phase);
        const landed = step !== Math.floor(this.phase);
        this.phase = phase % 2;
        return landed ? (step % 2 ? -1 : 1) : 0;
    }

    reset() {
        this.phase = 0.3;
    }
}
