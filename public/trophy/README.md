# Trophy Room art and music

The Trophy Room serves the WebP images in this folder directly. The seasonal library uses a 3:1 composition with the cup right of center and shadowed bookcases under the heading. The room uses Austin time. Winter starts in December, spring in March, summer in June and autumn in September. The season selector overrides the calendar until you reload the room.

- `winter.webp`, `spring.webp`, `summer.webp` and `autumn.webp` are original illustrated scenes. Only the selected scene loads.
- `collection.webp` is a transparent 4 × 4 sheet of original collectible figures. Each square is 312 × 312 pixels. The index in `src/lib/trophy/showcase.ts` runs left to right from 0 to 15. Keep the bottoms of the bases aligned with the bottom of each square.
- `five-stars.webp` is the five-star review trophy. All review awards and streaks use the same illustration, including the history drawer and replays.
- `laura.webp` is an original transparent 3D-style portrait of Laura Ramos James for the celebration dialog. Her open palm is centered 83% across and 57% down the square. The real trophy sits on its own layer above that point, so its shelf flight and streak jewels match the award.
- `bud-light.webp` is the separate transparent Bud Light Spotlight statuette. It appears on the shelf, in reveals, on the weekly winners board and in Admin Awards.
- `ramos-james.webp` is the [firm’s white logo](https://www.ramosjames.com/wp-content/uploads/2025/05/ramosjames-new-logo-white-revised-f.webp).
- The existing SVGs are the previous placeholder artwork.

## Seasonal welcome

`entrance.webp` is a pair of gilded doors. The center seam must stay at exactly half the image width so the two panels rotate around their outside hinges. The seasonal banner also supplies the revealed library. Keep the star on the trophy at about 72% across the panorama.

`entrance-winter.mp3`, `entrance-spring.mp3`, `entrance-summer.mp3` and `entrance-autumn.mp3` are four original arrangements of *Through the Golden Doors*. Each is 7.25 seconds. The harp rises into the welcome at 1.56 seconds. The last chord lands at 3.9 seconds as the spark reaches the star. The room downloads only the selected season’s cue when the invitation opens.

## Background music

`starlight.mp3` is *Starlight in the Library*, an original 96-second stereo loop for this room. Its 40 bars in 6/8 feature celesta, harp, strings and flute. The short award fanfares live in `src/components/trophy/reveal-music.ts`.

## Preview

The local-only `/trophy-preview` route uses sample profiles. Verify locked and earned versions, a single claim, a group claim, and both room sizes after changing the art.
