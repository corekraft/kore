package dev.kore.agentruntime.shape

data class WorkloadShape(
    val vcpu: Int,
    val memoryGiB: Int,
    val egress: List<String>,
    val secrets: List<String>,
    val timeLimitHours: Int,
)

data class ShapePreset(val name: String, val shape: WorkloadShape, val overheadMiB: Int)
