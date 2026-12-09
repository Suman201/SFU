'use strict';
// Canonical native acceptance owns an isolated backend and keeps all Electron
// windows hidden. The full media/recording journey is test:desktop:classroom.
if (!process.argv.includes('--real-backend')) process.argv.push('--real-backend');
require('./ui-acceptance.cjs');
