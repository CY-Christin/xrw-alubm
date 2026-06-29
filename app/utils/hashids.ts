import Hashids from "hashids";

// 换成你自己的随机字符串：这个 salt 决定 URL 里 album id 的混淆方式
const hashids = new Hashids("change-me-to-your-own-random-salt", 6);

export function encodeId(id: number): string {
  return hashids.encode(id);
}

export function decodeId(hash: string): number | null {
  const decoded = hashids.decode(hash);
  return decoded.length > 0 ? (decoded[0] as number) : null;
}
