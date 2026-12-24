# Flatlandz

A shooter in one, two, three and four dimensions. Play it at **https://linglab.org/flatlandz/**

One valley, and everything in it, cut down to a page, then to a line, then opened out past space. You turn the dimension yourself, and it is your best weapon: what is closed in one is open in the next.

It is made for an iPhone held upright, and works sideways and on a computer too. On an iPhone, *Share, then Add to Home Screen* gives it the whole screen and lets it start with no signal.

| | iPhone | keyboard and mouse |
|---|---|---|
| fly anywhere (you aim and fire by yourself) | left thumb | W A S D; the mouse aims if you move it |
| turn the dimension | flick up or down on the right; drag to hold in between; tap the ruler | 1 2 3 4, scroll, or Z X |
| slide along the fourth axis | drag sideways on the right | Q E |
| roll clear | tap | space |
| see from inside | the eye button | V |

## The idea

You roam a round valley, and they come from every side of it. The world has four axes: two along the ground, one up, and *w*, which runs from the valley's winter through its summer to its autumn. The view has a continuous dimension between 1 and 4, and every view is a cut through that one world, along whichever way you are facing.

- **Lineland** is the line that runs through you, ahead and behind. As the world shuts to it, whatever stands around you swings onto it like the ribs of a fan, and one shot goes through them all. To its left the page prints everywhere its contents have been, after E. J. Marey's train timetable.
- **Flatland** is the level plane at your height, drawn as a map. Nothing on it is a sprite: each outline is a live cut through the same Blender mesh you see painted a dimension up. A ring is two discs. A cup is a closed wall. A hill is a wall too, and cover.
- **In between** you live in a slab. The page is a sheet of paper lying in the valley, and it sinks as the third axis opens, like a tide going out.
- **Spaceland** is the valley, painted. What was a wall is something to fly over, and the view swings round to face the fight.
- **Hyperland** fans the slice out along *w*, so winter is on your left and autumn on your right at once. Creatures beside you along *w* show as washes of colour until you slide to them.

The world has a *tide*, the dimension it is resting at, which sometimes swells slowly back and forth or rides an edge such as two and a half. You can pull away from it, which costs tension; whatever you break winds it back up. Folding slows time, and arriving somewhere clears the air around you. Between plates the world shuts to a line and opens again as another valley.

Collisions are worked out once, in the full world, and every lower view inherits them.

## Files

    index.html, css/        the title page, the paper slips, the sheets
    js/core.js              small maths
    js/land.js              the valley: three heights for every point, one per season
    js/sim.js               the rules, with no graphics in them
    js/minds.js             how the creatures move
    js/script.js            what happens: eight plates, a finale, and appendices without end
    js/slice.js             cuts meshes with a plane, live
    js/view/painter.js      the renderer: page, slab, painting
    js/view/glsl.js         its shaders
    js/view/overlay.js      everything drawn with a pen: the dial, the line's history, the eye
    js/audio.js             plays the score: one tune, heard with as many voices as there are dimensions
    js/app.js               what the page asks of the iPhone app when it runs inside it
    js/input.js, ui.js, main.js
    sw.js, manifest.webmanifest   home-screen install and offline start
    tools/models.py         builds every model in Blender (pip install bpy; python3 tools/models.py)
    tools/build_textures.py builds the brush texture
    tools/score/            plays the score on modelled instruments (felt piano, bowed strings, wood, choir, glass) and writes assets/sound
    ios/                    the iPhone app around the page

No build step: it is a static site of ES modules. Serve the folder and open it (`python3 -m http.server`).

## The iPhone app

`ios/Flatlandz.xcodeproj` wraps this same page: a build step copies it into the app, which serves it from inside, so it runs with no signal, takes the whole screen, keeps a second copy of your progress and lets you feel the dimension turn over. `ios/tools` walks it through every plate on a simulated iPhone.

Handy query strings: `?all` unlocks every plate, `?q=0`, `?q=1` or `?q=2` fixes the painting quality.

## Credits

Type is [ET Book](https://github.com/edwardtufte/et-book). Rendering uses [three.js](https://threejs.org). The brushwork is an anisotropic Kuwahara filter after Kyprianidis, Kang and Döllner. The run chart is after Charles Joseph Minard, and the idea is after Edwin A. Abbott, *Flatland*, 1884.
