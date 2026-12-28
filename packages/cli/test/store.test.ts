// @vitest-environment node
import { copyFileSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { addMobile, checkStore, newApp } from '../src/index.ts';

let root: string;
beforeEach(() => { root = mkdtempSync(join(tmpdir(), 'mnwui-store-')); });
afterEach(() => rmSync(root, { recursive: true }));

const YML = 'ios/project.yml';
const GRADLE = 'android/app/build.gradle.kts';
const MANIFEST = 'android/app/src/main/AndroidManifest.xml';
const edit = (file: string, ...changes: [string | RegExp, string][]) => {
  let text = readFileSync(join(root, file), 'utf8');
  for (const [from, to] of changes) {
    const next = text.replace(from, to);
    expect(next, `${file}: ${from}`).not.toBe(text);
    text = next;
  }
  writeFileSync(join(root, file), text);
};
const messages = () => checkStore(root).map(({ severity, message }) => `${severity} ${message}`);

/** An app with everything the starter leaves open filled in. */
function finishedApp() {
  newApp(root, { id: 'com.acme.shop' });
  edit(YML, [/(NSCameraUsageDescription: ).*/, '$1レビューに付ける写真を撮ります'], [/(NSLocationWhenInUseUsageDescription: ).*/, '$1近くの店舗を探します'], [/(NSFaceIDUsageDescription: ).*/, '$1注文の前に本人を確かめます']);
  edit(GRADLE, [/signingConfigs\.getByName\("debug"\)/, 'signingConfigs.getByName("upload")']);
  edit('ios/Shop/Session.swift', ['"demo-token"', 'try await signIn()'], ['"demo-user"', 'token']);
  edit('android/app/src/main/kotlin/com/acme/shop/Session.kt', ['"demo-token"', 'signIn()'], ['"demo-user"', 'it']);
  edit('android/app/src/main/res/drawable/ic_launcher_foreground.xml', ['#9CA3AF', '#FF0000']);
  copyFileSync(join(root, 'web/index.html'), join(root, 'ios/Shop/Assets.xcassets/AppIcon.appiconset/icon.png'));
}

describe('checkStore', () => {
  it('names what the starter leaves open', () => {
    newApp(root, { id: 'com.example.shop' });
    expect(messages()).toEqual([
      expect.stringContaining('Bundle ID'),
      expect.stringContaining('NSCameraUsageDescription がひな形'),
      expect.stringContaining('NSLocationWhenInUseUsageDescription がひな形'),
      expect.stringContaining('NSFaceIDUsageDescription がひな形'),
      expect.stringContaining('アイコンがひな形'),
      expect.stringContaining('applicationId'),
      expect.stringContaining('デバッグ用の鍵'),
      expect.stringContaining('アイコンがひな形'),
      expect.stringContaining('ログイン'),
      expect.stringContaining('ログイン'),
    ]);
  });

  it('accepts a finished app', () => {
    finishedApp();
    expect(messages()).toEqual([]);
  });

  it('finds a user ID that everyone shares', () => {
    finishedApp();
    edit('ios/Shop/Session.swift', ['nil : token', 'nil : "demo-user"']);
    expect(messages()).toEqual([expect.stringContaining('ログイン')]);
  });

  it('finds what the stores refuse', () => {
    finishedApp();
    edit(YML, [/.*NSCameraUsageDescription.*\n/, ''], [/.*NSFaceIDUsageDescription.*\n/, ''], ['UIInterfaceOrientationPortraitUpsideDown, ', ''], [/.*ITSAppUsesNonExemptEncryption.*\n/, ''], ['NSAllowsLocalNetworking: true', 'NSAllowsArbitraryLoads: true']);
    edit(GRADLE, ['targetSdk = 36', 'targetSdk = 35']);
    edit(MANIFEST, ['    <application', '    <uses-permission android:name="android.permission.QUERY_ALL_PACKAGES" />\n    <application'], [/.*android:icon.*\n/, '']);
    edit('web/src/screens/home.tsx', [/^/, "import { device } from '@mnwui/react';\ndevice.getPosition();\n"]);
    expect(messages()).toEqual([
      expect.stringContaining('error NSCameraUsageDescription がありません'),
      expect.stringContaining('error iPad'),
      expect.stringContaining('warning ITSAppUsesNonExemptEncryption'),
      expect.stringContaining('warning NSAllowsArbitraryLoads'),
      expect.stringContaining('error targetSdk 35'),
      expect.stringContaining('error アイコンがありません'),
      expect.stringContaining('error getPosition'),
      expect.stringContaining('warning QUERY_ALL_PACKAGES'),
    ]);
  });

  it('reads the settings of an Xcode project and a property list', () => {
    finishedApp();
    rmSync(join(root, YML));
    writeFileSync(join(root, 'ios/project.pbxproj'), `
				INFOPLIST_KEY_NSCameraUsageDescription = "レビューに付ける写真を撮ります";
				INFOPLIST_KEY_UISupportedInterfaceOrientations_iPad = "UIInterfaceOrientationPortrait UIInterfaceOrientationPortraitUpsideDown UIInterfaceOrientationLandscapeLeft UIInterfaceOrientationLandscapeRight";
				PRODUCT_BUNDLE_IDENTIFIER = com.acme.shop;
				TARGETED_DEVICE_FAMILY = "1,2";
`);
    writeFileSync(join(root, 'ios/Info.plist'), `<plist><dict>
	<key>NSLocationWhenInUseUsageDescription</key>
	<string>近くの店舗を探します</string>
	<key>ITSAppUsesNonExemptEncryption</key>
	<false/>
</dict></plist>`);
    expect(messages()).toEqual([]);
  });

  it('checks the app in an existing web app', () => {
    writeFileSync(join(root, 'package.json'), '{"name":"shop","dependencies":{"react":"^19.0.0"}}');
    addMobile(root, '1.0.0');
    expect(checkStore(root).map((finding) => finding.file)).toContain('mobile/ios/project.yml');
    expect(() => checkStore(join(root, 'mobile/web'))).toThrow('ios と android');
  });
});
