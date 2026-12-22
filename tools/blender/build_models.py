# Génère les modèles du jeu dans Blender et les exporte en .glb dans public/models/
# Style : stylisé LISSE (smooth shading, dégradés de couleurs), pas de facettes visibles.
# Lancement (sans ouvrir Blender) :
#   "C:\Program Files\Blender Foundation\Blender 5.3\blender.exe" --background --factory-startup --python tools/blender/build_models.py
# Ajouter -- --volcan pour le volcan seul (puis --blend pour une copie éditable), -- --palmier pour le palmier seul,
# -- --requin pour le requin seul (ajouter --apercu pour ses images de contrôle dans preview/).
#
# Convention : les coordonnées sont écrites comme dans Three.js (Y vers le haut)
# puis converties pour Blender (Z vers le haut) avec B().
import bpy, bmesh, math, random, os, sys
from mathutils import Vector, noise

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'public', 'models')


def B(x, y, z):
    """Three.js (Y haut) -> Blender (Z haut)."""
    return Vector((x, -z, y))


def lin(hexa):
    """Couleur hex sRGB -> linéaire (ce qu'attendent Blender et glTF)."""
    h = hexa.lstrip('#')
    out = []
    for i in (0, 2, 4):
        c = int(h[i:i + 2], 16) / 255
        out.append(c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4)
    return Vector(out)


def mix(a, b, t):
    t = max(0.0, min(1.0, t))
    return a * (1 - t) + b * t


def smooth(a, b, t):
    k = max(0.0, min(1.0, (t - a) / (b - a)))
    return k * k * (3 - 2 * k)


def white_material(name, rough=0.85, double=False):
    """Matériau blanc : la couleur vient des couleurs de sommets."""
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    bsdf = m.node_tree.nodes['Principled BSDF']
    bsdf.inputs['Base Color'].default_value = (1, 1, 1, 1)
    bsdf.inputs['Roughness'].default_value = rough
    bsdf.inputs['Metallic'].default_value = 0
    m.use_backface_culling = not double
    return m


def make_object(name, verts, faces, colors, mat, smooth_shade=True):
    """Crée un objet à partir de sommets (déjà en coordonnées Blender), faces et une couleur par sommet."""
    me = bpy.data.meshes.new(name)
    me.from_pydata([tuple(v) for v in verts], [], faces)
    me.update()
    attr = me.color_attributes.new(name='Col', type='FLOAT_COLOR', domain='POINT')
    for i, c in enumerate(colors):
        attr.data[i].color = (c[0], c[1], c[2], 1)
    me.color_attributes.active_color = attr
    me.materials.append(mat)
    for p in me.polygons:
        p.use_smooth = smooth_shade
    ob = bpy.data.objects.new(name, me)
    bpy.context.collection.objects.link(ob)
    return ob


def fix_normals(ob):
    bm = bmesh.new()
    bm.from_mesh(ob.data)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(ob.data)
    bm.free()


def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def empty(name):
    ob = bpy.data.objects.new(name, None)
    bpy.context.collection.objects.link(ob)
    return ob


def export(root, filename):
    bpy.ops.object.select_all(action='DESELECT')
    root.select_set(True)
    for c in root.children_recursive:
        c.select_set(True)
    bpy.ops.export_scene.gltf(
        filepath=os.path.join(OUT, filename),
        export_format='GLB',
        use_selection=True,
        export_apply=True,
        export_yup=True,
        export_vertex_color='ACTIVE',
        export_normals=True,
    )
    print('EXPORT', filename)


def tube(path, radii, sides, color_fn):
    """Tube lisse le long d'un chemin (points Three.js). Renvoie sommets, faces, couleurs (Blender)."""
    verts, faces, cols = [], [], []
    up = Vector((0, 0, 1))
    for i, p in enumerate(path):
        t = (path[min(i + 1, len(path) - 1)] - path[max(i - 1, 0)]).normalized()
        side = t.cross(Vector((0, 1, 0)))
        if side.length < 1e-4:
            side = Vector((1, 0, 0))
        side.normalize()
        other = t.cross(side).normalized()
        for j in range(sides):
            a = j / sides * math.tau
            off = side * math.cos(a) + other * math.sin(a)
            q = p + off * radii[i]
            verts.append(B(q.x, q.y, q.z))
            cols.append(color_fn(i / (len(path) - 1), j))
    for i in range(len(path) - 1):
        for j in range(sides):
            a = i * sides + j
            b = i * sides + (j + 1) % sides
            c = (i + 1) * sides + j
            d = (i + 1) * sides + (j + 1) % sides
            faces.append((a, b, d, c))
    # Bouchon du haut
    top = len(verts)
    verts.append(B(*path[-1]))
    cols.append(cols[-1])
    last = (len(path) - 1) * sides
    for j in range(sides):
        faces.append((last + j, last + (j + 1) % sides, top))
    return verts, faces, cols


# ---------------------------------------------------------------- Palmier
def build_palm():
    reset()
    rnd = random.Random(3)
    root = empty('palmier')

    # Tronc : fin, légèrement courbé (S doux), évasé à la base, fins anneaux d'écorce
    H, N = 4.2, 90
    def trunk_point(s):
        x = 0.85 * s * s - 0.12 * math.sin(s * math.pi)  # courbe douce en S
        return Vector((x, s * H, 0.08 * math.sin(s * math.pi * 1.5)))
    path = [trunk_point(i / N) for i in range(N + 1)]
    radii = []
    for i in range(N + 1):
        s = i / N
        flare = 1 + 0.55 * math.exp(-s * 18)          # évasement au pied
        ring = 1 + 0.035 * math.sin(s * 34 * math.tau)  # petits anneaux en relief
        radii.append((0.2 - 0.07 * s) * flare * ring)
    bark_dark, bark_light, bark_grey = lin('#5c4128'), lin('#a07d55'), lin('#8a7a66')

    def bark(s, j):
        stripe = 0.5 + 0.5 * math.sin(s * 34 * math.tau)
        c = mix(bark_dark, bark_light, 0.35 + 0.5 * stripe)
        c = mix(c, bark_grey, 0.3 * s)               # plus gris vers le haut
        return c * (0.93 + 0.1 * rnd.random())

    v, f, c = tube(path, radii, 14, bark)
    trunk = make_object('tronc', v, f, c, white_material('tronc', 0.9))
    fix_normals(trunk)
    trunk.parent = root

    # Couronne : palmes = nervure arquée + nombreuses folioles fines qui pendent en V
    top = path[-1]
    verts, faces, cols = [], [], []
    rachis_col = lin('#c2b955')
    leaf_base, leaf_mid, leaf_tip = lin('#1f5a1a'), lin('#3c8a28'), lin('#79b03c')
    leaf_yellow = lin('#8fae3a')
    dry = lin('#b39a45')

    def add_vert(p, col):
        verts.append(B(p.x, p.y, p.z))
        cols.append(col)
        return len(verts) - 1

    def frond(angle, length, lift, droop, dryness):
        ca, sa = math.cos(angle), math.sin(angle)
        fwd = Vector((ca, 0, sa))
        side = Vector((-sa, 0, ca))
        up = Vector((0, 1, 0))
        n = 30
        spine = [fwd * (s * length) + up * (lift * s - droop * s * s) for s in (i / n for i in range(n + 1))]
        # Teinte propre à chaque palme (certaines plus jaunes, plus sombres)
        yel = rnd.uniform(0.0, 0.35)
        shade = rnd.uniform(0.85, 1.08)
        def tint(c):
            return mix(c, leaf_yellow, yel) * shade
        # Nervure jaune-vert bombée, posée au-dessus du limbe (visible vu de haut)
        for i in range(n):
            w0, w1 = 0.04 * (1 - i / n) + 0.01, 0.04 * (1 - (i + 1) / n) + 0.01
            h0, h1 = up * 0.045, up * 0.045
            a = add_vert(spine[i] + side * w0 + h0 * 0.4, rachis_col * 0.85)
            b = add_vert(spine[i] + h0, rachis_col)
            c2 = add_vert(spine[i] - side * w0 + h0 * 0.4, rachis_col * 0.85)
            a1 = add_vert(spine[i + 1] + side * w1 + h1 * 0.4, rachis_col * 0.85)
            b1 = add_vert(spine[i + 1] + h1, rachis_col)
            c3 = add_vert(spine[i + 1] - side * w1 + h1 * 0.4, rachis_col * 0.85)
            faces.append((a, a1, b1, b))
            faces.append((b, b1, c3, c2))
        # Limbe d'une seule pièce, plié en V le long de la nervure.
        # Le bord est en dents de scie : une dent = une foliole, les creux sont plus sombres.
        # (Des folioles séparées très fines faisaient un moiré "bug de texture" vu de haut.)
        m = 2 * 20  # 20 folioles de chaque côté
        rows = []
        for i in range(m + 1):
            s = 0.06 + 0.94 * i / m
            # Point de la nervure (interpolé sur la courbe)
            fi = s * n
            i0 = min(int(fi), n - 1)
            base = spine[i0].lerp(spine[i0 + 1], fi - i0)
            tang = (spine[min(i0 + 1, n)] - spine[max(i0 - 1, 0)]).normalized()
            lf = 0.78 * math.sin(math.pi * (0.1 + 0.9 * s) * 0.95) + 0.1
            tooth = (i % 2 == 0) and 0 < i < m
            row = []
            for sign in (-1, 1):
                d = (tang * 0.35 + side * sign * 0.9).normalized()
                fall = up * (-0.5 - 0.35 * s)              # le V : les côtés retombent
                # Chaque foliole : foncée au pied, claire au bout (+ un peu de hasard)
                vary = 0.92 + 0.14 * rnd.random()
                if tooth:
                    tip = base + (d + fall) * lf + tang * 0.12 * lf + up * (-0.12 * lf)
                    tip_col = tint(mix(leaf_tip, dry, dryness * smooth(0.5, 1.0, s) * (0.7 + 0.3 * rnd.random()))) * vary
                    body = tint(mix(leaf_mid, leaf_tip, 0.25 + s * 0.3)) * vary
                else:
                    tip = base + (d + fall) * lf * 0.45      # creux entre deux folioles (doux)
                    tip_col = tint(mix(leaf_base, leaf_mid, 0.55))
                    body = tint(mix(leaf_base, leaf_mid, 0.7))
                mid = base + (d + fall * 0.8) * lf * (0.45 if tooth else 0.25)
                row.append((add_vert(tip, tip_col), add_vert(mid, body)))
            center = add_vert(base, tint(leaf_base))
            # Colonnes : bord G, milieu G, nervure, milieu D, bord D
            rows.append([row[0][0], row[0][1], center, row[1][1], row[1][0]])
        for i in range(m):
            r0, r1 = rows[i], rows[i + 1]
            for j in range(4):
                faces.append((r0[j], r1[j], r1[j + 1], r0[j + 1]))

    # 3 étages : haut dressé, milieu, bas retombant (pointes un peu sèches)
    for k in range(5):
        frond(k / 5 * math.tau + rnd.uniform(-0.2, 0.2), 1.9, 1.35, 0.75, 0.0)
    for k in range(7):
        frond(k / 7 * math.tau + 0.45 + rnd.uniform(-0.15, 0.15), 2.5, 0.85, 1.45, 0.25)
    for k in range(7):
        frond(k / 7 * math.tau + 0.9 + rnd.uniform(-0.15, 0.15), 2.6, 0.35, 1.9, 0.7)

    crown = make_object('couronne_feuilles', verts, faces, cols, white_material('feuilles', 0.65, double=True))

    # Grappe de noix de coco vertes sous la couronne
    parts = [crown]
    part_cols = {}  # couleur de chaque objet (les objets Blender ne gardent pas d'attributs Python)
    nut_greens = [lin('#7d8c2c'), lin('#93a238'), lin('#6c7a26'), lin('#8a7a30')]
    nut_mat = white_material('coco', 0.6)
    for k in range(9):
        a = k / 9 * math.tau * 1.3 + rnd.uniform(-0.2, 0.2)
        r = 0.2 + 0.06 * (k % 2)
        y = -0.25 - 0.14 * (k % 3) + rnd.uniform(-0.03, 0.03)
        bpy.ops.mesh.primitive_uv_sphere_add(segments=14, ring_count=10, radius=0.13 + rnd.uniform(0, 0.03),
                                             location=B(math.cos(a) * r, y, math.sin(a) * r))
        nut = bpy.context.active_object
        nut.scale = (1, 1, 1.15)
        part_cols[nut.name] = nut_greens[k % len(nut_greens)]
        parts.append(nut)
    # Bulbe vert à la base des palmes
    bpy.ops.mesh.primitive_uv_sphere_add(segments=14, ring_count=10, radius=0.2, location=B(0, -0.05, 0))
    bulb = bpy.context.active_object
    bulb.scale = (1, 1, 1.3)
    part_cols[bulb.name] = lin('#5d6e2a')
    parts.append(bulb)
    for o in parts[1:]:
        col = part_cols[o.name]
        bpy.context.view_layer.objects.active = o
        bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
        a = o.data.color_attributes.new(name='Col', type='FLOAT_COLOR', domain='POINT')
        for vv in o.data.vertices:
            shade = 0.85 + 0.25 * (vv.co.z - o.data.vertices[0].co.z + 0.2)  # plus clair en haut
            a.data[vv.index].color = (*(col * max(0.7, min(1.15, shade))), 1)
        o.data.color_attributes.active_color = a
        o.data.materials.append(nut_mat)
        for p in o.data.polygons:
            p.use_smooth = True

    bpy.ops.object.select_all(action='DESELECT')
    for o in parts:
        o.select_set(True)
    bpy.context.view_layer.objects.active = crown
    bpy.ops.object.join()
    crown = bpy.context.view_layer.objects.active
    crown.name = 'couronne'
    crown.location = B(top.x, top.y, top.z)  # pivot du vent = sommet du tronc
    crown.parent = root
    export(root, 'palmier.glb')


# ---------------------------------------------------------------- Rocher
def build_rock():
    reset()
    root = empty('rocher')
    bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=3, radius=0.6)
    rock = bpy.context.active_object
    rock.name = 'rocher_mesh'
    me = rock.data
    attr = me.color_attributes.new(name='Col', type='FLOAT_COLOR', domain='POINT')
    grey, grey_dark, moss = lin('#a3a9b0'), lin('#6f767e'), lin('#5fae4a')
    for v in me.vertices:
        d = v.co.normalized()
        v.co *= 1 + 0.28 * noise.noise(d * 1.4) + 0.06 * noise.noise(d * 5)
        v.co.z *= 0.62
    for v in me.vertices:
        h = v.co.z / 0.4
        col = mix(grey_dark, grey, 0.5 + 0.5 * h + 0.2 * noise.noise(v.co * 4))
        col = mix(col, moss, smooth(0.35, 0.7, h + 0.3 * noise.noise(v.co * 3)))
        attr.data[v.index].color = (*col, 1)
    me.color_attributes.active_color = attr
    me.materials.append(white_material('roche', 0.9))
    for p in me.polygons:
        p.use_smooth = True
    rock.parent = root
    export(root, 'rocher.glb')


# ---------------------------------------------------------------- Volcan
# Coordonnées sur le cône : a = 0 face caméra, t = 0 au bord, 1 au pied.
# Chaque point de contrôle donne (t, angle, demi-largeur de la coulée).
# Le même tracé sculpte les ravines et guide la lave animée dans Three.js.
FLOWS = [
    [(0, .13, .22), (.16, .11, .13), (.26, .07, .16), (.37, .25, .175),
     (.46, .33, .13), (.57, .32, .17), (.63, .22, .15), (.70, .20, .14),
     (.78, -.03, .17), (.87, .00, .115), (.92, -.04, .18), (.984, -.23, .16), (1.01, -.31, .035)],
    [(.26, .07, .09), (.32, -.08, .055), (.49, -.21, .03), (.58, -.20, .005)],
    [(.57, .32, .12), (.63, .51, .08), (.71, .55, .105), (.86, .72, .065), (.93, .78, .01)],
    [(.87, .00, .075), (.95, .09, .11), (.98, .13, .022)],
    [(0, -.73, .115), (.14, -.67, .065), (.31, -.72, .108), (.39, -.90, .068),
     (.57, -.94, .08), (.69, -1.08, .045), (.83, -.99, .115), (.94, -1.05, .025)],
    [(.31, -.72, .05), (.37, -.55, .038), (.5, -.48, .01)],
    [(0, 1.12, .09), (.13, 1.17, .08), (.31, 1.28, .04), (.46, 1.21, .01)],
    [(0, 1.97, .15), (.20, 1.84, .075), (.46, 1.86, .11), (.61, 1.69, .08),
     (.80, 1.77, .12), (1.01, 1.59, .17)],
    [(.46, 1.86, .07), (.56, 2.03, .045), (.74, 2.16, .01)],
    [(0, 3.04, .12), (.15, 2.95, .07), (.26, 3.00, .09), (.41, 2.85, .045), (.83, 2.81, .01)],
    [(.26, 3.00, .07), (.38, 3.19, .035), (.70, 3.34, .01)],
    [(0, -1.94, .14), (.24, -2.05, .075), (.51, -1.97, .095),
     (.64, -2.12, .07), (.79, -2.15, .12), (.95, -2.29, .01)],
]
POOL_Y = 6.72


def channels(t):
    for k, path in enumerate(FLOWS):
        for (u, a, w), (v, b, q) in zip(path, path[1:]):
            if u <= t <= v:
                f = (t - u) / (v - u)
                # Les méandres s'annulent aux embranchements.
                bend = math.sin(math.pi * f) * math.sin(t * 76 + k) * .017
                yield mix(a, b, f) + bend, mix(w, q, f) * (1 + .11 * math.sin(t * 85 + k))
                break


def basalt(a, t, cells):
    # Cellules de basalte étirées dans la pente, déformées par l'érosion.
    x = a * 21 / math.tau + .19 * math.sin(7*a + 8*t) + .075 * math.sin(14*a - 18*t) + .026 * math.cos(40*a+50*t)
    y = 2.3*t + 1.08*t*t + .18 * math.sin(6*a + 4*t) + .07 * math.sin(15*a - 13*t)
    i, j = math.floor(x), math.floor(y)
    distances = []
    for p in range(i - 1, i + 2):
        for q in range(j - 1, j + 2):
            u, v, tint = cells[p % 21, q]
            distances.append(((x-p-u)**2 + (y-q-v)**2, tint))
    distances.sort()
    (first, tint), (second, _) = distances[:2]
    seam = math.sqrt(second) - math.sqrt(first)
    return 1 - math.exp(-seam * 3.9), tint


def build_volcano():
    reset()
    rnd = random.Random(75)
    cells = {(i, j): (rnd.uniform(.17, .83), rnd.uniform(.08, .92), rnd.uniform(.76, 1.18))
             for i in range(21) for j in range(-2, 8)}
    verts, faces, colors, uv = [], [], [], []
    dark, light, ash = map(lin, ('#211e26', '#6c6975', '#4b3b38'))

    def vertex(pos, color, distance=4, depth=1):
        verts.append(pos)
        colors.append(color)
        uv.append((distance, 1-depth))
        return len(verts)-1

    def ring(t, part='flanc'):
        r = 1.26 + 1.76*t + 2.43*t**2.45
        streams = list(channels(t))
        # Des sommets supplémentaires le long des veines gardent les filets fins continus.
        count = round(100 + 96*t)
        angles = [j*math.tau/count for j in range(count)]
        for a, w in streams:
            angles.extend((a + k*w/r) % math.tau for k in (-2, -1, 0, 1, 2))
        points = []
        for a in sorted(angles):
            if (points and a - points[-1][0] < .005/r) or a > math.tau - .005/r:
                continue
            d = min((abs(math.remainder(a-b, math.tau))*r/w for b, w in streams), default=4)
            bank = smooth(.65, 2.6, d)
            gap = min((abs(math.remainder(a-b, math.tau))*r - w for b, w in streams), default=1)
            fold, tint = basalt(a, t, cells)
            ridge = .13*math.cos(9*a + 2*t) + .09*math.sin(5*a - 5*t) + .05*math.sin(18*a + 8*t)
            crown = (.20 + .16*math.sin(8*a + 2) + .09*math.cos(5*a) + .35*fold) * bank
            height = POOL_Y - 6.49*t + crown * (1-smooth(0, .27, t))
            foot = smooth(.76, 1.04, t)
            relief = ridge + (.29 + .27*t)*(fold-.47) + .08*math.sin(7*a + 19*t)
            radius = r + (1 - .73*foot)*(.12*ridge + smooth(-.04, .31, gap)*(relief + .14))
            color = mix(dark, light, (.20 + .80*fold) * (.60 + .40*bank)) * tint
            color = mix(color, ash, foot*.86)
            radius += foot*(.15*math.sin(11*a) + .08*math.sin(23*a+1))
            radius += .038*math.sin(29*a+5*t)*math.sin(17*a-28*t)*bank
            if part == 'bassin':
                radius, height, d = .91, POOL_Y, 0
            elif part == 'paroi':
                radius, height = .96 + ridge*.22, POOL_Y + crown*.78
                color = mix(dark, color, .4)
            elif part == 'bord':
                radius, height = 1.10 + ridge*.35, POOL_Y + crown*1.07
            elif part == 'socle':
                height = -1.35
            pos = B(math.sin(a)*radius, height, math.cos(a)*radius)
            points.append((a, vertex(pos, color, min(4, d), t)))
        return points

    # Ferme chaque bande entre deux anneaux de résolution différente.
    def connect(inner, outer):
        i = j = 0
        n, m = len(inner), len(outer)
        while i < n or j < m:
            a, b = inner[i % n][1], outer[j % m][1]
            u = inner[i+1][0] if i+1 < n else math.tau
            v = outer[j+1][0] if j+1 < m else math.tau
            if j == m or (i < n and u < v):
                i += 1
                faces.append((a, b, inner[i % n][1]))
            else:
                j += 1
                faces.append((a, b, outer[j % m][1]))

    center = vertex(B(0, POOL_Y, 0), dark, 0, 0)
    prev = ring(0, 'bassin')
    for i, (_, index) in enumerate(prev):
        faces.append((center, index, prev[(i+1) % len(prev)][1]))
    for part in ('paroi', 'bord'):
        current = ring(0, part)
        connect(prev, current)
        prev = current
    levels = {round(i/80, 4) for i in range(85)} | {t for path in FLOWS for t, _, _ in path}
    for t in sorted(levels):
        current = ring(t)
        connect(prev, current)
        prev = current
    bottom = ring(1.05, 'socle')
    connect(prev, bottom)
    faces.append(tuple(index for _, index in reversed(bottom)))

    # Éboulis au pied, groupés par taille et enterrés dans la pente.
    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=2, radius=1)
    bm.verts.index_update()
    for i in range(34):
        angle = math.tau * (i + rnd.random()) / 34
        for k in range(rnd.randint(2, 5)):
            a = angle + rnd.uniform(-.13, .13)
            s = rnd.uniform(.24, .45) if k == 0 else rnd.uniform(.065, .18)
            r = rnd.uniform(4.29, 5.39) if k == 0 else rnd.uniform(4.91, 6.05)
            y = max(.035, .23 + (5.45-r)*.76) + .025
            if any(abs(math.remainder(a-b, math.tau))*r < 1.25*s+w for b, w in channels(min(1, (POOL_Y-y)/6.49))):
                continue
            origin = B(math.sin(a)*r, y - .055, math.cos(a)*r)
            offset = len(verts)
            tint = rnd.uniform(.72, 1.55)
            for v in bm.verts:
                p = v.co * (s * (1 + .34*noise.noise(v.co*1.5 + origin)))
                p.z *= .81
                p.x *= 1.19
                vertex(origin+p, mix(dark, light, .46+.41*v.co.z)*tint)
            faces.extend(tuple(offset+v.index for v in f.verts) for f in bm.faces)
    bm.free()

    mat = white_material('roche_volcan')
    volcano = make_object('volcan_mesh', verts, faces, colors, mat)
    mesh = volcano.data
    coords = mesh.uv_layers.new(name='Coulees')
    for loop in mesh.loops:
        coords.data[loop.index].uv = uv[loop.vertex_index]
    volcano.parent = empty('volcan')
    print('VOLCAN triangles :', sum(len(p.vertices)-2 for p in mesh.polygons))
    export(volcano.parent, 'volcan.glb')
    if '--blend' in sys.argv:
        save_volcano(volcano, mat)


def save_volcano(volcano, mat):
    """Aperçu statique dans Blender. Le jeu anime la lave et la fumée dans Three.js."""
    nodes, links = mat.node_tree.nodes, mat.node_tree.links
    shader = nodes['Principled BSDF']
    rock = nodes.new('ShaderNodeVertexColor')
    rock.layer_name = 'Col'
    rock.location = (-610, 300)
    links.new(rock.outputs['Color'], shader.inputs['Base Color'])

    uv = nodes.new('ShaderNodeUVMap')
    uv.uv_map = 'Coulees'
    uv.location = (-1050, 0)
    split = nodes.new('ShaderNodeSeparateXYZ')
    split.location = (-840, 0)
    links.new(uv.outputs[0], split.inputs[0])
    lava = nodes.new('ShaderNodeValToRGB')
    lava.location = (-610, 0)
    ramp = lava.color_ramp.elements
    ramp[0].color = (1, .41, .025, 1)
    ramp[1].color = (0, 0, 0, 1)
    ramp.new(.78).color = (.8, .048, .001, 1)
    links.new(split.outputs['X'], lava.inputs['Fac'])
    links.new(lava.outputs[0], shader.inputs['Emission Color'])
    shader.inputs['Emission Strength'].default_value = 3.5

    bpy.ops.object.select_all(action='DESELECT')
    bpy.context.view_layer.objects.active = volcano
    for area in bpy.context.screen.areas:
        if area.type == 'VIEW_3D':
            space = area.spaces.active
            space.region_3d.view_rotation = (math.cos(.645), math.sin(.645), 0, 0)
            space.region_3d.view_distance = 17
            space.region_3d.view_location = (0, 0, 3.1)
            space.overlay.show_overlays = False
            space.shading.type = 'MATERIAL'
    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(os.path.dirname(__file__), 'volcan.blend'), compress=True)


# ---------------------------------------------------------------- Naufragé
def build_perso(fille=False, adulte=False, expr=None, capture=False, lunettes=False, film=False):
    """Perso du jeu. Variantes des vidéos : fille=True ajoute une queue de cheval,
    adulte=True change les proportions (tête plus petite, buste et jambes plus longs).
    Le visage porte 3 formes de morphing (shape keys -> morph targets Three.js), mélangées en douceur
    par le mode cinéma : 'peur' (bouche en O, sourcils inquiets, petites pupilles, goutte de sueur),
    'cri' (grande bouche ovale avec la langue) et 'cligne' (yeux fermés).
    expr + capture=True : ne construit que les sommets de la partie « fixe » pour cette expression
    (même nombre de sommets que le visage neutre).
    film=True : version des vidéos (cine_*.glb). La tête est un objet séparé (« tete » + « tete_teinte ») qui tourne
    sur le cou, sans yeux ni bouche ni sourcils : ils sont dessinés et animés par src/cinema/face.js."""
    keys = {}
    if not capture and not film:
        keys = {e: build_perso(fille, adulte, e, capture=True, lunettes=lunettes) for e in ('peur', 'cri', 'cligne')}
    peur = expr in ('peur', 'cri')
    blink = expr == 'cligne'
    reset()
    root = empty('perso')
    fixed = white_material('perso_fixe', rough=.8)
    # La sangle est une bande sans épaisseur, visible aussi par son envers de profil.
    body = white_material('perso_corps', rough=.8, double=True)
    tint = white_material('perso_teinte', rough=.8)
    parts = {name: ([], [], []) for name in
             ('fixe', 'teinte', 'bras_g', 'bras_d', 'jambe_g', 'jambe_d')}
    pivots = {name: Vector((0, 0, 0)) for name in parts}
    skin = (lin('e57946'), lin('ffca88'))
    hair = (lin('351823'), lin('934121'))
    cotton = (lin('dcdcdc'), lin('ffffff'))
    navy = (lin('12213f'), lin('2b5071'))
    leather = (lin('632a24'), lin('ba612b'))
    gold = (lin('ff8514'), lin('ffea68'))
    ink, white = lin('160e1c'), lin('ffffff')
    # Couleurs aux angles des faces pour les revers et les semelles.
    # On peut ainsi garder les normales continues de part et d'autre d'une couture.
    bands = {name: {} for name in parts}

    # Profils en millièmes d'unité, dans le repère Y-haut de Three.js.
    # Chaque ligne donne hauteur, rayons X/Z puis décalages X/Z éventuels.
    # hairs (films) : nombre de cheveux peints autour de la forme. On note pour chaque sommet sa place (tour 0-1, longueur 0-1,
    # nombre) ; l'image finale les dessine avec src/cinema/hair.js
    comb = {}
    def loft(name, sides, rows, palette, transform=None, paint=None, angles=None, trim=None, hairs=0, only=None):
        verts, faces, colors = parts[name]
        prev = []
        for i, (y, rx, rz, *offset) in enumerate(rows):
            x, z = offset or (0, 0)
            col = mix(*palette, i / (len(rows) - 1))
            ring = []
            for j in range(sides if rx else 1):
                a = angles(y, j) if angles else math.tau * j / sides
                p = Vector((x + rx * math.sin(a), y, z + rz * math.cos(a)))
                if film and hairs and (only is None or only(p, a)):
                    comb[len(verts)] = ((a / math.tau) % 1 if rx else None, i / (len(rows) - 1), hairs)
                ring.append(len(verts))
                verts.append(transform(p) if transform else p)
                colors.append(paint(p, col, a) if paint else col)
            if prev:
                first = len(faces)
                for j in range(sides):
                    k = (j + 1) % sides
                    if len(prev) == 1:
                        faces.append((prev[0], ring[j], ring[k]))
                    elif len(ring) == 1:
                        faces.append((prev[j], ring[0], prev[k]))
                    else:
                        faces.append((prev[j], ring[j], ring[k], prev[k]))
                if trim and i in trim:
                    bottom, top = trim[i]
                    for f in range(first, len(faces)):
                        bands[name][f] = {v: bottom if v in prev else top for v in faces[f]}
            prev = ring

    # La tête est construite autour de son centre puis relevée vers la caméra.
    # Les joues rosissent sous les yeux et les cheveux enveloppent la nuque.
    HEAD, FACE = (72, 20) if film else (44, 12)   # côtés de la tête ; pas angulaires sur le visage (le reste = cheveux de la nuque)
    def hairline(y, j):
        # Deux sommets proches à chaque tempe pour une limite de couleur nette.
        half = HEAD // 2
        side = min(j, HEAD-j)
        edge = math.radians(69 + max(0, -y-53)*.48 - (0 if film else 7)*math.exp(-((y+47)/24)**2))
        a = edge * side/FACE if side <= FACE else edge + .018 + (math.pi-edge-.018)*(side-FACE-1)/(half-FACE-1)
        return a if j < half else -a

    ROWS_Y = [-180, -172, -162, -149, -134, -118, -103, -87, -50, 0, 34, 64]
    def complexion(p, col, a):
        if film:   # même dégradé de peau, prolongé sur le front (qui monte sous les cheveux)
            k = next((i for i in range(1, 12) if p.y <= ROWS_Y[i]), 11)
            col = mix(*skin, min(1, (k - 1 + (p.y - ROWS_Y[k-1]) / (ROWS_Y[k] - ROWS_Y[k-1])) / 11))
        if abs(a) > hairline(p.y, FACE) + .009:
            return mix(*hair, (p.y + 175) / 340)
        blush = math.exp(-((abs(p.x)-128)/39)**2 - ((p.y+64)/32)**2)
        return mix(col, lin('ff604d'), (.62 if film else .9) * blush) * (1 - (.22*smooth(45, 100, p.y) if film and fille else .27*smooth(0, 60, p.y)))

    loft('fixe', HEAD, [
        (-180, 0, 0), (-172, 81, 74), (-162, 115, 99), (-149, 143, 124), (-134, 163, 139),
        (-118, 178, 150), (-103, 189, 161), (-87, 196, 169), (-50, 206, 181), (0, 209, 184),
        (34, 206, 181), (64, 199, 175)
    ] + ([(92, 189, 166), (120, 168, 147), (146, 128, 112), (164, 70, 62), (170, 0, 0)] if film else []), skin, paint=complexion, angles=hairline,
        hairs=96, only=lambda p, a: abs(a) > hairline(p.y, FACE) + .009)
    if film:   # petit nez rond
        loft('fixe', 20, [(18*math.sin(math.radians(g)), 18.5*math.cos(math.radians(g)), 15*math.cos(math.radians(g))) for g in range(-90, 91, 18)],
             skin, lambda p: Vector((p.x, -78 + p.z + .25*p.y, 176 + p.y)),
             paint=lambda p, col, a: mix(lin('f79a62'), lin('ffbf86'), smooth(-8, 18, p.y)))
    for s in (-1, 1):
        loft('fixe', 14, [
            (-23, 0, 0), (-8, 34, 35), (13, 43, 44), (32, 40, 41), (44, 32, 33), (50, 0, 0)
        ], skin, lambda p: Vector((s*(201+p.x), p.z-49, p.y)),
             paint=lambda p, col, a: lin('ef7b50') if p.y == 50 else col)

    # Grandes ondulations et mèches rabattues du même côté, vues en plongée.
    def wave(p):
        phase = 5 * math.atan2(p.x, p.z) + .019*p.y
        scale = 1 + .027*math.sin(phase)
        return Vector((p.x*scale, p.y + 3*math.sin(phase), p.z*scale))

    if not (film and fille): loft('fixe', 30, [
        (78, 196, 170), (129, 194, 169), (145, 183, 158, -3, 0),
        (157, 165, 141, -6, 0), (171, 140, 118, -10, 0), (181, 108, 91, -15, 0), (189, 60, 50, -24, 0), (193, 0, 0, -33, 0)
    ], hair, wave, lambda p, col, a: col * (.92 + .26*math.sin(5*a + .019*p.y)), hairs=88)
    # Mèches en pointe du garçon ; la fille a une frange douce à la place (plus bas)
    locks = [] if fille else [(-50, 65, 213, 94), (72, 81, 198, 76)]
    for x, z, h, width in locks:
        loft('fixe', 12, [
            (118, width, 69, x+14, z), (h-43, width, 68, x, z+6),
            (h-13, width*.76, 51, x-33, z+5), (h, 0, 0, x-104, z-8)
        ], (lin('55221c'), lin('b35b28')), hairs=32)

    # Bandeau légèrement de biais, avec deux pans noués sur le côté.
    def slant(p):
        return Vector((p.x, p.y - .055*p.x, p.z))

    if fille and film:
        # Coiffure des vidéos : calotte lisse, raie sur le côté, grandes mèches balayées sur le front, longs cheveux
        def shell(az, y, lift=0):
            k = math.sqrt(max(0, 1 - ((y - 30) / 168)**2)) if y > 30 else 1
            return Vector(((213*k + lift) * math.sin(az), y + lift * (1 - k) * .8, (190*k + lift) * math.cos(az)))
        def cap(p):
            front = smooth(.15, .85, math.cos(math.atan2(p.x, p.z)))
            low = 1 - min(1, max(0, (p.y - 30) / 168))
            groove = 1 + .012 * math.sin(11 * math.atan2(p.x, p.z))
            return Vector((p.x * groove, p.y + front * low * 62, p.z * groove))
        loft('fixe', 56, [(22, 196, 172), (24, 208, 185)] + [
            (30 + 168*math.sin(math.radians(g)), 213*math.cos(math.radians(g)), 190*math.cos(math.radians(g))) for g in range(0, 90, 10)] + [(198, 0, 0)],
            hair, cap, lambda p, col, a: col * (.86 + .2 * math.sin(11 * a)), hairs=92)
        def strand(az0, y0, az1, y1, width, thick=15, lift=5, sag=0.0, steps=16, sides=10, tone=1.0):
            verts, faces, colors = parts['fixe']
            path = []
            for i in range(steps + 1):
                t = i / steps
                az = az0 + (az1 - az0) * (t * .55 + .45 * smooth(0, 1, t))
                y = y0 + (y1 - y0) * (t**1.6) + sag * math.sin(math.pi * t)
                path.append(shell(math.radians(az), y, lift + 9 * math.sin(math.pi * min(1, t * 1.1))))
            prev = None
            for i, c in enumerate(path):
                t = i / steps
                T = (path[min(steps, i + 1)] - path[max(0, i - 1)]).normalized()
                N = Vector((c.x / 213**2, max(0, c.y - 30) / 168**2, c.z / 190**2)).normalized()
                W = T.cross(N).normalized(); N = W.cross(T).normalized()
                w = max(.02, (math.sin(math.pi * min(1, .12 + t * .88)) ** .55)) * (1 - .35 * t)
                ring = []
                for j in range(sides):
                    a = math.tau * j / sides
                    comb[len(verts)] = (j / sides, t, 16)
                    ring.append(len(verts))
                    verts.append(c + W * (width * w * math.cos(a)) + N * (thick * w * math.sin(a)))
                    colors.append(mix(*hair, .25 + .6 * math.sin(math.pi * t) + .15 * math.sin(a)) * tone * (.9 + .16 * math.cos(3 * a)))
                if prev:
                    for j in range(sides):
                        k = (j + 1) % sides
                        faces.append((prev[j], prev[k], ring[k], ring[j]))
                prev = ring
        def souple(rows, n=4):
            # Profil arrondi : points intermédiaires entre les hauteurs (courbe de Catmull-Rom)
            out = []
            for i in range(len(rows) - 1):
                p = [rows[max(0, i-1)], rows[i], rows[i+1], rows[min(len(rows)-1, i+2)]]
                for q in range(n):
                    t = q / n
                    v = [.5*(2*b + (c-a)*t + (2*a-5*b+4*c-d)*t*t + (3*b-a-3*c+d)*t**3) for a, b, c, d in zip(*p)]
                    v[1], v[2] = max(0, v[1]), max(0, v[2]); out.append(tuple(v))
            return out + [rows[-1]]
        PART = -24   # raie (degrés, à sa droite)
        for az1, y1, w, th, tone in [(88, 4, 40, 17, .92), (76, 30, 40, 18, 1.06), (60, 52, 36, 18, .97), (42, 68, 30, 16, 1.1)]:
            strand(PART + 2, 176, az1, y1, w, th, tone=tone)
        for az1, y1, w, th, tone in [(-90, 2, 34, 16, .94), (-74, 34, 32, 17, 1.07)]:
            strand(PART - 2, 176, az1, y1, w, th, tone=tone)
        # Longs cheveux de chaque côté : trois mèches souples qui se recouvrent
        for sx in (-1, 1):
            for dz, w0, y_end, tone in [(-14, 26, -212, 1.06), (-52, 38, -236, .92), (-96, 40, -226, 1.0)]:
                loft('fixe', 20, souple([
                    (96, 0, 0, sx*168, dz), (74, w0*.8, w0, sx*184, dz), (10, w0*.95, w0*1.15, sx*200, dz-4),
                    (-70, w0*.95, w0*1.1, sx*204, dz-6), (-140, w0*.8, w0*.95, sx*194, dz-6), (y_end+28, w0*.45, w0*.55, sx*180, dz-2), (y_end, 0, 0, sx*170, dz+2)
                ]), hair, paint=lambda p, col, a, tone=tone: col * tone * (.92 + .14 * math.sin(3 * a)), hairs=24)
    if fille and not film:
        # Couronne de cheveux qui recouvre la place du bandeau (sinon une bande sombre apparaît)
        loft('fixe', 28, [
            (30, 0, 0), (34, 214, 190), (60, 216, 192), (96, 206, 182), (118, 190, 166), (124, 0, 0)
        ], hair, wave)
        # Frange arrondie qui retombe sur le front, au-dessus des sourcils
        loft('fixe', 20, [
            (138, 0, 0, 0, 120), (128, 150, 52, 0, 135), (92, 168, 50, 0, 160),
            (58, 150, 40, 0, 176), (44, 0, 0, 0, 180)
        ], hair, paint=lambda p, col, a: col * (.9 + .25 * math.sin(6 * a)))
        # Longs cheveux de chaque côté du visage, jusqu'aux épaules
        for sx in (-1, 1):
            loft('fixe', 12, [
                (90, 0, 0, sx * 175, -35), (70, 52, 62, sx * 192, -40), (0, 50, 64, sx * 200, -45),
                (-90, 46, 58, sx * 196, -50), (-170, 36, 46, sx * 182, -55), (-205, 0, 0, sx * 170, -58)
            ], hair, paint=lambda p, col, a: col * (.9 + .2 * math.sin(3 * a)))
    if not fille:
      loft('teinte', 32, [
        (65, 0, 0), (45, 205, 180), (54, 221, 193),
        (112, 218, 190), (119, 173, 148)
      ], cotton, slant, paint=lambda p, col, a: white if p.y == 112 else col)
      loft('teinte', 5, [
        (24, 0, 0, 211, 5), (42, 31, 31, 213, 5),
        (78, 31, 31, 213, 5), (95, 0, 0, 211, 5)
      ], cotton)
      for dx, dy, dz in [(68, 100, -40), (104, 13, -65)]:
        def tail(p):
            return Vector((213 + dx*p.y - .75*p.x, 61 + dy*p.y + .68*p.x, dz*p.y + p.z))
        loft('teinte', 6, [(0, 0, 0), (.34, 27, 21), (.72, 36, 24), (1, 0, 0)], cotton, tail)

    # Étoile de mer dorée fixée au bandeau, indépendante de la couleur du joueur.
    def pin(p):
        if math.cos(5*math.atan2(p.x, p.z)) < 0:
            p.x *= .5
            p.z *= .5
        return Vector((152 + .68*p.x + .73*p.y, 74+p.z, 141 - .73*p.x + .68*p.y))

    loft('fixe', 10, [(-12, 49, 49), (6, 55, 55), (24, 0, 0)], gold, pin)

    # Yeux bombés orientés suivant la courbure du visage.
    for s in () if film else (-1, 1):
        def eye(p):
            if blink:
                p = Vector((p.x, p.y * .2 - 8, p.z * .05 - 6))   # œil écrasé et rentré sous la peau : il cligne (la paupière est tracée à part)
            return Vector((s*(80 + .924*p.x + .382*p.y), -38 + p.z,
                           164 - .382*p.x + .924*p.y + .135*p.z))
        # Blanc de l'œil : calotte sphérique (profil lisse, plus de cône à facettes)
        dome = lambda x, z: 4 + 13 * math.sqrt(max(0, 1 - (x/48)**2 - (z/55)**2))
        loft('fixe', 32, [(-14, 49, 56)] + [
            (4 + 13*math.sin(math.radians(f)), 48*math.cos(math.radians(f)), 55*math.cos(math.radians(f)))
            for f in (0, 20, 38, 54, 68, 80)] + [(17, 0, 0)], (lin('edf5ff'), white), eye)
        # Pupille et reflet : collés à la surface de l'œil (hauteur recalculée point par point)
        def on_eye(cx, cz, lift):
            def place(p):
                x, z = p.x + cx, p.z + cz
                return eye(Vector((x, dome(x, z) + lift, z)))
            return place
        pr = .68 if peur else 1   # pupilles rétrécies par la peur
        loft('fixe', 28, [(0, 34*pr, 43*pr), (0, 24*pr, 30*pr), (0, 12*pr, 15*pr), (0, 0, 0)], (ink, ink),
             on_eye(-5, 3, 1.2), paint=lambda p, col, a: mix(ink, lin('633025'), smooth(0, 41*pr, -p.z)))
        loft('fixe', 14, [(0, 11*pr, 12*pr), (0, 6*pr, 7*pr), (0, 0, 0)],
             (white, white), on_eye(-5 - s*10*pr, 3 + 16*pr, 2.4))

    if lunettes:
        # Lunettes rondes à monture sombre (Juliane aujourd'hui) : un anneau devant chaque œil, un pont, deux branches.
        # Elles ne bougent pas avec le clignement (même transformation que l'œil ouvert).
        for s_ in (-1, 1):
            def frame_xf(p, s_=s_):
                return Vector((s_*(80 + .924*p.x + .382*p.y), -38 + p.z, 164 - .382*p.x + .924*p.y + .135*p.z))
            loft('fixe', 32, [(19, 58, 62), (24, 58, 62), (24, 67, 71), (19, 67, 71), (19, 58, 62)], (ink, ink), frame_xf)
            a0, a1 = Vector((s_*146, -34, 160)), Vector((s_*172, -30, 100))
            d = a1 - a0
            loft('fixe', 8, [(0, 3, 3), (1, 3, 3)], (ink, ink), lambda p, a0=a0, d=d: a0 + d*p.y + Vector((p.x, p.z, 0)))
        loft('fixe', 8, [(-1, 3, 3), (1, 3, 3)], (ink, ink), lambda p: Vector((31*p.y, -35 + p.x + 4*(1 - p.y*p.y), 207 + p.z + 2*(1 - p.y*p.y))))

    verts, faces, colors = parts['fixe']
    # Traits courbes plaqués sur la surface.
    def ribbon(samples, position, palette):
        first = len(faces)
        for i in range(samples+1):
            t = 2*i/samples - 1
            for edge in (-1, 1):
                verts.append(Vector(position(t, edge)))
                colors.append(mix(*palette, .5 + .5*edge))
            n = len(verts)
            if i:
                faces.append((n-4, n-2, n-1, n-3))
        return range(first, len(faces))

    # Même nombre de points pour toutes les expressions (indispensable au morphing).
    # Ce qui n'existe pas dans une expression (langue, goutte) est replié en un point caché dans la tête.
    def face_z(x, y, lift=0):
        return 153 + .61*(y+118) - 2.6*(x/34)**2 + lift + .12*max(0, -118 - y)
    hidden = lambda y: (0, y, 120)

    def smile(t, edge):
        if expr == 'cri':      # cri d'effroi : grande bouche ovale, coins tirés vers le bas
            x, top = 27*t, -86 - 9*t*t
            y = top if edge > 0 else top - 64*math.sqrt(max(0, 1 - t*t))
            return x, y, face_z(x, y, 4)
        if peur:               # petite bouche ouverte en O (bouche bée)
            x = 25*t
            y = -112 + edge*(21 + 4*edge)*math.sqrt(max(0, 1 - t*t))
            return x, y, face_z(x, y, 1)
        y = -112 + 16*t*t + edge*(6 - 4*t**4)
        return 34*t, y, 153 + .61*(y+118) - 2.6*t*t
    features = [] if film else list(ribbon(16, smile, (lin('431420'), lin('691d25'))))

    def tongue(t, edge):       # langue rose au fond de la bouche, seulement dans le cri
        if expr != 'cri':
            return hidden(-120)
        x = 15*t
        y = (-131 - 2*t*t) if edge > 0 else (-133 - 13*math.sqrt(max(0, 1 - t*t)))
        return x, y, face_z(x, y, 5)
    if not film: features.extend(ribbon(10, tongue, (lin('c8445e'), lin('e0687e'))))

    def drop(t, edge):         # goutte de sueur près de l'œil (code de dessin animé : il a peur)
        v = (t + 1) / 2                               # 0 = pointe en haut, 1 = bas arrondi
        k = 1 if peur else 0                          # sans peur : goutte réduite à un point sous la peau, au même endroit
        w = 22 * math.sin(math.pi * min(1, v * 1.15)) ** .7 * v ** .4
        x = 146 + edge * w * k
        y = -23 + (31 - 62 * v) * k
        return x, y, (185 - .14*y) * math.sqrt(max(0, 1 - (x/205)**2)) + (4 if peur else -3)
    if not film: features.extend(ribbon(14, drop, (lin('9fe6ff'), lin('e8fbff'))))
    for s in () if film else (-1, 1):
        def brow(t, edge):
            x = 81 + 30*t
            if peur:   # sourcils inquiets : le bout intérieur remonte
                y = 34 - 17*t - 2*t*t + edge*(7 - 4*t**4)
            else:
                y = 31 - 10*t*t - 2*t + edge*(6 - 4*t**4)
            return s*x, y, (185-.14*y)*math.sqrt(1-(x/205)**2) + 2
        features.extend(ribbon(8, brow, (lin('3d1c1c'), lin('76321c'))))
        def lid(t, edge):   # œil fermé : trait de paupière courbé (comme un œil qui dort) ; caché dans la tête sinon
            if not blink:
                return hidden(-40)
            x = 80 + 42*t
            y = -40 - 9*(1 - t*t) + edge*(3.2 - 1.6*t**4)
            return s*x, y, (185 - .14*y)*math.sqrt(max(0, 1 - (x/205)**2)) + 3
        features.extend(ribbon(12, lid, (ink, ink)))
        if fille:
            for k in range(3):
                def lash(t, edge, k=k):
                    a = math.radians(28 + 20 * k)                 # en haut, côté extérieur de l'œil
                    r = 47 + 24 * (t + 1) / 2                     # part du bord de l'œil vers l'extérieur
                    x = 80 + r * math.cos(a) * .95
                    y = -38 + r * math.sin(a) * 1.12 + edge * 6.5 * (1 - .8 * (t + 1) / 2)   # cil effilé
                    if blink:   # œil fermé : les cils descendent au coin de la fente
                        y = -44 + (r - 47) * math.sin(a) * .55 + edge * 6.5 * (1 - .8 * (t + 1) / 2)
                    return s * x, y, (185 - .14 * y) * math.sqrt(max(0, 1 - (x / 205) ** 2)) + 3
                features.extend(ribbon(4, lash, (ink, ink)))

    if fille:
        # Queue de cheval haute qui retombe dans le dos, nouée par un chouchou (couleur du joueur)
        loft('fixe', 14, [
            (150, 0, 0, 0, -178), (140, 62, 54, 0, -212), (100, 80, 66, 0, -268),
            (35, 74, 62, 0, -305), (-35, 60, 52, 0, -312), (-105, 42, 38, 0, -292),
            (-160, 0, 0, 0, -265)
        ], hair, paint=lambda p, col, a: col * (.88 + .24 * math.sin(4 * a)), hairs=36)
        loft('teinte', 12, [
            (168, 0, 0, 0, -186), (162, 58, 50, 0, -198), (138, 62, 54, 0, -214), (128, 0, 0, 0, -222)
        ], cotton)

    # Sommet à 0,80, même avec l'inclinaison de la tête.
    from mathutils import Matrix
    tilt = Matrix.Rotation(math.radians(-9), 3, 'X')
    head = parts['fixe'][0] + parts['teinte'][0]
    for v in head:
        v.rotate(tilt)
    rise = 800 - max(p.y for p in head)
    for v in head:
        v.y += rise
    if film:   # la tête devient un objet à part, qui pivote sur le cou
        print('RISE', fille, round(rise, 3))
        for part_name in ('fixe', 'teinte'):
            new = 'tete' if part_name == 'fixe' else 'tete_teinte'
            parts[new] = parts[part_name]; parts[part_name] = ([], [], [])
            bands[new] = {}; pivots[new] = Vector((0, 450, 0))
        verts, faces, colors = parts['fixe']

    # T-shirt et bas du short. Les manches restent sur les épaules.
    loft('teinte', 14, [
        (210, 0, 0), (212, 132, 103), (227, 143, 111), (286, 139, 107),
        (365, 127, 91), (399, 101, 76), (449, 0, 0)
    ], cotton, trim={2: (lin('d0d0d0'), white)})
    if fille:
        loft('teinte', 12, [
            (128, 0, 0), (132, 170, 140), (150, 168, 138), (200, 142, 112), (240, 128, 98), (252, 0, 0)
        ], cotton, trim={2: (lin('d0d0d0'), white)})
    else:
        loft('fixe', 8, [
            (141, 0, 0), (162, 116, 62), (221, 130, 81), (248, 0, 0)
        ], navy)

    # Bandoulière tendue autour du t-shirt et besace avec rabat et bouton en laiton.
    # Une bande continue passe sous la sacoche, du devant jusqu'au dos.
    def strap(t, edge):
        a = 2.67*t
        y = 319 - 100*math.cos(a) + edge*(16 + 5*math.sin(a)**2)
        rx = 147 - .1*(y-225) - .55*max(0, y-366)
        rz = 117 - .135*(y-225) - .34*max(0, y-366)
        return rx*math.cos(a), y, rz*math.sin(a)

    strap_faces = ribbon(22, strap, leather)

    def bag(p):
        return Vector((104+.81*p.x+.59*p.z, p.y-.12*p.x, 79-.59*p.x+.81*p.z))

    loft('fixe', 8, [
        (164, 0, 0), (173, 55, 33), (213, 59, 38), (241, 57, 35), (253, 0, 0)
    ], leather, bag, trim={3: (lin('be5e28'), lin('ec9844'))})
    loft('fixe', 6, [(38, 13, 13), (46, 0, 0)], gold,
         lambda p: bag(Vector((p.x, 211+p.z, p.y))))
    for s, suffix in [(1, 'g'), (-1, 'd')]:
        arm, leg = 'bras_' + suffix, 'jambe_' + suffix
        pivots[arm] = Vector((s*128, 359, 0))
        pivots[leg] = Vector((s*68, 182, 0))
        shoulder = Matrix.Rotation(s*math.radians(31), 3, 'Z')

        def sleeve(p):
            return pivots[arm] + shoulder @ p

        loft('teinte', 9, [
            (-64, 0, 0), (-59, 63, 63), (-43, 69, 68),
            (3, 60, 62), (29, 42, 44), (43, 0, 0)
        ], cotton, sleeve, trim={2: (lin('cccccc'), white)})
        loft(arm, 9, [
            (171, 0, 0, 216, 34), (179, 30, 30, 217, 34),
            (197, 45, 44, 218, 32), (218, 49, 48, 217, 29), (240, 46, 46, 208, 21),
            (269, 41, 42, 189, 10), (334, 48, 49, 144, 0), (386, 0, 0, 119, 0)
        ], skin, lambda p: Vector((p.x*s, p.y, p.z)),
             paint=lambda p, col, a: col * (1-.32*smooth(270, 335, p.y)))
        loft(arm, 6, [
            (201, 0, 0, 194, 50), (214, 19, 19, 189, 59),
            (234, 21, 21, 192, 50), (253, 0, 0, 198, 37)
        ], skin, lambda p: Vector((p.x*s, p.y, p.z)))

        def hip(p):
            return p + Vector((s*68, 0, 0))

        if not fille:  # cuisses cachées sous la robe de la fille : inutile de les modéliser
            loft(leg, 10, [
                (122, 0, 0), (126, 67, 76), (141, 71, 80),
                (211, 65, 80), (227, 0, 0)
            ], navy, hip, trim={2: (lin('31618a'), lin('5495b0'))})
        loft(leg, 10, [
            (0, 0, 0, 0, 26), (0, 45, 61, 0, 26), (11, 56, 75, 0, 26),
            (36, 57, 75, 0, 25), (55, 52, 65, 0, 17), (72, 47, 47),
            (145, 52, 53)
        ], skin, hip,
             paint=lambda p, col, a: col * (1-.42*smooth(75, 145, p.y)))

    if adulte:
        # Proportions d'adulte : jambes x1,7, buste x1,3, tête réduite à 85 % (millièmes, Y vers le haut)
        def grow(p):
            y = p.y
            if y <= 182:
                ny = y * 1.7
            elif y <= 450:
                ny = 182 * 1.7 + (y - 182) * 1.3
            else:
                ny = 182 * 1.7 + 268 * 1.3 + (y - 450) * .85
            k = 1 - .15 * smooth(430, 480, y)
            return Vector((p.x * k, ny, p.z * k))
        for name, (verts, faces, colors) in parts.items():
            for i, v in enumerate(verts):
                verts[i] = grow(v)
        for name in pivots:
            pivots[name] = grow(pivots[name])

    if capture:   # sommets du visage pour cette expression, dans le repère de la partie « fixe »
        return [B(*((p - pivots['fixe']) * .001)) for p in parts['fixe'][0]]

    total = 0
    for name, (verts, faces, colors) in parts.items():
        pivot = pivots[name]
        local = [B(*((p-pivot) * .001)) for p in verts]
        if not verts: continue
        material = {'teinte': tint, 'tete_teinte': tint, 'fixe': body}.get(name, fixed)
        ob = make_object(name, local, faces, colors, material)
        fix_normals(ob)
        if name == 'tete':
            layer = ob.data.uv_layers.new(name='Cheveux')
            for face in ob.data.polygons:
                info = [comb.get(ob.data.loops[l].vertex_index) for l in face.loop_indices]
                turns = [c[0] for c in info if c and c[0] is not None]
                wrap = turns and max(turns) - min(turns) > .5                       # face à cheval sur le raccord du tour
                turns = [q + 1 if wrap and q < .5 else q for q in turns]
                for l, c in zip(face.loop_indices, info):
                    if not c: layer.data[l].uv = (0, 0); continue
                    q = sum(turns) / len(turns) if c[0] is None else c[0] + 1 if wrap and c[0] < .5 else c[0]
                    layer.data[l].uv = (q, c[2] + c[1] * .99)
        if name == 'fixe':
            for i in features + list(strap_faces):
                face = ob.data.polygons[i]
                outward = B(0, 0, 1)
                if i in strap_faces:
                    outward = Vector((face.center.x, face.center.y, 0))
                if face.normal.dot(outward) < 0:
                    face.flip()
            ob.data.update()
            # Formes de morphing du visage (mêmes sommets, positions différentes)
            if keys: ob.shape_key_add(name='Basis')
            for e, co in keys.items():
                assert len(co) == len(ob.data.vertices), (e, len(co), len(ob.data.vertices))
                key = ob.shape_key_add(name=e, from_mix=False)
                for i, c in enumerate(co):
                    key.data[i].co = c
            if keys: face_keys = ob.data.shape_keys.key_blocks
        if bands[name]:
            mesh = ob.data
            attrs = mesh.color_attributes
            attrs.remove(attrs['Col'])
            attr = attrs.new(name='Col', type='FLOAT_COLOR', domain='CORNER')
            for face in mesh.polygons:
                override = bands[name].get(face.index, {})
                for loop in face.loop_indices:
                    v = mesh.loops[loop].vertex_index
                    attr.data[loop].color = (*override.get(v, colors[v]), 1)
            attrs.active_color = attr
        ob.parent = root
        ob.location = B(*(pivot * .001))
        count = sum(len(f.vertices)-2 for f in ob.data.polygons)
        print(name, count, 'triangles')
        total += count
    print('PERSO triangles :', total)
    assert film or lunettes or total < 5000  # limite du CLAUDE.md (relevée le 20/12/2026) ; la variante à lunettes ne sert qu'aux vidéos
    export(root, ('cine' if film else 'perso') + ('_adulte' if adulte else '') + ('_fille' if fille else '') + ('_lunettes' if lunettes else '') + '.glb')

    if film: return
    # Studio de prévisualisation uniquement, après export.
    for mat in (body, fixed, tint):
        tree = mat.node_tree
        attr = tree.nodes.new('ShaderNodeVertexColor')
        attr.layer_name = 'Col'
        color = attr.outputs['Color']
        if mat == tint:
            player = tree.nodes.new('ShaderNodeMixRGB')
            player.blend_type = 'MULTIPLY'
            player.inputs[0].default_value = 1
            player.inputs[2].default_value = (1, 1, 1, 1)
            tree.links.new(color, player.inputs[1])
            color = player.outputs[0]
        tree.links.new(color, tree.nodes['Principled BSDF'].inputs['Base Color'])

    scene = bpy.context.scene
    scene.render.engine = 'CYCLES'
    scene.cycles.samples = 24
    scene.cycles.use_denoising = True
    scene.cycles.max_bounces = 3
    scene.render.resolution_x = scene.render.resolution_y = 720
    scene.render.resolution_percentage = 100
    scene.render.image_settings.file_format = 'PNG'
    scene.view_settings.view_transform = 'Khronos PBR Neutral'
    scene.world = bpy.data.worlds.new('Ciel')
    world = scene.world.node_tree
    sky = world.nodes['Background']
    sky_color = world.nodes.new('ShaderNodeMixRGB')
    sky_color.inputs[1].default_value = (.31, .29, .29, 1)
    sky_color.inputs[2].default_value = (*lin('9bdbfa'), 1)
    world.links.new(world.nodes.new('ShaderNodeLightPath').outputs['Is Camera Ray'], sky_color.inputs[0])
    world.links.new(sky_color.outputs[0], sky.inputs['Color'])

    bpy.ops.mesh.primitive_plane_add(size=200, location=(0, 0, -.001))
    floor = white_material('Fond')
    floor.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = (*lin('8eceec'), 1)
    bpy.context.object.data.materials.append(floor)
    target = B(0, .55 if adulte else .4, 0)
    for position, power, size in [((-1.4, 2.4, 1.8), 93, 2),
                                  ((1.8, 1.1, 1.5), 30, 2), ((.5, 1.6, -1.6), 70, 1.5)]:
        bpy.ops.object.light_add(type='AREA', location=B(*position))
        light = bpy.context.object
        light.rotation_euler = (target - light.location).to_track_quat('-Z', 'Y').to_euler()
        light.data.energy = power
        light.data.size = size

    bpy.ops.object.camera_add()
    cam = scene.camera = bpy.context.object
    cam.data.type = 'ORTHO'
    cam.data.ortho_scale = 1.25 if adulte else .98
    views = [('face', 0, 0), ('trois_quarts', 36, 35), ('rouge', 36, 35)] + ([('dos', 145, 20)] if fille else [])
    views += [('peur', 0, 0), ('cri', 0, 0), ('cligne', 0, 0)]   # aperçus des formes de morphing
    for view, az, el in views:
        for k in ('peur', 'cri', 'cligne'):
            face_keys[k].value = 1 if view == k else 0
        if view == 'rouge':
            player.inputs[2].default_value = (*lin('f02835'), 1)
        a, e = math.radians(az), math.radians(el)
        direction = B(math.sin(a)*math.cos(e), math.sin(e), math.cos(a)*math.cos(e))
        cam.location = target + direction * 4
        cam.rotation_euler = (-direction).to_track_quat('-Z', 'Y').to_euler()
        scene.render.filepath = os.path.join(os.path.dirname(os.path.abspath(__file__)),
                                             'preview', '' + ('adulte_' if adulte else '') + ('fille_' if fille else 'perso_') + view + '.png')
        bpy.ops.render.render(write_still=True)



def chalk(root, mat, pts, z, w=0.028, color='#f4f4ee'):
    """Trait de craie : baguettes fines reliant les points (x, y) au tableau (z fixe)."""
    for (x0, y0), (x1, y1) in zip(pts, pts[1:]):
        bar(root, mat, (x0, y0, z), (x1, y1, z), w, color)


def chalk_text(root, mat, text, x, y, z, size, color='#f4f4ee'):
    """Texte à la craie (police de Blender convertie en maillage), centré en (x, y), tourné vers +Z."""
    bpy.ops.object.text_add()
    ob = bpy.context.active_object
    ob.data.body = text
    ob.data.align_x, ob.data.align_y = 'CENTER', 'CENTER'
    ob.data.size = size
    ob.data.extrude = 0.004
    ob.data.offset = 0.004   # lettres un peu grasses, lisibles sur téléphone
    bpy.ops.object.convert(target='MESH')
    ob.rotation_euler = (math.radians(90), 0, 0)   # couché dans le plan du tableau, face à la classe
    ob.location = B(x, y, z)
    return finish(ob, root, mat, color)


def build_classroom():
    """Salle de classe anglaise (histoire de Tilly) : tableau noir face à +Z avec la leçon sur les tsunamis
    dessinée à la craie (mer normale -> mer qui se retire -> vague géante), fenêtres, affiches, bureau du prof.
    Pièce de 7 x 6,5 (x de -3,5 à 3,5 ; z de -3 à 3,5), plafond à 2,8."""
    reset()
    root = empty('classe')
    mat = white_material('classe', 0.85)
    H = 2.8
    # Parquet à lattes
    def planks(p, f):
        k = int(math.floor((f.center.x + 10) / 0.36)) % 3
        return mix(lin('#a8683a'), lin('#c98a52'), (0.25, 0.6, 0.95)[k])
    part(root, mat, 'box', (7.2, 0.1, 6.8), (0, -0.05, 0.25), planks, 0)
    # Murs : crème en haut, soubassement vert d'école
    wall = lambda p, f: lin('#f4e6c4') if p.y > 0.95 else (lin('#3f8f7d') if p.y < 0.9 else lin('#fff7e0'))
    part(root, mat, 'box', (7.4, H, 0.15), (0, H / 2, -3.08), wall, 0)          # mur du tableau
    part(root, mat, 'box', (7.4, H, 0.15), (0, H / 2, 3.58), wall, 0)           # mur du fond
    part(root, mat, 'box', (0.15, H, 6.8), (-3.58, H / 2, 0.25), wall, 0)       # mur des fenêtres
    part(root, mat, 'box', (0.15, H, 6.8), (3.58, H / 2, 0.25), wall, 0)        # mur des affiches
    part(root, mat, 'box', (7.4, 0.12, 6.8), (0, H + 0.06, 0.25), '#fbf8f0', 0)  # plafond
    for z in (-1.2, 1.6):                                                        # néons
        part(root, mat, 'box', (2.2, 0.05, 0.3), (0, H - 0.03, z), '#ffffff', 0.01)
    # Fenêtres (ciel gris-bleu d'Angleterre) sur le mur de gauche
    sky = lambda p, f: mix(lin('#9fc4dc'), lin('#e3eef5'), smooth(1.0, 2.3, p.y))
    for z in (-1.6, 0.4, 2.4):
        part(root, mat, 'box', (0.06, 1.3, 1.4), (-3.48, 1.65, z), '#ffffff', 0.02)     # cadre
        part(root, mat, 'box', (0.06, 1.16, 1.26), (-3.46, 1.65, z), sky, 0)            # vitre
        part(root, mat, 'box', (0.07, 1.16, 0.05), (-3.44, 1.65, z), '#ffffff', 0)       # croisillons
        part(root, mat, 'box', (0.07, 0.05, 1.26), (-3.44, 1.65, z), '#ffffff', 0)
        part(root, mat, 'box', (0.18, 0.05, 1.5), (-3.42, 0.98, z), '#ffffff', 0.01)     # rebord
    # Affiches : carte du monde et alphabet coloré, tableau de liège au fond
    part(root, mat, 'box', (0.04, 1.0, 1.6), (3.48, 1.7, -1.0), '#2e7fd1', 0.01)
    for (dz, dy, sz, sy) in [(-0.45, 0.15, 0.4, 0.35), (0.05, 0.2, 0.3, 0.45), (0.45, -0.05, 0.35, 0.3), (0.1, -0.3, 0.2, 0.15)]:
        part(root, mat, 'sphere', (0.03, sy, sz), (3.46, 1.7 + dy, -1.0 + dz), '#57c25a', sides=12)   # continents
    for i, c in enumerate(['#ff5a5a', '#ffb020', '#39c46b', '#3fa7ff', '#a259ff']):
        part(root, mat, 'box', (0.04, 0.32, 0.32), (3.48, 2.2, 0.9 + i * 0.4), c, 0.02)
    part(root, mat, 'box', (2.6, 1.0, 0.04), (0.5, 1.7, 3.48), '#c8955a', 0.02)
    for i, c in enumerate(['#ffffff', '#ffe36b', '#9fe0ff', '#ffb3c6']):
        part(root, mat, 'box', (0.4, 0.5, 0.02), (-0.4 + i * 0.6, 1.7 + (i % 2) * 0.1, 3.45), c, 0)
    # Tableau noir (vert ardoise) dans son cadre de bois, rebord à craies
    part(root, mat, 'box', (3.8, 1.6, 0.06), (0, 1.6, -2.99), '#8a4f25', 0.02)
    part(root, mat, 'box', (3.6, 1.4, 0.05), (0, 1.6, -2.96), lambda p, f: mix(lin('#1d3a2e'), lin('#2c5a45'), smooth(0.9, 2.3, p.y)), 0)
    part(root, mat, 'box', (3.6, 0.04, 0.12), (0, 0.9, -2.9), '#8a4f25', 0.01)
    part(root, mat, 'box', (0.12, 0.03, 0.03), (0.8, 0.935, -2.88), '#ffffff', 0.008)
    part(root, mat, 'box', (0.18, 0.06, 0.08), (-1.2, 0.95, -2.88), '#3a6fd8', 0.01)   # brosse
    # Leçon à la craie : 3 cases numérotées et légendées, lisibles une par une pendant le travelling
    zc = -2.925
    rnd = random.Random(7)
    def line(pts, w=0.03, col='#f4f4ee', jitter=0.006):
        """Trait de craie légèrement tremblé (fait main)."""
        pts = [(x + rnd.uniform(-jitter, jitter), y + rnd.uniform(-jitter, jitter)) for x, y in pts]
        chalk(root, mat, pts, zc, w, col)
    def circle(cx, cy, r, w=0.026, col='#f4f4ee', n=14, ry=None):
        line([(cx + r * math.cos(a), cy + (ry or r) * math.sin(a)) for a in [k * math.tau / n for k in range(n + 1)]], w, col, 0.003)
    def person(x, y, h=0.22, run=False, col='#ffffff'):
        """Bonhomme bâton : tête ronde, corps, bras, jambes (écartées s'il court)."""
        circle(x, y + h * 0.86, h * 0.14, 0.024, col, 10)
        line([(x, y + h * 0.72), (x + (0.03 if run else 0), y + h * 0.35)], 0.026, col, 0.002)
        if run:
            line([(x - 0.07, y + h * 0.45), (x, y + h * 0.62), (x + 0.08, y + h * 0.7)], 0.024, col, 0.002)
            line([(x - 0.08, y), (x + 0.03, y + h * 0.35), (x + 0.1, y + 0.02)], 0.024, col, 0.002)
        else:
            line([(x - 0.08, y + h * 0.5), (x, y + h * 0.62), (x + 0.08, y + h * 0.5)], 0.024, col, 0.002)
            line([(x - 0.06, y), (x, y + h * 0.35), (x + 0.06, y)], 0.024, col, 0.002)
    def fish(x, y, s=1.0, col='#ffe36b', flip=False):
        d = -1 if flip else 1
        circle(x, y, 0.06 * s, 0.02, col, 14, ry=0.032 * s)                                     # corps ovale
        line([(x - d * 0.055 * s, y), (x - d * 0.11 * s, y + 0.035 * s), (x - d * 0.11 * s, y - 0.035 * s), (x - d * 0.055 * s, y)], 0.02, col, 0.001)  # queue
        circle(x + d * 0.03 * s, y + 0.008 * s, 0.007 * s, 0.012, col, 6)                        # œil
    def palm(x, y):
        line([(x, y), (x + 0.02, y + 0.12), (x + 0.05, y + 0.25)], 0.03, '#c98a52', 0.002)
        tx, ty = x + 0.05, y + 0.25
        for a in (0.3, 1.2, 2.0, 2.8):
            line([(tx, ty), (tx + 0.09 * math.cos(a), ty + 0.05 + 0.03 * math.sin(a)), (tx + 0.15 * math.cos(a), ty - 0.02 + 0.05 * math.sin(a))], 0.026, '#7fe08a', 0.002)
    def sun(x, y):
        circle(x, y, 0.05, 0.024, '#ffe36b', 12)
        for a in [k * math.tau / 8 for k in range(8)]:
            line([(x + 0.075 * math.cos(a), y + 0.075 * math.sin(a)), (x + 0.11 * math.cos(a), y + 0.11 * math.sin(a))], 0.018, '#ffe36b', 0.001)
    blue, pink = '#8fd8ff', '#ff8fa3'
    y0 = 1.0                                    # bas des cases
    ground = lambda u: 0.18 + 0.12 * max(0, u + 0.1) + 0.25 * max(0, u - 0.1) ** 1.2   # plage qui monte vers la terre (droite)
    for i, cx in enumerate((-1.18, 0, 1.18)):
        P = lambda u, v: (cx + u, y0 + v)
        line([P(-0.53, 0), P(0.53, 0), P(0.53, 0.9), P(-0.53, 0.9), P(-0.53, 0)], 0.018, '#d8d8d0', 0.002)   # cadre
        circle(*P(-0.45, 0.82), 0.045, 0.02, '#ffffff', 12)
        chalk_text(root, mat, str(i + 1), *P(-0.45, 0.818), zc, 0.07)                                          # numéro
        chalk_text(root, mat, ('MER CALME', 'LA MER SE RETIRE', 'VAGUE GÉANTE !')[i], *P(0.06, 0.82), zc, 0.075,
                   ('#ffffff', '#ffe36b', pink)[i])
        line([P(u, ground(u)) for u in [k / 10 - 0.5 for k in range(11)]], 0.03, '#f0e0b0')                     # plage
        if i < 2:
            palm(*P(0.36, ground(0.36)))
        if i == 0:     # 1. mer calme : vagues, poissons qui nagent, soleil, bonhomme sur la plage
            sun(*P(-0.3, 0.62))
            sea = 0.34
            line([P(-0.5 + k * 0.05, sea + 0.015 * math.sin(k * 2.2)) for k in range(9)], 0.026, blue, 0.002)
            for k in range(4):                                                                                   # hachures de l'eau (près du bord)
                u = -0.08 - k * 0.07
                line([P(u, ground(u) + 0.02), P(u + 0.03, sea - 0.035)], 0.014, blue, 0.002)
            fish(*P(-0.38, 0.25), 1.1, flip=True)
            person(*P(0.15, ground(0.15)))
        elif i == 1:   # 2. la mer se retire : poissons échoués, grosse flèche, bonhomme étonné
            line([P(-0.5, 0.15), P(-0.45, 0.165), P(-0.4, 0.15)], 0.026, blue, 0.002)
            for u, f in ((-0.39, True), (-0.15, False), (0.07, True)):
                fish(*P(u, ground(u) + 0.04), 0.95, flip=f)
            line([P(0.15, 0.55), P(-0.35, 0.55)], 0.034, pink, 0.003)                                            # flèche : l'eau recule
            line([P(-0.25, 0.62), P(-0.35, 0.55), P(-0.25, 0.48)], 0.034, pink, 0.003)
            person(*P(0.25, ground(0.25)))
            chalk_text(root, mat, '!', *P(0.34, ground(0.25) + 0.3), zc, 0.1, pink)
        else:          # 3. la vague géante : rouleau hachuré avec écume, le bonhomme s'enfuit
            crest = [(-0.5, 0.17), (-0.46, 0.33), (-0.4, 0.48), (-0.32, 0.6), (-0.2, 0.67), (-0.08, 0.67),
                     (0.0, 0.62), (0.02, 0.56), (-0.03, 0.51), (-0.09, 0.52)]
            line([P(u, v) for u, v in crest], 0.036, blue, 0.002)
            for k in range(7):                                                                                   # hachures du rouleau
                u = -0.48 + k * 0.06
                top = 0.17 + 0.5 * math.sin(min(1, (u + 0.5) / 0.35) * math.pi / 2)
                line([P(u, 0.19), P(u + 0.05, min(top, 0.63) - 0.03)], 0.016, blue, 0.002)
            for u, v in ((-0.14, 0.71), (-0.04, 0.7), (0.05, 0.66), (-0.25, 0.7)):                                # écume
                circle(*P(u, v), 0.016, 0.014, '#ffffff', 8)
            person(*P(0.16, ground(0.16)), run=True)
            line([P(0.24, 0.48), P(0.44, 0.48)], 0.03, pink, 0.002)
            line([P(0.39, 0.53), P(0.44, 0.48), P(0.39, 0.43)], 0.03, pink, 0.002)
            chalk_text(root, mat, 'COURS !', *P(0.3, 0.6), zc, 0.08, pink)
        if i < 2:      # grosse flèche vers la case suivante
            line([P(0.56, 0.45), P(0.63, 0.45)], 0.03, '#ffffff', 0.001)
            line([P(0.6, 0.49), P(0.64, 0.45), P(0.6, 0.41)], 0.03, '#ffffff', 0.001)
    chalk_text(root, mat, 'TSUNAMI : LES SIGNES', 0, 2.13, zc, 0.22)
    # Bureau du prof, avec livres, pomme et globe
    part(root, mat, 'box', (1.5, 0.08, 0.75), (2.0, 0.72, -2.1), '#9a5a2b', 0.02)
    part(root, mat, 'box', (1.4, 0.66, 0.06), (2.0, 0.36, -1.75), '#8a4f25', 0.02)
    for x in (1.3, 2.7):
        part(root, mat, 'box', (0.08, 0.7, 0.7), (x, 0.35, -2.1), '#8a4f25', 0.02)
    for i, c in enumerate(['#d84a4a', '#3a6fd8', '#f0b429']):
        part(root, mat, 'box', (0.34, 0.07, 0.25), (2.45, 0.8 + i * 0.07, -2.2), c, 0.015)
    part(root, mat, 'sphere', (0.12, 0.12, 0.12), (1.6, 0.82, -2.0), '#e8332e', sides=16)
    part(root, mat, 'cyl', (0.02, 0.05, 0.02), (1.6, 0.92, -2.0), '#6b3d1f', 0, sides=6)
    part(root, mat, 'cyl', (0.16, 0.04, 0.16), (2.1, 0.78, -2.3), '#8a4f25', 0.01, sides=16)
    part(root, mat, 'sphere', (0.32, 0.32, 0.32), (2.1, 1.0, -2.3), '#2e7fd1', sides=24)
    for dx, dy, dz in ((0.08, 0.07, 0.1), (-0.06, -0.05, 0.12)):
        part(root, mat, 'sphere', (0.12, 0.1, 0.06), (2.1 + dx, 1.0 + dy, -2.3 + dz + 0.05), '#57c25a', sides=10)
    export(root, 'classe.glb')


def build_desk():
    """Pupitre d'élève et sa chaise (l'élève regarde vers -Z, la chaise est derrière le pupitre, en +Z)."""
    reset()
    root = empty('pupitre')
    mat = white_material('pupitre', 0.8)
    wood, metal = shade('#e0a86a', '#c58a4c', 0.4, 0.46), '#5b6b7a'
    part(root, mat, 'box', (0.82, 0.05, 0.5), (0, 0.44, 0), wood, 0.02)
    for x in (-0.36, 0.36):
        for z in (-0.2, 0.2):
            part(root, mat, 'cyl', (0.035, 0.44, 0.035), (x, 0.22, z), metal, 0, sides=8)
    part(root, mat, 'box', (0.4, 0.04, 0.3), (-0.15, 0.48, -0.02), '#e6dfcc', 0.01)     # cahier ouvert (pas blanc pur : il brillerait)
    part(root, mat, 'box', (0.02, 0.01, 0.3), (-0.15, 0.5, -0.02), '#9fb8d8', 0)
    part(root, mat, 'cyl', (0.015, 0.16, 0.015), (0.15, 0.475, 0), '#ffb020', 0, rot=(0, 0.6, 1.5708), sides=6)  # crayon
    # Chaise
    part(root, mat, 'box', (0.42, 0.04, 0.38), (0, 0.24, 0.42), '#2f8fd6', 0.015)
    part(root, mat, 'box', (0.42, 0.26, 0.04), (0, 0.46, 0.62), '#2f8fd6', 0.015, rot=(-0.12, 0, 0))
    for x in (-0.18, 0.18):
        for z in (0.26, 0.58):
            part(root, mat, 'cyl', (0.025, 0.24, 0.025), (x, 0.12, z), metal, 0, sides=8)
    export(root, 'pupitre.glb')

# ---------------------------------------------------------------- Requin
def build_shark():
    """Requin de dessin animé, lisible de loin sur un téléphone : dos bleu soutenu, ventre blanc,
    grande gueule rouge pleine de dents, yeux méchants sous des sourcils froncés, aileron entaillé.
    Nez vers +Z, comme dans le jeu. Deux objets :
      'corps'    : corps, nageoires, yeux, dents du haut (le jeu fait onduler la queue en code)
      'machoire' : mâchoire du bas et ses dents, pivot sur la charnière (le jeu l'ouvre autour de X)."""
    reset()
    root = empty('requin')
    Z0, Z1 = -1.18, 1.14            # bout du pédoncule (devant la queue), bout du museau
    YM, ZH, ZC = -.12, .42, .97     # ligne de la gueule, charnière de la mâchoire, menton
    NA = 48                         # sommets autour du corps (multiple de 4 : flancs symétriques)
    # Couleurs vives : l'éclairage du jeu (tone mapping ACES) assombrit beaucoup les bleus foncés
    back, side, belly = lin('#2f74d8'), lin('#4fa8f7'), lin('#f4f8fc')
    fin_tip = lin('#2159b0')
    palate, throat = lin('#a3142f'), lin('#4a0615')
    tongue, tongue_edge = lin('#ef6a80'), lin('#b3203b')
    tooth, gum = lin('#ffffff'), lin('#f3e6cf')
    ink, brow, gill = lin('#0a0d16'), lin('#0d2244'), lin('#1b4d93')
    white = lin('#ffffff')
    parts = {'corps': ([], [], []), 'machoire': ([], [], [])}

    def grid(name, rings, colors):
        """Relie des anneaux fermés successifs (un anneau d'un seul point = pôle)."""
        verts, faces, cols = parts[name]
        prev = None
        for ring, ring_cols in zip(rings, colors):
            idx = list(range(len(verts), len(verts) + len(ring)))
            verts.extend(ring)
            cols.extend(ring_cols)
            if prev:
                n = max(len(prev), len(idx))
                for j in range(n):
                    k = (j + 1) % n
                    if len(prev) == 1:
                        faces.append((prev[0], idx[j], idx[k]))
                    elif len(idx) == 1:
                        faces.append((prev[j], idx[0], prev[k]))
                    else:
                        faces.append((prev[j], idx[j], idx[k], prev[k]))
            prev = idx

    # --- Forme du corps : coupe elliptique (plus bombée sur le dos que sous le ventre)
    def section(z):
        """Demi-largeur, demi-hauteurs dessus / dessous et centre (y) de la coupe en z."""
        t = max(0.0, (.45 - z) / (.45 - Z0))                  # 0 au milieu -> 1 au bout de la queue
        u = min(1.0, max(0.0, (z - .45) / (Z1 - .45)))        # 0 au milieu -> 1 au bout du museau
        k = (1 - .86 * t ** 1.7) * math.sqrt(max(0.0, 1 - u * u))
        return .48 * k, .43 * k, .36 * k, .06 * t - .07 * smooth(.55, Z1, z)

    def surf(z, a):
        rx, ryt, ryb, cy = section(z)
        return Vector((rx * math.cos(a), cy + (ryt if math.sin(a) > 0 else ryb) * math.sin(a), z))

    def normal(z, a):
        e = 1e-3
        n = (surf(z, a + e) - surf(z, a - e)).cross(surf(z + e, a) - surf(z - e, a)).normalized()
        return n if n.dot(Vector((math.cos(a), math.sin(a), 0))) > 0 else -n

    def skin(z, a):
        """Dos bleu foncé, flancs bleu vif, ventre blanc. La limite ventre / flanc tombe entre deux
        rangées de sommets (-7,5° et -15°) : un trait net tout le long du corps, sans dents de scie."""
        s = math.sin(a)
        return mix(belly, mix(side, back, smooth(-.1, .85, s)), smooth(-.21, -.19, s))

    def lip(z):
        """Demi-largeur du corps sur la ligne de la gueule."""
        rx, _, ryb, cy = section(z)
        return rx * math.sqrt(max(0.0, 1 - ((YM - cy) / max(ryb, 1e-3)) ** 2))

    # --- Corps, du bout de la queue au museau. Dans la gueule, le dessous est rabattu sur la
    # ligne de la gueule (palais rouge) ; la mâchoire, objet à part, comble le reste.
    zs = [Z0 + (.9 - Z0) * i / 96 for i in range(97)]
    zs += [.9 + (Z1 - .9) * math.sin(math.pi / 2 * i / 12) for i in range(1, 12)]
    zs = sorted([z for z in zs if abs(z - ZH) > .015] + [ZH, ZH + .01])
    rings, cols = [[Vector((0, section(Z0)[3], Z0 - .03))]], [[back]]
    for z in zs:
        k = 1 - smooth(.88, 1.02, z) if z > ZH else 0.0
        red = k * (1 - smooth(ZC - .08, ZC, z))     # le palais n'est rouge que là où la mâchoire le couvre
        ring, rc = [], []
        for j in range(NA):
            a = math.tau * j / NA
            p, c = surf(z, a), skin(z, a)
            if p.y < YM and k > 0:
                p.y += (YM - p.y) * k
                c = mix(c, mix(throat, palate, smooth(ZH, ZH + .3, z)), red)
            ring.append(p)
            rc.append(c)
        rings.append(ring)
        cols.append(rc)
    rings.append([Vector((0, section(Z1)[3], Z1))])
    cols.append([back])
    grid('corps', rings, cols)

    def ellipsoid(name, c, ax, ay, az, color, nu=18, nv=10):
        rings, cols = [], []
        for i in range(nv + 1):
            th = math.pi * i / nv
            n = nu if 0 < i < nv else 1
            ring = [c + ax * (math.sin(th) * math.cos(math.tau * j / n))
                    + ay * (math.sin(th) * math.sin(math.tau * j / n)) + az * math.cos(th) for j in range(n)]
            rings.append(ring)
            cols.append([color(p) for p in ring] if callable(color) else [color] * n)
        grid(name, rings, cols)

    # Fond de la gorge : visible quand la gueule s'ouvre, caché dans la mâchoire sinon
    ellipsoid('corps', Vector((0, YM - .02, ZH + .08)), Vector((.27, 0, 0)), Vector((0, .17, 0)),
              Vector((0, 0, .2)), throat)

    # --- Dents : triangles blancs aplatis le long d'un U, plus grandes devant
    def tooth_at(name, base, down, along, length, width):
        across = down.cross(along).normalized()
        def ring(c, r):
            return [c + along * (r * math.cos(math.tau * j / 6)) + across * (r * .42 * math.sin(math.tau * j / 6))
                    for j in range(6)]
        grid(name, [[base - down * width * .4], ring(base, width), ring(base + down * length * .5, width * .55),
                    [base + down * length]], [[gum], [gum] * 6, [tooth] * 6, [tooth]])

    def tooth_row(name, zc, A, Bz, phi_max, count, y, down, l_front, l_back):
        for i in range(count):
            phi = phi_max * (2 * i / (count - 1) - 1)
            pos = Vector((A * math.sin(phi), y, zc + Bz * math.cos(phi)))
            along = Vector((A * math.cos(phi), 0, -Bz * math.sin(phi))).normalized()
            tooth_at(name, pos, down, along, l_back + (l_front - l_back) * (1 - abs(phi) / phi_max), .042)

    tooth_row('corps', ZH + .13, .36, .38, math.radians(105), 15, YM + .012, Vector((0, -1, 0)), .12, .075)

    # --- Mâchoire du bas : même coupe que le corps sous la ligne de la gueule, langue rose dessus,
    # menton arrondi. Les sommets du dessus sont répartis sur la largeur de la gueule (pas de pli).
    jr, jc = [], []
    rx0, _, ryb0, cy0 = section(ZH)
    jr.append([Vector((0, (YM + cy0 - ryb0) / 2, ZH - .004))])
    jc.append([belly])
    for i in range(41):
        z = ZH + (ZC - .004 - ZH) * i / 40
        q = math.sqrt(max(0.0, 1 - ((z - .78) / (ZC - .78)) ** 2)) if z > .78 else 1.0
        _, _, ryb, cy = section(z)
        half = max(lip(z), 1e-3)
        ac = math.asin(max(-1.0, min(1.0, (YM - cy) / max(ryb, 1e-3))))   # angle où le corps croise la gueule
        ring, rc = [], []
        for j in range(NA):
            a = math.tau * j / NA
            p, c = surf(z, a), skin(z, a)
            if p.y >= YM:
                aa = (a + math.pi / 2) % math.tau - math.pi / 2           # angle dans [-pi/2, 3pi/2)
                f = (aa - ac) / (math.pi - 2 * ac)
                p = Vector((half * math.cos(math.pi * max(0.0, min(1.0, f))), YM, z))
                c = mix(tongue, tongue_edge, smooth(.5, 1, abs(p.x) / half))
            ring.append(Vector((p.x * q, YM + (p.y - YM) * q, z)))
            rc.append(c)
        jr.append(ring)
        jc.append(rc)
    jr.append([Vector((0, YM - .01, ZC))])
    jc.append([belly])
    grid('machoire', jr, jc)
    tooth_row('machoire', ZH + .13, .30, .33, math.radians(100), 13, YM - .012, Vector((0, 1, 0)), .095, .065)

    # --- Nageoires : profil épais à la base, fin à la pointe ; « le » / « te » = bords avant / arrière
    def fin(base, D, C, length, le, te, thick, col_base, col_tip, col_under=None, n=16, m=14):
        T = D.cross(C).normalized()
        if T.y < 0:
            T = -T
        rings, cols = [], []
        for i in range(n + 1):
            h = i / n
            o = base + D * (-.06 + (length + .06) * h)    # la base s'enfonce un peu dans le corps
            c0, c1 = te(h), le(h)
            col = mix(col_base, col_tip, smooth(.15, 1, h))
            if i == 0:
                rings.append([o + C * ((c0 + c1) / 2)])
                cols.append([col])
            if i == n:
                rings.append([o + C * c0])
                cols.append([col_tip])
                break
            ring, rc = [], []
            for j in range(m):
                u = math.tau * j / m
                ring.append(o + C * ((c0 + c1) / 2 + (c1 - c0) / 2 * math.cos(u)) + T * (thick(h) * math.sin(u)))
                rc.append(mix(col_under, col, smooth(-.3, .3, math.sin(u))) if col_under else col)
            rings.append(ring)
            cols.append(rc)
        grid('corps', rings, cols)

    X, Y, Zv = Vector((1, 0, 0)), Vector((0, 1, 0)), Vector((0, 0, 1))
    # Aileron dorsal : grand, recourbé, avec une entaille sur le bord arrière
    fin(Vector((0, .36, 0)), Y, Zv, .74,
        lambda h: .45 - .72 * h ** 1.15,
        lambda h: -.08 - .19 * h ** 1.6 + .06 * math.exp(-((h - .42) / .07) ** 2),
        lambda h: .065 * (1 - .78 * h) + .008, back, fin_tip)
    # Petit deuxième aileron et nageoire anale
    fin(Vector((0, .24, 0)), Y, Zv, .15, lambda h: -.62 - .16 * h, lambda h: -.8 + .02 * h,
        lambda h: .025 * (1 - .7 * h) + .005, back, fin_tip)
    fin(Vector((0, -.1, 0)), -Y, Zv, .13, lambda h: -.68 - .15 * h, lambda h: -.84 + .01 * h,
        lambda h: .025 * (1 - .7 * h) + .005, side, back)
    for s in (-1, 1):
        # Nageoires pectorales : larges, en arrière, bleues dessus et blanches dessous
        fin(Vector((s * .38, -.17, 0)), Vector((s * .85, -.5, 0)).normalized(), Zv, .62,
            lambda h: .5 - .55 * h, lambda h: .2 - .25 * h ** .6,
            lambda h: .045 * (1 - .75 * h) + .006, side, back, belly)
        # Nageoires pelviennes
        fin(Vector((s * .17, -.14, 0)), Vector((s * .55, -.83, 0)).normalized(), Zv, .2,
            lambda h: -.4 - .2 * h, lambda h: -.6 + 0 * h,
            lambda h: .03 * (1 - .7 * h) + .005, side, back, belly)
    # Queue en croissant (le lobe du haut plus grand)
    tail = Vector((0, .06, -1.1))
    fin(tail, Vector((0, .78, -.62)).normalized(), Vector((0, .62, .78)).normalized(), .8,
        lambda h: .17 - .28 * h ** 1.25, lambda h: -.19 + .08 * h,
        lambda h: .05 * (1 - .8 * h) + .007, back, fin_tip)
    fin(tail, Vector((0, -.6, -.8)).normalized(), Vector((0, -.8, .6)).normalized(), .52,
        lambda h: .14 - .22 * h ** 1.25, lambda h: -.16 + .08 * h,
        lambda h: .045 * (1 - .8 * h) + .007, back, fin_tip)

    # --- Reliefs posés sur la peau : sourcils froncés, fentes des branchies
    def tube_along(pts, radii, color, sides=8):
        rings = [[pts[0]]]
        for i, p in enumerate(pts):
            t = (pts[min(i + 1, len(pts) - 1)] - pts[max(i - 1, 0)]).normalized()
            a = t.cross(Y)
            if a.length < 1e-3:
                a = t.cross(X)
            a.normalize()
            b = t.cross(a).normalized()
            rings.append([p + (a * math.cos(math.tau * j / sides) + b * math.sin(math.tau * j / sides)) * radii[i]
                          for j in range(sides)])
        rings.append([pts[-1]])
        grid('corps', rings, [[color] * len(r) for r in rings])

    def mirror(a, s):
        return a if s > 0 else math.pi - a

    for s in (-1, 1):
        # Œil : gros globe blanc bombé, pupille noire tournée vers l'avant, petit reflet
        ze, ae = .64, math.radians(38)
        a = mirror(ae, s)
        p, n = surf(ze, a), normal(ze, a)
        f = n.cross(Y).normalized()
        f = f if f.z > 0 else -f                          # tangente vers l'avant
        up = n.cross(f).normalized()
        up = up if up.y > 0 else -up
        center = p - n * .03
        ellipsoid('corps', center, f * .12, up * .11, n * .08,
                  lambda q: mix(white, lin('#c8d2e2'), smooth(.35, 1, 1 - (q - center).normalized().dot(n))))
        look = (n * .55 + f * .75).normalized()
        pf = (f - look * f.dot(look)).normalized()
        pu = look.cross(pf).normalized()
        pu = pu if pu.y > 0 else -pu
        pupil = center + look * .088
        ellipsoid('corps', pupil, pf * .046, pu * .06, look * .025, ink, nu=14, nv=8)
        ellipsoid('corps', pupil + pu * .022 + look * .022, pf * .014, pu * .014, look * .01, white, nu=8, nv=5)
        # Sourcil épais, plus bas vers l'avant : regard méchant
        pts, radii = [], []
        for i in range(9):
            v = i / 8
            ab = mirror(ae + math.radians(24 - 13 * v), s)
            z = .54 + .22 * v
            pts.append(surf(z, ab) + normal(z, ab) * .012)
            radii.append(.034 * math.sin(math.pi * v) ** .5 + .006)
        tube_along(pts, radii, brow)
        # Trois fentes de branchies derrière la tête
        for zg in (.2, .11, .02):
            pts, radii = [], []
            for i in range(9):
                v = i / 8
                ag = mirror(-.35 + .8 * v, s)
                pts.append(surf(zg - .03 * math.sin(math.pi * v), ag))
                radii.append(.016 * math.sin(math.pi * v) ** .6 + .004)
            tube_along(pts, radii, gill)

    mat = white_material('requin', rough=.45)
    objects = {}
    for name, pivot in (('corps', Vector((0, 0, 0))), ('machoire', Vector((0, YM, ZH)))):
        verts, faces, colors = parts[name]
        ob = make_object(name, [B(*(p - pivot)) for p in verts], faces, colors, mat)
        fix_normals(ob)
        ob.parent = root
        ob.location = B(*pivot)
        objects[name] = ob
        print(name, sum(len(f.vertices) - 2 for f in ob.data.polygons), 'triangles')
    export(root, 'requin.glb')
    if '--apercu' in sys.argv:
        preview_shark(mat, objects['machoire'])


def preview_shark(mat, jaw):
    """Images de contrôle (tools/blender/preview/requin_*.png), gueule ouverte, après l'export."""
    tree = mat.node_tree
    attr = tree.nodes.new('ShaderNodeVertexColor')
    attr.layer_name = 'Col'
    tree.links.new(attr.outputs['Color'], tree.nodes['Principled BSDF'].inputs['Base Color'])
    jaw.rotation_euler.x = .55
    scene = bpy.context.scene
    scene.render.engine = 'CYCLES'
    scene.cycles.samples = 24
    scene.cycles.use_denoising = True
    scene.render.resolution_x = scene.render.resolution_y = 640
    scene.render.image_settings.file_format = 'PNG'
    scene.view_settings.view_transform = 'Khronos PBR Neutral'
    scene.world = bpy.data.worlds.new('Ciel')
    scene.world.node_tree.nodes['Background'].inputs['Color'].default_value = (*lin('9bdbfa'), 1)
    scene.world.node_tree.nodes['Background'].inputs['Strength'].default_value = .6
    bpy.ops.mesh.primitive_plane_add(size=200, location=B(0, -1.2, 0))
    floor = white_material('Sable')
    floor.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = (*lin('e8cf96'), 1)
    bpy.context.object.data.materials.append(floor)
    target = B(0, .05, -.25)
    bpy.ops.object.light_add(type='SUN', location=B(0, 5, 0))
    sun = bpy.context.object
    sun.rotation_euler = (B(-.4, -1, -.6)).to_track_quat('-Z', 'Y').to_euler()
    sun.data.energy = 3.5
    bpy.ops.object.camera_add()
    cam = scene.camera = bpy.context.object
    cam.data.type = 'ORTHO'
    cam.data.ortho_scale = 3.4
    for view, az, el in [('profil', 90, 8), ('face', 35, 18), ('jeu', 25, 52)]:
        a, e = math.radians(az), math.radians(el)
        direction = B(math.sin(a) * math.cos(e), math.sin(e), math.cos(a) * math.cos(e))
        cam.location = target + direction * 8
        cam.rotation_euler = (-direction).to_track_quat('-Z', 'Y').to_euler()
        scene.render.filepath = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'preview', 'requin_' + view + '.png')
        bpy.ops.render.render(write_still=True)



# ---------------------------------------------------------------- Plage de l'hôtel (vidéos)
# Décor des vidéos TikTok (histoire de Tilly Smith, Phuket 2004) : hôtel thaï, parasols,
# transats, bateau à longue queue, colline de jungle. Même style lisse : formes simples
# aux arêtes arrondies (biseau), ombrage lisse, couleurs saturées en couleurs de sommets.

def paint(ob, fn):
    """Couleur par coin de face. fn(position Three.js du sommet, face) -> couleur linéaire."""
    me = ob.data
    attr = me.color_attributes.new(name='Col', type='FLOAT_COLOR', domain='CORNER')
    for poly in me.polygons:
        for li in poly.loop_indices:
            w = ob.matrix_world @ me.vertices[me.loops[li].vertex_index].co
            attr.data[li].color = (*fn(Vector((w.x, w.z, -w.y)), poly), 1)
    me.color_attributes.active_color = attr


def finish(ob, root, mat, color, bevel=0.0, segs=3):
    """Biseau (arêtes arrondies), couleurs, ombrage lisse, rattache au modèle."""
    bpy.context.view_layer.objects.active = ob
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    if bevel:
        m = ob.modifiers.new('biseau', 'BEVEL')
        m.width, m.segments, m.limit_method = bevel, segs, 'ANGLE'
        bpy.ops.object.modifier_apply(modifier='biseau')
    if isinstance(color, str):
        c = lin(color)
        color = lambda p, f: c
    paint(ob, color)
    ob.data.materials.append(mat)
    for poly in ob.data.polygons:
        poly.use_smooth = True
    ob.modifiers.new('normales', 'WEIGHTED_NORMAL').keep_sharp = True
    ob.parent = root
    return ob


def part(root, mat, kind, size, loc, color, bevel=0.04, rot=(0, 0, 0), sides=24):
    """Forme simple en coordonnées Three.js : size (x, y, z), loc (x, y, z), rot (x, y, z) en radians."""
    if kind == 'box':
        bpy.ops.mesh.primitive_cube_add(size=1)
    elif kind == 'cyl':
        bpy.ops.mesh.primitive_cylinder_add(vertices=sides, radius=0.5, depth=1)
    elif kind == 'cone':
        bpy.ops.mesh.primitive_cone_add(vertices=sides, radius1=0.5, radius2=0, depth=1)
    else:
        bpy.ops.mesh.primitive_uv_sphere_add(segments=sides, ring_count=max(6, sides // 2), radius=0.5)
    ob = bpy.context.active_object
    ob.scale = (size[0], size[2], size[1])
    ob.rotation_euler = (rot[0], -rot[2], rot[1])
    ob.location = B(*loc)
    return finish(ob, root, mat, color, bevel if kind in ('box', 'cyl') else 0)


def shade(top, bottom, y0, y1):
    """Dégradé vertical (plus sombre en bas), comme le reste du jeu."""
    a, b = lin(top), lin(bottom)
    return lambda p, f: mix(b, a, smooth(y0, y1, p.y))


def bar(root, mat, p0, p1, w, color):
    """Baguette de section carrée w entre deux points Three.js (bordures, rives)."""
    b0, b1 = B(*p0), B(*p1)
    d = b1 - b0
    bpy.ops.mesh.primitive_cube_add(size=1)
    ob = bpy.context.active_object
    ob.scale = (w, w, d.length + w)
    ob.rotation_mode = 'QUATERNION'
    ob.rotation_quaternion = Vector((0, 0, 1)).rotation_difference(d.normalized())
    ob.location = (b0 + b1) / 2
    return finish(ob, root, mat, color, bevel=w * 0.3, segs=2)


def roof(root, mat, length, depth, y0, height, over, color_fn):
    """Toit thaï à deux pans très pentus, avec avancées (débords) et pignons."""
    hl, hd = length / 2 + over, depth / 2 + over
    t = 0.12  # épaisseur du toit
    pts = [(-hl, y0, hd), (hl, y0, hd), (hl, y0 + height, 0), (-hl, y0 + height, 0),
           (-hl, y0, -hd), (hl, y0, -hd)]
    inner = [(x, y + t, z * (1 - t / max(hd, 0.01))) if i not in (2, 3) else (x, y, z) for i, (x, y, z) in enumerate(pts)]
    verts = [B(*v) for v in pts] + [B(*v) for v in inner]
    faces = [(0, 1, 2, 3), (3, 2, 5, 4),            # pans
             (7, 6, 9, 8), (9, 8, 10, 11)[::-1],    # dessous
             (0, 6, 7, 1), (4, 5, 11, 10),          # bords des débords
             (0, 3, 4), (1, 5, 2),                   # pignons
             (6, 10, 9), (7, 8, 11)]
    me = bpy.data.meshes.new('toit')
    me.from_pydata([tuple(v) for v in verts], [], faces)
    ob = bpy.data.objects.new('toit', me)
    bpy.context.collection.objects.link(ob)
    fix_normals(ob)
    gable = lin('#7a2414')
    def col(p, f):
        # pignons (faces tournées vers ±X) en bois rouge sombre, pans en tuiles
        return gable if abs(f.normal.x) > 0.8 else color_fn(p, f)
    ob = finish(ob, root, mat, col, bevel=0.03, segs=2)
    # Rives dorées le long des pignons, gouttières vertes au bas des pans (style des toits thaïs)
    top = y0 + height + 0.06
    for sx in (-1, 1):
        for sz in (-1, 1):
            bar(root, mat, (sx * hl, y0 + 0.05, sz * hd), (sx * hl, top, 0), 0.13, '#ffc23a')
    for sz in (-1, 1):
        bar(root, mat, (-hl, y0 + 0.02, sz * hd), (hl, y0 + 0.02, sz * hd), 0.14, '#2e9e5b')
    return ob


def build_hotel():
    """Petit hôtel thaï de bord de mer : 2 étages, balcon de bois, double toit pointu, façade vers +Z."""
    reset()
    root = empty('hotel')
    mat = white_material('hotel', 0.75)
    glass = lin('#1d4f7a')
    wall = shade('#fff4dc', '#f0d9ae', 0.3, 2.2)
    part(root, mat, 'box', (7.8, 0.3, 3.6), (0, 0.15, 0), '#cdb48c', 0.06)                       # socle
    part(root, mat, 'box', (7.0, 1.6, 3.0), (0, 1.1, 0), wall, 0.05)                             # rez-de-chaussée
    part(root, mat, 'box', (7.8, 0.16, 4.1), (0, 1.98, 0.25), '#b8743a', 0.04)                   # plancher du balcon
    part(root, mat, 'box', (7.0, 1.45, 3.0), (0, 2.78, 0), shade('#fff8e8', '#f3dfb8', 2.1, 3.4), 0.05)  # étage
    # Portes et fenêtres : façade du mur en z = 1,50. Chaque couche dépasse nettement de la précédente
    # (mur 1,50 < cadre 1,54 < vitre 1,57) : deux faces dans le même plan clignotent à l'écran (z-fighting).
    for i in range(4):
        x = -2.6 + i * 1.75
        part(root, mat, 'box', (0.85, 1.15, 0.08), (x, 0.88, 1.53), lambda p, f: mix(glass, lin('#6fc3ff'), smooth(0.4, 1.4, p.y)), 0.02)
        part(root, mat, 'box', (1.0, 1.28, 0.08), (x, 0.9, 1.50), '#8a4f25', 0.02)               # encadrement
        part(root, mat, 'box', (0.85, 1.0, 0.08), (x, 2.75, 1.53), lambda p, f: mix(glass, lin('#6fc3ff'), smooth(2.3, 3.2, p.y)), 0.02)
        part(root, mat, 'box', (1.0, 1.13, 0.08), (x, 2.75, 1.50), '#8a4f25', 0.02)
    for x in (-3.7, -1.85, 0, 1.85, 3.7):                                                        # piliers de bois
        part(root, mat, 'cyl', (0.16, 1.7, 0.16), (x, 1.15, 2.1), '#9a5a2b', 0.02, sides=12)
    part(root, mat, 'box', (7.8, 0.08, 0.08), (0, 2.5, 2.25), '#8a4f25', 0.02)                   # rambarde
    for i in range(23):
        part(root, mat, 'box', (0.05, 0.45, 0.05), (-3.85 + i * 0.35, 2.27, 2.25), '#a8642f', 0)
    roof_col = lambda p, f: mix(lin('#a8321f'), lin('#ef5a33'), smooth(3.4, 5.4, p.y))
    roof(root, mat, 7.0, 3.0, 3.45, 1.7, 0.55, roof_col)                                          # toit bas
    roof(root, mat, 4.6, 2.0, 4.55, 1.55, 0.35, lambda p, f: mix(lin('#b23a22'), lin('#ff6a3a'), smooth(4.6, 6.1, p.y)))  # toit haut
    part(root, mat, 'box', (5.4, 0.1, 0.12), (0, 6.12, 0), '#ffc23a', 0.03)                      # faîtage doré
    for x in (-2.7, 2.7, -4.05, 4.05):                                                           # cornes dorées des pignons
        y = 6.15 if abs(x) < 3 else 5.2
        part(root, mat, 'cone', (0.16, 0.7, 0.16), (x * 1.0, y + 0.25, 0), '#ffc23a', rot=(0, 0, 0.5 if x > 0 else -0.5), sides=10)
    export(root, 'hotel.glb')


def build_parasol(name, c1, c2):
    """Parasol de plage rayé (8 quartiers) sur un mât blanc."""
    reset()
    root = empty(name)
    mat = white_material(name, 0.7, double=True)
    part(root, mat, 'cyl', (0.07, 2.1, 0.07), (0, 1.05, 0), '#f4f4f4', 0.01, sides=10)
    a, b = lin(c1), lin(c2)
    def stripes(p, f):
        c = f.center
        k = int((math.atan2(c.y, c.x) + math.pi) / math.tau * 8) % 2
        return a if k else b
    bpy.ops.mesh.primitive_cone_add(vertices=32, radius1=0.5, radius2=0, depth=1, end_fill_type='NOTHING')
    ob = bpy.context.active_object
    ob.scale = (2.3, 2.3, 0.55)
    ob.location = B(0, 2.0, 0)
    finish(ob, root, mat, stripes)
    part(root, mat, 'sphere', (0.14, 0.14, 0.14), (0, 2.28, 0), '#f4f4f4', sides=10)
    export(root, name + '.glb')


def build_lounger():
    """Transat de bois avec matelas rayé, dossier relevé (tête vers -Z)."""
    reset()
    root = empty('transat')
    mat = white_material('transat', 0.8)
    wood = '#b8743a'
    part(root, mat, 'box', (0.62, 0.08, 1.55), (0, 0.3, 0.15), wood, 0.03)
    for x in (-0.26, 0.26):
        for z in (-0.5, 0.8):
            part(root, mat, 'box', (0.07, 0.3, 0.07), (x, 0.15, z), '#8a4f25', 0.02)
    pad = shade('#5cc8ff', '#1e86e0', 0.3, 0.6)
    part(root, mat, 'box', (0.56, 0.08, 1.05), (0, 0.38, 0.4), pad, 0.035)
    part(root, mat, 'box', (0.62, 0.07, 0.72), (0, 0.55, -0.62), wood, 0.03, rot=(0.75, 0, 0))
    part(root, mat, 'box', (0.56, 0.07, 0.66), (0, 0.6, -0.6), pad, 0.03, rot=(0.75, 0, 0))
    export(root, 'transat.glb')


def build_longtail():
    """Bateau thaï « à longue queue » : coque fine, proue relevée ornée de rubans, moteur au bout d'un long arbre."""
    reset()
    root = empty('bateau')
    mat = white_material('bateau', 0.7, double=True)
    N, M = 40, 14
    verts, faces, cols = [], [], []
    wood_dark, wood, band = lin('#8a4a22'), lin('#d08a45'), lin('#1e9bff')
    for i in range(N + 1):
        s = i / N                          # 0 = poupe (-Z), 1 = proue (+Z)
        z = -2.3 + 4.9 * s
        # Demi-largeur, quille et bord supérieur le long du bateau : la proue fine se relève vers le ciel
        w = 0.55 * math.sin(math.pi * (0.14 + 0.84 * s)) ** 0.6 + 0.02
        keel = -0.15 + 0.95 * smooth(0.72, 1.0, s) ** 2
        top = 0.32 + 1.0 * smooth(0.55, 1.0, s) ** 1.8 + 0.1 * smooth(0.2, 0, s)
        for j in range(M + 1):
            a = -math.pi / 2 + math.pi * j / M
            x = w * math.sin(a)
            y = keel + (top - keel) * (1 - math.cos(a)) ** 1.3
            verts.append(B(x, y, z))
            edge = abs(math.sin(a))
            col = mix(wood_dark, wood, smooth(0.2, 0.8, edge))
            col = mix(col, band, smooth(0.975, 0.995, edge))  # liseré bleu en haut des bords
            cols.append(col)
    for i in range(N):
        for j in range(M):
            k = i * (M + 1) + j
            faces.append((k, k + 1, k + M + 2, k + M + 1))
    me_ob = make_object('coque', verts, faces, cols, mat)
    me_ob.parent = root
    part(root, mat, 'box', (0.66, 0.03, 3.0), (0, 0.13, -0.1), '#9a5a2a', 0.01)         # plancher (cache l'eau dans la coque)
    part(root, mat, 'box', (0.85, 0.06, 0.25), (0, 0.22, -0.5), '#b8743a', 0.02)        # bancs
    part(root, mat, 'box', (0.85, 0.06, 0.25), (0, 0.24, 0.6), '#b8743a', 0.02)
    part(root, mat, 'box', (0.34, 0.3, 0.45), (0, 0.55, -2.25), '#d8dde3', 0.06)  # moteur
    part(root, mat, 'cyl', (0.06, 2.6, 0.06), (0, 0.25, -3.25), '#9aa3ad', 0.01, rot=(1.25, 0, 0), sides=10)  # arbre
    for k, c in enumerate(['#ff3b5c', '#ffc23a', '#2ee86b', '#ff5fd2']):          # rubans de la proue
        part(root, mat, 'sphere', (0.12, 0.12, 0.12), (0, 1.25 - k * 0.12, 2.5 - k * 0.1), c, sides=10)
    export(root, 'bateau.glb')


def build_hill():
    """Colline de jungle (remplace le volcan dans les vidéos : il n'y en a pas à Phuket)."""
    reset()
    root = empty('colline')
    mat = white_material('colline', 0.9)
    R, H, N, M = 5.8, 4.4, 48, 20
    verts, faces, cols = [], [], []
    dark, mid, light, rock = lin('#1f7a2e'), lin('#36a83f'), lin('#7bd44a'), lin('#8a7a5c')
    for i in range(M + 1):
        t = i / M
        for j in range(N):
            a = j / N * math.tau
            r = R * t * (1 + 0.12 * noise.noise(Vector((math.cos(a) * 2, math.sin(a) * 2, 0.5))))
            d = Vector((math.cos(a), math.sin(a), 0))
            h = H * (1 - t * t) ** 1.4 * (1 + 0.25 * noise.noise(d * 1.7 + Vector((0, 0, t * 2))))
            h += 0.35 * noise.noise(Vector((r * math.cos(a) * 0.6, r * math.sin(a) * 0.6, 3))) * (1 - t)
            verts.append(B(r * math.cos(a), h - 0.3, r * math.sin(a)))
            col = mix(dark, mid, smooth(0, 0.6, h / H) + 0.25 * noise.noise(d * 6 + Vector((0, 0, t * 5))))
            col = mix(col, light, smooth(0.75, 1, h / H))
            col = mix(col, rock, 0.35 * smooth(0.3, 0.7, noise.noise(d * 3 + Vector((0, 0, t * 4)))))
            cols.append(col)
    for i in range(M):
        for j in range(N):
            a, b = i * N + j, i * N + (j + 1) % N
            faces.append((a, b, b + N, a + N))
    ob = make_object('colline_mesh', verts, faces, cols, mat)
    fix_normals(ob)
    ob.parent = root
    export(root, 'colline.glb')


# ---------------------------------------------------------------- Rangée de sièges d'avion (Juliane, 1971)
def build_seats():
    """Rangée de 3 sièges d'avion des années 70 (tissu orange et brun, armature alu), arrachée de l'avion.
    L'occupant regarde vers +Z ; place du milieu en x = 0, assise à y = SEAT (cuisses d'un adulte assis)."""
    reset()
    root = empty('sieges')
    mat = white_material('sieges', 0.85)
    SEAT, W = 0.34, 0.66
    fabric = shade('#e8772e', '#a8461c', 0.0, 1.2)
    back_fab = shade('#f08a3a', '#b04a1e', 0.3, 1.25)
    brown, alu, dark = '#5a3220', '#b9c2cc', '#3a3f47'
    for i, x in enumerate((-W, 0, W)):
        part(root, mat, 'box', (W - 0.06, 0.1, 0.56), (x, SEAT - 0.05, 0.02), fabric, 0.045)              # coussin
        part(root, mat, 'box', (W - 0.06, 0.9, 0.12), (x, SEAT + 0.42, -0.27), back_fab, 0.05, rot=(-0.12, 0, 0))  # dossier
        part(root, mat, 'box', (W - 0.14, 0.2, 0.08), (x, SEAT + 0.9, -0.31), '#f3efe4', 0.03, rot=(-0.12, 0, 0))  # têtière blanche
        part(root, mat, 'box', (W - 0.1, 0.06, 0.03), (x, SEAT + 0.66, -0.21), brown, 0.01, rot=(-0.12, 0, 0))     # bande brune (motif 70s)
        part(root, mat, 'box', (W - 0.1, 0.06, 0.03), (x, SEAT + 0.54, -0.20), brown, 0.01, rot=(-0.12, 0, 0))
        # Dos du dossier (vu par les passagers de derrière) : tablette repliée beige avec loquet, pochette en dessous
        part(root, mat, 'box', (W - 0.2, 0.3, 0.02), (x, SEAT + 0.6, -0.345), '#d9cdb2', 0.01, rot=(-0.12, 0, 0))
        part(root, mat, 'box', (0.08, 0.03, 0.02), (x, SEAT + 0.78, -0.37), '#8a8f96', 0.005, rot=(-0.12, 0, 0))
        part(root, mat, 'box', (W - 0.18, 0.2, 0.04), (x, SEAT + 0.28, -0.33), '#7a3a18', 0.015, rot=(-0.12, 0, 0))
        # Ceinture : deux sangles posées sur le coussin, boucle en métal
        for sx in (-1, 1):
            part(root, mat, 'box', (0.17, 0.012, 0.05), (x + sx * 0.12, SEAT + 0.006, 0.08), '#2f4a6b', 0.005)
        part(root, mat, 'box', (0.08, 0.02, 0.06), (x, SEAT + 0.012, 0.08), alu, 0.008)
    # Accoudoirs (4) et armature
    for x in (-1.5 * W, -0.5 * W, 0.5 * W, 1.5 * W):
        part(root, mat, 'box', (0.06, 0.05, 0.46), (x, SEAT + 0.2, -0.02), brown, 0.02)
        part(root, mat, 'box', (0.04, 0.2, 0.04), (x, SEAT + 0.08, 0.15), alu, 0.01)
    for z in (-0.2, 0.18):
        part(root, mat, 'cyl', (0.05, 3 * W, 0.05), (0, SEAT - 0.17, z), alu, 0, rot=(0, 0, 1.5708), sides=10)
    for x in (-1.2 * W, 1.2 * W):
        for z in (-0.2, 0.18):
            part(root, mat, 'box', (0.05, SEAT - 0.17, 0.05), (x, (SEAT - 0.17) / 2, z), alu, 0.01)
        part(root, mat, 'box', (0.06, 0.04, 0.5), (x, 0.02, -0.01), dark, 0.01)   # rail arraché du plancher
    export(root, 'sieges.glb')


def glow_material(name, color, strength):
    """Matériau qui éclaire (néons, voyants) : le bloom du jeu le fait rayonner."""
    m = white_material(name, 0.5)
    b = m.node_tree.nodes['Principled BSDF']
    c = lin(color)
    b.inputs['Emission Color'].default_value = (c[0], c[1], c[2], 1)
    b.inputs['Emission Strength'].default_value = strength
    return m


# ---------------------------------------------------------------- Cabine d'avion (Juliane, 1971)
def build_cabin():
    """Intérieur d'un avion de ligne de 1971 : parois beige à panneaux, grands hublots (ouverts : on voit le ciel) avec
    entourage creux et rideau à moitié baissé, porte-bagages ouverts d'époque (tablette, barre, supports), rampes de
    lumière et voyants au plafond, cloison avant avec rideau d'office, signaux lumineux.
    Les sièges sont posés en JS. Plancher à y = 0, avant vers +Z, de z = -8 à 8. Hublots tous les 0,9 (z = 0,45 + k*0,9)."""
    reset()
    root = empty('cabine')
    mat = white_material('cabine', 0.75, double=True)
    glow = glow_material('neon', '#fff1d6', 2.2)
    sign = glow_material('voyant', '#ffd27a', 3.0)
    R, CY, L = 2.5, 0.9, 8.0
    a0 = math.asin(-CY / R)
    NA, NZ = 110, 400
    win_y, win_h, win_w = 1.25, 0.36, 0.25
    wins = [0.45 + k * 0.9 for k in range(-9, 9)]

    def in_window(x, y, z):
        if abs(x) < 1.5:
            return False
        for wz in wins:
            dz, dy = (z - wz) / win_w, (y - win_y) / win_h
            if dz ** 4 + dy ** 4 < 1:                     # hublot carré à coins arrondis (années 70)
                return True
        return False
    verts, faces, cols = [], [], []
    for i in range(NZ + 1):
        z = -L + 2 * L * i / NZ
        seam = min(abs(((z - 0.45 + 0.45) % 0.9) - 0.45), 0.45)      # joint entre panneaux, à mi-chemin entre 2 hublots
        for j in range(NA + 1):
            a = a0 + (math.pi - 2 * a0) * j / NA
            x, y = R * math.cos(a), CY + R * math.sin(a)
            verts.append(B(x, y, z))
            if y < 0.5:
                c = mix(lin('#5e3a26'), lin('#8c5a38'), y / 0.5)                # soubassement brun
            elif y < 0.56:
                c = lin('#c8742e')                                               # filet orange
            elif y > 3.05:
                c = lin('#f6f0e2')                                               # plafond
            else:
                c = mix(lin('#e2d6bc'), lin('#efe7d3'), (y - 0.56) / 2.4)        # parois beige
                if seam < 0.02 and y < 2.3:
                    c = c * 0.86                                                 # joint de panneau
            cols.append(c)
    for i in range(NZ):
        for j in range(NA):
            a, b = i * (NA + 1) + j, i * (NA + 1) + j + 1
            c, d = a + NA + 1, b + NA + 1
            ctr = (verts[a] + verts[b] + verts[c] + verts[d]) / 4
            if in_window(ctr.x, ctr.z, -ctr.y):
                continue
            faces.append((a, c, d, b))
    ob = make_object('paroi', verts, faces, cols, mat)
    ob.parent = root
    ax = math.asin((win_y - CY) / R)
    wx = R * math.cos(ax)
    for side in (-1, 1):
        for k, wz in enumerate(wins):
            # Entourage creux (cadre épais arrondi, plastique crème)
            bpy.ops.mesh.primitive_torus_add(major_radius=1, minor_radius=0.12, major_segments=32, minor_segments=10)
            t = bpy.context.active_object
            t.scale = (win_h + 0.06, win_w + 0.06, 0.6)
            t.rotation_euler = (0, math.pi / 2, 0)
            t.location = B(side * wx * 0.992, win_y, wz)
            finish(t, root, mat, '#d8cbb0')
            # Rideau du hublot, plus ou moins baissé selon le hublot
            drop = (0.15, 0.45, 0.25, 0.6, 0.1, 0.35)[(k + (side > 0) * 2) % 6]
            if drop > 0.12:
                h = 2 * win_h * drop
                part(root, mat, 'box', (0.02, h, 2 * win_w + 0.02), (side * (wx + 0.01), win_y + win_h - h / 2, wz),
                     shade('#efe4c8', '#d9c9a2', win_y, win_y + win_h), 0.008)
    # Plancher : moquette bleu nuit à motif discret, chemin d'allée rouge bordé d'or
    def carpet(p, f):
        if abs(p.x) < 0.27:
            return lin('#b8302a')
        if abs(p.x) < 0.31:
            return lin('#c99a3a')
        return lin('#3c4a60') if (int((p.x + 9) / 0.25) + int((p.z + 9) / 0.25)) % 2 else lin('#43536b')
    part(root, mat, 'box', (4.8, 0.06, 2 * L), (0, -0.03, 0), carpet, 0)
    # Coffres à bagages fermés (silhouette typique d'une cabine d'avion) : portes bombées, joint tous les 0,9 avec loquet,
    # dessous : panneaux passagers (liseuses allumées, aérateur). Le volume est un profil extrudé le long de l'avion.
    BIN = [(2.14, 2.2), (1.22, 2.2), (1.1, 2.3), (1.04, 2.48), (1.06, 2.66), (1.14, 2.84), (1.22, 2.93), (1.44, 2.95)]
    for side in (-1, 1):
        bv, bf, bc = [], [], []
        NZB = 160
        for i in range(NZB + 1):
            z = -L + 2 * L * i / NZB
            seam = min(abs(((z - 0.45 + 0.45) % 0.9) - 0.45), 0.45)
            for k, (x, y) in enumerate(BIN):
                bv.append(B(side * x, y, z))
                c = lin('#efe7d6') if k else lin('#ddd2bb')
                if 1 < k < 7 and seam < 0.012:
                    c = lin('#b9ad94')                                        # joint entre deux portes
                bc.append(c)
        n = len(BIN)
        for i in range(NZB):
            for k in range(n - 1):
                a = i * n + k
                bf.append((a, a + n, a + n + 1, a + 1) if side > 0 else (a, a + 1, a + n + 1, a + n))
        o = make_object('coffres', bv, bf, bc, mat); o.parent = root
        for k in range(18):
            z = -L + 0.45 + k * 0.9 + 0.45
            part(root, mat, 'box', (0.03, 0.05, 0.22), (side * 1.035, 2.5, z - 0.45 + 0.2), '#8a8f96', 0.01)   # loquet
            part(root, mat, 'box', (0.5, 0.05, 0.34), (side * 1.62, 2.17, z - 0.45), '#d6cbb3', 0.02)       # panneau passager
            for dx in (-0.12, 0.12):
                part(root, sign, 'cyl', (0.06, 0.02, 0.06), (side * (1.62 + dx), 2.14, z - 0.5), '#ffffff', 0, sides=12)
            part(root, mat, 'sphere', (0.07, 0.05, 0.07), (side * 1.62, 2.14, z - 0.35), '#9aa3ad', sides=12)
        # Lumière indirecte : bande lumineuse le long du haut des coffres, qui éclaire le plafond
        part(root, glow, 'box', (0.05, 0.03, 2 * L - 0.4), (side * 1.2, 2.955, 0), '#ffffff', 0.005)
    # Plafond bas légèrement voûté entre les coffres (cache le haut du tube : on se sent dans un avion, pas dans une salle)
    cv, cf, cc = [], [], []
    for i in range(41):
        z = -L + 2 * L * i / 40
        for j in range(17):
            x = -1.24 + 2.48 * j / 16
            cv.append(B(x, 2.97 + 0.16 * (1 - (x / 1.24) ** 2), z)); cc.append(lin('#f6f0e2'))
    for i in range(40):
        for j in range(16):
            a = i * 17 + j
            cf.append((a, a + 1, a + 18, a + 17))
    o = make_object('plafond', cv, cf, cc, mat); o.parent = root
    # Cloison avant : panneau, rideau d'office plissé orange, signaux lumineux, couronne de Noël
    part(root, mat, 'box', (4.9, 3.5, 0.12), (0, 1.75, L), shade('#e6dcc3', '#cdbf9f', 0, 3.4), 0)
    verts, faces, cols = [], [], []
    NWV, NHV = 40, 12
    for i in range(NHV + 1):
        y = 0.02 + 2.15 * i / NHV
        for j in range(NWV + 1):
            x = -0.55 + 1.1 * j / NWV
            verts.append(B(x, y, L - 0.1 - 0.05 * math.sin(j / NWV * math.pi * 9)))
            cols.append(mix(lin('#a9471b'), lin('#e8772e'), 0.6 + 0.4 * math.sin(j / NWV * math.pi * 9)))
    for i in range(NHV):
        for j in range(NWV):
            k = i * (NWV + 1) + j
            faces.append((k, k + 1, k + NWV + 2, k + NWV + 1))
    ob = make_object('rideau', verts, faces, cols, mat); ob.parent = root
    part(root, mat, 'cyl', (0.03, 1.3, 0.03), (0, 2.2, L - 0.1), '#c0c6cc', 0, rot=(0, 0, math.pi / 2), sides=8)
    for x in (-1.15, 1.15):                                                # « attachez vos ceintures » / « ne pas fumer »
        part(root, mat, 'box', (0.62, 0.26, 0.06), (x, 2.78, L - 0.08), '#2a2d33', 0.02)
        part(root, sign, 'box', (0.5, 0.16, 0.02), (x, 2.78, L - 0.12), '#ffffff', 0.01)
    part(root, mat, 'box', (4.9, 3.5, 0.12), (0, 1.75, -L), '#d8cbb0', 0)
    export(root, 'cabine.glb')


def build_plane():
    """Avion de ligne à 4 turbopropulseurs des années 60-70 (vu de l'extérieur), livrée générique (pas de compagnie réelle) :
    dessus blanc, ventre alu, bande bleue au niveau des hublots, dérive bleue. Tout est lofté (sections lisses) :
    fuselage avec nez arrondi et queue relevée, ailes et empennages à vrai profil d'aile, nacelles ovales, hélices à larges pales.
    Deux morceaux pour la rupture en vol : 'avant' (nez, ailes, moteurs) et 'arriere' (queue).
    Hélices à part ('helice_1' à 'helice_4', pivot sur leur moyeu, axe Z) pour les faire tourner en JS. Nez vers +Z."""
    reset()
    root = empty('avion')
    mat = white_material('avion', 0.38)
    front, back = empty('avant'), empty('arriere')
    front.parent = root; back.parent = root
    WHITE, ALU, BLUE, NAVY = lin('#f7f8fa'), lin('#b9c1cb'), lin('#1f5fb0'), lin('#14243a')
    R, CUT = 1.3, -1.5

    def loft(name, sections, color_fn, parent, cap0=None, cap1=None):
        """Relie des sections (listes de points Three.js de même taille, fermées) ; bouchons optionnels (couleur)."""
        n = len(sections[0])
        verts, faces, cols = [], [], []
        for sec in sections:
            for q in sec:
                verts.append(B(*q)); cols.append(color_fn(Vector(q)))
        for i in range(len(sections) - 1):
            for j in range(n):
                a, b = i * n + j, i * n + (j + 1) % n
                faces.append((a, b, b + n, a + n))
        for cap, i in ((cap0, 0), (cap1, len(sections) - 1)):
            if cap is None:
                continue
            c = sum((Vector(q) for q in sections[i]), Vector((0, 0, 0))) / n
            k = len(verts); verts.append(B(*c)); cols.append(lin(cap) if isinstance(cap, str) else color_fn(c))
            for j in range(n):
                faces.append((i * n + j, i * n + (j + 1) % n, k))
        ob = make_object(name, verts, faces, cols, mat)
        fix_normals(ob)
        ob.modifiers.new('normales', 'WEIGHTED_NORMAL')
        ob.parent = parent
        return ob

    # ---------- Fuselage : nez en ogive qui plonge un peu, queue qui remonte en s'affinant
    def radius(z):
        if z > 8.0:
            k = (z - 8.0) / 3.6
            return R * (1 - k ** 2.2) ** 0.5 if k < 1 else 0.0
        if z < -5.5:
            return R * (1 - 0.86 * smooth(-5.5, -11.4, z) ** 1.2)
        return R
    def center(z):
        return 0.72 * smooth(-5.5, -11.4, z) - 0.28 * smooth(8.0, 11.6, z)

    WINS = [-8.2 + k * 0.62 for k in range(28)]          # hublots
    def livery(p):
        yr = p.y - center(p.z)
        side = abs(p.x) > 0.25
        if side and 0.2 < yr < 0.46 and -8.5 < p.z < 9.0:          # hublots arrondis (sur la bande bleue)
            for wz in WINS:
                dz, dy = (p.z - wz) / 0.13, (yr - 0.33) / 0.13
                if dz ** 4 + dy ** 4 < 1:
                    return NAVY
        if 0.08 < yr < 0.58 and p.z < 9.3:
            return BLUE                                               # bande bleue
        if 0.58 < yr < 0.64 and p.z < 9.3:
            return lin('#9cc3ee')                                     # filet clair au-dessus
        if yr < -0.42:
            return ALU
        return WHITE

    NS = 72
    def fus_section(z):
        r, c = max(radius(z), 0.004), center(z)
        # section légèrement ovale (plus haute que large)
        return [(r * 0.97 * math.cos(j / NS * math.tau), c + r * 1.03 * math.sin(j / NS * math.tau), z) for j in range(NS)]
    def zs(a, b, step):
        n = max(2, int(abs(b - a) / step))
        return [a + (b - a) * i / n for i in range(n + 1)]
    loft('fuselage_avant', [fus_section(z) for z in zs(CUT, 11.6, 0.04)], livery, front, cap0='#33363d', cap1=None)
    loft('fuselage_arriere', [fus_section(z) for z in zs(-11.4, CUT, 0.04)], livery, back, cap0=None, cap1='#33363d')
    # Vitres du cockpit : panneaux à part, posés sur le nez (bords nets), reflet du ciel plus clair en haut
    def on_nose(z, phi, lift=0.012):
        r, c = radius(z) + lift, center(z)
        return (r * 0.97 * math.sin(phi), c + r * 1.03 * math.cos(phi), z)
    panes = [((10.28, 10.78), (0.07, 0.78), (0.07, 0.62)),      # pare-brise avant : (z0, z1), angles en bas, angles en haut
             ((9.62, 10.2), (0.86, 1.2), (0.84, 1.12))]          # vitre latérale
    for side in (-1, 1):
        for (z0, z1), (pa, pb), (qa, qb) in panes:
            verts, faces, cols = [], [], []
            N = 10
            for i in range(N + 1):
                z = z0 + (z1 - z0) * i / N
                f = i / N
                a0, a1 = pa + (qa - pa) * f, pb + (qb - pb) * f
                for j in range(N + 1):
                    ph = a0 + (a1 - a0) * j / N
                    verts.append(B(*on_nose(z, side * ph)))
                    cols.append(mix(lin('#0e1828'), lin('#5a7ea8'), f * 0.8))
            for i in range(N):
                for j in range(N):
                    k = i * (N + 1) + j
                    faces.append((k, k + 1, k + N + 2, k + N + 1))
            ob = make_object('vitre', verts, faces, cols, mat)
            fix_normals(ob)
            ob.parent = front

    # ---------- Profil d'aile (NACA 4 chiffres symétrique), pointes arrondies
    def airfoil(t, n=36):
        pts = []
        for i in range(n):
            a = i / n * math.tau
            x = 0.5 * (1 + math.cos(a))                                  # 1 (bord de fuite) -> 0 -> 1
            y = 5 * t * (0.2969 * math.sqrt(x) - 0.126 * x - 0.3516 * x ** 2 + 0.2843 * x ** 3 - 0.1036 * x ** 4)
            pts.append((x, y if a < math.pi else -y))
        return pts
    def surface(name, parent, stations, color_fn, orient='h'):
        """stations : (position du bord d'attaque (x, y, z), corde, épaisseur relative). Corde selon -Z."""
        secs = []
        for (lx, ly, lz), chord, t in stations:
            prof = airfoil(t)
            if orient == 'h':
                secs.append([(lx, ly + y * chord, lz - x * chord) for x, y in prof])
            else:
                secs.append([(lx + y * chord, ly, lz - x * chord) for x, y in prof])
        return loft(name, secs, color_fn, parent, cap0=None, cap1=None)
    def rounded(stations):
        """Ajoute un bout arrondi : la dernière section se resserre vers une pointe."""
        (lx, ly, lz), c, t = stations[-1]
        out = list(stations)
        for k, s in ((1, 0.12), (2, 0.2), (3, 0.26)):
            f = (1 - (k / 3.2) ** 2) ** 0.5
            dx = s if abs(lx) > 0.01 or True else 0
            out.append(((lx, ly, lz - c * (1 - f) * 0.5), c * f, t * f))
        return out

    wing_col = lambda p: ALU if p.y < -0.62 + 0.06 * abs(p.x) / 11 else lin('#eef0f3')
    for side in (-1, 1):
        st = []
        for i in range(13):
            s = i / 12
            st.append(((side * (0.6 + 11.0 * s), -0.78 + 0.55 * s, 2.55 - 0.9 * s), 3.9 - 2.3 * s, 0.16 - 0.05 * s))
        tip = st[-1]
        for k, f in ((1, 0.8), (2, 0.5), (3, 0.15)):
            (lx, ly, lz), c, t = tip
            st.append(((lx + side * 0.12 * k, ly, lz - c * (1 - f) * 0.45), c * f, t))
        surface('aile', front, st, wing_col, 'h')
        # Raccord aile-fuselage (carénage)
        part(front, mat, 'sphere', (1.6, 0.7, 4.6), (side * 0.75, -0.85, 0.6), ALU if False else '#dfe3e8', sides=32)

        # ---------- Nacelles : ovales, entrée d'air sous le capot, sortie au-dessus de l'aile
        for n, x in enumerate((3.4, 6.9)):
            wy = -0.78 + 0.55 * (x - 0.6) / 11.0
            nz = zs(-1.9, 3.35, 0.08)
            secs = []
            for z in nz:
                k = (z + 1.9) / 5.25
                r = 0.62 * (math.sin(min(1, k * 1.25) * math.pi / 2) ** 0.6) * (1 - 0.25 * smooth(0.85, 1.0, k))
                r = max(r, 0.05)
                cy = wy + 0.05 + 0.12 * (1 - k)
                secs.append([(side * x + r * 0.92 * math.cos(j / 40 * math.tau), cy + r * 1.08 * math.sin(j / 40 * math.tau), z) for j in range(40)])
            nac_col = lambda p: ALU if p.y < wy - 0.2 else (lin('#f4f5f7'))
            loft('nacelle', secs, nac_col, front, cap0=None, cap1='#dfe3e8')
            part(front, mat, 'cyl', (0.22, 0.6, 0.22), (side * x + side * 0.25, wy + 0.42, -0.6), '#5a5f68', 0.03, rot=(math.pi / 2 - 0.2, 0, 0), sides=16)  # tuyère
            # Hélice : cône (casserole) + 4 pales larges vrillées, bouts jaunes
            hub = empty(f'helice_{(2 if side > 0 else 0) + n + 1}')
            hub.location = B(side * x, wy + 0.05 + 0.12 * (1 - 3.35 / 5.25 - 1.9 / 5.25), 3.55)
            hub.parent = front
            spin = []
            for z in zs(-0.2, 0.75, 0.05):
                k = (z + 0.2) / 0.95
                r = 0.46 * (1 - k ** 1.8) ** 0.5
                spin.append([(r * math.cos(j / 32 * math.tau), r * math.sin(j / 32 * math.tau), z) for j in range(32)])
            loft('casserole', spin, lambda p: lin('#e9ecf0'), hub, cap0='#e9ecf0', cap1=None)
            for b in range(4):
                a0 = b * math.pi / 2 + 0.4
                secs = []
                for i in range(12):
                    s = i / 11
                    rr = 0.3 + 1.75 * s
                    chord = (0.26 + 0.22 * math.sin(math.pi * min(1, s * 1.2)) ) * (1 - 0.7 * smooth(0.85, 1.0, s))
                    twist = 0.95 - 0.75 * s
                    sec = []
                    for x2, y2 in airfoil(0.09, 16):
                        u = (x2 - 0.4) * chord                             # le long de la corde
                        v = y2 * chord
                        # repère de la pale : rayon selon (cos a0, sin a0), corde tournée de « twist » vers l'axe Z
                        tx, ty = -math.sin(a0), math.cos(a0)
                        cu, cz = math.cos(twist), math.sin(twist)
                        px = rr * math.cos(a0) + tx * (u * cu) + 0 * v
                        py = rr * math.sin(a0) + ty * (u * cu)
                        pz = -u * cz + v
                        sec.append((px, py, pz))
                    secs.append(sec)
                loft('pale', secs, lambda p: lin('#f2c230') if p.length > 1.85 else lin('#1d2026'), hub, cap0=None, cap1='#f2c230')

    # ---------- Empennage : dérive en flèche avec carénage dorsal, stabilisateurs avec dièdre
    fin_col = lambda p: (lin('#ffffff') if 2.4 < p.y < 2.75 else BLUE) if p.y > 1.6 else WHITE
    st = [((0, 1.2 + 3.6 * s, -7.0 - 3.3 * s), 4.4 - 2.6 * s, 0.13 - 0.03 * s) for s in [i / 10 for i in range(11)]]
    (lx, ly, lz), c, t = st[-1]
    st += [((lx, ly + 0.12 * k, lz - c * (1 - f) * 0.45), c * f, t) for k, f in ((1, 0.75), (2, 0.4), (3, 0.08))]
    surface('derive', back, st, fin_col, 'v')
    st = [((0, 0.55 + 0.9 * s, -4.8 - 2.6 * s), 4.0 * (1 - s) + 0.8, 0.12) for s in [i / 6 for i in range(7)]]
    surface('carenage_dorsal', back, st, WHITE and (lambda p: WHITE), 'v')
    for side in (-1, 1):
        st = [((side * (0.3 + 4.4 * s), 1.05 + 0.35 * s, -8.7 - 1.2 * s), 2.7 - 1.4 * s, 0.11) for s in [i / 8 for i in range(9)]]
        (lx, ly, lz), c, t = st[-1]
        st += [((lx + side * 0.1 * k, ly, lz - c * (1 - f) * 0.45), c * f, t) for k, f in ((1, 0.75), (2, 0.4), (3, 0.1))]
        surface('stabilisateur', back, st, lambda p: lin('#eef0f3'), 'h')
    # Feux de navigation
    part(front, mat, 'sphere', (0.16, 0.12, 0.3), (-11.75, -0.24, 1.75), '#e23b3b', sides=12)
    part(front, mat, 'sphere', (0.16, 0.12, 0.3), (11.75, -0.24, 1.75), '#2fbf3a', sides=12)
    export(root, 'avion.glb')


# ---------------------------------------------------------------- Jungle d'Amazonie (Juliane, 1971)
def _blob(root, mat, center, size, color_fn, seed, sides=44):
    """Touffe de feuillage : sphère bosselée (bruit), couleur selon la hauteur."""
    bpy.ops.mesh.primitive_uv_sphere_add(segments=sides, ring_count=sides // 2, radius=1)
    ob = bpy.context.active_object
    off = Vector((seed * 3.1, seed * 1.7, seed * 2.3))
    for v in ob.data.vertices:
        d = v.co.copy()
        v.co = d * (1 + 0.22 * noise.noise(d * 1.6 + off) + 0.08 * noise.noise(d * 4.5 + off))
    ob.scale = (size[0], size[2], size[1])
    ob.location = B(*center)
    return finish(ob, root, mat, color_fn)


def _leaf_strip(verts, faces, cols, spine, side, widths, col_fn):
    """Feuille = bande le long d'une nervure (liste de points), largeur variable."""
    base = len(verts)
    n = len(spine)
    for i, p in enumerate(spine):
        w = widths[i]
        for s in (-1, 1):
            q = p + side * (w * s)
            verts.append(B(q.x, q.y, q.z)); cols.append(col_fn(i / (n - 1), s))
        verts.append(B(p.x, p.y + 0.01, p.z)); cols.append(col_fn(i / (n - 1), 0) * 0.8)
    for i in range(n - 1):
        a = base + i * 3
        faces.append((a, a + 3, a + 5, a + 2)); faces.append((a + 2, a + 5, a + 4, a + 1))


def build_jungle_tree(name='arbre_jungle', seed=1, H=10.0, flat=False):
    """Grand arbre de la forêt amazonienne : tronc clair à contreforts, branches, couronne de touffes bosselées, lianes.
    flat=True : couronne en parasol (arbre émergent)."""
    reset()
    rnd = random.Random(seed)
    root = empty(name)
    mat = white_material(name, 0.9)
    bark = lambda s, j: mix(lin('#5a4a38'), lin('#9a8a72'), 0.35 + 0.35 * math.sin(j * 1.9 + s * 9) * 0.5 + 0.3 * s) * (0.9 + 0.1 * math.sin(j * 5.3))
    path = [Vector((0.25 * math.sin(s * 2.2 + seed), s * H, 0.2 * math.sin(s * 1.7 + seed * 2))) for s in (i / 40 for i in range(41))]
    radii = [(0.5 - 0.28 * s) * (1 + 0.6 * math.exp(-s * 14)) for s in (i / 40 for i in range(41))]
    v, f, c = tube(path, radii, 16, bark)
    ob = make_object('tronc', v, f, c, mat); fix_normals(ob); ob.parent = root
    # Contreforts (racines en planches) au pied
    for k in range(5):
        a = k / 5 * math.tau + rnd.uniform(-0.3, 0.3)
        L = rnd.uniform(1.0, 1.6)
        verts = [B(0, 0, 0), B(math.cos(a) * L, 0, math.sin(a) * L), B(0, rnd.uniform(1.4, 2.2), 0)]
        o = make_object('contrefort', verts, [(0, 1, 2)], [lin('#6e5c46')] * 3, mat)
        m = o.modifiers.new('ep', 'SOLIDIFY'); m.thickness = 0.12
        o.parent = root
    top = path[-1]
    green = [lin('#1f5a24'), lin('#2d7030'), lin('#3f8a36'), lin('#245f2a'), lin('#4a9a3c')]
    tips = []
    nb = 5 if not flat else 6
    for k in range(nb):
        a = k / nb * math.tau + rnd.uniform(-0.4, 0.4)
        y0 = H * rnd.uniform(0.72, 0.92)
        L = rnd.uniform(2.2, 3.4) * (1.3 if flat else 1)
        rise = rnd.uniform(1.0, 2.2) * (0.5 if flat else 1)
        p0 = Vector((path[int(y0 / H * 40)].x, y0, path[int(y0 / H * 40)].z))
        bp = [p0 + Vector((math.cos(a) * L * s, rise * s - 0.4 * s * s, math.sin(a) * L * s)) for s in (i / 8 for i in range(9))]
        v, f, c = tube(bp, [0.16 * (1 - 0.7 * s) for s in (i / 8 for i in range(9))], 8, bark)
        o = make_object('branche', v, f, c, mat); fix_normals(o); o.parent = root
        tips.append(bp[-1])
    tips.append(Vector((top.x, H + 0.3, top.z)))
    for i, t in enumerate(tips):
        g = green[rnd.randrange(len(green))]
        col = lambda p, f, g=g: mix(g * 0.55, g * 1.25, smooth(H * 0.7, H + 2.5, p.y))
        sx = rnd.uniform(1.8, 2.6) * (1.4 if flat else 1)
        _blob(root, mat, (t.x, t.y + 0.4, t.z), (sx, sx * (0.45 if flat else 0.7), sx), col, seed * 10 + i)
    # Lianes qui pendent des branches
    for k in range(4):
        t = tips[rnd.randrange(len(tips) - 1)]
        drop = rnd.uniform(4, 7)
        pts = [Vector((t.x * (1 - s * 0.2), t.y - drop * s, t.z * (1 - s * 0.2) + 0.3 * math.sin(s * 3))) for s in (i / 12 for i in range(13))]
        v, f, c = tube(pts, [0.035] * 13, 6, lambda s, j: lin('#3d5a2a'))
        o = make_object('liane', v, f, c, mat); fix_normals(o); o.parent = root
    export(root, name + '.glb')


def build_fern():
    """Fougère : une dizaine de frondes arquées, découpées en folioles."""
    reset()
    rnd = random.Random(5)
    root = empty('fougere')
    mat = white_material('fougere', 0.8, double=True)
    verts, faces, cols = [], [], []
    for k in range(11):
        a = k / 11 * math.tau + rnd.uniform(-0.2, 0.2)
        fwd, side = Vector((math.cos(a), 0, math.sin(a))), Vector((-math.sin(a), 0, math.cos(a)))
        L = rnd.uniform(0.9, 1.4)
        spine = [fwd * (L * s) + Vector((0, 0.9 * s - 0.85 * s * s, 0)) for s in (i / 14 for i in range(15))]
        widths = [0.16 * math.sin(math.pi * min(1, (i / 14) * 1.1)) * (1 + 0.35 * (i % 2)) + 0.005 for i in range(15)]
        g = rnd.uniform(0.85, 1.15)
        _leaf_strip(verts, faces, cols, spine, side, widths, lambda t, s, g=g: mix(lin('#1f5a1f'), lin('#5fae3a'), t * 0.8 + 0.1 * s) * g)
    o = make_object('frondes', verts, faces, cols, mat); o.parent = root
    export(root, 'fougere.glb')


def build_banana():
    """Bananier sauvage (héliconia) : tige courte, 7 grandes feuilles larges et arquées, un peu déchirées."""
    reset()
    rnd = random.Random(9)
    root = empty('bananier')
    mat = white_material('bananier', 0.7, double=True)
    v, f, c = tube([Vector((0, s * 1.4, 0)) for s in (i / 8 for i in range(9))], [0.12 - 0.04 * s for s in (i / 8 for i in range(9))], 10,
                   lambda s, j: mix(lin('#4a6a2a'), lin('#7a9a3a'), s))
    o = make_object('tige', v, f, c, mat); fix_normals(o); o.parent = root
    verts, faces, cols = [], [], []
    for k in range(7):
        a = k / 7 * math.tau + rnd.uniform(-0.3, 0.3)
        fwd, side = Vector((math.cos(a), 0, math.sin(a))), Vector((-math.sin(a), 0, math.cos(a)))
        L = rnd.uniform(1.6, 2.2)
        y0 = 1.0 + 0.35 * rnd.random()
        spine = [Vector((0, y0, 0)) + fwd * (L * s) + Vector((0, 1.1 * s - 1.3 * s * s, 0)) for s in (i / 16 for i in range(17))]
        widths = [0.38 * math.sin(math.pi * (i / 16)) ** 0.6 * (0.75 if (i * 7 + k) % 5 == 0 else 1) + 0.01 for i in range(17)]
        _leaf_strip(verts, faces, cols, spine, side, widths, lambda t, s: mix(lin('#2a6a24'), lin('#6ab84a'), 0.3 + 0.5 * t + 0.15 * s))
    o = make_object('feuilles', verts, faces, cols, mat); o.parent = root
    export(root, 'bananier.glb')


def build_hut():
    """Cabane de bûcherons au bord de la rivière : plancher sur pilotis, murs de planches ouverts devant,
    toit de palmes à deux pans avec franges, échelle, bidons et outils. Entrée face à +Z (la rivière)."""
    reset()
    root = empty('cabane')
    mat = white_material('cabane', 0.9)
    wood = lambda p, f: mix(lin('#6b4a2e'), lin('#9a7448'), 0.5 + 0.5 * math.sin(p.x * 23 + p.y * 3))
    for x in (-1.6, 1.6):                                                                    # pilotis (s'arrêtent sous le toit)
        for z in (-1.2, 1.2):
            part(root, mat, 'cyl', (0.14, 2.55, 0.14), (x, 1.275, z), '#5a4028', 0.02, sides=10)
    part(root, mat, 'box', (3.6, 0.1, 2.8), (0, 0.7, 0), wood, 0.02)                        # plancher
    for i in range(9):                                                                       # planches du mur du fond
        part(root, mat, 'box', (0.38, 1.7, 0.05), (-1.55 + i * 0.39, 1.6, -1.3), wood, 0.015)
    for x in (-1.75, 1.75):
        for i in range(6):
            part(root, mat, 'box', (0.05, 1.7, 0.4), (x, 1.6, -1.1 + i * 0.42), wood, 0.015)
    # Toit de palmes : deux pans pleins faits de trois rangées de chaume qui se chevauchent (comme des tuiles),
    # faîtage en bois, pignons fermés par des planches. Pas de pièces qui pendent dans le vide.
    A, RY = 0.62, 3.72                                                                       # pente du toit, hauteur du faîtage
    thatch = lambda p, f: mix(lin('#8a7a42'), lin('#c9b06a'), 0.5 + 0.5 * math.sin(p.x * 13 + p.z * 5)) * (0.85 + 0.15 * math.sin(p.x * 41))
    for s in (-1, 1):
        part(root, mat, 'box', (4.3, 0.1, 2.15), (0, RY - 1.05 * math.sin(A) - 0.06, s * 1.05 * math.cos(A)), thatch, 0.03, rot=(s * A, 0, 0))
        for k, d in enumerate((0.45, 1.05, 1.68)):                                           # rangées, de haut en bas
            off = 0.07 + 0.05 * k
            part(root, mat, 'box', (4.45 - 0.05 * k, 0.16, 0.85),
                 (0, RY - d * math.sin(A) + off * math.cos(A), s * (d * math.cos(A) + off * math.sin(A))), thatch, 0.07, rot=(s * A, 0, 0))
    part(root, mat, 'cyl', (0.16, 4.6, 0.16), (0, RY + 0.12, 0), '#5a4028', 0.03, rot=(0, 0, math.pi / 2), sides=12)  # faîtage
    gv, gf, gc = [], [], []
    for x in (-1.78, 1.78):                                                                  # pignons triangulaires en planches
        b = len(gv)
        gv += [B(x, 2.45, -1.62), B(x, 2.45, 1.62), B(x, RY - 0.05, 0)]
        gc += [lin('#6b4a2e')] * 3
        gf.append((b, b + 1, b + 2))
    o = make_object('pignons', gv, gf, gc, white_material('pignons', 0.9, double=True)); o.parent = root
    # Échelle vers la rivière
    for x in (-0.3, 0.3):
        part(root, mat, 'box', (0.07, 1.0, 0.07), (x, 0.4, 1.75), '#5a4028', 0.02, rot=(0.45, 0, 0))
    for k in range(3):
        part(root, mat, 'box', (0.62, 0.05, 0.06), (0, 0.15 + k * 0.25, 1.85 - k * 0.11), '#6b4a2e', 0.01)
    # Bidons d'essence
    for x, c in ((0.5, '#b8402a'), (0.85, '#2f5f8a')):
        part(root, mat, 'cyl', (0.26, 0.42, 0.26), (x, 0.96, -0.8), c, 0.03, sides=16)
    export(root, 'cabane.glb')


def build_canoe():
    """Pirogue en bois creusé (longue, étroite, pointes relevées)."""
    reset()
    root = empty('pirogue')
    mat = white_material('pirogue', 0.85, double=True)
    verts, faces, cols = [], [], []
    N, M = 30, 12
    for i in range(N + 1):
        s = i / N
        z = -2.2 + 4.4 * s
        w = 0.42 * math.sin(math.pi * s) ** 0.7
        lift = 0.18 * (abs(s - 0.5) * 2) ** 3
        for j in range(M + 1):
            a = math.pi * j / M
            verts.append(B(-math.cos(a) * w, 0.32 + lift - math.sin(a) * 0.32 * math.sin(math.pi * s) ** 0.5, z))
            cols.append(mix(lin('#4a3020'), lin('#8a6040'), j / M if j < M / 2 else 1 - j / M))
    for i in range(N):
        for j in range(M):
            a = i * (M + 1) + j
            faces.append((a, a + 1, a + M + 2, a + M + 1))
    o = make_object('coque', verts, faces, cols, mat); o.parent = root
    export(root, 'pirogue.glb')


os.makedirs(OUT, exist_ok=True)
if '--perso' in sys.argv:
    build_perso()
elif '--palmier' in sys.argv:      # palmier seul
    build_palm()
elif '--requin' in sys.argv:       # requin seul (ajouter --apercu pour les images de contrôle)
    build_shark()
elif '--fille' in sys.argv:        # variantes des vidéos : fille (queue de cheval), adultes
    build_perso(fille=True)
    build_perso(adulte=True)
    build_perso(fille=True, adulte=True)
elif '--lunettes' in sys.argv:     # Juliane aujourd'hui (vidéo) : adulte, queue de cheval, lunettes
    build_perso(fille=True, adulte=True, lunettes=True)
elif '--cine' in sys.argv:         # têtes des vidéos (visage animé par src/cinema/face.js), sans toucher aux persos du jeu
    for fi, ad, lu in [(False, False, False), (True, False, False), (False, True, False), (True, True, False), (True, True, True)]:
        build_perso(fille=fi, adulte=ad, lunettes=lu, film=True)
elif '--classe' in sys.argv:       # salle de classe de Tilly (vidéos)
    build_classroom()
    build_desk()
elif '--sieges' in sys.argv:       # Juliane : sièges, cabine, avion
    build_seats()
    build_cabin()
    build_plane()
elif '--avion' in sys.argv:        # avion seul (Juliane)
    build_plane()
elif '--jungle' in sys.argv:       # décor de la jungle (Juliane)
    build_jungle_tree('arbre_jungle', 1, 10.0)
    build_jungle_tree('arbre_jungle2', 4, 13.0, flat=True)
    build_fern()
    build_banana()
    build_hut()
    build_canoe()
elif '--cabine' in sys.argv:       # cabine + sièges (Juliane)
    build_seats()
    build_cabin()
elif '--plage' in sys.argv:        # décor des vidéos : hôtel thaï, parasols, transats, bateau, colline
    build_hotel()
    build_parasol('parasol', '#ff3b5c', '#ffffff')
    build_parasol('parasol2', '#00b8c8', '#fff3c4')
    build_lounger()
    build_longtail()
    build_hill()
else:
    if '--volcan' not in sys.argv:
        build_palm()
        build_rock()
        build_shark()
    build_volcano()
