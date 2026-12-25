# Flatlandz

A shooter in every dimension from nought to five. Play it at **https://linglab.org/flatlandz/**

One valley, and everything in it, cut down to a page, then to a line, then opened out past space. You turn the dimension yourself, and it is your best weapon: what is closed in one is open in the next.

It is made for an iPhone held upright, and works sideways and on a computer too. On an iPhone, *Share, then Add to Home Screen* gives it the whole screen and lets it start with no signal.

| | iPhone | keyboard and mouse |
|---|---|---|
| fly anywhere (you aim and fire by yourself) | left thumb | W A S D; the mouse aims if you move it |
| turn the dimension | flick up or down on the right; drag to hold in between; tap the ruler | number keys, scroll, or Z X |
| slide along the fourth axis | drag sideways on the right | Q E |
| roll clear | tap | space |
| see from inside | the eye button | V |

## The idea

You roam a round valley, and they come from every side of it. The world has four axes: two along the ground, one up, and *w*, which runs from the valley's winter through its summer to its autumn. The view has a continuous dimension between 1 and 4, and every view is a cut through that one world, along whichever way you are facing.

- **Lineland** is the line that runs through you, ahead and behind, drawn as wide as a street: whatever is on it is a bar right across, black for them and red for you. You face and fire the way you last pushed, up or down, and since nobody can pass anybody a tap takes you through whoever is in front. As the world shuts to it, whatever stands around you swings onto it like the ribs of a fan, and one shot goes through them all. On a wide screen the page to its left prints everywhere its contents have been, after Marey's train timetables.
- **Flatland** is the level plane at your height, drawn as a map. Nothing on it is a sprite: each outline is a live cut through the same Blender mesh you see painted a dimension up. A ring is two discs. A cup is a closed wall. A hill is a wall too, and cover.
- **In between** you live in a slab. The page is a sheet of paper lying in the valley, and it sinks as the third axis opens, like a tide going out.
- **Spaceland** is the valley, painted. What was a wall is something to fly over, and the view swings round to face the fight.
- **Hyperland** fans the slice out along *w*, so winter is on your left and autumn on your right at once. Creatures beside you along *w* show as washes of colour until you slide to them.

The world has a *tide*, the dimension it is resting at, which sometimes swells slowly back and forth or rides an edge such as two and a half. You can pull away from it, which costs tension; whatever you break winds it back up. Folding slows time, and arriving somewhere clears the air around you. Between plates the world shuts to a line and opens again as another valley.

Collisions are worked out once, in the full world, and every lower view inherits them.

## Part II, Other Worlds

Nine more plates. Each has one strange law of space or time, and makes the same three moves on the bars of the music: a law that binds you, a pull up and out of it, and the same place again, which you cannot see the old way. Whatever you have once seen whole you go on seeing whole: paint stays on the page where you have been above it, hidden lines are dashed in, and the music keeps a little of its upper parts.

- **IX Pointland.** No dimensions. The window is one place and everything is in it, so all you can know is when. The King takes every blow for a thought of his own. Then a point moves and leaves a line, a line leaves a page, a page leaves a space, and a space...
- **X The Thread.** Lineland, where nobody can pass anybody. The line turns out to be folded (it is Moore's closed version of Hilbert's curve) into a hedge maze, and once you know that, you can step across the fold.
- **XI The Ranks.** You are worth as many sides as you have; you can only hurt your equals and only your betters can hurt you. They are all sections of the same cube.
- **XII Strangers.** Four stout ones, one that will not keep still, one very thin. They are an elephant. Keep the others off her feet.
- **XIII Upward, Not Northward.** Every child has one side more than his father and the crowd doubles by the bar. The third axis is time: the crowd is one family tree, and it can be cut at the root.
- **XIV Inside Out.** A prison, which has no roof. Then the page is wrapped round a globe, turned over and laid flat, and everybody else is inside.
- **XV It Did Not Happen.** Your last eight bars, stood on end as a solid made of threads, and then taken back: the dead get up, your shots come home, and where you were hurt you can be unhurt.
- **XVI The Old Order.** Now is a slice, and how you move tilts it. Ahead of you it is later and behind you it is earlier, so fly at a man and he is old, fly from him and he is a boy.
- **XVII The One.** The Chief Circle has three hundred and sixty sides, and there is always an odd number of him, because there is only one of him, going up through the page and back down and up. The fifth axis is *perhaps*. Then he loses his sides, down to a point, where he is perfectly happy.

## Files

    index.html, css/        the title page, the paper slips, the sheets
    js/core.js              small maths
    js/land.js              the valley: three heights for every point, one per season
    js/sim.js               the rules, with no graphics in them
    js/minds.js             how the creatures move
    js/script.js            what happens: the eight plates of Part I, a finale, and appendices without end
    js/other.js             what happens in Part II, bar by bar
    js/laws.js              the strange laws of Part II, one class to each
    js/slice.js             cuts meshes with a plane, live
    js/view/painter.js      the renderer: page, slab, painting
    js/view/glsl.js         its shaders
    js/view/odd.js          how those laws are drawn
    js/view/overlay.js      everything drawn with a pen: the dial, the line's history, the eye
    js/audio.js             plays the score: one tune, heard with as many voices as there are dimensions
    js/app.js               what the page asks of the iPhone app when it runs inside it
    js/input.js, ui.js, main.js
    sw.js, manifest.webmanifest   home-screen install and offline start
    tools/models.py         builds every model in Blender (pip install bpy; python3 tools/models.py)
    tools/elephant.py       builds the elephant
    tools/build_textures.py builds the brush texture
    tools/score/            plays the score on modelled instruments (felt piano, bowed strings, wood, choir, glass) and writes assets/sound
    ios/                    the iPhone app around the page

No build step: it is a static site of ES modules. Serve the folder and open it (`python3 -m http.server`).

## The iPhone app

`ios/Flatlandz.xcodeproj` wraps this same page: a build step copies it into the app, which serves it from inside, so it runs with no signal, takes the whole screen, keeps a second copy of your progress and lets you feel the dimension turn over. `ios/tools` walks it through every plate on a simulated iPhone.

Handy query strings: `?all` marks every plate as reached, `?q=0`, `?q=1` or `?q=2` fixes the painting quality.

## Credits

Type is [ET Book](https://github.com/edwardtufte/et-book). Rendering uses [three.js](https://threejs.org). The brushwork is an anisotropic Kuwahara filter after Kyprianidis, Kang and Döllner. The run chart is after Charles Joseph Minard, the lion in the cage is H. Pétard's, the one electron is John Wheeler's, and the idea is after Edwin A. Abbott, *Flatland*, 1884, whose words are the ones in quotation marks.
