/**
 * CCITT Group 4 (ITU-T T.6), the lossless format fax machines and scanners use for black and white.
 * Each line is described by how its edges differ from the line above, which suits printed text.
 */

// Run-length codes from ITU-T T.4, as bit strings. Terminating codes are for runs of 0 to 63.
const WHITE = "00110101 000111 0111 1000 1011 1100 1110 1111 10011 10100 00111 01000 001000 000011 110100 110101 101010 101011 0100111 0001100 0001000 0010111 0000011 0000100 0101000 0101011 0010011 0100100 0011000 00000010 00000011 00011010 00011011 00010010 00010011 00010100 00010101 00010110 00010111 00101000 00101001 00101010 00101011 00101100 00101101 00000100 00000101 00001010 00001011 01010010 01010011 01010100 01010101 00100100 00100101 01011000 01011001 01011010 01011011 01001010 01001011 00110010 00110011 00110100".split(" ");
const BLACK = "0000110111 010 11 10 011 0011 0010 00011 000101 000100 0000100 0000101 0000111 00000100 00000111 000011000 0000010111 0000011000 0000001000 00001100111 00001101000 00001101100 00000110111 00000101000 00000010111 00000011000 000011001010 000011001011 000011001100 000011001101 000001101000 000001101001 000001101010 000001101011 000011010010 000011010011 000011010100 000011010101 000011010110 000011010111 000001101100 000001101101 000011011010 000011011011 000001010100 000001010101 000001010110 000001010111 000001100100 000001100101 000001010010 000001010011 000000100100 000000110111 000000111000 000000100111 000000101000 000001011000 000001011001 000000101011 000000101100 000001011010 000001100110 000001100111".split(" ");
// Make-up codes for 64, 128 … 1728, then codes for 1792 … 2560 that both colours share.
const WHITE_LONG = "11011 10010 010111 0110111 00110110 00110111 01100100 01100101 01101000 01100111 011001100 011001101 011010010 011010011 011010100 011010101 011010110 011010111 011011000 011011001 011011010 011011011 010011000 010011001 010011010 011000 010011011".split(" ");
const BLACK_LONG = "0000001111 000011001000 000011001001 000001011011 000000110011 000000110100 000000110101 0000001101100 0000001101101 0000001001010 0000001001011 0000001001100 0000001001101 0000001110010 0000001110011 0000001110100 0000001110101 0000001110110 0000001110111 0000001010010 0000001010011 0000001010100 0000001010101 0000001011010 0000001011011 0000001100100 0000001100101".split(" ");
const BOTH_LONG = "00000001000 00000001100 00000001101 000000010010 000000010011 000000010100 000000010101 000000010110 000000010111 000000011100 000000011101 000000011110 000000011111".split(" ");

type Code = [bits: number, length: number];
const code = (s: string): Code => [parseInt(s, 2), s.length];
const TERMINATING = [WHITE.map(code), BLACK.map(code)];
const MAKEUP = [[...WHITE_LONG, ...BOTH_LONG].map(code), [...BLACK_LONG, ...BOTH_LONG].map(code)];
// Vertical mode, for an edge from 3 dots left to 3 dots right of the one above.
const VERTICAL = ["0000010", "000010", "010", "1", "011", "000011", "0000011"].map(code);
const PASS = code("0001");
const HORIZONTAL = code("001");
const END = code("000000000001");

/** `bits` holds rows padded to whole bytes, most significant bit first, with 1 for white. */
export function encodeG4(bits: Uint8Array, width: number, height: number): Uint8Array<ArrayBuffer> {
  const stride = Math.ceil(width / 8);
  let out = new Uint8Array(Math.max(1024, bits.length >> 3));
  let length = 0;
  let pending = 0;
  let count = 0;
  const put = ([value, size]: Code) => {
    pending = (pending << size) | value;
    count += size;
    while (count >= 8) {
      if (length === out.length) {
        const bigger = new Uint8Array(out.length * 2);
        bigger.set(out);
        out = bigger;
      }
      count -= 8;
      out[length++] = pending >> count;
    }
    pending &= (1 << count) - 1;
  };
  const run = (colour: number, n: number) => {
    while (n >= 2560) {
      put(MAKEUP[colour][39]);
      n -= 2560;
    }
    if (n >= 64) put(MAKEUP[colour][(n >> 6) - 1]);
    put(TERMINATING[colour][n & 63]);
  };

  // Positions where the colour changes, padded with the width so look-ups never run off the end.
  let above = new Int32Array(width + 4).fill(width);
  let here = new Int32Array(width + 4);
  for (let y = 0; y < height; y++) {
    let edges = 0;
    let last = 1; // every line starts white
    for (let x = 0; x < width; x++) {
      // Most of a printed page is white, eight dots at a time.
      if (last === 1 && (x & 7) === 0 && x + 8 <= width && bits[y * stride + (x >> 3)] === 0xff) {
        x += 7;
        continue;
      }
      const dot = (bits[y * stride + (x >> 3)] >> (7 - (x & 7))) & 1;
      if (dot !== last) {
        here[edges++] = x;
        last = dot;
      }
    }
    here.fill(width, edges);

    let a0 = -1;
    let colour = 0; // 0 white, 1 black
    let i = 0; // first edge of this line past a0
    let j = 0; // first edge of the line above past a0
    while (a0 < width) {
      while (here[i] <= a0 && here[i] < width) i++;
      while (above[j] <= a0 && above[j] < width) j++;
      const a1 = here[i];
      // The matching edge above must turn to the other colour: even positions turn black.
      const k = (j & 1) === colour ? j : j + 1;
      const b1 = above[k];
      const b2 = above[k + 1];
      if (b2 < a1) {
        put(PASS);
        a0 = b2;
      } else if (Math.abs(a1 - b1) <= 3) {
        put(VERTICAL[a1 - b1 + 3]);
        a0 = a1;
        colour ^= 1;
      } else {
        const a2 = here[i + 1];
        put(HORIZONTAL);
        run(colour, a1 - Math.max(a0, 0));
        run(colour ^ 1, a2 - a1);
        a0 = a2;
      }
    }
    [above, here] = [here, above];
  }
  put(END);
  put(END);
  if (count) put([0, 8 - count]);
  return out.slice(0, length);
}
