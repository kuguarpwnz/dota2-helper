import type os from 'node:os';

const VIRTUAL_ADAPTER = /vEthernet|WSL|Hyper-V|VirtualBox|VMware|vboxnet|docker|br-|veth|utun|tailscale|zerotier/i;
const LOOPBACK = new Set(['127.0.0.1', '::1', '::ffff:127.0.0.1']);
const PREFERRED_RANGES = [/^192\.168\./, /^10\./, /^172\.(1[6-9]|2\d|3[01])\./];

export function lanAddresses(interfaces: NodeJS.Dict<os.NetworkInterfaceInfo[]>): string[] {
  const ranked = Object.entries(interfaces).flatMap(([name, infos = []]) =>
    infos
      .filter((info) => info.family === 'IPv4' && !info.internal && !info.address.startsWith('169.254.'))
      .map((info) => ({ address: info.address, rank: rankOf(name, info.address) })),
  );
  return ranked.sort((a, b) => a.rank - b.rank).map(({ address }) => address);
}

function rankOf(adapter: string, address: string): number {
  const range = PREFERRED_RANGES.findIndex((pattern) => pattern.test(address));
  const rangeRank = range === -1 ? PREFERRED_RANGES.length : range;
  return VIRTUAL_ADAPTER.test(adapter) ? PREFERRED_RANGES.length + 1 + rangeRank : rangeRank;
}

export function isLoopback(address: string | undefined): boolean {
  return address !== undefined && LOOPBACK.has(address);
}
