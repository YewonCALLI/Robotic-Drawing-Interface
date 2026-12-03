"""Paste into a Rhino 8 Grasshopper Python 3 Script component.

Opening the definition starts the Bottle Pattern bridge inside Rhino: the tablet editor is
served on port 8765, and each pattern a tablet sends redraws this component automatically.
Patterns arrive as one layer per marker (White, Gold, Silver, Bronze, Red, Blue, Green, Black).

Inputs (Item access, all optional except bottle):
  bottle  (Brep)   bottle body to map onto
  front   (float)  angle of the bottle's front in degrees (0 = world +X, 90 = world +Y)
  marker  (str)    marker to send to the robot: a name ("Gold") or its number (0-7)
  bake    (bool)   Button: bake every marker into Rhino layers "Bottle Pattern::<marker>"
  project (str)    folder containing bridge.py and out/; defaults to this .gh file's folder
  port    (int)    defaults to 8765
  count      (int)   number of bottles standing in a row that share ONE image (1-12)
  gap        (float) space between the bottles (mm). The image keeps going across the gaps
                     (those parts are lost), so the drawing reads as one when they stand together
  part       (int)   the bottle to draw now (1 = left ... count). It stands at the work station
                     (the referenced bottle) and only gets its share of the image
  projection (str)   'parallel' = flat front view (like a slide projector), or
                     'normal'   = wrapped around the bottle, `sweep` degrees per bottle
                     'two points' = a slide projector at `projector` aimed at `target`
  projector (Point3d) 'two points': where the projector stands (input; also an output name)
  target  (Point3d)  'two points': where it aims. Rays run parallel to projector -> target,
                     the image plane is perpendicular to them and centred on target, and each
                     ray draws on the first bottle it meets. `scale` sets the size, `move` is
                     ignored. In this mode the row preview stays fixed (bottle 1 on the
                     referenced bottle) so it always matches the points; the robot curves
                     of `part` are still moved onto the referenced bottle
  move    (Point3d)  Pattern Position (MD Slider 0-1) of the shared image
  scale   (float)    Pattern Scale (1 = the image fills the row of bottles)
  sweep   (float)    'normal' projection: degrees each bottle is wrapped, centred on `front`
                     (1-360, default 180). The robot only reaches about the front half.
  show_row   (bool)  preview the whole row of bottles (default True). Off = faster
  One bottle + 'normal' = the original single-bottle mapping (the Toolpath places it).
Outputs:
  flat, mapped     trees with one branch per marker: {0} White ... {7} Black
  selected         mapped curves of the `marker` input only (feed this to the robot);
                   with `marker` empty it is the same as `combined`
  combined         every marker's mapped curves in one list, exactly like the old `mapped` output
  markers          which markers this pattern uses
  body             the bottle Brep the pattern was mapped onto; connect it to the robot
                   planes component's `bottle` input so curves and planes use the same body
  row              every bottle of the row; the selected one stands at the station (preview)
  preview          the drawing on every bottle of the row (preview)
  projector        the image frame in front of the row (parallel), or for 'two points' the
                   frame perpendicular to the rays + the projector -> target line
  tags             the number of every bottle, 'DRAW' on the selected one (preview)
  placed           the bottle number when this component already placed + scaled the image
                   (0 = not placed) -> Toolpath `half`, so the Toolpath doesn't move it again
  code, editor, tablet
  Keep the built-in out output for status.
"""
import math
import os
import sys

import System
import System.Drawing
import Rhino
import Rhino.Geometry as rg
import scriptcontext as sc
from Grasshopper import DataTree
from Grasshopper.Kernel.Data import GH_Path

BAND_HEIGHT = 0.34   # drawn patterns: band height as a share of the body height (180° wide)
MAX_BAND = 0.6       # photo patterns may grow up to this share of the body height
DEFAULT_PORT = 8765
SERVER_KEY = "BottlePatternBridge.server"
BAKE_PARENT = "Bottle Pattern"
# Layer colours for baking; same order as bridge.MARKERS.
MARKER_COLORS = [(255, 255, 255), (201, 162, 39), (168, 169, 173), (160, 100, 44),
                 (224, 49, 49), (28, 100, 214), (43, 147, 72), (0, 0, 0)]


def find_project():
    given = globals().get("project")
    if given:
        return os.path.abspath(str(given))
    document = ghenv.Component.OnPingDocument()
    if document is not None and document.FilePath:
        return os.path.dirname(document.FilePath)
    return None


def load_bridge(folder):
    if not folder or not os.path.isfile(os.path.join(folder, "bridge.py")):
        raise ValueError("Save this .gh file in the folder with bridge.py, or set the `project` input to that folder.")
    if not os.path.isdir(os.path.join(folder, "out")):
        raise ValueError("The editor isn't built: `out/` is missing next to bridge.py.")
    folder = os.path.normcase(os.path.abspath(folder))
    # Python caches `bridge` per Rhino session; drop it if it came from another copy of the project,
    # otherwise that copy's (older) out/ keeps being served.
    loaded = sys.modules.get("bridge")
    if loaded is not None and os.path.normcase(os.path.dirname(os.path.abspath(loaded.__file__))) != folder:
        del sys.modules["bridge"]
    if folder in sys.path:
        sys.path.remove(folder)
    sys.path.insert(0, folder)
    import bridge
    return bridge


def ensure_server(bridge, port):
    """Start the server once per Rhino session; restart it if the port or the bridge.py copy changes."""
    running = sc.sticky.get(SERVER_KEY)
    if running is not None and running[0] == port and running[-1] is bridge:
        return
    if running is not None:
        running[1].shutdown()
        running[1].server_close()
        del sc.sticky[SERVER_KEY]
    # 0.0.0.0 so tablets on the same network can reach the editor.
    server = bridge.start(bind="0.0.0.0", port=port)
    sc.sticky[SERVER_KEY] = (port, server, bridge)


def listen_for_patterns(bridge):
    """Recompute this component on the UI thread when a tablet sends a pattern."""
    component = ghenv.Component

    def expire():
        try:
            if component.OnPingDocument() is not None:
                component.ExpireSolution(True)
        except Exception:
            pass

    def on_pattern(_pattern):
        Rhino.RhinoApp.InvokeOnUiThread(System.Action(expire))

    bridge.listeners[str(component.InstanceGuid)] = on_pattern


def pick_marker(value, names):
    """Accept a marker name (any case) or its number; None when nothing is chosen."""
    if value is None or str(value).strip() == "":
        return None
    text = str(value).strip()
    try:
        index = int(float(text))
    except ValueError:
        lowered = [name.lower() for name in names]
        if text.lower() not in lowered:
            raise ValueError("Unknown marker '{}'. Use one of: {}".format(text, ", ".join(names)))
        return lowered.index(text.lower())
    if not 0 <= index < len(names):
        raise ValueError("Marker number must be 0-{}.".format(len(names) - 1))
    return index


def shape(points, tolerance):
    unique = []
    for point in points:
        if not unique or unique[-1].DistanceTo(point) > tolerance:
            unique.append(point)
    return rg.PolylineCurve(unique) if len(unique) > 1 else unique[0]


def samples(stroke):
    """Interpolate the 2D path before mapping to the curved surface."""
    yield stroke[0]
    for (ax, ay), (bx, by) in zip(stroke, stroke[1:]):
        steps = max(1, int(math.ceil(max(abs(bx - ax), abs(by - ay)) / 0.01)))
        for index in range(1, steps + 1):
            t = index / float(steps)
            yield ax + t * (bx - ax), ay + t * (by - ay)


class BottleMapper(object):
    """Projects normalized pattern points onto the bottle body, caching ray hits."""

<<<<<<< HEAD
    def __init__(self, body, front_degrees, center, tolerance, aspect=None, sweep=None):
=======
    def __init__(self, body, front_degrees, center, tolerance, aspect=None, size=None):
>>>>>>> f28a547dd14c470bed8d576bfc4b8e63df397e5f
        bounds = body.GetBoundingBox(True)
        if not bounds.IsValid or bounds.Max.Z - bounds.Min.Z <= tolerance:
            raise ValueError("Reference an upright bottle body Brep.")
        self.body, self.front, self.tolerance = body, front_degrees, tolerance
        self.reach = 2 * bounds.Min.DistanceTo(bounds.Max)
        self.axis = bounds.Center
        self.base, self.span = bounds.Min.Z, bounds.Max.Z - bounds.Min.Z
        self.cache = {}
        self.missed = 0
<<<<<<< HEAD
        # Drawn patterns: `sweep` degrees (default the front 180) x BAND_HEIGHT. Photo patterns (with
        # `aspect`, width/height): the largest area with the photo's real proportions within sweep x MAX_BAND.
        max_sweep = float(sweep) if sweep else 180.0
        self.sweep, self.band = max_sweep, BAND_HEIGHT
        if aspect:
=======
        # Drawn patterns: the front 180 degrees x BAND_HEIGHT. Photo patterns (with `aspect`, width/height):
        # the largest area with the photo's real proportions within 180 degrees x MAX_BAND.
        # Patterns with `size` ([width, height] in mm): exactly that size, measured along the surface,
        # never scaled, even when it is bigger than the bottle (parts off the body count as missed samples).
        self.sweep, self.band = 180.0, BAND_HEIGHT
        if size:
            radius = self.radius_at(min(1 - MAX_BAND / 2, max(MAX_BAND / 2, center)), bounds)
            to_model = Rhino.RhinoMath.UnitScale(Rhino.UnitSystem.Millimeters, Rhino.RhinoDoc.ActiveDoc.ModelUnitSystem)
            width, height = size[0] * to_model, size[1] * to_model
            self.sweep, self.band = math.degrees(width / radius), height / self.span
        elif aspect:
>>>>>>> f28a547dd14c470bed8d576bfc4b8e63df397e5f
            radius = self.radius_at(min(1 - MAX_BAND / 2, max(MAX_BAND / 2, center)), bounds)
            max_width, max_height = math.radians(max_sweep) * radius, MAX_BAND * self.span
            if max_width / max_height > aspect:
                height = max_height
                width = aspect * height
            else:
                width = max_width
                height = width / aspect
            self.sweep, self.band = math.degrees(width / radius), height / self.span
        self.height = center if self.band >= 1 else min(1 - self.band / 2, max(self.band / 2, center))

    def radius_at(self, level, bounds):
        """Distance from the axis to the surface at the front, at `level` (0-1) of the body height."""
        z = self.base + self.span * level
        start = rg.Point3d(self.axis.X, self.axis.Y, z)
        azimuth = math.radians(self.front)
        end = rg.Point3d(self.axis.X + self.reach * math.cos(azimuth), self.axis.Y + self.reach * math.sin(azimuth), z)
        ok, _, hits = rg.Intersect.Intersection.CurveBrep(rg.LineCurve(start, end), self.body, self.tolerance)
        if ok and hits and len(hits):
            return max(start.DistanceTo(hit) for hit in hits)
        return min(bounds.Max.X - bounds.Min.X, bounds.Max.Y - bounds.Min.Y) / 2

    def point(self, x, y):
        key = (round(x, 7), round(y, 7))
        if key not in self.cache:
            azimuth = math.radians(self.front + (x - 0.5) * self.sweep)
            z = self.base + self.span * (self.height + (0.5 - y) * self.band)
            start = rg.Point3d(self.axis.X, self.axis.Y, z)
            end = rg.Point3d(self.axis.X + self.reach * math.cos(azimuth),
                             self.axis.Y + self.reach * math.sin(azimuth), z)
            ok, _, hits = rg.Intersect.Intersection.CurveBrep(rg.LineCurve(start, end), self.body, self.tolerance)
            self.cache[key] = max(hits, key=start.DistanceTo) if ok and hits and len(hits) else None
        return self.cache[key]

    def strokes(self, strokes):
        mapped = []
        for stroke in strokes:
            segment = []
            for x, y in samples(stroke):
                point = self.point(x, y)
                if point is None:
                    self.missed += 1
                    if segment:
                        mapped.append(shape(segment, self.tolerance))
                        segment = []
                else:
                    segment.append(point)
            if segment:
                mapped.append(shape(segment, self.tolerance))
        return mapped


def to_tree(branches):
    """{marker index: [geometry]} -> DataTree with branch {marker index}."""
    tree = DataTree[object]()
    for index, items in branches:
        path = GH_Path(index)
        tree.EnsurePath(path)
        for item in items:
            tree.Add(item, path)
    return tree


def bake_layers(branches, names):
    """Replace the contents of 'Bottle Pattern::<marker>' layers with the mapped geometry."""
    doc = Rhino.RhinoDoc.ActiveDoc
    parent_index = doc.Layers.FindByFullPath(BAKE_PARENT, -1)
    if parent_index < 0:
        parent = Rhino.DocObjects.Layer()
        parent.Name = BAKE_PARENT
        parent_index = doc.Layers.Add(parent)
    parent_id = doc.Layers[parent_index].Id
    baked = 0
    for index, items in branches:
        full_path = "{}::{}".format(BAKE_PARENT, names[index])
        layer_index = doc.Layers.FindByFullPath(full_path, -1)
        if layer_index < 0:
            layer = Rhino.DocObjects.Layer()
            layer.Name = names[index]
            layer.ParentLayerId = parent_id
            layer.Color = System.Drawing.Color.FromArgb(*MARKER_COLORS[index])
            layer_index = doc.Layers.Add(layer)
        for old in doc.Objects.FindByLayer(doc.Layers[layer_index]) or []:
            doc.Objects.Delete(old, True)
        attributes = Rhino.DocObjects.ObjectAttributes()
        attributes.LayerIndex = layer_index
        for item in items:
            if isinstance(item, rg.Point3d):
                doc.Objects.AddPoint(item, attributes)
            else:
                doc.Objects.AddCurve(item, attributes)
            baked += 1
    doc.Views.Redraw()
    return baked


def clip_stroke(stroke, lower_x, upper_x):
    """Keep the parts of a stroke between lower_x and upper_x, with exact cuts at the edges.
    Never joins disconnected strokes."""
    fragments, run = [], []
    for start, end in zip(stroke, stroke[1:]):
        dx = end[0] - start[0]
        first, last = 0.0, 1.0
        if abs(dx) < 1e-14:
            if not lower_x <= start[0] <= upper_x:
                if len(run) > 1:
                    fragments.append(run)
                run = []
                continue
        else:
            entry, exit_ = sorted(((lower_x - start[0]) / dx, (upper_x - start[0]) / dx))
            first, last = max(0.0, entry), min(1.0, exit_)
            if last <= first:
                if len(run) > 1:
                    fragments.append(run)
                run = []
                continue
        a = (start[0] + dx * first, start[1] + (end[1] - start[1]) * first)
        b = (start[0] + dx * last, start[1] + (end[1] - start[1]) * last)
        if run and math.hypot(run[-1][0] - a[0], run[-1][1] - a[1]) > 1e-9:
            if len(run) > 1:
                fragments.append(run)
            run = []
        if not run:
            run = [a]
        run.append(b)
        if last < 1.0 - 1e-12:
            if len(run) > 1:
                fragments.append(run)
            run = []
    if len(run) > 1:
        fragments.append(run)
    return fragments


class JoinedMapper(object):
    """One frontal image shared by `count` bottles standing in a row, `gap` mm apart.

    The bottle being drawn (`part`) stands at the work station (the referenced body) and only
    its share of the image is mapped onto it. Transform (move / scale) before clipping;
    scale 1 fits 94% of the row width. The robot path builder must not recenter again.
    """
    def __init__(self, body, front, center, tolerance, aspect, part, count, gap, move, scale, sweep=None):
        self.body, self.part, self.count, self.gap = body, part, count, gap
        self.box = body.GetBoundingBox(True)
        self.axis = self.box.Center
        self.span = self.box.Max.Z - self.box.Min.Z
        self.front = front
        angle = math.radians(front)
        self.normal = rg.Vector3d(math.cos(angle), math.sin(angle), 0)
        self.right = rg.Vector3d(-math.sin(angle), math.cos(angle), 0)
        # The supplied bottle is upright and rotationally symmetric.
        self.diameter = min(self.box.Max.X - self.box.Min.X, self.box.Max.Y - self.box.Min.Y)
        # sweep None: flat front view, one bottle = one diameter of image width.
        # sweep given: each bottle wraps `sweep` degrees (arc length in mm).
        self.wrap = float(sweep) if sweep else None
        self.bottle_mm = (math.radians(self.wrap) * self.diameter / 2.0) if self.wrap else self.diameter
        self.total = count * self.bottle_mm + (count - 1) * gap          # the whole row, in mm
        self.width = self.total * 0.94
        self.image_height = self.width / float(aspect) if aspect else self.span * BAND_HEIGHT
        self.scale = float(scale if scale is not None else 1.0)
        if self.scale <= 0:
            raise ValueError('Pattern Scale must be greater than zero.')
        self.offset = float(move.X) - 0.5 if move is not None else 0.0
        self.height = float(move.Y) if move is not None else float(center)
        self.zmid = self.box.Min.Z + self.span * self.height
        # left / right edge of the image, as a share (0-1) of the row
        self.u_range = (0.5 - 0.47 * self.scale + self.offset, 0.5 + 0.47 * self.scale + self.offset)
        self.reach = 2 * self.box.Diagonal.Length
        self.tolerance = min(0.001, tolerance)
        # share of the image (0-1) that falls on this bottle
        self.lo = (part - 1) * (self.bottle_mm + gap) / self.total
        self.hi = self.lo + self.bottle_mm / self.total
        cache_key = 'JoinedRays.' + str(ghenv.Component.InstanceGuid) + '.' + str(part)
        signature = (body.DataCRC(0), front, self.zmid, self.image_height, self.diameter, self.tolerance,
                     self.wrap, count, gap, part)
        stored = sc.sticky.get(cache_key)
        if stored is None or stored[0] != signature or len(stored[1]) > 40000:
            stored = (signature, {})
            sc.sticky[cache_key] = stored
        self.cache, self.missed = stored[1], 0
        self.band = self.image_height * self.scale / self.span
        self.sweep = 180.0

    def transform_stroke(self, stroke):
        return [(0.5 + (x - 0.5) * 0.94 * self.scale + self.offset,
                 0.5 + (y - 0.5) * self.scale) for x, y in stroke]

    def point(self, u, v):
        key = (round(u, 10), round(v, 10))
        if key not in self.cache:
            z = self.zmid + (0.5 - v) * self.image_height
            # this bottle's share of the image -> 0..1 across the bottle
            local = (u - self.lo) / (self.hi - self.lo)
            if self.wrap:
                # angle around the axis; increasing angle goes toward `self.right`, like the flat view
                azimuth = math.radians(self.front + (local - 0.5) * self.wrap)
                start = rg.Point3d(self.axis.X, self.axis.Y, z)
                end = start + rg.Vector3d(math.cos(azimuth), math.sin(azimuth), 0) * self.reach
                ok, _, hits = rg.Intersect.Intersection.CurveBrep(rg.LineCurve(start, end), self.body, self.tolerance)
                self.cache[key] = max(hits, key=start.DistanceTo) if ok and hits and len(hits) else None
                return self.cache[key]
            horizontal = self.diameter * (local - 0.5)
            center = rg.Point3d(self.axis.X, self.axis.Y, z) + self.right * horizontal
            start, end = center + self.normal * self.reach, center - self.normal * self.reach
            ok, _, hits = rg.Intersect.Intersection.CurveBrep(rg.LineCurve(start, end), self.body, self.tolerance)
            self.cache[key] = min(hits, key=start.DistanceTo) if ok and hits and len(hits) else None
        return self.cache[key]

    def strokes(self, strokes):
        result = []
        for stroke in strokes:
            dense = [stroke[0]]
            for a, b in zip(stroke, stroke[1:]):
                length = math.hypot((b[0] - a[0]) * self.total, (b[1] - a[1]) * self.image_height)
                steps = max(1, int(math.ceil(length / 1.0)))
                dense.extend((a[0] + (b[0] - a[0]) * j / steps, a[1] + (b[1] - a[1]) * j / steps)
                             for j in range(1, steps + 1))
            run = []
            last_uv = last_hit = None
            for uv in dense:
                hit = self.point(*uv)
                if last_uv is not None and ((hit is None) != (last_hit is None)):
                    # refine the edge of the bottle between a hit and a miss
                    valid, invalid = (last_uv, uv) if last_hit is not None else (uv, last_uv)
                    boundary = last_hit if last_hit is not None else hit
                    for _ in range(16):
                        mid = ((valid[0] + invalid[0]) / 2, (valid[1] + invalid[1]) / 2)
                        trial = self.point(*mid)
                        if trial is None:
                            invalid = mid
                        else:
                            valid = mid
                            boundary = trial
                    if boundary is not None:
                        run.append(boundary)
                if hit is None:
                    self.missed += 1
                    if len(run) > 1:
                        result.append(rg.PolylineCurve(run))
                    run = []
                elif not run or run[-1].DistanceTo(hit) > 1e-7:
                    run.append(hit)
                last_uv, last_hit = uv, hit
            if len(run) > 1:
                result.append(rg.PolylineCurve(run))
        return result


class TwoPointMapper(object):
    """'two points': a slide projector at `source` aimed at `aim`, shared by the row of bottles.

    Rays run parallel to source -> aim; the image plane is perpendicular to them and centred on
    `aim`. Each ray draws on the FIRST bottle it meets, so an angled projection moves from one
    bottle to the next like real light. The row stays fixed with bottle 1 on the referenced body,
    so the points and the preview always line up; `to_station` moves bottle `part`'s curves onto
    the referenced body, where the robot draws.
    """
    def __init__(self, body, front, aspect, part, count, gap, scale, source, aim, tolerance):
        self.body, self.part, self.count = body, part, count
        self.box = body.GetBoundingBox(True)
        self.axis = self.box.Center
        self.span = self.box.Max.Z - self.box.Min.Z
        angle = math.radians(front)
        self.row_dir = rg.Vector3d(-math.sin(angle), math.cos(angle), 0)   # bottles stand along this
        self.diameter = min(self.box.Max.X - self.box.Min.X, self.box.Max.Y - self.box.Min.Y)
        self.radius = max(self.box.Max.X - self.box.Min.X, self.box.Max.Y - self.box.Min.Y) / 2.0
        self.pitch = self.diameter + gap
        total = count * self.diameter + (count - 1) * gap
        direction = aim - source
        if direction.Length < 1.0:
            raise ValueError("The projector and target points must be at least 1 mm apart.")
        direction.Unitize()
        self.d = direction
        toward = -direction                                         # from the bottles to the projector
        right = rg.Vector3d.CrossProduct(rg.Vector3d.ZAxis, toward)
        if right.Length < 1e-6:                                     # looking straight up / down
            right = rg.Vector3d(self.row_dir)
        right.Unitize()
        up = rg.Vector3d.CrossProduct(toward, right)
        up.Unitize()
        self.right, self.up = right, up
        self.scale = float(scale if scale is not None else 1.0)
        if self.scale <= 0:
            raise ValueError('Pattern Scale must be greater than zero.')
        self.width = total * 0.94 * self.scale
        self.image_height = (total * 0.94 / float(aspect) if aspect else self.span * BAND_HEIGHT) * self.scale
        self.source, self.aim = source, aim
        self.reach = 2 * self.box.Diagonal.Length + source.DistanceTo(aim) + count * self.pitch
        self.tolerance = min(0.001, tolerance)
        self.to_station = rg.Transform.Translation(self.row_dir * ((1 - part) * self.pitch))
        self.cache, self.missed = {}, 0

    def plane_point(self, x, y):
        return self.aim + self.right * ((x - 0.5) * self.width) + self.up * ((0.5 - y) * self.image_height)

    def hit(self, x, y):
        """(bottle number, point on it) for image point (x, y), or None when the ray misses the row."""
        key = (round(x, 10), round(y, 10))
        if key not in self.cache:
            start = self.plane_point(x, y) - self.d * self.reach       # behind the projector
            dxy = math.hypot(self.d.X, self.d.Y)
            best = None
            for j in range(1, self.count + 1):
                offset = self.row_dir * ((j - 1) * self.pitch)
                centre = self.axis + offset
                if dxy > 1e-6:
                    # skip bottles whose axis is farther than their radius from the ray (seen from above)
                    to_centre = centre - start
                    if abs(to_centre.X * self.d.Y - to_centre.Y * self.d.X) / dxy > self.radius + 1.0:
                        continue
                local = start - offset
                ok, _, hits = rg.Intersect.Intersection.CurveBrep(
                    rg.LineCurve(local, local + self.d * (2 * self.reach)), self.body, self.tolerance)
                if ok and hits and len(hits):
                    first = min(hits, key=local.DistanceTo)
                    distance = local.DistanceTo(first)
                    if best is None or distance < best[0]:
                        best = (distance, j, first + offset)
            self.cache[key] = (best[1], best[2]) if best else None
        return self.cache[key]

    def strokes(self, strokes):
        """{bottle number: [curves]} with the row laid out as for part = 1."""
        result = {}

        def close(run, j):
            if j is not None and len(run) > 1:
                result.setdefault(j, []).append(rg.PolylineCurve(run))

        for stroke in strokes:
            dense = [stroke[0]]
            for a, b in zip(stroke, stroke[1:]):
                length = math.hypot((b[0] - a[0]) * self.width, (b[1] - a[1]) * self.image_height)
                steps = max(1, int(math.ceil(length / 1.0)))
                dense.extend((a[0] + (b[0] - a[0]) * k / steps, a[1] + (b[1] - a[1]) * k / steps)
                             for k in range(1, steps + 1))
            run, run_j, last_uv = [], None, None
            for uv in dense:
                found = self.hit(*uv)
                j = found[0] if found else None
                if last_uv is not None and j != run_j:
                    # find where the line leaves this bottle / reaches the next one
                    inside, outside, edge_in, edge_out = last_uv, uv, None, found
                    for _ in range(16):
                        mid = ((inside[0] + outside[0]) / 2, (inside[1] + outside[1]) / 2)
                        trial = self.hit(*mid)
                        if (trial[0] if trial else None) == run_j:
                            inside, edge_in = mid, trial
                        else:
                            outside, edge_out = mid, trial
                    if edge_in is not None:
                        run.append(edge_in[1])
                    close(run, run_j)
                    run = [edge_out[1]] if edge_out is not None and edge_out[0] == j else []
                if found is None:
                    self.missed += 1
                elif not run or run[-1].DistanceTo(found[1]) > 1e-7:
                    run.append(found[1])
                run_j, last_uv = j, uv
            close(run, run_j)
        return result

    def preview(self):
        """The image frame (perpendicular to the rays, centred on the target) and the projector line."""
        corners = [self.plane_point(0, 0), self.plane_point(1, 0), self.plane_point(1, 1),
                   self.plane_point(0, 1), self.plane_point(0, 0)]
        return [rg.PolylineCurve(corners), rg.LineCurve(self.source, self.aim)]


def moved(curves, transform):
    """Copies of `curves` with `transform` applied."""
    out = []
    for curve in curves:
        curve = curve.DuplicateCurve()
        curve.Transform(transform)
        out.append(curve)
    return out


def _value(name, default=None):
    """An input's value (unwrapping GH_Goo); `default` when it is missing or empty."""
    v = globals().get(name)
    v = getattr(v, "Value", v)
    # `is` / isinstance, not `in`: comparing RhinoCommon structs (Point3d) to "" can misbehave
    return default if v is None or (isinstance(v, str) and not v.strip()) else v


def _input_point(name):
    """A point input read straight from the component's parameter.

    `projector` is also an output name, so its global variable can't be trusted; reading the
    parameter's data works whatever the type hint (Point3d, Rhino point, Guid of a referenced point).
    """
    param = next((p for p in ghenv.Component.Params.Input if p.Name == name or p.NickName == name), None)
    data = list(param.VolatileData.AllData(True)) if param is not None else []
    if not data:
        return None, "nothing connected"
    value = data[0].ScriptVariable()
    value = getattr(value, "Value", value)
    if isinstance(value, rg.Point):
        value = value.Location
    if isinstance(value, rg.Point3d):
        return value, None
    try:
        import rhinoscriptsyntax as rs
        point = rs.coerce3dpoint(value)
        if point is not None:
            return point, None
    except Exception:
        pass
    return None, "got {}".format(type(value).__name__)


source_pt, source_problem = _input_point("projector")
aim_pt, aim_problem = _input_point("target")

flat, mapped, selected, combined, markers = None, None, [], [], []
placed = 0
row, preview, projector, tags = [], [], [], []
body = globals().get("bottle")
code = editor = tablet = None
pattern = None
try:
    bridge = load_bridge(find_project())
    port = int(globals().get("port") or DEFAULT_PORT)
    ensure_server(bridge, port)
    listen_for_patterns(bridge)
    details = bridge.info(port)
    code, editor, tablet = details["code"], details["editor"], details["tablet"]
    pattern = bridge.get_latest()
except OSError as error:
    print("Could not start the bridge (is port {} already in use?): {}".format(globals().get("port") or DEFAULT_PORT, error))
except ValueError as error:
    print(error)

if code:
    print("Bridge running. On this computer open {} for the pairing code and the tablet QR.".format(editor))
if code and pattern is None:
    print("Waiting for a tablet to press Apply to bottle.")
elif pattern is not None:
    names = bridge.MARKERS
    layers = pattern["layers"]
    front = float(globals().get("front") or 0)
    tolerance = Rhino.RhinoDoc.ActiveDoc.ModelAbsoluteTolerance

    count = min(12, max(1, int(round(float(_value("count", 1))))))
    gap = max(0.0, float(_value("gap", 0.0)))
    part = min(count, max(1, int(round(float(_value("part", 1))))))
    projection = str(_value("projection", "parallel")).strip().lower()
    wrapped = projection.startswith("normal") or projection.startswith("wrap")
    two = projection.startswith("two")
    if two and (source_pt is None or aim_pt is None):
        print("'two points' needs a point in the `projector` input ({}) and the `target` input ({}); "
              "using 'parallel' until then.".format(source_problem or "ok", aim_problem or "ok"))
        two = False
    sweep = _value("sweep")
    sweep = min(360.0, max(1.0, float(sweep))) if sweep is not None else None
    if wrapped and sweep is None:
        sweep = 180.0
    # parallel / two points (any number of bottles) or several bottles -> the shared image is placed here
    shared = (count >= 2 or not wrapped) and body is not None
    placed = part if shared else 0
    joined = aimed = None
    move_value = None
    if shared and two:
        aimed = TwoPointMapper(body, front, pattern.get('aspect'), part, count, gap,
                               globals().get('scale'), source_pt, aim_pt, tolerance)
        print("Bottles: {} in a row, gap {:.0f} mm | drawing bottle {} of {} | TWO POINTS projection "
              "(projector -> target, move ignored)".format(count, gap, part, count))
        print("Row fixed: bottle 1 on the referenced bottle, the others beside it. The robot curves "
              "(selected / combined) of bottle {} are moved onto the referenced bottle.".format(part))
    elif shared:
        move_param = next((p for p in ghenv.Component.Params.Input if p.Name == 'move'), None)
        move_data = list(move_param.VolatileData.AllData(True)) if move_param is not None else []
        move_value = move_data[0].ScriptVariable() if move_data else None
        move_value = getattr(move_value, 'Value', move_value)
        joined = JoinedMapper(body, front, pattern['center'], tolerance, pattern.get('aspect'),
                              part, count, gap, move_value, globals().get('scale'),
                              sweep if wrapped else None)
        layers = [dict(layer, strokes=[fragment
                    for stroke in layer["strokes"]
                    for fragment in clip_stroke(joined.transform_stroke(stroke), joined.lo, joined.hi)])
                  for layer in layers]
        print("Bottles: {} in a row, gap {:.0f} mm | drawing bottle {} of {} | {} projection".format(
            count, gap, part, count, "NORMAL (wrapped {:.0f} deg)".format(sweep) if wrapped else "PARALLEL"))
    else:
        print("One bottle | NORMAL projection, {:.0f} degrees around the front (the Toolpath places it)".format(
            sweep or 180.0))
    if wrapped and sweep and sweep > 200:
        print("WARNING: the robot only reaches about the front half of the bottle; "
              "the back can only be drawn by turning the bottle.")
    markers = ["{{{}}} {} · {} strokes".format(l["marker"], l["name"], len(l["strokes"])) for l in layers]
    flat = to_tree([(l["marker"], [shape([rg.Point3d(x * 100, (1 - y) * 100, 0) for x, y in s], 1e-7)
                                   for s in l["strokes"]]) for l in layers])
    print("Version {} | markers: {}".format(pattern["version"], ", ".join(l["name"] for l in layers)))
    if body is None:
        print("Connect the bottle Brep to map the pattern.")
    else:
<<<<<<< HEAD
        if aimed:
            # every bottle's curves in the fixed row, per marker; bottle `part` goes to the station
            per_bottle = [(l["marker"], aimed.strokes(l["strokes"])) for l in layers]
            branches = [(m, moved(by.get(part, []), aimed.to_station)) for m, by in per_bottle]
            print("Image: {:.1f} x {:.1f} mm, scale {:.3f}".format(aimed.width, aimed.image_height, aimed.scale))
            missed = aimed.missed
        else:
            mapper = joined or BottleMapper(body, front, pattern["center"], tolerance, pattern.get("aspect"), sweep)
            if joined:
                print("Shared image: {:.1f} x {:.1f} mm; scale {:.3f}. Transform, then split per bottle.".format(
                    joined.width * joined.scale, joined.image_height * joined.scale, joined.scale))
            elif pattern.get("aspect"):
                print("Photo area: {:.0f} degrees wide x {:.0f}% of the body height".format(mapper.sweep, mapper.band * 100))
            branches = [(l["marker"], mapper.strokes(l["strokes"])) for l in layers]
            missed = mapper.missed
=======
        mapper = BottleMapper(body, float(globals().get("front") or 0), pattern["center"],
                              Rhino.RhinoDoc.ActiveDoc.ModelAbsoluteTolerance, pattern.get("aspect"), pattern.get("size"))
        if pattern.get("size"):
            w, h = pattern["size"]
            print("True size: {:.0f} x {:.0f} mm ({:.0f} degrees around the bottle)".format(w, h, mapper.sweep))
            if mapper.sweep > 180 or mapper.band > 1:
                print("Bigger than the front of the bottle: drawn at full size anyway; check the edges.")
        elif pattern.get("aspect"):
            print("Photo area: {:.0f} degrees wide x {:.0f}% of the body height".format(mapper.sweep, mapper.band * 100))
        branches = [(l["marker"], mapper.strokes(l["strokes"])) for l in layers]
>>>>>>> f28a547dd14c470bed8d576bfc4b8e63df397e5f
        mapped = to_tree(branches)
        # Old single-list output, in the order the strokes were drawn per marker.
        combined = [item for _, items in branches for item in items]
        print("{} mapped paths | {} missed samples".format(sum(len(b) for _, b in branches), missed))
        try:
            chosen = pick_marker(globals().get("marker"), names)
        except ValueError as error:
            chosen = None
            print(error)
        if chosen is None:
            selected = combined
        else:
            selected = dict(branches).get(chosen, [])
            if selected:
                print("Robot: {} ({} paths)".format(names[chosen], len(selected)))
            else:
                print("Robot: {} isn't used in this pattern.".format(names[chosen]))
        if globals().get("bake"):
            print("Baked {} objects into '{}' layers.".format(bake_layers(branches, names), BAKE_PARENT))

        # ---- the whole row: every bottle with its share; the selected one stays at the station
        show_row = globals().get("show_row")
        layout = joined or aimed
        if layout is not None and (show_row is None or bool(getattr(show_row, "Value", show_row))):
            pitch = layout.diameter + gap                   # real distance between bottle centres
            along = joined.right if joined else aimed.row_dir

            # two points: the row stays fixed (bottle 1 on the referenced bottle) so it matches
            # the projector / target points; otherwise the selected bottle stands at the station
            anchor = 1 if aimed else part

            def shift(j):
                return along * ((j - anchor) * pitch)

            for j in range(1, count + 1):
                move_j = rg.Transform.Translation(shift(j))
                bottle_j = body.DuplicateBrep()
                bottle_j.Transform(move_j)
                row.append(bottle_j)
                if aimed:
                    # already computed in the fixed row, right where shift(j) puts bottle j
                    preview.extend(c.DuplicateCurve() for _, by in per_bottle for c in by.get(j, []))
                else:
                    if j == part:
                        curves_j = combined
                    else:
                        other = JoinedMapper(body, front, pattern['center'], tolerance, pattern.get('aspect'),
                                             j, count, gap, move_value, globals().get('scale'),
                                             sweep if wrapped else None)
                        strokes_j = [fragment for layer in pattern["layers"] for stroke in layer["strokes"]
                                     for fragment in clip_stroke(other.transform_stroke(stroke), other.lo, other.hi)]
                        curves_j = other.strokes(strokes_j)
                    preview.extend(moved(curves_j, move_j))
                top = rg.Point3d(layout.axis.X, layout.axis.Y, layout.box.Max.Z + 20.0) + shift(j)
                tags.append(rg.TextDot("{}{}".format(j, "  DRAW" if j == part else ""), top))
            if aimed:
                projector = aimed.preview()
            elif not wrapped:
                # the image frame (the 'square') in front of the row, same maths as the mapping
                u0, u1 = joined.u_range
                half_h = 0.5 * joined.scale * joined.image_height
                station = (part - 1) * pitch + joined.diameter / 2.0
                ahead = joined.normal * (joined.diameter * 1.5)

                def frame(u, z):
                    return rg.Point3d(joined.axis.X, joined.axis.Y, z) + joined.right * (u * joined.total - station) + ahead
                corners = [frame(u0, joined.zmid + half_h), frame(u1, joined.zmid + half_h),
                           frame(u1, joined.zmid - half_h), frame(u0, joined.zmid - half_h),
                           frame(u0, joined.zmid + half_h)]
                projector = [rg.PolylineCurve(corners)]
            print("Row preview: {} bottles, bottle {} at the station".format(count, part))
