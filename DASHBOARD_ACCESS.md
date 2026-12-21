# Dashboard access and release

Both Pages sites use the shared site and scripts from Carolina-scoreboard. Build and test this branch before promoting it. No private round, plan, user email, or admin UID belongs in Git.

## Firebase setup

1. In the golf-dashboards project, verify Google and email link sign-in, the authorized Pages domain and the default Firestore database. Use the project exclusively for these dashboards. Keep the database locked until ready.
2. In Firestore Database → Rules, review and publish the contents of firestore.rules. These replace the deny-all rules for this dedicated project. Do not apply them to a project hosting other apps.
3. Sign in with your own verified account using a test build on an authorized domain. If the account already exists in Firebase Authentication, use that account's UID. In Authentication → Users verify the address and copy the UID. No access request is needed for the first administrator.
4. In Firestore Database → Data create collection admins with the UID as document ID and a field named label of type string with value Owner. Document existence grants global administrator permissions, regardless of field values. Only trusted console operators can create these records. Reload the dashboard. To remove this access delete the document.
5. Open Settings → Account on each dashboard. Grant access using the exact email address, or approve a pending request. Requests appear in Account on that player's dashboard. There is no outgoing invitation email. Decline blocks repeat requests until the entry is removed. Removing a grant permits a new request.
6. Before publishing, confirm both sign-in methods on the authorized preview and verify the test cases below. After merging, run Update results in Carolina-scoreboard and Build and publish in caroline-scoreboard from main. Verify the live pages with separate browser profiles.

## Access and data

- Guests can use public results, plan trips, fly a draft and export a PDF. Drafts stay in memory. Sign in before planning if using an email link in a different tab. Keep the original draft tab open. Old browser plans are only offered for explicit import to editors on the original device. Import shares those plans with all members of that player and removes the local copies after successful writes.
- Viewers can read all saved plans and practice rounds for the approved player, including partners and notes. Editors and administrators can change or delete them. Save writes a whole shared plan. Coordinate edits because the last save wins. Use distinct names for different schedules.
- Settings → Dashboard preferences → Show Practice & Fun Golf defaults off for each user and player. Turning it off hides the tab without deleting records. History includes all formats. The full-round charts use standard 18-hole stroke play. Short rounds have their own log and nine-hole average. Tournament-only measures such as prize money require actual tournament data. Known courses use existing pins and layouts. Adding coordinates adds a pin, not a new hole layout.
- Access control lives in Firestore. Anyone who can deploy scripts on the same GitHub Pages origin must be trusted. Keep untrusted sites on a different origin. Sign out on shared devices.

## Verification

Run `node tests/practice.cjs`. With a fresh Firestore emulator on 127.0.0.1 port 8787, project demo-dashboard and the included rules, run `python tests/dashboard_rules.py`. The latter uses local test identities and no production credentials.

Use two browsers. Confirm a fresh user cannot read any saved plans. Approve on just one dashboard, enable practice, add a round and save a plan with an editor account. Confirm a viewer sees both across devices, has no Save or Log button, and sees neither on the other dashboard. Check tournament filters and results after switching sources. Revoke access while a page is open and confirm that private views close. Test sign-out, relaunch, email link, Google sign-in, public PDF export and travel playback.
