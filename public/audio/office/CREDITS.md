# Office sounds: sources and licences

Every file in this folder is cut from a real recording that is either in the **public domain** or released under **CC0 1.0** (https://creativecommons.org/publicdomain/zero/1.0/). No attribution is legally required; it is listed here so the origin of every sound can be checked.

Common processing for all files: decoded to mono 44.1 kHz, trimmed, short fade-in/fade-out at every cut, level normalised (one-shots to −4 dBFS peak, loops/beds to a fixed RMS), encoded as MP3 (48–64 kbps, no metadata). Files marked *sprite* hold several separate takes one after another; `public/js/office-audio.js` lists their start and length.

| File | What it is | Source | Author | Licence | Changes |
|---|---|---|---|---|---|
| `room.mp3` | Daytime room tone (computers, air, very distant people) | [Ambient classroom mono.ogg](https://commons.wikimedia.org/wiki/File:Ambient_classroom_mono.ogg), PDSounds #580 | rcrossley | Public domain | 22.0–39.5 s; high-pass 60 Hz, low-pass 4.5 kHz; made into a seamless 16 s loop (1.2 s crossfade) with 0.25 s of overlap at each end |
| `hvac.mp3` | Night ventilation hum | [Cooker hood.ogg](https://commons.wikimedia.org/wiki/File:Cooker_hood.ogg), PDSounds #151 | ezwa | Public domain | 1.5–13 s; high-pass 40 Hz, low-pass 1.8 kHz; seamless 10 s loop as above |
| `murmur.mp3` | Distant conversation murmur, no intelligible words | [Restaurant ambience.ogg](https://commons.wikimedia.org/wiki/File:Restaurant_ambience.ogg), PDSounds #274 | stephan | Public domain | 20–29 s (a stretch without cutlery hits); band-limited 200–1600 Hz, gentle compression |
| `typing.mp3` (sprite, 11 bursts) | Keyboard typing bursts | [Keyboard Soundpack 1](https://opengameart.org/content/keyboard-soundpack-1-typing-and-single-keystrokes): `human_vel-002/003/005.wav` (Cherry KC 1000) | Unicae Games (unicaegames) | CC0 | Cut at pauses between keystrokes into 1.3–2.6 s bursts; high-pass 120 Hz, low-pass 9 kHz |
| | | [Computer keyboard.ogg](https://commons.wikimedia.org/wiki/File:Computer_keyboard.ogg), PDSounds #555 | russiandoll | Public domain | 1–8 s, cut into bursts as above |
| `keys.mp3` (sprite, 6) | Single key presses (your own typing in a text field) | Keyboard Soundpack 1: `keypress-001/005/009/014/020/027.wav` | Unicae Games | CC0 | High-pass 120 Hz |
| `clicks.mp3` (sprite, 4) | Mouse clicks (interface clicks, people reading) | [Computer mouse single click.ogg](https://commons.wikimedia.org/wiki/File:Computer_mouse_single_click.ogg), [Computer mouse double click.ogg](https://commons.wikimedia.org/wiki/File:Computer_mouse_double_click.ogg) | Darklanlan | CC0 | Single clicks cut out of both files |
| `steps.mp3` (sprite, 10) | Footsteps on a hard floor | [steps in wood floor](https://opengameart.org/content/steps-in-wood-floor) (6 steps) | mikeask | CC0 | Single steps cut from the walking take; high-pass 60 Hz, low-pass 7 kHz |
| | | [Different steps on wood, stone, leaves, gravel and mud](https://opengameart.org/content/different-steps-on-wood-stone-leaves-gravel-and-mud): `wood01.ogg`, `wood03.ogg` | tinyworlds (kdd) | CC0 | Same filters |
| | | [50 RPG sound effects](https://opengameart.org/content/50-rpg-sound-effects): `footstep02.ogg`, `footstep06.ogg` | Kenney (kenney.nl) | CC0 | Same filters |
| `chair.mp3` (sprite, 6) | Office chair creaks and swivel | [Creaky wooden swivel chair.ogg](https://commons.wikimedia.org/wiki/File:Creaky_wooden_swivel_chair.ogg), PDSounds #544 | chocoholic | Public domain | 2.4–4.5 s in two pieces |
| | | [Assorted creaking noises of office chair.ogg](https://commons.wikimedia.org/wiki/File:Assorted_creaking_noises_of_office_chair.ogg), PDSounds #382 | stephan | Public domain | Four ~1 s pieces (7.0, 13.0, 16.4, 21.0 s) |
| `paper.mp3` (sprite, 6) | Paper and page rustle | 50 RPG sound effects: `bookFlip1/2/3.ogg` | Kenney | CC0 | Trimmed |
| | | [Book paper pages assorted.ogg](https://commons.wikimedia.org/wiki/File:Book_paper_pages_assorted.ogg), PDSounds #231 | stephan | Public domain | Three ~0.8 s pieces (4.0, 7.0, 17.5 s) |
| `kitchen.mp3` (sprite, 4) | Dishes being put away (upstairs kitchen) | [Kitchen tidy up.ogg](https://commons.wikimedia.org/wiki/File:Kitchen_tidy_up.ogg), PDSounds #545 | starlite | Public domain | Four pieces (18.0, 21.4, 25.3, 31.4 s); high-pass 80 Hz |
| `printer.mp3` | Printer mechanism working | [Inkjet printer on and off.ogg](https://commons.wikimedia.org/wiki/File:Inkjet_printer_on_and_off.ogg), PDSounds #176 | stephan | Public domain | 25.4–31.4 s; high-pass 50 Hz; 0.3 s fade-in, 0.8 s fade-out |
| `coffee.mp3` | Coffee machine: short grind, then espresso pump | [Coffee grinder.ogg](https://commons.wikimedia.org/wiki/File:Coffee_grinder.ogg), PDSounds #564 | smijen | Public domain | 15.5–17.7 s, faded |
| | | [Espresso machine.ogg](https://commons.wikimedia.org/wiki/File:Espresso_machine.ogg), PDSounds #568 | hugh | Public domain | 1–6 s, 1 s fade-out; joined after the grind with 0.35 s pause |
| `door.mp3` | Entrance door closing softly (hire / leave) | 50 RPG sound effects: `doorClose_4.ogg` | Kenney | CC0 | First 50 ms trimmed, 0.1 s fade-out |
| `notify.mp3` | Gentle notification (reply or task done) | [Kalimba two notes](https://opengameart.org/content/kalimba-two-notes) (`kalimba.wav`) | railkill | CC0 | Fade-out 0.15 s |

The cat sound (`../cat-meow.mp3`) was already part of the project and is unchanged.

There is no real carpet-footstep recording in the sources above. On rugs the same hard-floor steps are played quieter through a 750 Hz low-pass filter.
