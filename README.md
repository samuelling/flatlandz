# Flatlandz

A shooter in one, two, three and four dimensions. Play it at **https://linglab.org/flatlandz/**

One valley, and everything in it, cut down to a page, then to a line, then opened out past space. You turn the dimension yourself, and it is your best weapon: what is closed in one is open in the next.

It is made for an iPhone held upright, and works sideways and on a computer too. On an iPhone, *Share, then Add to Home Screen* gives it the whole screen and lets it start with no signal.

| | iPhone | keyboard and mouse |
|---|---|---|
| fly (you fire by yourself) | drag on the left | W A S D, mouse aims |
| turn the dimension | flick up or down on the right; drag to hold in between; tap the ruler | 1 2 3 4, scroll, or Z X |
| slide along the fourth axis | drag sideways on the right | Q E |
| roll clear | tap | space |
| see from inside | the eye button | V |

## The idea

There is one world and it has four axes: across, ahead, up, and *w*, which runs from the valley's winter through its summer to its autumn. The view has a continuous dimension between 1 and 4, and every view is a cut through that one world.

- **Lineland** is the line straight ahead of you. To its left the page prints everywhere its contents have been, after E. J. Marey's train timetable.
- **Flatland** is the level plane at your height, drawn as a map. Nothing on it is a sprite: each outline is a live cut through the same Blender mesh you see painted a dimension up. A ring is two discs. A cup is a closed wall.
- **In between** you live in a slab. The page is a sheet of paper lying in the valley, and it sinks as the third axis opens, like a tide going out.
- **Spaceland** is the valley, painted.
- **Hyperland** fans the slice out along *w*, so winter is on your left and autumn on your right at once. Creatures beside you along *w* show as washes of colour until you slide to them.

The world has a *tide*, the dimension it is resting at, which sometimes swells slowly back and forth or rides an edge such as two and a half. You can pull away from it, which costs tension. Folding slows time, and arriving somewhere clears the air around you.

Collisions are worked out once, in the full world, and every lower view inherits them.

## Files

    index.html, css/        the title page, the paper slips, the sheets
    js/core.js              small maths
    js/land.js              the valley: three heights for every point, one per season
    js/sim.js               the rules, with no graphics in them
    js/script.js            what happens: eight plates, a finale, and appendices without end
    js/slice.js             cuts meshes with a plane, live
    js/view/painter.js      the renderer: page, slab, painting
    js/view/glsl.js         its shaders
    js/view/overlay.js      everything drawn with a pen: the dial, the line's history, the eye
    js/audio.js             the score, all synthesised: one tune, heard with as many voices as there are dimensions
    js/input.js, ui.js, main.js
    sw.js, manifest.webmanifest   home-screen install and offline start
    tools/models.py         builds every model in Blender (pip install bpy; python3 tools/models.py)
    tools/build_textures.py builds the brush texture

No build step: it is a static site of ES modules. Serve the folder and open it (`python3 -m http.server`).

Handy query strings: `?all` unlocks every plate, `?q=0`, `?q=1` or `?q=2` fixes the painting quality.

## Credits

Type is [ET Book](https://github.com/edwardtufte/et-book). Rendering uses [three.js](https://threejs.org). The brushwork is an anisotropic Kuwahara filter after Kyprianidis, Kang and Döllner. The run chart is after Charles Joseph Minard, and the idea is after Edwin A. Abbott, *Flatland*, 1884.
