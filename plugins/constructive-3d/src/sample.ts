// A small courtyard pavilion: two published nodes, one light and one camera.
export const SAMPLE_SCENE = `add /geo/plot footprint
set width 26
set depth 22
add /geo/plinth extrude
set height 0.4
connect /geo/plot/footprint /geo/plinth/footprint
add geo
name plinth
diffuse 0.82 0.81 0.78 1
connect /geo/plinth/geometry /obj/plinth/geometry

add /geo/ell footprint
set plan L
set width 14
set depth 12
set wingWidth 6
set wingDepth 6
add /geo/hall stack
set storeys [{"height":4},{"height":3.4,"inset":0.8},{"height":3.4,"inset":1.6}]
connect /geo/ell/footprint /geo/hall/footprint
add geo
name hall
position -2 0.4 -1
diffuse 0.9 0.86 0.79 1
connect /geo/hall/geometry /obj/hall/geometry

add light
name sun
light directional
rotate -50 1 0 0
rotate 30 0 1 0

add cam
name overview
fovy 38
position 30 26 34
camera lookat 0 4 0
view camera overview`;
