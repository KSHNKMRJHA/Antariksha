"""Turn two rovers of NASA's 3D collection into GLB files the Studio can open.

    python tools/convert_nasa_models.py path/to/NASA-3D-Resources     # needs: pip install bpy

NASA has Curiosity and Spirit/Opportunity only as Blender files (github.com/nasa/NASA-3D-Resources). This opens
them in Blender's own Python module and saves the pose of NASA's own picture: mast up, arm and panels out.
Every triangle and every picture stays as it is; only Blender's helper boxes (never rendered), the painted
shadow, cameras and lamps are left out. The other models in data/models are NASA's GLB files, unchanged.
"""
import sys
from pathlib import Path

import bpy

OUT = Path(__file__).resolve().parents[1] / "data" / "models"
MODELS = {   # file: (Blender file, frame of its animation)
    "curiosity.glb": ("3D Models/Curiosity Rover (MSL)/Curiosity Rover (MSL) (Clean).blend", 300),
    "spirit-opportunity.glb": ("3D Models/Mars Exploration Rover - Spirit and Opportunity/Mars Exploration Rover - Spirit and Opportunity.blend", 1243),
}


def is_helper(obj) -> bool:
    used = [m for m in obj.data.materials if m]
    shadow = any(m.name.startswith("shadow") for m in used) and len(obj.data.polygons) < 9
    return shadow or not used or obj.display_type in ("WIRE", "BOUNDS") or obj.name.startswith("_")


for name, (source, frame) in MODELS.items():
    bpy.ops.wm.open_mainfile(filepath=str((Path(sys.argv[1]) / source).resolve()))
    bpy.context.scene.frame_set(frame)
    for obj in list(bpy.data.objects):
        if obj.type in ("CAMERA", "LIGHT"):
            bpy.data.objects.remove(obj, do_unlink=True)
        elif obj.type == "MESH" and is_helper(obj):
            obj.modifiers.clear()
            obj.data = bpy.data.meshes.new("helper")      # stays as a joint: other parts hang on it
    bpy.ops.export_scene.gltf(filepath=str(OUT / name), export_format="GLB", export_image_format="AUTO", export_apply=True, export_cameras=False,
                              export_lights=False, export_animations=False, export_current_frame=True, export_draco_mesh_compression_enable=False)
