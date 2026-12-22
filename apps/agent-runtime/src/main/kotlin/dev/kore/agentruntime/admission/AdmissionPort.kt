package dev.kore.agentruntime.admission

const val BAD_REQUEST = "bad-request"
const val SHAPE_CONFLICT = "shape-conflict"
const val SHAPE_TOO_LARGE = "shape-too-large"

data class AdmissionRequest(
    val sandboxId: String,
    val suborg: String,
    val product: String,
    val lane: String,
    val cpuMillis: Int,
    val memoryMiB: Int,
    val services: List<String>,
)

sealed interface Admission {
    data object Start : Admission

    data class Wait(val reason: String) : Admission

    data class Refused(val code: String, val message: String) : Admission
}

interface AdmissionPort {
    fun admit(request: AdmissionRequest): Admission

    fun release(sandboxId: String)
}
