import { assetUrl } from '../editorial/collection';
import type { HallId, Place } from '../world/groundPlan';

const songs: Record<HallId, string> = {
    music: 'icsilviu-dark-saxophone-10-585133.mp3',
    material: 'greenstarfire-abstract-ambient-197859.mp3',
    gallery: 'ruslansikunov-lonely-saxophone-371630.mp3',
    light: 'leberch-piano-melancholic-611634.mp3',
};

export function isMusicRoom(room: Place): room is HallId {
    return Object.hasOwn(songs, room);
}

// Keep the same gesture-authorized media element as the visitor changes rooms.
// Long tracks stream into the positional speakers instead of occupying decoded PCM memory.
export class GalleryMusic {
    readonly output: AnalyserNode;
    private readonly gain: GainNode;
    private readonly spectrum = new Uint8Array(128);
    private song = 'ambient_sound.mp3';
    private active = false;
    private viewing = false;
    private pauseTimer?: ReturnType<typeof setTimeout>;
    private averageEnergy = 0;
    private sampleTime = 0;

    constructor(private ctx: AudioContext, private media: HTMLAudioElement) {
        this.gain = ctx.createGain();
        this.output = ctx.createAnalyser();
        this.output.fftSize = 256;
        this.output.smoothingTimeConstant = 0.58;
        ctx.createMediaElementSource(media).connect(this.gain).connect(this.output);
    }

    get pulse() {
        if (!this.active || this.media.paused || this.ctx.state !== 'running') return 0;
        this.output.getByteFrequencyData(this.spectrum);
        let power = 0;
        for (let i = 1; i < 13; i++) power += this.spectrum[i] ** 2;
        const energy = Math.sqrt(power / 12) / 255;
        const now = this.ctx.currentTime;
        const elapsed = now - this.sampleTime;
        if (!this.sampleTime || elapsed > 1) this.averageEnergy = energy;
        else this.averageEnergy += (energy - this.averageEnergy) * (1 - Math.exp(-elapsed / 0.7));
        this.sampleTime = now;
        return Math.min(1, energy * 0.45 + Math.max(0, energy - this.averageEnergy) * 4.2);
    }

    private fade(value: number, seconds: number) {
        const gain = this.gain.gain, now = this.ctx.currentTime;
        if (typeof gain.cancelAndHoldAtTime === 'function') gain.cancelAndHoldAtTime(now);
        else {
            const current = gain.value;
            gain.cancelScheduledValues(now);
            gain.setValueAtTime(current, now);
        }
        gain.linearRampToValueAtTime(value, now + seconds);
    }

    async enable() {
        this.active = true;
        if (this.viewing) return;
        const song = this.song;
        try {
            await this.media.play();
        } catch (err) {
            // Changing tracks can cancel the first play promise during a room transition.
            if (this.song === song && !this.viewing && this.active) throw err;
        }
    }

    disable() {
        clearTimeout(this.pauseTimer);
        this.active = false;
        this.media.pause();
        this.gain.gain.cancelScheduledValues(this.ctx.currentTime);
        this.gain.gain.setValueAtTime(this.viewing ? 0 : 1, this.ctx.currentTime);
    }

    setRoom(room: Place) {
        const song = isMusicRoom(room) ? songs[room] : 'ambient_sound.mp3';
        if (song === this.song) return;
        this.song = song;
        this.sampleTime = 0;
        this.media.src = assetUrl('./src/assets/audio/' + song);
        if (this.active && !this.viewing) {
            this.gain.gain.cancelScheduledValues(this.ctx.currentTime);
            this.gain.gain.setValueAtTime(0, this.ctx.currentTime);
            this.fade(1, 0.65);
            void this.media.play().catch(() => {});
        }
    }

    setArtworkPlaying(playing: boolean) {
        if (this.viewing === playing) return;
        this.viewing = playing;
        clearTimeout(this.pauseTimer);
        if (playing) {
            this.fade(0, 2);
            this.pauseTimer = setTimeout(() => this.media.pause(), 2000);
        } else {
            if (this.active && this.media.paused) void this.media.play().catch(() => {});
            this.fade(1, 0.85);
        }
    }
}
