// Data the server rendered the first paint from. The client hydrates against
// exactly this, so the markup matches and the page is interactive from the
// first byte instead of waiting for the bundle and a round trip.
export type Boot = {
  lang: 'ar' | 'en';
  route: string;
  user: { id: string; username: string; role: string; name: { ar: string; en: string } } | null;
  pending: number;
  dashboard?: any;
};

let boot: Boot | null = null;

export function setBoot(b: Boot | null) {
  boot = b;
}

export function getBoot(): Boot | null {
  return boot;
}
