import { MathUtils, Vector3, type PerspectiveCamera } from 'three';
import { speakerPositions } from '../world/audioSpeakers';
import type { AnimalVoice } from '../world/gardenAnimals';
import { entranceDoorSound } from '../world/entranceDoors';
import { seeded } from '../world/exteriorMaterials';
import { mosaicNearZ, planterX, poolZ } from '../world/gardenPlan';
import { archiveRoom, foyerBackZ, liftX, liftFrontZ, tree, type Place } from '../world/groundPlan';
import { metresPerPlanUnit } from '../world/scale';
import { Footfalls, runningBlend, sprintSpeed, type GaitFrame } from './gait';
import { GalleryMusic, isMusicRoom } from './GalleryMusic';
import type { LiftStatus } from './LiftRide';
import { footstepClips, recordingUrls } from './visitRecordings';
import { assetUrl } from '../editorial/collection';
import type { DroneFlight } from './DroneFlight';

type AudioFrame = { room: Place; gait: GaitFrame | 'guided' | null; doorOpening: number; night: number; drone?: DroneFlight };
type Recording = keyof typeof recordingUrls;
type Ambience = 'day' | 'night' | 'birds' | 'water';
type StepSurface = keyof typeof footstepClips;
const soundSpeed = 343;
const doorSoundReach = 9;
const trees = [
    [-10.2, 16], [11.8, 21.8], [-11.5, 25.9], [11.3, 26.9],
    [-12.4, 45.54], [12.6, 46.54], [-11.9, poolZ + 6.3], [12.6, poolZ + 7.6],
];

function approach(param: AudioParam, value: number, time: number, damping = 0.1) {
    param.setTargetAtTime(value, time, damping);
}

function position(node: PannerNode, x: number, y: number, z: number) {
    node.positionX.value = x;
    node.positionY.value = y;
    node.positionZ.value = z;
}

function textures(ctx: AudioContext) {
    const random = seeded(7825);
    function make(seconds: number, sample: (t: number) => number) {
        const buffer = ctx.createBuffer(1, Math.round(ctx.sampleRate * seconds), ctx.sampleRate);
        const data = buffer.getChannelData(0);
        for (let i = 0; i < data.length; i++) data[i] = sample(i / ctx.sampleRate);
        return buffer;
    }
    let air = 0, grit = 0;
    const noise = make(5.3, (t) => {
        const white = random() * 2 - 1;
        air += (white - air) * 0.038;
        const fade = Math.min(1, t / 0.023, (5.3 - t) / 0.023);
        return (0.39 * white + 0.61 * air) * fade;
    });
    const motor = make(2, (t) => {
        const tone = Math.sin(2 * Math.PI * 112 * t + Math.sin(2 * Math.PI * 4 * t) * 0.52);
        return 0.24 * tone + 0.095 * Math.sin(2 * Math.PI * 224 * t) + (random() - 0.5) * 0.14;
    });
    const step = make(0.23, (t) => {
        grit += (random() * 2 - 1 - grit) * 0.72;
        const force = Math.min(1, t / 0.007) * Math.exp(-t * 26);
        return (Math.sin(2 * Math.PI * 63 * t) * 0.42 + grit * 0.55) * force;
    });
    return { noise, motor, step };
}

type Voice = { source: AudioBufferSourceNode; level: GainNode; panner?: PannerNode };

class SoundField {
    readonly ctx: AudioContext;
    readonly music: GalleryMusic;
    private master: GainNode;
    private occlusion: BiquadFilterNode;
    private doorPropagation: DelayNode;
    private speakers: { level: GainNode; distance: number; weight: number }[];
    private wind: Voice;
    private leaves: Voice;
    private olive: Voice;
    private fountain: Voice;
    private motor: Voice;
    private liftMotor: Voice;
    private liftStatus: LiftStatus | null = null;
    private audible = false;
    private gardenAudible = false;
    private animalSoundVersion = 0;
    private animalSources = new Set<AudioBufferSourceNode>();
    private birdPanner: PannerNode;
    private recorded: Record<Ambience, GainNode>;
    private requested = new Map<Recording, Promise<AudioBuffer | null>>();
    private decoded = new Map<Recording, AudioBuffer>();
    private activeLoops = new Set<Ambience>();
    private recordingAbort = new AbortController();
    private footsteps: AudioBuffer;
    private stepFilter: BiquadFilterNode;
    private stepPan: StereoPannerNode;
    private stepEcho: GainNode;
    private previous = new Vector3();
    private forward = new Vector3();
    private up = new Vector3();
    private guidedSteps = new Footfalls();
    private stepIndex = 0;
    private priorDoor: number | undefined;
    private priorDoorDistance = 0;
    private motorTail = 0;
    private nextMix = 0;
    private aircraft?: { player: HTMLAudioElement; level: GainNode; panner: PannerNode; started: boolean; session: number };

    constructor(ctx: AudioContext, media: HTMLAudioElement) {
        this.ctx = ctx;
        this.master = ctx.createGain();
        this.master.gain.value = 0;
        const limiter = ctx.createDynamicsCompressor();
        limiter.threshold.value = -12;
        limiter.ratio.value = 3;
        this.master.connect(limiter).connect(ctx.destination);
        const { noise, motor, step } = textures(ctx);
        this.footsteps = step;

        this.occlusion = this.filter('lowpass', 1400);
        this.doorPropagation = ctx.createDelay(0.05);
        this.doorPropagation.delayTime.value = doorSoundReach / soundSpeed;
        this.music = new GalleryMusic(ctx, media);
        this.music.output.connect(this.occlusion).connect(this.doorPropagation);
        this.speakers = speakerPositions.map(({ position: p, yaw }) => {
            const panner = this.panner(...p, 5.6);
            panner.orientationX.value = Math.sin(yaw);
            panner.orientationY.value = -0.24;
            panner.orientationZ.value = Math.cos(yaw);
            panner.coneInnerAngle = 190;
            panner.coneOuterAngle = 340;
            panner.coneOuterGain = 0.42;
            const level = this.gain();
            this.doorPropagation.connect(level).connect(panner).connect(this.master);
            return { level, distance: 0, weight: 0 };
        });

        this.wind = this.loop(noise, 0, 365, 'lowpass');
        this.leaves = this.loop(noise, 1.9, 1670, 'bandpass', this.panner(-18, 4, 34, 5.5));
        this.olive = this.loop(noise, 3.2, 1870, 'bandpass', this.panner(
            tree.x * metresPerPlanUnit, 4.0, tree.z * metresPerPlanUnit, 4.1,
        ));
        this.fountain = this.loop(noise, 0.95, 2160, 'bandpass', this.panner(
            -1.8, -0.2, (poolZ - 1.07) * metresPerPlanUnit, 7.5,
        ));
        this.motor = this.loop(motor, 0, 680, 'lowpass', this.panner(0, 1.42, entranceDoorSound.z, 2.0));
        this.liftMotor = this.loop(motor, 0.23, 490, 'lowpass', this.panner(liftX * metresPerPlanUnit, 2.25, liftFrontZ * metresPerPlanUnit, 2.1));
        this.birdPanner = this.panner(-9, 7.3, 32, 12);
        this.recorded = { day: this.gain(), night: this.gain(), birds: this.gain(), water: this.gain() };
        this.recorded.day.connect(this.master);
        this.recorded.night.connect(this.master);
        this.recorded.birds.connect(this.birdPanner).connect(this.master);
        this.recorded.water.connect(this.fountain.panner!);

        this.stepFilter = this.filter('lowpass', 1800);
        this.stepPan = ctx.createStereoPanner();
        const stepVolume = ctx.createGain();
        stepVolume.gain.value = 0.5;
        this.stepFilter.connect(this.stepPan).connect(stepVolume).connect(this.master);
        const reflection = ctx.createDelay(0.19);
        reflection.delayTime.value = 0.073;
        this.stepEcho = this.gain();
        stepVolume.connect(reflection).connect(this.stepEcho).connect(this.master);
    }

    private recording(name: Recording) {
        const existing = this.requested.get(name);
        if (existing) return existing;
        const signal = this.recordingAbort.signal;
        const request = fetch(recordingUrls[name], { signal }).then(async (response) => {
            if (!response.ok) return null;
            const bytes = await response.arrayBuffer();
            if (signal.aborted) return null;
            const buffer = await this.ctx.decodeAudioData(bytes);
            if (signal.aborted) return null;
            this.decoded.set(name, buffer);
            return buffer;
        }).catch(() => null);
        this.requested.set(name, request);
        return request;
    }

    private ambience(name: Ambience, gain: number, time: number) {
        approach(this.recorded[name].gain, gain, time, 0.32);
        if (gain < 0.003 || this.activeLoops.has(name)) return;
        this.activeLoops.add(name);
        void this.recording(name).then((buffer) => {
            if (!buffer || this.recordingAbort.signal.aborted) return;
            const source = this.ctx.createBufferSource();
            source.buffer = buffer;
            source.loop = true;
            source.connect(this.recorded[name]);
            source.start();
        });
    }

    private gain() {
        const gain = this.ctx.createGain();
        gain.gain.value = 0;
        return gain;
    }

    private filter(type: BiquadFilterType, frequency: number) {
        const filter = this.ctx.createBiquadFilter();
        filter.type = type;
        filter.frequency.value = frequency;
        filter.Q.value = 0.65;
        return filter;
    }

    private panner(x: number, y: number, z: number, refDistance: number) {
        const node = this.ctx.createPanner();
        node.panningModel = 'HRTF';
        node.distanceModel = 'inverse';
        node.refDistance = refDistance;
        node.rolloffFactor = 1.23;
        position(node, x, y, z);
        return node;
    }

    private loop(buffer: AudioBuffer, offset: number, frequency: number, type: BiquadFilterType, panner?: PannerNode): Voice {
        const source = this.ctx.createBufferSource();
        source.buffer = buffer;
        source.loop = true;
        const level = this.gain();
        source.connect(this.filter(type, frequency)).connect(level);
        if (panner) level.connect(panner).connect(this.master);
        else level.connect(this.master);
        source.start(0, offset);
        return { source, level, panner };
    }

    setAudible(active: boolean) {
        this.audible = active;
        this.animalSoundVersion++;
        if (!active) {
            if (this.aircraft) {
                this.aircraft.player.pause();
                this.aircraft.started = false;
                this.aircraft.level.gain.value = 0;
            }
            for (const source of this.animalSources) source.stop();
            this.animalSources.clear();
        }
        const time = this.ctx.currentTime;
        this.master.gain.cancelScheduledValues(time);
        if (active) approach(this.master.gain, 0.88, time, 0.08);
        else this.master.gain.value = 0;
        this.priorDoor = undefined;
        this.guidedSteps.reset();
        this.motorTail = 0;
        this.motor.level.gain.cancelScheduledValues(time);
        approach(this.motor.level.gain, 0, time, 0.034);
        this.liftMotor.level.gain.cancelScheduledValues(time);
        approach(this.liftMotor.level.gain, 0, time, 0.034);
        this.nextMix = 0;
    }

    private mixDrone(drone: DroneFlight | undefined, time: number) {
        // Stream the long rotor recording on demand rather than decoding it on arrival.
        if (!this.aircraft && drone && !drone.parked) {
            const player = new Audio(assetUrl('./src/assets/audio/klemenflerin-drone-fly-397287.mp3'));
            player.loop = true;
            player.preservesPitch = false;
            const level = this.gain();
            const panner = this.panner(0, 0, 0, 3);
            this.ctx.createMediaElementSource(player).connect(level).connect(panner).connect(this.master);
            this.aircraft = { player, level, panner, started: false, session: -1 };
        }
        const source = this.aircraft;
        if (!source) return;
        const { player, level, panner } = source;
        if (!drone) {
            player.pause();
            source.started = false;
            return;
        }
        if (drone.parked) {
            if (source.started) {
                approach(level.gain, 0, time, 0.09);
                if (level.gain.value < 0.002) {
                    player.pause();
                    source.started = false;
                }
            }
            return;
        }
        // Match the recording's nine-second lead-in to the pad clock. A new
        // pickup always restarts it, even during the previous landing fade.
        player.playbackRate = drone.arming ? 1 : 0.84 + drone.motor * 0.23;
        if (!source.started || source.session !== drone.session) {
            const session = drone.session;
            if (source.session !== session || drone.arming) player.currentTime = drone.audioOffset;
            source.session = session;
            source.started = true;
            void player.play().then(() => {
                // Compensate for a cold network request without delaying takeoff.
                if (source.started && source.session === session && !drone.parked &&
                    player.currentTime < drone.audioOffset - 0.12) player.currentTime = drone.audioOffset;
            }).catch(() => { /* Continue the flight without audio. */ });
        }
        const { x, y, z } = drone.position;
        position(panner, x, y + 0.33, z);
        approach(level.gain, drone.motor * 0.31, time, 0.14);
    }

    update(camera: PerspectiveCamera, elapsed: number, { room, gait, doorOpening, night, drone }: AudioFrame) {
        if (this.ctx.state !== 'running') return;
        this.gardenAudible = room === 'outside';
        const time = this.ctx.currentTime;
        const { x, y, z } = camera.position;
        this.forward.set(0, 0, -1).applyQuaternion(camera.quaternion);
        this.up.set(0, 1, 0).applyQuaternion(camera.quaternion);
        const listener = this.ctx.listener;
        const axes = [
            [listener.positionX, x], [listener.positionY, y], [listener.positionZ, z],
            [listener.forwardX, this.forward.x], [listener.forwardY, this.forward.y], [listener.forwardZ, this.forward.z],
            [listener.upX, this.up.x], [listener.upY, this.up.y], [listener.upZ, this.up.z],
        ] as const;
        for (const [param, value] of axes) approach(param, value, time, 0.028);

        if (elapsed === 0 || time >= this.nextMix || (drone?.arming && this.aircraft?.session !== drone.session)) {
            this.mix(x, y, z, room, doorOpening, night, time);
            this.mixDrone(elapsed ? drone : undefined, time);
            this.nextMix = time + 0.065;
        }

        const movement = Math.hypot(x - this.previous.x, z - this.previous.z);
        this.previous.copy(camera.position);
        const continuous = elapsed > 0 && elapsed < 0.35 && movement <= (sprintSpeed + 0.65) * elapsed + 0.12;
        if (gait === 'guided' && continuous) {
            const speed = movement / elapsed;
            this.walk(x, z, room, { speed, footfall: this.guidedSteps.advance(movement, speed) }, time);
        } else {
            this.guidedSteps.reset();
            if (gait && gait !== 'guided' && continuous) this.walk(x, z, room, gait, time);
        }
        this.door(x, y, z, doorOpening, continuous ? elapsed : 0, time);
        this.mixLift(y, elapsed, time);
    }

    private mix(x: number, y: number, z: number, room: Place, doorOpening: number, night: number, time: number) {
        const outside = room === 'outside';
        this.music.setRoom(room);
        if (outside) {
            void this.recording('purr');
            void this.recording('bark');
        }
        const distanceToDoor = Math.hypot(x, z - entranceDoorSound.z);
        const spill = outside ? (1 - MathUtils.smoothstep(distanceToDoor, 2.5, doorSoundReach)) *
            (0.13 + 0.87 * doorOpening) : 1;
        approach(this.occlusion.frequency, outside ? 520 + 5250 * doorOpening : 14500, time, 0.14);
        // Moving closer to the opening shortens the sound's travel time and gently raises its pitch.
        approach(this.doorPropagation.delayTime, Math.min(distanceToDoor, doorSoundReach) / soundSpeed, time, 0.085);
        let energy = 0, nearest = Infinity;
        for (const [index, { room: sourceRoom, position: p }] of speakerPositions.entries()) {
            const voice = this.speakers[index];
            voice.distance = Math.hypot(x - p[0], y - p[1], z - p[2]);
            const sharesRoom = isMusicRoom(room) ? sourceRoom === room : outside ? sourceRoom === 'entry' && p[2] > 0
                : (sourceRoom === 'archive') === (room === 'archive');
            const leakage = !isMusicRoom(room) && sourceRoom === 'entry' && room !== 'archive' ? 0.035 : 0;
            const locality = 1 / (1 + (voice.distance / 7.0) ** 3);
            voice.weight = locality * (sharesRoom ? 1 : leakage);
            energy += voice.weight ** 2;
            if (sharesRoom) nearest = Math.min(nearest, voice.distance);
        }
        const normalization = Math.max(0.32, Math.sqrt(energy));
        const music = 0.35 * (1 - 0.36 * MathUtils.smoothstep(nearest, 7, 24)) * spill;
        for (const voice of this.speakers)
            approach(voice.level.gain, music * voice.weight / normalization, time, 0.14);

        const outdoors = outside ? 1 : room === 'entry' ? 0.26 * (1 - MathUtils.smoothstep(distanceToDoor, 1, 7)) * doorOpening : 0;
        const nocturnal = MathUtils.smoothstep(night, 0.12, 0.85);
        this.ambience('day', 0.51 * outdoors * (1 - nocturnal), time);
        this.ambience('night', 0.63 * outdoors * nocturnal, time);
        const breath = 0.81 + 0.16 * Math.sin(time * 0.77) + 0.07 * Math.sin(time * 1.54 + 1);
        approach(this.wind.level.gain, (outside ? 0.095 : room === 'entry' ? 0.047 : 0.019) * breath, time, 0.22);
        const nearTrees = outside ? trees.reduce((nearest, candidate) => {
            const distance = (p: number[]) => Math.hypot(x - p[0] * metresPerPlanUnit, z - p[1] * metresPerPlanUnit);
            return distance(candidate) < distance(nearest) ? candidate : nearest;
        }) : trees[0];
        position(this.leaves.panner!, nearTrees[0] * metresPerPlanUnit, 4.5, nearTrees[1] * metresPerPlanUnit);
        position(this.birdPanner, nearTrees[0] * metresPerPlanUnit * 0.62, 8.2, nearTrees[1] * metresPerPlanUnit + 3);
        this.ambience('birds', 0.55 * outdoors * (1 - nocturnal) ** 2, time);
        const rustle = Math.abs(Math.sin(time * 1.10 + 2)) * 0.4 + 0.6;
        approach(this.leaves.level.gain, outside ? 0.22 * rustle : 0, time, 0.22);
        approach(this.olive.level.gain, room === 'entry' || room === 'sculpture' ? 0.16 * rustle : 0, time, 0.24);
        const waterDistance = Math.hypot(x, z - poolZ * metresPerPlanUnit);
        const water = outside ? 1 - MathUtils.smoothstep(waterDistance, 10, 26) : 0;
        this.ambience('water', 0.90 * water, time);
        approach(this.fountain.level.gain, this.decoded.has('water') ? 0 : 0.32 * water, time, 0.22);
    }

    private walk(x: number, z: number, room: Place, { speed, footfall }: GaitFrame, time: number) {
        if (speed < 0.1) return;
        const outside = room === 'outside';
        const besidePlanters = outside && z > mosaicNearZ * metresPerPlanUnit &&
            Math.abs(x) > (planterX - 1.5) * metresPerPlanUnit;
        const inFoyer = room === 'entry' && z > foyerBackZ * metresPerPlanUnit;
        const surface: StepSurface = besidePlanters ? 'leaves' : inFoyer ? 'wood' : 'stone';
        void this.recording(surface);
        if (!footfall) return;
        this.stepPan.pan.value = footfall * 0.16;
        this.stepEcho.gain.value = outside ? 0 : 0.16;
        this.stepFilter.frequency.value = outside ? 4100 : 5500;
        const buffer = this.decoded.get(surface);
        const level = MathUtils.lerp(0.23, 0.44, MathUtils.smoothstep(speed, 0.2, 4.8));
        const volume = buffer ? level * (surface === 'stone' ? 1.36 : surface === 'leaves' ? 0.8 : 1) : level * 0.74;
        const alternatives = footstepClips[surface];
        const clip = alternatives[this.stepIndex++ % alternatives.length];
        const rate = MathUtils.lerp(0.80, 0.87, runningBlend(speed)) * (1 + footfall * 0.04);
        this.impact(this.stepFilter, volume, rate, time, buffer, buffer ? clip : undefined);
    }

    private impact(destination: AudioNode, volume: number, rate: number, time: number, buffer = this.footsteps, segment?: { offset: number; duration: number }) {
        const source = this.ctx.createBufferSource();
        source.buffer = buffer;
        source.playbackRate.value = rate;
        const amplitude = this.ctx.createGain();
        amplitude.gain.value = volume;
        source.connect(amplitude).connect(destination);
        source.onended = () => { source.disconnect(); amplitude.disconnect(); };
        if (segment) source.start(time, segment.offset, segment.duration);
        else source.start(time);
    }

    updateLift(status: LiftStatus | null) {
        this.liftStatus = status;
        if (!status || !this.audible) return;
        if (status.stage === 'calling') void this.recording('lift');
        if (status.stage !== 'opening' && status.stage !== 'arriving') return;
        const floor = status.stage === 'opening' ? status.from : status.to;
        this.placeLiftSound((floor === 'archive' ? archiveRoom.floor : 0) + 2.2);
        void this.recording('lift').then((buffer) => {
            if (buffer && this.audible && this.liftStatus === status && this.ctx.state === 'running')
                this.impact(this.liftMotor.panner!, 0.72, 1, this.ctx.currentTime, buffer);
        });
    }

    animalSound(voice: AnimalVoice, x: number, y: number, z: number) {
        if (!this.audible || !this.gardenAudible || this.ctx.state !== 'running') return;
        const purr = voice === 'purr';
        const reach = purr ? 3.5 : 22;
        const version = this.animalSoundVersion;
        const time = this.ctx.currentTime;
        const distance = () => Math.hypot(this.previous.x - x, this.previous.y - y, this.previous.z - z);
        if (distance() > reach) return;
        void this.recording(voice).then((buffer) => {
            if (!buffer || version !== this.animalSoundVersion || !this.gardenAudible || this.ctx.state !== 'running' ||
                distance() > reach || this.ctx.currentTime - time > 0.65) return;
            const source = this.ctx.createBufferSource();
            source.buffer = buffer;
            source.playbackRate.value = purr ? 0.97 + Math.random() * 0.065 : 0.92 + Math.random() * 0.24;
            const amplitude = this.ctx.createGain();
            amplitude.gain.value = purr ? 0.74 : 0.43;
            const panner = this.panner(x, y, z, purr ? 0.95 : 2.2);
            source.connect(amplitude).connect(panner).connect(this.master);
            this.animalSources.add(source);
            source.onended = () => {
                this.animalSources.delete(source);
                source.disconnect();
                amplitude.disconnect();
                panner.disconnect();
            };
            source.start();
        });
    }

    private placeLiftSound(y: number) {
        position(this.liftMotor.panner!, liftX * metresPerPlanUnit, y, liftFrontZ * metresPerPlanUnit + 0.95);
    }

    private mixLift(eyeY: number, elapsed: number, time: number) {
        const stage = this.liftStatus?.stage;
        const sliding = stage === 'opening' || stage === 'closing' || stage === 'arriving' || stage === 'sealing';
        const riding = stage === 'travelling';
        if (riding) this.placeLiftSound(eyeY + 0.55);
        const gain = elapsed > 0 ? (riding ? 0.18 : sliding ? 0.14 : 0) : 0;
        approach(this.liftMotor.level.gain, gain, time, 0.12);
        approach(this.liftMotor.source.playbackRate, riding ? 0.65 : 0.90, time, 0.15);
    }

    dispose() {
        this.recordingAbort.abort();
        if (this.aircraft) {
            this.aircraft.player.pause();
            this.aircraft.player.removeAttribute('src');
            this.aircraft.player.load();
        }
    }

    private door(x: number, y: number, z: number, opening: number, elapsed: number, time: number) {
        const sourceX = 0.9 + entranceDoorSound.slide * opening;
        position(this.motor.panner!, sourceX, 1.42, entranceDoorSound.z);
        const distance = Math.hypot(x - sourceX, y - 1.42, z - entranceDoorSound.z);
        const change = this.priorDoor === undefined ? 0 : Math.abs(opening - this.priorDoor);
        const motion = elapsed && change < 0.36 ? Math.min(1, change / elapsed * 0.85) : 0;
        if (!elapsed) this.motorTail = 0;
        else if ((change > 0.36 || motion > 0.02) && distance < 11) {
            this.motorTail = time + (change > 0.36 ? 0.28 : 0.07);
            if (opening < 0.001 || opening > 0.999)
                this.impact(this.motor.panner!, 0.15, 1.52, time + (change > 0.36 ? 0.27 : 0.015));
        }
        const radial = elapsed ? MathUtils.clamp((distance - this.priorDoorDistance) / elapsed, -10, 10) : 0;
        const doppler = soundSpeed / (soundSpeed + radial);
        approach(this.motor.source.playbackRate, (0.92 + motion * 0.13) * doppler, time, 0.055);
        approach(this.motor.level.gain, distance < 11 && time < this.motorTail ? 0.16 + 0.15 * motion : 0, time, 0.07);
        this.priorDoor = opening;
        this.priorDoorDistance = distance;
    }
}

export class MuseumAudio {
    private field: SoundField | undefined;
    private wanted = false;
    private operation = 0;
    private closed = false;
    private artworkPlaying = false;

    get pulse() { return this.field?.music.pulse ?? 0; }

    setArtworkPlaying(playing: boolean) {
        this.artworkPlaying = playing;
        this.field?.music.setArtworkPlaying(playing);
    }

    constructor(private media: HTMLAudioElement) {
        document.addEventListener('visibilitychange', this.onVisibility);
    }

    async enable() {
        if (this.closed) return false;
        const operation = ++this.operation;
        this.wanted = true;
        const browser = window as Window & { webkitAudioContext?: typeof AudioContext };
        const Context = window.AudioContext ?? browser.webkitAudioContext;
        if (!Context) return false;
        if (!this.field) {
            const ctx = new Context();
            try {
                this.field = new SoundField(ctx, this.media);
            } catch {
                void ctx.close().catch(() => {});
                return false;
            }
        }
        const field = this.field;
        if (document.hidden) return true;
        // Start both operations directly within the visitor's click handler.
        const resume = field.ctx.resume();
        field.music.setArtworkPlaying(this.artworkPlaying);
        try {
            await Promise.all([resume, field.music.enable()]);
        } catch {
            if (operation === this.operation) this.disable();
            return false;
        }
        if (operation !== this.operation) return false;
        field.setAudible(true);
        return true;
    }

    private stop() {
        this.operation++;
        this.field?.music.disable();
        this.field?.setAudible(false);
        if (this.field?.ctx.state === 'running') void this.field.ctx.suspend().catch(() => {});
    }

    private onVisibility = () => {
        if (!this.wanted) return;
        if (document.hidden) this.stop();
        else void this.enable();
    };

    disable() {
        this.wanted = false;
        this.stop();
    }

    update(camera: PerspectiveCamera, dt: number, frame: AudioFrame) {
        if (this.wanted && !document.hidden) this.field?.update(camera, dt, frame);
    }

    updateLift(status: LiftStatus | null) {
        this.field?.updateLift(status);
    }

    animalSound(voice: AnimalVoice, x: number, y: number, z: number) {
        if (this.wanted && !document.hidden) this.field?.animalSound(voice, x, y, z);
    }

    dispose() {
        this.closed = true;
        this.disable();
        document.removeEventListener('visibilitychange', this.onVisibility);
        if (this.field) {
            this.field.dispose();
            void this.field.ctx.close().catch(() => {});
        }
    }
}
