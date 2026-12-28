import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join, relative } from 'node:path';
import { TEMPLATE } from './native.ts';
import { sourceFiles } from './project.ts';

export interface StoreFinding {
  file: string;
  /** `error`: the store refuses the upload or the review. `warning`: someone has to decide. */
  severity: 'error' | 'warning';
  message: string;
}

const GUIDE = 'https://github.com/tomokisun/mobile-native-web-ui/blob/main/docs/store-review.md';
/** What Google Play takes since 2026-08-31. */
const TARGET_SDK = 36;
const SKIPPED = /^(\..*|node_modules|build|dist|DerivedData|Pods|.*(UI)?Tests)$/;
/** Google Play wants a form or a good reason for these. */
const RESTRICTED = [
  'ACCESS_BACKGROUND_LOCATION', 'MANAGE_EXTERNAL_STORAGE', 'QUERY_ALL_PACKAGES', 'READ_CALL_LOG', 'READ_MEDIA_IMAGES', 'READ_MEDIA_VIDEO',
  'READ_SMS', 'REQUEST_INSTALL_PACKAGES', 'SEND_SMS', 'USE_EXACT_ALARM', 'USE_FULL_SCREEN_INTENT',
];
const PURPOSES = { NSCameraUsageDescription: 'カメラ', NSLocationWhenInUseUsageDescription: '位置情報', NSFaceIDUsageDescription: 'Face ID' };
const ORIENTATIONS = ['Portrait', 'PortraitUpsideDown', 'LandscapeLeft', 'LandscapeRight'];

interface Source { file: string; text: string }

function filesUnder(dir: string): string[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    if (SKIPPED.test(entry.name)) return [];
    const path = join(dir, entry.name);
    return entry.isDirectory() ? filesUnder(path) : [path];
  });
}

/** Finds what the stores would refuse in the native projects of an app made with `mnwui new`, `mnwui add` or by hand. */
export function checkStore(root: string): StoreFinding[] {
  const app = [root, join(root, 'mobile')].find((dir) => existsSync(join(dir, 'ios')) || existsSync(join(dir, 'android')));
  if (!app) throw new Error(`${root} に ios と android のフォルダがありません。アプリのフォルダを指定してください`);
  const read = (path: string): Source => ({ file: relative(root, path), text: readFileSync(path, 'utf8') });
  const web = [...new Set([root, join(app, 'web')])].filter(existsSync)
    .flatMap((dir) => sourceFiles(dir).map((file) => readFileSync(join(dir, file), 'utf8')))
    .filter((text) => text.includes('@mnwui/react'));
  const calls = (name: string) => web.some((text) => new RegExp(`\\b${name}\\(`).test(text));
  const ios = filesUnder(join(app, 'ios'));
  const android = filesUnder(join(app, 'android'));
  return [
    ...(ios.length > 0 ? checkIos(ios, read, calls) : []),
    ...(android.length > 0 ? checkAndroid(android, read, calls) : []),
    ...[...ios, ...android].filter((path) => /\.(swift|kt)$/.test(path)).map(read).filter(({ text }) => /"demo-(token|user)"/.test(text))
      .map(({ file }): StoreFinding => ({ file, severity: 'error', message: 'ログインがひな形のままです' })),
  ];
}

function checkIos(paths: string[], read: (path: string) => Source, calls: (name: string) => boolean): StoreFinding[] {
  const findings: StoreFinding[] = [];
  const settings = paths.filter((path) => /(project\.yml|project\.pbxproj|Info\.plist)$/.test(path)).map(read);
  const project = settings.find(({ file }) => !file.endsWith('.plist')) ?? settings[0];
  if (!project) return [{ file: relative('.', paths[0]), severity: 'error', message: 'iOSのプロジェクトの設定が見つかりません' }];
  const add = (severity: StoreFinding['severity'], message: string, file = project.file) => findings.push({ file, severity, message });
  /** The text of a setting in YAML, in a property list or in an Xcode project. */
  const value = (key: string): string | undefined => {
    for (const { text } of settings) {
      const found = new RegExp(`(?:^\\s*(?:INFOPLIST_KEY_)?${key}: ?|<key>${key}</key>|INFOPLIST_KEY_${key.replace('~ipad', '_iPad')}"? = )([\\s\\S]*?)(?=\\n\\s*[\\w~#]+(?:: |:\\n| )|<key>|</dict>|;|$(?![\\s\\S]))`, 'm').exec(text);
      if (found) return found[1].replace(/<\/?\w+\/?>/g, (tag) => (/true|false/.test(tag) ? tag : '')).trim().replace(/^(["'])(.*)\1$/, '$2');
    }
    return undefined;
  };

  if (settings.some(({ text }) => /com\.example\./.test(text))) add('error', 'Bundle IDが com.example のままです');
  const template = readFileSync(join(TEMPLATE, 'ios/project.yml'), 'utf8');
  for (const [key, name] of Object.entries(PURPOSES)) {
    const purpose = value(key);
    if (!purpose) {
      if (key !== 'NSFaceIDUsageDescription' || calls('authenticate')) add('error', `${key} がありません。${name}を何に使うかを書きます`);
    } else if (template.includes(`${key}: ${purpose}\n`)) {
      add('error', `${key} がひな形のままです。${name}をアプリの何に使うかを書きます`);
    }
  }

  const icons = paths.filter((path) => /AppIcon\.appiconset\/.*\.png$/.test(path.replaceAll('\\', '/')));
  const placeholder = readFileSync(join(TEMPLATE, 'ios/Starter/Assets.xcassets/AppIcon.appiconset/icon.png'));
  if (icons.length === 0 && !paths.some((path) => /AppIcon\.icon[\\/]/.test(path))) add('error', 'アイコンがありません。Assets.xcassets の AppIcon に1024×1024の画像を入れます');
  for (const icon of icons) if (readFileSync(icon).equals(placeholder)) add('error', 'アイコンがひな形のままです', read(icon).file);

  const family = settings.map(({ text }) => /TARGETED_DEVICE_FAMILY"?(?:: | = )"?([\d,]+)/.exec(text)?.[1]).find(Boolean) ?? '1,2';
  const orientations = value('UISupportedInterfaceOrientations~ipad') ?? value('UISupportedInterfaceOrientations') ?? '';
  if (family.includes('2') && !/true|YES/i.test(value('UIRequiresFullScreen') ?? '')
    && !ORIENTATIONS.every((name) => new RegExp(`UIInterfaceOrientation${name}\\b`).test(orientations))) {
    add('error', 'iPadの画面の向きが4方向そろっていません。UISupportedInterfaceOrientations~ipad に4つとも書くか、iPhone専用にします');
  }
  if (value('ITSAppUsesNonExemptEncryption') === undefined) add('warning', 'ITSAppUsesNonExemptEncryption がありません。アップロードのたびに暗号の質問に答えることになります');
  if (/true|YES/i.test(value('NSAllowsArbitraryLoads') ?? '')) add('warning', 'NSAllowsArbitraryLoads が有効です。審査で理由を聞かれます');
  return findings;
}

function checkAndroid(paths: string[], read: (path: string) => Source, calls: (name: string) => boolean): StoreFinding[] {
  const findings: StoreFinding[] = [];
  const at = (pattern: RegExp) => paths.filter((path) => pattern.test(path.replaceAll('\\', '/')));
  const gradle = at(/build\.gradle(\.kts)?$/).map(read).find(({ text }) => /applicationId\b/.test(text));
  if (gradle) {
    const add = (message: string) => findings.push({ file: gradle.file, severity: 'error', message });
    if (/applicationId\s*=?\s*["']com\.example\./.test(gradle.text)) add('applicationId が com.example のままです。Google Playは受け付けません');
    const target = /targetSdk(?:Version)?\s*=?\s*(\d+)/.exec(gradle.text)?.[1];
    if (target && Number(target) < TARGET_SDK) add(`targetSdk ${target} は古く、Google Playに出せません。${TARGET_SDK}以上にします`);
    if (/signingConfig\s*=?\s*signingConfigs\.(getByName\(["']debug["']\)|debug)/.test(blockOf(gradle.text, 'release'))) add('リリースビルドの署名がデバッグ用の鍵のままです');
  }

  const manifest = at(/src\/main\/AndroidManifest\.xml$/).map(read).find(({ text }) => text.includes('<application'));
  if (!manifest) return findings;
  const add = (severity: StoreFinding['severity'], message: string, file = manifest.file) => findings.push({ file, severity, message });
  if (!/android:icon=/.test(manifest.text)) add('error', 'アイコンがありません。<application> に android:icon を付けます');
  const placeholder = readFileSync(join(TEMPLATE, 'android/app/src/main/res/drawable/ic_launcher_foreground.xml'), 'utf8');
  for (const icon of at(/ic_launcher_foreground\.xml$/).map(read)) if (icon.text === placeholder) add('error', 'アイコンがひな形のままです', icon.file);
  if (/android:usesCleartextTraffic="true"/.test(manifest.text)) add('warning', '暗号化しない通信を許しています。データセーフティの回答と合っているか確かめます');
  if (calls('getPosition') && !/ACCESS_(FINE|COARSE)_LOCATION/.test(manifest.text)) add('error', 'getPosition を使っていますが、位置情報の権限がありません');
  for (const name of RESTRICTED) if (new RegExp(`android\\.permission\\.${name}"`).test(manifest.text)) add('warning', `${name} は、Google Playが用途の申告を求める権限です。本当に要るか確かめます`);
  return findings;
}

/** The text between the braces of `name { … }`. */
function blockOf(text: string, name: string): string {
  const start = new RegExp(`\\b${name}(?:["']\\))?\\s*\\{`).exec(text);
  if (!start) return '';
  let depth = 0;
  for (let i = start.index + start[0].length - 1; i < text.length; i++) {
    if (text[i] === '{') depth++;
    if (text[i] === '}' && --depth === 0) return text.slice(start.index, i);
  }
  return text.slice(start.index);
}

export function formatStoreReport(findings: StoreFinding[]): string {
  const lines = findings.toSorted((a, b) => a.severity.localeCompare(b.severity))
    .map(({ severity, message, file }) => `${severity === 'error' ? '✗ 出せない' : '! 確かめる'}  ${message}\n    ${file}`);
  const summary = findings.length === 0 ? '設定に直す所はありません。' : `直す所が${findings.filter((f) => f.severity === 'error').length}か所、確かめる所が${findings.filter((f) => f.severity === 'warning').length}か所あります。`;
  return [...lines, `${summary}\nコードから分からない項目は、提出前チェックリストで確かめます: ${GUIDE}`].join('\n\n');
}
