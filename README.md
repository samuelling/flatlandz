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

## The run

1. **Plate I, Lineland.** One axis.
2. **Plate II, Flatland.** The line turns out to be a cut through a plane.
3. **Plate III, Spaceland.** The plane turns out to be a cut through a painted world.
4. **Plate IV, Hyperland.** That world is a cut through something larger.
5. **Plate V, The Bulge.** One large body, met through every fold. The world now folds
   on its own, and you can fold it yourself by spending charges earned from kills.
6. **Appendices.** Endless, harder each time.

## Controls

| | Keyboard | Touch |
|---|---|---|
| Move | W A S D | left thumb |
| Aim and fire | mouse, or arrow keys | right thumb |
| Height (3D, 4D) | Space, Shift | ▲ ▼ |
| Slide along w (4D) | Q, E | kata, ana |
| Fold a dimension | Z down, X up | fold −, fold + |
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

`window.__bulge` in the console exposes the state, `shift(±1)`, `spawn(type)` and
`setDim(n)` for poking at it.

## Credits

* [three.js](https://threejs.org) (MIT), bundled in `vendor/`.
* [ET Book](https://github.com/edwardtufte/et-book) by Dmitry Krasny, Bonnie Scranton
  and Edward Tufte (MIT), in `assets/fonts/`.
* After Edwin A. Abbott, *Flatland: A Romance of Many Dimensions* (1884).
