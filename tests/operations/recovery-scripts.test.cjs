'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync, execFileSync } = require('node:child_process');
const root = path.resolve(__dirname, '../..');
const archiveFixture = String.raw`
import hashlib, io, pathlib, sys, tarfile
root=pathlib.Path(sys.argv[1]); mode=sys.argv[2]; files={}
files['mongo.archive.gz']=b'synthetic Mongo archive handled by the recording test executable'
files['MANIFEST.txt']=b'format_version=2\ndatabase_name=recovery_source\nredis_included=false\n'
for label in ['recordings','chat-attachments','class-materials','profile-media','tutor-intro-videos','tutor-verification']:
    buf=io.BytesIO()
    with tarfile.open(fileobj=buf,mode='w:gz') as t:
        name='../escape.bin' if mode=='unsafe' and label=='recordings' else 'evidence.bin'
        entry=tarfile.TarInfo(name); data=b'restored synthetic asset'; entry.size=len(data)
        if mode=='metadata' and label=='recordings': entry.mode=0o4755
        if mode=='link' and label=='recordings':
            entry.type=tarfile.SYMTYPE; entry.linkname='../escape.bin'; entry.size=0; t.addfile(entry)
        else:
            t.addfile(entry,io.BytesIO(data))
            if mode=='duplicate' and label=='recordings': t.addfile(entry,io.BytesIO(data))
    payload=buf.getvalue()
    if mode=='bad-gzip' and label=='recordings': payload=payload[:-8]+bytes([payload[-8]^1])+payload[-7:]
    files['assets/'+label+'.tar.gz']=payload
hashes=[hashlib.sha256(data).hexdigest()+'  '+name for name,data in files.items() if not(mode=='omitted-checksum' and name=='mongo.archive.gz')]
files['SHA256SUMS']=('\n'.join(hashes)+'\n').encode()
if mode=='corrupt': files['assets/recordings.tar.gz']+=b'corruption'
if mode=='legacy':
    files['MANIFEST.txt']=b'database=mongodb\nredis_included=false\n'
    files['SHA256SUMS']=('\n'.join(hashlib.sha256(data).hexdigest()+'  '+name for name,data in files.items() if name not in ['SHA256SUMS','MANIFEST.txt'])+'\n').encode()
with tarfile.open(root/'backup.tar.gz','w:gz') as t:
    for name,data in files.items():
        item=tarfile.TarInfo('../'+name if mode=='outer-path' and name=='MANIFEST.txt' else './'+name); item.size=len(data); t.addfile(item,io.BytesIO(data))
`;
function fixture(t, mode = 'valid') {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sfu-recovery-script-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const bin = path.join(dir, 'bin');
  fs.mkdirSync(bin);
  const executable = (name, body) =>
    fs.writeFileSync(
      path.join(bin, name),
      '#!/usr/bin/env bash\nset -eu\n' + body + '\n',
      { mode: 0o700 },
    );
  executable('mongorestore', 'printf "%s\\n" "$@" > "$TEST_RESTORE_TRACE"');
  executable('mongosh', 'printf "%s\\n" "${TEST_TARGET_COLLECTIONS:-0}"');
  executable(
    'mongodump',
    'for arg in "$@"; do case "$arg" in --archive=*) printf synthetic > "${arg#--archive=}";; esac; done',
  );
  executable(
    'age',
    'while [[ $# -gt 0 ]]; do if [[ "$1" == --output ]]; then shift; printf partial > "$1"; fi; shift; done; exit 9',
  );
  executable('sleep', ':');
  execFileSync('python3', ['-c', archiveFixture, dir, mode]);
  const env = {
    ...process.env,
    PATH: bin + path.delimiter + process.env.PATH,
    MONGODB_URI: 'mongodb://127.0.0.1:27017/recovery_target',
    RESTORE_CONFIRMATION: 'restore-production-data',
    BACKUP_BUNDLE: path.join(dir, 'backup.tar.gz'),
    TEST_RESTORE_TRACE: path.join(dir, 'database-write'),
    BACKUP_ROOT: path.join(dir, 'backups'),
  };
  for (const key of [
    'RESTORE_DROP_EXISTING',
    'RESTORE_SOURCE_DATABASE',
    'BACKUP_AGE_IDENTITY_FILE',
    'BACKUP_AGE_RECIPIENT',
    'MONGODB_URI_FILE',
  ])
    delete env[key];
  for (const [i, key] of [
    'RECORDING_LOCAL_PATH',
    'CHAT_ATTACHMENT_LOCAL_PATH',
    'CLASS_MATERIAL_LOCAL_PATH',
    'PROFILE_MEDIA_LOCAL_PATH',
    'TUTOR_INTRO_VIDEO_LOCAL_PATH',
    'TUTOR_VERIFICATION_LOCAL_PATH',
  ].entries())
    env[key] = path.join(dir, 'restored', 'asset-' + i);
  return {
    dir,
    env,
    restore: () =>
      spawnSync('bash', [path.join(root, 'scripts/restore-production.sh')], {
        env,
        encoding: 'utf8',
        timeout: 30000,
      }),
  };
}
for (const [mode, reason] of [
  ['unsafe', 'unsafe artifact path'],
  ['link', 'artifact symlink'],
  ['omitted-checksum', 'incomplete checksum coverage'],
  ['corrupt', 'corrupt artifact'],
  ['outer-path', 'unsafe outer-bundle path'],
  ['duplicate', 'ambiguous repeated artifact files'],
  ['bad-gzip', 'checksum-valid damaged gzip metadata'],
]) {
  test(
    'restore rejects ' + reason + ' before any database or artifact write',
    (t) => {
      const f = fixture(t, mode),
        r = f.restore();
      assert.notEqual(r.status, 0, r.stdout + r.stderr);
      assert.equal(
        fs.existsSync(f.env.TEST_RESTORE_TRACE),
        false,
        'mongorestore must not have been invoked',
      );
      assert.equal(
        fs.existsSync(path.join(f.dir, 'restored')),
        false,
        'restore destinations must remain untouched',
      );
    },
  );
}
test('restore explicitly remaps the source database and stops on insertion errors', (t) => {
  const f = fixture(t),
    r = f.restore();
  assert.equal(r.status, 0, r.stdout + r.stderr);
  const args = fs.readFileSync(f.env.TEST_RESTORE_TRACE, 'utf8');
  for (const arg of [
    '--nsInclude=recovery_source.*',
    '--nsFrom=recovery_source.*',
    '--nsTo=recovery_target.*',
    '--stopOnError',
  ])
    assert.ok(args.split('\n').includes(arg), arg);
  assert.equal(
    fs.readFileSync(
      path.join(f.env.RECORDING_LOCAL_PATH, 'evidence.bin'),
      'utf8',
    ),
    'restored synthetic asset',
  );
});
test('artifact restore does not adopt executable or setuid permissions from the archive', (t) => {
  const f = fixture(t, 'metadata'),
    r = f.restore();
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.equal(
    fs.statSync(path.join(f.env.RECORDING_LOCAL_PATH, 'evidence.bin')).mode &
      0o7777,
    0o600,
  );
});
test('restore refuses a URI with no explicit target database', (t) => {
  const f = fixture(t);
  f.env.MONGODB_URI = 'mongodb://127.0.0.1:27017/';
  const r = f.restore();
  assert.notEqual(r.status, 0);
  assert.equal(fs.existsSync(f.env.TEST_RESTORE_TRACE), false);
});
test('restore refuses a populated target database unless replacement is explicitly requested', (t) => {
  const f = fixture(t);
  f.env.TEST_TARGET_COLLECTIONS = '1';
  const r = f.restore();
  assert.notEqual(r.status, 0);
  assert.equal(fs.existsSync(f.env.TEST_RESTORE_TRACE), false);
  f.env.RESTORE_DROP_EXISTING = 'true';
  const replacement = f.restore();
  assert.equal(replacement.status, 0, replacement.stdout + replacement.stderr);
  assert.ok(
    fs
      .readFileSync(f.env.TEST_RESTORE_TRACE, 'utf8')
      .split('\n')
      .includes('--drop'),
  );
});
test('restore preserves populated artifact directories before database writes', (t) => {
  const f = fixture(t);
  fs.mkdirSync(f.env.RECORDING_LOCAL_PATH, { recursive: true });
  const guard = path.join(f.env.RECORDING_LOCAL_PATH, 'evidence.bin');
  fs.writeFileSync(guard, 'existing recording');
  const r = f.restore();
  assert.notEqual(r.status, 0);
  assert.equal(fs.existsSync(f.env.TEST_RESTORE_TRACE), false);
  assert.equal(fs.readFileSync(guard, 'utf8'), 'existing recording');
});
test('legacy archives require an explicit source namespace and remain recoverable', (t) => {
  const f = fixture(t, 'legacy');
  let r = f.restore();
  assert.notEqual(r.status, 0);
  assert.equal(fs.existsSync(f.env.TEST_RESTORE_TRACE), false);
  f.env.RESTORE_SOURCE_DATABASE = 'recovery_source';
  r = f.restore();
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.ok(
    fs
      .readFileSync(f.env.TEST_RESTORE_TRACE, 'utf8')
      .includes('--nsTo=recovery_target.*'),
  );
});
test('failed encryption publishes no partial or plaintext backup and preserves previous backups', (t) => {
  const f = fixture(t);
  fs.mkdirSync(f.env.BACKUP_ROOT);
  const previous = path.join(
    f.env.BACKUP_ROOT,
    'native-sfu-previous.tar.gz.age',
  );
  fs.writeFileSync(previous, 'previous encrypted backup');
  f.env.BACKUP_AGE_RECIPIENT = 'synthetic-rejected-recipient';
  const r = spawnSync(
    'bash',
    [path.join(root, 'scripts/backup-production.sh')],
    { env: f.env, encoding: 'utf8', timeout: 10000 },
  );
  assert.notEqual(r.status, 0);
  assert.deepEqual(fs.readdirSync(f.env.BACKUP_ROOT), [
    'native-sfu-previous.tar.gz.age',
  ]);
  assert.equal(fs.readFileSync(previous, 'utf8'), 'previous encrypted backup');
});
