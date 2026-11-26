"""Evaluate OBJ8 rigid animation transforms for local character previews only."""
import math


def multiply(a, b):
    return [[sum(a[r][k]*b[k][c] for k in range(4)) for c in range(4)] for r in range(4)]


def identity():
    return [[float(r == c) for c in range(4)] for r in range(4)]


def translation(values):
    out = identity()
    for i in range(3):
        out[i][3] = values[i]
    return out


def rotation(axis, degrees):
    length = math.sqrt(sum(v*v for v in axis))
    x, y, z = [v/length for v in axis]
    angle = math.radians(degrees)
    c, s, t = math.cos(angle), math.sin(angle), 1-math.cos(angle)
    return [[t*x*x+c, t*x*y-s*z, t*x*z+s*y, 0],
            [t*x*y+s*z, t*y*y+c, t*y*z-s*x, 0],
            [t*x*z-s*y, t*y*z+s*x, t*z*z+c, 0], [0, 0, 0, 1]]


def interpolate(keys, value):
    keys = sorted(keys)
    if value <= keys[0][0]:
        return keys[0][1:]
    if value >= keys[-1][0]:
        return keys[-1][1:]
    for a, b in zip(keys, keys[1:]):
        if a[0] <= value <= b[0]:
            f = (value-a[0])/(b[0]-a[0])
            return [x+(y-x)*f for x, y in zip(a[1:], b[1:])]


def rest_geometry(lines):
    rows = [line.split() for line in lines if line.strip()]
    vertices = [list(map(float, r[1:])) for r in rows if r[0] == 'VT']
    indices = [int(v) for r in rows if r[0] in ('IDX', 'IDX10') for v in r[1:]]
    matrix = identity()
    stack, out = [], []
    animation, keys, dataref, axis = None, [], '', None
    value = lambda ref: 1.0 if ref in ('sim/graphics/view/view_is_external', 'sim/flightmodel/forces/g_nrml') else 0.0
    hidden = False
    for row in rows:
        command, args = row[0], row[1:]
        if command == 'ANIM_begin':
            stack.append((matrix, hidden))
        elif command == 'ANIM_end':
            matrix, hidden = stack.pop()
        elif command in ('ANIM_hide', 'ANIM_show'):
            inside = float(args[0]) <= value(args[2]) <= float(args[1])
            hidden = hidden or (inside if command == 'ANIM_hide' else not inside)
        elif command == 'ANIM_trans':
            coordinates = list(map(float, args[:6]))
            f = 0
            if len(args) >= 9 and args[8] != 'none' and float(args[7]) != float(args[6]):
                f = max(0, min(1, (value(args[8])-float(args[6]))/(float(args[7])-float(args[6]))))
            matrix = multiply(matrix, translation([coordinates[i]+(coordinates[i+3]-coordinates[i])*f for i in range(3)]))
        elif command == 'ANIM_rotate':
            angle = float(args[3])
            if len(args) >= 8 and args[7] != 'none' and float(args[6]) != float(args[5]):
                f = max(0, min(1, (value(args[7])-float(args[5]))/(float(args[6])-float(args[5]))))
                angle += (float(args[4])-angle)*f
            matrix = multiply(matrix, rotation(list(map(float, args[:3])), angle))
        elif command in ('ANIM_trans_begin', 'ANIM_rotate_begin'):
            animation, keys, dataref = command, [], args[-1]
            axis = list(map(float, args[:3])) if command == 'ANIM_rotate_begin' else None
        elif command in ('ANIM_trans_key', 'ANIM_rotate_key'):
            keys.append(list(map(float, args)))
        elif command in ('ANIM_trans_end', 'ANIM_rotate_end'):
            values = interpolate(keys, value(dataref))
            transform = translation(values) if animation == 'ANIM_trans_begin' else rotation(axis, values[0])
            matrix = multiply(matrix, transform)
        elif command == 'TRIS' and not hidden:
            start, count = map(int, args[:2])
            for index in indices[start:start+count]:
                v = vertices[index]
                point = [sum(matrix[r][c]*v[c] for c in range(3))+matrix[r][3] for r in range(3)]
                normal = [sum(matrix[r][c]*v[3+c] for c in range(3)) for r in range(3)]
                out.append([*point, *normal, *v[6:]])
    return out, list(range(len(out)))
