/*
 * Scenario soundtracks played from YouTube (youtubeMusic.ts). Nothing is downloaded; the
 * video is embedded. A scenario has a list of tracks, from one of two sources:
 *  - a mix: one long video cut by its own chapters (mostly Romain Giovanni's "Arkham
 *    Horror Music"); a chapter loops;
 *  - an album: a video per track (data/scenarioAlbums.json: The Arkham Horrors' album for
 *    each scenario, as YouTube Music lists it); a track that ends goes on to the next.
 *
 * Which track plays follows the board (scenarioCue): the story screen plays the first one
 * (the prologue); an enemy in play with a track of its own (a boss theme) wins; else the
 * one named after the active investigator's location; else after the act or agenda in play
 * (both sources name tracks after those cards); else whatever was playing keeps playing. A
 * scenario not listed here uses the local tracks (music.ts).
 */
import albums from '@/arkham/data/scenarioAlbums.json'

type Chapter = readonly [start: number, title: string]
interface Mix {
  /** Who made it, credited on the player. Romain Giovanni unless said. */
  artist?: string
  video: string
  duration: number
  chapters: readonly Chapter[]
}

const NIGHT_OF_THE_ZEALOT_1: Mix = {
  video: 'kNT0XBsgPVw',
  duration: 4894,
  chapters: [[0, 'Prologue'], [355, 'Study'], [1093, 'Hallway'], [1560, 'Attic'], [2190, 'Cellar'], [2865, 'Underground ghouls'], [3525, 'The Parlor'], [3895, 'The Ghoul Priest']],
}
const NIGHT_OF_THE_ZEALOT_2: Mix = {
  video: '--BQCuGeJ2Q',
  duration: 5006,
  chapters: [
    [0, 'Your House'], [213, 'Rivertown'], [455, 'Graveyard (Hunting Nightgaunt)'], [628, "Southside's Church"],
    [1110, "Southside Ma's Boarding House"], [1455, 'Downtown-Arkham Asylum'], [1780, "St. Mary's Hospital"],
    [1930, 'The Masked Avenger'], [2046, 'Return to Rivertown'], [2178, 'The Miskatonic University'],
    [2510, "Northside's Station"], [2930, 'Downtown-First Bank of Arkham'], [3290, 'The Hunting Shadow'],
    [3640, 'False Lead'], [3976, 'The Hidden Cultists'], [4435, 'Time is running short'],
  ],
}
const NIGHT_OF_THE_ZEALOT_3: Mix = {
  video: '1w3Dd7G9xaA',
  duration: 5208,
  chapters: [
    [0, 'Prologue'], [254, 'The Arkham Woods-Quiet Glade'], [704, 'The Arkham Woods-Cliffside'],
    [1060, 'The Arkham Woods-Unhallowed Ground'], [1595, 'The Ritual Begins'], [1914, 'The Arkham Woods-Twisting Paths'],
    [2310, 'The Arkham Woods-Old House'], [2793, 'The Arkham Woods-Tangled Thicket'], [3060, 'The Return of the Cultists'],
    [3337, 'The Ritual Site'], [3774, 'Umôrdhoth'], [4312, 'The Devourer Below'], [4805, 'Save The World'],
  ],
}
const DUNWICH_1A: Mix = {
  video: 'PYlZS42PuHA',
  duration: 3582,
  chapters: [
    [0, 'Prologue'], [100, 'On the way to the University'], [225, "Humanity's Building"], [328, 'Orne Library'],
    [522, 'Miskatonic Quad'], [800, 'Student Union'], [903, 'Science Building'], [1152, "Alchemy Labs-Meet 'Jazz' Mulligan"],
    [1724, 'Dormitories'], [1938, 'Faculty Offices'], [2199, 'The Experiment-Something went terribly Wrong'],
    [2853, 'The Beast Unleashed-Campus Safety'],
  ],
}
const DUNWICH_1B: Mix = {
  video: 'VcacyX9g92s',
  duration: 3997,
  chapters: [
    [0, 'Prologue'], [137, "Way to 'La Bella Luna'"], [374, 'Arriving at the Ristorante'], [568, 'La Bella Luna'],
    [1059, 'Clover Club Bar'], [1470, 'Clover Club Lounge and Cardroom'], [2013, 'Visions of Futures Past'],
    [2118, 'Something in the Drink'], [2365, 'The Thrall'], [2400, 'Art Gallery'], [2555, 'Darkened Hall'],
    [2629, 'VIP Area 1'], [2824, 'VIP Area 2'], [3406, 'Back Alley'],
  ],
}
const DUNWICH_2: Mix = {
  video: 'IX1BoM5elVI',
  duration: 3641,
  chapters: [
    [0, 'Prologue'], [89, 'Museum Entrance'], [319, 'Museum Halls'], [518, 'Museum Halls 2'], [670, 'Administration Office'],
    [746, 'Security Office'], [854, 'Exhibit Hall- Athabaskan Exhibit 1'], [1030, 'Exhibit Hall- Athabaskan Exhibit 2'],
    [1190, 'Exhibit Hall- Medusa Exhibit 1'], [1285, 'Exhibit Hall- Medusa Exhibit 2'], [1493, 'Exhibit Hall- Medusa Exhibit 3'],
    [1660, 'Exhibit Hall- Nature Exhibit 1'], [1899, 'Exhibit Hall- Nature Exhibit 2'], [2055, 'The Hunting Horror'],
    [2229, 'Exhibit Hall- Egyptian Exhibit 1'], [2320, 'Exhibit Hall- Egyptian Exhibit 2'], [2408, 'Exhibit Hall- Egyptian Exhibit 3'],
    [2798, 'Exhibit Hall- Hall of the Dead'], [3057, 'Exhibit Hall- Restricted Area'], [3242, 'The Necronomicon'],
  ],
}
const DUNWICH_3: Mix = {
  video: 'GxboMvTo8KQ',
  duration: 4164,
  chapters: [
    [0, 'Prologue'], [25, 'Arkham train station'], [257, 'the train is leaving'], [400, 'the freight car'], [870, 'the baggage car'],
    [1130, 'the CONDUCTOR theme'], [1346, 'a tear in reality'], [1520, 'the helpless passenger theme'], [1650, 'the passenger car'],
    [2125, 'the sleeping car'], [2400, 'the train breaks and stops on a bridge over the miskatonic river'], [2460, 'the dining car'],
    [2620, 'the parlor car'], [3240, 'the Engineer theme'], [3600, 'the engine car'], [3890, 'think about the ones you left behind'],
  ],
}
const DUNWICH_4: Mix = {
  video: 'uy92pdDtFKA',
  duration: 3874,
  chapters: [
    [0, 'Prologue'], [232, 'Village Commons 1'], [415, 'Village Commons 2'], [529, "Bishop's Brook"], [750, 'Zebulon Whateley (theme)'],
    [874, 'The Whippoorwills are Calling 1'], [1215, 'Burned Ruins'], [1535, 'Earl Sawyer (theme)'], [1700, "Osborn's General Store 1"],
    [1895, "Osborn's General Store 2"], [2177, 'Congregational Church 1'], [2389, 'Congregational Church 2'],
    [2502, 'The Whippoorwills are Calling 2'], [2618, 'Schoolhouse 1'], [2730, 'Schoolhouse 2'], [2840, 'Schoolhouse 3'],
    [2965, 'House of the Reeds 1'], [3138, 'House of the Reeds 2'], [3250, 'The Hidden Chamber 1'], [3402, 'The Hidden Chamber 2'],
    [3557, 'Silas Bishop 1 (theme)'], [3660, 'Silas Bishop 2 (theme)'],
  ],
}
const DUNWICH_5: Mix = {
  video: '1sI9QOctCOA',
  duration: 4898,
  chapters: [
    [0, 'Prologue'], [173, 'Dunwich Village 1'], [315, 'Dunwich Village 2'], [470, 'Dunwich Village 3'], [618, 'Dunwich Village 4'],
    [740, 'Cold Spring Glen 1'], [908, 'Cold Spring Glen 2 - Calamity Strikes'], [1070, 'Ten-Acre Meadow 1'], [1170, 'Ten-Acre Meadow 2'],
    [1280, 'Ten-Acre Meadow 3'], [1405, 'Blasted Heath 1'], [1560, 'Blasted Heath 2'], [1685, "Armitage's advice"],
    [1905, 'Brood of Yog-Sothoth theme 1'], [2181, 'Whateley Ruins 1'], [2280, 'Brood of Yog-Sothoth theme 2'], [2335, 'No place to hide'],
    [2375, 'Horrors Unleashed'], [2409, 'Whateley Ruins 2'], [2500, 'Whateley Ruins 3'], [2556, 'Attracting Attention'],
    [2660, 'Whateley Ruins 4'], [2860, 'Esoteric Formula'], [2935, "Devil's Hop Yard 1"], [3220, 'Brood of Yog-Sothoth theme 3'],
    [3415, "Devil's Hop Yard 2"],
  ],
}

// Luke S. Doveson's Carcosa mix: chapters by the scenario's turns, one by its enemy (Royal Emissary).
const CARCOSA_1: Mix = {
  artist: 'Luke S. Doveson',
  video: 'YsISYjzWxPY',
  duration: 1636,
  chapters: [[0, 'The King in Yellow'], [519, 'Awakening'], [803, 'After the Stranger'], [1178, 'Royal Emissary'], [1268, 'Mounting Corruption']],
}

// Luke S. Doveson went on to The Last King with three pieces, a video each; the album follows them.
const LAST_KING = [['AWNGAbDy6Vs', '1452 Atlantic Avenue'], ['hBWNd_AgoGw', 'Constance Dumaine'], ['jLosfdqANsE', 'The Courtyard']]
// The Midwinter Gala's album is not on YouTube, only its artist's sampler of it.
const MIDWINTER_GALA = [['N8O8I6_e4Gk', 'Selections from "Mayhem at the Midwinter Gala"']]

/** By scenario code, the Return to box included (it tells the same scenario). */
const MIXES: Readonly<Record<string, Mix>> = {
  '01104': NIGHT_OF_THE_ZEALOT_1, '50011': NIGHT_OF_THE_ZEALOT_1,
  '01120': NIGHT_OF_THE_ZEALOT_2, '50025': NIGHT_OF_THE_ZEALOT_2,
  '01142': NIGHT_OF_THE_ZEALOT_3, '50032': NIGHT_OF_THE_ZEALOT_3,
  '02041': DUNWICH_1A, '51012': DUNWICH_1A,
  '02062': DUNWICH_1B, '51015': DUNWICH_1B,
  '02118': DUNWICH_2, '51020': DUNWICH_2,
  '02159': DUNWICH_3, '51025': DUNWICH_3,
  '02195': DUNWICH_4, '51032': DUNWICH_4,
  '02236': DUNWICH_5, '51041': DUNWICH_5,
  '03043': CARCOSA_1, '52014': CARCOSA_1,
}

export interface YoutubeCue {
  video: string
  /** Seconds into the video: a chapter plays from start to end, then from start again.
   *  No end: the video is one track, and cueAfter plays when it is over. */
  start: number
  end: number | null
  title: string
  artist: string
}

const fromMix = (mix: Mix): YoutubeCue[] =>
  mix.chapters.map(([start, title], i) => ({
    video: mix.video,
    start,
    end: mix.chapters[i + 1]?.[0] ?? mix.duration,
    title,
    artist: mix.artist ?? 'Romain Giovanni',
  }))
const fromAlbum = (tracks: string[][], artist = 'The Arkham Horrors'): YoutubeCue[] =>
  tracks.map(([video, title]) => ({ video, start: 0, end: null, title, artist }))

const TRACKS = new Map<string, YoutubeCue[]>([
  ...albums.flatMap(({ scenarios, tracks }) => {
    const cues = fromAlbum(tracks)
    return scenarios.map((code) => [code, cues] as const)
  }),
  ...Object.entries(MIXES).map(([code, mix]) => [code, fromMix(mix)] as const),
  ['71001', fromAlbum(MIDWINTER_GALA)],
])
for (const code of ['03061', '52021']) TRACKS.set(code, [...fromAlbum(LAST_KING, 'Luke S. Doveson'), ...TRACKS.get(code)!])

const unplayable = new Set<string>()
/** A video YouTube will not play here (taken down, not in this country): its tracks are passed over. */
export function markUnplayable(video: string) {
  unplayable.add(video)
}
const tracksOf = (scenario: string | null) =>
  (TRACKS.get(scenario?.replace(/^c/, '') ?? '') ?? []).filter((c) => !unplayable.has(c.video))

/** One track whatever object carries it. */
export const sameCue = (a: Pick<YoutubeCue, 'video' | 'start'> | null, b: Pick<YoutubeCue, 'video' | 'start'> | null) =>
  !!a && !!b && a.video === b.video && a.start === b.start

/** The track after this one in its scenario, the first after the last. */
export function cueAfter(scenario: string | null, cue: YoutubeCue): YoutubeCue | null {
  const tracks = tracksOf(scenario)
  return tracks[(tracks.findIndex((c) => sameCue(c, cue)) + 1) % tracks.length] ?? null
}

// Words, lower case, without "the", possessives or punctuation: "Southside's Church" -> southside church.
const words = (s: string) =>
  s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/'s\b/g, '')
    .split(/[^a-z0-9]+/)
    .filter((w) => w && w !== 'the')
// A name is in a chapter title when all its words are.
const names = (title: string, name: string) => {
  const t = new Set(words(title))
  const n = words(name)
  return n.length > 0 && n.every((w) => t.has(w))
}

export interface BoardForMusic {
  /** The scenario's code, with or without the leading 'c'. */
  scenario: string | null
  story: boolean
  /** The active investigator's location by English name, the most precise first ("Arkham Woods Quiet Glade", "Arkham Woods"). */
  location: readonly string[]
  enemies: readonly string[]
  /** The acts and agendas in play, the furthest along first. */
  stages: readonly string[]
}

/** The track to play, or null when the scenario has none. `playing` is what plays now, kept when nothing names another. */
export function scenarioCue(board: BoardForMusic, playing: Pick<YoutubeCue, 'video' | 'start'> | null): YoutubeCue | null {
  const tracks = tracksOf(board.scenario)
  if (board.story) return tracks[0] ?? null
  for (const name of [...board.enemies, ...board.location, ...board.stages]) {
    const named = tracks.find((c) => names(c.title, name))
    if (named) return named
  }
  return tracks.find((c) => sameCue(c, playing)) ?? tracks[1] ?? tracks[0] ?? null
}
