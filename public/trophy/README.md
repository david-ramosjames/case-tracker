# Trophy Room art and music

The Trophy Room serves the WebP images in this folder directly. The seasonal library uses a 3:1 composition with the cup right of center and shadowed bookcases under the heading. The room uses Austin time. Winter starts in December, spring in March, summer in June and autumn in September. The season selector overrides the calendar until you reload the room.

- `winter.webp`, `spring.webp`, `summer.webp` and `autumn.webp` are original illustrated scenes. Only the selected scene loads.
- `collection.webp` is a transparent 4 × 4 sheet of original collectible figures. Each square is 312 × 312 pixels. The index in `src/lib/trophy/showcase.ts` runs left to right from 0 to 15. Keep the bottoms of the bases aligned with the bottom of each square.
- `five-stars.webp` is the five-star review trophy. All review awards and streaks use the same illustration, including the history drawer and replays.
- `bud-light.webp` is the separate transparent Bud Light Spotlight statuette. It appears on the shelf, in reveals, on the weekly winners board and in Admin Awards.
- `ramos-james.webp` is the [firm’s white logo](https://www.ramosjames.com/wp-content/uploads/2025/05/ramosjames-new-logo-white-revised-f.webp).
- The existing SVGs are the previous placeholder artwork.

## Background music

`starlight.mp3` is *Starlight in the Library*, an original 96-second stereo loop for this room. Its 40 bars in 6/8 feature celesta, harp, strings and flute. The short award fanfares live in `src/components/trophy/reveal-music.ts`.

## Preview

The local-only `/trophy-preview` route uses sample profiles. Verify locked and earned versions, a single claim, a group claim, and both room sizes after changing the art.
