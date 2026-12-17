'use strict';

// Headless, real Electron windows and sandboxed preloads. Only OS dialogs, external
// browser launching and the screen source catalogue are fixtures. --real-backend
// adds the isolated Nest/Mongo/Redis role and navigation journeys.
const fs = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const http = require('node:http');
const assert = require('node:assert/strict');
const {
  _electron,
  expect: baseExpect
} = require('@playwright/test');
const { auditNativePage } = require('./accessibility.cjs');
const root = path.resolve(__dirname, '../../..');
const expect = baseExpect.configure({
  timeout: 20000
});
const real = process.argv.includes('--real-backend');
const virtualDisplay = process.platform === 'linux' && process.env.GITHUB_ACTIONS === 'true' && process.env.SFU_DESKTOP_UI_VIRTUAL_DISPLAY === '1';
const output = path.resolve(root, process.env.SFU_DESKTOP_UI_REPORT_DIR || path.join('reports/desktop-native', process.platform));
const result = {
  platform: process.platform,
  realBackend: real,
  hiddenWindows: !virtualDisplay,
  virtualDisplay,
  headless: true,
  screens: [],
  milestones: [],
  osFixtures: ['external browser launch', 'save/confirmation dialogs', 'screen source catalogue'],
  errors: []
};
let app, stack, server, temp, page;
async function step(name, work) {
  await work();
  result.milestones.push(name);
  console.log('PASS', name);
}
async function bounded(work, label, timeoutMs = 30000) {
  let timer;
  try {
    return await Promise.race([work, new Promise((_, reject) => {
      timer = setTimeout(() => reject(new Error('Timed out: ' + label)), timeoutMs);
    })]);
  } finally { clearTimeout(timer); }
}
async function capture(name, target = page) {
  assert.deepEqual(result.errors, [], name);
  console.log('CAPTURE', name);
  if (await target.locator('sfu-student-explore').count()) {
    // The fixture has one published class. Audit its populated state, after
    // enrollment/currency requests have rendered, rather than the loading shell.
    await expect(target.locator('sfu-student-explore .batch-card')).toHaveCount(1);
    await expect(target.locator('sfu-student-explore .form-alert')).toHaveCount(0);
  }
  // Hidden offscreen renderers can suspend animation frames. Flush layout and
  // finish finite transitions directly instead of waiting for the next frame.
  await bounded(target.evaluate(() => {
    document.documentElement.getBoundingClientRect();
    for (const a of document.getAnimations()) {
      try {
        if (Number.isFinite(a.effect?.getComputedTiming().endTime)) a.finish();
      } catch {}
    }
  }), name + ' style preparation');
  await expect.poll(() => target.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
  await target.screenshot({
    path: path.join(output, name + '.png'),
    fullPage: true,
    animations: 'disabled'
  });
  const violations = await bounded(auditNativePage(target, phase => { if(name.includes('-batches-')) console.log('AUDIT', name, phase); }), name + ' accessibility audit');
  assert.deepEqual(violations.map(v => ({
    id: v.id,
    nodes: v.nodes.map(n => ({
      target: n.target,
      summary: n.failureSummary
    }))
  })), [], name);
  result.screens.push(name);
  await fs.writeFile(path.join(output, 'verification.json'), JSON.stringify(result, null, 2));
}
async function size(width, height, target = page) {
  const window = await app.browserWindow(target);
  await window.evaluate((window, {
    width,
    height
  }) => window.setContentSize(width, height), {
    width,
    height
  });
  await expect.poll(() => target.evaluate(() => ({width:innerWidth,height:innerHeight}))).toEqual({width,height});
}
async function theme(mode) {
  await app.evaluate(({
    nativeTheme
  }, mode) => {
    nativeTheme.themeSource = mode;
  }, mode);
  await Promise.all(app.windows().map(window => window.emulateMedia({
    colorScheme: mode,
    reducedMotion: 'reduce'
  })));
}
async function closeApp() {
  if (app) {
    const current = app;
    app = undefined;
    const timer = setTimeout(() => current.process().kill('SIGKILL'), 10000);
    try {
      await current.close();
    } finally {
      clearTimeout(timer);
    }
  }
}
async function launch(fixture) {
  const env = {
    ...process.env,
    SFU_DESKTOP_USER_DATA: path.join(temp, 'profile'),
    SFU_DESKTOP_FRONTEND_DIR: path.join(root, 'apps/frontend/dist/desktop/browser'),
    SFU_DESKTOP_TEST_MEDIA: '1'
  };
  delete env.ELECTRON_RUN_AS_NODE;
  delete env.SFU_DESKTOP_SERVER_URL;
  delete env.SFU_DESKTOP_WEBSITE_URL;
  app = await _electron.launch({
    executablePath: require('electron'),
    args: [fixture],
    env,
    timeout: 30000
  });
  app.context().setDefaultTimeout(30000);
  app.context().setDefaultNavigationTimeout(30000);
  app.process().stderr.on('data', chunk => {
    const line = chunk.toString();
    if (/crash|error|unresponsive/i.test(line)) console.error(line);
  });
}
(async () => {
  await fs.mkdir(output, {
    recursive: true
  });
  temp = await fs.mkdtemp(path.join(os.tmpdir(), 'sfu-desktop-ui-'));
  const fixture = path.join(temp, 'app');
  await fs.mkdir(fixture);
  await fs.cp(path.join(root, 'apps/desktop/src'), path.join(fixture, 'src'), {
    recursive: true
  });
  await fs.cp(path.join(root, 'apps/desktop/resources'), path.join(fixture, 'resources'), {
    recursive: true
  });
  await fs.symlink(path.join(root, 'node_modules'), path.join(fixture, 'node_modules'), process.platform === 'win32' ? 'junction' : 'dir');
  await fs.writeFile(path.join(fixture, 'package.json'), JSON.stringify({
    name: 'sfu-desktop-ui-check',
    version: '0.2.0',
    main: 'harness.cjs'
  }));
  await fs.writeFile(path.join(fixture, 'harness.cjs'), `
    const electron = require('electron');
    electron.app.disableHardwareAcceleration();
    const NativeWindow = electron.BrowserWindow;
    class HiddenWindow extends NativeWindow {
      constructor(options) { super({...options, show:${virtualDisplay}, webPreferences:{...options.webPreferences, backgroundThrottling:false, offscreen:${!virtualDisplay}}}); }
      show() { ${virtualDisplay ? "super.show();" : ""} } focus() { ${virtualDisplay ? "super.focus();" : ""} }
    }
    const Module = require('node:module'), originalLoad = Module._load;
    const hiddenElectron = {...electron, BrowserWindow:HiddenWindow};
    Module._load = function(request, ...args) { return request === 'electron' ? hiddenElectron : originalLoad.call(this, request, ...args); };
    global.uiFixture = { external:[], dialogs:[], saveCancelled:false };
    electron.app.whenReady().then(()=>electron.app.dock?.hide());
    electron.shell.openExternal = async url => { global.uiFixture.external.push(url); };
    electron.dialog.showMessageBox = async (...args) => { global.uiFixture.dialogs.push(args.at(-1)); return {response:0}; };
    electron.dialog.showSaveDialog = async () => ({canceled:global.uiFixture.saveCancelled, filePath:${JSON.stringify(path.join(temp, 'problem.json'))}});
    require('./src/main.cjs');
  `);
  try {
    if (real) {
      // Provider verification is covered by the signed-token social suite. Here
      // the provider boundary is synthetic; flow storage, PKCE and linking are real.
      const oauth = {
        enabled: () => true,
        authorizationUrl(provider, state) {
          return (provider === 'google' ? 'https://accounts.google.com/o/oauth2/v2/auth' : 'https://appleid.apple.com/auth/authorize') + '?state=' + state;
        },
        async exchange(provider, code) {
          return {
            provider,
            subject: 'native-' + code,
            email: code,
            name: 'Native UI account'
          };
        }
      };
      stack = await require('../../../tests/browser/helpers/booking-stack.cjs').startBookingStack({
        oauth
      });
    } else {
      server = http.createServer((req, res) => {
        res.setHeader('content-type', 'application/json');
        res.statusCode = req.url.endsWith('/providers') ? 200 : 401;
        res.end(JSON.stringify(req.url.endsWith('/providers') ? {
          data: {
            google: false,
            apple: false
          }
        } : {
          message: 'Sign-in failed. Check your email and password.'
        }));
      });
      await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    }
    const backend = stack?.origin || 'http://127.0.0.1:' + server.address().port;
    await launch(fixture);
    const setup = await app.firstWindow();
    setup.on('pageerror', e => result.errors.push(e.message));
    await step('first-time setup in both native themes', async () => {
      await expect(setup.getByRole('heading', {
        name: 'Connect your classroom'
      })).toBeVisible();
      for (const mode of ['light', 'dark']) {
        await theme(mode);
        await capture('setup-' + mode, setup);
      }
      await setup.getByLabel('Classroom server', {
        exact: true
      }).fill('http://untrusted.example');
      await setup.getByRole('button', {
        name: 'Continue to sign in'
      }).click();
      await expect(setup.getByRole('alert')).not.toBeEmpty();
      await expect(setup.getByLabel('Classroom server', {
        exact: true
      })).toBeFocused();
      await capture('setup-invalid-address', setup);
      await setup.getByLabel('Classroom server', {
        exact: true
      }).fill(backend);
      const next = app.waitForEvent('window');
      await setup.getByRole('button', {
        name: 'Continue to sign in'
      }).click();
      page = await next;
      page.on('dialog', dialog => dialog.type() === 'beforeunload' ? dialog.accept() : dialog.dismiss());
      page.on('pageerror', e => result.errors.push(e.message));
      page.on('response', async response => {
        if (response.status() >= 500) {
          result.errors.push('HTTP ' + response.status() + ' ' + new URL(response.url()).pathname);
          console.error('HTTP', response.status(), response.url(), (await response.text().catch(() => '')).slice(0, 500));
        }
      });
      await expect(page.getByRole('heading', {
        name: 'Welcome back'
      })).toBeVisible();
    });
    const origin = new URL(page.url()).origin;
    const goto = async route => {
      console.log('ROUTE', route);
      if (page.url() !== origin + route) {
        await bounded(page.goto(origin + route, { waitUntil: 'domcontentloaded' }), 'navigation to ' + route);
      }
      await expect(page.getByRole('heading', {
        level: 1
      })).toBeVisible();
    };
    await step('sandbox, native bridge, login errors and website recovery handoff', async () => {
      assert.deepEqual(await page.evaluate(() => ({
        node: typeof window.require,
        bridge: typeof window.classroomDesktop?.getInfo
      })), {
        node: 'undefined',
        bridge: 'function'
      });
      for (const mode of ['light', 'dark']) {
        await theme(mode);
        await capture('login-' + mode);
      }
      await page.getByLabel('Email', {
        exact: true
      }).fill('missing@example.test');
      await page.getByLabel('Password', {
        exact: true
      }).fill('InvalidPassword@123');
      await page.getByRole('button', {
        name: 'Sign in',
        exact: true
      }).click();
      await expect(page.locator('sfu-desktop-login').getByRole('alert')).toBeVisible();
      await capture('login-error');
      await page.getByRole('button', {
        name: 'Forgot your password?',
        exact: true
      }).click();
      assert.equal((await app.evaluate(() => global.uiFixture.external)).at(-1), backend + '/forgot-password');
    });
    await step('accessibility engine detects an intentionally unnamed control', async () => {
      const [control] = await Promise.all([app.waitForEvent('window'), app.evaluate(({BrowserWindow}) => {
        const window = new BrowserWindow({width:550,height:540,show:false,webPreferences:{contextIsolation:true,nodeIntegration:false,sandbox:true}});
        window.loadURL('data:text/html,<html lang="en"><title>Audit control</title><main><h1>Audit control</h1><button></button></main></html>');
      })]);
      try {
        await control.getByRole('heading', {name:'Audit control'}).waitFor();
        const violations = await bounded(auditNativePage(control), 'audit control');
        assert.ok(violations.some(item => item.id === 'button-name'), 'The audit must report intentional WCAG violations.');
      } finally { await control.close(); }
    });
    if (real) {
      const db = stack.connection.db,
        now = new Date(),
        batchId = 'native-ui-batch',
        sessionId = 'native-ui-session';
      await db.collection('batches').insertOne({
        _id: batchId,
        name: 'Algebra study group',
        teacherId: stack.users.teacher.id,
        year: now.getUTCFullYear(),
        startDate: new Date(now.getTime() - 86400000),
        endDate: new Date(now.getTime() + 7 * 86400000),
        maxCapacity: 12,
        feeAmount: 0,
        status: 'ACTIVE',
        createdAt: now,
        updatedAt: now
      });
      await db.collection('student_enrollments').insertOne({
        _id: 'native-ui-enrollment',
        studentId: stack.users.student.id,
        batchId,
        teacherId: stack.users.teacher.id,
        status: 'active',
        enrolledAt: now
      });
      await db.collection('class_sessions').insertOne({
        _id: sessionId,
        batchId,
        teacherId: stack.users.teacher.id,
        title: 'Algebra: equations and graphs',
        scheduledAt: new Date(Date.now() + 3600000),
        durationMinutes: 60,
        status: 'scheduled',
        sessionNumber: 1,
        roomId: 'pending-native-ui',
        createdAt: now,
        updatedAt: now
      });
      await step('native social cancel and both providers for both roles, with real PKCE and password linking', async () => {
        for (const role of ['student', 'teacher']) for (const provider of ['Google', 'Apple']) {
          await goto('/desktop/login');
          await page.getByRole('combobox', {
            name: 'Sign in as'
          }).selectOption(role);
          // A previous sign-in can leave a valid-looking but already used URL in the fixture.
          const previousCount = await app.evaluate(() => global.uiFixture.external.length);
          await page.getByRole('button', {
            name: 'Continue with ' + provider,
            exact: true
          }).click();
          await expect(page.getByText('Complete sign-in in your browser, then return here.', {
            exact: true
          })).toBeVisible();
          await expect.poll(() => app.evaluate(() => global.uiFixture.external.length)).toBe(previousCount + 1);
          await expect.poll(async () => (await app.evaluate(() => global.uiFixture.external)).at(-1)?.startsWith('https://')).toBe(true);
          if (role === 'student' && provider === 'Google') {
            await capture('social-waiting');
            await page.getByRole('button', {
              name: 'Cancel sign-in',
              exact: true
            }).click();
            await expect(page.getByLabel('Email', {
              exact: true
            })).toBeEnabled();
            await expect(page.getByRole('button', {
              name: 'Continue with ' + provider,
              exact: true
            })).toBeEnabled();
            const count = (await app.evaluate(() => global.uiFixture.external)).length;
            await page.getByRole('button', {
              name: 'Continue with ' + provider,
              exact: true
            }).click();
            await expect.poll(async () => (await app.evaluate(() => global.uiFixture.external)).length).toBe(count + 1);
          }
          await expect.poll(async () => (await app.evaluate(() => global.uiFixture.external)).at(-1)?.includes('state=')).toBe(true);
          const url = new URL((await app.evaluate(() => global.uiFixture.external)).at(-1));
          const callback = await fetch(backend + '/api/v1/auth/social/' + provider.toLowerCase() + '/callback?' + new URLSearchParams({
            state: url.searchParams.get('state'),
            code: stack.users[role].email
          }), {
            redirect: 'manual'
          });
          assert.equal(callback.status, 303);
          const destination = callback.headers.get('location');
          assert.ok(destination.startsWith('http://127.0.0.1:'));
          await fetch(destination);
          await page.getByRole('button', {
            name: 'Finish signing in',
            exact: true
          }).click();
          await expect(page.getByRole('button', {
            name: 'Link account and sign in',
            exact: true
          })).toBeVisible();
          await capture('social-link-' + role + '-' + provider.toLowerCase());
          await page.getByLabel('Account email', {
            exact: true
          }).fill(stack.users[role].email);
          await page.getByLabel('Account password', {
            exact: true
          }).fill(stack.password);
          await page.getByRole('button', {
            name: 'Link account and sign in',
            exact: true
          }).click();
          await expect(page.getByRole('heading', {
            name: 'Upcoming classes',
            exact: true
          })).toBeVisible();
          await page.getByRole('button', {
            name: 'Sign out',
            exact: true
          }).click();
          await expect(page.getByRole('heading', {
            name: 'Welcome back',
            exact: true
          })).toBeVisible();
          console.log('PASS social', role, provider);
        }
      });
      for (const role of ['teacher', 'student']) await step(role + ' complete desktop routes, themes and minimum window', async () => {
        await goto('/desktop/login');
        await page.getByLabel('Email', {
          exact: true
        }).fill(stack.users[role].email);
        await page.getByLabel('Password', {
          exact: true
        }).fill(stack.password);
        await page.getByRole('button', {
          name: 'Sign in',
          exact: true
        }).click();
        await expect(page.getByRole('heading', {
          name: 'Upcoming classes',
          exact: true
        })).toBeVisible();
        const openDesktop = async route => {
          const header = page.locator('.desktop-header');
          if (route === 'join') {
            // The incomplete-invitation state has no link in the shell. Use same-document
            // navigation so the audited Electron renderer and its native bridge stay alive.
            // A real invitation still enters through desktop:open-class below.
            console.log('ROUTE', '/desktop/join');
            await bounded(page.evaluate(() => {
              history.pushState(null, '', '/desktop/join');
              window.dispatchEvent(new PopStateEvent('popstate'));
            }), 'open incomplete class invitation');
          } else if (route === 'devices') {
            await header.getByRole('link', {name:'Settings',exact:true}).click();
            await page.getByRole('link', {name:'Open device setup',exact:true}).click();
          } else {
            const labels = {upcoming:'Upcoming classes',calendar:'Calendar',recordings:'Recordings',settings:'Settings',batches:'Explore classes'};
            await header.getByRole('link', {name:labels[route],exact:true}).click();
          }
          await expect(page).toHaveURL(origin + '/desktop/' + route);
          await expect(page.locator('.desktop-main > :not(router-outlet)')).toHaveCount(1);
          await expect(page.getByRole('heading', {level:1})).toBeVisible();
        };
        const routes = ['upcoming', 'calendar', 'recordings', 'devices', 'settings', ...(role === 'student' ? ['batches'] : []), 'join'];
        for (const mode of ['light', 'dark']) {
          await openDesktop('settings');
          await page.getByRole('combobox', {name:'Appearance',exact:true}).selectOption(mode);
          await theme(mode);
          for (const route of routes) {
            await openDesktop(route);
            if (route === 'join') await expect(page.locator('sfu-desktop-join').getByRole('alert')).toContainText('invitation is incomplete');
            await expect(page.locator('html')).toHaveAttribute('data-theme', mode);
            for (const width of [1440, 900]) {
              await size(width, width === 900 ? 640 : 1000);
              await capture(role + '-' + route + '-' + mode + '-' + width);
            }
          }
        }
        const nativeWindow = await app.browserWindow(page);
        await nativeWindow.evaluate((window, destination) => window.webContents.send('desktop:open-class', destination), '/desktop/join?sessionId=' + sessionId);
        if (role === 'student') await expect(page.locator('sfu-desktop-join').getByRole('alert')).toContainText('not started');
        else await expect(page.locator('sfu-teacher-class-session')).toBeVisible();
        await capture(role + '-join-scheduled');
        if (role === 'teacher') await page.getByRole('button', {name:'Back',exact:true}).click();
        await openDesktop('settings');
        await page.getByLabel('Remind me before class', {exact:true}).uncheck();
        await expect.poll(async () => JSON.parse(await fs.readFile(path.join(temp,'profile/classroom.json'),'utf8')).remindersEnabled).toBe(false);
        await page.locator('.report-card summary').click();
        await page.getByLabel('What happened?', {
          exact: true
        }).fill('The classroom audio stopped during my lesson.');
        await page.getByRole('button', {
          name: 'Save problem report',
          exact: true
        }).click();
        await expect(page.getByText('Report saved. You can attach it when contacting support.', {
          exact: true
        })).toBeVisible();
        const report = JSON.parse(await fs.readFile(path.join(temp, 'problem.json'), 'utf8'));
        assert.equal(report.description, 'The classroom audio stopped during my lesson.');
        assert.deepEqual(Object.keys(report).sort(), ['createdAt', 'description']);
        await app.evaluate(() => {
          global.uiFixture.saveCancelled = true;
        });
        await page.getByRole('button', {
          name: 'Save problem report',
          exact: true
        }).click();
        await expect(page.getByText('Saving was cancelled.', {
          exact: true
        })).toBeVisible();
        await app.evaluate(() => {
          global.uiFixture.saveCancelled = false;
        });
        await page.getByRole('button', {
          name: 'Check for updates',
          exact: true
        }).click();
        await expect(page.getByText(/Updates are managed by your institution/)).toBeVisible();
        await page.getByRole('button', {
          name: 'Sign out',
          exact: true
        }).click();
        await expect(page).toHaveURL(origin + '/desktop/login');
        await expect(page.getByRole('heading', { name: 'Welcome back', exact: true })).toBeVisible();
      });
      await step('remembered institution configuration reopens without setup', async () => {
        await closeApp();
        await launch(fixture);
        page = await app.firstWindow();
        await expect(page.getByRole('heading', {
          name: 'Welcome back'
        })).toBeVisible();
        assert.equal(new URL(page.url()).origin, origin);
        assert.equal((await page.evaluate(() => window.classroomDesktop.getPreferences())).remindersEnabled, false);
      });
    }
    await step('native screen picker loading, selection, keyboard, cancel and permission guidance', async () => {
      await app.evaluate(({
        ipcMain
      }) => {
        ipcMain.removeHandler('capture:sources');
        ipcMain.removeAllListeners('capture:choose');
        global.uiCapture = {
          mode: 'populated',
          selected: undefined
        };
        ipcMain.handle('capture:sources', () => {
          if (global.uiCapture.mode === 'error') throw Error('Permission denied');
          return global.uiCapture.mode === 'empty' ? [] : [{
            id: 'screen:1',
            name: 'Entire screen',
            thumbnail: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII='
          }, {
            id: 'window:2',
            name: 'Lesson slides — equations and graphs',
            thumbnail: ''
          }];
        });
        ipcMain.on('capture:choose', (_event, value) => {
          global.uiCapture.selected = value;
        });
      });
      for (const mode of ['populated', 'empty', 'error']) {
        await app.evaluate(() => {
          global.uiCapture.selected = undefined;
        });
        await app.evaluate((_e, mode) => {
          global.uiCapture.mode = mode;
        }, mode);
        const [picker] = await Promise.all([app.waitForEvent('window'), app.evaluate(({
          BrowserWindow
        }, files) => {
          const window = new BrowserWindow({
            width: 790,
            height: 610,
            show: false,
            webPreferences: {
              contextIsolation: true,
              nodeIntegration: false,
              sandbox: true,
              preload: files.preload
            }
          });
          window.loadFile(files.html);
        }, {
          preload: path.join(fixture, 'src/picker-preload.cjs'),
          html: path.join(fixture, 'src/picker.html')
        })]);
        await expect(picker.getByRole('heading', {
          name: 'Choose what to share'
        })).toBeVisible();
        await expect(picker.getByRole('status')).not.toContainText('Loading');
        for (const color of ['light', 'dark']) {
          await theme(color);
          await capture('picker-' + mode + '-' + color, picker);
        }
        if (mode === 'populated') {
          const source = picker.getByRole('button', {
            name: 'Entire screen',
            exact: true
          });
          await source.focus();
          await picker.keyboard.press('Space');
          await expect(source).toHaveAttribute('aria-pressed', 'true');
          await picker.getByRole('button', {
            name: 'Share selected'
          }).click();
          assert.deepEqual(await app.evaluate(() => global.uiCapture.selected), {
            id: 'screen:1',
            audio: false
          });
        } else {
          await expect(picker.getByRole('button', {
            name: 'Share selected'
          })).toBeDisabled();
          await expect(picker.getByRole('alert')).toContainText(/permission/i);
        }
        await picker.getByRole('button', {
          name: 'Cancel',
          exact: true
        }).click();
        assert.equal(await app.evaluate(() => global.uiCapture.selected), null);
        await app.evaluate(() => {global.uiCapture.selected=undefined;});
        await picker.keyboard.press('Escape');
        await expect.poll(()=>app.evaluate(()=>global.uiCapture.selected)).toBe(null);
        await picker.close();
      }
    });
    assert.deepEqual(result.errors, []);
    assert.equal(app.windows().length, 1, 'Temporary native windows must be closed.');
    const finalWindow = await app.browserWindow(page);
    assert.equal(await finalWindow.evaluate(window => window.isVisible()), virtualDisplay);
    result.passed = true;
  } catch (error) {
    result.failure = String(error);
    console.error('FAIL', error);
    throw error;
  } finally {
    await fs.writeFile(path.join(output, 'verification.json'), JSON.stringify(result, null, 2));
    await fs.writeFile(path.join(output, 'index.html'), '<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Desktop UI verification</title><style>body{font:16px system-ui;background:#f5f7f6;color:#213d32;margin:32px}main{display:grid;grid-template-columns:repeat(auto-fit,minmax(320px,1fr));gap:24px}figure{margin:0;background:white;border:1px solid #d6e1db;padding:16px;border-radius:10px}img{width:100%;height:auto}figcaption{padding:12px 0;overflow-wrap:anywhere}</style><h1>Desktop UI verification</h1><p>' + result.platform + ' · ' + result.screens.length + ' screenshots · ' + (result.passed ? 'Passed' : 'Incomplete') + '</p><p>OS consent, external browser launch, save dialogs and screen source catalogue use fixtures. Installer signing and physical device checks are separate release checks.</p><main>' + result.screens.map(name => '<figure><a href="' + name + '.png"><img loading="lazy" src="' + name + '.png" alt="' + name + '"></a><figcaption>' + name + '</figcaption></figure>').join('') + '</main></html>');
    await closeApp();
    if (stack) await stack.stop();
    if (server) await new Promise(resolve => server.close(resolve));
    await fs.rm(temp, {
      recursive: true,
      force: true,
      maxRetries: 3,
      retryDelay: 100
    });
  }
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
