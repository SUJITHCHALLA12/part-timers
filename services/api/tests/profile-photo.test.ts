import request from "supertest";
import { createApp } from "../src/app";
import { signAccessToken } from "../src/modules/auth/tokens";
import { cleanPhoto, MAX_PHOTO_BYTES } from "../src/modules/profiles/photo";
import type {
  ProfilesV1Repository, StoredPhoto
} from "../src/modules/profiles/profiles-v1.repository";
import type { CleanPhoto, PhotoKind } from "../src/modules/profiles/photo";

const SECRET = "profile-photo-test-secret-at-least-32-chars";
const WORKER = "00000000-0000-4000-8000-000000000601";
const EMPLOYER = "00000000-0000-4000-8000-000000000602";
const STRANGER = "00000000-0000-4000-8000-000000000603";
const config = { nodeEnv: "test" as const, port: 3000, corsOrigins: [], jwtSecret: SECRET };
const token = (id: string, role: "worker" | "employer") =>
  signAccessToken({ id, role, displayName: null, area: null }, SECRET);
const auth = (id: string, role: "worker" | "employer") =>
  ({ Authorization: `Bearer ${token(id, role)}` });

// Minimal JPEG: SOI, APP1 EXIF segment with fake GPS text, DQT, SOS+data, EOI.
function jpegWithExif(): Buffer {
  const exif = Buffer.from("Exif\0\0GPS-LAT-LONG-SECRET", "binary");
  const app1 = Buffer.alloc(4 + exif.length);
  app1[0] = 0xff; app1[1] = 0xe1; app1.writeUInt16BE(exif.length + 2, 2);
  exif.copy(app1, 4);
  const dqt = Buffer.from([0xff, 0xdb, 0x00, 0x04, 0x00, 0x10]);
  const sof = Buffer.from([0xff, 0xc0, 0x00, 0x0b, 0x08, 0x00, 0x50,
    0x00, 0x64, 0x01, 0x01, 0x11, 0x00]); // 100x80
  const sos = Buffer.from([0xff, 0xda, 0x00, 0x08, 0x01, 0x01, 0x00, 0x00, 0x3f, 0x00,
    0x11, 0x22, 0xff, 0xd9]);
  return Buffer.concat([Buffer.from([0xff, 0xd8]), app1, dqt, sof, sos]);
}
function pngWithText(): Buffer {
  const chunk = (type: string, data: Buffer) => {
    const out = Buffer.alloc(12 + data.length);
    out.writeUInt32BE(data.length, 0); out.write(type, 4, "ascii");
    data.copy(out, 8); return out;
  };
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", (() => { const b = Buffer.alloc(13);
      b.writeUInt32BE(100, 0); b.writeUInt32BE(80, 4); return b; })()),
    chunk("tEXt", Buffer.from("Location\0home-address-secret")),
    chunk("eXIf", Buffer.from("gps-secret")),
    chunk("IDAT", Buffer.from([1, 2, 3])),
    chunk("IEND", Buffer.alloc(0))
  ]);
}

describe("cleanPhoto", () => {
  it("strips JPEG EXIF and keeps image segments", () => {
    const { contentType, data } = cleanPhoto(jpegWithExif());
    expect(contentType).toBe("image/jpeg");
    expect(data.includes("GPS-LAT-LONG-SECRET")).toBe(false);
    expect(data.includes("Exif")).toBe(false);
    expect(data[0]).toBe(0xff); expect(data[1]).toBe(0xd8);
    expect(data.includes(Buffer.from([0xff, 0xdb]))).toBe(true);
  });
  it("strips PNG text/EXIF chunks", () => {
    const { data } = cleanPhoto(pngWithText());
    expect(data.includes("home-address-secret")).toBe(false);
    expect(data.includes("gps-secret")).toBe(false);
    expect(data.includes("IDAT")).toBe(true);
  });
  it("rejects oversize dimensions from crafted headers", () => {
    const jpeg = Buffer.from(jpegWithExif());
    const sofAt = jpeg.indexOf(Buffer.from([0xff, 0xc0]));
    jpeg.writeUInt16BE(8000, sofAt + 7); // width
    expect(() => cleanPhoto(jpeg)).toThrow(/4096/);
    const png = Buffer.from(pngWithText());
    png.writeUInt32BE(5000, 16); png.writeUInt32BE(5000, 20);
    expect(() => cleanPhoto(png)).toThrow(/4096/);
    const webpChunk = (type: string, data: Buffer) => {
      const out = Buffer.alloc(8 + data.length + (data.length % 2));
      out.write(type, 0, "ascii"); out.writeUInt32LE(data.length, 4);
      data.copy(out, 8); return out;
    };
    const vp8x = Buffer.alloc(10);
    vp8x.writeUIntLE(4999, 4, 3); vp8x.writeUIntLE(99, 7, 3); // 5000x100
    const body = Buffer.concat([Buffer.from("WEBP"), webpChunk("VP8X", vp8x),
      webpChunk("VP8 ", Buffer.alloc(10))]);
    const riff = Buffer.alloc(8); riff.write("RIFF", 0, "ascii");
    riff.writeUInt32LE(body.length, 4);
    expect(() => cleanPhoto(Buffer.concat([riff, body]))).toThrow(/4096/);
    // VP8L small image passes dimension check
    const vp8l = Buffer.alloc(5); vp8l[0] = 0x2f;
    vp8l.writeUInt32LE(99 | (79 << 14), 1); // 100x80
    const body2 = Buffer.concat([Buffer.from("WEBP"), webpChunk("VP8L", vp8l)]);
    const riff2 = Buffer.alloc(8); riff2.write("RIFF", 0, "ascii");
    riff2.writeUInt32LE(body2.length, 4);
    expect(cleanPhoto(Buffer.concat([riff2, body2])).contentType)
      .toBe("image/webp");
  });
  it("rejects non-images and oversize files", () => {
    expect(() => cleanPhoto(Buffer.from("not an image"))).toThrow();
    expect(() => cleanPhoto(Buffer.alloc(0))).toThrow();
    const big = Buffer.concat([Buffer.from([0xff, 0xd8]),
      Buffer.alloc(MAX_PHOTO_BYTES)]);
    expect(() => cleanPhoto(big)).toThrow(/2 MB/);
  });
});

function fakeRepository() {
  const photos = new Map<string, StoredPhoto>();
  const appliedTo = new Set<string>(); // "employerId:workerId"
  const repo = {
    photos, appliedTo,
    async getQuickStart() { return null; },
    async putQuickStart() { throw new Error("unused"); },
    async getWorkerProfile() { return null; },
    async putWorkerProfile() { throw new Error("unused"); },
    async putAvailability() { return []; },
    async getEmployerProfile(id: string) {
      return id === EMPLOYER ? { user_id: EMPLOYER } : null;
    },
    async putEmployerProfile() { throw new Error("unused"); },
    async getApplicationWorkerProfile() { throw new Error("unused"); },
    async getPublicEmployerProfile(id: string) {
      return id === EMPLOYER ? { user_id: EMPLOYER } : null;
    },
    async createReport() { return { id: WORKER, status: "open" }; },
    async blockUser() {}, async unblockUser() {},
    async listBlocks() { return []; },
    async putPhoto(userId: string, kind: PhotoKind, photo: CleanPhoto) {
      const updated_at = new Date().toISOString();
      photos.set(`${userId}:${kind}`, { ...photo, updated_at });
      return { updated_at };
    },
    async deletePhoto(userId: string, kind: PhotoKind) {
      return photos.delete(`${userId}:${kind}`);
    },
    async getPhoto(userId: string, kind: PhotoKind) {
      return photos.get(`${userId}:${kind}`) ?? null;
    },
    async canViewWorkerPhoto(viewerId: string, workerId: string) {
      return viewerId === workerId || appliedTo.has(`${viewerId}:${workerId}`);
    }
  };
  return repo as unknown as ProfilesV1Repository & typeof repo;
}

describe("profile photo routes", () => {
  const setup = () => {
    const repository = fakeRepository();
    return { repository,
      server: createApp(config, undefined, { profilesV1Repository: repository }) };
  };

  it("upload, change and remove worker photo", async () => {
    const { server, repository } = setup();
    const up = await request(server).put("/api/v1/me/worker-profile/photo")
      .set(auth(WORKER, "worker")).set("Content-Type", "image/jpeg")
      .send(jpegWithExif());
    expect(up.status).toBe(200);
    expect(up.body.data.photo_url).toContain(`/api/v1/workers/${WORKER}/photo`);
    expect(repository.photos.get(`${WORKER}:worker`)!.data
      .includes("GPS-LAT-LONG-SECRET")).toBe(false);

    const change = await request(server).put("/api/v1/me/worker-profile/photo")
      .set(auth(WORKER, "worker")).set("Content-Type", "image/png")
      .send(pngWithText());
    expect(change.status).toBe(200);
    expect(repository.photos.get(`${WORKER}:worker`)!.contentType).toBe("image/png");

    const remove = await request(server).delete("/api/v1/me/worker-profile/photo")
      .set(auth(WORKER, "worker"));
    expect(remove.status).toBe(200);
    expect(remove.body.data.photo_url).toBeNull();
    expect(repository.photos.has(`${WORKER}:worker`)).toBe(false);
    const gone = await request(server).get(`/api/v1/workers/${WORKER}/photo`)
      .set(auth(WORKER, "worker"));
    expect(gone.status).toBe(404);
  });

  it("rejects wrong type and oversize uploads", async () => {
    const { server } = setup();
    const wrong = await request(server).put("/api/v1/me/worker-profile/photo")
      .set(auth(WORKER, "worker")).set("Content-Type", "image/jpeg")
      .send(Buffer.from("plain text pretending"));
    expect(wrong.status).toBe(400);
    const big = await request(server).put("/api/v1/me/employer-profile/photo")
      .set(auth(EMPLOYER, "employer")).set("Content-Type", "image/jpeg")
      .send(Buffer.concat([Buffer.from([0xff, 0xd8]),
        Buffer.alloc(MAX_PHOTO_BYTES + 1)]));
    expect(big.status).toBe(413);
    const noAuth = await request(server).put("/api/v1/me/worker-profile/photo")
      .set("Content-Type", "image/jpeg").send(jpegWithExif());
    expect(noAuth.status).toBe(401);
  });

  it("worker photo only for self and employers applied to; employer photo public", async () => {
    const { server, repository } = setup();
    await request(server).put("/api/v1/me/worker-profile/photo")
      .set(auth(WORKER, "worker")).set("Content-Type", "image/jpeg")
      .send(jpegWithExif());
    await request(server).put("/api/v1/me/employer-profile/photo")
      .set(auth(EMPLOYER, "employer")).set("Content-Type", "image/png")
      .send(pngWithText());

    expect((await request(server).get(`/api/v1/workers/${WORKER}/photo`)
      .set(auth(WORKER, "worker"))).status).toBe(200);
    expect((await request(server).get(`/api/v1/workers/${WORKER}/photo`)
      .set(auth(STRANGER, "employer"))).status).toBe(404);
    expect((await request(server).get(`/api/v1/workers/${WORKER}/photo`)).status)
      .toBe(401);
    repository.appliedTo.add(`${EMPLOYER}:${WORKER}`);
    const seen = await request(server).get(`/api/v1/workers/${WORKER}/photo`)
      .set(auth(EMPLOYER, "employer"));
    expect(seen.status).toBe(200);
    expect(seen.headers["content-type"]).toContain("image/jpeg");

    const pub = await request(server).get(`/api/v1/employers/${EMPLOYER}/photo`);
    expect(pub.status).toBe(200);
    expect(pub.headers["content-type"]).toContain("image/png");
  });
  it("employer photo needs an employer profile; worker photo no-store", async () => {
    const { server } = setup();
    const up = await request(server).put("/api/v1/me/employer-profile/photo")
      .set(auth(STRANGER, "employer")).set("Content-Type", "image/png")
      .send(pngWithText());
    expect(up.status).toBe(404);
    const pub = await request(server).get(`/api/v1/employers/${STRANGER}/photo`);
    expect(pub.status).toBe(404);
    await request(server).put("/api/v1/me/worker-profile/photo")
      .set(auth(WORKER, "worker")).set("Content-Type", "image/jpeg")
      .send(jpegWithExif());
    const seen = await request(server).get(`/api/v1/workers/${WORKER}/photo`)
      .set(auth(WORKER, "worker"));
    expect(seen.headers["cache-control"]).toContain("no-store");
  });
});
