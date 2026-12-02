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
Outputs:
  flat, mapped     trees with one branch per marker: {0} White ... {7} Black
  selected         mapped curves of the `marker` input only (feed this to the robot);
                   with `marker` empty it is the same as `combined`
  combined         every marker's mapped curves in one list, exactly like the old `mapped` output
  markers          which markers this pattern uses
  body             the bottle Brep the pattern was mapped onto; connect it to the robot
                   planes component's `bottle` input so curves and planes use the same body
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
    if folder not in sys.path:
        sys.path.insert(0, folder)
    import bridge
    return bridge


def ensure_server(bridge, port):
    """Start the server once per Rhino session; restart it only if the port changes."""
    running = sc.sticky.get(SERVER_KEY)
    if running is not None and running[0] == port:
        return
    if running is not None:
        running[1].shutdown()
        running[1].server_close()
        del sc.sticky[SERVER_KEY]
    server = bridge.start(bind="0.0.0.0", port=port)
    sc.sticky[SERVER_KEY] = (port, server)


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

    def __init__(self, body, front_degrees, center, tolerance, aspect=None, size=None):
        bounds = body.GetBoundingBox(True)
        if not bounds.IsValid or bounds.Max.Z - bounds.Min.Z <= tolerance:
            raise ValueError("Reference an upright bottle body Brep.")
        self.body, self.front, self.tolerance = body, front_degrees, tolerance
        self.reach = 2 * bounds.Min.DistanceTo(bounds.Max)
        self.axis = bounds.Center
        self.base, self.span = bounds.Min.Z, bounds.Max.Z - bounds.Min.Z
        self.cache = {}
        self.missed = 0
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
            radius = self.radius_at(min(1 - MAX_BAND / 2, max(MAX_BAND / 2, center)), bounds)
            max_width, max_height = math.pi * radius, MAX_BAND * self.span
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


flat, mapped, selected, combined, markers = None, None, [], [], []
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
    markers = ["{{{}}} {} · {} strokes".format(l["marker"], l["name"], len(l["strokes"])) for l in layers]
    flat = to_tree([(l["marker"], [shape([rg.Point3d(x * 100, (1 - y) * 100, 0) for x, y in s], 1e-7)
                                   for s in l["strokes"]]) for l in layers])
    print("Version {} | markers: {}".format(pattern["version"], ", ".join(l["name"] for l in layers)))
    if body is None:
        print("Connect the bottle Brep to map the pattern.")
    else:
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
        mapped = to_tree(branches)
        # Old single-list output, in the order the strokes were drawn per marker.
        combined = [item for _, items in branches for item in items]
        print("{} mapped paths | {} missed samples".format(sum(len(b) for _, b in branches), mapper.missed))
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
