import { MathUtils, Vector2, type Vector3 } from 'three';

export type GardenSurface = (x: number, z: number) => number | null;
export type VisitorSignal = { x: number; z: number; y: number; speed: number };
type Mood = 'explore' | 'sniff' | 'rest' | 'watch' | 'greet' | 'retreat' | 'pet';
type Point = { x: number; y: number };

export class GardenBehavior {
    mood: Mood = 'explore';
    speed = 0;
    heading: number;
    private readonly home: Vector2;
    private readonly goal = new Vector2();
    private readonly recent: Vector2[] = [];
    private goalActive = false;
    private held = false;
    private time = 0;
    private decideAt = 0;
    private interestedAt = 0;
    private calmUntil = 0;
    private sensed: VisitorSignal | null = null;

    constructor(
        private position: Vector3,
        heading: number,
        private cat: boolean,
        private walkSpeed: number,
        private random: () => number,
        private surface: GardenSurface,
        private shy = false,
    ) {
        this.heading = heading;
        this.home = new Vector2(position.x, position.z);
    }

    get greeting() { return this.mood === 'greet' || this.mood === 'watch'; }

    pet() {
        if (this.held) return null;
        this.held = true;
        this.speed = 0;
        this.mood = 'pet';
        return () => {
            this.held = false;
            this.interestedAt = this.time + 7 + this.random() * 6;
            const pause = 0.9 + this.random();
            this.calmUntil = this.time + pause + 1.2;
            this.pause('sniff', pause);
        };
    }

    update(dt: number, reduced: boolean, visitor: VisitorSignal, companions: readonly Vector3[]) {
        this.time += dt;
        if (this.held || reduced || !dt) return 0;
        const here = this.position;
        const distance = Math.hypot(visitor.x - here.x, visitor.z - here.z);
        const visitorNearby = distance < 6.2 && Math.abs(visitor.y - here.y - 1.65) < 1.1;
        const shyApproach = this.shy && distance < 2.05 && (visitor.speed > 0.24 || distance < 1.16);
        const crowding = this.time >= this.calmUntil && (this.cat ? shyApproach : distance < 0.55);
        const sudden = this.shy ? visitor.speed > 2.45 && distance < 3.5 : !this.cat && visitor.speed > 3.6 && distance < 1.3;
        const intruding = visitorNearby && (crowding || sudden);
        if (intruding && this.mood !== 'retreat') {
            this.interestedAt = this.time + 7 + this.random() * 5;
            this.pick('retreat', Math.atan2(here.x - visitor.x, here.z - visitor.z), companions);
        } else if (this.time >= this.decideAt) {
            this.sensed = visitorNearby && this.clearPath(visitor.x, visitor.z) ? visitor : null;
            this.decide(distance, companions);
        }

        const remaining = this.goalActive ? Math.hypot(this.goal.x - here.x, this.goal.y - here.z) : 0;
        if (this.goalActive && remaining < 0.22) {
            this.recent.push(this.goal.clone());
            if (this.recent.length > 4) this.recent.shift();
            if (this.mood === 'greet') this.pause('watch', 1.3 + this.random() * 1.7);
            else if (this.mood === 'retreat') this.pause('watch', 1.4 + this.random() * 1.7);
            else if (this.random() < 0.33) this.pause('rest', 2.1 + this.random() * 4.2);
            else this.pause('sniff', 0.7 + this.random() * 1.8);
        }

        let targetYaw = this.heading;
        if (this.goalActive) targetYaw = Math.atan2(this.goal.x - here.x, this.goal.y - here.z);
        else if (this.greeting && visitorNearby) targetYaw = Math.atan2(visitor.x - here.x, visitor.z - here.z);
        const turn = Math.atan2(Math.sin(targetYaw - this.heading), Math.cos(targetYaw - this.heading));
        this.heading += MathUtils.clamp(turn, -3.6 * dt, 3.6 * dt);

        const pace = this.mood === 'retreat' ? (this.cat ? 1.9 : 1.55) : this.mood === 'greet' ? 0.78 : 1;
        const wanted = this.goalActive ? this.walkSpeed * pace * MathUtils.smoothstep(remaining, 0.12, 0.76) *
            Math.max(0, Math.cos(turn)) : 0;
        this.speed = MathUtils.damp(this.speed, wanted, 5.8, dt);
        if (!this.goalActive || this.speed < 0.018) return 0;

        const step = Math.min(this.speed * dt, remaining);
        const x = here.x + Math.sin(this.heading) * step, z = here.z + Math.cos(this.heading) * step;
        const y = this.surface(x, z);
        if (y === null || this.obstructed(x, z, companions, visitorNearby ? visitor : null)) {
            this.speed = 0;
            this.pause('watch', 0.48 + this.random() * 0.55);
            return 0;
        }
        here.set(x, y + 0.013, z);
        return step;
    }

    private decide(distance: number, companions: readonly Vector3[]) {
        const visitor = this.sensed;
        const here = this.position;
        this.decideAt = this.time + 0.65 + this.random() * 0.65;
        if (this.mood === 'retreat' && this.goalActive) return;
        if (this.mood === 'greet') {
            if (visitor && visitor.speed < 2.4 && distance > 1.55 && distance < 6.0 && this.setGreeting(visitor, distance, companions)) return;
            this.pause('watch', 1.4 + this.random() * 2);
            return;
        }
        if (visitor && visitor.speed < 1.85 && this.time >= this.interestedAt) {
            this.interestedAt = this.time + (this.cat ? 9 : 13) + this.random() * 5;
            if (!this.shy && distance > 1.75 && this.setGreeting(visitor, distance, companions)) return;
            this.pause('watch', 1.4 + this.random() * 2.4);
            return;
        }
        if (this.goalActive) return;
        const angle = Math.atan2(this.home.x - here.x, this.home.y - here.z);
        const farFromHome = Math.hypot(this.home.x - here.x, this.home.y - here.z) > (this.cat ? 8 : 10.7);
        this.pick('explore', farFromHome ? angle : this.random() * Math.PI * 2, companions);
    }

    private setGreeting(visitor: VisitorSignal, distance: number, companions: readonly Vector3[]) {
        const here = this.position;
        const travel = Math.min(2.2, distance - 1.45);
        const x = here.x + (visitor.x - here.x) * travel / distance;
        const z = here.z + (visitor.z - here.z) * travel / distance;
        if (Math.hypot(this.home.x - x, this.home.y - z) > 16 ||
            this.obstructed(x, z, companions, visitor) || !this.clearPath(x, z)) return false;
        this.go('greet', x, z);
        return true;
    }

    private pick(mood: 'explore' | 'retreat', angle: number, companions: readonly Vector3[]) {
        const retreat = mood === 'retreat';
        const here = this.position;
        let best: Point | undefined;
        let score = -Infinity;
        for (let i = 0; i < 12; i++) {
            const offset = (this.random() - 0.5) * (retreat ? Math.PI : Math.PI * 2);
            const heading = angle + offset;
            const range = retreat ? 1.75 + this.random() * 2.35 : 1.6 + this.random() * (this.cat ? 4.3 : 6.1);
            const x = here.x + Math.sin(heading) * range, z = here.z + Math.cos(heading) * range;
            if (Math.hypot(this.home.x - x, this.home.y - z) > (this.cat ? 12 : 16) ||
                this.obstructed(x, z, companions, retreat ? null : this.sensed) || !this.clearPath(x, z)) continue;
            const novelty = this.recent.reduce((nearest, past) => Math.min(nearest, Math.hypot(past.x - x, past.y - z)), 5);
            const rank = 0.9 * Math.cos(offset) + 0.22 * novelty + this.random() * 0.64;
            if (rank <= score) continue;
            best = { x, y: z };
            score = rank;
        }
        if (best) this.go(mood, best.x, best.y);
        else this.pause('sniff', 0.65 + this.random() * 0.7);
    }

    private obstructed(x: number, z: number, companions: readonly Vector3[], visitor: VisitorSignal | null) {
        const here = this.position;
        if (visitor && Math.hypot(visitor.x - x, visitor.z - z) < Math.min(0.64, Math.hypot(visitor.x - here.x, visitor.z - here.z))) return true;
        return companions.some((other) => other !== here &&
            Math.hypot(other.x - x, other.z - z) < Math.min(0.76, Math.hypot(other.x - here.x, other.z - here.z)));
    }

    private clearPath(x: number, z: number) {
        const here = this.position;
        const intervals = Math.ceil(Math.hypot(x - here.x, z - here.z) / 0.32);
        for (let i = 1; i <= intervals; i++) {
            if (this.surface(MathUtils.lerp(here.x, x, i / intervals), MathUtils.lerp(here.z, z, i / intervals)) === null) return false;
        }
        return true;
    }

    private go(mood: Mood, x: number, z: number) {
        this.mood = mood;
        this.goal.set(x, z);
        this.goalActive = true;
    }

    private pause(mood: Mood, duration: number) {
        this.mood = mood;
        this.goalActive = false;
        this.decideAt = this.time + duration;
    }
}
