import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import type os from 'node:os';
import { isLoopback, lanAddresses } from './lan.ts';

const ipv4 = (address: string, internal = false): os.NetworkInterfaceInfo => ({
  address,
  family: 'IPv4',
  internal,
  netmask: '255.255.255.0',
  mac: '00:00:00:00:00:00',
  cidr: `${address}/24`,
});

const ipv6 = (address: string): os.NetworkInterfaceInfo => ({
  address,
  family: 'IPv6',
  internal: false,
  netmask: 'ffff:ffff:ffff:ffff::',
  mac: '00:00:00:00:00:00',
  cidr: `${address}/64`,
  scopeid: 0,
});

describe('lanAddresses', () => {
  test('puts a 192.168 Wi-Fi address before a vEthernet (WSL) 172 address listed first', () => {
    const addresses = lanAddresses({
      'vEthernet (WSL)': [ipv4('172.20.112.1')],
      'Wi-Fi': [ipv4('192.168.1.20')],
    });

    assert.deepEqual(addresses, ['192.168.1.20', '172.20.112.1']);
  });

  test('orders 192.168, then 10, then 172.16-31, then the rest, with virtual adapters last', () => {
    const addresses = lanAddresses({
      docker0: [ipv4('192.168.99.1')],
      eth1: [ipv4('100.64.0.7')],
      eth2: [ipv4('172.16.0.4')],
      eth3: [ipv4('10.0.0.9')],
      eth4: [ipv4('192.168.0.5')],
    });

    assert.deepEqual(addresses, ['192.168.0.5', '10.0.0.9', '172.16.0.4', '100.64.0.7', '192.168.99.1']);
  });

  test('drops internal, IPv6, and 169.254 addresses, and returns [] when nothing is left', () => {
    const interfaces = {
      lo0: [ipv4('127.0.0.1', true), ipv6('::1')],
      en0: [ipv6('fe80::1'), ipv4('169.254.10.20')],
      en1: undefined,
    };

    assert.deepEqual(lanAddresses(interfaces), []);
    assert.deepEqual(lanAddresses({ ...interfaces, en2: [ipv4('10.1.2.3')] }), ['10.1.2.3']);
  });
});

describe('isLoopback', () => {
  test('accepts the IPv4, IPv6, and IPv4-mapped loopback addresses', () => {
    for (const address of ['127.0.0.1', '::1', '::ffff:127.0.0.1']) assert.equal(isLoopback(address), true, address);
  });

  test('rejects LAN addresses, an empty address, and a missing address', () => {
    for (const address of ['192.168.1.20', '::ffff:192.168.1.20', '10.0.0.9', 'fe80::1', '0.0.0.0', '']) {
      assert.equal(isLoopback(address), false, address);
    }
    assert.equal(isLoopback(undefined), false);
  });
});
