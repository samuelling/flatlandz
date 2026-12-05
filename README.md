# Bulgeland

A shooter that folds between one, two, three and four dimensions.
Play it at **https://linglab.org/bulgeland/**

There is one world, and it is four-dimensional. Every body in it has a position
`[x, y, h, w]`. A view of dimension *D* lets you move in the first *D* of those and
holds the rest still, so each view is an exact cut through the one above it:

| View | You see | How it is made |
|---|---|---|
| 1D, Lineland | strokes on a number line | the 2D outlines, cut by the line through you |
| 2D, Flatland | outlines on a page | the 3D meshes, cut live by the plane at your height |
| 3D, Spaceland | a painted island | the Blender meshes, at the size their w-profile gives them |
| 4D, Hyperland | the island, plus washes | the same, with every body's full extent along w shown as a tinted wash |

Nothing in the page views is a sprite. The 2D figure is a real plane section of the
same triangles the painted view renders, recomputed every frame, and the 1D figure
is a line section of that. A ring really does arrive in Flatland as two discs, and a
body that "comes from nowhere" in a low view has drifted in through a direction that
view does not have. That is the bulge: a cross-section swelling as its solid crosses
your slice.

Collisions are worked out once, in 3D plus w. The lower views inherit them, because
a point of a plane is inside a cross-section exactly when it is inside the solid
that was cut.

## Dimension is continuous

The view's dimension is a real number between 1 and 4, and the rules slide with it.
Each axis has an authority between 0 and 1. Along a half-open axis you move and steer
at half strength, and the slice you inhabit has a thickness: it is a slit in the plane
between 1D and 2D, a slab of the world between 2D and 3D, and a reach along w between
3D and 4D. Bodies outside the slice drift toward it in proportion as the axis is shut.
So the game is playable at 2.5 dimensions, and the dimension can move in three ways:

* **Fold.** One step up or down, taken over five to eight seconds while you keep flying.
* **Edge.** A long ride at the half-way point between two neighbouring views.
* **Tide.** A slow oscillation between two views, or one long tide through all four.

What each fold looks like:

* **1D to 2D.** Lineland is the Flatland figure seen through a slit of no width. The slit
  opens, and each stroke on the line grows into the outline it always was.
* **2D to 3D.** The page becomes a sheet of paper lying in the painted world at your
  height, seen straight down through a very long lens. The lens shortens and the camera
  swings down (a dolly zoom, so depth arrives without the craft changing size), bodies
  and trees grow up through the paper, and the paper is eaten away in ragged patches
  while its ink outlines linger on the bodies they were cut from.
* **3D to 4D.** The lens widens, the scene sweeps once along w and back so the forest
  swells and the light turns, and the washes of bodies beside you along w fade in.

## From the inside

The view can also drop into the craft (V, or the eye button; the world does it by itself
now and then). What you get is what an inhabitant of that dimension would get:

* **3D and 4D.** A painted first-person picture.
* **2D.** One line. Each column is a ray cast across the plane into the live
  cross-sections, printed darker the nearer the hit, which is how Abbott's Flatlanders
  read distance through fog. The plan shrinks to an inset underneath.
* **1D.** One point. The field of view closes as the second axis closes, until every
  column is the same ray.

Between two and three dimensions the painted picture is shown in a band and every row is
drawn toward the horizon row, so the picture thins continuously into the Flatlander's
line. The eye sits at the exact height of the slice, which makes the middle row of the
3D picture precisely that line.

Inside, the stick is forward, back and strafe, and the mouse, arrow keys or right thumb
turn your heading. Red marks at the screen edges point to bodies beside or behind you.

## The run

1. **Plate I, Lineland.** One axis.
2. **Plate II, Flatland.** The line turns out to be a slit in a plane.
3. **Plate III, Spaceland.** The page turns out to be a sheet lying in a painted world.
4. **Plate IV, Hyperland.** That world is a cut through something larger.
5. **Plate V, The Edge.** Two and a half dimensions, held.
6. **Plate VI, Tides.** The world breathes between the page and the painting.
7. **Plate VII, The Eye.** First person, on a tide between the painting and the line.
8. **Plate VIII, The Bulge.** One large body, met through every fold. The dimension now
   moves on its own (folds, edges, tides), and you can fold it yourself by spending
   charges earned from kills.
9. **Appendices.** Endless, harder each time.

## Controls

| | Keyboard | Touch |
|---|---|---|
| Move | W A S D | left thumb |
| Aim and fire | mouse, or arrow keys | right thumb |
| Height (3D, 4D) | Space, Shift | ▲ ▼ |
| Slide along w (4D) | Q, E | kata, ana |
| Fold a dimension | Z down, X up | fold −, fold + |
| Step into the craft's eye | V | eye |
| Pause, sound | P, M | pause, sound |

## Look

* **1D and 2D** are drawn as figures: ET Book, ink on cream, one red, range-frame axes
  with a rug, direct labels, and a strip showing what an inhabitant's own eye would
  receive (a line for a Flatlander, two points for a Linelander).
* **3D and 4D** are painted: brush-stroke lighting with cool shadows and warm lights,
  foliage and grass as individual dabs, and a Kuwahara pass over the frame. Position
  along w tints the whole day, from a cool morning (kata) to a warm evening (ana).

## Building the assets

The models are made in Blender, through its Python module:

```
pip install bpy numpy pillow
python3 tools/build_assets.py     # models -> assets/models.bin, .json, and assets/src/*.blend, *.glb
python3 tools/build_textures.py   # brush, daub and paper textures
```

Every mesh is a closed manifold (metaballs, skin modifier, voxel remesh, convex
hulls), which is what lets a plane cut give clean closed outlines. Open
`assets/src/bulgeland.blend` to edit them by hand.

The game itself has no build step: `index.html` loads ES modules from `js/`.
Serve the folder with any static server.

`window.__bulge` in the console exposes the state, `shift(±1)`, `spawn(type)`,
`setDim(2.5)` (any value from 1 to 4), `edge(other, seconds)` and
`tide(lo, hi, period, cycles)` for poking at it.

## Credits

* [three.js](https://threejs.org) (MIT), bundled in `vendor/`.
* [ET Book](https://github.com/edwardtufte/et-book) by Dmitry Krasny, Bonnie Scranton
  and Edward Tufte (MIT), in `assets/fonts/`.
* After Edwin A. Abbott, *Flatland: A Romance of Many Dimensions* (1884).
