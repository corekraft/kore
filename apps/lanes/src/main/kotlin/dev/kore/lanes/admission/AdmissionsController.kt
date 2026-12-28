package dev.kore.lanes.admission

import dev.kore.lanes.api.ErrorBody
import dev.kore.lanes.flags.FlagSource
import dev.kore.lanes.flags.isOn
import dev.kore.lanes.security.BearerGate
import dev.kore.lanes.security.GateVerdict
import org.springframework.http.HttpHeaders
import org.springframework.http.HttpStatus
import org.springframework.http.ResponseEntity
import org.springframework.web.bind.annotation.DeleteMapping
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.PutMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RequestHeader
import org.springframework.web.bind.annotation.RequestParam
import org.springframework.web.bind.annotation.RestController

data class AdmissionAnswer(val admission: String, val reason: String)

@RestController
class AdmissionsController(
    private val ledger: AdmissionLedger,
    private val gate: BearerGate,
    private val flags: FlagSource,
) {
    @PutMapping(PATH)
    fun admit(
        @PathVariable sandboxId: String,
        @RequestHeader(HttpHeaders.AUTHORIZATION, required = false) authorization: String?,
        @RequestBody(required = false) body: String?,
    ): ResponseEntity<*> = gated(authorization) {
        try {
            admit(sandboxId, parseAdmitRequest(body))
        } catch (refusal: AdmissionRefused) {
            refused(HttpStatus.BAD_REQUEST, refusal.error)
        }
    }

    @GetMapping(PATH)
    fun read(
        @PathVariable sandboxId: String,
        @RequestHeader(HttpHeaders.AUTHORIZATION, required = false) authorization: String?,
    ): ResponseEntity<*> = gated(authorization) {
        try {
            ledger.get(sandboxId)?.let { ResponseEntity.ok(answerOf(it)) }
                ?: refused(
                    HttpStatus.NOT_FOUND,
                    ErrorBody(
                        code = "admission-not-found",
                        message = "Lanes holds no admission for sandbox `$sandboxId`.",
                        next = "Send PUT /admissions/$sandboxId with the shape and the attempt of the sandbox.",
                    ),
                )
        } catch (failure: AdmissionStorageFailure) {
            refused(
                HttpStatus.SERVICE_UNAVAILABLE,
                ErrorBody(
                    code = "admission-storage-failed",
                    message = failure.message.orEmpty(),
                    next = "Wait a moment and retry the call.",
                ),
            )
        }
    }

    @DeleteMapping(PATH)
    fun release(
        @PathVariable sandboxId: String,
        @RequestHeader(HttpHeaders.AUTHORIZATION, required = false) authorization: String?,
        @RequestParam(name = "attempt", required = false) attempt: String?,
    ): ResponseEntity<*> = gated(authorization) {
        val number = attempt?.toIntOrNull()?.takeIf { it >= 1 }
        if (number == null) {
            refused(
                HttpStatus.BAD_REQUEST,
                ErrorBody(
                    code = "bad-request",
                    message = "The query `attempt` is missing or is not a whole number from 1 up.",
                    next = "Send DELETE /admissions/$sandboxId?attempt=N, with N the attempt of the sandbox.",
                ),
            )
        } else {
            try {
                ledger.release(sandboxId, number)
                ResponseEntity.noContent().build<Any>()
            } catch (failure: AdmissionStorageFailure) {
                refused(
                    HttpStatus.SERVICE_UNAVAILABLE,
                    ErrorBody(
                        code = "admission-storage-failed",
                        message = failure.message.orEmpty(),
                        next = "Wait a moment and retry the call.",
                    ),
                )
            }
        }
    }

    private fun gated(authorization: String?, call: () -> ResponseEntity<*>): ResponseEntity<*> {
        if (!isOn(FLAG, flags)) return ResponseEntity.notFound().build<Any>()
        val verdict = gate.check(authorization, ADMIT_SCOPE)
        if (verdict is GateVerdict.Refused) return refused(verdict.status, verdict.error)
        return call()
    }

    private fun admit(sandboxId: String, request: AdmitRequest): ResponseEntity<*> {
        if (request.suborg != SUPPORTED_SUBORG) {
            return refused(
                HttpStatus.BAD_REQUEST,
                ErrorBody(
                    code = "suborg-unsupported",
                    message = "Lanes does not support the suborg `${request.suborg}`.",
                    next = "Send the call with the suborg `$SUPPORTED_SUBORG`.",
                ),
            )
        }
        return try {
            val admission = ledger.admit(
                sandboxId,
                request.attempt,
                request.product,
                request.cpuMillis,
                request.memoryMiB,
                request.lane,
                request.services,
            )
            ResponseEntity.ok(answerOf(admission))
        } catch (refusal: ShapeTooLarge) {
            refused(
                HttpStatus.BAD_REQUEST,
                ErrorBody(
                    code = "shape-too-large",
                    message = refusal.message.orEmpty(),
                    next = "Ask for a smaller shape, or ask the Lanes lead to raise the node limits.",
                ),
            )
        } catch (conflict: ShapeConflict) {
            refused(
                HttpStatus.CONFLICT,
                ErrorBody(
                    code = "shape-conflict",
                    message = "Lanes holds sandbox `$sandboxId` with another shape.",
                    next = "Send DELETE /admissions/$sandboxId?attempt=${conflict.heldAttempt} with the held attempt, " +
                        "then send the call with an attempt above ${conflict.latestAttempt}.",
                ),
            )
        } catch (stale: StaleAttempt) {
            refused(
                HttpStatus.CONFLICT,
                ErrorBody(
                    code = "attempt-stale",
                    message = stale.message.orEmpty(),
                    next = "Send the call again with an attempt above ${stale.latest}.",
                ),
            )
        } catch (failure: AdmissionStorageFailure) {
            refused(
                HttpStatus.SERVICE_UNAVAILABLE,
                ErrorBody(
                    code = "admission-storage-failed",
                    message = failure.message.orEmpty(),
                    next = "Wait a moment and retry the call.",
                ),
            )
        }
    }

    private fun refused(status: HttpStatus, error: ErrorBody): ResponseEntity<ErrorBody> =
        ResponseEntity.status(status).body(error)

    private fun answerOf(admission: Admission): AdmissionAnswer =
        when (admission) {
            Admission.Start -> AdmissionAnswer("start", "The sandbox node has room for this sandbox.")
            is Admission.Wait -> AdmissionAnswer("wait", waitReason(admission.reason))
        }

    private fun waitReason(limit: FullLimit): String {
        val full = when (limit) {
            FullLimit.CPU -> "CPU"
            FullLimit.MEMORY -> "memory"
            FullLimit.SANDBOXES -> "count of sandboxes"
            FullLimit.LARGE_SANDBOXES -> "count of large sandboxes"
        }
        return "The next sandbox in line cannot start, because the $full of the sandbox node is full."
    }

    companion object {
        const val PATH = "/admissions/{sandboxId}"
        const val FLAG = "lanes-weights"
        const val ADMIT_SCOPE = "admit"
        const val SUPPORTED_SUBORG = "factory"
    }
}
