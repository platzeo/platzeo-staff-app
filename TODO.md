# Open

Only what is still open. What was built is in the git history.

## Waits for something else

- [ ] **Gift vouchers**: scan or type a code, see what is left, redeem in
      part. Waits for the vouchers on platzeo-web's master.
- [ ] **Login link of the dashboard**: it still prints `platzeo-staff://`,
      which old installs claim too. The app reads `com.platzeo.staff://` as
      well. Switch the server once the new app is on the tablets
      (`app/api/admin/staff-app/generate/route.ts` in platzeo-web).
- [ ] **Privacy screen**: the paragraph about the day kept on the device
      (section 3 in `app/(admin)/privacy.tsx`) and the same sentence at
      www.platzeo.de/datenschutz need the owner's yes.

## Needs a real device signed in to production

- [ ] **Push**: a real token and a real notification.
- [ ] **Memory and CPU of a release build** over an hour on Start
      (`adb shell dumpsys meminfo com.platzeo.staff`,
      `adb shell top -H -p $(pidof com.platzeo.staff)`). The dev build grew and
      kept one core busy.
- [ ] **Turning a phone**: on the emulator Start showed the old layout for about
      0.9 s after turning from landscape to portrait.

## Needs a decision

- [ ] **Usage figures** of the quick actions: not built on purpose (guest data
      on the tablets, works council, GDPR).
- [ ] **Voice notes** on guest profiles: notes can be dictated with the
      keyboard's microphone.

## Ideas

- [ ] A guest mail that did not arrive: the web admin shows it on the
      reservation and sends it again, the app does not say it.
- [ ] A series ("jeden zweiten Freitag") can be cancelled for all following
      dates in the web admin only.
