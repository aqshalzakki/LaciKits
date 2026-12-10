import type { Spec, T } from './types.ts';

function ip4(s: string, t: T) {
  const p = s.trim().split('.');
  if (p.length !== 4 || p.some(x => !/^\d{1,3}$/.test(x) || +x > 255)) throw new Error(t(`Alamat IPv4 tidak valid: ${s}`, `Invalid IPv4 address: ${s}`));
  return p.reduce((n, x) => n * 256 + +x, 0);
}
const dotted = (n: number) => [24, 16, 8, 0].map(s => Math.floor(n / 2 ** s) % 256).join('.');
const maskOf = (bits: number) => bits ? 2 ** 32 - 2 ** (32 - bits) : 0;
function cidr(s: string, t: T): [number, number] {
  const [a, b] = s.trim().split('/');
  const bits = b === undefined ? 32 : +b;
  if (!Number.isInteger(bits) || bits < 0 || bits > 32) throw new Error(t('Prefiks harus 0-32.', 'Prefix must be 0-32.'));
  return [ip4(a, t), bits];
}
function ipClass(n: number) {
  const a = Math.floor(n / 2 ** 24);
  const kind = a === 10 || (a === 172 && Math.floor(n / 2 ** 16) % 256 >= 16 && Math.floor(n / 2 ** 16) % 256 < 32) || (a === 192 && Math.floor(n / 2 ** 16) % 256 === 168) ? 'private'
    : a === 127 ? 'loopback' : a === 169 && Math.floor(n / 2 ** 16) % 256 === 254 ? 'link-local' : a === 100 && Math.floor(n / 2 ** 16) % 256 >= 64 && Math.floor(n / 2 ** 16) % 256 < 128 ? 'CGNAT' : a >= 224 && a < 240 ? 'multicast' : a >= 240 ? 'reserved' : 'public';
  return `${a < 128 ? 'A' : a < 192 ? 'B' : a < 224 ? 'C' : a < 240 ? 'D' : 'E'} · ${kind}`;
}
function rangeToCidrs(start: number, end: number) {
  const out: string[] = [];
  while (start <= end) {
    let size = 32;
    while (size > 0) {
      const block = 2 ** (32 - (size - 1));
      if (start % block !== 0 || start + block - 1 > end) break;
      size--;
    }
    out.push(`${dotted(start)}/${size}`);
    start += 2 ** (32 - size);
  }
  return out;
}
function ip6(s: string, t: T): bigint {
  let str = s.trim().replace(/^\[|\]$/g, '').split('%')[0];
  const v4 = str.match(/(\d+\.\d+\.\d+\.\d+)$/);
  if (v4) { const n = ip4(v4[1], t); str = str.slice(0, -v4[1].length) + (Math.floor(n / 65536)).toString(16) + ':' + (n % 65536).toString(16) }
  const halves = str.split('::');
  if (halves.length > 2) throw new Error(t('IPv6 tidak valid.', 'Invalid IPv6.'));
  const head = halves[0] ? halves[0].split(':') : [], tail = halves[1] ? halves[1].split(':') : [];
  const fill = 8 - head.length - tail.length;
  if ((halves.length === 1 && fill !== 0) || fill < 0) throw new Error(t('IPv6 tidak valid.', 'Invalid IPv6.'));
  const groups = [...head, ...Array(halves.length === 2 ? fill : 0).fill('0'), ...tail];
  if (groups.length !== 8 || groups.some(g => !/^[\da-f]{1,4}$/i.test(g))) throw new Error(t('IPv6 tidak valid.', 'Invalid IPv6.'));
  return groups.reduce((n, g) => (n << 16n) | BigInt(parseInt(g, 16)), 0n);
}
const expand6 = (n: bigint) => Array.from({ length: 8 }, (_, i) => ((n >> BigInt(112 - 16 * i)) & 0xffffn).toString(16).padStart(4, '0')).join(':');
function compress6(n: bigint) {
  const g = expand6(n).split(':').map(x => x.replace(/^0+(?=.)/, ''));
  let best = [-1, 0], cur = [-1, 0];
  g.forEach((x, i) => { if (x === '0') { cur = cur[0] < 0 ? [i, 1] : [cur[0], cur[1] + 1]; if (cur[1] > best[1]) best = [...cur] } else cur = [-1, 0] });
  if (best[1] < 2) return g.join(':');
  return (g.slice(0, best[0]).join(':') + '::' + g.slice(best[0] + best[1]).join(':')).replace(/^:(?!:)|(?<!:):$/g, '');
}
function semver(s: string, t: T) {
  const m = s.trim().replace(/^[v=]/, '').match(/^(\d+)\.(\d+)\.(\d+)(?:-([\da-z.-]+))?(?:\+([\da-z.-]+))?$/i);
  if (!m) throw new Error(t(`Versi tidak valid: ${s}`, `Invalid version: ${s}`));
  return { major: +m[1], minor: +m[2], patch: +m[3], pre: m[4] ? m[4].split('.') : [], build: m[5] ?? '' };
}
type SV = ReturnType<typeof semver>;
function cmp(a: SV, b: SV) {
  for (const k of ['major', 'minor', 'patch'] as const) if (a[k] !== b[k]) return a[k] < b[k] ? -1 : 1;
  if (!a.pre.length || !b.pre.length) return a.pre.length === b.pre.length ? 0 : a.pre.length ? -1 : 1;
  for (let i = 0; i < Math.max(a.pre.length, b.pre.length); i++) {
    const x = a.pre[i], y = b.pre[i];
    if (x === undefined) return -1; if (y === undefined) return 1;
    if (x === y) continue;
    const nx = /^\d+$/.test(x), ny = /^\d+$/.test(y);
    return nx && ny ? (+x < +y ? -1 : 1) : nx ? -1 : ny ? 1 : x < y ? -1 : 1;
  }
  return 0;
}
const fmt = (v: SV) => `${v.major}.${v.minor}.${v.patch}${v.pre.length ? '-' + v.pre.join('.') : ''}`;
function satisfies(v: SV, range: string, t: T): boolean {
  // Like npm, prereleases only match ranges that name a prerelease of the same version.
  if (v.pre.length && ![...range.matchAll(/(\d+)\.(\d+)\.(\d+)-/g)].some(m => +m[1] === v.major && +m[2] === v.minor && +m[3] === v.patch)) return false;
  return range.split('||').some(alt => alt.trim().split(/\s+(?![^\s]*\s*-\s)/).filter(Boolean).every(part => {
    const hy = alt.match(/^\s*(\S+)\s+-\s+(\S+)\s*$/);
    if (hy) return cmp(v, semver(hy[1], t)) >= 0 && cmp(v, semver(hy[2], t)) <= 0;
    const m = part.match(/^(\^|~|>=|<=|>|<|=)?\s*v?(.*)$/)!;
    const raw = m[2];
    if (raw === '*' || raw === 'x' || raw === '') return true;
    const bits = raw.split('.');
    if (bits.some(b => /^[x*]$/i.test(b)) || bits.length < 3) {
      const nums = bits.filter(b => !/^[x*]$/i.test(b)).map(Number);
      return nums.every((n, i) => [v.major, v.minor, v.patch][i] === n);
    }
    const r = semver(raw, t), c = cmp(v, r);
    switch (m[1]) {
      case '^': return c >= 0 && (r.major ? v.major === r.major : r.minor ? v.major === 0 && v.minor === r.minor : v.major === 0 && v.minor === 0 && v.patch === r.patch);
      case '~': return c >= 0 && v.major === r.major && v.minor === r.minor;
      case '>=': return c >= 0; case '<=': return c <= 0; case '>': return c > 0; case '<': return c < 0;
      default: return c === 0;
    }
  }));
}
const gitCommands: [string, string, string, string][] = [
  ['git init', 'setup', 'Buat repositori baru', 'Create a new repository'], ['git clone <url>', 'setup', 'Salin repositori', 'Copy a repository'], ['git config --global user.name "Nama"', 'setup', 'Atur nama penulis', 'Set the author name'],
  ['git status', 'basics', 'Lihat perubahan', 'Show changes'], ['git add <file>', 'basics', 'Siapkan file untuk commit', 'Stage a file'], ['git add -p', 'basics', 'Pilih potongan perubahan', 'Stage hunks interactively'], ['git commit -m "pesan"', 'basics', 'Simpan perubahan', 'Commit staged changes'],
  ['git commit --amend', 'basics', 'Ubah commit terakhir', 'Amend the last commit'], ['git diff', 'basics', 'Perubahan belum di-stage', 'Unstaged changes'], ['git diff --staged', 'basics', 'Perubahan yang di-stage', 'Staged changes'], ['git log --oneline --graph', 'history', 'Riwayat ringkas bergambar', 'Compact graph history'],
  ['git show <commit>', 'history', 'Lihat isi commit', 'Show a commit'], ['git blame <file>', 'history', 'Siapa mengubah baris', 'Who changed each line'], ['git branch', 'branches', 'Daftar cabang', 'List branches'], ['git switch -c <cabang>', 'branches', 'Buat dan pindah cabang', 'Create and switch branch'],
  ['git switch <cabang>', 'branches', 'Pindah cabang', 'Switch branch'], ['git branch -d <cabang>', 'branches', 'Hapus cabang', 'Delete a branch'], ['git merge <cabang>', 'branches', 'Gabungkan cabang', 'Merge a branch'], ['git rebase <cabang>', 'branches', 'Tempatkan ulang commit', 'Replay commits onto a branch'],
  ['git cherry-pick <commit>', 'branches', 'Ambil satu commit', 'Apply one commit'], ['git remote -v', 'remote', 'Daftar remote', 'List remotes'], ['git fetch', 'remote', 'Unduh perubahan remote', 'Download remote changes'], ['git pull --rebase', 'remote', 'Tarik dan rebase', 'Pull with rebase'],
  ['git push -u origin <cabang>', 'remote', 'Kirim cabang baru', 'Push a new branch'], ['git push --force-with-lease', 'remote', 'Paksa kirim dengan aman', 'Force push safely'], ['git stash', 'undo', 'Simpan sementara perubahan', 'Stash changes'], ['git stash pop', 'undo', 'Pulihkan stash', 'Restore the stash'],
  ['git restore <file>', 'undo', 'Buang perubahan file', 'Discard file changes'], ['git restore --staged <file>', 'undo', 'Batalkan stage', 'Unstage a file'], ['git reset --soft HEAD~1', 'undo', 'Batalkan commit, simpan perubahan', 'Undo a commit, keep changes'],
  ['git revert <commit>', 'undo', 'Commit pembalik', 'Create an undo commit'], ['git reflog', 'undo', 'Temukan commit yang hilang', 'Find lost commits'], ['git tag v1.0.0', 'release', 'Beri tag versi', 'Tag a version'], ['git push --tags', 'release', 'Kirim tag', 'Push tags'],
  ['git clean -fd', 'undo', 'Hapus file tak terlacak', 'Delete untracked files'], ['git bisect start', 'history', 'Cari commit penyebab bug', 'Find the commit that broke something'], ['git worktree add ../dir <cabang>', 'branches', 'Folder kerja kedua', 'A second working folder'],
];
const ignores: Record<string, string> = {
  node: 'node_modules/\nnpm-debug.log*\nyarn-error.log\npnpm-debug.log*\n.npm/\ndist/\nbuild/\ncoverage/\n.env\n.env.*\n!.env.example',
  python: '__pycache__/\n*.py[cod]\n.venv/\nvenv/\n.env\n*.egg-info/\ndist/\nbuild/\n.pytest_cache/\n.mypy_cache/\n.ipynb_checkpoints/',
  svelte: '.svelte-kit/\nbuild/\nnode_modules/\n.env\n.env.*\n!.env.example\nvite.config.*.timestamp-*',
  next: '.next/\nout/\nnode_modules/\n.env*.local\n.vercel\nnext-env.d.ts',
  java: '*.class\n*.jar\n*.war\ntarget/\n.gradle/\nbuild/\nout/',
  go: '*.exe\n*.test\n*.out\nvendor/\ngo.work',
  rust: 'target/\nCargo.lock\n**/*.rs.bk',
  php: 'vendor/\n.env\ncomposer.phar\nstorage/*.key',
  flutter: '.dart_tool/\n.packages\nbuild/\n.flutter-plugins\n.flutter-plugins-dependencies\n*.iml',
  android: '*.apk\n*.aab\n.gradle/\nlocal.properties\n/build\ncaptures/\n.externalNativeBuild/\n.cxx/',
  ios: 'xcuserdata/\n*.xcuserstate\nDerivedData/\nPods/\n*.ipa',
  unity: '[Ll]ibrary/\n[Tt]emp/\n[Oo]bj/\n[Bb]uild/\n[Ll]ogs/\n*.csproj\n*.sln',
  macos: '.DS_Store\n.AppleDouble\n.LSOverride\n._*',
  windows: 'Thumbs.db\nehthumbs.db\nDesktop.ini\n$RECYCLE.BIN/',
  linux: '*~\n.directory\n.Trash-*',
  vscode: '.vscode/*\n!.vscode/settings.json\n!.vscode/extensions.json',
  jetbrains: '.idea/\n*.iml',
  logs: '*.log\nlogs/',
};
const commitTypes: [string, string, string][] = [['feat', 'Fitur baru', 'A new feature'], ['fix', 'Perbaikan bug', 'A bug fix'], ['docs', 'Dokumentasi', 'Documentation'], ['style', 'Format kode', 'Formatting'], ['refactor', 'Refaktor', 'Refactor'], ['perf', 'Performa', 'Performance'], ['test', 'Tes', 'Tests'], ['build', 'Build/dependensi', 'Build/dependencies'], ['ci', 'CI', 'CI'], ['chore', 'Pemeliharaan', 'Chores'], ['revert', 'Batalkan commit', 'Revert']];
const perms = (n: number) => (n & 4 ? 'r' : '-') + (n & 2 ? 'w' : '-') + (n & 1 ? 'x' : '-');

const specs: Record<string, Spec> = {
  'subnet-calculator': {
    fields: [{ id: 'cidr', label: ['Alamat/prefiks', 'Address/prefix'], kind: 'text', value: '192.168.1.10/24' }],
    run: (v, t) => {
      const [ip, bits] = cidr(v.cidr, t), mask = maskOf(bits);
      const net = ip - ip % 2 ** (32 - bits), bcast = net + 2 ** (32 - bits) - 1;
      const hosts = bits >= 31 ? 2 ** (32 - bits) : 2 ** (32 - bits) - 2;
      return { rows: [[['Alamat jaringan', 'Network address'], `${dotted(net)}/${bits}`], [['Broadcast', 'Broadcast'], dotted(bcast)], [['Netmask', 'Netmask'], dotted(mask)], [['Wildcard', 'Wildcard'], dotted(2 ** 32 - 1 - mask)],
        [['Host pertama', 'First host'], dotted(bits >= 31 ? net : net + 1)], [['Host terakhir', 'Last host'], dotted(bits >= 31 ? bcast : bcast - 1)], [['Jumlah host', 'Usable hosts'], hosts.toLocaleString('en')], [['Kelas · jenis', 'Class · type'], ipClass(ip)],
        [['Biner', 'Binary'], dotted(ip).split('.').map(x => (+x).toString(2).padStart(8, '0')).join('.')], ['Hex', '0x' + ip.toString(16).padStart(8, '0').toUpperCase()]] };
    },
    sample: { cidr: '10.20.30.40/22' }, expect: 'Network address: 10.20.28.0/22',
  },
  'cidr-splitter': {
    fields: [{ id: 'cidr', label: ['Jaringan', 'Network'], kind: 'text', value: '10.0.0.0/24' }, { id: 'to', label: ['Pecah menjadi prefiks', 'Split into prefix'], kind: 'number', value: 26, min: 1, max: 32 }],
    run: (v, t) => {
      const [ip, bits] = cidr(v.cidr, t), to = Math.floor(+v.to);
      if (!(to > bits && to <= 32)) throw new Error(t(`Prefiks baru harus antara ${bits + 1} dan 32.`, `New prefix must be between ${bits + 1} and 32.`));
      const count = 2 ** (to - bits);
      if (count > 4096) throw new Error(t('Lebih dari 4096 subnet; pilih prefiks lebih kecil.', 'More than 4096 subnets; pick a smaller prefix.'));
      const net = ip - ip % 2 ** (32 - bits), size = 2 ** (32 - to);
      return { table: { head: ['Subnet', 'First', 'Last', 'Broadcast', 'Hosts'], rows: Array.from({ length: count }, (_, i) => { const n = net + i * size; return [`${dotted(n)}/${to}`, dotted(to >= 31 ? n : n + 1), dotted(to >= 31 ? n + size - 1 : n + size - 2), dotted(n + size - 1), to >= 31 ? size : size - 2] }) } };
    },
    sample: { cidr: '10.0.0.0/24', to: 26 }, expect: '10.0.0.192/26',
  },
  'ip-range-to-cidr': {
    fields: [{ id: 'start', label: ['IP awal', 'Start IP'], kind: 'text', value: '192.168.1.0' }, { id: 'end', label: ['IP akhir', 'End IP'], kind: 'text', value: '192.168.1.130' }],
    run: (v, t) => { const a = ip4(v.start, t), b = ip4(v.end, t); if (a > b) throw new Error(t('IP awal harus lebih kecil.', 'Start must not be after end.')); return { text: rangeToCidrs(a, b).join('\n'), note: [`${b - a + 1} alamat`, `${b - a + 1} addresses`] } },
    sample: { start: '192.168.1.0', end: '192.168.1.130' }, expect: '192.168.1.0/25\n192.168.1.128/31\n192.168.1.130/32',
  },
  'ip-converter': {
    fields: [{ id: 'ip', label: ['IPv4, desimal, hex atau biner', 'IPv4, decimal, hex or binary'], kind: 'text', value: '192.168.1.1' }],
    run: (v, t) => {
      const s = String(v.ip).trim();
      let n: number;
      if (/^\d+\.\d+\.\d+\.\d+$/.test(s)) n = ip4(s, t);
      else if (/^0x[\da-f]+$/i.test(s)) n = parseInt(s, 16);
      else if (/^[01.]{32,35}$/.test(s)) n = parseInt(s.replace(/\./g, ''), 2);
      else if (/^\d+$/.test(s)) n = +s;
      else throw new Error(t('Format tidak dikenali.', 'Unrecognised format.'));
      if (!(n >= 0 && n <= 2 ** 32 - 1)) throw new Error(t('Di luar rentang IPv4.', 'Out of IPv4 range.'));
      return { rows: [['IPv4', dotted(n)], [['Desimal', 'Decimal'], n], ['Hex', '0x' + n.toString(16).toUpperCase().padStart(8, '0')], [['Biner', 'Binary'], dotted(n).split('.').map(x => (+x).toString(2).padStart(8, '0')).join('.')], [['IPv6 terpetakan', 'IPv4-mapped IPv6'], '::ffff:' + dotted(n)], [['Reverse DNS', 'Reverse DNS'], dotted(n).split('.').reverse().join('.') + '.in-addr.arpa'], [['Jenis', 'Type'], ipClass(n)]] };
    },
    sample: { ip: '3232235777' }, expect: 'IPv4: 192.168.1.1',
  },
  'ipv6-calculator': {
    fields: [{ id: 'ip', label: ['Alamat/prefiks IPv6', 'IPv6 address/prefix'], kind: 'text', value: '2001:db8::1/64' }],
    run: (v, t) => {
      const [a, b] = String(v.ip).trim().split('/');
      const bits = b === undefined ? 128 : +b;
      if (!Number.isInteger(bits) || bits < 0 || bits > 128) throw new Error(t('Prefiks harus 0-128.', 'Prefix must be 0-128.'));
      const n = ip6(a, t), host = (1n << BigInt(128 - bits)) - 1n, net = n & ~host & ((1n << 128n) - 1n);
      const first = net >> 112n;
      const type = n === 1n ? 'loopback' : first >= 0xfe80n && first <= 0xfebfn ? 'link-local' : (first & 0xfe00n) === 0xfc00n ? 'unique local' : (first & 0xff00n) === 0xff00n ? 'multicast' : (first & 0xe000n) === 0x2000n ? 'global unicast' : n >> 32n === 0xffffn ? 'IPv4-mapped' : 'other';
      return { rows: [[['Ringkas', 'Compressed'], compress6(n)], [['Lengkap', 'Expanded'], expand6(n)], [['Jaringan', 'Network'], compress6(net) + '/' + bits], [['Rentang awal', 'Range start'], expand6(net)], [['Rentang akhir', 'Range end'], expand6(net | host)],
        [['Jumlah alamat', 'Addresses'], bits >= 64 ? (1n << BigInt(128 - bits)).toString() : `2^${128 - bits}`], [['Jenis', 'Type'], type], [['Reverse DNS', 'Reverse DNS'], expand6(n).replace(/:/g, '').split('').reverse().join('.') + '.ip6.arpa']] };
    },
    sample: { ip: '2001:0db8:0000:0000:0000:ff00:0042:8329/64' }, expect: 'Compressed: 2001:db8::ff00:42:8329',
  },
  'chmod-calculator': {
    fields: [{ id: 'mode', label: ['Mode (angka atau rwx)', 'Mode (octal or rwx)'], kind: 'text', value: '755' }, { id: 'file', label: ['Nama file', 'File name'], kind: 'text', value: 'script.sh' }],
    run: (v, t) => {
      const s = String(v.mode).trim();
      let oct: number[];
      if (/^[0-7]{3,4}$/.test(s)) oct = s.slice(-3).split('').map(Number);
      else if (/^[-rwxsStT]{9,10}$/.test(s)) oct = (s.length === 10 ? s.slice(1) : s).match(/.{3}/g)!.map(g => (g[0] === 'r' ? 4 : 0) + (g[1] === 'w' ? 2 : 0) + (/[xsts]/.test(g[2]) ? 1 : 0));
      else throw new Error(t('Pakai angka seperti 755 atau rwxr-xr-x.', 'Use a number like 755 or rwxr-xr-x.'));
      const who: [string, string][] = [['Pemilik', 'Owner'], ['Grup', 'Group'], ['Lainnya', 'Others']];
      return { rows: [[['Oktal', 'Octal'], oct.join('')], [['Simbolik', 'Symbolic'], oct.map(perms).join('')], [['Perintah', 'Command'], `chmod ${oct.join('')} ${v.file || 'file'}`]],
        table: { head: [t('Siapa', 'Who'), t('Baca', 'Read'), t('Tulis', 'Write'), t('Jalankan', 'Execute')], rows: oct.map((n, i) => [t(...who[i]), n & 4 ? '✓' : '', n & 2 ? '✓' : '', n & 1 ? '✓' : '']) } };
    },
    sample: { mode: 'rwxr-x---' }, expect: 'Octal: 750',
  },
  'semver-parser': {
    fields: [{ id: 'v', label: ['Versi', 'Version'], kind: 'text', value: '2.4.1-beta.3+build.77' }],
    run: (v, t) => { const s = semver(v.v, t); return { rows: [['Major', s.major], ['Minor', s.minor], ['Patch', s.patch], ['Pre-release', s.pre.join('.') || '—'], ['Build', s.build || '—'], [['Stabil', 'Stable'], !s.pre.length && s.major > 0 ? '✓' : '✗'], [['Patch berikutnya', 'Next patch'], `${s.major}.${s.minor}.${s.patch + (s.pre.length ? 0 : 1)}`], [['Minor berikutnya', 'Next minor'], `${s.major}.${s.minor + 1}.0`], [['Major berikutnya', 'Next major'], `${s.major + 1}.0.0`]] } },
    sample: { v: 'v1.4.0-rc.1' }, expect: 'Next patch: 1.4.0',
  },
  'semver-calculator': {
    fields: [{ id: 'range', label: ['Rentang', 'Range'], kind: 'text', value: '^1.2.3' }, { id: 'versions', label: ['Versi (satu per baris)', 'Versions (one per line)'], kind: 'area' }],
    run: (v, t) => {
      const list = String(v.versions).split(/[\n,]+/).map(s => s.trim()).filter(Boolean).map(s => semver(s, t)).sort(cmp);
      const ok = list.filter(x => satisfies(x, v.range, t));
      return { rows: [[['Versi tertinggi yang cocok', 'Highest match'], ok.length ? fmt(ok[ok.length - 1]) : '—'], [['Cocok', 'Matching'], `${ok.length}/${list.length}`]], table: { head: ['Version', v.range], rows: list.map(x => [fmt(x), ok.includes(x) ? '✓' : '✗']) } };
    },
    sample: { range: '^1.2.3', versions: '1.2.2\n1.2.3\n1.9.0\n2.0.0\n1.10.0-beta.1' }, expect: 'Highest match: 1.9.0',
  },
  'git-commands': {
    fields: [{ id: 'q', label: ['Cari', 'Search'], kind: 'text', value: '' }, { id: 'group', label: ['Kelompok', 'Group'], kind: 'select', value: 'all', options: [['all', ['Semua', 'All']], ['setup', 'Setup'], ['basics', ['Dasar', 'Basics']], ['branches', ['Cabang', 'Branches']], ['remote', 'Remote'], ['history', ['Riwayat', 'History']], ['undo', ['Batalkan', 'Undo']], ['release', 'Release']] }],
    run: (v, t) => { const q = String(v.q).toLowerCase(); return { table: { head: [t('Perintah', 'Command'), t('Fungsi', 'What it does')], rows: gitCommands.filter(c => (v.group === 'all' || c[1] === v.group) && (!q || c[0].includes(q) || t(c[2], c[3]).toLowerCase().includes(q))).map(c => [c[0], t(c[2], c[3])]) } } },
    sample: { q: 'stash' }, expect: 'git stash pop',
  },
  'ascii-table': {
    fields: [{ id: 'range', label: ['Rentang', 'Range'], kind: 'seg', value: 'print', options: [['print', ['Tercetak 32-126', 'Printable 32-126']], ['control', ['Kontrol 0-31', 'Control 0-31']], ['all', ['Semua 0-127', 'All 0-127']], ['latin', 'Latin-1 128-255']] }],
    run: () => ({}),
  },
  'gitignore-generator': {
    fields: Object.keys(ignores).map(k => ({ id: k, label: [k, k] as [string, string], kind: 'check' as const, value: k === 'node' || k === 'macos' || k === 'windows' || k === 'vscode' })),
    run: v => ({ text: Object.keys(ignores).filter(k => v[k]).map(k => `# ${k}\n${ignores[k]}`).join('\n\n') + '\n', file: 'gitignore' }),
    sample: { python: true }, expect: '__pycache__/',
  },
  'conventional-commit': {
    fields: [{ id: 'type', label: ['Tipe', 'Type'], kind: 'select', value: 'feat', options: commitTypes.map(([k, a, b]) => [k, [`${k}: ${a}`, `${k}: ${b}`]]) }, { id: 'scope', label: ['Scope (opsional)', 'Scope (optional)'], kind: 'text' },
      { id: 'subject', label: ['Ringkasan', 'Subject'], kind: 'text', value: '' }, { id: 'body', label: ['Isi (opsional)', 'Body (optional)'], kind: 'area' }, { id: 'breaking', label: ['Perubahan besar (BREAKING)', 'Breaking change'], kind: 'check' }, { id: 'issue', label: ['Menutup issue (mis. #12)', 'Closes issue (e.g. #12)'], kind: 'text' }],
    run: (v, t) => {
      const subject = String(v.subject).trim().replace(/\.$/, '');
      if (!subject) return { note: ['Isi ringkasan perubahan.', 'Write a subject line.'] };
      const head = `${v.type}${v.scope ? `(${String(v.scope).trim()})` : ''}${v.breaking ? '!' : ''}: ${subject.charAt(0).toLowerCase() + subject.slice(1)}`;
      const lines = [head];
      if (String(v.body).trim()) lines.push('', String(v.body).trim());
      if (v.breaking) lines.push('', 'BREAKING CHANGE: ' + (String(v.body).trim().split('\n')[0] || subject));
      if (v.issue) lines.push('', `Closes ${String(v.issue).trim()}`);
      return { text: lines.join('\n'), note: head.length > 72 ? [`Ringkasan ${head.length} karakter; usahakan ≤ 72.`, `Subject is ${head.length} characters; aim for ≤ 72.`] : undefined };
    },
    sample: { type: 'fix', scope: 'editor', subject: 'Keep selection after undo', issue: '#42' }, expect: 'fix(editor): keep selection after undo\n\nCloses #42',
  },
  'git-branch-name': {
    fields: [{ id: 'type', label: ['Jenis', 'Type'], kind: 'seg', value: 'feature', options: [['feature', 'feature'], ['fix', 'fix'], ['chore', 'chore'], ['release', 'release'], ['hotfix', 'hotfix']] }, { id: 'ticket', label: ['Tiket (opsional)', 'Ticket (optional)'], kind: 'text' }, { id: 'title', label: ['Judul', 'Title'], kind: 'text', value: '' }, { id: 'max', label: ['Panjang maks', 'Max length'], kind: 'number', value: 50 }],
    run: v => {
      const slug = String(v.title).normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
      if (!slug) return { note: ['Isi judul pekerjaan.', 'Enter a title.'] };
      let name = `${v.type}/${v.ticket ? String(v.ticket).trim().toUpperCase().replace(/[^A-Z0-9-]/g, '') + '-' : ''}${slug}`;
      const max = Math.max(10, +v.max || 50);
      if (name.length > max) name = name.slice(0, max).replace(/-[^-]*$/, '');
      return { text: name, rows: [[['Perintah', 'Command'], `git switch -c ${name}`]] };
    },
    sample: { type: 'feature', ticket: 'lk-12', title: 'Tambah logo di QR code!' }, expect: 'feature/LK-12-tambah-logo-di-qr-code',
  },
};
specs['ascii-table'].run = v => {
  const [a, b] = v.range === 'control' ? [0, 31] : v.range === 'all' ? [0, 127] : v.range === 'latin' ? [128, 255] : [32, 126];
  const names = ['NUL', 'SOH', 'STX', 'ETX', 'EOT', 'ENQ', 'ACK', 'BEL', 'BS', 'TAB', 'LF', 'VT', 'FF', 'CR', 'SO', 'SI', 'DLE', 'DC1', 'DC2', 'DC3', 'DC4', 'NAK', 'SYN', 'ETB', 'CAN', 'EM', 'SUB', 'ESC', 'FS', 'GS', 'RS', 'US'];
  return { table: { head: ['Dec', 'Hex', 'Oct', 'Bin', 'Char', 'HTML'], rows: Array.from({ length: b - a + 1 }, (_, i) => { const n = a + i; return [n, n.toString(16).toUpperCase().padStart(2, '0'), n.toString(8).padStart(3, '0'), n.toString(2).padStart(8, '0'), n < 32 ? names[n] : n === 127 ? 'DEL' : n === 32 ? 'SPACE' : n >= 128 && n < 160 ? '·' : String.fromCharCode(n), `&#${n};`] }) } };
};
specs['ascii-table'].sample = { range: 'print' };
specs['ascii-table'].expect = '65\t41\t101\t01000001\tA';
export default specs;
