import { ApiError } from "../../errors";

export const MAX_PHOTO_BYTES = 2 * 1024 * 1024;
export type PhotoKind = "worker" | "employer";
export interface CleanPhoto { contentType: string; data: Buffer }

const invalid = (message: string) =>
  new ApiError(400, "PHOTO_INVALID", message);

/**
 * Validate by magic bytes (never the client's claimed type) and strip
 * metadata segments/chunks so EXIF location, camera and text data can
 * never reach storage. Image data itself is not re-encoded.
 */
export function cleanPhoto(input: Buffer): CleanPhoto {
  if (!Buffer.isBuffer(input) || input.length === 0) {
    throw invalid("Choose a photo to upload");
  }
  if (input.length > MAX_PHOTO_BYTES) {
    throw new ApiError(413, "PHOTO_TOO_LARGE", "Photo must be 2 MB or smaller");
  }
  if (input[0] === 0xff && input[1] === 0xd8) {
    return { contentType: "image/jpeg", data: stripJpeg(input) };
  }
  if (input.subarray(0, 8).equals(
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) {
    return { contentType: "image/png", data: stripPng(input) };
  }
  if (input.subarray(0, 4).toString("ascii") === "RIFF" &&
      input.subarray(8, 12).toString("ascii") === "WEBP") {
    return { contentType: "image/webp", data: stripWebp(input) };
  }
  throw invalid("Photo must be a JPEG, PNG or WebP image");
}

function stripJpeg(input: Buffer): Buffer {
  const parts: Buffer[] = [input.subarray(0, 2)];
  let offset = 2;
  while (offset < input.length) {
    if (input[offset] !== 0xff) throw invalid("That JPEG file is damaged");
    let marker = input[offset + 1];
    while (marker === 0xff) { offset += 1; marker = input[offset + 1]; }
    if (marker === 0xd9) { parts.push(input.subarray(offset, offset + 2)); break; }
    if (marker === 0xda) { // start of scan: rest is image data
      parts.push(input.subarray(offset));
      break;
    }
    if (offset + 4 > input.length) throw invalid("That JPEG file is damaged");
    const length = input.readUInt16BE(offset + 2);
    if (length < 2 || offset + 2 + length > input.length) {
      throw invalid("That JPEG file is damaged");
    }
    const isApp = marker >= 0xe0 && marker <= 0xef; // APP0-APP15: EXIF/XMP/etc
    const isComment = marker === 0xfe;
    if (!isApp && !isComment) parts.push(input.subarray(offset, offset + 2 + length));
    offset += 2 + length;
  }
  return Buffer.concat(parts);
}

const PNG_DROP = new Set(["eXIf", "tEXt", "iTXt", "zTXt", "tIME"]);
function stripPng(input: Buffer): Buffer {
  const parts: Buffer[] = [input.subarray(0, 8)];
  let offset = 8;
  let sawEnd = false;
  while (offset + 12 <= input.length) {
    const length = input.readUInt32BE(offset);
    const type = input.subarray(offset + 4, offset + 8).toString("ascii");
    const end = offset + 12 + length;
    if (end > input.length) throw invalid("That PNG file is damaged");
    if (!PNG_DROP.has(type)) parts.push(input.subarray(offset, end));
    offset = end;
    if (type === "IEND") { sawEnd = true; break; }
  }
  if (!sawEnd) throw invalid("That PNG file is damaged");
  return Buffer.concat(parts);
}

function stripWebp(input: Buffer): Buffer {
  const chunks: Buffer[] = [];
  let offset = 12;
  while (offset + 8 <= input.length) {
    const type = input.subarray(offset, offset + 4).toString("ascii");
    const length = input.readUInt32LE(offset + 4);
    const end = offset + 8 + length + (length % 2);
    if (end > input.length) throw invalid("That WebP file is damaged");
    if (type !== "EXIF" && type !== "XMP ") {
      const chunk = Buffer.from(input.subarray(offset, end));
      if (type === "VP8X" && chunk.length > 8) {
        chunk[8] &= ~0x0c; // clear EXIF/XMP feature flags
      }
      chunks.push(chunk);
    }
    offset = end;
  }
  if (chunks.length === 0) throw invalid("That WebP file is damaged");
  const body = Buffer.concat([Buffer.from("WEBP", "ascii"), ...chunks]);
  const header = Buffer.alloc(8);
  header.write("RIFF", 0, "ascii");
  header.writeUInt32LE(body.length, 4);
  return Buffer.concat([header, body]);
}
