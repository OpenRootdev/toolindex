// Image uploads for avatars, listing logos and listing screenshots or GIFs.
// Files are checked by their bytes, decoded, stripped of metadata and stored under their content hash.
import { createHash } from 'node:crypto';
import sharp from 'sharp';

export const MEDIA_BUCKET = process.env.MEDIA_BUCKET || 'toolindex-org-media';
export const MEDIA_BASE = `https://storage.googleapis.com/${MEDIA_BUCKET}/`;
export const isUploaded = url => typeof url === 'string' && url.startsWith(MEDIA_BASE);

// Byte limits per upload kind, and the longest side each kind is scaled down to.
export const KINDS = {
  avatar: {bytes: 2 * 1024 * 1024, side: 512},
  logo: {bytes: 2 * 1024 * 1024, side: 1024},
  media: {bytes: 8 * 1024 * 1024, side: 1920}
};
const TYPES = {png: 'image/png', jpeg: 'image/jpeg', webp: 'image/webp', gif: 'image/gif'};
const EXT = {png: 'png', jpeg: 'jpg', webp: 'webp', gif: 'gif'};

export function sniff(buf) {
  if (Array.isArray(buf) || !Buffer.isBuffer(buf) || buf.length < 12) return '';
  if (buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'png';
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'jpeg';
  if (buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WEBP') return 'webp';
  if (['GIF87a', 'GIF89a'].includes(buf.toString('ascii', 0, 6))) return 'gif';
  return '';
}

class MediaProblem extends Error { constructor(status, message) { super(message); this.status = status; } }

async function hasTransparentCorners(imgBuf, format) {
  if (format === 'jpeg') return false;
  try {
    const {data, info} = await sharp(imgBuf, {limitInputPixels: 40e6}).ensureAlpha().raw().toBuffer({resolveWithObject: true});
    const w = info.width, h = info.height;
    if (!w || !h) return false;
    const corners = [[0, 0], [w - 1, 0], [0, h - 1], [w - 1, h - 1]];
    const transparentCorners = corners.filter(([x, y]) => data[(y * w + x) * 4 + 3] < 245).length;
    if (transparentCorners >= 3) return true;
    const edges = [[w >> 1, 0], [w >> 1, h - 1], [0, h >> 1], [w - 1, h >> 1]];
    return edges.filter(([x, y]) => data[(y * w + x) * 4 + 3] < 245).length >= 3;
  } catch {
    return false;
  }
}

// Returns {bytes, type, ext, width, height, frames, transparent}. Throws a 4xx problem for anything that is not a usable image.
export async function processImage(input, kind) {
  if (typeof kind !== 'string' || !Object.hasOwn(KINDS, kind)) throw new MediaProblem(400, 'Unknown upload kind.');
  if (Array.isArray(input) || !Buffer.isBuffer(input) || input.length === 0) throw new MediaProblem(400, 'Choose an image to upload.');
  const limits = KINDS[kind];
  if (input.length > limits.bytes) throw new MediaProblem(413, `Images for this field can be up to ${limits.bytes / 1048576} MB.`);
  const format = sniff(input);
  if (!format) throw new MediaProblem(415, 'Upload a PNG, JPG, WebP or GIF image.');
  let meta;
  try { meta = await sharp(input, {animated: true, limitInputPixels: 40e6}).metadata(); }
  catch { throw new MediaProblem(415, 'That image could not be read.'); }
  if (meta.format !== format) throw new MediaProblem(415, 'The file contents do not match an image type.');
  const frames = meta.pages || 1, height = meta.pageHeight || meta.height;
  if (frames > 600) throw new MediaProblem(413, 'Animations can have up to 600 frames.');
  // Re-encoding drops EXIF, GPS, XMP and comments, applies the camera rotation and scales large images down.
  const pipeline = sharp(input, {animated: true, limitInputPixels: 40e6}).rotate()
    .resize({width: limits.side, height: limits.side, fit: 'inside', withoutEnlargement: true});
  const encode = {png: p => p.png({compressionLevel: 9}), jpeg: p => p.jpeg({quality: 85, mozjpeg: true}),
    webp: p => p.webp({quality: 85}), gif: p => p.gif({effort: 7})}[format];
  let {data, info} = await encode(pipeline).toBuffer({resolveWithObject: true});
  // A GIF that needs no scaling keeps its original bytes when re-encoding would only make it bigger;
  // GIF carries no camera metadata, and its comment blocks never reach the page as markup.
  if (format === 'gif' && meta.width <= limits.side && height <= limits.side && data.length > input.length) data = input;
  if (data.length > limits.bytes) throw new MediaProblem(413, `Images for this field can be up to ${limits.bytes / 1048576} MB.`);
  const transparent = kind === 'logo' ? await hasTransparentCorners(data, format) : false;
  return {bytes: data, type: TYPES[format], ext: EXT[format], width: info.width, height: info.pageHeight || info.height, frames, transparent};
}

export const mediaKey = (bytes, ext) => createHash('sha256').update(bytes).digest('hex') + '.' + ext;

// Google Cloud Storage writer. The runtime account may only create objects, never overwrite or delete them.
export function gcsMedia({bucket = MEDIA_BUCKET} = {}) {
  let files;
  return {
    async put(key, bytes, type) {
      if (!files) { const {Storage} = await import('@google-cloud/storage'); files = new Storage().bucket(bucket); }
      try {
        await files.file(key).save(bytes, {resumable: false, contentType: type, preconditionOpts: {ifGenerationMatch: 0},
          metadata: {cacheControl: 'public, max-age=31536000, immutable', contentDisposition: 'inline'}});
      } catch (e) { if (e.code !== 412) throw e; } // 412: the same file is already stored.
      return MEDIA_BASE + key;
    }
  };
}

export function memoryMedia() {
  const objects = new Map();
  return {objects, async put(key, bytes, type) { objects.set(key, {bytes, type}); return MEDIA_BASE + key; }};
}
