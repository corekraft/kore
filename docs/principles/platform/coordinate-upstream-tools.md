# Coordinate upstream tools, never reimplement them

Kore coordinates upstream tools: k3d, Helm, kubectl, OpenTofu and controllers.
Each tool keeps its own reconciliation. Kore calls the tool and reads its result.

Part of the [Platform principles](README.md).
