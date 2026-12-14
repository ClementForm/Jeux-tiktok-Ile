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
def build_perso():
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
    def loft(name, sides, rows, palette, transform=None, paint=None, angles=None, trim=None):
        verts, faces, colors = parts[name]
        prev = []
        for i, (y, rx, rz, *offset) in enumerate(rows):
            x, z = offset or (0, 0)
            col = mix(*palette, i / (len(rows) - 1))
            ring = []
            for j in range(sides if rx else 1):
                a = angles(y, j) if angles else math.tau * j / sides
                p = Vector((x + rx * math.sin(a), y, z + rz * math.cos(a)))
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
    def hairline(y, j):
        # Deux sommets proches à chaque tempe pour une limite de couleur nette.
        side = min(j, 22-j)
        edge = math.radians(69 + max(0, -y-53)*.48 - 7*math.exp(-((y+47)/24)**2))
        a = edge * side/6 if side <= 6 else edge + .018 + (math.pi-edge-.018)*(side-7)/4
        return a if j < 11 else -a

    def complexion(p, col, a):
        if abs(a) > hairline(p.y, 6) + .009:
            return mix(*hair, (p.y + 175) / 340)
        blush = math.exp(-((abs(p.x)-128)/39)**2 - ((p.y+64)/32)**2)
        return mix(col, lin('ff604d'), .9 * blush) * (1 - .27*smooth(0, 60, p.y))

    loft('fixe', 22, [
        (-180, 0, 0), (-172, 81, 74), (-149, 143, 124),
        (-118, 178, 150), (-87, 196, 169), (-50, 206, 181), (0, 209, 184),
        (64, 199, 175)
    ], skin, paint=complexion, angles=hairline)
    for s in (-1, 1):
        loft('fixe', 9, [
            (-23, 0, 0), (13, 43, 44), (44, 32, 33), (50, 0, 0)
        ], skin, lambda p: Vector((s*(201+p.x), p.z-49, p.y)),
             paint=lambda p, col, a: lin('ef7b50') if p.y == 50 else col)

    # Grandes ondulations et mèches rabattues du même côté, vues en plongée.
    def wave(p):
        phase = 5 * math.atan2(p.x, p.z) + .019*p.y
        scale = 1 + .027*math.sin(phase)
        return Vector((p.x*scale, p.y + 3*math.sin(phase), p.z*scale))

    loft('fixe', 18, [
        (78, 196, 170), (129, 194, 169),
        (157, 165, 141, -6, 0), (181, 108, 91, -15, 0), (193, 0, 0, -33, 0)
    ], hair, wave, lambda p, col, a: col * (.92 + .26*math.sin(5*a + .019*p.y)))
    for x, z, h, width in [(-50, 65, 213, 94), (72, 81, 198, 76)]:
        loft('fixe', 8, [
            (118, width, 69, x+14, z), (h-43, width, 68, x, z+6),
            (h-13, width*.76, 51, x-33, z+5), (h, 0, 0, x-104, z-8)
        ], (lin('55221c'), lin('b35b28')))

    # Bandeau légèrement de biais, avec deux pans noués sur le côté.
    def slant(p):
        return Vector((p.x, p.y - .055*p.x, p.z))

    loft('teinte', 20, [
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
    for s in (-1, 1):
        def eye(p):
            return Vector((s*(80 + .924*p.x + .382*p.y), -38 + p.z,
                           164 - .382*p.x + .924*p.y + .135*p.z))
        loft('fixe', 16, [
            (-14, 49, 56), (6, 47, 54), (16, 0, 0)
        ], (lin('edf5ff'), white), eye)
        loft('fixe', 16, [(10, 34, 43), (21, 0, 0)], (ink, ink),
             lambda p: eye(p + Vector((-5, 0, 3))),
             paint=lambda p, col, a: mix(ink, lin('633025'), smooth(0, 41, -p.z)))
        loft('fixe', 8, [(19, 11, 12), (22, 0, 0)],
             (white, white), lambda p: eye(p + Vector((-5-s*10, 0, 19))))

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

    def smile(t, edge):
        y = -112 + 16*t*t + edge*(6 - 4*t**4)
        return 34*t, y, 153 + .61*(y+118) - 2.6*t*t

    features = list(ribbon(6, smile, (lin('431420'), lin('691d25'))))
    for s in (-1, 1):
        def brow(t, edge):
            x = 81 + 30*t
            y = 31 - 10*t*t - 2*t + edge*(6 - 4*t**4)
            return s*x, y, (185-.14*y)*math.sqrt(1-(x/205)**2) + 2
        features.extend(ribbon(5, brow, (lin('3d1c1c'), lin('76321c'))))

    # Sommet à 0,80, même avec l'inclinaison de la tête.
    from mathutils import Matrix
    tilt = Matrix.Rotation(math.radians(-9), 3, 'X')
    head = parts['fixe'][0] + parts['teinte'][0]
    for v in head:
        v.rotate(tilt)
    rise = 800 - max(p.y for p in head)
    for v in head:
        v.y += rise

    # T-shirt et bas du short. Les manches restent sur les épaules.
    loft('teinte', 14, [
        (210, 0, 0), (212, 132, 103), (227, 143, 111), (286, 139, 107),
        (365, 127, 91), (399, 101, 76), (449, 0, 0)
    ], cotton, trim={2: (lin('d0d0d0'), white)})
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

    total = 0
    for name, (verts, faces, colors) in parts.items():
        pivot = pivots[name]
        local = [B(*((p-pivot) * .001)) for p in verts]
        material = {'teinte': tint, 'fixe': body}.get(name, fixed)
        ob = make_object(name, local, faces, colors, material)
        fix_normals(ob)
        if name == 'fixe':
            for i in features + list(strap_faces):
                face = ob.data.polygons[i]
                outward = B(0, 0, 1)
                if i in strap_faces:
                    outward = Vector((face.center.x, face.center.y, 0))
                if face.normal.dot(outward) < 0:
                    face.flip()
            ob.data.update()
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
    assert total < 2000
    export(root, 'perso.glb')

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
    target = B(0, .4, 0)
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
    cam.data.ortho_scale = .98
    for view, az, el in [('face', 0, 0), ('trois_quarts', 36, 35), ('rouge', 36, 35)]:
        if view == 'rouge':
            player.inputs[2].default_value = (*lin('f02835'), 1)
        a, e = math.radians(az), math.radians(el)
        direction = B(math.sin(a)*math.cos(e), math.sin(e), math.cos(a)*math.cos(e))
        cam.location = target + direction * 4
        cam.rotation_euler = (-direction).to_track_quat('-Z', 'Y').to_euler()
        scene.render.filepath = os.path.join(os.path.dirname(os.path.abspath(__file__)),
                                             'preview', 'perso_' + view + '.png')
        bpy.ops.render.render(write_still=True)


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


os.makedirs(OUT, exist_ok=True)
if '--perso' in sys.argv:
    build_perso()
elif '--palmier' in sys.argv:      # palmier seul
    build_palm()
elif '--requin' in sys.argv:       # requin seul (ajouter --apercu pour les images de contrôle)
    build_shark()
else:
    if '--volcan' not in sys.argv:
        build_palm()
        build_rock()
        build_shark()
    build_volcano()
