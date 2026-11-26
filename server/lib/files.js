import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { MAX_SCENE_PHOTO_BYTES } from '../constants.js';
import { badRequest } from './errors.js';

const DATA_URL = /^data:(image\/(?:jpeg|png));base64,([A-Za-z0-9+/\s]*={0,2})$/;

const SIGNATURES = {
  'image/jpeg': [0xff, 0xd8, 0xff],
  'image/png': [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a],
  'application/pdf': [0x25, 0x50, 0x44, 0x46], // %PDF
};

export function matchesSignature(buffer, mimeType) {
  const signature = SIGNATURES[mimeType];
  if (!signature || !buffer || buffer.length < signature.length) return false;
  return signature.every((byte, index) => buffer[index] === byte);
}

export function readFileHead(filePath, length = 8) {
  const handle = fs.openSync(filePath, 'r');
  try {
    const buffer = Buffer.alloc(length);
    const bytesRead = fs.readSync(handle, buffer, 0, length, 0);
    return buffer.subarray(0, bytesRead);
  } finally {
    fs.closeSync(handle);
  }
}

export function createFileStore(uploadDir) {
  const sceneDir = path.join(uploadDir, 'emergency-scenes');
  const documentDir = path.join(uploadDir, 'responder-documents');
  fs.mkdirSync(sceneDir, { recursive: true });
  fs.mkdirSync(documentDir, { recursive: true });
  const root = path.resolve(uploadDir);

  function isInsideUploads(filePath) {
    const resolved = path.resolve(filePath);
    return resolved.startsWith(root + path.sep);
  }

  /** Validates a scene photo data URL (JPEG/PNG, base64, non-empty, at most 5 MB decoded). */
  function decodeScenePhoto(value) {
    if (typeof value !== 'string' || value.length === 0) {
      throw badRequest('A photo of the scene is required.');
    }
    const match = DATA_URL.exec(value);
    if (!match) throw badRequest('The scene photo must be a JPEG or PNG image.');
    const mimeType = match[1];
    const buffer = Buffer.from(match[2].replace(/\s/g, ''), 'base64');
    if (buffer.length === 0) throw badRequest('The scene photo is empty. Please take the photo again.');
    if (buffer.length > MAX_SCENE_PHOTO_BYTES) {
      throw badRequest('The photo is too large. Please upload a smaller image.');
    }
    if (!matchesSignature(buffer, mimeType)) {
      throw badRequest('The scene photo could not be read. Please take the photo again.');
    }
    return { mimeType, buffer };
  }

  function saveScenePhoto({ mimeType, buffer }) {
    const filename = `${crypto.randomUUID()}${mimeType === 'image/png' ? '.png' : '.jpg'}`;
    const filePath = path.join(sceneDir, filename);
    fs.writeFileSync(filePath, buffer, { flag: 'wx' });
    return { filename, path: filePath };
  }

  function removeFile(filePath) {
    if (!filePath || !isInsideUploads(filePath)) return false;
    try {
      fs.unlinkSync(filePath);
      return true;
    } catch (error) {
      if (error.code !== 'ENOENT') console.warn(`[files] Could not delete ${path.basename(filePath)}: ${error.message}`);
      return false;
    }
  }

  function fileExists(filePath) {
    return Boolean(filePath) && isInsideUploads(filePath) && fs.existsSync(filePath);
  }

  return {
    sceneDir,
    documentDir,
    decodeScenePhoto,
    saveScenePhoto,
    removeFile,
    fileExists,
    isInsideUploads,
  };
}
