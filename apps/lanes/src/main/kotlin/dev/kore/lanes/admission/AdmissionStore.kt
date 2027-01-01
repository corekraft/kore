package dev.kore.lanes.admission

import java.time.Instant

enum class AdmissionState { RUNNING, WAITING, RELEASED }

data class AdmissionShape(
    val product: String,
    val cpuMillis: Int,
    val memoryMiB: Int,
    val lane: String,
    val services: List<String>,
)

data class StoredAdmission(
    val sandboxId: String,
    val attempt: Int,
    val refusedAttempt: Int?,
    val state: AdmissionState,
    val order: Long,
    val shape: AdmissionShape?,
    val releasedAt: Instant? = null,
)

interface AdmissionStore {
    fun load(): List<StoredAdmission>

    fun save(admission: StoredAdmission)

    fun delete(sandboxId: String)

    object InMemory : AdmissionStore {
        override fun load(): List<StoredAdmission> = emptyList()

        override fun save(admission: StoredAdmission) = Unit

        override fun delete(sandboxId: String) = Unit
    }
}
