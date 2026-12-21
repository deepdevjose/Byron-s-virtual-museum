// Run on the unbundled sources. The manifest stays private to the build.
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath, URL } from 'node:url';
import process from 'node:process';
import console from 'node:console';

const root = fileURLToPath(new URL('../../', import.meta.url));
const file = (location) => join(root, location);
const readJSON = (location) => JSON.parse(readFileSync(file(location), 'utf8'));
const catalog = readJSON('src/data/artworks.json');
const manifest = readJSON('content/asset-provenance.json');
const ids = new Set(catalog.map(({ id }) => id));
const release = process.argv.includes('--release');
const issues = [];
const held = new Set();
const records = new Map();
const locations = new Map();
const statuses = new Set(['pending', 'approved', 'restricted', 'rejected']);
const today = new Date().toISOString().slice(0, 10);

function walk(dir) {
    return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
        const path = join(dir, entry.name);
        if (entry.isDirectory()) return walk(path);
        if (!entry.isFile()) issues.push('Unexpected non-file asset: ' + relative(root, path));
        return [relative(root, path)];
    });
}
const distributed = new Set([...walk(file('src/assets')), ...walk(file('src/3d')), ...walk(file('public'))]);
const requiredSourceFiles = new Set([
    'museum/diagnostics/fixture.glb',
    'node_modules/three/examples/jsm/libs/basis/basis_transcoder.js',
    'node_modules/three/examples/jsm/libs/basis/basis_transcoder.wasm',
]);
const expected = new Set([...distributed, ...requiredSourceFiles]);
for (const work of catalog) {
    for (const path of [work.image, work.video, work.audio].filter(Boolean)) {
        expected.add(path.replace(/^\.\//, ''));
    }
}

function isDate(value) {
    if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
    const date = new Date(value + 'T00:00:00Z');
    return Number.isFinite(date.valueOf()) && date.toISOString().startsWith(value);
}

if (manifest.schemaVersion !== 1) issues.push('Unsupported provenance schema');
for (const asset of manifest.assets) {
    const id = asset.assetId;
    const location = asset.pathOrDeliveryUrl;
    const profile = manifest.rightsProfiles[asset.rightsProfile];
    const rights = { ...profile, ...asset };
    if (!id || records.has(id)) issues.push('Missing or duplicate assetId: ' + id);
    if (!location || locations.has(location)) issues.push('Missing or duplicate location: ' + location);
    if (!profile || !statuses.has(asset.status)) issues.push(id + ': invalid rights profile or status');
    if (!asset.kind || !asset.sourceUri || !Array.isArray(asset.artworkIds) || asset.artworkIds.some((workId) => !ids.has(workId))) {
        issues.push(id + ': invalid type, source or artwork reference');
    }
    if (!expected.has(location)) issues.push(id + ': obsolete or unexpected location ' + location);
    else if (/^https:\/\//.test(location)) {
        if (!asset.sha256 && !asset.verification) issues.push(id + ': missing hash or remote verification status');
    } else if (!existsSync(file(location))) issues.push(id + ': missing local asset ' + location);
    else {
        const digest = createHash('sha256').update(readFileSync(file(location))).digest('hex');
        if (digest !== asset.sha256) issues.push(id + ': SHA-256 mismatch for ' + location);
    }
    if (asset.sourceUri?.startsWith('repo:') && !existsSync(file(asset.sourceUri.slice(5)))) issues.push(id + ': missing source reference');
    if (rights.validUntil != null && !isDate(rights.validUntil)) issues.push(id + ': invalid permission date');
    if (['approved', 'restricted'].includes(asset.status)) {
        for (const key of ['rightsHolder', 'licenseIdOrTerms', 'evidenceRef', 'attributionText', 'reviewedBy']) {
            if (typeof rights[key] !== 'string' || !rights[key].trim()) issues.push(id + ': missing review field ' + key);
        }
        if (!isDate(rights.reviewedAt) || rights.reviewedAt > today) issues.push(id + ': invalid review date');
        if (!Array.isArray(rights.permittedUses) || !rights.permittedUses.includes('web-publication')) held.add(id);
        if (asset.status === 'restricted' && (!rights.restrictions?.length || !rights.conditionsReviewRef)) held.add(id);
        if (rights.validUntil && rights.validUntil < today) held.add(id);
    } else held.add(id);
    records.set(id, rights);
    locations.set(location, asset);
}
for (const path of expected) {
    if (!locations.has(path)) issues.push('Missing provenance: ' + path);
}
for (const work of catalog) {
    for (const path of [work.image, work.video, work.audio].filter(Boolean)) {
        if (!locations.get(path.replace(/^\.\//, ''))?.artworkIds.includes(work.id)) issues.push('Missing artwork relationship: ' + work.id + ' → ' + path);
    }
}
for (const asset of records.values()) {
    let current = asset;
    const seen = new Set([asset.assetId]);
    while (current.derivedFrom) {
        if (!current.transform) issues.push(current.assetId + ': missing transformation');
        const parent = records.get(current.derivedFrom);
        if (!parent || seen.has(parent.assetId)) {
            issues.push(asset.assetId + ': invalid derivative chain');
            break;
        }
        if (!parent.permittedUses?.includes('derivatives') || held.has(parent.assetId)) held.add(asset.assetId);
        seen.add(parent.assetId);
        current = parent;
    }
}
if (issues.length) {
    for (const issue of issues) console.error(issue);
    process.exitCode = 1;
}
// The architectural comparison fixture is an unshipped development entry point.
const releaseHeld = [...held].filter((id) => records.get(id)?.pathOrDeliveryUrl !== 'museum/diagnostics/fixture.glb');
if (release && releaseHeld.length) {
    console.error('Release blocked: ' + releaseHeld.length + ' assets lack current permission for this distribution. See content/asset-provenance.json.');
    process.exitCode = 1;
}
console.log('Provenance: ' + records.size + ' assets, ' + releaseHeld.length + ' held for release, ' + issues.length + ' inventory errors.');
