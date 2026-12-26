// Runs the apps that `prepare.sh` made and Gradle built on the connected device.
//   node realapps/android/run.mjs <directory> <app>...
import { execFileSync } from 'node:child_process';
import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { Device } from './device.mjs';

const [directory, ...names] = process.argv.slice(2);

const SCENARIOS = {
  'shadcn-admin': async (device) => {
    await device.find('h1', 'Dashboard');
    await device.shot('dashboard');
    await device.tap('button', 'Toggle Sidebar');
    await device.tap('a', 'Tasks');
    await device.find('h2', 'Tasks');
    await device.shot('tasks');
    await device.tap('input', 'Filter');
    device.type('TASK-9');
    await device.find('td', 'TASK-9366');
    await device.shot('filter');
    device.back(); // Closes the keyboard.
    device.back();
    await device.gone('h2', 'Tasks');
    await device.find('h1', 'Dashboard');
    await device.shot('back');
  },
  'atomic-crm': async (device) => {
    await device.find('*', 'Atomic CRM');
    await device.shot('dashboard');
    await device.tap('nav a, nav button, a', 'Contacts');
    await device.tap('a[href*="/contacts/"]', '', 'Contacts');
    await device.find('[role=tab]', 'Notes');
    await device.shot('contact');
    device.back();
    await device.gone('[role=tab]', 'Notes');
    await device.find('a[href*="/contacts/"]', '', 'Contacts');
    await device.shot('back');
  },
};

let failed = false;
for (const name of names) {
  const apks = join(directory, name, 'mobile/android/app/build/outputs/apk/debug');
  execFileSync('adb', ['install', '-r', join(apks, readdirSync(apks).find((f) => f.endsWith('.apk')))]);
  const gradle = execFileSync('grep', ['-o', 'applicationId = "[^"]*"', join(directory, name, 'mobile/android/app/build.gradle.kts')], { encoding: 'utf8' });
  const device = new Device(/"(.*)"/.exec(gradle)[1]);
  try {
    await device.launch();
    await SCENARIOS[name](device);
    console.log(`${name}: passed`);
  } catch (error) {
    failed = true;
    console.log(`${name}: ${error.message}`);
  }
  const errors = [...new Set(device.errors())];
  if (errors.length > 0) console.log(`${name}: errors in the log\n${errors.slice(0, 20).join('\n')}`);
}
process.exit(failed ? 1 : 0);
