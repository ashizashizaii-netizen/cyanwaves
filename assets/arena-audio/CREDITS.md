# Arena Strike sample audio

CC0 samples, hosted locally. Walking/running use three Kenney Impact Sounds concrete footsteps. Jump takeoff and crouch use two Kenney RPG Audio cloth foley samples. Landing is a recorded-impact mix. Rifle and shotgun use recorded shots; the sniper cue is a processed rifle recording. Reload uses recorded mechanical foley. Source credits:
- Kenney, Impact Sounds: https://kenney.nl/assets/impact-sounds
- Kenney, RPG Audio: https://kenney.nl/assets/rpg-audio
- Mirror: https://github.com/Mcamento8/open-game-sfx-index/blob/main/SOURCES.md
- OpenGameArt recording packs and processing credits: https://github.com/Ollie1o1/3d_shooter/blob/main/assets/sfx/CREDITS.md

Jump and crouch remain unavailable in online horizontal combat preview. Existing procedural sounds are fallback while samples load or fail; UI cues stay procedural. Positional audio uses stereo panning and distance gain, not full HRTF.

## Weapon audio refresh (v2)
The original files remain for rollback. Active firing and reload events use these new local recordings; no synthetic gun/reload fallback is played if a recording is unavailable. Distance gain and stereo panning are preserved. These are independent CC0 game audio samples, not extracted PUBG or Free Fire assets. No perceptual listening test has been performed.

- `rifle-v2.ogg`: LeMudCrab, AK47 Shot, CC0 — https://freesound.org/people/LeMudCrab/sounds/163457/ ; OGG mirror https://github.com/Deases/GunLib/blob/main/sounds/ak47_shot.ogg
- `sniper-v2.ogg`: qubodup, Sniper Fire, CC0 — https://freesound.org/people/qubodup/sounds/182790/ ; OGG mirror https://github.com/Deases/GunLib/blob/main/sounds/awp_shot.ogg
- `shotgun-v2.wav`: michorvath, 20 gauge shotgun gunshot (CC0), mixed with SpringySpringo shotgun pump (CC0) — https://freesound.org/people/michorvath/sounds/427595/ and https://opengameart.org/content/gun-reload-sounds ; processed WAV and provenance: https://github.com/transitive-bullshit/ai-safety-doom/blob/main/public/game/audio/README.md
- `reload-rifle-v2.ogg`: serøutōnin--deprivəd, AK-47 Assault Rifle being unloaded and reloaded, CC0 — https://freesound.org/s/674742/ ; mirror https://github.com/Deases/GunLib/blob/main/sounds/ak47_reload.ogg
- `reload-sniper-v2.ogg`: GFL7, awp reload sound.mp3, CC0 — https://freesound.org/s/276956/ ; mirror https://github.com/Deases/GunLib/blob/main/sounds/awp_reload.ogg
- `reload-shotgun-v2.wav`: SpringySpringo, airsoft mechanical pump recording, CC0 — https://opengameart.org/content/gun-reload-sounds ; mirror https://github.com/transitive-bullshit/ai-safety-doom/blob/main/public/game/audio/sources/springyspringo-pump.wav . This is a pump cue, not a full shell-by-shell reload recording.
