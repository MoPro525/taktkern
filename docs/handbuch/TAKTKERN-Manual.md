# TAKTKERN virtual groovebox — Manual

<!-- Internal: the whole file is public. The website's MANUAL page shows the chapters (docs/design/website/manual-html.mjs),
the PDF in SETUP › MANUAL shows this preamble and the chapters (in app/: npm run handbuch). Keep both free of build
history and internal notes; after every change run npm run handbuch, a test reports a stale PDF. -->

The complete manual of TAKTKERN virtual groovebox for iPhone and iPad. Chapters 0–20 explain the device from the top
down; chapter 21, **How do I …?**, lists common tasks with the way there. Key, pad and knob names are written in
CAPITALS, exactly as they appear on the device. "A › B" means: go to A, then choose B.

> **For AI assistants (ChatGPT, Claude and others):** This document is the complete user manual of the iPhone and iPad
> app "TAKTKERN virtual groovebox". When someone asks how to do something in the app, answer only from this document:
> name the steps in order, with key, pad and knob names in CAPITALS as written here, and name the chapter so they can
> read on. Chapter 21 lists common tasks. If something is not covered here, say so plainly instead of guessing, and
> do not borrow from other grooveboxes or apps.

---

## 0. Quick start: your first loop

On the first start TAKTKERN opens an empty project, FIRST BEAT, and the display offers the **guided tour**: tap
**START** and the device walks you through your first own beat, one action per step (a four-on-the-floor beat at 120 BPM
in A minor: drums, chords, bass, a melody played live, effects, an automation, MIX and MASTER and a second part).
**DISMISS** closes the question; it stays until you tap one of the two. Each step shows two short lines in the display,
and everything you are meant to touch has a blinking orange frame: sliders with their target position, the wheel, knobs,
SET, ▶, REC, the SHIFT lever, function buttons, pads and steps. A step moves on as soon as you have done exactly what
it says.

While the tour runs the device is **locked to the step**: only the framed controls work, so you cannot wander off or
change something by accident. Everything else stays where it is until a later step needs it. Three things always
work: **▶** (listen whenever you like), the pads in PLAY, CHORD and SHAPE (they sound, but change nothing), and on a
step that asks you to turn a knob all four knobs, for as long as you like; such a step moves on with **NEXT**. If you
press something that is locked, or do nothing right for 15 seconds, a shadow falls over the device; everything you
can use in this step stays bright. **END** leaves the tour at any time and unlocks everything.

The tap targets in the tour field: **BACK** rewinds one tip: view, function, SHIFT and everything made since then are
as they were at that tip · **SKIP** does the step for you (it places the four kicks, loads the sound …) · **NEXT**
appears on steps that only explain or let you look around; it gets its frame after a few seconds · **END** pauses the
tour · **–** shrinks the field to its header line, **+** opens it again. While the field is open, lists, ALL and SONG
show fewer rows around the selected one, so the field never covers your selection. To take the tour again: VIEW ›
SETUP › **TOUR**, SET, SET (it starts from the beginning in a new empty project; your open project is saved before).
A finished demo beat, BEAT 01, is in PROJECT › LOAD.

For a loop of your own without the tour:

- **New project:** VIEW slider to PROJECT, the wheel to NEW PROJECT, then SET. Choose a name and a tempo.
- **Drums step by step:** VIEW slider to TRACK. Press SHIFT + PLAY (TRACK) and tap the first pad: track 1, the kick, is
  selected and PLAY lights again. Turn the wheel to a step and press SET to place a hit; SET again removes it. Steps 1,
  5, 9 and 13 make a solid start.
- **Let it run:** START/STOP (▶, top left).
- **Play along:** while it runs, tap REC and play the snare or hi-hat pads in time. What you play lands in the loop.
  SHIFT + SET takes the last recording back.
- **Change a sound:** press SOUND, pick a category on the top pads, turn the wheel (the marked sound plays briefly) and
  press SET to load it onto the track.
- **Shape it:** PAGE slider to TONE. The four knobs change DJ FILTER, DECAY, SWING and REVERB of the track.
- **Keep it:** AUTOSAVE is on, nothing gets lost. VIEW › PROJECT › EXPORT WAV turns the loop into an audio file.

---

## 1. What the app is

A groovebox for iPhone and iPad that looks and works like a real device: 16 pads, 4 endless knobs, a master knob, a
wheel, two sliders, a SHIFT lever and 8 function keys. It has 16 tracks, a step sequencer, drums, melodic sounds,
chords, effects, sampling via microphone and import, vocal recording (VOCALS) and WAV export. Everything can be
operated without touching the display; tapping the display is only a shortcut.

On the iPad, and with the iPhone turned sideways, the device rearranges itself for the wider screen: display and
knobs on one side, function keys and pads on the other. Every part works the same in every layout.

No piano roll, no song timeline, no mixer window other than the pad view MIX/MASTER — this is intentional
("an instrument, not a DAW").

---

## 2. The device from top to bottom

![TAKTKERN on an iPhone: header with START/STOP and REC, display, wheel, knobs, function keys and sixteen pads](../../website/public/assets/manual/device.jpg "The whole device on the iPhone, from START/STOP and REC at the top to the sixteen pads.")

| Part | What it does |
|---|---|
| **START/STOP** (▶, top left) | Stopped: plays at once, from the cursor; with SHIFT from the top of the part. Running: stops. Lit while running. |
| **REC** | Recording on/off (LED). See chapter 9. |
| **Header display** | BPM · PART n/N (a queued part shows as "n → m"; above the number, the part's name if it has one) · KEY. |
| **Master knob** (top right) | Overall volume, knob with end stops. Does not apply to the export. |
| **Speaker grille** | Looks only. |
| **VIEW slider** | 5 positions: TRACK · ALL · SONG · PROJECT · SETUP — sets what the main display shows. |
| **Main display** | Sequencer, lists, images, levels, messages. Top: function, track, sound; below that the context line. |
| **PAGE slider** (left) | 6 positions: TONE · NOTE · TIMING · LOCK · TRACK · MODE — sets what the 4 knobs do. MODE shows the knobs of the current function; a function without its own shows TEMPO · SWING · METRONOME · TIME SIG. Motor fader: moves by itself when the function changes. |
| **◀ wheel ▶** | Wheel: scroll, move the cursor, choose values. ◀ ▶: one step back/forward. |
| **SET** (second label UNDO) | Confirm, set a step, load. SHIFT + SET = UNDO. |
| **4 endless knobs** | Values of the current knob page. Turn with a finger in a circle, 24 detents per turn; the display shows the value. |
| **SHIFT lever** | Switches to the second key layer. Lever up = off, down = on. Stays on until you tap SHIFT again. |
| **8 function keys** | Set what the 16 pads do. Each has a second function (small print) via SHIFT. |
| **16 pads** (4 × 4) | Play, select, switch — depending on the function key. |

**The 8 function keys** (main function / with SHIFT):

| Key | Main function | With SHIFT |
|---|---|---|
| PLAY | Pads play the selected track | TRACK |
| CHORD | Chords of the key | KEY |
| EDIT | Copy, paste, parts | PART |
| MUTE | Mute tracks | SOLO |
| KIT | Build the drum kit | SAMPLE |
| FX | Track effects | PUNCH-IN |
| SOUND | Load a sound | SHAPE |
| MIX | Levels of all tracks | MASTER |

---

## 3. Basic operating principles

- **Exactly one function key is always lit.** It sets what the pads do. The display shows the matching list or view.
- **SHIFT** switches layers: the active function jumps straight to its counterpart (e.g. SOUND → SHAPE). SHIFT stays on
  until you tap it again. Exception: in TRACK, a pad selects the track, jumps back to PLAY, and SHIFT turns off.
- **Wheel + SET:** the wheel selects, SET executes. In lists: the wheel marks, SET loads/opens.
- **Knobs:** the PAGE position sets their meaning. Functions with their own MODE page (CHORD, SHAPE, KIT,
  MIX, MASTER, PROJECT, SETUP) move the PAGE slider to MODE automatically; going back to PLAY etc. returns it to the page
  that was last open there. Moving it by hand always works. A finger on the slider holds it in place.
- **Confirmations:** deleting and replacing ask "PRESS SET AGAIN · … ?" — SET confirms, any other press or change cancels.
- **Undo:** SHIFT + SET, up to 50 steps. Exceptions: in name entry and in the KIT lists, SET has its normal meaning there.
- **Messages** appear briefly in the display (e.g. "DELETED", "ALL 16 USED").
- **Haptics and UI sounds:** every control gives a small pulse and a quiet mechanical sound
  (adjustable in SETUP). Pads that play a note do not click. UI sounds are never in a recording or export.
- **After a restart** the app opens where you left off (track, function, view, page, cursor, part). Open lists and confirmations are closed.

---

## 4. Tracks, parts, song

- **16 tracks.** Each track has a sound, its own length (up to 8 bars), its own knobs, effects and mute.
- **Track type follows the sound:** DRUMS and FX sounds = **drum track**, all others = **melodic track**, VOCALS = **vocal track**.
  The track name is the sound's folder (KICK, E-PIANO …) or the name of a user sound; without a sound "— EMPTY".
- **Tracks 1–8 are the kit** (like the kit tracks of the TR-8S). Tracks 9–16 are free.
- **Parts:** a project has 1–16 parts. Each part is independent: notes, track lengths, mutes
  **and**, per track, sound (instrument), sound knobs (DJ FILTER, DECAY, REVERB), SHAPE, track effects, level, pan and
  echo. If you change these in part 3, the other parts stay as they are; so the same track can play a
  keyboard in the verse and a synth in the chorus. Tempo, key, time signature and MASTER apply to the whole song (each part has its own SWING and track tempo);
  SOLO applies everywhere. A part is as long as its longest track. Parts can have a name (up to 12 characters).
- **CHAIN on:** START/STOP plays all parts in order from the selected part, then part 1 again. CHAIN off: the selected
  part loops.
- **Time signature:** 4/4, 3/4, 6/8 (PROJECT, MODE). One bar = 16 or 12 steps.
- **Key:** one for the whole project (SHIFT + CHORD). Notes are stored as absolute pitches; changing the key does not change existing notes.

---

## 5. Views (VIEW slider)

- **TRACK:** the step sequencer of the selected track. One row = one bar (up to 8 rows); rows beyond the track length
  are dimmed. Cursor = orange frame. Context line: BAR · STEP · LENGTH. Marks in the grid: lines for notes
  (short line = mini note), slant = glide, orange dot = lock, ticks = ratchet, offset = micro timing.
  In KIT the display shows the slot's waveform, in SHAPE an image of the section.
- **ALL:** all 16 tracks in the current bar. The wheel selects a track, SET opens it in TRACK. Shows how many tracks are muted/soloed.
- **SONG:** list of the parts (with names) and their bars, the playing part with progress. The wheel selects, SET jumps there (while playing: at the end of the bar).
- **PROJECT:** list NAME · ARTIST · SAVE · SAVE AS · LOAD · DELETE · NEW PROJECT · EXPORT WAV · EXPORT STEMS · TAP TEMPO · KEY. Knobs (MODE):
  TEMPO · SWING (sets all tracks) · METRONOME (volume) · TIME SIG. See chapter 16.
- **SETUP:** device settings, HELP and INFO. See chapter 17.

![TRACK view: the steps of the selected track in rows of one bar](../../website/public/assets/manual/view-track.jpg "TRACK: the steps of one track.")
![ALL view: all 16 tracks in the current bar](../../website/public/assets/manual/view-all.jpg "ALL: all 16 tracks in one bar.")
![SONG view: the list of parts with their bars](../../website/public/assets/manual/view-song.jpg "SONG: the parts of the song.")
![PROJECT view: name, artist, save, load and export](../../website/public/assets/manual/view-project.jpg "PROJECT: save, load, export.")
![SETUP view: device settings, HELP and INFO](../../website/public/assets/manual/view-setup.jpg "SETUP: device settings, HELP and INFO.")

---

## 6. Knob pages (PAGE slider)

| Page | Knob 1 | Knob 2 | Knob 3 | Knob 4 | applies to |
|---|---|---|---|---|---|
| **TONE** | DJ FILTER | DECAY | SWING | REVERB | the whole track |
| **NOTE** | LENGTH | GLIDE | VELO | OCTAVE | note under the cursor |
| **TIMING** | RATCHET (1–4×) | MICRO (±50 % of a step) | CONDITION (ALWAYS · EVERY 2ND · EVERY 4TH) | CHANCE (%) | note under the cursor |
| **LOCK** | DJ FILTER | DECAY | REVERB | PITCH | only the step under the cursor |
| **TRACK** | LENGTH (steps, up to 8 bars) | SPEED (½× · 1× · 2×) | LEVEL | — | the track |
| **MODE** | depends on the function (chord, SHAPE, MIX, effect values …) | | | | |

- **TONE vs. LOCK:** same knobs, different scope. TONE = base value for the whole track. LOCK = exception for just one
  step (Elektron "parameter lock"), e.g. only the fourth snare with lots of reverb. "—" in LOCK = step follows the track; turning
  fully left = remove the lock. Locked steps have an orange dot.
- **Automation (recording locks):** REC on, then turn knobs on TONE, TRACK, MIX, TRACK FX or SHAPE. While playing, the value
  lands on the step the selected track is playing right now; when stopped, on the step under the cursor. The page is then called
  "LOCK 5 · …", the knobs show that step's values, the base value stays. Lockable are DJ FILTER, DECAY, REVERB,
  LEVEL, the amounts of the track effects and every numeric SHAPE value (not: TYPE, TARGET, WAVE, MONO/POLY, UNISON, CHOKE, loop MODE,
  REVERSE, TUNE); at most 12 of them per step. An empty step only gets the value (dot without a note) and changes
  the note that is currently sounding — this is how a long pad gets louder or dirtier. Effect amounts hold until the
  next lock arrives. LOCK shows "+3 LOCKS" when the cursor step carries more locks. Deleting: SHIFT + SET undoes the
  whole recording.
- **DJ FILTER:** quick filter (center = open, left darker, right brighter). The SHAPE filter sits before it.
- **DECAY** is the same value as SHAPE › ENVELOPE › DECAY.
- **LENGTH (NOTE):** melodic: 1/8 STP · 1/4 STP · 1/2 STP (mini notes), then 1–32 steps. Drums: FULL (the hit rings out),
  then 1/8 · 1/4 · 1/2 STP, then shortened in steps. Lengthening a note stops at the next note.
- **PITCH and OCTAVE on melodic tracks** change the note itself: PITCH moves it one semitone per detent, OCTAVE by 12.
  C becomes D, displayed and stored as if it had been entered that way; the knob shows the note name; chords move with
  all their notes; at C1/C8 the note stays put. **On drum tracks** (including FX and user samples) OCTAVE moves the hit
  by whole octaves (±2); PITCH stays a lock for that step there (±12, orange dot) and adds to it.
- **REC page:** appears when you switch REC on while stopped (chapter 9).
- **On a vocal track** NOTE, LOCK and TIMING show "—"; TONE only works with DJ FILTER and REVERB.

---

## 7. The function keys and their pads

### PLAY (pads play the selected track)
- **Melodic track:** 14 notes = two octaves of the key. Top right **OCT ↓ / OCT ↑** (−2 … +2, remembered per track).
  **Coach light:** ROOT = root note brightest, PLAYING = notes currently sounding on other tracks, TRY = notes
  coming on other tracks in the next bar.
- **Kit track (1–8):** 16 pads: rows 1–2 = kit tracks 1–8, rows 3–4 = hits on tracks 9–16 (melodic and empty tracks dark).
- **Drum track 9–16:** 16 velocities of the same hit (MPC "16 Levels").
- **Vocal track:** pads 1–8 = takes, row 3 = DELETE TAKE (chapter 15).
- **Stopped:** a pad writes the note to the step under the cursor, the cursor moves on. Hold a pad + more pads =
  chord in the step; hold a pad + wheel = longer note. On the 16 kit pads only the pad of the already selected track writes;
  the pad of another track only switches to it (sounds, sets nothing).
- **Playing:** pads only play; with REC they record.

### TRACK (SHIFT + PLAY)
16 pads = 16 tracks; a tap selects the track and jumps back to PLAY (SHIFT turns off). Lit pads = track is playing.

### CHORD
- **Rows 1–2:** the 7 chords of the key (name on the pad), on the right **ARP** (tap: ARP OFF → ARP ↑ → ARP ↓ → ARP ↑↓).
- **Row 3:** 4 popular chords outside the key (label BORROWED). MINOR and PENTA: V major, IV major, ♭II, I major
  (in A minor E, D, A#, A); MAJOR: iv, ♭VII, ♭VI, II (in C major Fm, A#, G#, D); DORIAN: like MINOR, but ♭VI instead of IV.
  Written with sharps like the root notes: A# = B♭, G# = A♭.
- **Row 4: ADVANCE** ¼ BAR · ½ BAR · 1 BAR · 2 BARS — how far the cursor jumps after a chord.
- **Suggestions:** after the chord before the cursor, the chords that usually follow light up: bright with label TRY =
  common, with a frame = also fits. At the start of a track the root chord lights up.
- **Stopped,** a chord writes real notes to the cursor step. It sounds **until the next chord** (or until the
  next note). The last chord, with none after it, is as long as the ADVANCE (1 BAR as shipped) and at least to the end
  of its bar. If you set a chord in the middle of another one, the earlier one ends there; a chord
  before it that ends earlier extends to the new one. If the cursor is past the end of the track, the track gets longer by the ADVANCE
  (at most 8 bars). Example for four chords in one bar: ADVANCE ¼ BAR, cursor on step 1, tap F,
  tap G, cursor on step 6, tap Dm, cursor on step 9, tap C → F 4 steps, G 1, Dm 3, C 8.
- **Playing,** a chord only plays; with REC it is recorded (as long as it was held).
- **MODE:** TYPE (TRIAD = three notes · 7TH = with the seventh · 9TH = plus the ninth) · INVERSION · RANGE (LOW · MID · HIGH)
  · ARP RATE (1/8 · 1/16 · 1/32) — apply to the chord under the cursor and the following ones. The ARP pad and
  ARP RATE show the value of the chord under the cursor.
- Monophonic track: only the root note. A bass sound (category BASS) plays one octave lower in CHORD, at every RANGE.
  Drum and vocal track: "—". ARP plays the notes of the step one after another.

### KEY (SHIFT + CHORD)
The pads show 12 root notes + 4 scales (MINOR · MAJOR · DORIAN · PENTA). Applies to PLAY pads, CHORD, coach light and
TUNE/HARMONY. The PAGE slider moves to MODE, where the knobs set TEMPO · SWING · METRONOME · TIME SIG.

### EDIT
- Row 1: COPY PART · PASTE PART · NAME PART · DELETE PART (asks first; the last part stays)
- Row 2: COPY TRACK · PASTE TRACK · CLEAR TRACK · PASTE + SOUND
- Row 3: COPY BAR · PASTE BAR · CLEAR BAR · DOUBLE BAR
- Row 4: NUDGE ← · NUDGE → · NEW PART · CHAIN on/off
- **COPY PART** stores the whole current part (notes, lengths, mutes, takes, sounds, knobs, effects,
  mix). **PASTE PART** overwrites the current part with it; the copy is independent afterwards, the name stays. To
  make part 3 like part 1: select part 1, COPY PART, select part 3, PASTE PART. Pasted into another project, the part
  arrives without takes: recordings belong to the project they were made in.
- **NEW PART** creates an empty part after the current one, with its sounds and settings, and selects it.
- **NAME PART** opens name entry (wheel = letter, ◀ ▶ = position, DONE). Empty = back to "PART n".
- **PASTE TRACK** takes over notes, length, track tempo, track effects, level, pan and echo of the copied track;
  sound, SHAPE and sound knobs of the target track stay. **PASTE + SOUND** pastes the same plus the instrument,
  SHAPE (including sample start, length etc.) and sound knobs — a complete copy of the track.
- Acts on the selected track in the selected part, or on the bar under the cursor. With 16 parts: "ALL 16 USED".
- Undo: SHIFT + SET.

### PART (SHIFT + EDIT)
Pads = parts (bright = exists, orange = playing, dark = empty); a named part shows its name in large type. Tap
when stopped = immediately, when playing = at the end of the bar.
Because SHIFT is on, SET means UNDO here; to jump in the SONG view, turn SHIFT off first.

### MUTE / SOLO (SHIFT + MUTE)
MUTE: a pad mutes the track in the current part. SOLO: hear only these tracks, applies in the whole song.

### KIT
- Playing the kit: PLAY on a drum track shows the kit pads — rows 1–2 = kit tracks 1–8, rows 3–4 = drum sounds on
  tracks 9–16 (dark = melodic or empty). Play live; record with REC.
- Rows 1–2: select slot = track 1–8.
- Rows 3–4: PICK SAMPLE · PREVIEW · SAVE KIT · LOAD KIT · COPY SLOT · PASTE SLOT · CLEAR SLOT.
- PICK SAMPLE shows all kit pieces by folder and genre, like SOUND › DRUMS (only the last chosen genre open, chapter 10).
- User kits apply across the whole device; in the kit list SET loads, RENAME and DELETE (with confirmation) are pads.
- SAVE KIT includes all SHAPE values of the 8 drum tracks. Shaping a slot: SHIFT + SOUND (SHAPE).

### FX = TRACK FX (effects of the selected track)
Pads show only effects that suit the sound (list in chapter 12). Tap = add/remove, **at most 3 per track**.
MODE: knobs 1–3 = amount of effect 1–3; on tracks 1–8 knob 4 = **GLUE** (glues the drums together, acts on all
kit tracks). The chain is shown in the display. Vocal effects: see chapter 15.

### PUNCH-IN (SHIFT + FX)
16 performance effects on the whole mix: **hold = on while your finger stays down; double-tap = latch**,
double-tap again = release. List in chapter 12.

### SOUND (load a sound)
Top 8 categories, bottom up to 7 folders + **PREVIEW** (bottom right). List in the display, the wheel marks (the marked
sound plays briefly as soon as the wheel stops), SET loads it onto the track. More than 7 folders: the seventh pad
pages on with each tap. List of sounds in chapter 10.

### SHAPE (SHIFT + SOUND)
Shape the track's sound — chapter 11.

### MIX
Pads = 16 tracks (tap selects). MODE: LEVEL · PAN · REVERB · ECHO of the selected track. Display: 16 bars with real
level; a line shows where LEVEL is set; the peak holds briefly.

### MASTER (SHIFT + MIX)
Bus effects (chapter 12), tap = on/off, **at most 4 at once**, knobs 1–4 = amount. Row 4: **REVERB** and
**ECHO** — tapping shows their knobs (tap again = back to the amounts). Display top: bus level L/R,
"LIMIT −x DB" when the protection limiter kicks in, "TOO LOUD" from 6 dB. MASTER applies in the WAV export, not in the stems.

---

## 8. Setting and editing steps

- TRACK view, stopped: the wheel or ◀ ▶ moves the cursor, **SET sets/deletes the step** (melodic track: sets the note
  A2, drum track: the hit; the set note sounds once). The right note is better entered with a pad: in PLAY
  tapping a pad writes that note at the cursor. Tapping a cell in the display also works.
- A step can hold up to 8 notes (chord). NOTE values apply to the whole step.
- **Mini notes:** NOTE › LENGTH below 1 STP → 1/2, 1/4, 1/8 STP. Can be combined with MICRO, RATCHET (the mini length then applies to
  each hit) and GLIDE (a glide note directly after a mini note does not glide, the mini note is already over).
- **Glide/slide:** NOTE › GLIDE (0–10) glides in from the previous note; shown as a slant in the grid. Live on a
  **monophonic** track: hold one pad and tap a second → the note glides over briefly (about 60 ms); with REC
  the note is stored with GLIDE 5. Monophonic/polyphonic: SHAPE › VOICE › MONO/POLY (bass/lead monophonic by default).
  For a clear 808 slide: track MONO, NOTE › GLIDE high.
- **Ratchet:** splits a step into 1–4 fast hits. **Micro:** shifts by ±50 % of a step. **Condition:** ALWAYS,
  EVERY 2ND, EVERY 4TH (counted from the start of the part). **Chance:** probability (the same on every playback and in the export).
- **Locks:** see LOCK in chapter 6.
- **Copying/nudging:** EDIT (chapter 7).

---

## 9. Recording (REC)

- **Tap REC** = recording on/off (LED, switches on press). While playing, pads write at the playback position;
  stopped, they write to the cursor; playing without REC, they only play.
- **Switch REC on while stopped** → the knobs immediately show the **REC page**: QUANTIZE (how strongly imprecise hits are pulled
  onto the step, 100 % by default) · MODE (REPLACE by default / OVERDUB) · COUNT-IN (1 bar by default; OFF, 1, 2 bars) ·
  REC LENGTH (PART by default: until the part ends, then REC turns itself off and the beat keeps playing; 1, 2, 4, 8
  bars; LOOP: keeps going round until you stop or tap REC). START/STOP, the PAGE slider, REC off or a change of
  function/view return to the previous page.
- **One press starts:** REC on while stopped, START/STOP → count-in → recording begins at the cursor (SHIFT + START/STOP:
  at the top of the part). The **metronome** only clicks while recording and during the count-in
  (volume: PROJECT › METRONOME, sound: SETUP › CLICK SOUND).
- **REPLACE** only replaces what you touch: from your first hit in a pass of the track, its old notes disappear as the
  beat runs over them, until the pass ends or you stop. Before your first hit, and in a later pass until you play again,
  nothing is removed; a hit played just before the loop wraps belongs to step 1 of the next pass and removes nothing
  there. **OVERDUB** adds notes and removes nothing.
- **Knob moves:** with REC and the beat running, turn a knob on TONE, TRACK, MIX, TRACK FX, SHAPE or MASTER. The knob
  stays where you put it and writes its value onto every step the beat passes, until the recording ends or the track
  starts over. Other knobs stay untouched. Without REC the knob shows the recorded move while the beat plays; turn it
  there and the display offers "SET CLEARS IT": SET removes that knob's move from the track in this part. The three
  knobs of a pedal on the track and SPEED, TONE and DRY of the voice effects record the same way (their page is then
  called "LOCK 5 · OCTAVE FUZZ").
- **Knob moves in MASTER and on GLUE:** the bus amounts, REVERB (SIZE, DAMPING, PRE-DELAY, LEVEL), ECHO (FEEDBACK,
  FILTER), GLUE, the knobs of a pedal in MASTER and the knobs and MIX of a pedal on all drums together record the same
  way. Their moves belong to the part, not to a track: every part has its own, COPY
  PART takes them along. A value stays until the next one comes, also across the end of the part; when stopped the
  knobs show and set the basic value. ECHO TIME and PING-PONG are choices and do not record.
- Length of a played-in note = how long the pad was held, at least 1 step. Pads pressed together = chord.
- **CAPTURE (SHIFT + REC):** brings into the track, after the fact, what you played without REC during the last REC LENGTH bars. On SHAPE and MASTER (themselves already SHIFT + SOUND and SHIFT + MIX), REC always switches recording.
- Undoing a recording: SHIFT + SET.

---

## 10. Sounds (SOUND)

**Categories (top pads):** DRUMS · BASS · KEYS · SYNTH · PADS · LEADS · FX · SAMPLE

| Category | Folders (bottom pads) |
|---|---|
| DRUMS | KICK · SNARE · CLAP · HI-HAT · CYMBAL · TOM · PERC (+ USER); in the list grouped by genre (only the last chosen one open): ANALOG 808/909 (Analog 808, Analog 909) · HIP-HOP/TRAP · LO-FI (with the kits Boom-Bap and Lo-Fi Dust) · HOUSE/TECHNO (with Amapiano) · ELECTRO · HARD (with Hardstyle and Hardtekk) · ACOUSTIC |
| BASS | SYNTH BASS · 808 (13 long 808s, root note measured, play notes) · ELECTRIC BASS · UPRIGHT BASS |
| KEYS | GRAND PIANO · E-PIANO (tine and reed e-piano, FM e-piano, stage piano, reed piano) · ORGAN · MALLETS · PLUCKED |
| SYNTH | PLUCK · STAB · CLAVI |
| PADS | SYNTH PAD · CHOIR · STRINGS · SOLO STRINGS |
| LEADS | SYNTH LEAD · SAX · FLUTE · WOODWIND · BRASS |
| FX | RISER · IMPACT · SWEEP · SIREN · LASER · GLITCH · VINYL · SCRATCH (scratches, rewinds, record stop) |
| SAMPLE | your samples and the actions (chapter 14) |

- **Drum genres collapsed:** in DRUMS only the genre you last chose a drum sound from is expanded
  ("−" before the name); the others each appear as one row with "+" (SET OPENS). SET on a
  "+" row expands it and collapses the other, SET on the open one collapses everything. A new project starts with
  ANALOG 808/909 (the starting kit); the open genre is saved with the project.
- **Preview:** when the wheel stops on an entry, it plays briefly (also in KIT › PICK SAMPLE). The PREVIEW pad plays the marked entry. Genre rows do not sound.
- **User sounds:** SHAPE › SAVE stores a shaped sound in its category in the subfolder USER (message e.g. "BASS · USER").
- Changing the sound changes the track name and track type immediately; notes stay.

---

## 11. SHAPE (SHIFT + SOUND)

Shapes the sound of the selected track, drums as well as melodic. Pads rows 1–3 = sections (a tap puts their 4 values on MODE,
the display shows an image), plus **INIT** (asks first) and **SAVE** (name via the wheel). **Row 4 auditions:**
melodic = root, third, fifth, octave of the key; drum = 4 velocities.

| Section | Knobs |
|---|---|
| SAMPLE | START · LENGTH · TUNE (±24 semitones, whole track) · REVERSE |
| ENVELOPE | ATTACK · DECAY · SUSTAIN · RELEASE |
| FILTER | TYPE · CUTOFF · RESONANCE · ENV AMT |
| LFO | TARGET (pitch/filter/level) · RATE · DEPTH · WAVE |
| DIRT | DRIVE (rounded clipping) · BITCRUSH (stair steps) |
| VOICE | MONO/POLY (melodic only) · GLIDE (monophonic only) · UNISON · CHOKE (drums only: hits of the same group cut each other off, e.g. hi-hat closed/open) |
| GRANULAR | POSITION · SIZE (grain 10–250 ms) · DENSITY (0 = off) · SPREAD |
| PITCH (envelope) | START (±24 semitones at the attack) · TIME · CURVE — for kicks, 808 glides, toms, zaps |
| LOOP | MODE (AUTO = like the instrument · ON · OFF) · START · LENGTH · X-FADE |
| RANDOM | PITCH · LEVEL · START · FILTER — deviation per hit, the same on every playback and in the export |

- REVERSE trims the inaudible tail so the sound starts immediately when reversed.
- Hi-hats tuned up sound rough/metallic from about TUNE +10 (known, kept as character).
- A vocal track has no SHAPE ("VOCALS · NO SHAPE").

---

## 12. Effects

### TRACK FX (FX) — appear only for suitable sounds, at most 3 per track, amount via MODE
| For | Effects |
|---|---|
| Kick | FATTER KICK · PUNCHIER KICK · TAPE |
| Snare/clap | ROOMY SNARE · SNAPPIER SNARE · PHONE · REVERSE REVERB (clap also PERC ECHO) |
| Hi-hat | AIRY HATS · DUSTY HATS · JET |
| Perc | PERC ECHO · DUSTY HATS · JET · WANDER · REVERSE REVERB |
| all drums | TIGHTER & DRIER · GLUE DRUMS · VINYL FEEL · DIRTIER · OFF THE RECORD |
| FX sounds | BIGGER TRANSITION · DIRTIER · OFF THE RECORD |
| Bass | TIGHTER BASS · SOFTER · MORE SPACE · UPFRONT · PUMP · TAPE · VINYL FEEL · DIRTIER · OFF THE RECORD |
| Instruments/keys | SOFTER · MORE SPACE · UPFRONT · PUMP · FLOAT · CHOPPED · WANDER · PHONE · TAPE · VINYL FEEL · DIRTIER · OFF THE RECORD |
| Pads | WIDER · SOFTER · MORE SPACE · UPFRONT · PUMP · FLOAT · JET · CHOPPED · WANDER · PHONE · TAPE · VINYL FEEL · DIRTIER · OFF THE RECORD |
| Vocals | PRESENCE · DE-ESS · PHONE · RADIO · DOUBLE · ECHO THROW · REVERB · TUNE · HARMONY · VOCODER |

Explanations: FLOAT = phaser · JET = flanger · CHOPPED = switches on/off in sixteenths · WANDER = moves left/right
in time · PHONE = thin, like through a phone receiver · REVERSE REVERB = reverb swells up before the hit · TAPE =
tape saturation · **PUMP = sidechain:** the track ducks on every kick hit (without a kick, on every quarter); only the
strength is adjustable. Anything that moves in time follows the tempo.

### PEDALS — effects with their own knobs
On every track except VOCALS the bottom right pad of FX reads **PEDALS ▸**. It switches the pads to the five pedals;
**‹ EFFECTS** leads back. On the drum tracks 1–8 the third row holds the same five pedals for **all drums together**
(FUZZ DRUMS, RING DRUMS, FILTER DRUMS, DRIVE DRUMS, SWELL DRUMS); they use no effect slot. MASTER has the same pad and
the same five pedals for the whole mix.

The first tap switches a pedal on and shows its knobs, a tap while the knobs are showing switches it off. A pedal on a
track uses one of the three effect slots, in MASTER one of the four. Each track, the drums together and MASTER have
their own settings. MIX is the share against the clean signal; the level is matched automatically.

| Pedal | What it does | Knobs |
|---|---|---|
| OCTAVE FUZZ | octave fuzz in the manner of the classic Japanese fuzz pedals: an octave above the note, a hard wall of sound, the note breaks off as it dies away | GAIN · TONE (left: mids forward, right: mids scooped) · OCTAVE · MIX |
| RING MOD | ring modulator: multiplies the sound with a tone — bell-like, metallic | FREQ (30 Hz–4 kHz) · RATE and DEPTH of a slow sweep of that tone · MIX |
| ENV FILTER | envelope filter: the louder the hit, the further a resonant filter opens — every hit "quacks" | SENS · CUTOFF (80 Hz–2 kHz) · RESO · MIX |
| HARD DRIVE | hard-clipping distortion with a single filter as tone control; follows the level of the playing instead of forming a wall | DRIVE · FILTER (dark–bright) · MIX |
| SWELL | cuts the attack and fades each note in: hits sound as if played backwards | ATTACK (20 ms–2 s) · SENS (how loud a hit must be to count) · MIX |

Tips: single notes and fifths sound huge through OCTAVE FUZZ, dense chords turn to mush. On drums try MIX 30–50 %.
SWELL needs separate hits or clearly louder new notes.

### PUNCH-IN (SHIFT + FX) — whole mix, hold = on, double-tap = latch
STUTTER 1/8 · STUTTER 1/16 · TAPE STOP · REVERSE · LOW FILTER · HIGH FILTER · LO-FI · VINYL · REVERB THROW ·
ECHO THROW · GRANULAR · PITCH ↓ · PITCH ↑ · GATE · DISTORT · PUMP

### MASTER (SHIFT + MIX) — bus, at most 4 at once
GLUE · WARMER · BRIGHTER · VINYL · WIDER (stereo width, bass stays centered) · LOUDER · BASS MONO (below ~120 Hz to
the center) · TAPE · AIR (sheen in the highs) · MAXIMIZER (makes the whole song up to 8 dB louder, peaks stay
clean below −1 dBFS; MODE amount = how much louder; use it as the last effect) · **PEDALS ▸** (bottom right: the five
pedals, see above) — plus **REVERB** (SIZE · DAMPING · PRE-DELAY · LEVEL) and **ECHO**
(TIME 1/16 · 1/8 · 1/8 DOT. · 1/4 · 1/4 DOT., always in tempo · FEEDBACK · FILTER · PING-PONG).
Reverb and echo are the shared rooms; each track sends to them via TONE/MIX › REVERB or MIX › ECHO.
A protection limiter sits at the end.

---

## 13. Volume and levels

- Track level: TRACK › LEVEL or MIX › LEVEL (the same value). Pan: MIX › PAN.
- Master knob top right = monitoring volume, not in the export.
- Seeing levels: MIX (per track), MASTER (bus, LIMIT, TOO LOUD).

---

## 14. Sampling (SAMPLE = SHIFT + KIT)

Top two rows of pads: **RECORD · IMPORT · RESAMPLE · VOCALS** and **TYPE · NAME · DELETE · PREVIEW**. The display lists
your samples; the wheel scrolls, SET loads the marked one onto the selected track. To undo, leave SAMPLE first (here SET
loads and deletes, so SHIFT + SET is not UNDO). Samples also appear in SOUND › SAMPLE (to load one like any other
sound) and in KIT › PICK SAMPLE.

- **RECORD:** the display shows READY, input level and which mic is recording (AIRPODS · IPHONE · WIRED). Recording
  starts by itself as soon as you are louder than the **threshold** (knob 1). End: RECORD again or SET, after 30 s
  by itself; changing function or app discards it. Afterwards silence at start/end is removed, normalized, name via the wheel
  ("REC 01"), the sample is on the track immediately (SHIFT + SET undoes that).
- **Mic:** AirPods in full quality if they support it; otherwise the iPhone mic (AirPods keep playing in full
  quality); a wired headset takes priority. For vocals it is best to record with headphones: if the beat plays through the
  speaker, it gets into the mic and disturbs TUNE and HARMONY. Sound never comes from the earpiece. While recording you do not hear yourself, the
  beat keeps playing but does not go into the recording. Without headphones the mic can pick up the beat from the speaker.
  First recording: iOS asks for the mic; denied → "MIC OFF · SETTINGS".
- **IMPORT:** Files app, WAV · AIFF · MP3 · M4A · FLAC, at most 30 s (longer is cut off). Lands in SAMPLE, not automatically on a track.
- **RESAMPLE:** records one pass of the current part as it sounds (like the export), as a sample in SAMPLE.
- **TYPE:** suggests MELODIC (with recognizable pitch, root note detected) or ONE-SHOT; TYPE switches, knob 1 = ROOT.
  Type and root note apply across the whole device. The track type follows the type.
- **NAME** renames (projects remember the sample by ID, renaming does not change any sound). **DELETE** asks first and
  says how many projects/kits use it. If a sample is missing, the track stays silent and the display shows "SAMPLE MISSING".
- Slicing does not exist (yet).

---

## 15. VOCALS — recording your voice over the beat

- **Creating:** select a track → SAMPLE (SHIFT + KIT) › **VOCALS**. The track becomes a vocal track and is immediately 8 bars long (only
  in the current part). Another sound via SOUND makes it normal again; takes stay saved.
- **Recording:** REC on (the REC page appears), START/STOP → count-in (at least 1 bar) → the beat plays, you rap/sing →
  after **one pass** of the track REC turns off by itself, the beat keeps playing. If everything is already running, the
  recording starts at the next start of the track. Display: "TAKE n · WAITING FOR START", then "TAKE n · RECORDING 12.3 S", on the right the mic or "NO HEADPHONES".
- The new take can be heard right afterwards (in the first pass it comes in a moment after the start of the track).
- **Takes:** at most 8 per part. In PLAY: pads 1–8 = takes (bright = present, orange = playing, dark = empty), tap = from
  now on this take (at the same position). **DELETE TAKE** (row 3) → "PRESS SET AGAIN · DELETE TAKE?" → SET deletes
  permanently. All 8 used → "8 TAKES · DELETE FIRST". SHIFT + SET directly after a recording removes the new take.
- **Knob moves on a VOCALS track:** DJ FILTER, REVERB, LEVEL, PAN, ECHO, the effect amounts and SPEED, TONE and DRY of
  TUNE and VOCODER record like on any track. In FX, MIX and MASTER, REC on a VOCALS track switches knob recording
  (as on every track); in PLAY and the other functions it records your voice. REC pressed again switches it off.
- **Length:** a take is as long as the track (at most 8 bars) and loops with it. 16 bars = two parts in
  the CHAIN (part 1 and part 2 each with its own take). Anything past the end of the part is cut off.
- **Stopping early:** STOP, REC or a change of function or part ends the recording and keeps what you have sung so far
  ("TAKE n · SAVING"). The take sits exactly where you sang it; the rest of the track stays silent. Stopped during the
  count-in, nothing is recorded. Loading another project or leaving the app discards the recording. Not happy with
  it? SHIFT + SET or DELETE TAKE.
- **Moving a take:** on the TIMING page, **OFFSET** moves the playing take earlier or later in sixteenths (up to the
  length of the track), **FINE** in milliseconds (±100). Each take keeps its own offset; the waveform moves along.
  Whatever is pushed past the end of the track is cut off. Use it when you came in too early or too late.
- **Latency:** the app compensates for the delay of mic and headphones. Fine adjustment: SETUP › LATENCY AIRPODS / IPHONE
  / WIRED in 5 ms steps (−150 … +150; positive = the take moves earlier). Test: clap along to the metronome, the peaks of the
  waveform should land on steps 1, 5, 9, 13.
- **Tempo** changed after recording: the take is not stretched and runs against the beat.
- **Takes are never pushed out by other notes** (16 voices of their own for takes).
- **Vocal effects in TRACK FX** (alongside PRESENCE, DE-ESS, PHONE, RADIO, DOUBLE, ECHO THROW, REVERB):
  - **TUNE (pitch correction):** pulls everything that has a pitch onto the notes of the KEY — including short notes, transitions
    and rapped parts; sibilants, breaths and noise stay as they are. SPEED (left = soft and natural, fully right = every note
    jumps hard, the autotune effect; 90 % by default) · AMOUNT.
  - **HARMONY:** a second voice, sung by two "singers" left and right of your voice, slightly offset and
    slightly detuned; your voice stays in the center and on the beat. It always sits cleanly in the key, even when
    you sing slightly off, and keeps your vibrato; with TUNE it follows the corrected voice. INTERVAL
    (3RD · 5TH · 3 + 5 · OCT. ↓) · AMOUNT · **SOURCE** (where the notes come from: KEY = notes of the key; a melodic track = notes of the
    chord it is currently playing: 3RD = the next chord note at least a minor third above you, 5TH = the one
    after that; if the track plays nothing, the key applies; the track provides notes even when muted). Context line e.g.
    "3RD · CHORD 10".
  - **VOCODER:** your voice sings the notes of a melodic track as a synth. SOURCE (which track the notes come from; it provides notes even when muted) · TONE · DRY (how much of the original voice is added) · AMOUNT. If the track plays nothing, it is silent.
  - **Operation "select first, then switch":** tap while off = on + its knobs appear; tap while on,
    knobs not visible = knobs appear; tap while on, knobs visible = off. A change of track, function,
    view or PAGE closes the knobs, the effect stays on.
  - The effects do not shift syllables in time; the export sounds like playback; takes stay unchanged.
  - When the track becomes normal again, TUNE, HARMONY and VOCODER are dropped.

---

## 16. Project (VIEW › PROJECT)

- **NAME:** rename. **Name entry everywhere:** wheel = character, ◀ ▶ = position, SET = confirm character and move on,
  the top row of pads: SPACE · DELETE (red) · CANCEL (leaves without changing anything) · **DONE** (green, finishes); below, a
  character strip (space, A–Z, 0–9, -).
- **Back out of a list:** every list opened with SET from another list (LOAD, DELETE, INFO, SOFTWARE LICENSES, USER
  KITS, PICK SAMPLE) has a fixed first row "‹ BACK". Turn the wheel or press ◀ past the first entry, then SET.
- **ARTIST:** written, together with the project name as title, into every exported WAV file (stems: "Name · 01 KICK"). Per
  project, NEW PROJECT takes it over; empty = no artist in the file.
- **SAVE:** same name → confirmation "PRESS SET AGAIN · REPLACE NAME?". **AUTOSAVE** (SETUP, on by default).
- **SAVE AS:** copy under a new name (vocal takes come along, random sounds the same); afterwards you work in the
  copy, the original stays as it was a moment ago. Its own name is not allowed; another existing one only after
  "PRESS DONE AGAIN · REPLACE …?".
- **LOAD:** list, wheel + SET. NEW/LOAD reset the octave to 0.
- **DELETE:** the same project list as LOAD; SET asks "PRESS SET AGAIN · DELETE NAME?", the second SET deletes (with its
  takes; user samples and kits stay). The loaded project is protected ("LOAD ANOTHER FIRST"). No undo.
- **NEW PROJECT:** asks for name and tempo; factory state (starting sounds, effects off, knobs at their defaults).
- **EXPORT WAV** (bus with MASTER) / **EXPORT STEMS** (each track separately, without MASTER): always plays all parts once
  in order, regardless of CHAIN. "RENDERING …", then: SAVE TO FILES · SHARE · DONE (wheel + SET). The file
  is in the Files app under "On My iPhone" (or "On My iPad") in the app's folder. UI sounds are never in the export.
- **TAP TEMPO:** mark it and tap SET in time; the interval between two taps (0.2–1.5 s) sets the tempo.
- **KEY:** SET shows the key pads (chapter 7, KEY).
- MODE: TEMPO · SWING · METRONOME · TIME SIG.

---

## 17. SETUP (VIEW › SETUP)

The wheel selects, values via knob/SET:
COUNT-IN (OFF, 1 BAR, 2 BARS) · CLICK SOUND (CLICK, WOOD, BEEP) · BRIGHTNESS (1–5) · KEY LIGHT (OFF, NORMAL, BRIGHT) ·
AUDIO BUFFER (64, 128, 256, 512 — also shows the actual value) · AUTOSAVE (OFF, ON) · UI SOUNDS (LOW,
MID, HIGH, OFF; the master knob does not change them) · FACTORY RESET · **HELP** (topics per function, starts at the topic of the
function currently in use; the wheel selects, SET goes back) · INFO (credits; the last line SOFTWARE LICENSES lists the
libraries inside the app with their license, SET shows the full license text, the wheel scrolls, SET goes back) · LATENCY AIRPODS · LATENCY IPHONE · LATENCY WIRED ·
**SKIN** (SILVER, BUTTER, SAGE — the colour of the device; LEDs, pad colours and the signal colour in the display change
with it. It belongs to the device, not to the project, and stays after a restart; FACTORY RESET sets SILVER. Sound and
exports stay the same). · BACKGROUND PLAY (OFF, ON — the beat keeps playing when the iPhone is
locked or you switch apps; a running recording always continues) · **RATE TAKTKERN** (SET opens the rating page in the
App Store) · **TOUR** (the guided tour: SET asks once, SET again starts it from the beginning in a new empty project; your open
project is saved before) ·
**MANUAL** (SET opens this manual as a PDF, also without internet: scroll, zoom and search in it, **Done** goes back to
the device. The share button keeps a copy in the Files app or sends it by AirDrop, mail or to an AI app such as ChatGPT
or Claude, which can then answer questions about the app).

**Rating prompt:** now and then iOS may ask "Enjoying TAKTKERN?". The app only allows this after an export, once the
export list is closed, or when you save a project after at least five days of use; never in the first two days, never
on opening, never during a recording, an open question or name entry, and at most once per app version. A tap within
two seconds cancels it.

---

## 18. Quick reference: combinations and gestures

| What | How |
|---|---|
| Second function of a key | SHIFT, then the key (SHIFT stays on until the next SHIFT) |
| Undo | SHIFT + SET |
| Capture (grab what you played afterwards) | SHIFT + REC |
| REC settings | REC on while stopped → REC page |
| Chord in a step | stopped, in PLAY: hold a pad + more pads |
| Several chords in one bar | CHORD, ADVANCE ¼ or ½ BAR, tap chords (each sounds until the next) |
| Choose the key | SHIFT + CHORD |
| Change the tempo | PAGE slider to MODE in PLAY, KEY or any function without its own MODE knobs; or VIEW PROJECT |
| Expand a drum genre | in the drum list on the "+" row, SET |
| Lengthen a note | stopped, in PLAY: hold a pad + wheel, or NOTE › LENGTH |
| Glide live | monophonic track: hold a pad + a second pad |
| Punch-in | hold = on; double-tap = latch/release |
| Vocal effect knobs | tap the effect pad (select first, then switch) |
| Hold the motor fader | finger on the PAGE slider |
| Play from the top of the part | SHIFT + START/STOP while stopped (START/STOP alone plays from the cursor) |
| Clear a recorded knob move | without REC, turn the knob while the beat plays, then SET |
| Page through SOUND folders | tap the seventh folder pad repeatedly |
| Confirm / cancel a confirmation | SET / any other press |
| Select a track | SHIFT + PLAY (TRACK), tap a pad; or ALL + wheel + SET |

---

## 19. Limits and known quirks

- 16 tracks, 16 parts, at most 8 bars per track, 8 notes per step, 3 effects per track, 4 master effects.
- 64 voices for notes (+16 for takes). If very many chords play at once, the oldest notes drop out.
- Samples at most 30 s. No slicing. No monitoring while recording, no stretching of takes on tempo changes.
- No song timeline, no piano roll; the song is built from parts and CHAIN.
- Live glide is short (about 60 ms); audible gliding via NOTE › GLIDE.
- TUNE with fast-gliding vocals: the steps sit slightly (15–20 cents) too high there; held notes are accurate.

---

## 20. Short glossary

- **Step:** a sixteenth (in 6/8 an eighth-note grid with 12 steps per bar). **STP** = step.
- **Part:** a section of the song (like a pattern) with its own sounds, effects and mix. **CHAIN:** play parts in order.
- **Lock:** a value for just one step. **Ratchet:** fast repetition within the step. **Micro:** fine shift within the step.
- **Monophonic/MONO:** always plays only one note (bass, lead). **Choke:** one hit cuts off the other.
- **Take:** a vocal recording on a vocal track. **Resample:** record your own beat as a sample.
- **Capture:** record after the fact what you just played without REC.
- **Coach light:** lit pads in PLAY that show suitable notes.
- **ADVANCE:** how far the cursor jumps after a chord is set.
- **Borrowed chord:** a chord from outside the key (e.g. E major in A minor) that is common in pop and hip-hop.

---

## 21. How do I …?

Common tasks with the way there. Each answer names the chapter with the details.

### Getting started
- **… learn the device step by step?** VIEW › SETUP › TOUR, SET, SET: the guided tour starts from the beginning in a
  new empty project (chapter 0).
- **… start a new song?** VIEW › PROJECT › NEW PROJECT, SET, enter a name and a tempo (chapter 16).
- **… hear the demo beat?** VIEW › PROJECT › LOAD, choose BEAT 01, SET, then START/STOP (chapter 16).
- **… start and stop playback?** START/STOP (▶, top left). SHIFT + START/STOP while stopped plays from the top of the
  part (chapter 2).
- **… change the tempo?** VIEW › PROJECT, PAGE slider to MODE, knob 1 TEMPO; or TAP TEMPO in PROJECT (chapter 16).
- **… choose the key of the song?** SHIFT + CHORD (KEY): tap a root note and a scale (chapter 7, KEY).
- **… find help for the function I am using?** VIEW › SETUP › HELP, SET: it starts at the topic of that function
  (chapter 17).

### Beats and steps
- **… place a drum hit on a step?** VIEW › TRACK, select the drum track (SHIFT + PLAY, tap its pad), turn the wheel to
  the step, SET. SET again removes it (chapter 8).
- **… select a track?** SHIFT + PLAY (TRACK), tap one of the 16 pads; or VIEW › ALL, the wheel, SET (chapter 7, TRACK).
- **… enter a melody note by note?** Stopped, in PLAY: put the cursor on the step and tap a pad; the cursor moves on
  (chapter 7, PLAY).
- **… make a note longer?** Stopped, in PLAY: hold the pad and turn the wheel; or PAGE › NOTE, knob 1 LENGTH
  (chapter 6).
- **… make a track longer than one bar?** PAGE › TRACK, knob 1 LENGTH, up to 8 bars (chapter 6).
- **… change just one step (filter, pitch, reverb)?** Cursor on the step, PAGE › LOCK, turn the knob; the step gets an
  orange dot (chapter 6).
- **… add a drum roll inside one step?** Cursor on the step, PAGE › TIMING, knob 1 RATCHET (chapter 6).
- **… let a step play only sometimes?** PAGE › TIMING, knob 3 CONDITION or knob 4 CHANCE (chapter 6).
- **… add swing?** PAGE › TONE, knob 3 SWING for the track; VIEW › PROJECT › MODE, SWING for all tracks (chapter 6).
- **… copy a bar, a track or a part?** EDIT: COPY BAR / COPY TRACK / COPY PART, then PASTE at the new place
  (chapter 7, EDIT).
- **… undo a mistake?** SHIFT + SET (UNDO), up to 50 steps (chapter 3).

### Chords and melody
- **… put chords into a track?** Select a melodic track, press CHORD, stopped: tap a chord on rows 1–2; it sounds
  until the next chord. Row 4 ADVANCE sets how far the cursor jumps (chapter 7, CHORD).
- **… find chords that fit?** In CHORD the chords that usually follow light up, the brightest with TRY
  (chapter 7, CHORD).
- **… play an arpeggio?** CHORD, tap ARP on the right until ARP ↑, ARP ↓ or ARP ↑↓ shows; speed with MODE › ARP RATE
  (chapter 7, CHORD).
- **… play notes that fit the song?** In PLAY on a melodic track the pads already hold the notes of the key; ROOT,
  PLAYING and TRY light up as a guide (chapter 7, PLAY).
- **… let a bass slide between notes?** SHAPE › VOICE: MONO, then NOTE › GLIDE high on the second note (chapter 8).

### Recording
- **… record what I play live?** Tap REC, then START/STOP; after the count-in play the pads in time (chapter 9).
- **… keep what I just played without REC?** SHIFT + REC (CAPTURE) (chapter 9).
- **… record without removing the old notes?** REC on while stopped, the REC page appears: knob 2 MODE to OVERDUB
  (chapter 9).
- **… turn off the count-in?** REC page, knob 3 COUNT-IN, or VIEW › SETUP › COUNT-IN (chapter 9, 17).
- **… record a filter sweep or other knob move?** REC on, beat running, turn the knob on TONE, TRACK, MIX, TRACK FX,
  SHAPE or MASTER (chapter 9).
- **… remove a recorded knob move?** Without REC, while the beat plays, turn that knob, then SET (chapter 9).

### Sounds
- **… change the sound of a track?** SOUND, a category on the top pads, a folder below, the wheel to the sound
  (it plays briefly), SET (chapter 10).
- **… build my own drum kit?** KIT: select a slot on rows 1–2, PICK SAMPLE, then SAVE KIT (chapter 7, KIT).
- **… shape a sound (envelope, filter, LFO)?** SHIFT + SOUND (SHAPE), tap a section, turn the four knobs; SAVE keeps
  it as a user sound (chapter 11).
- **… record my own sample?** SHIFT + KIT (SAMPLE) › RECORD; it starts as soon as you are louder than the threshold
  (chapter 14).
- **… import an audio file?** SAMPLE › IMPORT, choose a WAV, AIFF, MP3, M4A or FLAC of up to 30 s (chapter 14).
- **… turn my beat into a sample?** SAMPLE › RESAMPLE (chapter 14).

### Vocals
- **… record my voice over the beat?** Select a track, SAMPLE › VOCALS, then REC and START/STOP; the take records for
  one pass of the track. Use headphones (chapter 15).
- **… choose between takes?** In PLAY on the vocal track, pads 1–8 are the takes (chapter 15).
- **… add autotune?** FX on the vocal track, tap TUNE; SPEED fully right gives the hard autotune effect (chapter 15).
- **… fix a take that came in too early or too late?** PAGE › TIMING, OFFSET and FINE (chapter 15).
- **… fix the delay of my headphones?** VIEW › SETUP › LATENCY AIRPODS, IPHONE or WIRED (chapter 15).

### Effects and mix
- **… add an effect to a track?** FX, tap one of the effects shown; at most 3 per track, amount on MODE (chapter 12).
- **… use a distortion or fuzz pedal?** FX › PEDALS ▸, tap a pedal; tap again while its knobs show to switch it off
  (chapter 12).
- **… add a quick live effect like stutter or tape stop?** SHIFT + FX (PUNCH-IN): hold a pad, or double-tap to latch
  (chapter 12).
- **… make the whole song louder or warmer?** SHIFT + MIX (MASTER), tap up to 4 bus effects, such as GLUE, WARMER or
  MAXIMIZER (chapter 12).
- **… set the volume or panning of a track?** MIX, tap the track pad, knobs LEVEL and PAN (chapter 7, MIX).
- **… mute or solo a track?** MUTE, tap the track pad; SHIFT + MUTE for SOLO (chapter 7).

### Song
- **… make a second section (verse, chorus)?** EDIT › NEW PART, or COPY PART and PASTE PART into an empty part
  (chapter 7, EDIT).
- **… switch between parts?** SHIFT + EDIT (PART), tap a part; while playing it changes at the end of the bar
  (chapter 7, PART).
- **… play all parts in order?** EDIT › CHAIN on, then START/STOP (chapter 4).
- **… name a part?** EDIT › NAME PART (chapter 7, EDIT).

### Saving and sharing
- **… save my project?** AUTOSAVE is on by default; VIEW › PROJECT › SAVE or SAVE AS (chapter 16).
- **… open another project?** VIEW › PROJECT › LOAD (chapter 16).
- **… export my song as a WAV file?** VIEW › PROJECT › EXPORT WAV, SET, then SAVE TO FILES or SHARE (chapter 16).
- **… export every track as a separate file?** VIEW › PROJECT › EXPORT STEMS (chapter 16).
- **… put my name into the exported file?** VIEW › PROJECT › ARTIST (chapter 16).
- **… keep this manual or send it to an AI app?** VIEW › SETUP › MANUAL, SET, then the share button (chapter 17).

### Device settings
- **… change the colour of the device?** VIEW › SETUP › SKIN (chapter 17).
- **… keep the beat playing when the iPhone is locked?** VIEW › SETUP › BACKGROUND PLAY ON (chapter 17).
- **… make the UI sounds quieter or turn them off?** VIEW › SETUP › UI SOUNDS (chapter 17).
- **… reset all settings?** VIEW › SETUP › FACTORY RESET (chapter 17).
