/**
 * CRC-32 utility (IEEE 802.3 / PKZIP polynomial 0xEDB88320).
 *
 * Used by both xlsxBuilder (to record CRC in ZIP headers) and xlsxParser
 * (to verify decompressed entry data against the CRC stored in the ZIP
 * central directory).
 *
 * The lookup table is built once at module load time.
 */

const TABLE: Uint32Array = (() => {
  const t = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let j = 0; j < 8; j++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    t[i] = c;
  }
  return t;
})();

/**
 * Compute the CRC-32 checksum of a Buffer.
 * Returns an unsigned 32-bit integer.
 */
export function crc32(buf: Buffer): number {
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    crc = TABLE[(crc ^ buf[i]!) & 0xff]! ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}
