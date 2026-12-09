import { db, ensureDbOpen, type PashuMitraDB } from '../offline/db'
import { nowIsoUtc } from '../offline/types'

export type Language = 'en' | 'kn'
export const SUPPORTED_LANGUAGES: ReadonlyArray<{ code: Language; label: string; bcp47: string }> = [
  { code: 'en', label: 'English', bcp47: 'en-IN' },
  { code: 'kn', label: 'ಕನ್ನಡ', bcp47: 'kn-IN' },
]
export const DEFAULT_LANGUAGE: Language = 'kn' // ADR-014: Kannada primary
export const LANGUAGE_KEY = 'language'

/**
 * English is the baseline. Kannada strings are an UNREVIEWED machine-style draft:
 * a native speaker must review them before real users see them (MV-10.3).
 */
const EN = {
  'know.title': 'KNOW — My animals',
  'know.animalType': 'Animal type',
  'know.cow': 'Cow / cattle',
  'know.buffalo': 'Buffalo',
  'know.name': 'Name or nickname (optional)',
  'know.tag': 'Ear tag number (optional)',
  'know.save': 'Save animal',
  'know.saved': 'Saved on this phone. It will be sent when you are online.',
  'know.saveFailed': 'Could not save. Please try again.',
  'know.listTitle': 'Saved animals',
  'know.empty': 'No animals saved yet.',
  'know.unnamed': 'Unnamed animal',
  'know.noTag': 'No tag',
  'know.tagLabel': 'Tag',
  'err.SPECIES_REQUIRED': 'Choose the animal type.',
  'err.NAME_TOO_LONG': 'Name is too long (max 120 letters).',
  'err.TAG_TOO_LONG': 'Tag number is too long.',
  'err.TAG_INVALID': 'Tag number can only have letters and digits.',
  'err.DUPLICATE_TAG': 'An animal with this tag number is already saved.',
  'watch.title': 'WATCH — Warning signs',
  'watch.unreviewed': 'Draft checklist, not yet reviewed by a veterinarian. When in doubt, call a vet.',
  'watch.animal': 'Which animal?',
  'watch.yes': 'Yes',
  'watch.no': 'No',
  'watch.unsure': 'Not sure',
  'watch.save': 'Save as case',
  'watch.saved': 'Case saved on this phone.',
  'watch.saveFailed': 'Could not save the case. Please try again.',
  'act.title': 'ACT — Find a vet',
  'act.simulated': 'Demo data: the vets shown are fictional (SIMULATED). Do not rely on these numbers in a real emergency.',
  'act.consent': 'I allow PashuMitra to use my phone location once to find nearby vets. It is not saved.',
  'act.find': 'Find nearby vets',
  'act.searching': 'Searching…',
  'act.denied': 'Location is blocked. Allow it in the browser settings to find vets near you.',
  'act.unsupported': 'This phone cannot share its location.',
  'act.error': 'Could not find your location or vets. Please try again.',
  'act.offlineList': 'No internet: showing saved vets. Distances are approximate.',
  'act.none': 'No vets found within 100 km.',
  'act.vet': 'Veterinarian',
  'act.paravet': 'Paravet',
  'approvals.title': 'Family approvals',
  'approvals.none': 'Nothing is waiting for approval.',
  'approvals.yourName': 'Your name (so the family knows who decided)',
  'approvals.approve': 'Approve this action',
  'approvals.reject': 'Do not approve',
  'approvals.needName': 'Please enter your name first.',
  'approvals.failed': 'Could not record the decision. Please try again.',
  'approvals.offline': 'Approvals need the internet. Nothing can be approved offline.',
  'voice.speak': 'Speak',
  'voice.listening': 'Listening…',
  'voice.stop': 'Stop',
  'voice.unavailable': 'Voice input is not available on this phone. Please type.',
  'voice.denied': 'Microphone is blocked. Allow it in the browser settings, or type.',
  'voice.noSpeech': 'I did not hear anything. Please try again.',
  'voice.failed': 'Voice did not work. Please type.',
  'voice.readAloud': 'Read aloud',
  'voice.noVoice': 'This phone cannot read this language aloud.',
  'ask.title': 'Ask a question',
  'ask.note': 'Answers come only from checked sources. I cannot diagnose or suggest medicines or doses. For a sick animal, call a vet.',
  'ask.label': 'Your question',
  'ask.send': 'Ask',
  'ask.saved': 'Saved. I will answer when the internet is back.',
  'ask.tooShort': 'Please write a little more.',
  'ask.tooLong': 'The question is too long.',
  'ask.failed': 'Could not ask now. Please try again.',
  'auth.title': 'Sign in',
  'auth.mockNotice': 'Test sign-in: no SMS is sent and the code appears on this screen. This is not real security yet.',
  'auth.phone': 'Phone number',
  'auth.sendCode': 'Get code',
  'auth.code': 'Code',
  'auth.verify': 'Sign in',
  'auth.back': 'Back',
  'auth.signedInAs': 'Signed in as',
  'auth.name': 'Your name',
  'auth.saveName': 'Save name',
  'auth.claim': 'Make me the owner of this phone\'s household',
  'auth.signOut': 'Sign out',
  'auth.badPhone': 'Please enter a valid phone number.',
  'auth.badCode': 'That code is not right, or it has expired.',
  'auth.failed': 'Could not sign in. Please try again.',
  'auth.offline': 'Signing in needs the internet.',
  'auth.claimed': 'You are now the owner. Only you can approve actions.',
  'auth.claimedElsewhere': 'This household already has an owner.',
  'rec.title': 'Vaccinations, breeding and reminders',
  'rec.noAnimals': 'Add an animal on the KNOW page first.',
  'rec.animal': 'Animal',
  'rec.vaccination': 'Record a vaccination',
  'rec.vaccineName': 'Vaccine name (as written by the vet)',
  'rec.givenOn': 'Date given',
  'rec.nextDue': 'Next due date (optional, from your vet)',
  'rec.breeding': 'Record a breeding event',
  'rec.event': 'Event',
  'rec.event.heat': 'Heat seen',
  'rec.event.insemination': 'Insemination',
  'rec.event.pregnancy_confirmed': 'Pregnancy confirmed',
  'rec.event.calving': 'Calving',
  'rec.eventOn': 'Date',
  'rec.save': 'Save',
  'rec.saved': 'Saved on this phone. It will sync when the internet is available.',
  'rec.reminders': 'Reminders',
  'rec.noReminders': 'No reminders yet. Add a vaccination with a due date, or an insemination.',
  'rec.unreviewed': 'Breeding reminder timings are drafts not yet checked by a vet. Vaccination reminders use only dates you enter.',
  'rec.kind.vaccination_due': 'Vaccination due',
  'rec.kind.pregnancy_check': 'Pregnancy check (ask your vet)',
  'rec.kind.expected_calving': 'Expected calving (estimate)',
  'rec.status.overdue': 'overdue',
  'rec.status.due_soon': 'due soon',
  'rec.status.upcoming': 'upcoming',
  'rec.err.noAnimal': 'Choose an animal.',
  'rec.err.noName': 'Enter the vaccine name.',
  'rec.err.badDate': 'Enter a valid date.',
  'rec.err.dueBeforeGiven': 'The next due date is before the date given.',
  'rec.err.noEvent': 'Choose an event.',
  'rec.err.failed': 'Could not save. Please try again.',
  'conf.title': 'Some changes clash with newer saved data',
  'conf.yours': 'Your change',
  'conf.saved': 'Saved earlier',
  'conf.keepMine': 'Keep my change',
  'conf.keepSaved': 'Keep the saved one',
  'set.title': 'Settings',
  'set.signedOut': 'Not signed in.',
  'set.signedIn': 'Signed in',
  'set.disclosure': 'Warning-sign questions, reminder timings and Kannada text are drafts not yet reviewed by a vet or translator. When in doubt, call a vet.',
  'cons.title': 'Your consent',
  'cons.needSignIn': 'Sign in (ACT page) as the household owner to change consent.',
  'cons.noHousehold': 'Add an animal first so a household exists.',
  'cons.location_sharing': 'Share my location with a vet when I ask for help',
  'cons.history_sharing': 'Share my animal history with a vet',
  'cons.external_submission': 'Allow sending claims to an insurer',
  'cons.assisted_entry': 'Allow a helper (paravet) to enter data for me',
  'cons.photo_backup': 'Back up my animal photos on the server (you can turn this off; the copies are then deleted)',
  'cons.failed': 'Could not change consent. Only the household owner can, and you must be online.',
  'cons.note': 'Only the location choice is used by the app so far.',
  'notify.title': 'PashuMitra reminders',
  'notify.body': '{n} reminder(s) need attention. Open PashuMitra to see them. Draft reminders, not checked by a vet.',
  'notify.enable': 'Turn on phone notifications',
  'notify.disable': 'Turn off phone notifications',
  'notify.on': 'Phone notifications are on. They appear only while PashuMitra is open or in the background of your phone; they cannot arrive if the app is closed.',
  'notify.denied': 'Notifications are blocked for this site. Allow them in your browser settings to use this.',
  'notify.unsupported': 'This browser cannot show notifications.',
  'notif.title': 'Notifications',
  'notif.none': 'Nothing needs attention right now.',
  'photo.title': 'Muzzle or face photo',
  'photo.note': 'Photos stay on this phone unless the household owner turns on photo backup. Automatic identification is not available yet: choose the animal yourself or use the ear tag.',
  'photo.consent': 'I agree to keep this photo of my animal on this phone',
  'photo.take': 'Take or choose a photo',
  'photo.saved': 'Photo saved on this phone.',
  'photo.count': 'Photos saved for this animal',
  'photo.err.noConsent': 'Please tick the box to agree first.',
  'photo.err.notImage': 'That file is not a picture.',
  'photo.err.tooBig': 'The picture is too big. Try a smaller one.',
  'photo.err.noAnimal': 'Choose an animal.',
  'photo.backup.waiting': 'Photos waiting to be backed up',
  'photo.backup.button': 'Back up photos now',
  'photo.backup.done': 'Backed up {n} photo(s).',
  'photo.backup.needsConsent': 'Photo backup is off. The household owner can turn it on under "Your consent".',
  'photo.backup.signedOut': 'Sign in (ACT page) to back up photos.',
  'photo.backup.forbidden': 'You are not allowed to back up photos for this household.',
  'photo.backup.offline': 'Could not reach the server. Photos stay on this phone; try again later.',
  'photo.backup.animalNotSynced': 'The animal has not reached the server yet. Sync first, then try again.',
  'photo.backup.rejected': '{n} photo(s) were refused by the server and will not be retried.',
  'lang.label': 'Language',
} as const

export type StringKey = keyof typeof EN
export type Strings = Record<StringKey, string>

const KN: Partial<Strings> = {
  'auth.title': 'ಸೈನ್ ಇನ್',
  'auth.phone': 'ಫೋನ್ ಸಂಖ್ಯೆ',
  'auth.signOut': 'ಸೈನ್ ಔಟ್',
  'ask.title': 'ಪ್ರಶ್ನೆ ಕೇಳಿ',
  'ask.send': 'ಕೇಳಿ',
  'ask.saved': 'ಉಳಿಸಲಾಗಿದೆ. ಇಂಟರ್ನೆಟ್ ಬಂದ ನಂತರ ಉತ್ತರಿಸುತ್ತೇನೆ.',
  'know.title': 'ಗುರುತು — ನನ್ನ ಪ್ರಾಣಿಗಳು',
  'know.animalType': 'ಪ್ರಾಣಿಯ ವಿಧ',
  'know.cow': 'ಹಸು',
  'know.buffalo': 'ಎಮ್ಮೆ',
  'know.name': 'ಹೆಸರು (ಐಚ್ಛಿಕ)',
  'know.tag': 'ಕಿವಿಯ ಟ್ಯಾಗ್ ಸಂಖ್ಯೆ (ಐಚ್ಛಿಕ)',
  'know.save': 'ಪ್ರಾಣಿಯನ್ನು ಉಳಿಸಿ',
  'know.listTitle': 'ಉಳಿಸಿದ ಪ್ರಾಣಿಗಳು',
  'know.empty': 'ಇನ್ನೂ ಯಾವ ಪ್ರಾಣಿಯನ್ನೂ ಉಳಿಸಿಲ್ಲ.',
  'err.SPECIES_REQUIRED': 'ಪ್ರಾಣಿಯ ವಿಧವನ್ನು ಆರಿಸಿ.',
  'err.DUPLICATE_TAG': 'ಈ ಟ್ಯಾಗ್ ಸಂಖ್ಯೆಯ ಪ್ರಾಣಿ ಈಗಾಗಲೇ ಉಳಿಸಲಾಗಿದೆ.',
  'watch.title': 'ಗಮನ — ಎಚ್ಚರಿಕೆ ಲಕ್ಷಣಗಳು',
  'watch.unreviewed': 'ಇದು ಕರಡು ಪಟ್ಟಿ; ಪಶುವೈದ್ಯರು ಇನ್ನೂ ಪರಿಶೀಲಿಸಿಲ್ಲ. ಸಂದೇಹವಿದ್ದರೆ ವೈದ್ಯರಿಗೆ ಕರೆ ಮಾಡಿ.',
  'watch.animal': 'ಯಾವ ಪ್ರಾಣಿ?',
  'watch.yes': 'ಹೌದು',
  'watch.no': 'ಇಲ್ಲ',
  'watch.unsure': 'ಗೊತ್ತಿಲ್ಲ',
  'watch.save': 'ಪ್ರಕರಣವಾಗಿ ಉಳಿಸಿ',
  'watch.saved': 'ಪ್ರಕರಣವನ್ನು ಈ ಫೋನ್‌ನಲ್ಲಿ ಉಳಿಸಲಾಗಿದೆ.',
  'act.title': 'ಕ್ರಿಯೆ — ಪಶುವೈದ್ಯರನ್ನು ಹುಡುಕಿ',
  'act.find': 'ಹತ್ತಿರದ ವೈದ್ಯರನ್ನು ಹುಡುಕಿ',
  'act.vet': 'ಪಶುವೈದ್ಯರು',
  'act.paravet': 'ಪ್ಯಾರಾವೆಟ್',
  'voice.speak': 'ಮಾತನಾಡಿ',
  'voice.listening': 'ಕೇಳುತ್ತಿದೆ…',
  'voice.stop': 'ನಿಲ್ಲಿಸಿ',
  'rec.title': 'ಲಸಿಕೆ, ಗರ್ಭಧಾರಣೆ ಮತ್ತು ಜ್ಞಾಪನೆಗಳು',
  'rec.noAnimals': 'ಮೊದಲು ಗುರುತು ಪುಟದಲ್ಲಿ ಪ್ರಾಣಿಯನ್ನು ಸೇರಿಸಿ.',
  'rec.animal': 'ಪ್ರಾಣಿ',
  'rec.vaccination': 'ಲಸಿಕೆ ದಾಖಲಿಸಿ',
  'rec.vaccineName': 'ಲಸಿಕೆಯ ಹೆಸರು (ವೈದ್ಯರು ಬರೆದಂತೆ)',
  'rec.givenOn': 'ಹಾಕಿದ ದಿನಾಂಕ',
  'rec.nextDue': 'ಮುಂದಿನ ದಿನಾಂಕ (ಐಚ್ಛಿಕ, ವೈದ್ಯರು ಹೇಳಿದ್ದು)',
  'rec.breeding': 'ತಳಿ ಘಟನೆ ದಾಖಲಿಸಿ',
  'rec.event': 'ಘಟನೆ',
  'rec.event.heat': 'ಮದದ ಲಕ್ಷಣ ಕಂಡಿದೆ',
  'rec.event.insemination': 'ಕೃತಕ ಗರ್ಭಧಾರಣೆ',
  'rec.event.pregnancy_confirmed': 'ಗರ್ಭ ದೃಢಪಟ್ಟಿದೆ',
  'rec.event.calving': 'ಕರು ಹಾಕಿದೆ',
  'rec.eventOn': 'ದಿನಾಂಕ',
  'rec.save': 'ಉಳಿಸಿ',
  'rec.saved': 'ಈ ಫೋನ್‌ನಲ್ಲಿ ಉಳಿಸಲಾಗಿದೆ. ಇಂಟರ್ನೆಟ್ ಬಂದಾಗ ಕಳುಹಿಸಲಾಗುತ್ತದೆ.',
  'rec.reminders': 'ಜ್ಞಾಪನೆಗಳು',
  'rec.noReminders': 'ಇನ್ನೂ ಜ್ಞಾಪನೆಗಳಿಲ್ಲ. ಮುಂದಿನ ದಿನಾಂಕದೊಂದಿಗೆ ಲಸಿಕೆ ಅಥವಾ ಕೃತಕ ಗರ್ಭಧಾರಣೆ ಸೇರಿಸಿ.',
  'rec.unreviewed': 'ಗರ್ಭಧಾರಣೆ ಜ್ಞಾಪನೆಯ ಸಮಯಗಳು ಕರಡು; ಪಶುವೈದ್ಯರು ಪರಿಶೀಲಿಸಿಲ್ಲ. ಲಸಿಕೆ ಜ್ಞಾಪನೆ ನೀವು ನೀಡಿದ ದಿನಾಂಕಗಳನ್ನು ಮಾತ್ರ ಬಳಸುತ್ತದೆ.',
  'rec.kind.vaccination_due': 'ಲಸಿಕೆ ಬಾಕಿ',
  'rec.kind.pregnancy_check': 'ಗರ್ಭ ಪರೀಕ್ಷೆ (ವೈದ್ಯರನ್ನು ಕೇಳಿ)',
  'rec.kind.expected_calving': 'ನಿರೀಕ್ಷಿತ ಕರು ಹಾಕುವ ದಿನ (ಅಂದಾಜು)',
  'rec.status.overdue': 'ತಡವಾಗಿದೆ',
  'rec.status.due_soon': 'ಶೀಘ್ರದಲ್ಲೇ',
  'rec.status.upcoming': 'ಮುಂದಿನದು',
  'rec.err.noAnimal': 'ಪ್ರಾಣಿಯನ್ನು ಆರಿಸಿ.',
  'rec.err.noName': 'ಲಸಿಕೆಯ ಹೆಸರು ನಮೂದಿಸಿ.',
  'rec.err.badDate': 'ಸರಿಯಾದ ದಿನಾಂಕ ನಮೂದಿಸಿ.',
  'rec.err.dueBeforeGiven': 'ಮುಂದಿನ ದಿನಾಂಕ ಹಾಕಿದ ದಿನಾಂಕಕ್ಕಿಂತ ಮೊದಲಿದೆ.',
  'rec.err.noEvent': 'ಘಟನೆಯನ್ನು ಆರಿಸಿ.',
  'rec.err.failed': 'ಉಳಿಸಲಾಗಲಿಲ್ಲ. ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ.',
  'conf.title': 'ಕೆಲವು ಬದಲಾವಣೆಗಳು ಹೊಸ ಉಳಿಸಿದ ಮಾಹಿತಿಯೊಂದಿಗೆ ಸಂಘರ್ಷಿಸುತ್ತವೆ',
  'conf.yours': 'ನಿಮ್ಮ ಬದಲಾವಣೆ',
  'conf.saved': 'ಮೊದಲು ಉಳಿಸಿದ್ದು',
  'conf.keepMine': 'ನನ್ನ ಬದಲಾವಣೆ ಇರಲಿ',
  'conf.keepSaved': 'ಉಳಿಸಿದ್ದೇ ಇರಲಿ',
  'set.title': 'ಸೆಟ್ಟಿಂಗ್‌ಗಳು',
  'set.signedOut': 'ಸೈನ್ ಇನ್ ಆಗಿಲ್ಲ.',
  'set.signedIn': 'ಸೈನ್ ಇನ್ ಆಗಿದೆ',
  'set.disclosure': 'ಎಚ್ಚರಿಕೆ ಪ್ರಶ್ನೆಗಳು, ಜ್ಞಾಪನೆ ಸಮಯಗಳು ಮತ್ತು ಕನ್ನಡ ಪಠ್ಯ ಕರಡು; ಪಶುವೈದ್ಯರು ಅಥವಾ ಅನುವಾದಕರು ಇನ್ನೂ ಪರಿಶೀಲಿಸಿಲ್ಲ. ಸಂದೇಹವಿದ್ದರೆ ವೈದ್ಯರಿಗೆ ಕರೆ ಮಾಡಿ.',
  'cons.title': 'ನಿಮ್ಮ ಒಪ್ಪಿಗೆ',
  'cons.needSignIn': 'ಒಪ್ಪಿಗೆ ಬದಲಿಸಲು ಕ್ರಿಯೆ ಪುಟದಲ್ಲಿ ಮನೆಯ ಮಾಲೀಕರಾಗಿ ಸೈನ್ ಇನ್ ಮಾಡಿ.',
  'cons.noHousehold': 'ಮೊದಲು ಒಂದು ಪ್ರಾಣಿಯನ್ನು ಸೇರಿಸಿ.',
  'cons.location_sharing': 'ನಾನು ಸಹಾಯ ಕೇಳಿದಾಗ ನನ್ನ ಸ್ಥಳವನ್ನು ವೈದ್ಯರೊಂದಿಗೆ ಹಂಚಿಕೊಳ್ಳಿ',
  'cons.history_sharing': 'ನನ್ನ ಪ್ರಾಣಿಯ ಇತಿಹಾಸವನ್ನು ವೈದ್ಯರೊಂದಿಗೆ ಹಂಚಿಕೊಳ್ಳಿ',
  'cons.external_submission': 'ವಿಮಾ ಕಂಪನಿಗೆ ಕ್ಲೈಮ್ ಕಳುಹಿಸಲು ಅನುಮತಿ',
  'cons.assisted_entry': 'ಸಹಾಯಕ (ಪ್ಯಾರಾವೆಟ್) ನನ್ನ ಪರವಾಗಿ ಮಾಹಿತಿ ನಮೂದಿಸಲು ಅನುಮತಿ',
  'cons.photo_backup': 'ನನ್ನ ಪ್ರಾಣಿಯ ಫೋಟೋಗಳನ್ನು ಸರ್ವರ್‌ನಲ್ಲಿ ಬ್ಯಾಕಪ್ ಮಾಡಿ (ಇದನ್ನು ಆಫ್ ಮಾಡಬಹುದು; ಆಗ ಪ್ರತಿಗಳು ಅಳಿಸಲ್ಪಡುತ್ತವೆ)',
  'cons.failed': 'ಒಪ್ಪಿಗೆ ಬದಲಿಸಲಾಗಲಿಲ್ಲ. ಮನೆಯ ಮಾಲೀಕರು ಮತ್ತು ಆನ್‌ಲೈನ್ ಇರಬೇಕು.',
  'cons.note': 'ಇದುವರೆಗೆ ಸ್ಥಳದ ಆಯ್ಕೆಯನ್ನು ಮಾತ್ರ ಅಪ್ಲಿಕೇಶನ್ ಬಳಸುತ್ತದೆ.',
  'notify.title': 'ಪಶುಮಿತ್ರ ಜ್ಞಾಪನೆಗಳು',
  'notify.body': '{n} ಜ್ಞಾಪನೆ(ಗಳಿಗೆ) ಗಮನ ಬೇಕು. ನೋಡಲು ಪಶುಮಿತ್ರ ತೆರೆಯಿರಿ. ಇವು ಕರಡು ಜ್ಞಾಪನೆಗಳು, ವೈದ್ಯರು ಪರಿಶೀಲಿಸಿಲ್ಲ.',
  'notify.enable': 'ಫೋನ್ ಸೂಚನೆಗಳನ್ನು ಆನ್ ಮಾಡಿ',
  'notify.disable': 'ಫೋನ್ ಸೂಚನೆಗಳನ್ನು ಆಫ್ ಮಾಡಿ',
  'notify.on': 'ಫೋನ್ ಸೂಚನೆಗಳು ಆನ್ ಆಗಿವೆ. ಪಶುಮಿತ್ರ ತೆರೆದಿರುವಾಗ ಅಥವಾ ಹಿನ್ನೆಲೆಯಲ್ಲಿ ಇರುವಾಗ ಮಾತ್ರ ಬರುತ್ತವೆ; ಆ್ಯಪ್ ಮುಚ್ಚಿದ್ದರೆ ಬರುವುದಿಲ್ಲ.',
  'notify.denied': 'ಈ ಸೈಟ್‌ಗೆ ಸೂಚನೆಗಳನ್ನು ನಿರ್ಬಂಧಿಸಲಾಗಿದೆ. ಬ್ರೌಸರ್ ಸೆಟ್ಟಿಂಗ್‌ಗಳಲ್ಲಿ ಅನುಮತಿಸಿ.',
  'notify.unsupported': 'ಈ ಬ್ರೌಸರ್ ಸೂಚನೆಗಳನ್ನು ತೋರಿಸಲಾರದು.',
  'notif.title': 'ಸೂಚನೆಗಳು',
  'notif.none': 'ಈಗ ಯಾವುದಕ್ಕೂ ಗಮನ ಬೇಕಿಲ್ಲ.',
  'photo.title': 'ಮೂತಿ ಅಥವಾ ಮುಖದ ಫೋಟೋ',
  'photo.note': 'ಮನೆಯ ಮಾಲೀಕರು ಫೋಟೋ ಬ್ಯಾಕಪ್ ಆನ್ ಮಾಡದ ಹೊರತು ಫೋಟೋಗಳು ಈ ಫೋನ್‌ನಲ್ಲಿ ಮಾತ್ರ ಉಳಿಯುತ್ತವೆ. ಸ್ವಯಂ ಗುರುತಿಸುವಿಕೆ ಇನ್ನೂ ಲಭ್ಯವಿಲ್ಲ: ಪ್ರಾಣಿಯನ್ನು ನೀವೇ ಆರಿಸಿ ಅಥವಾ ಕಿವಿ ಟ್ಯಾಗ್ ಬಳಸಿ.',
  'photo.consent': 'ನನ್ನ ಪ್ರಾಣಿಯ ಈ ಫೋಟೋವನ್ನು ಈ ಫೋನ್‌ನಲ್ಲಿ ಇಡಲು ಒಪ್ಪುತ್ತೇನೆ',
  'photo.take': 'ಫೋಟೋ ತೆಗೆಯಿರಿ ಅಥವಾ ಆರಿಸಿ',
  'photo.saved': 'ಫೋಟೋ ಈ ಫೋನ್‌ನಲ್ಲಿ ಉಳಿಸಲಾಗಿದೆ.',
  'photo.count': 'ಈ ಪ್ರಾಣಿಗೆ ಉಳಿಸಿದ ಫೋಟೋಗಳು',
  'photo.err.noConsent': 'ಮೊದಲು ಒಪ್ಪಿಗೆಯ ಪೆಟ್ಟಿಗೆಯನ್ನು ಗುರುತಿಸಿ.',
  'photo.err.notImage': 'ಅದು ಚಿತ್ರವಲ್ಲ.',
  'photo.err.tooBig': 'ಚಿತ್ರ ತುಂಬಾ ದೊಡ್ಡದು. ಚಿಕ್ಕದನ್ನು ಪ್ರಯತ್ನಿಸಿ.',
  'photo.err.noAnimal': 'ಪ್ರಾಣಿಯನ್ನು ಆರಿಸಿ.',
  'photo.backup.waiting': 'ಬ್ಯಾಕಪ್‌ಗೆ ಕಾಯುತ್ತಿರುವ ಫೋಟೋಗಳು',
  'photo.backup.button': 'ಈಗ ಫೋಟೋ ಬ್ಯಾಕಪ್ ಮಾಡಿ',
  'photo.backup.done': '{n} ಫೋಟೋ ಬ್ಯಾಕಪ್ ಆಯಿತು.',
  'photo.backup.needsConsent': 'ಫೋಟೋ ಬ್ಯಾಕಪ್ ಆಫ್ ಆಗಿದೆ. ಮನೆಯ ಮಾಲೀಕರು "ನಿಮ್ಮ ಒಪ್ಪಿಗೆ" ಅಡಿಯಲ್ಲಿ ಆನ್ ಮಾಡಬಹುದು.',
  'photo.backup.signedOut': 'ಫೋಟೋ ಬ್ಯಾಕಪ್‌ಗೆ ಸೈನ್ ಇನ್ ಮಾಡಿ (ಕ್ರಿಯೆ ಪುಟ).',
  'photo.backup.forbidden': 'ಈ ಮನೆಗೆ ಫೋಟೋ ಬ್ಯಾಕಪ್ ಮಾಡಲು ನಿಮಗೆ ಅನುಮತಿ ಇಲ್ಲ.',
  'photo.backup.offline': 'ಸರ್ವರ್ ತಲುಪಲಾಗಲಿಲ್ಲ. ಫೋಟೋಗಳು ಫೋನ್‌ನಲ್ಲಿ ಇರುತ್ತವೆ; ನಂತರ ಪ್ರಯತ್ನಿಸಿ.',
  'photo.backup.animalNotSynced': 'ಪ್ರಾಣಿ ಇನ್ನೂ ಸರ್ವರ್ ತಲುಪಿಲ್ಲ. ಮೊದಲು ಸಿಂಕ್ ಮಾಡಿ, ನಂತರ ಪ್ರಯತ್ನಿಸಿ.',
  'photo.backup.rejected': '{n} ಫೋಟೋ ಸರ್ವರ್‌ನಿಂದ ತಿರಸ್ಕೃತವಾಯಿತು; ಮತ್ತೆ ಪ್ರಯತ್ನಿಸುವುದಿಲ್ಲ.',
  'lang.label': 'ಭಾಷೆ',
}

export const TRANSLATIONS: Record<Language, Partial<Strings>> = { en: EN, kn: KN }

export function translate(lang: Language, key: StringKey): string {
  return TRANSLATIONS[lang][key] ?? EN[key]
}

/** Keys with no Kannada text yet (shown in English). Used by tests and docs. */
export function missingKeys(lang: Language): StringKey[] {
  return (Object.keys(EN) as StringKey[]).filter((k) => TRANSLATIONS[lang][k] === undefined)
}

export function isLanguage(value: unknown): value is Language {
  return value === 'en' || value === 'kn'
}

export function createLanguageStore(database: PashuMitraDB = db) {
  let current: Language = DEFAULT_LANGUAGE
  const listeners = new Set<() => void>()

  return {
    get: () => current,
    subscribe(listener: () => void) {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
    /** Loads the saved choice; falls back to the default if none or unreadable. */
    async load(): Promise<Language> {
      try {
        const opened = await ensureDbOpen(database)
        const saved = await opened.meta.get(LANGUAGE_KEY)
        if (saved && isLanguage(saved.value)) current = saved.value
      } catch {
        /* keep default */
      }
      listeners.forEach((l) => l())
      return current
    },
    async set(lang: Language): Promise<void> {
      current = lang
      listeners.forEach((l) => l())
      try {
        const opened = await ensureDbOpen(database)
        await opened.meta.put({ key: LANGUAGE_KEY, value: lang, updated_at: nowIsoUtc() })
      } catch {
        /* choice still applies for this session */
      }
    },
  }
}

export const languageStore = createLanguageStore()
