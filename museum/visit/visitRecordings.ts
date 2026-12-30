import { assetUrl } from '../editorial/collection';

const directory = './src/assets/audio/visit/';

export const recordingUrls = {
    day: assetUrl(directory + 'day.mp3'),
    night: assetUrl(directory + 'night.mp3'),
    birds: assetUrl(directory + 'birds.mp3'),
    water: assetUrl(directory + 'water.mp3'),
    lift: assetUrl(directory + 'lift.mp3'),
    wood: assetUrl(directory + 'wood.mp3'),
    stone: assetUrl(directory + 'stone.mp3'),
    leaves: assetUrl(directory + 'leaves.mp3'),
    purr: assetUrl(directory + 'purr.mp3'),
    bark: assetUrl(directory + 'bark.mp3'),
};

// Each step recording holds four isolated impacts, spaced 600 ms apart.
const stepClips = [0, 0.6, 1.2, 1.8].map((offset) => ({ offset, duration: 0.46 }));
export const footstepClips = { wood: stepClips, stone: stepClips, leaves: stepClips };
